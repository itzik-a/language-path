/* A kanji's meanings, readings and example words (my own words first): on the back of a kanji card and on the
   Kanji page. */
import type { ReactNode } from "react";
import { kunParts, type KanjiInfo } from "../lib/kanji";
import { fold } from "../lib/langs";
import { speak } from "../lib/speech";
import { sayWord } from "../lib/words";
import { live } from "../state/actions";
import { useAppState } from "../state/store";
import { IconSpeaker } from "./Icons";
import { Term, useDisplay } from "./Lx";

const EXAMPLES = 4;

/** Example words for a kanji: words of mine written with it (learning first), then the list's, `n` in all. */
export function useKanjiExamples(x: KanjiInfo, n = EXAMPLES): { w: string; r: string; g: string; mine: boolean }[] {
  const s = useAppState();
  const order = { learning: 0, known: 1, new: 2, ignored: 3 };
  const mine = live(s.words)
    .filter((w) => w.lang === "ja" && w.status !== "ignored" && w.lemma.includes(x.k) && w.gloss)
    .sort((a, b) => order[a.status] - order[b.status] || a.lemma.length - b.lemma.length)
    .slice(0, 2)
    .map((w) => ({ w: w.lemma, r: sayWord(w), g: w.gloss, mine: true }));
  const out = [...mine];
  for (const e of x.ex) { if (out.length >= n) break; if (!out.some((o) => o.w === e.w)) out.push({ ...e, mine: false }); }
  return out;
}

/** A kun reading as the voice should say it: "た.べる" → "たべる", "-どき" → "どき". */
const kunSay = (kun: string) => { const p = kunParts(kun); return p.stem + p.oku; };

/** One reading, tappable to hear it. */
function Reading({ say, children }: { say: string; children: ReactNode }) {
  return <button type="button" className="reading-say" onClick={() => void speak(say, "ja")} aria-label={`Hear ${say}`}>{children}</button>;
}

/** The big kanji with a speaker button that says its readings (only when tapped). */
export function KanjiHear({ x, className = "" }: { x: KanjiInfo; className?: string }) {
  return (
    <div className={`kanji-hear ${className}`}>
      <span className="char-big kanji-big lx-ja" lang="ja">{x.k}</span>
      <button type="button" className="icon-btn" onClick={() => void speak(kanjiSay(x), "ja")} aria-label={`Hear the readings of ${x.k}`}>
        <IconSpeaker width={22} height={22} />
      </button>
    </div>
  );
}

export function KunReading({ kun }: { kun: string }) {
  const p = kunParts(kun);
  return <span className="kun">{p.post && "‑"}{p.stem}{p.oku && <span className="oku">{p.oku}</span>}{p.pre && "‑"}</span>;
}

export function KanjiFacts({ x, means = true }: { x: KanjiInfo; means?: boolean }) {
  const d = useDisplay("ja");
  const ex = useKanjiExamples(x);
  return (
    <div className="kanji-facts">
      {means && <span className="flash-gloss">{x.means.slice(0, 4).join(", ")}</span>}
      <dl className="kanji-readings" lang="ja">
        {x.on.length > 0 && <div><dt lang="en">On</dt><dd>{x.on.map((o, i) => <span key={o}>{i > 0 && "、"}<Reading say={o}>{o}</Reading></span>)}</dd></div>}
        {x.kun.length > 0 && <div><dt lang="en">Kun</dt><dd>{x.kun.slice(0, 4).map((k, i) => <span key={k}>{i > 0 && "、"}<Reading say={kunSay(k)}><KunReading kun={k} /></Reading></span>)}</dd></div>}
      </dl>
      {ex.length > 0 && (
        <ul className="kanji-ex">
          {ex.map((e) => (
            <li key={e.w}>
              <button type="button" className="kanji-ex-row" onClick={() => void speak(e.r, "ja")} aria-label={`Hear ${e.w}`}>
                <Term lang="ja" text={e.w} reading={e.r} d={{ ...d, furigana: "all" }} forceReading peek={d.knownWords.has(fold("ja", e.w))} className="kanji-ex-term" />
                <span className="kanji-ex-gloss">{e.g}</span>
                <IconSpeaker width={18} height={18} className="chev" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <span className="muted small">#{x.rank} most used · {x.strokes} strokes{x.grade >= 1 && x.grade <= 6 ? ` · school grade ${x.grade}` : x.grade === 8 ? " · jōyō" : ""}</span>
    </div>
  );
}

/** What to say for a kanji: its readings in kana, on then kun (a kanji alone is often misread by the voice). */
export const kanjiSay = (x: KanjiInfo) => [...new Set([...x.on, ...x.kun.slice(0, 4).map(kunSay)])].join("、") || x.k;
