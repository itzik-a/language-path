/* The jobs server (my claude-jobs Worker, PLAN.md §7g): long Claude jobs run there, so they go on with the app closed.
   Its address and key are entered once per device as a setup line (localStorage, never the synced state). The
   answer comes back sealed with a key made for the job (AES-256-GCM over gzip); openAnswer() opens it. */
import { useSyncExternalStore } from "react";
import { parseSetup } from "./push";
import { b64url, fromB64url } from "./webpush";

export interface ServerConfig { url: string; key: string }

const KEY = "languagePath.jobs";
const ls = new Set<() => void>();
let cfg: ServerConfig | null = load();

function load(): ServerConfig | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return v && typeof v.url === "string" && typeof v.key === "string" ? { url: v.url, key: v.key } : null;
  } catch { return null; }
}
function save(next: ServerConfig | null) {
  cfg = next;
  if (next) localStorage.setItem(KEY, JSON.stringify(next)); else localStorage.removeItem(KEY);
  ls.forEach((l) => l());
}
export const getServer = () => cfg;
export const useServer = () => useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => cfg);
/** Tests. */
export const setServerForTests = (c: ServerConfig | null) => save(c);

export class ServerError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function call<T>(c: ServerConfig, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${c.url}/${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${c.key}`, ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ServerError(navigator.onLine ? "Can't reach the jobs server." : "Offline.", 0);
  }
  const data = await res.json().catch(() => ({})) as { error?: string };
  if (!res.ok) {
    const why = res.status === 401 ? "The jobs server didn't accept the key." : data.error ?? `The jobs server answered ${res.status}.`;
    throw new ServerError(why, res.status);
  }
  return data as T;
}

/** Save the setup line (checked first). */
export async function connectServer(line: string) {
  const c = parseSetup(line);
  if (!c) throw new ServerError("That isn't a setup line (https://…/language-path#key).", 0);
  await call(c, "ping");
  save(c);
}
export const disconnectServer = () => save(null);

export interface JobBody {
  claudeKey: string;
  beta: string[];
  request: Record<string, unknown>;
  seal: string;
  notify?: { key: string; device: string; done: string; failed: string } | null;
}

export interface JobStatus {
  id: string;
  state: "running" | "done" | "failed";
  started: number;
  finished?: number;
  error?: string;
  status?: number;
  result?: { iv: string; data: string };
}

const need = () => { if (!cfg) throw new ServerError("The jobs server isn't set up on this device.", 0); return cfg; };

export const putJob = (id: string, body: JobBody) => call<JobStatus>(need(), `jobs/${id}`, { method: "PUT", body });
export const getJob = (id: string) => call<JobStatus>(need(), `jobs/${id}`);
export const deleteJob = (id: string) => call<{ removed: boolean }>(need(), `jobs/${id}`, { method: "DELETE" });

/** A job id and the key its answer is sealed with. */
export const newJobId = () => b64url(crypto.getRandomValues(new Uint8Array(16)));
export const newSealKey = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

/** Open a sealed answer: the final message as JSON. */
export async function openAnswer(sealed: { iv: string; data: string }, seal: string): Promise<unknown> {
  const key = await crypto.subtle.importKey("raw", fromB64url(seal), "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64url(sealed.iv) }, key, fromB64url(sealed.data));
  const text = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  return JSON.parse(text);
}
