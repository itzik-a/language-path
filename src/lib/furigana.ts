/* Furigana for a Japanese token: the reading goes over the kanji only, kana around them stays plain.
   食べます + たべます → [食|た] べます ; お茶 + おちゃ → お [茶|ちゃ] */
import { fold, hasKanji, kataToHira } from "./langs";

export type Part = { text: string; rt?: string };

export function furiganaParts(surface: string, reading?: string): Part[] {
  if (!reading || !hasKanji(surface)) return [{ text: surface }];
  const s = [...surface], r = [...reading];
  const same = (a: string, b: string) => kataToHira(a) === kataToHira(b);
  let pre = 0;
  while (pre < s.length && pre < r.length && !hasKanji(s[pre]) && same(s[pre], r[pre])) pre++;
  let suf = 0;
  while (suf < s.length - pre && suf < r.length - pre && !hasKanji(s[s.length - 1 - suf]) && same(s[s.length - 1 - suf], r[r.length - 1 - suf])) suf++;
  const mid = s.slice(pre, s.length - suf).join("");
  const midR = r.slice(pre, r.length - suf).join("");
  const parts: Part[] = [];
  if (pre) parts.push({ text: s.slice(0, pre).join("") });
  parts.push(midR ? { text: mid, rt: midR } : { text: mid });
  if (suf) parts.push({ text: s.slice(s.length - suf).join("") });
  return parts;
}

/** Does this token need furigana, given the setting and the kanji I know? */
export function needsFurigana(surface: string, mode: "unknown" | "all" | "none", known: Set<string>): boolean {
  if (mode === "none" || !hasKanji(surface)) return false;
  if (mode === "all") return true;
  return [...surface].some((c) => hasKanji(c) && !known.has(c));
}

/** How a token's furigana shows: "show"; "peek" = hidden until tapped (a word I know, or every kanji in it known);
    "none" (no kanji, or furigana off). */
export function furiganaMode(surface: string, lemma: string | undefined, mode: "unknown" | "all" | "none", knownKanji: Set<string>, knownWords: Set<string>): "show" | "peek" | "none" {
  if (mode === "none" || !hasKanji(surface)) return "none";
  if (mode === "all") return "show";
  if (!needsFurigana(surface, mode, knownKanji)) return "peek";
  if (knownWords.has(fold("ja", lemma ?? surface)) || knownWords.has(fold("ja", surface))) return "peek";
  return "show";
}

/** The reading of a lemma, from a conjugated surface and its reading: 飲みます (のみます) → 飲む → のむ. */
export function lemmaReading(surface: string, reading: string | undefined, lemma: string): string | undefined {
  if (!hasKanji(lemma)) return lemma;
  if (!reading) return undefined;
  if (surface === lemma) return reading;
  const m = /^([^\p{Script=Han}]*)(\p{Script=Han}+)(.*)$/u.exec(lemma);
  if (!m) return undefined;
  const [, pre, kanji, rest] = m;
  if (hasKanji(rest)) return undefined;
  const part = furiganaParts(surface, reading).find((p) => p.text === kanji && p.rt);
  return part ? pre + part.rt + rest : undefined;
}
