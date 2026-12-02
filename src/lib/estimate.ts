/* How much of a text nobody has annotated yet I'd know, worked out on the device: words found with the browser's
   word splitter (Japanese: longest match against the frequency list's forms), each turned into its lemma with the
   frequency list, then looked up in what I know. An estimate: names are skipped where the script has capitals,
   a word the list doesn't have counts as unknown. */
import type { Lang } from "../types";
import { lemmaKeys, lemmaOf, type Freq } from "./freq";
import { fold, LANG } from "./langs";

export interface Estimate { pct: number; words: number; unknown: number }

const JA_RUN = /[぀-ヿ一-鿿々ー]+/g;

/** The words of one sentence. */
export function wordsOf(lang: Lang, line: string, freq?: Freq): string[] {
  if (lang === "ja") return japaneseWords(line, freq);
  const seg = new Intl.Segmenter(LANG[lang].bcp, { granularity: "word" });
  const out: string[] = [];
  let first = true;
  for (const s of seg.segment(line)) {
    if (!s.isWordLike) continue;
    const w = s.segment;
    const name = LANG[lang].cased && !LANG[lang].nounCaps && !first && w[0] !== w[0].toLowerCase();
    first = false;
    if (/\d/.test(w) || name) continue;
    // French and Italian elisions: j'ai → j' + ai
    if ((lang === "fr" || lang === "it") && /['’]/.test(w)) {
      const m = /^(\p{L}+['’])(\p{L}.*)$/u.exec(w);
      if (m) { out.push(m[1], m[2]); continue; }
    }
    out.push(w);
  }
  return out;
}

/** Japanese without spaces: the longest form the list knows at each point (up to 8 characters); runs of characters it
    doesn't know make one unknown word. */
function japaneseWords(line: string, freq?: Freq): string[] {
  const out: string[] = [];
  for (const m of line.matchAll(JA_RUN)) {
    const run = m[0];
    let i = 0, miss = "";
    while (i < run.length) {
      let hit = 0;
      if (freq) for (let n = Math.min(8, run.length - i); n > 0; n--) if (freq.forms.has(fold("ja", run.slice(i, i + n)))) { hit = n; break; }
      if (hit) { if (miss) { out.push(miss); miss = ""; } out.push(run.slice(i, i + hit)); i += hit; }
      else { miss += run[i]; i++; }
    }
    if (miss) out.push(miss);
  }
  return out;
}

export function estimate(lang: Lang, lines: string[], known: Set<string>, freq?: Freq): Estimate {
  let words = 0, k = 0;
  const unknown = new Set<string>();
  for (const line of lines) for (const w of wordsOf(lang, line, freq)) {
    words++;
    const lemma = freq ? lemmaOf(freq, w) : undefined;
    if (known.has(fold(lang, w)) || (lemma && lemmaKeys(lang, lemma).some((x) => known.has(x)))) k++;
    else unknown.add(lemma ? fold(lang, lemma) : fold(lang, w));
  }
  return { pct: words ? k / words : 1, words, unknown: unknown.size };
}

/** How near a part is to my aim, for "Best for me" (lower is better): just above the aim first, then just below
    (a part under the aim is three times as far: too hard is worse than a little easy). */
export const aimDistance = (pct: number, aim: number) => (pct >= aim ? pct - aim : (aim - pct) * 3);
