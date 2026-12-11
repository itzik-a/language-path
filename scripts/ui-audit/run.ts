/* The UI audit: `npm run audit` (run it outside the sandbox: Chrome needs to). Builds the app with the audit hook,
   opens it in headless Chrome as an iPhone, an iPad (both ways) and a Mac, light and dark (Bear on a short list),
   loads a made-up state (fixture.ts; none of my data), visits every screen and flow in screens.ts (in Japanese, and
   the sweep's screens in every language on the phone and the Mac), screenshots each and runs the checks in
   checks.ts on it. Writes .ui-audit/runs/<time>/ (shots, results.json, report.html, contact sheets) and points
   .ui-audit/latest at it; the report marks screenshots that changed since the run before.

   Options: --only=iphone-light,mac (variant ids or prefixes) · --screens=today,reader · --langs=ar,ru (the sweep's)
   · --jobs=4 · --no-build */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Page, sleep, type Device } from "./chrome.ts";
import { CHECKS_JS, type Finding } from "./checks.ts";
import { MAIN, SCREENS, type Ctx, type DeviceKind, type Ids, type Screen } from "./screens.ts";
import { writeReport, writeContactSheets } from "./report.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const OUT = join(ROOT, ".ui-audit");
const APP = join(OUT, "app");

/* The Home Screen app as iOS lays it out: the status bar style is "default" (index.html), so the web view starts
   below the status bar (no top inset, a shorter view) and runs down to the home indicator (a bottom inset). */
const IPHONE: Device = { id: "iphone", label: "iPhone 16 (393×793 below the status bar)", width: 393, height: 793, dpr: 2, touch: true, safe: { top: 0, bottom: 34, left: 0, right: 0 } };
const IPAD: Device = { id: "ipad", label: "iPad Air portrait (820×1156)", width: 820, height: 1156, dpr: 1, touch: true, safe: { top: 0, bottom: 20, left: 0, right: 0 } };
const IPAD_L: Device = { id: "ipad-land", label: "iPad Air landscape (1180×796)", width: 1180, height: 796, dpr: 1, touch: true, safe: { top: 0, bottom: 20, left: 0, right: 0 } };
const MAC: Device = { id: "mac", label: "Mac (1440×900)", width: 1440, height: 900, dpr: 1, touch: false, safe: { top: 0, bottom: 0, left: 0, right: 0 } };

export interface Variant { id: string; device: Device; kind: DeviceKind; theme: "light" | "dark"; accent?: string; core?: boolean; sweep?: boolean }

/* `accent` is the style here (Bear), named so for the report. `sweep`: the screens in every language run here too. */
const VARIANTS: Variant[] = [
  { id: "iphone-light", device: IPHONE, kind: "phone", theme: "light", sweep: true },
  { id: "iphone-dark", device: IPHONE, kind: "phone", theme: "dark" },
  { id: "ipad-light", device: IPAD, kind: "tablet", theme: "light" },
  { id: "ipad-dark", device: IPAD, kind: "tablet", theme: "dark" },
  { id: "ipad-land-light", device: IPAD_L, kind: "tablet", theme: "light" },
  { id: "mac-light", device: MAC, kind: "mac", theme: "light", sweep: true },
  { id: "mac-dark", device: MAC, kind: "mac", theme: "dark" },
  { id: "iphone-bear", device: IPHONE, kind: "phone", theme: "light", accent: "bear", core: true },
  { id: "iphone-bear-dark", device: IPHONE, kind: "phone", theme: "dark", accent: "bear", core: true },
  { id: "mac-bear", device: MAC, kind: "mac", theme: "light", accent: "bear", core: true },
  { id: "mac-bear-dark", device: MAC, kind: "mac", theme: "dark", accent: "bear", core: true },
];

export interface Shot { screen: string; name: string; file: string; vw?: number; vh?: number; bottomFile?: string; findings: Finding[]; errors: string[]; ms: number; changed?: boolean; bottomChanged?: boolean; failed?: string }
export interface VariantResult { variant: string; label: string; theme: string; accent?: string; width: number; height: number; safeOk: boolean; shots: Shot[] }

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const list = (v?: string) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : undefined);


const hashOf = (file: string) => (existsSync(file) ? createHash("sha1").update(readFileSync(file)).digest("hex") : "");

async function settle(p: Page) {
  await sleep(250);
  await p.eval(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`).catch(() => {});
  await p.eval(`window.__audit && __audit.hideToast()`).catch(() => {});
  await sleep(250);
}

async function runVariant(v: Variant, screens: Screen[], runDir: string, prevDir: string | undefined): Promise<VariantResult> {
  const shotsDir = join(runDir, "shots", v.id);
  mkdirSync(shotsDir, { recursive: true });
  const profile = join(OUT, "profiles", v.id);
  rmSync(profile, { recursive: true, force: true });
  mkdirSync(profile, { recursive: true });
  const p = await Page.open(v.device, profile);
  const base = `file://${APP}/index.html`;
  const result: VariantResult = { variant: v.id, label: v.device.label, theme: v.theme, accent: v.accent, width: v.device.width, height: v.device.height, safeOk: p.safeOk, shots: [] };
  try {
    // first visit: this device's theme and style, the made-up state; then every screen from a fresh load
    await p.send("Page.navigate", { url: `${base}#today` });
    if (!(await p.waitFor("window.__audit", 30_000))) throw new Error("the app didn't start (no window.__audit)");
    await p.eval(`(() => {
      localStorage.setItem("languagePath.theme", ${JSON.stringify(v.theme)});
      localStorage.setItem("languagePath.style", ${JSON.stringify(v.accent ?? "classic")});
    })()`);
    await p.eval(`__audit.seed()`);
    await sleep(800);
    await p.goto(`${base}#today`);
    await sleep(500);
    // this device's settings as seeded: every screen starts from them
    const stored = await p.eval<string>(`JSON.stringify(Object.fromEntries(Object.entries(localStorage)))`);
    // a screen with steps, or a review (opening it starts new words), changes the state: the next one starts afresh
    let dirty = false;

    for (const s of screens) {
      const t0 = Date.now();
      const shot: Shot = { screen: s.id, name: s.name, file: `shots/${v.id}/${s.id}.png`, findings: [], errors: [], ms: 0 };
      const lang = s.lang ?? MAIN;
      const ctx: Ctx = { p, lang, ids: { sounds: false, file: "" } as Ids, fail: (message) => shot.findings.push({ check: "flow", severity: "high", message, where: s.name }) };
      try {
        await p.setViewport(v.device.height);
        await p.eval(`(() => {
          const s = ${JSON.stringify(stored)}; localStorage.clear(); for (const [k, v] of Object.entries(JSON.parse(s))) localStorage.setItem(k, v);
          const d = JSON.parse(localStorage.getItem("languagePath.device") || "{}"); d.lang = ${JSON.stringify(lang)}; localStorage.setItem("languagePath.device", JSON.stringify(d));
        })()`).catch(() => {});
        // seed() saves the page's prefs, which still hold the last screen's language: set this one again after it
        if (dirty) { await p.eval(`__audit.seed()`); await p.eval(`__audit.lang(${JSON.stringify(lang)})`); await sleep(300); dirty = false; }
        ctx.ids = await p.eval<Ids>(`__audit.ids(${JSON.stringify(lang)})`);
        const hash = typeof s.hash === "function" ? s.hash(ctx) : s.hash;
        if (hash == null) continue;
        p.errors = [];
        await p.goto(`${base}${hash}`);
        await p.eval(`document.fonts.ready`);
        await settle(p);
        if (s.steps || hash.startsWith("#review")) dirty = true;
        if (s.steps) await s.steps(ctx);
        await settle(p);
        await p.eval(CHECKS_JS);
        const kb = await p.eval<boolean>(`innerHeight < ${v.device.height - 100}`);
        const opts = { touch: v.device.touch, safeTop: v.device.safe.top, safeBottom: v.device.safe.bottom, kb, contrast: v.accent !== "bear" };
        shot.findings.push(...(await p.eval<Finding[]>(`__checks(${JSON.stringify(opts)})`)));
        [shot.vw, shot.vh] = await p.eval<[number, number]>(`[innerWidth, innerHeight]`);
        await p.screenshot(join(runDir, shot.file));
        if (s.bottom) {
          const scrolls = await p.eval<boolean>(`document.scrollingElement.scrollHeight > innerHeight + 40`);
          if (scrolls) {
            await p.eval(`scrollTo(0, document.scrollingElement.scrollHeight)`);
            await sleep(500);
            const more = await p.eval<Finding[]>(`__checks(${JSON.stringify({ ...opts, bottom: true })})`);
            const seen = new Set(shot.findings.map((f) => f.check + f.message));
            shot.findings.push(...more.filter((f) => !seen.has(f.check + f.message)).map((f) => ({ ...f, end: true })));
            shot.bottomFile = `shots/${v.id}/${s.id}-end.png`;
            await p.screenshot(join(runDir, shot.bottomFile));
          }
        }
        shot.errors = [...new Set(p.errors)];
      } catch (e) {
        shot.failed = (e as Error).message;
        try { await p.screenshot(join(runDir, shot.file)); } catch { /* the page is gone */ }
      }
      if (prevDir) {
        shot.changed = hashOf(join(prevDir, shot.file)) !== hashOf(join(runDir, shot.file));
        if (shot.bottomFile) shot.bottomChanged = hashOf(join(prevDir, shot.bottomFile)) !== hashOf(join(runDir, shot.bottomFile));
      }
      shot.ms = Date.now() - t0;
      result.shots.push(shot);
      process.stdout.write(`  ${v.id.padEnd(20)} ${s.id.padEnd(22)} ${shot.failed ? "FAILED " + shot.failed : `${shot.findings.length} findings`}\n`);
    }
  } finally {
    p.close();
  }
  return result;
}

async function main() {
  if (!process.argv.includes("--no-build")) {
    console.log("Building the app with the audit hook…");
    const b = spawnSync("npx", ["vite", "build", "--config", "scripts/ui-audit/vite.audit.ts"], { cwd: ROOT, stdio: "inherit" });
    if (b.status !== 0) process.exit(b.status ?? 1);
  }
  const only = list(arg("only"));
  const pick = list(arg("screens"));
  const langs = list(arg("langs"));
  const jobs = Number(arg("jobs") ?? 4);
  const variants = VARIANTS.filter((v) => !only || only.some((o) => v.id === o || v.id.startsWith(o)));
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  const runDir = join(OUT, "runs", stamp);
  mkdirSync(runDir, { recursive: true });
  const latest = join(OUT, "latest");
  let prevDir: string | undefined;
  try { prevDir = resolve(OUT, readlinkSync(latest)); } catch { /* the first run */ }

  const queue = variants.map((v) => ({ v, screens: SCREENS.filter((s) => (!s.on || s.on.includes(v.kind)) && (!v.core || s.core) && (!s.sweep || v.sweep) && (!langs || !s.sweep || langs.includes(s.lang!)) && (!pick || pick.some((x) => s.id === x || s.id.endsWith("-" + x)))) }));
  console.log(`${queue.length} variants, ${queue.reduce((n, q) => n + q.screens.length, 0)} screens → ${runDir}`);
  const results: VariantResult[] = [];
  const t0 = Date.now();
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    for (let q = queue.shift(); q; q = queue.shift()) {
      try { results.push(await runVariant(q.v, q.screens, runDir, prevDir)); }
      catch (e) { console.error(`${q.v.id}: ${(e as Error).message}`); }
    }
  }));
  results.sort((a, b) => VARIANTS.findIndex((v) => v.id === a.variant) - VARIANTS.findIndex((v) => v.id === b.variant));
  const run = { at: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 1000), prev: prevDir, results };
  writeFileSync(join(runDir, "results.json"), JSON.stringify(run, null, 1));
  rmSync(latest, { force: true });
  symlinkSync(join("runs", stamp), latest);
  await writeContactSheets(runDir, results);
  writeReport(runDir);
  const n = results.reduce((s, r) => s + r.shots.reduce((t, x) => t + x.findings.length, 0), 0);
  console.log(`\nDone in ${run.seconds}s: ${n} findings.\nReport: ${join(latest, "report.html")}`);
}

await main();
