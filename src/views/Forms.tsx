/* Forms (#grammar/forms, #grammar/forms/<chapter id>): the rules for every form of verbs, nouns and adjectives, shipped
   with the app (src/data/forms.ts). A chapter is one pattern: how to spot it, the rules, model tables and the
   exceptions; its drills are practised like a lesson's (#grammar/forms/<chapter id>/practice, in Grammar.tsx). */
import { useEffect } from "react";
import { FormTable, Rich } from "../components/FormTable";
import { IconBack, IconNext } from "../components/Icons";
import { Term, useDisplay } from "../components/Lx";
import { KIND_LABEL, useForms, type Chapter, type ChapterKind, type FormsBook } from "../data/forms";
import { topicById } from "../data/grammar";
import { LANG } from "../lib/langs";
import { href } from "../lib/route";
import { speak, stopSpeaking } from "../lib/speech";
import { topicProgress } from "../state/grammar";
import { useAppState } from "../state/store";
import type { Lang } from "../types";

export const formsHref = (chapter?: string, practice = false) => href("grammar", ["forms", chapter, practice ? "practice" : ""].filter(Boolean).join("/"));

/** Forms are read aloud as a list: the dots between groups become pauses. */
const sayable = (s: string) => s.replace(/\s*[·|/]\s*/g, ", ").replace(/[()]/g, "");

export function Forms({ lang, id }: { lang: Lang; id?: string }) {
  const { book, ready } = useForms(lang);
  useEffect(() => () => stopSpeaking(), []);
  if (!ready) return <p className="muted">Loading…</p>;
  if (!book) {
    return (
      <>
        <a className="back" href={href("grammar")}><IconBack /> Grammar</a>
        <p className="muted">Forms aren't written for {LANG[lang].name} yet.</p>
      </>
    );
  }
  const ch = id ? book.chapters.find((c) => c.id === id) : undefined;
  return ch ? <ChapterPage lang={lang} book={book} ch={ch} /> : <Overview lang={lang} book={book} />;
}

function Overview({ lang, book }: { lang: Lang; book: FormsBook }) {
  const s = useAppState();
  const kinds = (Object.keys(KIND_LABEL) as ChapterKind[]).filter((k) => book.chapters.some((c) => c.kind === k));
  return (
    <>
      <a className="back" href={href("grammar")}><IconBack /> Grammar</a>
      <div className="page-head">
        <span className="eyebrow">{LANG[lang].name}</span>
        <h1 className="display">Forms</h1>
        <p className="muted">How every verb, noun and adjective changes: the patterns, how to tell which one a word follows, and the exceptions.</p>
      </div>
      <section className="card lesson-intro">
        {book.intro.map((p, i) => <p key={i}><Rich text={p} /></p>)}
      </section>
      {kinds.map((k) => (
        <section key={k} className="grammar-level">
          <h2 className="eyebrow">{KIND_LABEL[k]}</h2>
          <ul className="tile-list">
            {book.chapters.filter((c) => c.kind === k).map((c) => {
              const p = topicProgress(s, c.id);
              return (
                <li key={c.id}>
                  <a className="card link-card" href={formsHref(c.id)}>
                    <span className="link-card-main">
                      <b>{c.title}</b>
                      <span className="muted small" dir="auto">{c.blurb}</span>
                      {p.practised > 0 && (
                        <>
                          <span className="small grammar-meta">
                            {p.status === "solid" && <span className="tag accent">Solid</span>}
                            <span className="muted">{p.practised} of {p.drills} practised{p.due ? ` · ${p.due} due` : ""}</span>
                          </span>
                          <span className="meter"><span style={{ width: `${(100 * p.solid) / Math.max(1, p.drills)}%` }} /></span>
                        </>
                      )}
                    </span>
                    <IconNext className="chev" />
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

function ChapterPage({ lang, book, ch }: { lang: Lang; book: FormsBook; ch: Chapter }) {
  const s = useAppState();
  const d = useDisplay(lang);
  const p = topicProgress(s, ch.id);
  const i = book.chapters.indexOf(ch);
  const prev = book.chapters[i - 1], next = book.chapters[i + 1];
  const topics = (ch.topics ?? []).map((t) => topicById(lang, t)).filter((t) => t !== undefined);

  const practise = (
    <div className="row-between">
      <span className="muted small">{p.drills} exercise{p.drills === 1 ? "" : "s"}{p.practised ? ` · ${p.practised} practised` : ""}{p.solid ? ` · ${p.solid} solid` : ""}{p.due ? ` · ${p.due} due` : ""}</span>
      <a className="btn primary sm" href={formsHref(ch.id, true)}>Practise</a>
    </div>
  );

  return (
    <>
      <a className="back" href={formsHref()}><IconBack /> Forms</a>
      <div className="page-head">
        <span className="eyebrow">{LANG[lang].name} · {KIND_LABEL[ch.kind]}</span>
        <h1 className="display">{ch.title}</h1>
        <p className="muted" dir="auto">{ch.blurb}</p>
      </div>
      <section className="card">{practise}</section>

      <section className="card note-card">
        <h2>How to spot it</h2>
        <p><Rich text={ch.spot} /></p>
      </section>

      <section className="card lesson-intro">
        {ch.rules.map((para, n) => <p key={n}><Rich text={para} /></p>)}
      </section>

      {ch.tables.length > 0 && (
        <section className="card lesson-tables">
          {ch.tables.map((t, n) => <FormTable key={n} lang={lang} t={t} />)}
          <p className="muted small">Tap a form to hear it.</p>
        </section>
      )}

      {ch.exceptions.length > 0 && (
        <section className="card">
          <h2>Exceptions</h2>
          <ul className="points forms-exc">
            {ch.exceptions.map(([word, gloss, forms, note], n) => (
              <li key={n}>
                <span>
                  <button type="button" className="fix-better" dir={LANG[lang].dir} onClick={() => void speak(sayable(word), lang)}><Term lang={lang} text={word} d={d} /></button>
                  <span className="muted small"> · {gloss}</span>
                </span>
                <button type="button" className="exc-forms" dir={LANG[lang].dir} onClick={() => void speak(sayable(forms), lang)}><Term lang={lang} text={forms} d={d} /></button>
                {note && <span className="small muted"><Rich text={note} /></span>}
              </li>
            ))}
          </ul>
          <p className="muted small">Tap a word or its forms to hear them.</p>
        </section>
      )}

      {topics.length > 0 && (
        <section className="card">
          <h2>Lessons on this</h2>
          <ul className="points">
            {topics.map((t) => <li key={t.id}><a className="link" href={href("grammar", t.id)}>{t.title}</a></li>)}
          </ul>
        </section>
      )}

      <section className="card">{practise}</section>

      <nav className="forms-nav">
        {prev ? <a className="btn ghost sm" href={formsHref(prev.id)}><IconBack /> {prev.title}</a> : <span />}
        {next && <a className="btn ghost sm" href={formsHref(next.id)}>{next.title} <IconNext /></a>}
      </nav>
    </>
  );
}
