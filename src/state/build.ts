/* Build-up sessions (PLAN.md §7d): written by Claude in order, kept and synced; where I stopped goes with them.
   Steps I answer "Not quite" become "Say it" cards in the daily reviews (kind "speak", at most SPEAK_NEW_PER_DAY
   new a day: src/lib/queue.ts). */
import { today } from "../lib/dates";
import { newSrs } from "../lib/srs";
import { showToast } from "../lib/toast";
import type { AppState, Build, BuildStep, Lang } from "../types";import { live } from "./actions";
import { getState, update } from "./store";

/** The languages with build-up sessions so far. */
export const BUILD_LANGS: Lang[] = ["el", "ar", "pl", "ja", "pt"];
export const hasBuild = (lang: Lang) => BUILD_LANGS.includes(lang);

export const buildId = (lang: Lang, n: number) => `b_${lang}_${n}`;

/** A language's sessions, in order. */
export const buildsOf = (s: AppState, lang: Lang): Build[] => live(s.builds ?? []).filter((b) => b.lang === lang).sort((a, b) => a.n - b.n);

/** The number the next session to write gets. */
export const nextBuildN = (s: AppState, lang: Lang) => (buildsOf(s, lang).at(-1)?.n ?? 0) + 1;

/** The session to carry on with: the first one not finished (undefined when all are, or there are none). */
export const currentBuild = (s: AppState, lang: Lang): Build | undefined => buildsOf(s, lang).find((b) => !b.doneAt);

export function saveBuild(lang: Lang, n: number, body: Pick<Build, "title" | "steps" | "pieces" | "topics">, wish: string, model: string, job?: string): string {
  const id = buildId(lang, n);
  update((s) => {
    const b: Build = { id, updatedAt: Date.now(), lang, n, ...body, ...(wish.trim() ? { wish: wish.trim() } : {}), at: 0, missed: [], model, writtenOn: today(), ...(job ? { job } : {}) };
    s.builds ??= [];
    const i = s.builds.findIndex((x) => x.id === id);
    if (i >= 0) s.builds[i] = b; else s.builds.push(b);
  });
  return id;
}

/** Where I am in a session (the step to go on from). Finishing sets doneAt; going back into a finished one keeps it. */
export function setBuildAt(id: string, at: number) {
  update((s) => {
    const b = s.builds.find((x) => x.id === id);
    if (!b || b.at === at) return;
    if (at >= b.steps.length) { b.doneAt = Date.now(); b.at = 0; } else b.at = at;
    b.updatedAt = Date.now();
  });
}

export const speakCardId = (buildId: string, i: number) => `c_speak_${buildId}_${i}`;

/** A step answered "Not quite": noted on the session, and a "Say it" card for the daily reviews (or the old one back). */
export function missStep(id: string, i: number): boolean {
  let added = false;
  update((s) => {
    const b = s.builds.find((x) => x.id === id);
    const step = b?.steps[i];
    if (!b || !step) return;
    const now = Date.now();
    if (!b.missed.includes(i)) { b.missed = [...b.missed, i]; b.updatedAt = now; }
    const cid = speakCardId(id, i);
    const old = s.cards.find((c) => c.id === cid);
    if (old) {
      // a card left from an earlier session with this id (removed, then written again) takes the new sentence
      if (old.step?.step.answer !== step.answer) { old.step = { step, buildId: id, i }; old.updatedAt = now; }
      if (old.deletedAt || old.suspended) { delete old.deletedAt; delete old.suspended; old.updatedAt = now; added = true; }
      return;
    }
    s.cards.push({ id: cid, updatedAt: now, lang: b.lang, kind: "speak", step: { step, buildId: id, i }, srs: newSrs(now), log: [], addedOn: today() });
    added = true;
  });
  return added;
}

/** Start a session over from its first step. */
export function restartBuild(id: string) {
  update((s) => { const b = s.builds.find((x) => x.id === id); if (b) { b.at = 0; b.updatedAt = Date.now(); } });
}

export function removeBuild(id: string) {
  const b = getState().builds.find((x) => x.id === id);
  if (!b) return;
  const set = (on: boolean) => update((s) => {
    const x = s.builds.find((y) => y.id === id)!;
    if (on) x.deletedAt = Date.now(); else delete x.deletedAt;
    x.updatedAt = Date.now();
  });
  set(true);
  showToast(`Removed session ${b.n}`, { label: "Undo", run: () => set(false) });
}

/** The answers that count for a step (for the microphone check and typed "Say it" cards). */
export const stepAnswers = (st: BuildStep) => [st.answer, ...st.alts, st.reading ?? ""];

// ── notes and pieces: English with words of the language in it ──

/** A bit of a note: English (spoken in the English voice), a word or phrase of the language (spoken in its voice,
    `reading` = Japanese kana / Arabic Latin letters), or Hebrew (shown, never spoken). */
export type NotePart = { kind: "en" | "x" | "he"; text: string; reading?: string };

const RUN = (cls: string) => new RegExp(`([${cls}](?:[${cls}\\p{M}\\s'’ʼ.,-]*[${cls}\\p{M}])?)`, "u");
/** Runs of each script that needs its own voice (or, Hebrew, its own direction). */
const SCRIPT: Partial<Record<Lang, RegExp>> = {
  ar: RUN("\\p{scx=Arabic}"),
  el: RUN("\\p{scx=Greek}"),
  ru: RUN("\\p{scx=Cyrillic}"),
  ja: RUN("\\p{scx=Han}\\p{scx=Hiragana}\\p{scx=Katakana}ー々〜"),
};
const HEBREW = RUN("\\u0590-\\u05FF\\uFB1D-\\uFB4F");
/** A marked word that is all Hebrew (a cognate marked by mistake): shown, never spoken. */
const ALL_HEBREW = /^[\u0590-\u05FF\uFB1D-\uFB4F\p{M}\s'’"״׳.,-]+$/u;

const split = (s: string, re: RegExp, kind: NotePart["kind"], rest: NotePart["kind"]): NotePart[] =>
  s.split(new RegExp(re.source, "gu")).map((t, i) => ({ kind: i % 2 ? kind : rest, text: t })).filter((p) => p.text);

/** A note in parts. Notes mark words of the language as [[word]] or [[word|reading]]; older notes have no marks.
    For Arabic, Greek, Russian and Japanese, runs of that script outside the marks (a whole word in an older note, or
    a lone letter like ع in a newer one) count as the language's words too, so the English voice never reads them. */
export function noteParts(lang: Lang, note: string): NotePart[] {
  const out: NotePart[] = [];
  const marked = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
  const english = (s: string) => {
    for (const p of split(s, HEBREW, "he", "en")) {
      if (p.kind === "en" && SCRIPT[lang]) out.push(...split(p.text, SCRIPT[lang]!, "x", "en"));
      else out.push(p);
    }
  };
  let at = 0;
  for (let m = marked.exec(note); m; m = marked.exec(note)) {
    english(note.slice(at, m.index));
    if (ALL_HEBREW.test(m[1])) out.push({ kind: "he", text: m[1].trim() });
    else out.push({ kind: "x", text: m[1].trim(), ...(m[2]?.trim() ? { reading: m[2].trim() } : {}) });
    at = m.index + m[0].length;
  }
  english(note.slice(at));
  return out;
}

/** A note as plain text (marks taken out), e.g. for a short line under a card. */
export const notePlain = (lang: Lang, note: string) => noteParts(lang, note).map((p) => p.text).join("");

/** English for the English voice (a step's prompt): Hebrew and words of the language left out. */
export const englishSpoken = (lang: Lang, text: string) =>
  noteParts(lang, text).filter((p) => p.kind === "en").map((p) => p.text).join("").replace(/\(\s*\)/g, "").replace(/\s{2,}/g, " ").trim();

/** Kana for the Japanese words a session says: marked note words and step answers, so a piece written in kanji
    (pieces carry no reading) can be spoken from its kana. */
export function sessionReadings(b: Pick<Build, "steps">): Map<string, string> {
  const out = new Map<string, string>();
  for (const st of b.steps) {
    if (st.reading && !out.has(st.answer)) out.set(st.answer, st.reading);
    for (const p of noteParts("ja", st.note)) if (p.kind === "x" && p.reading && !out.has(p.text)) out.set(p.text, p.reading);
  }
  return out;
}

/** A piece ("target = English") in its two halves; a piece without " = " is all English. */
export function pieceParts(piece: string): { target: string; en: string } {
  const i = piece.indexOf(" = ");
  return i < 0 ? { target: "", en: piece.trim() } : { target: piece.slice(0, i).trim(), en: piece.slice(i + 3).trim() };
}

/** Sessions that touch a grammar topic. */
export const buildsForTopic = (s: AppState, lang: Lang, topic: string) => buildsOf(s, lang).filter((b) => b.topics.includes(topic));

/** How many seconds to leave for saying it in hands-free mode: longer answers get longer. */
export function thinkSeconds(st: BuildStep, pace: "short" | "normal" | "long"): number {
  const base = 2.5 + Math.min(7, [...st.answer].length * 0.12);
  return Math.round(base * { short: 0.7, normal: 1, long: 1.5 }[pace] * 10) / 10;
}
