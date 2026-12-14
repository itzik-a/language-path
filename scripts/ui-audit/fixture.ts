/* The UI audit's made-up state: the app's own first state (starter words and stories in every language) plus what
   use and Claude would add: words being learnt and known, a read story, a conversation with corrections and a
   review, a grammar lesson with drills (the first topic), a build-up session, two weeks of progress, an imported
   file. Built from the starter stories, so every language shows its own script, direction and readings. Nothing in
   it is mine. */
import { seedState } from "../../src/data/seed";
import type { FormsBook } from "../../src/data/forms";
import { topicsFor } from "../../src/data/grammar";
import { BUILD_LANGS } from "../../src/state/build";
import { sentenceText } from "../../src/lib/tokens";
import type { Source } from "../../src/lib/library";
import { LANGS, type AppState, type Build, type Chat, type DayLog, type Lang, type Lesson, type Sentence, type Text } from "../../src/types";

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const DEVICE = "auditdev";
const BOOKS = import.meta.glob<{ default: FormsBook }>("../../src/data/forms/*.ts", { eager: true });

/** A line's words with their readings: Japanese kana, Arabic Latin letters, else the text. */
function reading(lang: Lang, s: Sentence): string | undefined {
  if (lang === "ja") return s.tokens.map((t) => t.r ?? t.t).join("");
  // in Latin letters, as Claude writes it; the starter stories have none, so then no reading at all
  if (lang === "ar") return s.tokens.some((t) => t.l && !t.x) ? undefined : s.tokens.map((t) => t.x ?? t.t).join("");
  return undefined;
}

/** The line with its first longer word as the gap, for a drill. */
function gap(lang: Lang, s: Sentence) {
  const i = s.tokens.findIndex((t, k) => t.l && k > 0 && t.t.length > 1) >= 0 ? s.tokens.findIndex((t, k) => t.l && k > 0 && t.t.length > 1) : s.tokens.findIndex((t) => t.l);
  const tok = s.tokens[i];
  const sentence = s.tokens.map((t, k) => (k === i ? "___" : t.t)).join("");
  const r = reading(lang, s);
  const rTok = lang === "ja" ? tok.r ?? tok.t : lang === "ar" ? tok.x ?? tok.t : undefined;
  return {
    sentence, answer: tok.t, base: tok.l && tok.l !== tok.t ? tok.l : "", hint: tok.g ?? "",
    ...(r ? { reading: s.tokens.map((t, k) => (k === i ? "___" : lang === "ja" ? t.r ?? t.t : t.x ?? t.t)).join(""), answerReading: rTok } : {}),
  };
}

function lesson(lang: Lang, story: Text, now: number): Lesson | null {
  const topic = topicsFor(lang)[0];
  if (!topic) return null;
  const words = story.sentences.flatMap((s) => s.tokens.filter((t) => t.l && t.t.trim().length > 1)).slice(0, 12);
  const cell = (t: (typeof words)[number]) => (lang === "ja" && t.r ? `${t.t} (${t.r})` : lang === "ar" && t.x ? `${t.t} (${t.x})` : t.t);
  return {
    id: `g_${topic.id}`, updatedAt: now, lang, topic: topic.id, model: "claude-opus-5-5", writtenOn: ymd(now),
    intro: [
      `This is a made-up lesson for the layout check: **${topic.title}**. It has the parts a real lesson has: paragraphs, a table, examples, a comparison, common mistakes and drills.`,
      "A second paragraph, a little longer, so the text wraps over several lines on a phone and the spacing between paragraphs shows. *Italic* and **bold** words, as Claude writes them.",
    ],
    tables: [
      { title: "Forms", cols: ["Word", "Form 1", "Form 2", "Form 3"], rows: [0, 3, 6, 9].filter((k) => words[k]).map((k) => ({ head: words[k].g ?? words[k].t, cells: [cell(words[k]), cell(words[k + 1] ?? words[k]), cell(words[k + 2] ?? words[k])] })), note: "A note under the table." },
    ],
    examples: story.sentences.slice(0, 3).map((s) => ({ s, focus: [s.tokens.findIndex((t) => t.l)] })),
    compare: lang === "ar" ? "Hebrew does the same: כתב, כותב, מכתב share a root, as كتب does here." : "English does something similar, but not quite: compare the examples above with their translations.",
    mistakes: story.sentences.slice(3, 5).map((s) => ({ wrong: sentenceText(s).replace(/\S+$/, "…"), right: sentenceText(s), why: "The ending changes here; a short reason, as a real lesson gives it." })),
    drills: story.sentences.slice(0, 5).map((s, k) => ({ id: `d${k}`, ...gap(lang, s), alts: [], tr: s.tr, why: "Why that form, in one short sentence." })),
  };
}

function chat(lang: Lang, story: Text, now: number): Chat {
  const [a, b, c, d] = story.sentences;
  const them = (s: Sentence, at: number) => ({ who: "them" as const, text: sentenceText(s), tokens: s.tokens, tr: s.tr, at });
  // a word the mic "misheard" in my first line: another word of the story stands in for what the recogniser wrote
  const meant = b.tokens.find((t) => t.l), other = c.tokens.find((t) => t.l && t.t !== meant?.t);
  const heard = meant && other ? { spoken: true as const, heard: [{ heard: other.t, meant: meant.t, lemma: meant.l! }] } : {};
  return {
    id: `ch_audit_${lang}`, updatedAt: now - 3600_000, lang, scenario: "Ordering at a café", createdOn: ymd(now),
    turns: [
      them(a, now - 3600_000),
      { who: "me", text: sentenceText(b), at: now - 3500_000, fix: { better: sentenceText(b), why: "A small correction with a reason, long enough to wrap onto a second line on a phone.", topic: topicsFor(lang)[0]?.id }, ...heard },
      them(c, now - 3400_000),
      { who: "me", text: sentenceText(d ?? b), at: now - 3300_000 },
    ],
    review: { summary: "A made-up review: you kept the conversation going and asked good questions. Two things to work on.", points: [
      { said: sentenceText(b), better: sentenceText(b), why: "The same point as in the conversation.", topic: topicsFor(lang)[0]?.id },
      { said: sentenceText(d ?? c), better: sentenceText(d ?? c), why: "Word order: a second short reason." },
    ] },
  };
}

/** A teaching note as Claude writes one: the new word (marked, so it's said in the language's voice), then a model. */
function teachNote(lang: Lang, s: Sentence): string {
  const tok = s.tokens.find((t) => t.l);
  const mark = (t: string, r?: string) => `[[${t}${(lang === "ja" || lang === "ar") && r ? `|${r}` : ""}]]`;
  return `The word for '${tok?.g ?? "this"}' is ${mark(tok?.t ?? "", tok?.r)}. It works like this, and Hebrew has את for it. So the whole sentence is ${mark(sentenceText(s), reading(lang, s))}.`;
}

function build(lang: Lang, story: Text, now: number): Build {
  const steps = story.sentences.flatMap((s, k) => [
    { note: k === 0 || k === 2 ? teachNote(lang, s) : "", en: s.tr, answer: sentenceText(s), alts: [], ...(reading(lang, s) ? { reading: reading(lang, s) } : {}), ...(k % 3 === 0 ? { fresh: `${s.tokens.find((t) => t.l)?.t ?? ""} = ${s.tokens.find((t) => t.l)?.g ?? ""}` } : {}) },
  ]);
  return {
    id: `b_${lang}_1`, updatedAt: now, lang, n: 1, title: "First pieces: I want, I have", steps,
    pieces: [
      ...steps.filter((s) => s.fresh).map((s) => s.fresh!),
      "no word for 'am / is / are' = just put the words side by side",
      `${steps[1]?.answer ?? ""} = ${steps[1]?.en ?? ""}: the ending on both words`,
    ], topics: topicsFor(lang).slice(0, 1).map((t) => t.id),
    at: 2, missed: [1], model: "claude-opus-5-5", writtenOn: ymd(now - DAY),
  };
}

export function fixtureState(now = Date.now()): AppState {
  const s = seedState();
  const today = ymd(now);
  for (const lang of LANGS) {
    const story = s.texts.find((t) => t.lang === lang)!;
    // words: the first ten being learnt (started over the last days), the next five known
    s.words.filter((w) => w.lang === lang).forEach((w, k) => {
      if (k < 10) { w.status = "learning"; w.startedOn = ymd(now - (10 - k) * DAY); }
      else if (k < 15) w.status = "known";
      w.updatedAt = now;
    });
    // the first word being learnt has its forms ("All forms"), with the chapter it follows: a book chapter's first table
    const ch = BOOKS[`../../src/data/forms/${lang}.ts`]?.default.chapters[0];
    const first = s.words.find((w) => w.lang === lang && w.status === "learning");
    if (ch && first) first.forms = { tables: ch.tables.slice(0, 1), note: "A **regular** word: it follows the pattern.", chapter: ch.id, rule: "the usual endings, like the table's", at: now };
    // a second story, read, with a listening check half done
    s.texts.push({ ...story, id: `t_audit_${lang}`, title: story.title + " II", source: "claude", prompt: "a day at the market", createdOn: ymd(now - 2 * DAY), readAt: now - DAY, listens: 2, heard: story.sentences.map((_, k) => (k % 3) + 1), updatedAt: now - DAY } as Text);
    const done = chat(lang, story, now);
    s.chats.push(done);
    // and one going on: no review yet, the last line Claude's (so opening it asks Claude for nothing)
    s.chats.push({ ...done, id: `ch_audit_open_${lang}`, scenario: "Asking the way to the station", review: undefined, turns: done.turns.slice(0, 3), updatedAt: now - 600_000 });
    const l = lesson(lang, story, now);
    if (l) s.lessons.push(l);
    if (BUILD_LANGS.includes(lang)) { const b = build(lang, story, now); s.builds = [...s.builds.filter((x) => x.id !== b.id), b]; }
    for (let k = 0; k < 14; k++) {
      if (k % 4 === 3) continue;
      const date = ymd(now - k * DAY);
      const day: DayLog = { id: `d_${date}_${lang}_${DEVICE}`, updatedAt: now, date, lang, device: DEVICE, reviews: 10 + ((k * 7) % 25), newWords: k % 3 ? 4 : 8, readSec: 300 + k * 60, talkSec: k % 2 ? 240 : 0, turns: k % 2 ? 6 : 0 };
      s.days.push(day);
    }
  }
  // Japanese: some kanji known (a made-up set of common ones) and two kanji cards, one reviewed before
  s.settings.lang.ja.knownKanji = "日人一大本出年会国見時中事分行自間生月前来上者方今言長後二入手気";
  const srs = { stability: 0, difficulty: 0, elapsed_days: 0, scheduled_days: 0, learning_steps: 0, reps: 0, lapses: 0, state: 0 as const, due: now };
  s.cards.push({ id: "c_kanji_雨", updatedAt: now, lang: "ja", kind: "kanji", kanji: "雨", srs, log: [], addedOn: today });
  s.cards.push({ id: "c_kanji_思", updatedAt: now, lang: "ja", kind: "kanji", kanji: "思", srs: { ...srs, state: 2, stability: 6, difficulty: 5, reps: 3, scheduled_days: 6, due: now + 4 * DAY, last_review: now - 2 * DAY }, log: [[now - 2 * DAY, 3]], addedOn: ymd(now - 9 * DAY) });
  // and a "say" card due (a typed answer: the review's answer box), for a word being learnt
  const sayWord = s.words.find((w) => w.lang === "ja" && w.status === "learning")!;
  s.cards.push({ id: `c_${sayWord.id}_say`, updatedAt: now, lang: "ja", kind: "say", wordId: sayWord.id, srs: { ...srs, state: 2, stability: 8, difficulty: 5, reps: 4, scheduled_days: 8, due: now - DAY, last_review: now - 9 * DAY }, log: [[now - 9 * DAY, 3]], addedOn: ymd(now - 12 * DAY) });
  s.usage.push({ id: `u_${today.slice(0, 7)}_${DEVICE}`, updatedAt: now, month: today.slice(0, 7), device: DEVICE, calls: 42, usd: 1.37, last: now - 3600_000 });
  s.updatedAt = now;
  return s;
}

/** An imported file per language: subtitles in two parts, from the starter story's lines. */
export function fixtureSources(now = Date.now()): Source[] {
  const s = seedState();
  return LANGS.map((lang) => {
    const lines = s.texts.find((t) => t.lang === lang)!.sentences.map(sentenceText);
    const many = Array.from({ length: 30 }, (_, k) => lines[k % lines.length]);
    return { id: `f_audit_${lang}`, lang, title: "Subtitles: Episode 1", kind: "subs", addedAt: now - DAY, parts: [{ title: "Part 1", lines: many.slice(0, 24) }, { title: "Part 2", lines: many.slice(24) }] } as Source;
  });
}
