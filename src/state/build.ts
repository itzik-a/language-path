/* Build-up sessions (PLAN.md §7d): written by Claude in order, kept and synced; where I stopped goes with them.
   Steps I answer "Not quite" become "Say it" cards in the daily reviews (kind "speak", at most SPEAK_NEW_PER_DAY
   new a day: src/lib/queue.ts). */
import { today } from "../lib/dates";
import { newSrs } from "../lib/srs";
import { showToast } from "../lib/toast";
import type { AppState, Build, BuildStep, Lang } from "../types";
import { live } from "./actions";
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

export function saveBuild(lang: Lang, n: number, body: Pick<Build, "title" | "steps" | "pieces" | "topics">, wish: string, model: string): string {
  const id = buildId(lang, n);
  update((s) => {
    const b: Build = { id, updatedAt: Date.now(), lang, n, ...body, ...(wish.trim() ? { wish: wish.trim() } : {}), at: 0, missed: [], model, writtenOn: today() };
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

/** Sessions that touch a grammar topic. */
export const buildsForTopic = (s: AppState, lang: Lang, topic: string) => buildsOf(s, lang).filter((b) => b.topics.includes(topic));

/** How many seconds to leave for saying it in hands-free mode: longer answers get longer. */
export function thinkSeconds(st: BuildStep, pace: "short" | "normal" | "long"): number {
  const base = 2.5 + Math.min(7, [...st.answer].length * 0.12);
  return Math.round(base * { short: 0.7, normal: 1, long: 1.5 }[pace] * 10) / 10;
}
