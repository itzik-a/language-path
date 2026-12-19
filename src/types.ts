/* The whole saved state. Every list item has an id and `updatedAt` (sync merges per item by it); removals are
   soft (`deletedAt`). New fields must be optional and filled in by normalize() in src/state/store.ts. */

export type Lang = "ja" | "pl" | "ar" | "el" | "pt" | "ru" | "es" | "fr" | "it" | "de" | "nl";
export const LANGS: Lang[] = ["ja", "pl", "ar", "el", "pt", "ru", "es", "fr", "it", "de", "nl"];

export interface Item { id: string; updatedAt: number; deletedAt?: number }

/** One token of a sentence. Whitespace and punctuation are tokens too (no `l`), so joining every `t` gives the sentence back. */
export interface Token {
  /** surface text as written */
  t: string;
  /** dictionary form (lemma); absent for spaces, punctuation and numbers */
  l?: string;
  /** reading: kana for Japanese (of the surface) */
  r?: string;
  /** meaning in this context, short English */
  g?: string;
  /** transliteration (romaji / Arabic in Latin letters; Greek and Russian are transliterated on the device) */
  x?: string;
}

export interface Sentence { tokens: Token[]; tr: string }

export type WordStatus = "new" | "learning" | "known" | "ignored";

export interface Word extends Item {
  lang: Lang;
  /** dictionary form in the target script (Arabic with harakat) */
  lemma: string;
  /** Japanese: kana reading; Arabic: unused (lemma is vowelled) */
  reading?: string;
  /** romaji / transliteration */
  translit?: string;
  /** English meaning(s) */
  gloss: string;
  pos?: string;
  status: WordStatus;
  /** free note: mnemonic, grammar (Polish cases, Japanese verb group), Spanish false friends (Portuguese) */
  note?: string;
  /** Arabic root letters, e.g. "ك ت ب" */
  root?: string;
  /** Arabic: a Hebrew cognate, e.g. "כתב (write)" */
  hebrew?: string;
  example?: Sentence;
  /** order in the new-word queue (lower first) */
  rank: number;
  /** kanji: the word a new kanji card came with (src/lib/kanji.ts nextKanji) */
  source: "seed" | "text" | "chat" | "manual" | "claude" | "import" | "kanji";
  /** when it moved to learning (YYYY-MM-DD) */
  startedOn?: string;
  /** every form (declension / conjugation), written by Claude on request */
  forms?: { tables: GTable[]; note: string; at: number; chapter?: string; rule?: string }; // chapter: a Forms chapter id (optional, newer copies)
}

/** hear: a sentence I didn't (fully) understand by ear in a text: hear it, then see it (listening check, Read);
    speak: a build-up step I got "Not quite": the English, say it, then hear and see it;
    kanji: a kanji (src/lib/kanji.ts): its meaning and readings */
export type CardKind = "recog" | "listen" | "say" | "cloze" | "script" | "hear" | "speak" | "kanji";

/** FSRS card state, stored as plain numbers (ms) so it survives JSON. */
export interface Srs {
  due: number;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: 0 | 1 | 2 | 3;
  last_review?: number;
}

export interface Card extends Item {
  lang: Lang;
  kind: CardKind;
  /** the word this card practises (all kinds but script) */
  wordId?: string;
  /** script cards: the character's id in src/data/scripts.ts, e.g. "hira:ka" */
  charId?: string;
  /** kanji cards: the kanji */
  kanji?: string;
  /** cloze cards: the sentence and the token index to hide */
  cloze?: { sentence: Sentence; at: number };
  /** hear cards: the sentence (a copy, so the card outlives its text) and where it came from */
  line?: { sentence: Sentence; textId: string; i: number };
  /** speak cards: the build-up step (a copy) and where it came from */
  step?: { step: BuildStep; buildId: string; i: number };
  srs: Srs;
  /** reviews: [time in ms, rating 1–4] */
  log: [number, number][];
  /** times of reviews taken back with Undo: a sync must not bring them back from a copy that has them */
  undone?: number[];
  suspended?: boolean;
  /** YYYY-MM-DD the card was created */
  addedOn: string;
}

export interface Text extends Item {
  lang: Lang;
  title: string;
  /** English title */
  titleTr?: string;
  sentences: Sentence[];
  source: "seed" | "claude" | "paste" | "import";
  /** imported texts: the file (src/lib/library.ts, on the device that imported it), the part, the file's title */
  from?: { src: string; part: number; title: string };
  /** what I asked for (topic) */
  prompt?: string;
  createdOn: string;
  /** words new to me when it was written (lemmas) */
  newWords?: string[];
  /** the grammar topic it practises, if I asked for one */
  grammar?: string;
  readAt?: number;
  listens?: number;
  /** listening check, per line: 0 not checked, 1 didn't understand, 2 partly, 3 understood (the latest answer) */
  heard?: number[];
}

export interface Turn {
  who: "me" | "them";
  text: string;
  tokens?: Token[];
  tr?: string;
  /** a correction of my line; `topic`: the grammar topic it's about (src/data/grammar.ts), if any */
  fix?: { better: string; why: string; topic?: string };
  /** my line was said, not typed (the text is the speech recogniser's); `heardAs`: its other guesses */
  spoken?: true;
  heardAs?: string[];
  /** words in my spoken line that the mic seems to have misheard: what it wrote, what I likely said (and its lemma) */
  heard?: { heard: string; meant: string; lemma: string }[];
  at: number;
}

export interface Chat extends Item {
  lang: Lang;
  scenario: string;
  turns: Turn[];
  createdOn: string;
  review?: { summary: string; points: { said: string; better: string; why: string; topic?: string }[] };
}

// ── grammar ───────────────────────────────────────────────────

/** A table in a lesson or of a word's forms: cells in the target language. */
export interface GTable {
  title: string;
  /** column headings (the first column is the row headings, its heading is cols[0]) */
  cols: string[];
  rows: { head: string; cells: string[] }[];
  note?: string;
}

/** One exercise: a sentence with a gap (___) to fill with the right form. */
export interface Drill {
  /** stable within the lesson (the progress of each one is kept in a GCard) */
  id: string;
  /** the target-language sentence with ___ where the answer goes */
  sentence: string;
  /** what to put in the right form (its dictionary form), or "" when the gap needs a word of my own choice */
  base: string;
  /** what's asked, briefly: "accusative", "we, past" */
  hint: string;
  answer: string;
  /** other right answers */
  alts: string[];
  /** English of the whole sentence */
  tr: string;
  /** why that form, one short sentence */
  why: string;
  /** Japanese: the sentence in hiragana; Arabic: in Latin letters (the gap as ___ there too) */
  reading?: string;
  /** Japanese: the answer in hiragana; Arabic: in Latin letters, with the case ending (also a right answer) */
  answerReading?: string;
}

/** A grammar lesson, written by Claude the first time I open its topic, kept (and synced) after that. */
export interface Lesson extends Item {
  lang: Lang;
  /** the topic's id in src/data/grammar.ts */
  topic: string;
  /** paragraphs of plain English (may use **bold**) */
  intro: string[];
  tables: GTable[];
  /** example sentences; `focus`: the token indices that show the point */
  examples: { s: Sentence; focus: number[] }[];
  /** how Hebrew or English does it, when that helps; "" if not */
  compare: string;
  mistakes: { wrong: string; right: string; why: string }[];
  drills: Drill[];
  /** the jobs-server job that wrote it (PLAN.md §7g) */
  job?: string;
  model: string;
  writtenOn: string;
}

/** My progress on one drill (FSRS, like a card, but only in grammar practice: never in the daily reviews). */
export interface GCard extends Item {
  lang: Lang;
  topic: string;
  drill: string;
  srs: Srs;
  /** answers: [time in ms, rating 1–4] */
  log: [number, number][];
  /** times of answers taken back ("Count it as right"): a sync must not bring them back */
  undone?: number[];
}

// ── build-up sessions ─────────────────────────────────────────

/** One step of a build-up session: maybe a short explanation, then an English sentence to say in the language. */
export interface BuildStep {
  /** spoken before the prompt, in English: a new piece or a pattern; "" for most steps */
  note: string;
  /** the English sentence to say (a hint in brackets when English is ambiguous: "(to a friend)") */
  en: string;
  answer: string;
  /** other right answers */
  alts: string[];
  /** Japanese: the answer in hiragana; Arabic: in Latin letters */
  reading?: string;
  /** the new piece this step brings in ("θέλω = I want"), if any */
  fresh?: string;
}

/** A build-up session (src/views/Build.tsx), written by Claude Opus in order (n = 1, 2, …), kept and synced. */
export interface Build extends Item {
  lang: Lang;
  n: number;
  title: string;
  steps: BuildStep[];
  /** the new pieces it brings in ("target = English"): later sessions are given these to build on */
  pieces: string[];
  /** grammar topics it touches (src/data/grammar.ts ids) */
  topics: string[];
  /** what I asked it to include, if anything */
  wish?: string;
  /** the step to go on from */
  at: number;
  /** steps answered "Not quite" (in any go) */
  missed: number[];
  /** finished (the last time) */
  doneAt?: number;
  model: string;
  writtenOn: string;
  /** shipped with the app (src/data/builds.ts) */
  seeded?: boolean;
  /** the jobs-server job that wrote it (PLAN.md §7g) */
  job?: string;
}

/** Counters for one day, language and device (each device writes its own, so sync never loses counts). */
export interface DayLog extends Item {
  date: string;
  lang: Lang;
  device: string;
  reviews: number;
  newWords: number;
  /** seconds of reading / listening, talking */
  readSec: number;
  talkSec: number;
  turns: number;
}

/** Claude usage for one month and device (each device writes its own, like day logs): calls and an estimated cost. */
export interface Usage extends Item {
  /** YYYY-MM, local time */
  month: string;
  device: string;
  calls: number;
  /** estimated from the responses' token counts (src/lib/cost.ts) */
  usd: number;
  /** the latest call, ms */
  last: number;
  /** prompt tokens this month (cache reads and writes included), and how many of them were cache reads */
  inTok?: number;
  cacheTok?: number;
}

/** A long Claude job written on the jobs server (PLAN.md §7g, src/state/serverJobs.ts), so it goes on with the app
    closed. Synced (in the encrypted gist), so any device can collect it; `seal` is the key its answer is sealed with
    on the server (made for this job only). */
export interface Job extends Item {
  kind: "build" | "lesson";
  lang: Lang;
  /** what it writes: "build:<lang>" (the next session) or the lesson's topic id */
  ref: string;
  /** build: the session's number and the wish it was asked with */
  n?: number;
  wish?: string;
  /** base64url AES-256-GCM key */
  seal: string;
  /** the device that started it (prefs.device) */
  device: string;
  startedAt: number;
  state: "running" | "done" | "failed";
  error?: string;
}

export interface LangSettings {
  /** new words a day */
  newPerDay: number;
  retention: number;
  /** how I describe my level to Claude */
  level: string;
  /** Japanese: furigana over "unknown" kanji only, all, or none */
  furigana: "unknown" | "all" | "none";
  /** Arabic: show harakat; Russian: show stress marks */
  harakat: boolean;
  /** show transliteration under words */
  translit: boolean;
  /** add a "say" card once a word's recognition is this stable (days); 0 = right away */
  sayAfterDays: number;
  /** Japanese: kanji I know, as one string */
  knownKanji: string;
  /** Japanese: new kanji cards a day (most used first; 0 = none) */
  kanjiPerDay: number;
  /** script characters / rows marked known (charIds) */
  knownChars: string[];
  /** "I know the N most common words" (src/lib/freq.ts): they count as known in coverage and for Claude; 0 = none */
  knownTop: number;
  /** the share of known words I aim for in what I read ("Best for me" in imported files), 0.9–0.98 */
  aim: number;
}

export interface Settings {
  lang: Record<Lang, LangSettings>;
  updatedAt: number;
}

export interface AppState {
  v: 1;
  words: Word[];
  cards: Card[];
  texts: Text[];
  chats: Chat[];
  days: DayLog[];
  lessons: Lesson[];
  gcards: GCard[];
  /** build-up sessions (absent in older copies) */
  builds: Build[];
  /** Claude usage per month and device (absent in older copies) */
  usage: Usage[];
  /** jobs on the jobs server (absent in older copies) */
  jobs?: Job[];
  settings: Settings;
  updatedAt: number;
}
