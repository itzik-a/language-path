/* Jobs on the jobs server (PLAN.md §7g): what goes to the server, and collecting what comes back. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setServerForTests } from "../src/lib/jobServer";
import { merge } from "../src/lib/merge";
import { setPrefs } from "../src/lib/prefs";
import { b64url, fromB64url } from "../src/lib/webpush";
import { buildId } from "../src/state/build";
import { lessonOf } from "../src/state/grammar";
import { collectJobs, failReason, startBuildJob, startLessonJob } from "../src/state/serverJobs";
import { getState, normalize, update } from "../src/state/store";
import type { Job } from "../src/types";

const URL_ = "https://jobs.test/language-path";

type Call = { method: string; url: string; auth: string | null; body: Record<string, unknown> | null };

/** A stand-in jobs server: `answer(call)` gives [status, json]. */
function fakeServer(answer: (c: Call) => [number, unknown]) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const c: Call = { method: init?.method ?? "GET", url: String(url), auth: new Headers(init?.headers).get("Authorization"), body: init?.body ? JSON.parse(String(init.body)) : null };
    calls.push(c);
    const [status, data] = answer(c);
    return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
  });
  return calls;
}

/** Seal a message the way the server does: gzip, then AES-256-GCM with the job's key. */
async function sealed(msg: unknown, seal: string) {
  const gz = new Uint8Array(await new Response(new Blob([JSON.stringify(msg)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  const key = await crypto.subtle.importKey("raw", fromB64url(seal), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: b64url(iv), data: b64url(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, gz))) };
}

const message = (payload: unknown, stop = "end_turn") => ({
  model: "claude-opus-5-5", content: [{ type: "thinking" }, { type: "text", text: JSON.stringify(payload) }], stop_reason: stop, usage: { input_tokens: 2000, output_tokens: 8000 },
});

const session = {
  title: "I want",
  pieces: ["chcę = I want"],
  topics: ["pl-present", "not-a-topic"],
  steps: [
    { note: "The word for 'I want' is [[chcę]].", en: "I want", answer: "Chcę", alts: [], reading: "", fresh: "chcę = I want" },
    { note: "", en: "I want coffee", answer: "Chcę kawę", alts: ["Chcę kawy"], reading: "", fresh: "" },
  ],
};

const jobs = () => getState().jobs ?? [];
const lastJob = () => jobs().at(-1)!;

beforeEach(() => {
  vi.stubGlobal("location", { origin: "https://itzik-a.github.io", pathname: "/language-path/", hash: "" });
  setPrefs({ claudeKey: "sk-ant-test-key-0123456789" });
  setServerForTests({ url: URL_, key: "jobs-key-0123456789" });
});
afterEach(() => { vi.unstubAllGlobals(); setServerForTests(null); });

describe("starting a job", () => {
  it("sends the build-up request with the key, a fresh seal key, and notes the job", async () => {
    const calls = fakeServer(() => [202, { state: "running" }]);
    const n = await startBuildJob("pl", "ordering food");
    const put = calls[0];
    expect(put.method).toBe("PUT");
    expect(put.url).toMatch(new RegExp(`^${URL_}/jobs/[A-Za-z0-9_-]{22}$`));
    expect(put.auth).toBe("Bearer jobs-key-0123456789");
    const body = put.body!;
    expect(body.claudeKey).toBe("sk-ant-test-key-0123456789");
    expect(body.beta).toEqual(["server-side-fallback-2026-07-01"]);
    expect(fromB64url(body.seal as string)).toHaveLength(32);
    expect(body.notify).toBeNull(); // notifications aren't on in tests
    const req = body.request as Record<string, unknown>;
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.max_tokens).toBe(32000);
    expect(req.fallbacks).toBe("default");
    expect(req.stream).toBeUndefined();
    expect(req.betas).toBeUndefined();
    const oc = req.output_config as { effort: string; format: { type: string; schema: { properties: Record<string, unknown> } } };
    expect(oc.effort).toBe("medium");
    expect(oc.format.type).toBe("json_schema");
    expect(Object.keys(oc.format.schema.properties)).toEqual(["title", "pieces", "topics", "steps"]);
    expect(JSON.stringify(req.messages)).toContain(`Write session ${n} of the course`);
    expect(JSON.stringify(req.messages)).toContain("ordering food");

    const j = lastJob();
    expect(j).toMatchObject({ kind: "build", lang: "pl", ref: "build:pl", n, wish: "ordering food", state: "running", seal: body.seal });
    expect(put.url.endsWith(j.id)).toBe(true);
  });

  it("a server that refuses it: the job is noted as failed and the page gets the reason", async () => {
    fakeServer(() => [401, { error: "wrong or missing key" }]);
    await expect(startLessonJob("pl", "pl-byc")).rejects.toThrow("didn't accept the key");
    expect(lastJob()).toMatchObject({ kind: "lesson", ref: "pl-byc", state: "failed" });
  });
});

describe("collecting", () => {
  it("a finished session is opened, saved with the job's id, counted, and deleted on the server", async () => {
    let seal = "";
    let result: unknown = null;
    const calls = fakeServer((c) => {
      if (c.method === "PUT") { seal = (c.body as { seal: string }).seal; return [202, { state: "running" }]; }
      if (c.method === "GET") return result ? [200, { state: "done", result }] : [200, { state: "running" }];
      return [200, { removed: true }];
    });
    const n = await startBuildJob("pl", "");
    const j = lastJob();
    await collectJobs();
    expect(lastJob().state).toBe("running");

    result = await sealed(message(session), seal);
    const calls0 = getState().usage.reduce((x, u) => x + u.calls, 0);
    await collectJobs();
    const b = getState().builds.find((x) => x.id === buildId("pl", n))!;
    expect(b).toMatchObject({ n, title: "I want", topics: ["pl-present"], job: j.id, model: "claude-opus-5-5" });
    expect(b.steps).toHaveLength(2);
    expect(lastJob().state).toBe("done");
    expect(getState().usage.reduce((x, u) => x + u.calls, 0)).toBe(calls0 + 1);
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", url: `${URL_}/jobs/${j.id}` });

    // asked again (another tab, a late sync): nothing new
    const before = getState().builds.length;
    await collectJobs();
    expect(getState().builds.length).toBe(before);
  });

  it("a finished lesson is saved for its topic", async () => {
    let seal = "";
    fakeServer((c) => {
      if (c.method === "PUT") { seal = (c.body as { seal: string }).seal; return [202, {}]; }
      return [200, {}];
    });
    await startLessonJob("pl", "pl-gender");
    const j = lastJob();
    const lesson = {
      intro: ["Polish nouns have a gender."], tables: [{ title: "Endings", cols: ["gender", "ending"], rows: [{ head: "feminine", cells: ["-a"] }], note: "" }],
      examples: [{ sentence: { tokens: [{ t: "Kawa", l: "kawa", g: "coffee", r: "", x: "" }, { t: ".", l: "", g: "", r: "", x: "" }], tr: "Coffee." }, focus: ["Kawa"] }],
      compare: "", mistakes: [],
      drills: [{ sentence: "To jest ___.", base: "kawa", hint: "nominative", answer: "kawa", alts: [], tr: "This is coffee.", why: "after to jest", reading: "", answer_reading: "" }],
    };
    const result = await sealed(message(lesson), seal);
    fakeServer((c) => (c.method === "GET" ? [200, { state: "done", result }] : [200, {}]));
    await collectJobs();
    const l = lessonOf(getState(), "pl-gender")!;
    expect(l.job).toBe(j.id);
    expect(l.examples[0].focus).toEqual([0]);
    expect(l.drills[0].answer).toBe("kawa");
    expect(jobs().find((x) => x.id === j.id)!.state).toBe("done");
  });

  it("a job that failed on the server, or an answer that was cut off, ends as failed with the reason", async () => {
    let seal = "";
    fakeServer((c) => { if (c.method === "PUT") seal = (c.body as { seal: string }).seal; return [202, {}]; });
    await startBuildJob("el", "");
    const a = lastJob();
    fakeServer((c) => (c.method === "GET" ? [200, { state: "failed", error: "Overloaded", status: 529 }] : [200, {}]));
    await collectJobs();
    expect(jobs().find((x) => x.id === a.id)).toMatchObject({ state: "failed", error: failReason({ status: 529, error: "Overloaded" }) });

    fakeServer((c) => { if (c.method === "PUT") seal = (c.body as { seal: string }).seal; return [202, {}]; });
    await startBuildJob("el", "");
    const b = lastJob();
    const result = await sealed(message(session, "max_tokens"), seal);
    fakeServer((c) => (c.method === "GET" ? [200, { state: "done", result }] : [200, {}]));
    await collectJobs();
    expect(jobs().find((x) => x.id === b.id)).toMatchObject({ state: "failed", error: expect.stringContaining("cut off") });
  });

  it("a job the server doesn't know: left alone at first, failed once it's clearly lost", async () => {
    fakeServer(() => [202, {}]);
    await startBuildJob("pt", "");
    const j = lastJob();
    fakeServer(() => [404, { error: "no such job" }]);
    vi.stubGlobal("location", { origin: "https://itzik-a.github.io", pathname: "/language-path/", hash: "" });
    await collectJobs();
    expect(jobs().find((x) => x.id === j.id)!.state).toBe("running");
    update((s) => { s.jobs!.find((x) => x.id === j.id)!.startedAt -= 10 * 60_000; });
    await collectJobs();
    expect(jobs().find((x) => x.id === j.id)).toMatchObject({ state: "failed", error: expect.stringContaining("doesn't have this job") });
  });

  it("offline: nothing changes", async () => {
    fakeServer(() => [202, {}]);
    await startBuildJob("ja", "");
    const j = lastJob();
    vi.stubGlobal("fetch", async () => { throw new TypeError("network"); });
    await collectJobs();
    expect(jobs().find((x) => x.id === j.id)!.state).toBe("running");
  });
});

describe("syncing jobs", () => {
  it("a job one copy has as done stays done", () => {
    const base = normalize({});
    const j: Job = { id: "j1", updatedAt: 1, kind: "build", lang: "pl", ref: "build:pl", n: 2, seal: "k", device: "a", startedAt: 1, state: "done" };
    const here = { ...base, jobs: [j] };
    const there = { ...base, jobs: [{ ...j, state: "failed" as const, error: "lost", updatedAt: 5 }] };
    expect(merge(here, there).jobs![0].state).toBe("done");
    expect(merge(there, here).jobs![0].state).toBe("done");
  });

  it("old ended jobs are dropped, running ones kept", () => {
    const old = Date.now() - 30 * 864e5;
    const s = normalize({ jobs: [
      { id: "a", updatedAt: old, kind: "build", lang: "pl", ref: "build:pl", seal: "k", device: "d", startedAt: old, state: "done" },
      { id: "b", updatedAt: old, kind: "build", lang: "pl", ref: "build:pl", seal: "k", device: "d", startedAt: old, state: "running" },
    ] });
    expect(s.jobs!.map((j) => j.id)).toEqual(["b"]);
  });
});
