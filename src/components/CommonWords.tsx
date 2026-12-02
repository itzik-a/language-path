/* "The most common words": how much of everyday speech the top N words cover, how many of them I have, and
   "I know these" (they count as known without becoming cards). The next common words I don't have, and the button
   that puts them in my queue. */
import { useMemo, useState } from "react";
import { cover, lemmaKeys, nextCommon, useFreq } from "../lib/freq";
import { knownSet } from "../lib/coverage";
import { LANG } from "../lib/langs";
import { setKnownTop } from "../state/actions";
import { useAppState } from "../state/store";
import type { Lang, WordStatus } from "../types";
import { SuggestWords } from "./SuggestWords";
import { Sheet } from "./ui";

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function CommonWords({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const s = useAppState();
  const freq = useFreq(lang);
  const now = s.settings.lang[lang].knownTop ?? 0;
  const [n, setN] = useState(now || 1000);
  const max = freq?.lemmas.length ?? 10000;

  const mine = useMemo(() => {
    const m = new Map<string, WordStatus>();
    for (const w of s.words) if (w.lang === lang && !w.deletedAt) for (const k of lemmaKeys(lang, w.lemma)) m.set(k, w.status);
    return m;
  }, [s.words, lang]);

  const have = useMemo(() => {
    const c = { learning: 0, known: 0, new: 0, ignored: 0 };
    if (freq) for (const l of freq.lemmas.slice(0, n)) {
      const st = lemmaKeys(lang, l).map((k) => mine.get(k)).find(Boolean);
      if (st) c[st]++;
    }
    return c;
  }, [freq, n, mine, lang]);

  const next = useMemo(() => {
    if (!freq) return [];
    const skip = knownSet(s, lang, freq);
    for (const k of mine.keys()) skip.add(k);
    return nextCommon(freq, skip, 20);
  }, [freq, s, lang, mine]);

  return (
    <Sheet title="Most common words" onClose={onClose}>
      <p className="muted small">From film and TV subtitles: the {LANG[lang].name} words people actually say, most common first.</p>
      {!freq ? <p className="muted">Loading the list…</p> : (
        <>
          <label className="field">
            <span className="field-label">The {n.toLocaleString("en")} most common words</span>
            <input type="range" className="range" min={0} max={max} step={100} value={n} onChange={(e) => setN(Number(e.target.value))} aria-label="How many of the most common words" />
          </label>
          <p>They make up <b>{pct(cover(freq, n))}</b> of the words in everyday speech.</p>
          <p className="muted small">
            In your words: {have.known} known, {have.learning} learning, {have.new} in the queue{have.ignored ? `, ${have.ignored} ignored` : ""}.
            {" "}Not yet in your words: {(n - have.known - have.learning - have.new - have.ignored).toLocaleString("en")}.
          </p>
          <div className="btn-row">
            <button type="button" className="btn primary" disabled={n === now} onClick={() => setKnownTop(lang, n, freq)}>{n === now ? "Counted as known" : n ? `I know these ${n.toLocaleString("en")}` : "I know none of them"}</button>
            {now > 0 && n !== 0 && <button type="button" className="btn ghost sm" onClick={() => { setN(0); setKnownTop(lang, 0, freq); }}>Count none</button>}
          </div>
          <p className="muted small">
            {now > 0 ? <>Counted as known now: the <b>{now.toLocaleString("en")}</b> most common. </> : ""}
            Words counted as known add to a text's "% known" and to the words Claude writes with; they don't become cards. Words of theirs in your queue are marked known.
          </p>

          {next.length > 0 && (
            <section className="common-next">
              <span className="eyebrow">Next most common you don't have</span>
              <p className={`lx-${lang} common-list`} lang={LANG[lang].bcp} dir={LANG[lang].dir}>{next.join(" · ")}</p>
              <SuggestWords lang={lang} className="btn sm" label="Add the next ones to my queue" />
            </section>
          )}
        </>
      )}
    </Sheet>
  );
}
