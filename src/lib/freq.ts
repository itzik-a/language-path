/* Word-frequency lists (src/data/freq/<lang>.txt, built by scripts/freq/build.py from film and TV subtitles):
   10,000 lemmas per language, most common first, each with its count and the other forms it was seen in.
   Loaded on demand, one language at a time (a separate hashed chunk, so the service worker keeps it offline). */
import { useEffect, useSyncExternalStore } from "react";
import type { Lang } from "../types";
import { fold, LANG } from "./langs";

export interface Freq {
  lang: Lang;
  /** lemmas, most common first (index 0 = rank 1) */
  lemmas: string[];
  /** tokens in the corpus the list was made from (the share a set of words covers is out of this) */
  total: number;
  /** cum[i]: share of the corpus covered by the i + 1 most common lemmas */
  cum: number[];
  /** a lemma's rank (1 = most common), by its folded form */
  ranks: Map<string, number>;
  /** a folded form → the index of its (most common) lemma */
  forms: Map<string, number>;
}

/** The keys a lemma may be listed under: folded, and without the pronominal ending the app keeps in Spanish and
    Italian lemmas (enterarse → enterar, arrangiarsi → arrangiare, fregarsene → fregare). */
export function lemmaKeys(lang: Lang, lemma: string): string[] {
  const k = fold(lang, lemma);
  if (lang === "es" && /[aeií]rse$/.test(k)) return [k, k.slice(0, -2)];
  if (lang === "it" && /rsene$/.test(k)) return [k, k.slice(0, -5) + "re"];
  if (lang === "it" && /rsi$/.test(k)) return [k, k.slice(0, -3) + "re"];
  return [k];
}

export function parseFreq(lang: Lang, text: string): Freq {
  const lines = text.split("\n");
  const total = Number(/total=(\d+)/.exec(lines[0] ?? "")?.[1]) || 0;
  const lemmas: string[] = [], cum: number[] = [];
  const ranks = new Map<string, number>(), forms = new Map<string, number>();
  let sum = 0;
  for (const line of lines) {
    if (!line || line.startsWith("#")) continue;
    const [lemma, count, rest] = line.split("\t");
    const i = lemmas.length;
    lemmas.push(lemma);
    sum += Number(count) || 0;
    cum.push(total ? sum / total : 0);
    const key = fold(lang, lemma);
    if (!ranks.has(key)) ranks.set(key, i + 1);
    if (!forms.has(key)) forms.set(key, i);
    if (rest) for (const f of rest.split(" ")) { const fk = fold(lang, f); if (fk && !forms.has(fk)) forms.set(fk, i); }
  }
  return { lang, lemmas, total, cum, ranks, forms };
}

/** A lemma's rank (1 = most common), or undefined when it isn't among the 10,000. */
export function rankOf(f: Freq, lemma: string): number | undefined {
  for (const k of lemmaKeys(f.lang, lemma)) { const r = f.ranks.get(k); if (r) return r; }
  return undefined;
}

/** The lemma a word form most likely belongs to (kawę → kawa), or undefined. */
export function lemmaOf(f: Freq, form: string): string | undefined {
  const key = fold(f.lang, form);
  let i = f.forms.get(key);
  if (i === undefined && f.lang === "ar") for (const k of arabicCores(key)) if ((i = f.forms.get(k)) !== undefined) break;
  return i === undefined ? undefined : f.lemmas[i];
}

const AR_PRE = ["وال", "فال", "بال", "كال", "لل", "ال", "و", "ف", "ب", "ل", "ك", "س", "وب", "ول", "فب", "فل"];
const AR_SUF = ["هما", "كما", "هم", "هن", "كم", "كن", "نا", "ها", "ني", "ه", "ك", "ي"];

/** An Arabic word without its clitics, longest first (والكتاب → كتاب; بيته → بيت), for forms the list doesn't have. */
function arabicCores(w: string): string[] {
  const out: string[] = [];
  for (const p of ["", ...AR_PRE]) {
    if (p && !w.startsWith(p)) continue;
    const rest = w.slice(p.length);
    for (const s of ["", ...AR_SUF]) {
      if ((!p && !s) || (s && !rest.endsWith(s))) continue;
      const core = s ? rest.slice(0, -s.length) : rest;
      if (core.length >= 2) out.push(core);
    }
  }
  return out.sort((a, b) => b.length - a.length);
}

/** The share of everyday speech the n most common lemmas cover (0–1). */
export const cover = (f: Freq, n: number) => (n <= 0 ? 0 : f.cum[Math.min(n, f.cum.length) - 1] ?? 0);

/** A rank as people say it: "#1,234". */
export const rankLabel = (r: number) => `#${r.toLocaleString("en")}`;

/** The next most common lemmas that aren't in `skip` (folded keys: my words, words counted as known), from the top.
    Names are left out where the script has capitals (German capitalises nouns, so there Claude sorts them out). */
export function nextCommon(f: Freq, skip: Set<string>, n: number): string[] {
  const out: string[] = [];
  const caps = LANG[f.lang].cased && !LANG[f.lang].nounCaps;
  for (const l of f.lemmas) {
    if (out.length >= n) break;
    if (!/^\p{L}[\p{L}\p{M}'’-]*$/u.test(l) || l.includes("-")) continue;
    if (caps && l !== l.toLowerCase()) continue;
    if (lemmaKeys(f.lang, l).some((k) => skip.has(k))) continue;
    out.push(l);
  }
  return out;
}

// ── loading ───────────────────────────────────────────────────

const files = import.meta.glob<string>("../data/freq/*.txt", { query: "?raw", import: "default" });
const cache = new Map<Lang, Freq>();
const pending = new Map<Lang, Promise<Freq | undefined>>();
const listeners = new Set<() => void>();

/** Load a language's list (once); undefined if it has none or it couldn't load (offline before it was cached). */
export function loadFreq(lang: Lang): Promise<Freq | undefined> {
  const have = cache.get(lang);
  if (have) return Promise.resolve(have);
  let p = pending.get(lang);
  if (!p) {
    const file = files[`../data/freq/${lang}.txt`];
    p = !file ? Promise.resolve(undefined) : file().then((text) => {
      const f = parseFreq(lang, text);
      cache.set(lang, f);
      listeners.forEach((l) => l());
      return f;
    }).catch((e) => { console.warn("[freq] load failed", e); pending.delete(lang); return undefined; });
    pending.set(lang, p);
  }
  return p;
}

/** The list if it's loaded already (no waiting). */
export const getFreq = (lang: Lang) => cache.get(lang);

/** The list for a component: undefined until it has loaded, then it re-renders. `load` false: only once something else
    has loaded it. */
export function useFreq(lang: Lang, load = true): Freq | undefined {
  const f = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => cache.get(lang));
  useEffect(() => { if (load) void loadFreq(lang); }, [lang, load]);
  return f;
}
