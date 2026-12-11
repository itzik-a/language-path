/* Forms: how every verb, noun and adjective of a language changes, as rules I can learn and apply to any word,
   with the exceptions. Shipped with the app (written and checked when it was built, not by Claude), one file per
   language in src/data/forms/<lang>.ts, loaded on demand like the frequency lists.
   - Chapter ids (`<lang>-f-…`) and drill keys (base + hint) never change once shipped: drill progress points at them
     (a GCard's `topic` is the chapter id, its `drill` the key).
   - Drills use words chosen to test the rule, many of them ones I haven't met: the point is applying the pattern.
   - Text follows the lesson conventions: rules in plain English with **bold** / *italic*; Russian forms carry stress
     marks; Japanese table cells are "form (reading)", Arabic ones "form (transliteration)" (FormTable splits them). */
import { useEffect, useState } from "react";
import { href } from "../lib/route";
import type { Drill, GTable, Lang } from "../types";

export type ChapterKind = "verb" | "noun" | "adj" | "pron";
export const KIND_LABEL: Record<ChapterKind, string> = { verb: "Verbs", noun: "Nouns", adj: "Adjectives", pron: "Pronouns, articles and numbers" };

/** An irregular word, or one that breaks the chapter's pattern: [dictionary form, its English, its key forms in the
    target language ("jem, jesz, jedzą · jadł, jadła"), what's odd about it in English (optional)]. */
export type ExceptionRow = [word: string, gloss: string, forms: string, note?: string];

/** A drill as written in the data: [dictionary form, its English, what's asked, the answer, other right answers
    joined with "|", the answer's reading (Japanese kana / Arabic Latin letters; also accepted)]. */
export type DrillRow = [base: string, gloss: string, hint: string, answer: string, alts?: string, reading?: string];

export interface Chapter {
  id: string;
  kind: ChapterKind;
  title: string;
  /** one line for the list */
  blurb: string;
  /** how to tell that a word follows this pattern, from its dictionary form (and gender) */
  spot: string;
  /** the rules, short paragraphs */
  rules: string[];
  tables: GTable[];
  /** the irregular words, or the ones that break this pattern, most common first */
  exceptions: ExceptionRow[];
  drills: DrillRow[];
  /** grammar topics (Claude's lessons) about the same thing */
  topics?: string[];
}

export interface FormsBook {
  /** a paragraph or two: how this language's words change, in one view */
  intro: string[];
  chapters: Chapter[];
}

/** A table as written in the data: rows are [row heading, ...cells]. */
export const table = (title: string, cols: string[], rows: string[][], note?: string): GTable =>
  ({ title, cols, rows: rows.map(([head, ...cells]) => ({ head, cells })), ...(note ? { note } : {}) });

const FILES = import.meta.glob<{ default: FormsBook }>("./forms/*.ts");
const fileOf = (lang: Lang) => `./forms/${lang}.ts`;
const cache = new Map<Lang, FormsBook>();

export const hasForms = (lang: Lang) => fileOf(lang) in FILES;
export const getForms = (lang: Lang): FormsBook | undefined => cache.get(lang);

export async function loadForms(lang: Lang): Promise<FormsBook | undefined> {
  const hit = cache.get(lang);
  if (hit || !hasForms(lang)) return hit;
  const book = (await FILES[fileOf(lang)]()).default;
  cache.set(lang, book);
  return book;
}

/** The language's forms book: `ready` once loaded (or when the language has none). */
export function useForms(lang: Lang): { book: FormsBook | undefined; ready: boolean } {
  const [, loaded] = useState(0);
  useEffect(() => {
    if (!getForms(lang)) void loadForms(lang).then(() => loaded((n) => n + 1));
  }, [lang]);
  const book = getForms(lang);
  return { book, ready: !!book || !hasForms(lang) };
}

export const isChapterId = (id: string) => /^[a-z]{2}-f-/.test(id);
const langOfChapter = (id: string) => id.slice(0, 2) as Lang;

/** A chapter by id, if its language is loaded. */
export function chapterById(id: string | undefined): Chapter | undefined {
  if (!id || !isChapterId(id)) return;
  return cache.get(langOfChapter(id))?.chapters.find((c) => c.id === id);
}

const drillCache = new WeakMap<Chapter, Drill[]>();

/** A chapter's drills in the shape of a lesson's: the gap is the whole sentence, the dictionary form is shown. */
export function chapterDrills(ch: Chapter): Drill[] {
  const hit = drillCache.get(ch);
  if (hit) return hit;
  const seen = new Set<string>();
  const out = ch.drills.map(([base, gloss, hint, answer, alts, reading]) => {
    let id = `${base}:${hint}`;
    for (let n = 2; seen.has(id); n++) id = `${base}:${hint}#${n}`;
    seen.add(id);
    const d: Drill = { id, sentence: "___", base, hint, answer, alts: alts ? alts.split("|") : [], tr: gloss, why: "" };
    if (reading) d.answerReading = reading;
    return d;
  });
  drillCache.set(ch, out);
  return out;
}

/** The drills behind a chapter id, or undefined when its language isn't loaded yet. */
export function drillsOfChapter(id: string): Drill[] | undefined {
  const ch = chapterById(id);
  return ch && chapterDrills(ch);
}

/** #grammar/forms, a chapter, or its practice. */
export const formsHref = (chapter?: string, practice = false) => href("grammar", ["forms", chapter, practice ? "practice" : ""].filter(Boolean).join("/"));
