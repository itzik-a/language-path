/* Long Claude jobs on the jobs server (PLAN.md §7g): build-up sessions and grammar lessons, written there so they go
   on when the app is closed or in the background. Starting one notes it in the state (`jobs`, synced in the
   encrypted gist, with the key its answer is sealed with) and sends it to the server with this device's Claude key
   (dropped there when the job ends) and, when notifications are on here, a "ready" and a "failed" notification
   sealed for this device. The app collects what's finished: on start, on coming back to the front, when a sync
   brings a running job, and every POLL_MS while one runs and the app is open. Any device with the server set up
   can collect any job; the result is saved with the job's id (`job` on the session or lesson), so it's saved once. */
import { topicById, topicsFor } from "../data/grammar";
import type { ServerMessage } from "../lib/claude";
import { deleteJob, getJob, getServer, newJobId, newSealKey, openAnswer, putJob, ServerError, useServer, type JobStatus } from "../lib/jobServer";
import { LANG } from "../lib/langs";
import { getPrefs, usePrefs } from "../lib/prefs";
import { appUrl, sealedForJob } from "../lib/push";
import { showToast } from "../lib/toast";
import type { PushNote } from "../lib/webpush";
import type { AppState, Job, Lang } from "../types";
import { buildId, buildsOf, nextBuildN, saveBuild } from "./build";
import { lessonOf, saveLesson } from "./grammar";
import { getState, subscribe, update, useAppState } from "./store";

export const POLL_MS = 8000;
/** A job the server has no record of after this long never reached it (the app was closed while sending). */
const LOST_MS = 2 * 60_000;

/** Jobs go to the server when it's set up on this device and there's a Claude key. */
export const serverOn = () => !!getServer() && !!getPrefs().claudeKey;
export function useServerOn() {
  const s = useServer();
  const p = usePrefs();
  return !!s && !!p.claudeKey;
}

const jobsOf = (s: AppState) => (s.jobs ?? []).filter((j) => !j.deletedAt);

function patch(id: string, p: Partial<Job>) {
  update((s) => {
    const j = s.jobs?.find((x) => x.id === id);
    if (!j) return;
    Object.assign(j, p, { updatedAt: Date.now() });
  });
}

/** Whether the job's result is in the state already (collected here or on another device). */
function written(s: AppState, j: Job): boolean {
  if (j.kind === "build") return !!s.builds.find((b) => b.id === buildId(j.lang, j.n ?? 0) && b.job === j.id);
  return lessonOf(s, j.ref)?.job === j.id;
}

/** Whether something newer than the job has taken its place (so its failure no longer matters). */
function overtaken(s: AppState, j: Job): boolean {
  if (j.kind === "build") return buildsOf(s, j.lang).some((b) => b.n >= (j.n ?? 0));
  const l = lessonOf(s, j.ref);
  return !!l && l.updatedAt > j.startedAt;
}

// ── starting ──────────────────────────────────────────────────

async function submit(base: Pick<Job, "kind" | "lang" | "ref" | "n" | "wish">, req: { beta: string[]; request: Record<string, unknown> }, notes: { done: PushNote; failed: PushNote }) {
  const claudeKey = getPrefs().claudeKey;
  if (!claudeKey) throw new Error("Add your Claude API key in Settings first.");
  const now = Date.now();
  const job: Job = { ...base, id: newJobId(), seal: newSealKey(), device: getPrefs().device, startedAt: now, updatedAt: now, state: "running" };
  update((s) => { (s.jobs ??= []).push(job); });
  try {
    const notify = await sealedForJob(notes.done, notes.failed).catch(() => null);
    await putJob(job.id, { claudeKey, ...req, seal: job.seal, notify });
  } catch (e) {
    patch(job.id, { state: "failed", error: (e as Error).message });
    throw e;
  }
  schedule();
}

/** The next build-up session, written on the server. Resolves (with its number) once the server has the job. */
export async function startBuildJob(lang: Lang, wish: string): Promise<number> {
  const claude = await import("../lib/claude");
  const st = getState();
  const n = nextBuildN(st, lang);
  const req = claude.buildJob(lang, {
    level: st.settings.lang[lang].level, known: claude.knownList(st, lang, 300), n,
    before: buildsOf(st, lang).map((b) => ({ n: b.n, title: b.title, pieces: b.pieces })), wish, topics: topicsFor(lang),
  });
  const name = LANG[lang].name;
  await submit({ kind: "build", lang, ref: `build:${lang}`, n, ...(wish.trim() ? { wish: wish.trim() } : {}) }, req, {
    done: { title: `${name} session ${n} is ready`, body: "Tap to start it.", navigate: appUrl("#build"), tag: `build-${lang}` },
    failed: { title: `${name} session ${n} wasn't written`, body: "Open the app to see why, and try again.", navigate: appUrl("#build"), tag: `build-${lang}` },
  });
  return n;
}

/** A grammar lesson (new or rewritten), written on the server. */
export async function startLessonJob(lang: Lang, topicId: string): Promise<void> {
  const topic = topicById(lang, topicId);
  if (!topic) throw new Error("No such topic.");
  const claude = await import("../lib/claude");
  const st = getState();
  const req = claude.lessonJob(lang, topic, { level: st.settings.lang[lang].level, known: claude.knownList(st, lang, 300) });
  const at = appUrl(`#grammar/${topic.id}`);
  await submit({ kind: "lesson", lang, ref: topic.id }, req, {
    done: { title: `The lesson "${topic.title}" is ready`, body: `${LANG[lang].name} grammar: tap to read it.`, navigate: at, tag: `lesson-${topic.id}` },
    failed: { title: `The lesson "${topic.title}" wasn't written`, body: "Open the app to see why, and try again.", navigate: at, tag: `lesson-${topic.id}` },
  });
}

// ── collecting ────────────────────────────────────────────────

/** The server's reason, in the words the app uses for Claude's errors elsewhere. */
export function failReason(st: Pick<JobStatus, "error" | "status">): string {
  if (st.status === 401) return "Claude didn't accept the API key. Check it in Settings.";
  if (st.status === 403) return "This API key isn't allowed to use that model.";
  if (st.status === 429) return "Claude is busy right now (rate limit). Try again in a minute.";
  if (st.status === 529) return "Claude is overloaded right now. Try again in a few minutes.";
  if (st.status === 400) return `Claude couldn't do this request: ${st.error ?? ""}`.trim();
  return st.error ? (st.status ? `Claude had a problem (${st.status}: ${st.error}). Try again.` : `${st.error}`) : "Something went wrong on the jobs server. Try again.";
}

function failText(j: Job, why: string): string {
  if (j.kind === "build") return `Session ${j.n} wasn't written: ${why}`;
  return `The lesson "${topicById(j.lang, j.ref)?.title ?? j.ref}" wasn't written: ${why}`;
}

async function collectOne(j: Job): Promise<void> {
  let st: JobStatus;
  try {
    st = await getJob(j.id);
  } catch (e) {
    if (e instanceof ServerError && e.status === 404) {
      const s = getState();
      if (written(s, j)) patch(j.id, { state: "done" });
      else if (Date.now() - j.startedAt > LOST_MS) patch(j.id, { state: "failed", error: "The jobs server doesn't have this job (it never got there, or it ended more than three days ago). Try again." });
    }
    return; // offline, or the server is down: next time
  }
  if (st.state === "running") return;
  if (written(getState(), j)) { patch(j.id, { state: "done" }); void deleteJob(j.id).catch(() => {}); return; }
  if (st.state === "failed" || !st.result) {
    const why = failReason(st);
    patch(j.id, { state: "failed", error: why });
    showToast(failText(j, why));
    void deleteJob(j.id).catch(() => {});
    return;
  }
  try {
    const msg = (await openAnswer(st.result, j.seal)) as ServerMessage;
    const claude = await import("../lib/claude");
    if (j.kind === "build") {
      const r = claude.buildFromServer(j.lang, msg, topicsFor(j.lang).map((t) => t.id));
      saveBuild(j.lang, j.n ?? nextBuildN(getState(), j.lang), r, j.wish ?? "", "claude-opus-5-5", j.id);
      showToast(`Session ${j.n} is ready: ${r.title}`);
    } else {
      saveLesson(j.lang, j.ref, claude.lessonFromServer(j.lang, msg), "claude-opus-5-5", j.id);
      showToast(`The lesson "${topicById(j.lang, j.ref)?.title ?? j.ref}" is ready`);
    }
    patch(j.id, { state: "done" });
  } catch (e) {
    const why = (e as Error).message || "The answer couldn't be read.";
    patch(j.id, { state: "failed", error: why });
    showToast(failText(j, why));
  }
  void deleteJob(j.id).catch(() => {});
}

let collecting: Promise<void> | null = null;

/** Ask the server about every running job and save what's finished. */
export function collectJobs(): Promise<void> {
  if (!getServer()) return Promise.resolve();
  if (collecting) return collecting;
  const run = (async () => {
    for (const j of jobsOf(getState()).filter((x) => x.state === "running")) await collectOne(j).catch((e) => console.warn("[jobs]", e));
  })();
  const p = run.finally(() => { if (collecting === p) collecting = null; });
  collecting = p;
  return p;
}

let timer: number | undefined;
const anyRunning = () => jobsOf(getState()).some((j) => j.state === "running");

/** Keep asking while a job runs and the app is on screen. */
function schedule() {
  if (timer !== undefined) return;
  if (typeof document === "undefined" || !getServer() || !anyRunning() || document.visibilityState !== "visible") return;
  timer = window.setTimeout(() => {
    timer = undefined;
    void collectJobs().finally(schedule);
  }, POLL_MS);
}

function now() { void collectJobs().finally(schedule); }

/** Once, at start. */
export function startJobWatcher() {
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") now(); });
  window.addEventListener("online", now);
  subscribe(schedule); // a sync may bring a job started on another device
  now();
}

// ── for the pages ─────────────────────────────────────────────

/** The newest job for `ref`: running, or its failure (until something newer has taken its place). */
export function useServerJob(ref: string): { running?: Job; error: string; here: boolean } {
  const s = useAppState();
  const server = useServer();
  const last = jobsOf(s).filter((j) => j.ref === ref).sort((a, b) => b.startedAt - a.startedAt)[0];
  return {
    running: last?.state === "running" ? last : undefined,
    error: last?.state === "failed" && !overtaken(s, last) ? last.error ?? "" : "",
    /** this device can collect it (the server is set up here) */
    here: !!server,
  };
}
