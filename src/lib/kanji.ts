/* The kanji in everyday use (src/data/kanji.txt, built by scripts/kanji/build.py from KANJIDIC2 and JMdict, EDRDG,
   CC BY-SA 4.0): the 2,136 jōyō kanji and the other kanji in the 10,000 most common words, most used first, with
   meanings, on / kun readings and example words. Loaded on demand (its own hashed chunk, kept offline by the service
   worker), like the frequency lists. Kanji cards (kind "kanji", src/state/actions.ts) are made from it. */
import { useEffect, useSyncExternalStore } from "react";
import type { AppState } from "../types";
import { kanjiIn, wordKey } from "./langs";

export interface KanjiExample { w: string; r: string; g: string }

export interface KanjiInfo {
  k: string;
  /** 1 = most used */
  rank: number;
  /** 1–6 taught in primary school, 8 the rest of the jōyō list, 9 / 10 name kanji, 0 none */
  grade: number;
  strokes: number;
  /** uses per million kanji in the 10,000 most common words (0 = not in them) */
  ppm: number;
  /** katakana */
  on: string[];
  /** hiragana, okurigana after a dot (た.べる), prefixes / suffixes with a dash */
  kun: string[];
  means: string[];
  ex: KanjiExample[];
}

export interface KanjiData { list: KanjiInfo[]; byChar: Map<string, KanjiInfo>; jouyou: number }

export const isJouyou = (k: KanjiInfo) => k.grade >= 1 && k.grade <= 8 && k.grade !== 7;

export function parseKanji(text: string): KanjiData {
  const list: KanjiInfo[] = [];
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const [k, grade, strokes, ppm, on, kun, means, ex] = line.split("\t");
    list.push({
      k, rank: list.length + 1, grade: Number(grade) || 0, strokes: Number(strokes) || 0, ppm: Number(ppm) || 0,
      on: on ? on.split(" ") : [], kun: kun ? kun.split(" ") : [], means: means ? means.split("; ") : [],
      ex: ex ? ex.split("|").map((e) => { const [w, r, g] = e.split(":"); return { w, r, g }; }) : [],
    });
  }
  return { list, byChar: new Map(list.map((x) => [x.k, x])), jouyou: list.filter(isJouyou).length };
}

/** The share of kanji in everyday words (by use) that these kanji cover, 0–1. */
export function kanjiCover(d: KanjiData, known: Iterable<string>): number {
  let all = 0, have = 0;
  const set = new Set(known);
  for (const x of d.list) { all += x.ppm; if (set.has(x.k)) have += x.ppm; }
  return all ? have / all : 0;
}

/** How many of the most used kanji cover `share` of everyday kanji use. */
export function topFor(d: KanjiData, share: number): number {
  const all = d.list.reduce((a, x) => a + x.ppm, 0);
  let sum = 0;
  for (const x of d.list) { sum += x.ppm; if (sum >= share * all) return x.rank; }
  return d.list.length;
}

/** A kun reading split for display: "た.べる" → stem "た", okurigana "べる"; "-び" → stem "び", suffix. */
export function kunParts(kun: string): { pre: boolean; stem: string; oku: string; post: boolean } {
  const pre = kun.endsWith("-"), post = kun.startsWith("-");
  const [stem, oku = ""] = kun.replace(/^-|-$/g, "").split(".");
  return { pre, stem, oku, post };
}

/** A kanji to learn next. `word` is the word it comes with when it isn't in a word I'm learning: a word of mine
    waiting in the queue that has it, else its most common example word (one I don't have yet). */
export interface NextKanji { k: string; word?: KanjiExample }

/** The next kanji to learn, `n` of them: kanji in words I'm learning first (most used first), then the most used,
    each with a word, so no kanji comes alone (2026-12-19, my choice: kanji are learned through words). A kanji in a
    word I know needs no new word; one with no word to bring is passed over. Skips kanji I know and kanji that have a
    card already (live or removed: a removed card is a choice). */
export function nextKanji(d: KanjiData, s: AppState, n: number): NextKanji[] {
  if (n <= 0) return [];
  const skip = new Set([...s.settings.lang.ja.knownKanji]);
  for (const c of s.cards) if (c.kind === "kanji" && c.kanji) skip.add(c.kanji);
  const words = s.words.filter((w) => w.lang === "ja");
  const byId = new Map(words.map((w) => [w.id, w]));
  const live = words.filter((w) => !w.deletedAt);
  const mine = new Set<string>(), inKnown = new Set<string>();
  const queued = new Map<string, KanjiExample>(); // kanji → the first word waiting in my queue that has it
  for (const w of live) {
    for (const k of kanjiIn(w.lemma)) {
      if (w.status === "learning") mine.add(k);
      if (w.status === "known") inKnown.add(k);
    }
  }
  for (const w of live.filter((x) => x.status === "new").sort((a, b) => a.rank - b.rank)) {
    for (const k of kanjiIn(w.lemma)) if (!queued.has(k)) queued.set(k, { w: w.lemma, r: w.reading ?? "", g: w.gloss });
  }
  const out: NextKanji[] = [];
  const firstMine = [...mine].filter((k) => d.byChar.has(k) && !skip.has(k)).sort((a, b) => d.byChar.get(a)!.rank - d.byChar.get(b)!.rank);
  for (const k of firstMine) { if (out.length >= n) return out; out.push({ k }); skip.add(k); }
  // an example word I don't have (removed or ignored ones are a choice), one whose other kanji I have first
  const fresh = (e: KanjiExample) => !byId.has(wordKey("ja", e.w));
  for (const x of d.list) {
    if (out.length >= n) break;
    if (skip.has(x.k)) continue;
    if (inKnown.has(x.k)) { out.push({ k: x.k }); skip.add(x.k); continue; }
    const ex = x.ex.filter(fresh);
    const word = queued.get(x.k) ?? ex.find((e) => kanjiIn(e.w).every((k) => k === x.k || skip.has(k))) ?? ex[0];
    if (!word) continue;
    out.push({ k: x.k, word });
    skip.add(x.k);
  }
  return out;
}

// ── loading ───────────────────────────────────────────────────

const file = () => import("../data/kanji.txt?raw").then((m) => m.default);
let cache: KanjiData | undefined;
let pending: Promise<KanjiData | undefined> | undefined;
const listeners = new Set<() => void>();

/** Load the kanji list (once); undefined if it couldn't load (offline before it was cached). */
export function loadKanji(): Promise<KanjiData | undefined> {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = file().then((text) => {
      cache = parseKanji(text);
      listeners.forEach((l) => l());
      return cache;
    }).catch((e) => { console.warn("[kanji] load failed", e); pending = undefined; return undefined; });
  }
  return pending;
}

export const getKanji = () => cache;

/** The kanji list for a component: undefined until it has loaded, then it re-renders. */
export function useKanji(on = true): KanjiData | undefined {
  const d = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => cache);
  useEffect(() => { if (on) void loadKanji(); }, [on]);
  return d;
}
