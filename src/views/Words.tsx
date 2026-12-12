/* Words: every word of the active language, by status; a word's page. */
import { useMemo, useRef, useState } from "react";
import { IconBack, IconCheck, IconClose, IconNext, IconSearch, IconSpeaker } from "../components/Icons";
import { Key } from "../components/ui";
import { useKeys } from "../lib/keys";
import { Line, Term, useDisplay } from "../components/Lx";
import { Seg, useSessionState } from "../components/ui";
import { fold, LANG } from "../lib/langs";
import { sentenceText } from "../lib/tokens";
import { go, href } from "../lib/route";
import { speak } from "../lib/speech";
import { sayWord, STATUS_LABEL } from "../lib/words";
import { editWord, live, removeWord, setStatus } from "../state/actions";
import { useAppState } from "../state/store";
import type { Lang, Word, WordStatus } from "../types";
import { WordCards } from "./WordCards";
import { SuggestWords } from "../components/SuggestWords";
import { hasGrammar } from "../data/grammar";
import { WordForms } from "../components/WordForms";
import { CommonWords } from "../components/CommonWords";
import { ImportWords } from "../components/ImportWords";
import { FillMeanings, needsMeaning } from "../components/FillMeanings";
import { rankLabel, rankOf, useFreq } from "../lib/freq";

type Filter = WordStatus | "all";
const FILTERS: Filter[] = ["new", "learning", "known", "all"];
const STATUSES: WordStatus[] = ["new", "learning", "known", "ignored"];

/** The list as shown: a status (or all) and a search; the queue in its order, the rest latest first. */
function listOrder(words: Word[], lang: Lang, filter: Filter, q: string): Word[] {
  const fq = fold(lang, q), lq = q.trim().toLowerCase();
  const list = words.filter((w) => (filter === "all" || w.status === filter) &&
    (!fq || fold(lang, w.lemma).includes(fq) || (w.reading && fold(lang, w.reading).includes(fq)) || w.gloss.toLowerCase().includes(lq) || (w.translit ?? "").toLowerCase().includes(lq)));
  return filter === "new" ? list.sort((a, b) => a.rank - b.rank) : list.sort((a, b) => b.updatedAt - a.updatedAt || a.rank - b.rank);
}

export function Words({ lang, sub }: { lang: Lang; sub?: string }) {
  if (sub) return <WordPage id={sub} lang={lang} />;
  return <WordList lang={lang} />;
}

function WordList({ lang }: { lang: Lang }) {
  const s = useAppState();
  const d = useDisplay(lang);
  const [filter, setFilter] = useSessionState<Filter>(`words.filter.${lang}`, "new");
  const [q, setQ] = useSessionState(`words.q.${lang}`, "");
  const searchRef = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [common, setCommon] = useState(false);
  const [importing, setImporting] = useState(false);

  const words = useMemo(() => live(s.words).filter((w) => w.lang === lang), [s.words, lang]);
  const missing = useMemo(() => words.filter(needsMeaning).length, [words]);
  const count = (f: Filter) => (f === "all" ? words.length : words.filter((w) => w.status === f).length);
  const shown = useMemo(() => listOrder(words, lang, filter, q), [words, filter, q, lang]);

  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const apply = (st: WordStatus) => { setStatus([...picked], st); setPicked(new Set()); setPicking(false); };
  const pickMode = (on: boolean) => { setPicking(on); setPicked(new Set()); };

  // Keys: / searches (Enter there opens the first word, ↓ goes to the list, Esc clears it); ↑ ↓ move through the
  // words, Enter opens one (in Select, Space ticks it); 1–4 = In queue / Learning / Known / All; S = Select, Esc leaves it.
  useKeys((e, typing) => {
    const rows = [...document.querySelectorAll<HTMLElement>(".word-list .word-row")];
    if (typing) {
      if (e.target !== searchRef.current) return;
      if (e.key === "Escape") { if (q) setQ(""); else searchRef.current?.blur(); return true; }
      if (e.key === "ArrowDown" && rows[0]) { rows[0].focus(); return true; }
      if (e.key === "Enter" && shown[0] && !picking) { go("words", shown[0].id); return true; }
      return;
    }
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (e.key === "/") { searchRef.current?.focus(); return true; }
    if (e.key === "ArrowDown" && rows.length) { rows[Math.min(rows.length - 1, at + 1)].focus(); return true; }
    if (e.key === "ArrowUp") { if (at > 0) rows[at - 1].focus(); else searchRef.current?.focus(); return true; }
    if (e.key === "Escape" && picking) { pickMode(false); return true; }
    if (e.key.toLowerCase() === "s") { pickMode(!picking); return true; }
    const f = FILTERS[Number(e.key) - 1];
    if (f) { setFilter(f); setPicked(new Set()); return true; }
  });

  return (
    <>
      <div className="page-head row-head">
        <div>
          <span className="eyebrow">{LANG[lang].name}</span>
          <h1 className="display">Words</h1>
        </div>
        <div className="btn-row">
          {hasGrammar(lang) && <a className="btn ghost sm" href={href("grammar")}>Grammar</a>}
          <a className="btn ghost sm" href={href("script")}>Scripts & sounds</a>
        </div>
      </div>

      <Seg className="full" label="Show" value={filter} onChange={(f) => { setFilter(f); setPicked(new Set()); }}
        options={FILTERS.map((f, i) => ({ id: f, label: <>{f === "all" ? "All" : STATUS_LABEL[f as WordStatus]} <span className="count">{count(f)}</span><Key k={String(i + 1)} /></> }))} />

      <div className="row-between">
        <label className="search grow">
          <IconSearch />
          <input ref={searchRef} type="search" placeholder="Search words or meanings" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search words" />
          {!q && <Key k="/" />}
          {q && <button type="button" className="search-clear" aria-label="Clear" onClick={() => setQ("")}><IconClose /></button>}
        </label>
        <button type="button" className={`btn sm${picking ? " primary" : " ghost"}`} onClick={() => pickMode(!picking)}>{picking ? "Cancel" : "Select"} <Key k={picking ? "Esc" : "S"} /></button>
      </div>
      {filter === "new" && !picking && words.some((w) => w.status === "new") && (
        <p className="muted small">The queue: new words start, a few a day, in this order. Already know some? Tap <b>Select</b> and mark them known.</p>
      )}
      {filter === "new" && !picking && (
        <div className="btn-row">
          <SuggestWords lang={lang} />
          <button type="button" className="btn ghost sm" onClick={() => setCommon(true)}>Most common</button>
          <button type="button" className="btn ghost sm" onClick={() => setImporting(true)}>Import a list</button>
        </div>
      )}
      {!picking && <FillMeanings lang={lang} count={missing} />}
      {common && <CommonWords lang={lang} onClose={() => setCommon(false)} />}
      {importing && <ImportWords lang={lang} onClose={() => setImporting(false)} />}

      {shown.length === 0 ? (
        <div className="card empty"><p className="muted">{q ? "No word matches." : filter === "learning" ? "No words being learned yet. They start from the queue, a few each day." : "Nothing here yet."}</p></div>
      ) : (
        <ul className="card word-list">
          {shown.map((w) => (
            <li key={w.id}>
              {picking ? (
                <button type="button" className="word-row" aria-pressed={picked.has(w.id)} onClick={() => toggle(w.id)}>
                  <span className={`check${picked.has(w.id) ? " on" : ""}`} aria-hidden="true">{picked.has(w.id) && <IconCheck />}</span>
                  <WordRowBody w={w} d={d} />
                </button>
              ) : (
                <a className="word-row" href={href("words", w.id)}>
                  <WordRowBody w={w} d={d} />
                  {filter === "all" && <span className="tag">{STATUS_LABEL[w.status]}</span>}
                  <IconNext className="chev" />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}

      {picking && (
        <div className="pick-bar">
          <span><b>{picked.size}</b> selected</span>
          <button type="button" className="text-btn" onClick={() => setPicked(new Set(shown.map((w) => w.id)))}>All {shown.length}</button>
          <div className="btn-row">
            <button type="button" className="btn primary sm" disabled={!picked.size} onClick={() => apply("known")}>I know these</button>
            {filter !== "new" && <button type="button" className="btn sm" disabled={!picked.size} onClick={() => apply("new")}>To queue</button>}
            <button type="button" className="btn ghost sm" disabled={!picked.size} onClick={() => apply("ignored")}>Ignore</button>
          </div>
        </div>
      )}
    </>
  );
}

function WordRowBody({ w, d }: { w: Word; d: ReturnType<typeof useDisplay> }) {
  return (
    <span className="word-row-main">
      <span className="word-row-term"><Term lang={w.lang} text={w.lemma} d={d} />
        {w.lang === "ja" && w.reading && <span className="muted reading" lang="ja">{w.reading}</span>}
        {(w.lang === "ar" || w.lang === "el" || w.lang === "ru") && w.translit && <span className="muted reading">{w.translit}</span>}
      </span>
      <span className="muted small word-row-gloss">{w.gloss}</span>
    </span>
  );
}

function NoteEdit({ w }: { w: Word }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="text-btn note-edit" onClick={() => setOpen(true)}>{w.note ? "Edit note" : "Add a note"}<Key k="N" /></button>;
  return (
    <label className="field">
      <span className="field-label">Note</span>
      <textarea className="text-input" rows={2} autoFocus onKeyDown={(e) => { if (e.key === "Escape") e.currentTarget.blur(); }} value={w.note ?? ""} placeholder="A mnemonic, a grammar point…" onChange={(e) => editWord(w.id, { note: e.target.value })} />
    </label>
  );
}

function WordPage({ id, lang }: { id: string; lang: Lang }) {
  const s = useAppState();
  const d = useDisplay(lang);
  const freq = useFreq(lang);
  const w = s.words.find((x) => x.id === id && !x.deletedAt);
  // the list I came from (its status and search), for ← / →; a word not in it: all words
  const [filter] = useSessionState<Filter>(`words.filter.${lang}`, "new");
  const [q] = useSessionState(`words.q.${lang}`, "");
  const seq = useMemo(() => {
    const words = live(s.words).filter((x) => x.lang === lang);
    const list = listOrder(words, lang, filter, q);
    return list.some((x) => x.id === id) ? list : listOrder(words, lang, "all", "");
  }, [s.words, lang, filter, q, id]);
  const at = seq.findIndex((x) => x.id === id);
  const prev = at > 0 ? seq[at - 1] : undefined, next = at >= 0 ? seq[at + 1] : undefined;
  const open = (x?: Word) => { if (x) { go("words", x.id); window.scrollTo(0, 0); } };

  // Keys: ← / → the previous / next word in the list, Esc back to it; P says it, E plays the example;
  // 1–4 = In queue / Learning / Known / Ignored; N the note (Esc leaves it).
  useKeys((e, typing) => {
    if (typing) return;
    if (e.key === "Escape" || e.key === "Backspace") { go("words"); return true; }
    if (e.key === "ArrowLeft" && prev) { open(prev); return true; }
    if (e.key === "ArrowRight" && next) { open(next); return true; }
    if (!w) return;
    const k = e.key.toLowerCase();
    if (k === "p") { void speak(sayWord(w), w.lang); return true; }
    if (k === "e" && w.example) { void speak(sentenceText(w.example), w.lang); return true; }
    if (k === "n") { document.querySelector<HTMLButtonElement>(".note-edit")?.click(); return true; }
    const st = STATUSES[Number(e.key) - 1];
    if (st) { if (st !== w.status) setStatus([w.id], st); return true; }
  });

  if (!w) return (<><a className="back" href={href("words")}><IconBack /> Words</a><div className="card"><p className="muted">This word was removed.</p></div></>);
  const rank = freq && rankOf(freq, w.lemma);
  return (
    <>
      <div className="row-between">
        <a className="back" href={href("words")}><IconBack /> Words <Key k="Esc" /></a>
        {seq.length > 1 && at >= 0 && (
          <div className="btn-row word-nav">
            <button type="button" className="icon-btn subtle" aria-label={prev ? `Previous word: ${prev.lemma}` : "Previous word"} title="Previous word (←)" disabled={!prev} onClick={() => open(prev)}><IconBack /></button>
            <span className="muted small">{at + 1} of {seq.length}</span>
            <button type="button" className="icon-btn subtle" aria-label={next ? `Next word: ${next.lemma}` : "Next word"} title="Next word (→)" disabled={!next} onClick={() => open(next)}><IconNext /></button>
          </div>
        )}
      </div>
      <section className="card word-head">
        <div className="row-head">
          <div>
            <Term lang={w.lang} text={w.lemma} reading={w.reading} d={{ ...d, harakat: true }} forceReading className="word-big" />
            {(w.translit || (w.lang === "ja" && w.reading)) && <span className="muted">{[w.lang === "ja" ? w.reading : "", w.translit].filter(Boolean).join(" · ")}</span>}
          </div>
          <button type="button" className="icon-btn" aria-label="Say it" title="Say it (P)" onClick={() => void speak(sayWord(w), w.lang)}><IconSpeaker /></button>
        </div>
        <p className="word-gloss">{w.gloss}</p>
        <dl className="facts">
          {w.pos && <div><dt>Kind</dt><dd>{w.pos}</dd></div>}
          {w.root && <div><dt>Root</dt><dd><bdi lang="ar" dir="rtl" className="lx-ar">{w.root}</bdi></dd></div>}
          {w.hebrew && <div><dt>Hebrew</dt><dd lang="he" dir="ltr">{w.hebrew}</dd></div>}
          <div><dt>Status</dt><dd>{STATUS_LABEL[w.status]}</dd></div>
          {freq && <div><dt>How common</dt><dd>{rank ? `${rankLabel(rank)} most common` : "Not in the 10,000 most common"}</dd></div>}
        </dl>
        {w.note && <p className="note">{w.note}</p>}
      </section>

      {w.example && (
        <section className="card">
          <div className="card-head"><h2>Example</h2><button type="button" className="icon-btn subtle" aria-label="Play the example" title="Play the example (E)" onClick={() => void speak(sentenceText(w.example!), w.lang)}><IconSpeaker /></button></div>
          <Line lang={w.lang} s={w.example} d={d} className="big-line" />
          <p className="muted">{w.example.tr}</p>
        </section>
      )}

      <WordForms w={w} />

      <WordCards w={w} />

      <section className="card">
        <h2>Status</h2>
        <Seg className="full" label="Status" value={w.status} onChange={(st) => setStatus([w.id], st)}
          options={STATUSES.map((st, i) => ({ id: st, label: <>{STATUS_LABEL[st]}<Key k={String(i + 1)} /></> }))} />
        <NoteEdit w={w} />
        <button type="button" className="btn ghost danger sm" onClick={() => { removeWord(w.id); location.hash = "words"; }}>Remove word</button>
      </section>
    </>
  );
}
