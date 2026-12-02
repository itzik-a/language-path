/* Long Claude jobs (a grammar lesson, a build-up session): they take a few minutes and die with the page (the app
   closed, sent to the background, or reloaded). A job goes on if I leave its page, and the page shows it when I'm
   back; how it ended goes in a toast wherever I am, and a failure's reason stays for the page until the next try.
   This device notes each job it starts (localStorage, key → start time), so after a reload the page can say the
   last try was cut off instead of showing nothing. Kept for an hour at most. */
import { useEffect, useState } from "react";
import { showToast } from "./toast";

const running = new Map<string, Promise<void>>();
const failed = new Map<string, string>();

const LS_WRITING = "languagePath.writing";
function marks(): Record<string, number> { try { return JSON.parse(localStorage.getItem(LS_WRITING) || "{}"); } catch { return {}; } }
function mark(key: string, on: boolean) {
  const m = marks();
  if (on) m[key] = Date.now(); else delete m[key];
  localStorage.setItem(LS_WRITING, JSON.stringify(m));
}

/** The page is going away (reload, close): the job's request fails as it goes, and that must not clear its mark. */
let leaving = false;
if (typeof window !== "undefined") window.addEventListener("pagehide", () => { leaving = true; });

function cutOff(key: string, text: string): string {
  const at = marks()[key];
  if (!at || running.has(key)) return "";
  mark(key, false);
  if (Date.now() - at > 3_600_000) return "";
  failed.set(key, text); // shown like any failure until the next try
  return text;
}

/** Keep the screen on (a locked phone suspends the page, and a request or speech with it). Returns the release. */
export async function keepAwake(): Promise<() => void> {
  try {
    const lock = await (navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen");
    return () => { void lock?.release().catch(() => {}); };
  } catch { return () => {}; }
}

/** A long job by key: whether it's running, its error (or that the last try was cut off: `cutOffText`), and start(). */
export function useJob(key: string, cutOffText: string) {
  const [busy, setBusy] = useState(running.has(key));
  const [err, setErr] = useState(() => failed.get(key) ?? cutOff(key, cutOffText));
  useEffect(() => {
    setBusy(running.has(key));
    setErr(failed.get(key) ?? "");
    const p = running.get(key);
    if (p) void p.finally(() => { setBusy(false); setErr(failed.get(key) ?? ""); });
  }, [key]);

  /** Run `work` with the screen kept on; a failure is kept and toasted with `failText(reason)`. */
  const start = (work: () => Promise<void>, failText: (reason: string) => string) => {
    setBusy(true); setErr(""); failed.delete(key); mark(key, true);
    const job = (async () => {
      const release = await keepAwake();
      try { await work(); }
      catch (e) {
        if (leaving) return;
        const msg = (e as Error).message || "Something went wrong.";
        failed.set(key, msg); setErr(msg);
        showToast(failText(msg));
      } finally { running.delete(key); if (!leaving) mark(key, false); release(); setBusy(false); }
    })();
    running.set(key, job);
  };
  return { busy, err, setErr, start };
}
