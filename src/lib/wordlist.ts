/* Word lists from other apps: Migaku's word export (JSON: { language, words: [{ word, reading, status }] }), a CSV
   with a header (word / reading / status columns), or plain text, one word a line (a tab or comma, then its reading).
   planImport() works out what a list would change in my words (pure, tested); importWordList() in actions applies it. */
import type { AppState, Lang, Word } from "../types";
import { fold, kanjiIn, wordKey } from "./langs";

export type ListStatus = "known" | "learning" | "ignored";
export interface ListWord { word: string; reading?: string; status: ListStatus }
export interface WordList {
  words: ListWord[];
  /** the list's language, when it says (Migaku: "ja") */
  lang?: string;
  /** entries left out: empty, or "unknown" in the other app */
  skipped: number;
}

/** A status as other apps write it; undefined = leave the entry out (unknown). No status at all = known. */
function statusOf(x: unknown): ListStatus | undefined {
  if (x === undefined || x === null || x === "") return "known";
  const v = String(x).trim().toLowerCase();
  if (v === "known" || v === "2" || v === "mature") return "known";
  if (v === "learning" || v === "1" || v === "tracked") return "learning";
  if (v === "ignored") return "ignored";
  return undefined;
}

const NOT_A_LIST = "That file isn't a word list I can read: Migaku's JSON export, a CSV with a word column, or one word a line.";

export function parseWordList(name: string, text: string): WordList {
  const body = text.replace(/^﻿/, "");
  const out: WordList = { words: [], skipped: 0 };
  const push = (word: unknown, reading: unknown, status: unknown) => {
    const w = typeof word === "string" ? word.trim() : "";
    const st = statusOf(status);
    if (!w || !st) { out.skipped++; return; }
    const r = typeof reading === "string" ? reading.trim() : "";
    out.words.push({ word: w, ...(r && r !== w ? { reading: r } : {}), status: st });
  };

  if (/\.json$/i.test(name) || /^\s*[[{]/.test(body)) {
    let raw: unknown;
    try { raw = JSON.parse(body); } catch { throw new Error(NOT_A_LIST); }
    const obj = raw as { words?: unknown; language?: unknown } | null;
    const items = Array.isArray(raw) ? raw : Array.isArray(obj?.words) ? obj!.words as unknown[] : null;
    if (!items) throw new Error(NOT_A_LIST);
    if (typeof obj?.language === "string") out.lang = obj.language;
    for (const it of items) {
      if (typeof it === "string") { push(it, "", ""); continue; }
      const x = (it ?? {}) as Record<string, unknown>;
      push(x.word ?? x.dictForm ?? x.lemma ?? x.term, x.reading ?? x.secondary, x.status ?? x.knownStatus);
      if (!out.lang && typeof x.language === "string") out.lang = x.language;
    }
    return out;
  }

  const lines = body.split(/\r?\n/).filter((l) => l.trim());
  const first = lines[0] ? splitRow(lines[0]).map((c) => c.toLowerCase()) : [];
  const col = (...names: string[]) => first.findIndex((c) => names.includes(c));
  const wi = col("word", "lemma", "term", "dictform");
  if (wi >= 0) {
    const ri = col("reading", "kana"), si = col("status"), li = col("language", "lang");
    for (const line of lines.slice(1)) {
      const c = splitRow(line);
      push(c[wi], ri >= 0 ? c[ri] : "", si >= 0 ? c[si] : "");
      if (!out.lang && li >= 0 && c[li]) out.lang = c[li];
    }
  } else {
    for (const line of lines) { const c = line.split(/\t|,/); push(c[0], c[1] ?? "", ""); }
  }
  if (!out.words.length && !out.skipped) throw new Error(NOT_A_LIST);
  return out;
}

/** One CSV row: commas (or tabs) between fields, "quoted, fields" with "" for a quote. */
function splitRow(line: string): string[] {
  const sep = line.includes("\t") && !line.includes(",") ? "\t" : ",";
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"' && !cur) q = true;
    else if (ch === sep) { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

// ── what a list changes ───────────────────────────────────────

export interface ImportPlan {
  lang: Lang;
  /** words I don't have yet (or removed ones), with the status they get: known, ignored, or "new" at the front of the queue */
  add: { word: string; reading?: string; status: Exclude<Word["status"], "learning"> }[];
  /** my words that change: queued words the list knows (→ known) or ignores (→ ignored), and "learning" ones moved up the queue */
  change: { id: string; status: Word["status"]; front: boolean }[];
  /** already as the list says (or further on: a word I'm learning that the list knows stays learning, with its cards) */
  same: number;
  /** my words I'm learning that the list says I know: kept as learning, their cards go on */
  keptLearning: number;
  /** the same word twice in the list (Migaku keeps one per reading: 良い よい / いい) */
  dupes: number;
  /** Japanese: kanji in the known words that aren't in "Kanji I know" yet */
  kanji: string[];
}

export function planImport(s: AppState, lang: Lang, list: WordList): ImportPlan {
  const plan: ImportPlan = { lang, add: [], change: [], same: 0, keptLearning: 0, dupes: 0, kanji: [] };
  const mine = new Map(s.words.filter((w) => w.lang === lang).map((w) => [w.id, w]));
  const seen = new Set<string>();
  const kanji = new Set<string>();
  for (const x of list.words) {
    const id = wordKey(lang, x.word);
    if (seen.has(id)) { plan.dupes++; continue; }
    seen.add(id);
    if (lang === "ja" && x.status === "known") for (const k of kanjiIn(x.word)) kanji.add(k);
    const w = mine.get(id);
    if (!w || w.deletedAt) {
      const reading = lang === "ja" && x.reading && fold(lang, x.reading) !== fold(lang, x.word) ? x.reading : undefined;
      plan.add.push({ word: x.word, ...(reading ? { reading } : {}), status: x.status === "learning" ? "new" : x.status });
      continue;
    }
    if (w.status !== "new") {
      if (w.status === "learning" && x.status === "known") plan.keptLearning++;
      else plan.same++;
      continue;
    }
    plan.change.push({ id, status: x.status === "learning" ? "new" : x.status, front: x.status === "learning" });
  }
  const have = new Set(s.settings.lang.ja.knownKanji);
  if (lang === "ja") plan.kanji = [...kanji].filter((k) => !have.has(k));
  return plan;
}
