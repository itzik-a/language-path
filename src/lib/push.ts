/* Notifications on this device (PLAN.md §7g): "your session is ready" when a job on the jobs server ends while the
   app is closed. Through my push-worker (the same Worker as Knowledge Hub's reminders, app "language-path"): its
   address and key are entered once per device (localStorage, never the synced state), this browser subscribes, and
   the device signs up with the Worker. The app seals each notification on the device for this device
   (src/lib/webpush.ts), so neither Worker can read it. A trimmed copy of knowledge-path/src/lib/push.ts. */
import { useSyncExternalStore } from "react";
import { b64url, fromB64url, pushPayload, sealPush, type PushKeys, type PushNote } from "./webpush";

export interface PushConfig {
  /** the Worker's address for this app: https://push-worker.<account>.workers.dev/language-path */
  url: string;
  key: string;
  /** this device's id on the Worker, once it signed up */
  device?: string;
  name?: string;
  /** the subscription it signed up with */
  endpoint?: string;
}

const KEY = "languagePath.push";
const ls = new Set<() => void>();
let cfg: PushConfig | null = load();

function load(): PushConfig | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return v && typeof v.url === "string" && typeof v.key === "string" ? v : null;
  } catch { return null; }
}
function save(next: PushConfig | null) {
  cfg = next;
  if (next) localStorage.setItem(KEY, JSON.stringify(next)); else localStorage.removeItem(KEY);
  ls.forEach((l) => l());
}
export const getPushConfig = () => cfg;
export const usePushConfig = () => useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => cfg);

// ── what this browser can do ──────────────────────────────────

export function pushSupport(): { ok: boolean; why?: string } {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) return { ok: true };
  return {
    ok: false,
    why: ios && !installed
      ? "On the iPhone and iPad, notifications work only in the app on the Home Screen: in Safari, Share → Add to Home Screen, then open it from there."
      : "This browser can't receive push notifications.",
  };
}

export const permission = (): NotificationPermission | "unsupported" => ("Notification" in window ? Notification.permission : "unsupported");

export function guessName(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iPad";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "browser";
  const os = /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : "";
  return [os, browser].filter(Boolean).join(" ");
}

// ── setup lines (also the jobs server's) ──────────────────────

/** One line with an address and a key, to copy from one device and paste on another. */
export const setupLine = (c: { url: string; key: string }) => `${c.url}#${c.key}`;

export function parseSetup(line: string): { url: string; key: string } | null {
  const t = line.trim();
  const i = t.indexOf("#");
  if (i < 0) return null;
  const url = t.slice(0, i).replace(/\/+$/, ""), key = t.slice(i + 1).trim();
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1") return null;
  } catch { return null; }
  return key ? { url, key } : null;
}

// ── the Worker's API ──────────────────────────────────────────

export class PushError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function call<T>(c: { url: string; key: string }, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${c.url}/${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${c.key}`, ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new PushError(navigator.onLine ? "Can't reach the notifications server." : "Offline.", 0);
  }
  const data = await res.json().catch(() => ({})) as { error?: string };
  if (!res.ok) {
    const why = res.status === 401 ? "The notifications key isn't right." : res.status === 404 ? "No notifications server at that address." : data.error ?? `The server answered ${res.status}.`;
    throw new PushError(why, res.status);
  }
  return data as T;
}

interface WorkerDevice { id: string; endpoint: string }

const vapidKey = (c: { url: string; key: string }) => call<{ key: string }>(c, "vapid").then((r) => r.key);

function need(): PushConfig {
  if (!cfg) throw new PushError("Notifications aren't connected on this device.", 0);
  return cfg;
}

/** Save the address and key (checked first). */
export async function connectPush(line: string) {
  const c = parseSetup(line);
  if (!c) throw new PushError("That isn't a setup line (https://…/language-path#key).", 0);
  await vapidKey(c);
  save(c);
}

/** Forget the address and key here (turning notifications off first, if they're on). */
export async function disconnectPush() {
  if (cfg?.device) await turnOff().catch(() => { /* the server may be gone */ });
  save(null);
}

// ── this browser's subscription ───────────────────────────────

async function registration(): Promise<ServiceWorkerRegistration> {
  const r = await navigator.serviceWorker.getRegistration();
  if (r) return r;
  await navigator.serviceWorker.register("./sw.js");
  return navigator.serviceWorker.ready;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const r = await navigator.serviceWorker.getRegistration();
  return (await r?.pushManager.getSubscription()) ?? null;
}

const keysOf = (s: PushSubscription): PushKeys => {
  const k = s.toJSON().keys ?? {};
  return { p256dh: k.p256dh ?? "", auth: k.auth ?? "" };
};

async function signUp(c: PushConfig, name: string): Promise<PushConfig> {
  const reg = await registration();
  const server = fromB64url(await vapidKey(c));
  let sub = await reg.pushManager.getSubscription();
  const made = sub?.options.applicationServerKey;
  if (sub && made && b64url(new Uint8Array(made)) !== b64url(server)) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: server });
  const device = c.device ?? b64url(crypto.getRandomValues(new Uint8Array(12)));
  const { p256dh, auth } = keysOf(sub);
  await call(c, `devices/${device}`, { method: "PUT", body: { name, endpoint: sub.endpoint, p256dh, auth, kinds: ["jobs"] } });
  const next = { ...c, device, name, endpoint: sub.endpoint };
  save(next);
  return next;
}

/** Turn notifications on for this device: asks for permission, so call it straight from a tap (iOS requires that). */
export async function turnOn(): Promise<void> {
  const c = need();
  const asked = Notification.requestPermission(); // before anything else is awaited, so it's still inside the tap
  if ((await asked) !== "granted") throw new PushError("Notifications aren't allowed for this app. Allow them in the system's settings (on the iPhone: Settings → Notifications → Language Path), then try again.", 0);
  await signUp(c, guessName());
}

/** Turn them off here: the device leaves the Worker and the subscription ends. */
export async function turnOff(): Promise<void> {
  const c = need();
  const sub = await currentSubscription();
  await sub?.unsubscribe().catch(() => {});
  if (c.device) await call(c, `devices/${encodeURIComponent(c.device)}`, { method: "DELETE" }).catch((e) => { if (!(e instanceof PushError && e.status === 404)) throw e; });
  save({ url: c.url, key: c.key });
}

/** On start: if notifications are on here but the subscription changed or the Worker dropped the device (iOS ends
    a subscription now and then), sign up again. Needs permission already granted. */
export async function checkSignUp(): Promise<void> {
  const c = cfg;
  if (!c?.device || permission() !== "granted") return;
  try {
    const sub = await currentSubscription();
    const { devices } = await call<{ devices: WorkerDevice[] }>(c, "devices");
    const mine = devices.find((d) => d.id === c.device);
    if (sub && mine && mine.endpoint === sub.endpoint) return;
    await signUp(c, c.name ?? guessName());
  } catch { /* next time */ }
}

/** The app's address with a route, for a notification's tap. */
export const appUrl = (route: string) => `${location.origin}${location.pathname}${route.startsWith("#") ? route : `#${route}`}`;

/** What a job's notifications need: the app's push key, this device's id, and the two notes sealed for this
    device. Null when notifications aren't on here. */
export async function sealedForJob(done: PushNote, failed: PushNote): Promise<{ key: string; device: string; done: string; failed: string } | null> {
  const c = cfg;
  if (!c?.device || permission() !== "granted") return null;
  const sub = await currentSubscription().catch(() => null);
  if (!sub) return null;
  const keys = keysOf(sub);
  const [d, f] = await Promise.all([sealPush(pushPayload(done), keys), sealPush(pushPayload(failed), keys)]);
  return { key: c.key, device: c.device, done: b64url(d), failed: b64url(f) };
}

/** Send a test notification to this device now. */
export async function sendTest(): Promise<{ status?: number; error?: string }> {
  const c = need();
  if (!c.device) throw new PushError("Turn notifications on for this device first.", 0);
  const sub = await currentSubscription();
  if (!sub) throw new PushError("This device has no subscription any more: turn notifications on again.", 0);
  const payload = b64url(await sealPush(pushPayload({ title: "Language Path", body: "Notifications work on this device.", navigate: appUrl("#today"), tag: "test" }), keysOf(sub)));
  return call(c, "test", { method: "POST", body: { device: c.device, payload } });
}

/** A tap on a notification while the app is open: the service worker asks it to go to the route. */
export function listenForTaps() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("message", (e: MessageEvent) => {
    const m = e.data as { kind?: string; url?: string } | null;
    if (m?.kind !== "open" || typeof m.url !== "string") return;
    try {
      const u = new URL(m.url);
      if (u.origin === location.origin && u.pathname === location.pathname && u.hash && u.hash !== location.hash) location.hash = u.hash;
    } catch { /* not a URL */ }
  });
}
