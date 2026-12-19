/* Merging two copies of the state (this device and the gist). Type-only imports, so it can be tested alone.
   - every list: per item, the newer `updatedAt` wins (soft deletes win the same way)
   - cards and grammar drills (gcards): the winner also gets every review either copy has (logs unioned by time),
     so two devices reviewing offline lose no history; but not an answer that was taken back (Undo, "Count it as
     right"): its time is in `undone`, unioned too
   - build-up sessions: per item like lessons (where I stopped goes with it)
   - jobs on the jobs server: per item, except that a job one copy has as done stays done (a device that hadn't
     heard yet may have called it lost)
   - usage (Claude calls and cost): per month and device, so only that device ever changes its record
   - settings: the copy with the newer `settings.updatedAt` */
import type { AppState, Card, Job } from "../types";

function byId<T extends { id: string; updatedAt: number }>(a: T[], b: T[], join?: (win: T, lose: T) => T): T[] {
  const out = new Map<string, T>();
  for (const x of a) out.set(x.id, x);
  for (const y of b) {
    const x = out.get(y.id);
    if (!x) { out.set(y.id, y); continue; }
    const [win, lose] = (y.updatedAt || 0) > (x.updatedAt || 0) ? [y, x] : [x, y];
    out.set(y.id, join ? join(win, lose) : win);
  }
  return [...out.values()];
}

type Logged = Pick<Card, "log" | "undone">;
const undoneOf = (c: Logged): number[] => (Array.isArray(c.undone) ? c.undone : []);

function joinCards<C extends Logged>(win: C, lose: C): C {
  const undone = [...new Set([...undoneOf(win), ...undoneOf(lose)])].sort((a, b) => a - b);
  const gone = new Set(undone);
  const seen = new Set(win.log.map(([t]) => t));
  const extra = lose.log.filter(([t]) => !seen.has(t) && !gone.has(t));
  const kept = win.log.filter(([t]) => !gone.has(t));
  if (!extra.length && kept.length === win.log.length && undone.length === undoneOf(win).length) return win;
  return { ...win, log: [...kept, ...extra].sort((p, q) => p[0] - q[0]), ...(undone.length ? { undone } : {}) };
}

const joinJobs = (win: Job, lose: Job): Job => (win.state !== "done" && lose.state === "done" ? lose : win);

/** Taking an answer back (Undo, "Count it as right"): the card as it was (`prev`, or `fresh` when there was none),
    with the answer's time added to `undone`, so a sync doesn't bring it back from a copy that still has it (logs are
    unioned). The answer is the newest one `cur` has that `prev` doesn't. */
export function takeBack<C extends Logged & { updatedAt: number }>(cur: C, prev: C | undefined, fresh: () => C, now: number): C {
  const had = new Set(prev?.log.map(([t]) => t));
  const mine = cur.log.filter(([t]) => !had.has(t)).map(([t]) => t);
  const undone = [...new Set([...undoneOf(prev ?? cur), ...undoneOf(cur), ...(mine.length ? [Math.max(...mine)] : [])])].sort((a, b) => a - b);
  return { ...(prev ?? fresh()), updatedAt: now, ...(undone.length ? { undone } : {}) };
}

export function merge(local: AppState, remote: AppState): AppState {
  return {
    v: 1,
    words: byId(local.words, remote.words),
    cards: byId(local.cards, remote.cards, joinCards),
    texts: byId(local.texts, remote.texts),
    chats: byId(local.chats, remote.chats),
    days: byId(local.days, remote.days),
    lessons: byId(local.lessons ?? [], remote.lessons ?? []),
    gcards: byId(local.gcards ?? [], remote.gcards ?? [], joinCards),
    builds: byId(local.builds ?? [], remote.builds ?? []),
    usage: byId(local.usage ?? [], remote.usage ?? []),
    jobs: byId(local.jobs ?? [], remote.jobs ?? [], joinJobs),
    settings: (remote.settings.updatedAt || 0) > (local.settings.updatedAt || 0) ? remote.settings : local.settings,
    updatedAt: Math.max(local.updatedAt || 0, remote.updatedAt || 0),
  };
}

const isItemList = (x: unknown): x is { id: string }[] =>
  Array.isArray(x) && x.length > 0 && x.every((i) => i && typeof i === "object" && typeof (i as { id?: unknown }).id === "string");

/** JSON with object keys sorted and the state's lists (words, cards…) in id order, so two copies with the same content
    compare equal. Only those top-level lists: inside an item the order means something (a lesson's exercises go from
    easy to harder, and their ids "<time>-10" would sort before "<time>-2"). */
export function serialize(v: unknown): string {
  const top = v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, isItemList(x) ? [...x].sort((a, b) => (a.id < b.id ? -1 : 1)) : x]))
    : v;
  return JSON.stringify(top, (_k, x: unknown) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : x);
}
