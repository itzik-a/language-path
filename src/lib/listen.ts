/* Speech recognition (the browser's own: Safari uses Siri's, Chrome Google's). Not every browser or Home Screen
   app has it; the keyboard's dictation key works everywhere as a fallback. */
import type { Lang } from "../types";
import { LANG } from "./langs";

interface Rec {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onresult: ((e: { results: Results }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type RecCtor = new () => Rec;
type Results = ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;

const Ctor = (): RecCtor | undefined => {
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export const canListen = () => typeof window !== "undefined" && !!Ctor();

export interface Listening {
  stop: () => void;
  done: Promise<string>;
  /** the recogniser's other guesses at the whole line (Chrome gives some; Safari usually none), at most 3 */
  alts: () => string[];
}

/** Other readings of the line: one part (a result) at a time swapped for one of its other guesses. */
export function otherGuesses(results: Results): string[] {
  const parts = Array.from(results);
  const best = parts.map((x) => x[0]?.transcript ?? "");
  const text = best.join("");
  const out: string[] = [];
  parts.forEach((x, i) => {
    for (let k = 1; k < x.length; k++) {
      const alt = best.map((b, j) => (j === i ? x[k].transcript : b)).join("").trim();
      if (alt && alt !== text.trim() && !out.includes(alt)) out.push(alt);
    }
  });
  return out.slice(0, 3);
}

/** Listen once; onText gets the words so far. `done` resolves with the final text ("" if nothing was heard). */
export function listen(lang: Lang, onText: (t: string) => void): Listening {
  const C = Ctor();
  if (!C) throw new Error("Speech recognition isn't available here. Use the microphone on the keyboard instead.");
  const r = new C();
  r.lang = LANG[lang].bcp;
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 3;
  let text = "";
  let last: Results = [];
  const done = new Promise<string>((resolve, reject) => {
    r.onresult = (e) => {
      // a plain copy: the browser may reuse its result list
      last = Array.from(e.results, (x) => Object.assign(Array.from(x, (a) => ({ transcript: a.transcript })), { isFinal: x.isFinal }));
      text = Array.from(e.results).map((x) => x[0].transcript).join("");
      onText(text);
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") resolve(text);
      else reject(new Error(e.error === "not-allowed" ? "The microphone isn't allowed for this app." : `Speech recognition stopped (${e.error}).`));
    };
    r.onend = () => resolve(text);
  });
  r.start();
  return { stop: () => r.stop(), done, alts: () => otherGuesses(last) };
}
