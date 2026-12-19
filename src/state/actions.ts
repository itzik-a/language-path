/* Every change to the saved state goes through here: stamps `updatedAt`, soft-deletes with Undo. */
import { costUsd, monthOf, type TokenCounts } from "../lib/cost";
import { today } from "../lib/dates";
import { getPrefs } from "../lib/prefs";
import { newWordsLeft } from "../lib/queue";
import { takeBack } from "../lib/merge";
import { newSrs, review, type Grade } from "../lib/srs";
import { showToast } from "../lib/toast";
import { lemmaReading } from "../lib/furigana";
import { autoTranslit, fold, wordKey } from "../lib/langs";
import { lemmaKeys, type Freq } from "../lib/freq";
import type { ImportPlan } from "../lib/wordlist";
import { nextKanji, type KanjiData, type KanjiExample } from "../lib/kanji";
import type { AppState, Card, CardKind, Chat, DayLog, Lang, LangSettings, Sentence, Text, Token, Turn, Word, WordStatus } from "../types";
import { getState, update } from "./store";

export const live = <T extends { deletedAt?: number }>(xs: T[]) => xs.filter((x) => !x.deletedAt);

export function setLangSettings(lang: Lang, patch: Partial<LangSettings>) {
  update((s) => {
    s.settings.lang[lang] = { ...s.settings.lang[lang], ...patch };
    s.settings.updatedAt = Date.now();
  });
}

/** "I know the n most common words": they count as known from now on (no cards), and words of theirs waiting in my
    queue are marked known. With Undo. */
export function setKnownTop(lang: Lang, n: number, freq: Freq) {
  const s0 = getState();
  const before = s0.settings.lang[lang].knownTop ?? 0;
  const top = new Set(freq.lemmas.slice(0, n).map((l) => fold(lang, l)));
  const queued = s0.words.filter((w) => w.lang === lang && !w.deletedAt && w.status === "new" && lemmaKeys(lang, w.lemma).some((k) => top.has(k))).map((w) => w.id);
  const ids = new Set(queued);
  update((s) => {
    const now = Date.now();
    s.settings.lang[lang] = { ...s.settings.lang[lang], knownTop: n };
    s.settings.updatedAt = now;
    for (const w of s.words) if (ids.has(w.id)) { w.status = "known"; w.updatedAt = now; }
  });
  showToast(n ? `The ${n.toLocaleString("en")} most common words count as known${queued.length ? ` · ${queued.length} from your queue marked known` : ""}` : "No common words counted as known", {
    label: "Undo",
    run: () => update((s) => {
      const now = Date.now();
      s.settings.lang[lang] = { ...s.settings.lang[lang], knownTop: before };
      s.settings.updatedAt = now;
      for (const w of s.words) if (ids.has(w.id)) { w.status = "new"; w.updatedAt = now; }
    }),
  });
}

export function editWord(id: string, patch: Partial<Word>) {
  update((s) => {
    const w = s.words.find((x) => x.id === id);
    if (w) Object.assign(w, patch, { updatedAt: Date.now() });
  });
}

/** Set the status of several words (e.g. "I know these"), with Undo. */
export function setStatus(ids: string[], status: WordStatus) {
  const before = new Map(getState().words.filter((w) => ids.includes(w.id)).map((w) => [w.id, w.status]));
  update((s) => {
    const now = Date.now();
    for (const w of s.words) if (before.has(w.id)) { w.status = status; w.updatedAt = now; syncWordCards(s, w, now); }
  });
  const n = before.size;
  const label = status === "known" ? "known" : status === "ignored" ? "ignored" : status === "new" ? "back in the queue" : "learning";
  showToast(`${n === 1 ? "1 word" : `${n} words`} ${label}`, {
    label: "Undo",
    run: () => update((s) => { const now = Date.now(); for (const w of s.words) { const b = before.get(w.id); if (b) { w.status = b; w.updatedAt = now; syncWordCards(s, w, now); } } }),
  });
}

export function removeWord(id: string) {
  const w = getState().words.find((x) => x.id === id);
  if (!w) return;
  const at = Date.now();
  update((s) => {
    for (const x of s.words) if (x.id === id) { x.deletedAt = at; x.updatedAt = at; }
    for (const c of s.cards) if (c.wordId === id && !c.deletedAt) { c.deletedAt = at; c.updatedAt = at; }
  });
  showToast(`Removed ${w.lemma}`, {
    label: "Undo",
    run: () => update((s) => {
      const now = Date.now();
      for (const x of s.words) if (x.id === id) { delete x.deletedAt; x.updatedAt = now; }
      for (const c of s.cards) if (c.wordId === id && c.deletedAt === at) { delete c.deletedAt; c.updatedAt = now; }
    }),
  });
}

/** Script cards (kana, letters) for these characters; returns how many were new. */
export function addScriptCards(lang: Lang, charIds: string[]): number {
  const have = new Set(getState().cards.filter((c) => c.kind === "script" && !c.deletedAt).map((c) => c.charId));
  const add = charIds.filter((id) => !have.has(id));
  if (!add.length) return 0;
  update((s) => {
    const now = Date.now();
    for (const charId of add) {
      const id = `c_script_${charId}`;
      const old = s.cards.find((c) => c.id === id);
      if (old) { delete old.deletedAt; old.updatedAt = now; continue; }
      s.cards.push({ id, updatedAt: now, lang, kind: "script", charId, srs: newSrs(now), log: [], addedOn: today() });
    }
  });
  return add.length;
}

// ── kanji ─────────────────────────────────────────────────────

/** A kanji card this stable (days) puts its kanji in "Kanji I know" (no more furigana over it). */
export const KANJI_KNOWN_DAYS = 21;

const kanjiCardId = (k: string) => `c_kanji_${k}`;

function putKanjiCard(s: AppState, k: string, now: number) {
  const id = kanjiCardId(k);
  const old = s.cards.find((c) => c.id === id);
  if (old) { if (old.deletedAt || old.suspended) { delete old.deletedAt; delete old.suspended; old.updatedAt = now; } return; }
  s.cards.push({ id, updatedAt: now, lang: "ja", kind: "kanji", kanji: k, srs: newSrs(now), log: [], addedOn: today() });
}

/** Kanji cards for these kanji (by hand, from the Kanji page); returns how many were new to the reviews. */
export function addKanjiCards(ks: string[]): number {
  const have = new Set(getState().cards.filter((c) => c.kind === "kanji" && !c.deletedAt && !c.suspended).map((c) => c.kanji));
  const add = [...new Set(ks)].filter((k) => !have.has(k));
  if (!add.length) return 0;
  update((s) => { const now = Date.now(); for (const k of add) putKanjiCard(s, k, now); });
  return add.length;
}

/** Kanji cards not seen yet (new, live). */
export const unseenKanji = (s: AppState) => s.cards.filter((c) => c.kind === "kanji" && !c.deletedAt && !c.suspended && c.srs.state === 0).length;

/** Keep the day's new kanji ready: tops the unseen kanji cards up to the daily number with the next kanji (in words I'm
    learning first, then the most used, each with a word: src/lib/kanji.ts nextKanji). A kanji that comes with a word
    starts that word too (a queued one of mine, or its example word, added), so it counts in the day's new words.
    The queue shows at most that many new kanji a day, so cards wait rather than pile up. Returns how many were added. */
export function startNewKanji(d: KanjiData): number {
  const s0 = getState();
  const perDay = s0.settings.lang.ja.kanjiPerDay ?? 0;
  const next = nextKanji(d, s0, perDay - unseenKanji(s0));
  if (!next.length) return 0;
  update((s) => {
    const now = Date.now();
    for (const { k, word } of next) {
      putKanjiCard(s, k, now);
      if (word) startKanjiWord(s, word, now);
    }
  });
  return next.length;
}

/** The word a new kanji comes with: started now (added first when it's not mine yet). */
function startKanjiWord(s: AppState, e: KanjiExample, now: number) {
  const id = wordKey("ja", e.w);
  let w = s.words.find((x) => x.id === id);
  if (w && (w.deletedAt || w.status !== "new")) return;
  if (!w) {
    const rank = Math.min(0, ...s.words.filter((x) => x.lang === "ja").map((x) => x.rank)) - 1;
    w = { id, updatedAt: now, lang: "ja", lemma: e.w, gloss: e.g, status: "new", rank, source: "kanji", ...(e.r && e.r !== e.w ? { reading: e.r } : {}) };
    s.words.push(w);
  }
  w.status = "learning"; w.startedOn = today(); w.updatedAt = now;
  syncWordCards(s, w, now);
}

/** Mark a kanji known or not ("Kanji I know"). */
export function setKanjiKnown(k: string, on: boolean) {
  const known = getState().settings.lang.ja.knownKanji;
  const has = known.includes(k);
  if (on === has) return;
  setLangSettings("ja", { knownKanji: on ? known + k : [...known].filter((x) => x !== k).join("") });
}

// ── cards ─────────────────────────────────────────────────────

const cardId = (wordId: string, kind: CardKind) => `c_${wordId}_${kind}`;

function addCard(s: AppState, w: Word, kind: CardKind, now: number) {
  const id = cardId(w.id, kind);
  const old = s.cards.find((c) => c.id === id);
  if (old) {
    if (old.deletedAt || old.suspended) { delete old.deletedAt; delete old.suspended; old.updatedAt = now; }
    return;
  }
  const at = kind === "cloze" && w.example ? w.example.tokens.findIndex((t) => t.l && sameWord(w, t.l)) : -1;
  if (kind === "cloze" && at < 0) return;
  s.cards.push({
    id, updatedAt: now, lang: w.lang, kind, wordId: w.id, srs: newSrs(now), log: [], addedOn: today(),
    ...(kind === "cloze" ? { cloze: { sentence: w.example!, at } } : {}),
  });
}

const sameWord = (w: Word, lemma: string) => lemma === w.lemma || lemma.replace(/[\u064B-\u065F\u0670]/g, "") === w.lemma.replace(/[\u064B-\u065F\u0670]/g, "") || lemma.toLowerCase() === w.lemma.toLowerCase();

/** A learning word has its cards (recognise, listen, cloze if it has an example; say if due); other words' cards are suspended. */
function syncWordCards(s: AppState, w: Word, now: number) {
  if (w.status === "learning") {
    if (!w.startedOn) w.startedOn = today();
    addCard(s, w, "recog", now);
    addCard(s, w, "listen", now);
    if (w.example) addCard(s, w, "cloze", now);
    if (s.settings.lang[w.lang].sayAfterDays === 0) addCard(s, w, "say", now);
  } else {
    for (const c of s.cards) if (c.wordId === w.id && !c.deletedAt && !c.suspended) { c.suspended = true; c.updatedAt = now; }
  }
}

/** Start today's new words (up to the daily number); returns how many started. */
export function startNewWords(lang: Lang, max?: number): number {
  const s0 = getState();
  const n = Math.min(max ?? Infinity, newWordsLeft(s0, lang));
  if (n <= 0) return 0;
  const next = s0.words.filter((w) => w.lang === lang && !w.deletedAt && w.status === "new").sort((a, b) => a.rank - b.rank).slice(0, n);
  if (!next.length) return 0;
  const ids = new Set(next.map((w) => w.id));
  update((s) => {
    const now = Date.now();
    for (const w of s.words) if (ids.has(w.id)) { w.status = "learning"; w.startedOn = today(); w.updatedAt = now; syncWordCards(s, w, now); }
    bumpDay(s, lang, { newWords: next.length });
  });
  return next.length;
}

/** Start one word now (from its page or a text), outside the daily number. */
export function learnWord(id: string) {
  update((s) => {
    const w = s.words.find((x) => x.id === id);
    if (!w) return;
    const now = Date.now();
    w.status = "learning"; w.startedOn = today(); w.updatedAt = now;
    syncWordCards(s, w, now);
  });
}

/** Answer a card. Returns the card as it was (for Undo). */
export function grade(id: string, g: Grade): Card | undefined {
  const before = getState().cards.find((c) => c.id === id);
  if (!before) return;
  update((s) => {
    const c = s.cards.find((x) => x.id === id)!;
    const now = Date.now();
    c.srs = review(c.srs, g, s.settings.lang[c.lang].retention, now);
    c.log = [...c.log, [now, g]];
    c.updatedAt = now;
    bumpDay(s, c.lang, { reviews: 1 });
    // Recognition is solid: practise saying it.
    if (c.kind === "recog" && c.wordId && c.srs.stability >= s.settings.lang[c.lang].sayAfterDays) {
      const w = s.words.find((x) => x.id === c.wordId);
      if (w && w.status === "learning") addCard(s, w, "say", now);
    }
    // A kanji I know well now: no more furigana over it.
    if (c.kind === "kanji" && c.kanji && c.srs.stability >= KANJI_KNOWN_DAYS && !s.settings.lang.ja.knownKanji.includes(c.kanji)) {
      s.settings.lang.ja = { ...s.settings.lang.ja, knownKanji: s.settings.lang.ja.knownKanji + c.kanji };
      s.settings.updatedAt = now;
    }
  });
  return before;
}

export function undoGrade(prev: Card) {
  update((s) => {
    const i = s.cards.findIndex((x) => x.id === prev.id);
    const now = Date.now();
    const cur = i >= 0 ? s.cards[i] : undefined;
    // the answer being undone put its kanji in "Kanji I know": take it out again
    if (prev.kind === "kanji" && prev.kanji && cur && prev.srs.stability < KANJI_KNOWN_DAYS && cur.srs.stability >= KANJI_KNOWN_DAYS) {
      s.settings.lang.ja = { ...s.settings.lang.ja, knownKanji: [...s.settings.lang.ja.knownKanji].filter((x) => x !== prev.kanji).join("") };
      s.settings.updatedAt = now;
    }
    // the answer being undone added the word's "say" card (recognition got solid): take that out again
    const at = cur?.log.filter(([t]) => !prev.log.some(([p]) => p === t)).at(-1)?.[0];
    if (prev.kind === "recog" && prev.wordId && at) {
      const say = s.cards.find((x) => x.id === cardId(prev.wordId!, "say"));
      if (say && !say.deletedAt && !say.log.length && say.updatedAt === at) { say.deletedAt = now; say.updatedAt = now; }
    }
    if (cur) s.cards[i] = takeBack(cur, prev, () => prev, now);
    bumpDay(s, prev.lang, { reviews: -1 });
  });
}

export function suspendCard(id: string, on: boolean) {
  update((s) => {
    const c = s.cards.find((x) => x.id === id);
    if (!c) return;
    if (on) c.suspended = true; else delete c.suspended;
    c.updatedAt = Date.now();
  });
}

/** Forget a card's progress (start it again as new). */
export function resetCard(id: string) {
  update((s) => { const c = s.cards.find((x) => x.id === id); if (c) { c.srs = newSrs(); c.updatedAt = Date.now(); } });
}

// ── day logs ──────────────────────────────────────────────────

export function bumpDay(s: AppState, lang: Lang, d: Partial<Pick<DayLog, "reviews" | "newWords" | "readSec" | "talkSec" | "turns">>) {
  const date = today();
  const device = getPrefs().device;
  const id = `d_${date}_${lang}_${device}`;
  let log = s.days.find((x) => x.id === id);
  if (!log) { log = { id, updatedAt: 0, date, lang, device, reviews: 0, newWords: 0, readSec: 0, talkSec: 0, turns: 0 }; s.days.push(log); }
  for (const [k, v] of Object.entries(d) as [keyof typeof d, number][]) log[k] = Math.max(0, (log[k] ?? 0) + v);
  log.updatedAt = Date.now();
}

// ── Claude usage ──────────────────────────────────────────────

/** Count one Claude response toward this month's record for this device (src/lib/claude.ts calls it for every answer,
    refused or cut off ones too: they're billed). */
export function recordUsage(model: string, tokens: TokenCounts) {
  const now = Date.now(), month = monthOf(now), device = getPrefs().device;
  const id = `u_${month}_${device}`;
  update((s) => {
    let u = s.usage.find((x) => x.id === id);
    if (!u) { u = { id, updatedAt: 0, month, device, calls: 0, usd: 0, last: 0 }; s.usage.push(u); }
    u.calls += 1;
    u.usd = Math.round((u.usd + costUsd(model, tokens)) * 1e6) / 1e6;
    u.last = now;
    const read = tokens.cache_read_input_tokens ?? 0;
    u.inTok = (u.inTok ?? 0) + (tokens.input_tokens ?? 0) + read + (tokens.cache_creation_input_tokens ?? 0);
    u.cacheTok = (u.cacheTok ?? 0) + read;
    u.updatedAt = now;
  });
}

export function logTime(lang: Lang, field: "readSec" | "talkSec", sec: number) {
  if (sec < 3) return;
  update((s) => bumpDay(s, lang, { [field]: Math.round(sec) }));
}

// ── texts ─────────────────────────────────────────────────────

/** A word met in a text: learn it now, put it next in the queue, or mark it known. Returns its id. */
export function wordFromToken(lang: Lang, tok: Token, sentence: Sentence, how: "learn" | "queue" | "known", source: Word["source"] = "text", extra: Partial<Word> = {}): string {
  const lemma = tok.l!;
  const id = wordKey(lang, lemma);
  update((s) => {
    const now = Date.now();
    let w = s.words.find((x) => x.id === id);
    if (!w) {
      const minRank = Math.min(0, ...s.words.filter((x) => x.lang === lang).map((x) => x.rank));
      const reading = lang === "ja" ? lemmaReading(tok.t, tok.r, lemma) : undefined;
      w = {
        id, updatedAt: now, lang, lemma, gloss: tok.g ?? "", status: "new", rank: minRank - 1, source,
        ...(reading && reading !== lemma ? { reading } : {}), ...(autoTranslit(lang, lemma) ? { translit: autoTranslit(lang, lemma) } : tok.x && tok.t === lemma ? { translit: tok.x } : {}),
        example: sentence, ...extra,
      };
      s.words.push(w);
    } else {
      if (w.deletedAt) delete w.deletedAt;
      if (!w.example) w.example = sentence;
      if (!w.gloss && tok.g) w.gloss = tok.g;
      if (how === "queue" && w.status === "new") w.rank = Math.min(0, ...s.words.filter((x) => x.lang === lang).map((x) => x.rank)) - 1;
    }
    w.status = how === "learn" ? "learning" : how === "known" ? "known" : w.status === "learning" ? "learning" : "new";
    w.updatedAt = now;
    syncWordCards(s, w, now);
  });
  return id;
}

export function addText(t: Text) {
  update((s) => { s.texts.push(t); });
}

/** A text split into words on the device (no meanings or translations yet: `isRough()`). */
export const isRough = (t: Text) => t.sentences.length > 0 && t.sentences.every((x) => !x.tr);

/** Claude's annotation for a text that was split on the device: its sentences (meanings, readings, translations)
    and English title. The listening check's answers stay when the lines still match one for one. */
export function annotateText(id: string, sentences: Sentence[], titleTr: string) {
  update((s) => {
    const t = s.texts.find((x) => x.id === id);
    if (!t) return;
    if (t.heard && sentences.length !== t.sentences.length) delete t.heard;
    t.sentences = sentences;
    if (titleTr) t.titleTr = titleTr;
    t.updatedAt = Date.now();
  });
}

export function markRead(id: string, on = true) {
  update((s) => { const t = s.texts.find((x) => x.id === id); if (t) { if (on) t.readAt = Date.now(); else delete t.readAt; t.updatedAt = Date.now(); } });
}

/** The listening check: how well I understood line i of a text by ear (1 didn't, 2 partly, 3 understood). A line I
    didn't fully get becomes a "hear" card (or comes back, if it was one). Returns true when a card was added. */
export function heardLine(textId: string, i: number, how: 1 | 2 | 3): boolean {
  let added = false;
  update((s) => {
    const t = s.texts.find((x) => x.id === textId);
    if (!t || !t.sentences[i]) return;
    const now = Date.now();
    const heard = [...(t.heard ?? [])];
    while (heard.length < t.sentences.length) heard.push(0);
    heard[i] = how;
    t.heard = heard;
    t.updatedAt = now;
    if (how === 3) return;
    const id = `c_line_${textId}_${i}`;
    const old = s.cards.find((c) => c.id === id);
    if (old) {
      if (old.deletedAt || old.suspended) { delete old.deletedAt; delete old.suspended; old.updatedAt = now; added = true; }
      return;
    }
    s.cards.push({ id, updatedAt: now, lang: t.lang, kind: "hear", line: { sentence: t.sentences[i], textId, i }, srs: newSrs(now), log: [], addedOn: today() });
    added = true;
  });
  return added;
}

/** How much of a text I understood by ear: the share of checked lines answered "understood" (partly counts half). */
export function heardShare(t: Text): { checked: number; share: number } | null {
  const xs = (t.heard ?? []).filter((x) => x > 0);
  if (!xs.length) return null;
  return { checked: xs.length, share: xs.reduce((n, x) => n + (x === 3 ? 1 : x === 2 ? 0.5 : 0), 0) / xs.length };
}

export function countListen(id: string) {
  update((s) => { const t = s.texts.find((x) => x.id === id); if (t) { t.listens = (t.listens ?? 0) + 1; t.updatedAt = Date.now(); } });
}

export function removeText(id: string) {
  const t = getState().texts.find((x) => x.id === id);
  if (!t) return;
  update((s) => { const x = s.texts.find((y) => y.id === id)!; x.deletedAt = Date.now(); x.updatedAt = Date.now(); });
  showToast(`Removed "${t.title}"`, { label: "Undo", run: () => update((s) => { const x = s.texts.find((y) => y.id === id)!; delete x.deletedAt; x.updatedAt = Date.now(); }) });
}

/** Words suggested by Claude go to the end of the queue (or the front with `first`). Returns how many were new. */
export function addSuggested(lang: Lang, words: Omit<Word, "id" | "updatedAt" | "lang" | "status" | "rank" | "source">[], first = false): number {
  let n = 0;
  update((s) => {
    const now = Date.now();
    const ranks = s.words.filter((w) => w.lang === lang).map((w) => w.rank);
    let rank = first ? Math.min(0, ...ranks) - words.length : Math.max(0, ...ranks) + 1;
    for (const x of words) {
      const id = wordKey(lang, x.lemma);
      const old = s.words.find((w) => w.id === id);
      if (old && !old.deletedAt) continue;
      if (old) s.words.splice(s.words.indexOf(old), 1);
      s.words.push({ ...x, ...(autoTranslit(lang, x.lemma) ? { translit: autoTranslit(lang, x.lemma) } : {}), id, updatedAt: now, lang, status: "new", rank: rank++, source: "claude" });
      n++;
    }
  });
  return n;
}

/** A word list from another app (src/lib/wordlist.ts: planImport): new words added as known / ignored / first in the
    queue, queued words the list knows marked known, and (Japanese, with `kanji`) its kanji added to "Kanji I know".
    No cards for known words. With Undo. Returns how many words were added and changed. */
export function importWordList(plan: ImportPlan, kanji = false): { added: number; changed: number } {
  const lang = plan.lang;
  const s0 = getState();
  const ids = new Set([...plan.add.map((x) => wordKey(lang, x.word)), ...plan.change.map((c) => c.id)]);
  const before = new Map(s0.words.filter((w) => ids.has(w.id)).map((w) => [w.id, structuredClone(w)]));
  const kanjiBefore = s0.settings.lang.ja.knownKanji;
  update((s) => {
    const now = Date.now();
    const ranks = s.words.filter((w) => w.lang === lang).map((w) => w.rank);
    let front = Math.min(0, ...ranks) - plan.add.length - plan.change.length - 1;
    let back = Math.max(0, ...ranks) + 1;
    const rankFor = (status: Word["status"]) => (status === "new" ? front++ : back++);
    for (const x of plan.add) {
      const id = wordKey(lang, x.word);
      const old = s.words.find((w) => w.id === id);
      if (old) {
        delete old.deletedAt;
        old.status = x.status;
        old.rank = rankFor(x.status);
        if (!old.reading && x.reading) old.reading = x.reading;
        old.updatedAt = now;
        syncWordCards(s, old, now);
        continue;
      }
      const tr = autoTranslit(lang, x.word);
      s.words.push({ id, updatedAt: now, lang, lemma: x.word, gloss: "", status: x.status, rank: rankFor(x.status), source: "import", ...(x.reading ? { reading: x.reading } : {}), ...(tr ? { translit: tr } : {}) });
    }
    for (const c of plan.change) {
      const w = s.words.find((x) => x.id === c.id);
      if (!w) continue;
      w.status = c.status;
      if (c.front) w.rank = front++;
      w.updatedAt = now;
      syncWordCards(s, w, now);
    }
    if (kanji && plan.kanji.length) {
      s.settings.lang.ja = { ...s.settings.lang.ja, knownKanji: s.settings.lang.ja.knownKanji + plan.kanji.join("") };
      s.settings.updatedAt = now;
    }
  });
  const added = plan.add.length, changed = plan.change.length;
  showToast(`${added + changed} words imported`, {
    label: "Undo",
    run: () => update((s) => {
      const now = Date.now();
      for (const w of s.words) {
        if (!ids.has(w.id)) continue;
        const b = before.get(w.id);
        if (b) Object.assign(w, b, { updatedAt: now });
        else { w.deletedAt = now; w.updatedAt = now; }
        syncWordCards(s, w, now);
      }
      if (kanji && plan.kanji.length) { s.settings.lang.ja = { ...s.settings.lang.ja, knownKanji: kanjiBefore }; s.settings.updatedAt = now; }
    }),
  });
  return { added, changed };
}

/** Meanings filled in by Claude (glossWords) for words that had none. A gloss is only set while the word still has
    none; an imported word's reading is replaced (other apps' readings are machine-made, 金 → きむ), any other word's
    only filled when missing. Returns how many words got a meaning. */
export function fillGlosses(ids: string[], answers: { n: number; gloss: string; pos: string; reading: string; translit: string }[]): number {
  let filled = 0;
  update((s) => {
    const now = Date.now();
    for (const a of answers) {
      const w = s.words.find((x) => x.id === ids[a.n - 1]);
      if (!w || w.gloss) continue;
      w.gloss = a.gloss.trim();
      if (!w.pos && a.pos.trim()) w.pos = a.pos.trim();
      const r = a.reading.trim();
      if (w.lang === "ja" && r && (w.source === "import" || !w.reading)) {
        if (fold("ja", r) !== fold("ja", w.lemma)) w.reading = r; else delete w.reading;
      }
      const tr = autoTranslit(w.lang, w.lemma) ?? a.translit.trim();
      if (tr && (!w.translit || (w.source === "import" && w.lang === "ja"))) w.translit = tr;
      w.updatedAt = now;
      filled++;
    }
  });
  return filled;
}

// ── chats ─────────────────────────────────────────────────────

export function newChat(lang: Lang, scenario: string): string {
  const id = `ch_${Date.now().toString(36)}`;
  update((s) => { s.chats.push({ id, updatedAt: Date.now(), lang, scenario, turns: [], createdOn: today() }); });
  return id;
}

/** Add a turn; `forLast`: Claude's correction of my last line and the words the mic seems to have misheard in it. */
export function addTurn(chatId: string, turn: Turn, forLast: { fix?: Turn["fix"]; heard?: Turn["heard"] } = {}) {
  update((s) => {
    const c = s.chats.find((x) => x.id === chatId);
    if (!c) return;
    const me = [...c.turns].reverse().find((t) => t.who === "me");
    if (me && forLast.fix) me.fix = forLast.fix;
    if (me && forLast.heard?.length) me.heard = forLast.heard;
    c.turns.push(turn);
    c.updatedAt = Date.now();
    if (turn.who === "me") bumpDay(s, c.lang, { turns: 1 });
  });
}

/** A word the mic didn't catch: a "say" card for it, when it is a word I'm learning. Returns the word's id, or "". */
export function practiseSaying(lang: Lang, lemma: string): string {
  const id = wordKey(lang, lemma);
  const w0 = getState().words.find((w) => w.id === id && !w.deletedAt);
  if (!w0 || w0.status !== "learning") return "";
  update((s) => { const w = s.words.find((x) => x.id === id)!; addCard(s, w, "say", Date.now()); });
  return id;
}

/** Whether a word (by lemma) is one I'm learning, so it can have a "say" card. */
export const isLearning = (s: AppState, lang: Lang, lemma: string) => s.words.some((w) => w.id === wordKey(lang, lemma) && !w.deletedAt && w.status === "learning");

export function setChatReview(chatId: string, review: NonNullable<Chat["review"]>) {
  update((s) => { const c = s.chats.find((x) => x.id === chatId); if (c) { c.review = review; c.updatedAt = Date.now(); } });
}

export function removeChat(id: string) {
  update((s) => { const c = s.chats.find((x) => x.id === id); if (c) { c.deletedAt = Date.now(); c.updatedAt = Date.now(); } });
  showToast("Conversation removed", { label: "Undo", run: () => update((s) => { const c = s.chats.find((x) => x.id === id); if (c) { delete c.deletedAt; c.updatedAt = Date.now(); } }) });
}
