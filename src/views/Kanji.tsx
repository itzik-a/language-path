/* The Kanji page (#script/kanji): the most used kanji, what I know, what's in my reviews, how many new a day; kanji I
   know (pasted in, from my words, or learned through kanji cards) get no furigana. */
import { useMemo, useState } from "react";
import { IconBack, IconCheck } from "../components/Icons";
import { KanjiFacts, KanjiHear } from "../components/KanjiFacts";
import { Sheet, Stepper } from "../components/ui";
import { interval } from "../lib/dates";
import { hasKanji, kanjiIn } from "../lib/langs";
import { kanjiCover, nextKanji, topFor, useKanji, type KanjiData, type KanjiInfo } from "../lib/kanji";
import { href } from "../lib/route";
import { showToast } from "../lib/toast";
import { addKanjiCards, KANJI_KNOWN_DAYS, live, setKanjiKnown, setLangSettings } from "../state/actions";
import { useAppState } from "../state/store";
import type { Card } from "../types";

const BAND = 250;
const pct = (x: number) => `${Math.round(x * 100)}%`;

export function KanjiPage() {
  const s = useAppState();
  const d = useKanji();
  const ja = s.settings.lang.ja;
  const known = ja.knownKanji;
  const knownSet = useMemo(() => new Set([...known]), [known]);
  const cards = useMemo(() => new Map(live(s.cards).filter((c) => c.kind === "kanji" && c.kanji && !c.suspended).map((c) => [c.kanji!, c])), [s.cards]);
  const [sel, setSel] = useState<string | null>(null);
  const pick = (k: string) => setSel(k);

  return (
    <>
      <a className="back" href={href("script")}><IconBack /> Scripts & sounds</a>
      <div className="page-head">
        <span className="eyebrow">Japanese</span>
        <h1 className="display">Kanji</h1>
        <p className="muted">
          {d ? `The ${d.list.length.toLocaleString("en")} most used kanji: the ${d.jouyou.toLocaleString("en")} jōyō kanji and ${(d.list.length - d.jouyou).toLocaleString("en")} more that are common in speech, most used first.` : "The most used kanji, most used first."}
          {" "}Kanji you know get no furigana and stay out of your reviews.
        </p>
      </div>

      {sel && d && <Detail k={sel} d={d} known={knownSet.has(sel)} card={cards.get(sel)} onClose={() => setSel(null)} />}

      {d ? <Summary d={d} knownSet={knownSet} inReviews={cards.size} onPick={pick} /> : <section className="card"><p className="muted">Loading the kanji list…</p></section>}

      {d && <Bands d={d} knownSet={knownSet} cards={cards} sel={sel} onPick={pick} />}

      <AddKnown />
      <InWords knownSet={knownSet} />
      <KnownList known={known} />

      <p className="muted small credit">
        Kanji data: <a className="link" href="https://www.edrdg.org/wiki/index.php/KANJIDIC_Project" target="_blank" rel="noreferrer">KANJIDIC2</a> and{" "}
        <a className="link" href="https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project" target="_blank" rel="noreferrer">JMdict</a>,
        © the <a className="link" href="https://www.edrdg.org/" target="_blank" rel="noreferrer">Electronic Dictionary Research and Development Group</a>, CC BY-SA 4.0.
        How often each is used: wordfreq (Robyn Speer), CC BY-SA 4.0.
      </p>
    </>
  );
}

function Summary({ d, knownSet, inReviews, onPick }: { d: KanjiData; knownSet: Set<string>; inReviews: number; onPick: (k: string) => void }) {
  const s = useAppState();
  const perDay = s.settings.lang.ja.kanjiPerDay ?? 0;
  const cover = kanjiCover(d, knownSet);
  const next = useMemo(() => nextKanji(d, s, 12), [d, s]);
  const knownInList = d.list.filter((x) => knownSet.has(x.k)).length;
  return (
    <section className="card">
      <div className="stat-row">
        <div><b>{knownSet.size.toLocaleString("en")}</b><span>known</span></div>
        <div><b>{inReviews.toLocaleString("en")}</b><span>in reviews</span></div>
        <div><b>{pct(cover)}</b><span>of everyday kanji</span></div>
      </div>
      <span className="meter" role="img" aria-label={`Your kanji cover ${pct(cover)} of the kanji in everyday words`}><span style={{ width: pct(cover) }} /></span>
      <p className="muted small">
        Share of the kanji you meet in the 10,000 most common words that you know. The top 500 cover {pct(coverTop(d, 500))}, the top 1,000 {pct(coverTop(d, 1000))};
        {" "}{topFor(d, 0.9).toLocaleString("en")} kanji reach 90%.{knownInList < knownSet.size ? ` (${knownSet.size - knownInList} of yours are rarer ones.)` : ""}
      </p>
      <Stepper label="New kanji a day" value={perDay} min={0} max={30} step={1} onChange={(v) => setLangSettings("ja", { kanjiPerDay: v })} />
      <p className="muted small">
        {perDay
          ? `New kanji come in your daily reviews: first the kanji in words you're learning, then the most used, each with a common word that uses it (the word starts with it and counts in the day's new words). Once you know one well (about ${KANJI_KNOWN_DAYS} days between reviews) it joins the kanji you know and loses its furigana.`
          : "No new kanji cards. Kanji already in your reviews keep coming."}
      </p>
      {perDay > 0 && next.length > 0 && (
        <>
          <h3 className="chart-title">Next up</h3>
          <div className="kanji-grid" lang="ja">
            {next.map(({ k, word }) => <button key={k} type="button" className="kanji-cell" title={word ? `Comes with ${word.w} (${word.g})` : undefined} onClick={() => onPick(k)}>{k}</button>)}
          </div>
        </>
      )}
    </section>
  );
}

const coverTop = (d: KanjiData, n: number) => kanjiCover(d, d.list.slice(0, n).map((x) => x.k));

function Bands({ d, knownSet, cards, sel, onPick }: { d: KanjiData; knownSet: Set<string>; cards: Map<string, Card>; sel: string | null; onPick: (k: string) => void }) {
  const bands = useMemo(() => {
    const out: KanjiInfo[][] = [];
    for (let i = 0; i < d.list.length; i += BAND) out.push(d.list.slice(i, i + BAND));
    return out;
  }, [d]);
  const firstGap = Math.max(0, bands.findIndex((b) => b.some((x) => !knownSet.has(x.k))));
  const [open, setOpen] = useState<Set<number>>(() => new Set([firstGap]));
  const toggle = (i: number) => setOpen((o) => { const n = new Set(o); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  return (
    <section className="card">
      <div className="card-head"><h2>Most used</h2></div>
      <p className="muted small"><span className="kanji-key known" /> known · <span className="kanji-key review" /> in reviews · tap one for its meanings, readings and words.</p>
      {bands.map((b, i) => {
        const from = i * BAND + 1, to = i * BAND + b.length;
        const k = b.filter((x) => knownSet.has(x.k)).length;
        const isOpen = open.has(i);
        return (
          <div key={i} className="kanji-band">
            <button type="button" className="kanji-band-head" aria-expanded={isOpen} onClick={() => toggle(i)}>
              <b>{from.toLocaleString("en")}–{to.toLocaleString("en")}</b>
              <span className="muted small">{k} of {b.length} known</span>
              <span className="meter"><span style={{ width: `${(100 * k) / b.length}%` }} /></span>
            </button>
            {isOpen && (
              <div className="kanji-grid" lang="ja">
                {b.map((x) => {
                  const st = knownSet.has(x.k) ? " known" : cards.has(x.k) ? " review" : "";
                  return <button key={x.k} type="button" className={`kanji-cell${st}${sel === x.k ? " sel" : ""}`} aria-label={`${x.k}: ${x.means[0] ?? ""}`} onClick={() => onPick(x.k)}>{x.k}</button>;
                })}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

function Detail({ k, d, known, card, onClose }: { k: string; d: KanjiData; known: boolean; card?: Card; onClose: () => void }) {
  const s = useAppState();
  const x = d.byChar.get(k);
  const perDay = s.settings.lang.ja.kanjiPerDay ?? 0;
  return (
    <Sheet title="Kanji" onClose={onClose}>
      <div className="kanji-detail">
        {x ? <KanjiHear x={x} /> : <span className="char-big kanji-big lx-ja" lang="ja">{k}</span>}
        {x ? <KanjiFacts x={x} /> : <span className="muted small">Not one of the most used kanji.</span>}
        <div className="btn-row">
          <button type="button" className={`chip${known ? " on" : ""}`} aria-pressed={known} onClick={() => setKanjiKnown(k, !known)}>
            {known ? <><IconCheck /> Known</> : "I know it"}
          </button>
          {card ? (
            <span className="muted small">In reviews{card.srs.state === 0 ? " · new" : ` · next in ${interval(Math.max(0, card.srs.due - Date.now()))}`}</span>
          ) : x && !known && perDay > 0 ? (
            <button type="button" className="btn sm" onClick={() => { addKanjiCards([k]); showToast(`${k} added to your reviews`); }}>Learn it</button>
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}

function AddKnown() {
  const [text, setText] = useState("");
  const s = useAppState();
  const known = s.settings.lang.ja.knownKanji;
  const add = (ks: string[]) => {
    const next = [...new Set([...known, ...ks])].join("");
    const n = [...next].length - [...known].length;
    setLangSettings("ja", { knownKanji: next });
    return n;
  };
  return (
    <section className="card">
      <h2>Add kanji you know</h2>
      <textarea className="text-input" rows={3} lang="ja" placeholder="Paste any text: a list of the kanji you know, a page from your textbook… Only the kanji are kept."
        value={text} onChange={(e) => setText(e.target.value)} />
      <div className="btn-row">
        <button type="button" className="btn primary" disabled={!hasKanji(text)} onClick={() => { const n = add(kanjiIn(text)); setText(""); showToast(n ? `${n} kanji added` : "You had all of these already"); }}>
          Add {kanjiIn(text).length || ""} kanji
        </button>
      </div>
    </section>
  );
}

function InWords({ knownSet }: { knownSet: Set<string> }) {
  const s = useAppState();
  const inWords = useMemo(() => {
    const ks = new Set<string>();
    for (const w of live(s.words)) if (w.lang === "ja") for (const k of kanjiIn(w.lemma)) if (!knownSet.has(k)) ks.add(k);
    return [...ks];
  }, [s.words, knownSet]);
  if (!inWords.length) return null;
  return (
    <section className="card">
      <h2>In your words, not marked yet</h2>
      <p className="muted small">Tap the ones you know.</p>
      <div className="kanji-grid" lang="ja">
        {inWords.map((k) => <button key={k} type="button" className="kanji-cell" aria-label={`I know ${k}`} onClick={() => setKanjiKnown(k, true)}>{k}</button>)}
      </div>
    </section>
  );
}

function KnownList({ known }: { known: string }) {
  const [removing, setRemoving] = useState(false);
  return (
    <section className="card">
      <div className="card-head">
        <h2>Known · {[...known].length}</h2>
        {known && <button type="button" className="btn ghost sm" onClick={() => setRemoving(!removing)}>{removing ? "Done" : "Remove some"}</button>}
      </div>
      {known ? (
        <div className="kanji-grid" lang="ja">
          {[...known].map((k) => removing
            ? <button key={k} type="button" className="kanji-cell removing" aria-label={`Remove ${k}`} onClick={() => setKanjiKnown(k, false)}>{k}</button>
            : <span key={k} className="kanji-cell">{k}</span>)}
        </div>
      ) : <p className="muted">None yet. Paste the kanji you know above, or mark them in the list.</p>}
    </section>
  );
}
