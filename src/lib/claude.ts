/* Claude, called straight from the browser with my own key (kept on this device only, src/lib/prefs.ts).
   Every job asks for structured output (a Zod schema → JSON schema) and gets it back parsed.
   Model: Claude Opus 5.5 by default (Settings can switch to Sonnet 5.5 or Haiku 5.5); server-side refusal
   fallback is on for the models that have it. Nothing is sent except the text the job needs. Each answer's token
   counts go to recordUsage() (calls and estimated cost per month and device, shown in Settings → Claude).
   Loaded on demand (import("./claude")): the SDK is most of the bundle. */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod";
import type { AppState, BuildStep, Drill, GTable, Lang, Sentence, Token } from "../types";
import type { Topic } from "../data/grammar";
import { isElided, LANG, stripHarakat } from "./langs";
import { getPrefs, type Model } from "./prefs";
import { recordUsage } from "../state/actions";

export { hasClaude, MODELS } from "./prefs";

let cached: { key: string; client: Anthropic } | null = null;
let fetchImpl: typeof fetch | undefined;
/** Tests: answer requests with a fake fetch. */
export function setFetchForTests(f: typeof fetch | undefined) { fetchImpl = f; cached = null; }

function client(): Anthropic {
  const key = getPrefs().claudeKey;
  if (!key) throw new ClaudeError("Add your Claude API key in Settings first.");
  if (cached?.key !== key) cached = { key, client: new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2, ...(fetchImpl ? { fetch: fetchImpl } : {}) }) };
  return cached.client;
}

export class ClaudeError extends Error {}

function explain(e: unknown): ClaudeError {
  if (e instanceof ClaudeError) return e;
  if (e instanceof Anthropic.AuthenticationError) return new ClaudeError("Claude didn't accept the API key. Check it in Settings.");
  if (e instanceof Anthropic.PermissionDeniedError) return new ClaudeError("This API key isn't allowed to use that model.");
  if (e instanceof Anthropic.RateLimitError) return new ClaudeError("Claude is busy right now (rate limit). Try again in a minute.");
  if (e instanceof Anthropic.BadRequestError) return new ClaudeError(`Claude couldn't do this request: ${e.message}`);
  if (e instanceof Anthropic.APIConnectionError) return new ClaudeError("Couldn't reach Claude. Check the connection.");
  if (e instanceof Anthropic.APIError) {
    // the API's own words help more than a bare number (overloaded, a server error, a stream that broke off)
    const said = (e.error as { error?: { message?: string } } | undefined)?.error?.message;
    return new ClaudeError(`Claude had a problem (${e.status ?? "?"}${said ? `: ${said}` : ""}). Try again.`);
  }
  return new ClaudeError((e as Error)?.message || "Something went wrong.");
}

export type AskOpts = {
  system: string; user: string; effort?: "low" | "medium" | "high"; maxTokens?: number; history?: Anthropic.Beta.BetaMessageParam[];
  model?: Model; stream?: boolean;
  /** cache the system prompt (5 minutes): for jobs that send the same long one again and again, like a chat's turns */
  cache?: boolean;
};

/** The request for one job (the SDK's params; `betas` go in the anthropic-beta header). */
function paramsFor<S extends z.ZodType>(schema: S, opts: AskOpts) {
  const model = opts.model ?? getPrefs().model;
  const withFallback = model !== "claude-haiku-5-5";
  return {
    model,
    max_tokens: opts.maxTokens ?? 16000,
    ...(withFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    system: opts.cache ? [{ type: "text" as const, text: opts.system, cache_control: { type: "ephemeral" as const } }] : opts.system,
    messages: [...(opts.history ?? []), { role: "user" as const, content: opts.user }],
    output_config: { format: betaZodOutputFormat(schema), effort: opts.effort ?? "low" },
  };
}

type Answered = { model?: string; usage: Parameters<typeof recordUsage>[1]; stop_reason: string | null };

/** Every answer is billed, refused or cut off too: counted first (counting must never break the job), then checked. */
function settle(res: Answered, model: string) {
  try { recordUsage(res.model || model, res.usage); } catch (e) { console.warn("[claude] usage not recorded", e); }
  if (res.stop_reason === "refusal") throw new ClaudeError("Claude declined this one. Try different wording.");
  if (res.stop_reason === "max_tokens") throw new ClaudeError("The answer was too long and got cut off. Try something shorter.");
}

/** One structured request. `model` overrides the one in Settings (grammar always uses Opus: a wrong ending in a
    table teaches the wrong thing). `stream` for long answers: the SDK refuses a non-streamed request whose
    max_tokens could take over 10 minutes. */
export async function ask<S extends z.ZodType>(schema: S, opts: AskOpts): Promise<z.infer<S>> {
  try {
    const params = paramsFor(schema, opts);
    const res = opts.stream ? await client().beta.messages.stream(params).finalMessage() : await client().beta.messages.parse(params);
    settle(res, params.model);
    if (res.parsed_output == null) throw new ClaudeError("Claude's answer didn't come back in the expected shape. Try again.");
    return res.parsed_output as z.infer<S>;
  } catch (e) {
    throw explain(e);
  }
}

// ── jobs written on the jobs server (src/state/serverJobs.ts) ─

/** A job's request for the jobs server: the Messages API body as JSON, and its anthropic-beta values. */
export function serverRequest<S extends z.ZodType>(schema: S, opts: AskOpts): { beta: string[]; request: Record<string, unknown> } {
  const { betas, ...body } = paramsFor(schema, opts);
  return { beta: betas ?? [], request: JSON.parse(JSON.stringify(body)) as Record<string, unknown> };
}

/** The final message as the jobs server keeps it (text blocks, stop reason, model, usage). */
export interface ServerMessage {
  model: string;
  content: { type: string; text?: string }[];
  stop_reason: string | null;
  usage: Parameters<typeof recordUsage>[1];
}

/** A job's answer from the jobs server, counted, checked and parsed like ask()'s. */
export function serverAnswer<S extends z.ZodType>(schema: S, msg: ServerMessage): z.infer<S> {
  settle(msg, msg.model);
  const text = msg.content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
  let parsed: ReturnType<S["safeParse"]> | null = null;
  try { parsed = schema.safeParse(JSON.parse(text)) as ReturnType<S["safeParse"]>; } catch { /* not JSON */ }
  if (!parsed?.success) throw new ClaudeError("Claude's answer didn't come back in the expected shape. Try again.");
  return parsed.data as z.infer<S>;
}

// ── shared pieces ─────────────────────────────────────────────

/** Tokens: every field a string ("" when it doesn't apply), so the schema stays strict. */
const TokenZ = z.object({
  t: z.string().describe("the surface text exactly as written (Arabic: fully vowelled)"),
  l: z.string().describe("dictionary form; \"\" for spaces, punctuation, numbers and names"),
  r: z.string().describe("Japanese: hiragana reading of t when t contains kanji, else \"\". Other languages: \"\""),
  g: z.string().describe("short English meaning of this word in this sentence, with a grammar hint in brackets when useful; \"\" for spaces and punctuation"),
  x: z.string().describe("Arabic: transliteration of t (e.g. al-kitābu); others: \"\""),
});
const SentenceZ = z.object({ tokens: z.array(TokenZ), tr: z.string().describe("natural English translation of the sentence") });

type RawSentence = z.infer<typeof SentenceZ>;

export function cleanSentence(lang: Lang, s: RawSentence): Sentence {
  const tokens: Token[] = s.tokens.filter((t) => t.t !== "").map((t) => ({
    t: t.t,
    ...(t.l.trim() ? { l: t.l.trim() } : {}),
    ...(lang === "ja" && t.r && t.r !== t.t ? { r: t.r } : {}),
    ...(t.g.trim() && t.l.trim() ? { g: t.g.trim() } : {}),
    ...(lang === "ar" && t.x.trim() ? { x: t.x.trim() } : {}),
  }));
  // Space-separated languages: make sure words are separated even if Claude left the spaces out.
  if (LANG[lang].spaces) {
    for (let i = tokens.length - 1; i > 0; i--) {
      const a = tokens[i - 1], b = tokens[i];
      if (a.l && b.l && !/\s$/.test(a.t) && !/^\s/.test(b.t) && !isElided(a.t)) tokens.splice(i, 0, { t: " " });
    }
  }
  return { tokens, tr: s.tr };
}

const LANG_RULES: Record<Lang, string> = {
  ja: "Japanese. Split into words the way a learner's dictionary would (particles, verbs with their endings as one token, e.g. 食べました). Lemma = dictionary form (食べる). Give hiragana readings in r for every token containing kanji. Use common kanji normally.",
  pl: "Polish. Lemma = dictionary form: infinitive for verbs, nominative singular for nouns, masculine nominative singular for adjectives. In g, mention the case or form when it isn't the dictionary form, e.g. \"coffee (acc.)\".",
  el: "Modern Greek as spoken in Greece today, in standard monotonic spelling with the accent mark (τόνος) on every word of two or more syllables. Lemma = dictionary form: 1st person singular present for verbs (τρώω, μιλάω, κοιμάμαι), nominative singular for nouns, masculine nominative singular for adjectives (καλός). Articles are their own tokens (lemma ο). Contractions like στο, στη, στην are one token with lemma σε. Weak pronouns (μου, σου, τον) are their own tokens, lemma the strong form (εγώ, εσύ, αυτός). In g, mention the case or form when it isn't the dictionary form, e.g. \"coffee (acc.)\". The Greek question mark is ;.",
  pt: "European Portuguese as spoken in Portugal (pt-PT), never Brazilian Portuguese: tu for an informal you (with its verb forms) and o senhor / a senhora for a formal one, estar a + infinitive for what is happening now (estou a ler), object pronouns after the verb where Portugal puts them (dá-me, chamo-me), and the words used in Portugal (autocarro, comboio, pequeno-almoço, telemóvel, casa de banho, sumo, rapariga, fixe). Spelling of the 1990 agreement (ação, ótimo, facto). Lemma = dictionary form: infinitive for verbs, singular for nouns, masculine singular for adjectives. Contractions (do, na, ao, à, pela, num) are one token whose lemma is the preposition (de, em, a, por). A verb with a hyphenated pronoun (dá-me) is one token whose lemma is the infinitive. In g, mention the tense or form when it isn't the dictionary form, e.g. \"I went (past)\".",
  ru: "Russian (standard, as spoken in Russia today). Mark the stress with a combining acute accent (U+0301) right after the stressed vowel of every word of two or more syllables, in both t and l, as learner texts do (молоко́, говори́ть); ё is always written as ё and takes no mark. Lemma = dictionary form: infinitive for verbs (говори́ть, of the aspect used), nominative singular for nouns, masculine nominative singular for adjectives (хоро́ший). Prepositions are their own tokens. In g, mention the case or form when it isn't the dictionary form, e.g. \"coffee (acc.)\", \"I went (past)\".",
  es: "Spanish. Use the variety the learner names in their level description (Spain, Mexico, Argentina…: vosotros or ustedes, vos, and that region's words and expressions); if none is named, standard Spanish understood everywhere. The learner is advanced: write and speak the way native speakers really do, colloquial expressions and idioms included, at natural speed and length. Lemma = dictionary form: infinitive for verbs (with -se when the verb is used pronominally: enterarse), singular for nouns, masculine singular for adjectives. Contractions (al, del) are one token whose lemma is the preposition (a, de). Opening ¿ and ¡ are their own punctuation tokens. In g, mention the tense or mood when it isn't the dictionary form, e.g. \"you'd come (subj. impf.)\".",
  fr: "French as spoken in France today, unless the learner's level description names another variety (Québec, Belgium, Switzerland). The learner is advanced: write and speak the way native speakers really do (spoken French drops ne, uses on for nous, colloquial words and verlan where natural), at natural speed and length. Lemma = dictionary form: infinitive for verbs (pronominal verbs without se: se débrouiller → débrouiller), masculine singular for nouns and adjectives. An elided word (j', l', qu', c', d', n', s', m', t') is its own token ending in the apostrophe, lemma the full word (je, le, que, ce, de, ne, se, me, te); the next word follows with no space. Contractions (au, aux, du, des) are one token whose lemma is the preposition (à, de). A verb with a hyphenated pronoun (passe-moi, dis-lui) is one token whose lemma is the infinitive. In g, mention the tense or mood when it isn't the dictionary form, e.g. \"he'd come (cond.)\".",
  it: "Standard Italian as spoken in Italy today. The learner is advanced: write and speak the way native speakers really do, colloquial expressions and idioms included, at natural speed and length. Lemma = dictionary form: infinitive for verbs (with -si or -sene when used pronominally: arrangiarsi, fregarsene), singular for nouns, masculine singular for adjectives. An elided word (l', un', dell', all', c', m', t', s') is its own token ending in the apostrophe, lemma the full word (il, uno, di, a, ci, mi, ti, si); the next word follows with no space. Articulated prepositions (del, nella, al, sul, dalla) are one token whose lemma is the preposition (di, in, a, su, da). A verb with attached pronouns (dimmi, sbrigati, prenderlo) is one token whose lemma is the infinitive. In g, mention the tense or mood when it isn't the dictionary form, e.g. \"that he come (subj.)\".",
  de: "German as spoken in Germany (Standarddeutsch), unless the learner's level description names Austria or Switzerland. Nouns are capitalised: a noun's lemma is its nominative singular with its capital (Hund); every other lemma is lower-case, even at the start of a sentence (Ich → ich). Lemma = infinitive for verbs, base form for adjectives. A separable verb split in the sentence (ruft … an) has both parts' lemma = the whole infinitive (anrufen). Reflexive verbs are stored without sich (sich freuen → freuen). Contractions (im, ins, am, zum, zur, beim, vom) are one token whose lemma is the preposition (in, an, zu, bei, von). In g, give a noun's article when it helps (\"the train, der\") and mention the case or form when it isn't the dictionary form, e.g. \"you (acc.)\", \"I went (past)\".",
  nl: "Dutch as spoken in the Netherlands, unless the learner's level description names Flanders (Belgium). Lemma = infinitive for verbs, singular for nouns (a diminutive keeps -je: biertje), base form for adjectives; every lemma is lower-case except names. A separable verb split in the sentence (bel … op) has both parts' lemma = the whole infinitive (opbellen). Reflexive verbs are stored without zich (zich vergissen → vergissen). In g, give a noun's article when it helps (\"the house, het\") and mention the tense or form when it isn't the dictionary form, e.g. \"I went (past)\".",
  ar: "Modern Standard Arabic (فصحى), not a dialect. Write every word fully vowelled with harakat (including case endings where natural). Lemma = vowelled dictionary form: past tense 3rd person masculine singular for verbs (كَتَبَ), singular indefinite without case ending for nouns (كِتَاب). Prefixes like وَ، الْ، بِ stay attached to their word as one token. Give a transliteration in x.",
};

const TOKEN_RULES = "Tokens: concatenating every t in order must give back the sentence exactly. Spaces and punctuation are their own tokens with l, g, r, x empty. Names get l = \"\".";

/** The words I know or am learning, as a compact list (most recent first, capped), plus "the N most common words"
    when I've said I know them (Words → Common words). */
export function knownList(s: AppState, lang: Lang, max = 700): string {
  const ws = s.words.filter((w) => w.lang === lang && !w.deletedAt && (w.status === "known" || w.status === "learning"))
    .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, max);
  const list = ws.map((w) => (lang === "ar" ? stripHarakat(w.lemma) : w.lemma)).join(", ");
  const top = s.settings.lang[lang].knownTop ?? 0;
  return top > 0 ? `${list ? `${list}, and ` : ""}the ${top.toLocaleString("en")} most common words of the language` : list;
}

// ── jobs ──────────────────────────────────────────────────────

const StoryZ = z.object({
  title: z.string(),
  title_tr: z.string(),
  new_words: z.array(z.string()).describe("lemmas of the words in the story that are not on the known list"),
  sentences: z.array(SentenceZ),
});

export async function writeStory(lang: Lang, o: { level: string; known: string; topic: string; lines: number; newWords: number; grammar?: Topic }) {
  const r = await ask(StoryZ, {
    effort: "medium",
    system: `You write graded reading for a language learner, in ${LANG_RULES[lang]}\n${TOKEN_RULES}\nThe learner says about their level: "${o.level}"`,
    user: [
      `Write a short, coherent story of about ${o.lines} sentences${o.topic.trim() ? ` about: ${o.topic.trim()}` : ""}.`,
      `Words the learner knows (dictionary forms): ${o.known || "(almost none yet)"}`,
      `Rules: at least 95% of the words must be from that list or basic grammar words. Use exactly ${o.newWords} new words, each one useful and common, and repeat each new word at least twice. Keep sentences short and natural; a little humour or a small twist is welcome. List the new words' lemmas in new_words.`,
      o.grammar ? `Grammar practice: the learner is studying "${o.grammar.title}" (${o.grammar.covers}). Use it naturally and often, in as many different forms as the story allows, and mark it in g (e.g. "coffee (acc.)").` : "",
    ].filter(Boolean).join("\n"),
  });
  return { title: r.title, titleTr: r.title_tr, newWords: r.new_words, sentences: r.sentences.map((x) => cleanSentence(lang, x)) };
}

const AnnotZ = z.object({ title_tr: z.string(), sentences: z.array(SentenceZ) });

/** Annotate a pasted text, a chunk of sentences at a time. */
export async function annotate(lang: Lang, lines: string[], onProgress?: (done: number) => void) {
  const out: Sentence[] = [];
  let titleTr = "";
  for (let i = 0; i < lines.length; i += 12) {
    const chunk = lines.slice(i, i + 12);
    const r = await ask(AnnotZ, {
      system: `You annotate texts for a language learner. Language: ${LANG_RULES[lang]}\n${TOKEN_RULES}`,
      user: `Annotate each of these ${chunk.length} sentences, in order, one entry per line. title_tr: a short English title for the text.\n\n${chunk.map((l, j) => `${j + 1}. ${l}`).join("\n")}`,
    });
    if (!titleTr) titleTr = r.title_tr;
    out.push(...r.sentences.map((x) => cleanSentence(lang, x)));
    onProgress?.(Math.min(lines.length, i + chunk.length));
  }
  return { titleTr, sentences: out };
}

const ExplainZ = z.object({
  lemma: z.string(),
  reading: z.string().describe("Japanese: hiragana reading of the lemma; others \"\""),
  translit: z.string().describe("romaji (Japanese) or transliteration (Arabic) of the lemma; Polish, Greek, Portuguese: \"\""),
  gloss: z.string().describe("English meaning(s), short"),
  pos: z.string().describe("part of speech, with gender for nouns or verb group for verbs"),
  explanation: z.string().describe("2–4 short sentences: what the word does in this sentence and the form it's in, in plain English for a beginner. Portuguese: say how it compares with the Spanish word when that helps, especially false friends"),
  root: z.string().describe("Arabic: the root letters separated by spaces (ك ت ب); others \"\""),
  hebrew: z.string().describe("Arabic: a real Hebrew cognate with its meaning if there is one, e.g. כָּתַב (write); otherwise \"\""),
});
export type Explanation = z.infer<typeof ExplainZ>;

export function explainWord(lang: Lang, tok: Token, s: Sentence, level: string) {
  return ask(ExplainZ, {
    system: `You explain words to a language learner. Language: ${LANG_RULES[lang]}\nThe learner says about their level: "${level}". The learner reads Hebrew and English.`,
    user: `Sentence: ${s.tokens.map((t) => t.t).join("")}\nTranslation: ${s.tr}\nExplain the word: ${tok.t}`,
  });
}

const NextWordsZ = z.object({
  words: z.array(z.object({
    lemma: z.string(), reading: z.string(), translit: z.string(), gloss: z.string(), pos: z.string(),
    note: z.string().describe("a short grammar note or mnemonic; \"\" if none"),
    root: z.string(), hebrew: z.string(),
    example: SentenceZ.describe("one short example sentence that uses mostly known words"),
  })),
});

/** The next most useful words I don't have yet. */
export async function suggestWords(lang: Lang, o: { level: string; have: string; count: number; topic?: string }) {
  const r = await ask(NextWordsZ, {
    system: `You pick vocabulary for a language learner. Language: ${LANG_RULES[lang]}\n${TOKEN_RULES} (for the example sentences)\nThe learner says about their level: "${o.level}". The learner reads Hebrew; for Arabic give a real Hebrew cognate when one exists (else ""), and the root.`,
    user: `Words the learner already has: ${o.have || "(none)"}\nSuggest the ${o.count} most frequent, useful words they don't have yet${o.topic ? `, around the topic: ${o.topic}` : ""}, roughly in order of frequency. Japanese: reading in hiragana, translit in romaji. Arabic: lemma fully vowelled, translit in Latin letters. Polish, Greek and Portuguese: translit "". Portuguese: words as used in Portugal; in note, flag a Spanish false friend or a word that differs from Brazil, else "".`,
  });
  return r.words.map((w) => ({ ...w, example: cleanSentence(lang, w.example) }));
}

/** Meanings, notes and examples for words picked from the frequency list (the next most common ones I don't have).
    Claude leaves out names, interjections and anything that isn't a word of the language, and may correct the form. */
export async function describeWords(lang: Lang, o: { level: string; lemmas: string[]; want: number }) {
  const r = await ask(NextWordsZ, {
    system: `You write vocabulary entries for a language learner. Language: ${LANG_RULES[lang]}\n${TOKEN_RULES} (for the example sentences)\nThe learner says about their level: "${o.level}". The learner reads Hebrew; for Arabic give a real Hebrew cognate when one exists (else ""), and the root.`,
    user: [
      `These are the most common words the learner doesn't have yet, most common first, from a frequency list of film and TV subtitles (lemmatised by a program, so a form may be off):`,
      o.lemmas.join(", "),
      `Write an entry for each one that is a real, useful word of the language, in the same order, at most ${o.want}. Skip names, interjections and fillers (oh, hey), English words, and anything that isn't a word of the language. Give each lemma in the dictionary form the rules above ask for (Arabic fully vowelled, German nouns capitalised, Russian with its stress mark, Spanish and Italian pronominal verbs with -se / -si only when that's how the word is used).`,
      `Japanese: reading in hiragana, translit in romaji. Arabic: translit in Latin letters. Polish, Greek and Portuguese: translit "". Portuguese: in note, flag a Spanish false friend or a word that differs from Brazil, else "".`,
    ].join("\n"),
  });
  return r.words.map((w) => ({ ...w, example: cleanSentence(lang, w.example) }));
}

const GlossesZ = z.object({
  words: z.array(z.object({
    n: z.number().describe("the word's number from the list"),
    gloss: z.string().describe("short English meaning(s), the most common first, like a learner's dictionary: \"to eat\", \"cat\", \"quiet; calm\". A name: what it is, e.g. \"Tanaka (surname)\"; a fragment or ending: what it is, e.g. \"(past form of だ)\""),
    pos: z.string().describe("kind of word, short: noun, verb (ru), verb (u), i-adjective, na-adjective, adverb, particle, pronoun, name…"),
    reading: z.string().describe("Japanese: the usual hiragana reading of the dictionary form (correct the one given when it is wrong for the word's usual meaning); other languages: \"\""),
    translit: z.string().describe("Japanese: romaji of that reading; Arabic: transliteration in Latin letters; other languages: \"\""),
  })),
});

/** Meanings for words I have without one (imported word lists): a short gloss, the kind of word, and (Japanese) the
    usual reading and romaji, for a batch of words. Answers come back by number, so a changed form can't mismatch. */
export async function glossWords(lang: Lang, o: { level: string; words: { lemma: string; reading?: string }[] }) {
  const r = await ask(GlossesZ, {
    system: `You write short dictionary glosses for a language learner's word list. Language: ${LANG_RULES[lang]}\nThe learner says about their level: "${o.level}".`,
    user: [
      `Give every word below its meaning, numbered as given, one entry each, in the same order. The list came from another app, so a few entries are names, fragments or misread words: gloss them for what they are.`,
      ...o.words.map((w, i) => `${i + 1}. ${w.lemma}${w.reading && w.reading !== w.lemma ? ` (${w.reading})` : ""}`),
    ].join("\n"),
    maxTokens: 16000,
  });
  return r.words.filter((w) => Number.isInteger(w.n) && w.n >= 1 && w.n <= o.words.length && w.gloss.trim());
}

/** A tiny request to check the key and model. */
export async function testKey() {
  const r = await ask(z.object({ ok: z.string() }), { system: "Reply with ok = \"yes\".", user: "Test." , maxTokens: 2000 });
  return r.ok;
}

// ── conversation ──────────────────────────────────────────────

const TurnZ = z.object({
  fix: z.object({
    needed: z.boolean().describe("true if the learner's last message had a mistake or sounded unnatural"),
    better: z.string().describe("the corrected, natural version of the learner's last message in the target language; \"\" if not needed"),
    why: z.string().describe("one short sentence in English on what was wrong; \"\" if not needed"),
    topic: z.string().describe("the id of the grammar topic the mistake is about, from the list given; \"\" if none fits or no fix"),
  }),
  reply: SentenceZ.describe("your next line in the conversation, as one sentence entry (it may contain two short sentences)"),
  heard: z.array(z.object({
    heard: z.string().describe("the word as the speech recogniser wrote it, exactly as it appears in the learner's last line"),
    meant: z.string().describe("the word the learner most likely said, in the form the sentence needs"),
    lemma: z.string().describe("the dictionary form of meant, written as the token rules ask for l"),
  })).describe("only when the learner's last line was said aloud: words in it that look misheard by the speech recogniser (likely a pronunciation slip), at most 3, clear cases only; [] otherwise"),
});

export interface ChatLine { who: "me" | "them"; text: string; spoken?: boolean; alts?: string[] }

/** Folded for comparing a flagged word with the line: lower case, no accents or vowel marks. */
const loose = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f\u064B-\u065F\u0670]/g, "").toLowerCase().trim();

/** The grammar topics as "id: title" lines, for Claude to tag a correction with ("" when the language has none). */
function topicLines(topics: Topic[] | undefined): string {
  return topics?.length ? `Grammar topics (for the topic field): ${topics.map((t) => `${t.id} = ${t.title}`).join("; ")}` : "There are no grammar topics: leave topic \"\".";
}

export async function chatTurn(lang: Lang, o: { level: string; known: string; scenario: string; lines: ChatLine[]; topics?: Topic[] }) {
  const lastLine = o.lines[o.lines.length - 1];
  const spoken = lastLine?.who === "me" && !!lastLine.spoken ? lastLine : undefined;
  const transcript = o.lines.map((l) => {
    if (l !== spoken) return `${l.who === "me" ? "Learner" : "You"}: ${l.text}`;
    const alts = l.alts?.length ? `; the recogniser's other guesses: ${l.alts.map((a) => `"${a}"`).join(", ")}` : "";
    return `Learner (said aloud, as the speech recogniser wrote it${alts}): ${l.text}`;
  }).join("\n");
  const r = await ask(TurnZ, {
    cache: true, // the same rules, scene and word list every turn of a chat: later turns read it from the cache
    system: [
      `You are a friendly conversation partner for a language learner, speaking ${LANG_RULES[lang]}`,
      TOKEN_RULES,
      `Role-play this scene, staying in character: ${o.scenario}`,
      `The learner says about their level: "${o.level}". Words they know: ${o.known || "(very few)"}`,
      "Speak at their level: one or two short sentences, mostly words they know, and end with a question or a prompt so they have something to answer. Never switch to English in your reply.",
      "If the learner writes in English or Hebrew, they're stuck: reply in the target language with the phrase they need, simply.",
      "Correct the learner's last message only for real mistakes or clearly unnatural phrasing; ignore missing accents or vowel marks.",
      "When the last message was said aloud, it is the speech recogniser's text. In `heard`, list the words the recogniser seems to have misheard: not a word of the language, a word that sounds close to one that fits the sentence far better, or a word its other guesses disagree on, with what the learner most likely said. These are pronunciation hints, so only clear cases, at most 3, usually none. Judge `fix` as if the learner said what they meant: a misheard word is not a grammar mistake. Answer what they meant. When the message was typed, `heard` is [].",
      topicLines(o.topics),
    ].join("\n"),
    user: transcript ? `Conversation so far:\n${transcript}\n\nYour turn.` : "Start the conversation with your first line.",
  });
  const line = spoken ? loose(spoken.text) : "";
  const heard = spoken
    ? r.heard.map((h) => ({ heard: h.heard.trim(), meant: h.meant.trim(), lemma: h.lemma.trim() }))
      .filter((h) => h.heard && h.meant && loose(h.heard) !== loose(h.meant) && line.includes(loose(h.heard))).slice(0, 3)
    : [];
  return {
    heard,
    reply: cleanSentence(lang, r.reply),
    fix: r.fix.needed && r.fix.better.trim() ? { better: r.fix.better.trim(), why: r.fix.why.trim(), ...(validTopic(o.topics, r.fix.topic) ? { topic: r.fix.topic } : {}) } : undefined,
  };
}

const ReviewZ = z.object({
  summary: z.string().describe("2–3 encouraging sentences in English: what went well, one thing to work on"),
  points: z.array(z.object({
    said: z.string().describe("what the learner wrote"),
    better: z.string().describe("the natural version in the target language"),
    tr: z.string().describe("English meaning of the better version"),
    why: z.string().describe("short English explanation"),
    topic: z.string().describe("the id of the grammar topic the mistake is about, from the list given; \"\" if none fits"),
  })).describe("the learner's most useful mistakes, at most 5"),
  words: z.array(z.object({ lemma: z.string(), reading: z.string(), translit: z.string(), gloss: z.string(), pos: z.string() }))
    .describe("up to 5 words from the conversation worth learning that aren't on the known list"),
});

export async function reviewChat(lang: Lang, o: { level: string; known: string; scenario: string; lines: ChatLine[]; topics?: Topic[] }) {
  const r = await ask(ReviewZ, {
    system: `You coach a language learner after a practice conversation in ${LANG_RULES[lang]}\nThe learner says about their level: "${o.level}". Words they know: ${o.known || "(very few)"}\n${topicLines(o.topics)}`,
    user: `Scene: ${o.scenario}\n\n${o.lines.map((l) => `${l.who === "me" ? "Learner" : "Partner"}: ${l.text}`).join("\n")}\n\nReview it.`,
  });
  return { ...r, points: r.points.map((p) => ({ ...p, topic: validTopic(o.topics, p.topic) ? p.topic : "" })) };
}

const validTopic = (topics: Topic[] | undefined, id: string) => !!id && !!topics?.some((t) => t.id === id);

// ── grammar ───────────────────────────────────────────────────

const TableZ = z.object({
  title: z.string().describe("what the table shows, in English"),
  cols: z.array(z.string()).describe("column headings; the first one heads the row-heading column (e.g. \"case\" or \"person\")"),
  rows: z.array(z.object({
    head: z.string().describe("row heading (e.g. \"accusative\", \"ja\", \"ich\")"),
    cells: z.array(z.string()).describe("one cell per column after the first, in the target language; \"–\" where there is no form"),
  })),
  note: z.string().describe("one short line under the table, or \"\""),
});

const DrillZ = z.object({
  sentence: z.string().describe("a short, natural sentence in the target language with exactly one gap written ___ where the answer goes"),
  base: z.string().describe("the dictionary form of the word(s) to put into the right form, shown in brackets after the sentence; \"\" if the gap isn't a form of a given word"),
  hint: z.string().describe("what's asked, in 1–3 English words (\"accusative\", \"we, past\", \"after mit\")"),
  answer: z.string().describe("exactly what fills the gap"),
  alts: z.array(z.string()).describe("other fillings that are just as right; [] if none"),
  tr: z.string().describe("English translation of the whole sentence"),
  why: z.string().describe("one short English sentence: why this form"),
  reading: z.string().describe("Japanese: the whole sentence in hiragana, with ___ for the gap; Arabic: the whole sentence in Latin transliteration with ___ for the gap; other languages: \"\""),
  answer_reading: z.string().describe("Japanese: the answer in hiragana; Arabic: the answer in Latin transliteration, case ending included (kitāba); other languages: \"\""),
});

function grammarSystem(lang: Lang, level: string) {
  return [
    `You are an expert teacher of ${LANG[lang].name} grammar, writing for one learner. Language: ${LANG_RULES[lang]}`,
    TOKEN_RULES,
    `The learner says about their level: "${level}". They read Hebrew and English; compare with Hebrew or English only where it really helps.`,
    "Accuracy comes first: every form in every table, example and answer must be correct standard usage. Check each one before you write it.",
    lang === "ru" ? "Russian: put the stress mark (U+0301) on every word of two or more syllables everywhere: table cells, examples, drill sentences, answers, mistakes." : "",
    lang === "ja" ? "Japanese: in table cells and mistakes, follow every form that has kanji with its hiragana reading in brackets: 食べます (たべます). Use kanji only for common words." : "",
    lang === "ar" ? "Arabic: write every form fully vowelled. In table cells follow each form with its transliteration in brackets: كَتَبْتُ (katabtu). Exercises on case endings must show the ending in answer_reading." : "",
    "Write in plain, friendly English for a learner, short sentences, no jargon without explaining it.",
  ].filter(Boolean).join("\n");
}

const LessonZ = z.object({
  intro: z.array(z.string()).describe("3–6 short paragraphs explaining the point: what it is, when it's used, how the forms are made. May use **bold** for key terms; target-language words written as they are"),
  tables: z.array(TableZ).describe("1–4 tables of the forms (endings, or a word in every person / case), small enough for a phone: at most 5 columns"),
  examples: z.array(z.object({
    sentence: SentenceZ,
    focus: z.array(z.string()).describe("the t of each token in the sentence that shows the point, exactly as written there"),
  })).describe("6–8 short example sentences that show the point, using mostly words the learner knows"),
  compare: z.string().describe("one short paragraph on how Hebrew or English does this, if that genuinely helps; else \"\""),
  mistakes: z.array(z.object({ wrong: z.string(), right: z.string(), why: z.string() })).describe("2–4 typical mistakes of English or Hebrew speakers, wrong and right in the target language"),
  drills: z.array(DrillZ).describe("12 exercises from easy to harder, covering every form in the tables; mostly known words"),
});

/** Drills get ids unique to the batch (time + index), so a rewritten lesson's drills never take over the progress
    of the old ones. */
function cleanDrills(raw: z.infer<typeof DrillZ>[]): Drill[] {
  const stamp = Date.now().toString(36);
  const ok = raw.filter((d) => d.sentence.includes("___") && d.answer.trim());
  return ok.map((d, i) => ({
    id: `${stamp}-${i + 1}`, sentence: d.sentence.trim(), base: d.base.trim(), hint: d.hint.trim(), answer: d.answer.trim(),
    alts: d.alts.map((a) => a.trim()).filter(Boolean), tr: d.tr.trim(), why: d.why.trim(),
    ...(d.reading.trim() ? { reading: d.reading.trim() } : {}), ...(d.answer_reading.trim() ? { answerReading: d.answer_reading.trim() } : {}),
  }));
}

const cleanTable = (t: z.infer<typeof TableZ>): GTable => ({
  title: t.title.trim(), cols: t.cols, rows: t.rows.filter((r) => r.head.trim() || r.cells.some((c) => c.trim())), ...(t.note.trim() ? { note: t.note.trim() } : {}),
});

/** A grammar lesson's request (always Claude Opus 5.5). */
function lessonAsk(lang: Lang, topic: Topic, o: { level: string; known: string }): AskOpts {
  return {
    model: "claude-opus-5-5", effort: "high", maxTokens: 64000, stream: true,
    system: grammarSystem(lang, o.level),
    user: [
      `Write a lesson on: ${topic.title} (${topic.level}).`,
      `It has to cover: ${topic.covers}`,
      `Words the learner knows (use them in examples and exercises where you can): ${o.known || "(very few yet)"}`,
      "Exercises: each tests one form from the lesson; vary persons, genders, numbers and verbs; never two with the same answer.",
    ].join("\n"),
  };
}

function lessonResult(lang: Lang, r: z.infer<typeof LessonZ>) {
  return {
    intro: r.intro.map((p) => p.trim()).filter(Boolean),
    tables: r.tables.map(cleanTable),
    examples: r.examples.map((e) => {
      const sn = cleanSentence(lang, e.sentence);
      const want = new Set(e.focus.map((f) => f.trim()));
      return { s: sn, focus: sn.tokens.flatMap((t, i) => (t.l && want.has(t.t) ? [i] : [])) };
    }),
    compare: r.compare.trim(),
    mistakes: r.mistakes.filter((m) => m.right.trim()),
    drills: cleanDrills(r.drills),
  };
}

/** A grammar lesson for one topic (always Claude Opus 5.5). */
export async function writeLesson(lang: Lang, topic: Topic, o: { level: string; known: string }) {
  return lessonResult(lang, await ask(LessonZ, lessonAsk(lang, topic, o)));
}
export const lessonJob = (lang: Lang, topic: Topic, o: { level: string; known: string }) => serverRequest(LessonZ, lessonAsk(lang, topic, o));
export const lessonFromServer = (lang: Lang, msg: ServerMessage) => lessonResult(lang, serverAnswer(LessonZ, msg));

const MoreDrillsZ = z.object({ drills: z.array(DrillZ).describe("new exercises, none repeating one the learner already has") });

/** More exercises for a lesson, unlike the ones it has. */
export async function moreDrills(lang: Lang, topic: Topic, o: { level: string; known: string; have: Drill[]; count?: number }) {
  const r = await ask(MoreDrillsZ, {
    model: "claude-opus-5-5", effort: "medium", maxTokens: 20000,
    system: grammarSystem(lang, o.level),
    user: [
      `Topic: ${topic.title}. It covers: ${topic.covers}`,
      `Words the learner knows: ${o.known || "(very few yet)"}`,
      `Exercises the learner already has (don't repeat these sentences or answers):\n${o.have.map((d) => `- ${d.sentence} → ${d.answer}`).join("\n")}`,
      `Write ${o.count ?? 10} new exercises, from easy to harder.`,
    ].join("\n"),
  });
  return cleanDrills(r.drills);
}

const FormsZ = z.object({
  lemma: z.string().describe("the dictionary form of the word asked about (the infinitive, the nominative singular…), as a dictionary of the language lists it; if the learner typed an inflected form, the word it comes from"),
  gloss: z.string().describe("a short English meaning of the word"),
  tables: z.array(TableZ).describe("the word's full paradigm, as tables small enough for a phone (at most 5 columns): nouns by case × number, adjectives by case × gender/number, verbs by person × tense (present, past, future; also the imperative and for Polish/Russian the aspect partner). [] if the word doesn't change"),
  note: z.string().describe("one or two lines: gender, aspect partner, stem changes or irregularities worth knowing; \"\" if none"),
  chapter: z.string().describe("the id of the one chapter from the learner's forms book (listed in the request) whose rules this word follows, or which lists it as an exception; \"\" if none fits"),
  rule: z.string().describe("one line: which pattern of that chapter the word follows (e.g. 'a -ać verb like czytać'), or what makes it an exception; \"\" if no chapter fits"),
});

/** Every form of one word (always Claude Opus 5.5). `chapters`: the language's forms book, so the answer can name the
    chapter whose rule the word follows (an unknown id comes back as ""). */
export async function wordForms(lang: Lang, w: { lemma: string; gloss: string; pos?: string }, level: string, chapters: { id: string; title: string }[] = []) {
  const r = await ask(FormsZ, {
    model: "claude-opus-5-5", effort: "medium", maxTokens: 20000,
    system: grammarSystem(lang, level),
    user: [
      `Give every form of: ${w.lemma}${w.gloss || w.pos ? ` (${[w.gloss, w.pos].filter(Boolean).join(", ")})` : ""}.`,
      chapters.length ? `The learner's forms book has these chapters (id: title):\n${chapters.map((c) => `${c.id}: ${c.title}`).join("\n")}` : "",
    ].filter(Boolean).join("\n\n"),
  });
  const chapter = chapters.some((c) => c.id === r.chapter.trim()) ? r.chapter.trim() : "";
  return {
    lemma: r.lemma.trim() || w.lemma, gloss: r.gloss.trim(),
    tables: r.tables.map(cleanTable), note: r.note.trim(),
    chapter, rule: chapter ? r.rule.trim() : "",
  };
}

// ── build-up sessions ─────────────────────────────────────────

const StepZ = z.object({
  note: z.string().describe("what the teacher says before the prompt, in spoken English: it TEACHES the new piece before the learner has to use it (says the word in the language, what it means, and models it in one short example with its meaning), or points out a pattern with an example; every word of the language in it is marked [[word]] (Japanese [[word|kana]], Arabic [[word|Latin]]) so the app can say it in the language's voice; two to four short sentences; \"\" for steps that only combine pieces already taught"),
  en: z.string().describe("the English sentence the learner says in the language; when English is ambiguous add a hint in brackets: (to a friend), (formal), (a woman speaking), (plural you)"),
  answer: z.string().describe("the most natural way to say it in the target language, as a native speaker would"),
  alts: z.array(z.string()).describe("other ways that are just as right (word order, a dropped pronoun, the other gender if the hint allows it); [] if none"),
  reading: z.string().describe("Japanese: the answer in hiragana; Arabic: the answer in Latin transliteration (with long vowels marked: anā urīdu); other languages: \"\""),
  fresh: z.string().describe("the new piece this step brings in, as 'target = English' (θέλω = I want; -s ending = you …); \"\" when the step only combines pieces already met"),
});

const BuildZ = z.object({
  title: z.string().describe("a short English title for what this session builds, e.g. \"I want, I can, I have to\""),
  pieces: z.array(z.string()).describe("every new piece this session brings in, in the order they come, each exactly 'target = English': the language's word, ending or short example on the left (no English there), its meaning or the rule in a few words on the right (هَذَا = this (masculine); بَيْتٌ كَبِيرٌ = a big house: the adjective comes after); no [[ ]] marks here"),
  topics: z.array(z.string()).describe("ids from the grammar topic list that this session touches; [] if none"),
  steps: z.array(StepZ).describe("45–60 steps, short sentences first, growing into longer combinations"),
});

/** What the notes may lean on, from what I already know. */
const BUILD_BRIDGE: Partial<Record<Lang, string>> = {
  ar: "The learner reads Hebrew: in notes, point out shared roots and patterns (كَتَبَ and כתב, the same binyan-like patterns, the article like ה-) when that makes a piece easier to work out. Give the Hebrew in Hebrew letters.",
  pt: "The learner speaks Spanish well: in notes, say when Portuguese works like Spanish (so it comes for free) and warn where it differs (false friends, the European Portuguese forms and pronunciation, tu with its verb forms, estar a + infinitive, pronouns after the verb).",
  el: "In notes, point out English words that come from Greek (τηλέφωνο telephone, θέατρο theatre) when they help to remember a word.",
  ja: "Use the polite ます / です forms unless the hint says (casual). In notes, point out loanwords from English (コーヒー) when they help. Write the answer with common kanji.",
  pl: "In notes, point out Polish words that look like English or international ones (telefon, kawa) when they help.",
};

type BuildIn = { level: string; known: string; n: number; before: { n: number; title: string; pieces: string[] }[]; wish: string; topics: Topic[] };

/** A build-up session's request (always Claude Opus 5.5). `before`: the earlier sessions, oldest first. */
function buildAsk(lang: Lang, o: BuildIn): AskOpts {
  return {
    model: "claude-opus-5-5", effort: "medium", maxTokens: 32000, stream: true,
    system: [
      `You are a teacher of ${LANG[lang].name} writing an audio lesson for one learner. Language: ${LANG_RULES[lang]}`,
      "Teach in the style of the best audio courses that build a language with the learner (the Michel Thomas way): the learner never memorises; you bring in one small piece at a time (a word, an ending, a pattern) and straight away have them use it, combined with everything they already have, by saying English sentences in the language. The learner works each sentence out, says it aloud, then hears the right answer.",
      "Teach first, then let the learner build: the learner must never be asked for a word, ending or pattern they haven't heard in a note. Each new piece gets a note on the step where it first appears, and that note does three things, as a teacher would out loud: (1) says the piece in the language and what it means (\"The word for 'and' is [[وَ|wa]].\"), (2) explains briefly how it works, as something to notice, leaning on what the learner already knows, (3) models it once in a short example the learner hears, with its meaning (\"So 'a house and a book' is [[بَيْتٌ وَكِتَابٌ|baytun wa-kitābun]].\"). Only then does that step's prompt ask for a sentence that is like the example but not the same one; the next prompts vary it, a little further each time.",
      "Rules: every prompt must be answerable from the pieces taught so far (this session's and the earlier sessions'). Bring in one piece at a time and give it at least three or four prompts before the next new piece. Explain structure briefly, in friendly spoken English (no tables, no jargon without explaining it). Start each new piece with very short sentences, then grow them. Keep bringing back pieces from earlier steps and earlier sessions every few steps, mixed with the new ones, so nothing is left behind. Prefer useful, everyday sentences. Notes are spoken aloud: write them to be heard (no lists, no symbols other than the marks).",
      `Marks: in a note, write every word, ending or phrase of ${LANG[lang].name} inside [[ ]], in its normal spelling${lang === "ja" ? ", with its reading in hiragana after a bar: [[水|みず]], [[です|です]]" : lang === "ar" ? ", fully vowelled, with its transliteration after a bar: [[أَنْتِ|anti]]" : ""}. A bare ending is marked with the word it sits on, so it can be said: [[kawę]] rather than [[-ę]]. Everything outside the marks is spoken by an English voice, so never put ${LANG[lang].name} outside them${lang === "ar" ? "; Hebrew stays unmarked, in Hebrew letters (it is shown, not spoken)" : ""}.`,
      BUILD_BRIDGE[lang] ?? "",
      lang === "ar" ? "Arabic: write every answer fully vowelled." : "",
      `The learner says about their level: "${o.level}".`,
      "Accuracy comes first: every answer must be correct, natural standard usage. Check each one before you write it.",
    ].filter(Boolean).join("\n"),
    user: [
      `Write session ${o.n} of the course.`,
      o.before.length
        ? `Earlier sessions and the pieces they brought in (build on these and recycle them):\n${o.before.map((b) => `${b.n}. ${b.title}: ${b.pieces.join("; ")}`).join("\n")}`
        : "This is the first session: start from what a beginner needs first, and from the words the learner already knows.",
      `Words the learner knows or is learning (use them freely): ${o.known || "(very few yet)"}`,
      o.wish.trim() ? `The learner would like this session to include: ${o.wish.trim()}` : "",
      `Grammar topic list (for "topics"): ${o.topics.map((t) => `${t.id} = ${t.title}`).join("; ")}`,
    ].filter(Boolean).join("\n"),
  };
}

/** `topics`: the language's grammar topic ids (others are dropped). */
function buildResult(lang: Lang, r: z.infer<typeof BuildZ>, topics: string[]) {
  const ids = new Set(topics);
  const steps: BuildStep[] = r.steps.filter((st) => st.en.trim() && st.answer.trim()).map((st) => ({
    note: st.note.trim(), en: st.en.trim(), answer: st.answer.trim(), alts: st.alts.map((a) => a.trim()).filter(Boolean),
    ...(st.reading.trim() && (lang === "ja" || lang === "ar") ? { reading: st.reading.trim() } : {}),
    ...(st.fresh.trim() ? { fresh: st.fresh.trim() } : {}),
  }));
  if (!steps.length) throw new ClaudeError("Claude's session came back empty. Try again.");
  return { title: r.title.trim(), pieces: r.pieces.map((p) => p.trim()).filter(Boolean), topics: [...new Set(r.topics.filter((t) => ids.has(t)))], steps };
}

/** One build-up session (always Claude Opus 5.5). */
export async function writeBuild(lang: Lang, o: BuildIn) {
  return buildResult(lang, await ask(BuildZ, buildAsk(lang, o)), o.topics.map((t) => t.id));
}
export const buildJob = (lang: Lang, o: BuildIn) => serverRequest(BuildZ, buildAsk(lang, o));
export const buildFromServer = (lang: Lang, msg: ServerMessage, topics: string[]) => buildResult(lang, serverAnswer(BuildZ, msg), topics);
