/* "All forms" on a word page: the word's declension or conjugation, written by Claude Opus on request and kept on
   the word, with the Forms chapter whose rule it follows. "Any word" on the Forms page: the same for any typed word
   (any form of it), not kept. */
import { useState, type FormEvent } from "react";
import { chapterById, formsHref, useForms, type FormsBook } from "../data/forms";
import { hasGrammar } from "../data/grammar";
import { LANG } from "../lib/langs";
import { hasClaude } from "../lib/prefs";
import { setWordForms } from "../state/grammar";
import { getState } from "../state/store";
import type { GTable, Lang, Word } from "../types";
import { FormTable, Rich } from "./FormTable";
import { IconSparkle } from "./Icons";
import { Term, useDisplay } from "./Lx";

type Answer = Awaited<ReturnType<typeof import("../lib/claude").wordForms>>;

const chaptersOf = (book: FormsBook | undefined) => book?.chapters.map((c) => ({ id: c.id, title: c.title })) ?? [];

async function ask(lang: Lang, w: { lemma: string; gloss: string; pos?: string }, book: FormsBook | undefined): Promise<Answer> {
  return (await import("../lib/claude")).wordForms(lang, w, getState().settings.lang[lang].level, chaptersOf(book));
}

/** The chapter a word follows, as a link, with the one-line rule. */
function ChapterLine({ chapter, rule }: { chapter?: string; rule?: string }) {
  const ch = chapterById(chapter);
  if (!ch) return null;
  return (
    <p className="forms-follows">
      <span className="eyebrow">Follows</span>
      <a className="link" href={formsHref(ch.id)}>{ch.title}</a>
      {rule && <span className="muted small"><Rich text={rule} /></span>}
    </p>
  );
}

function FormsBody({ lang, f }: { lang: Lang; f: { tables: GTable[]; note: string; chapter?: string; rule?: string } }) {
  return (
    <>
      {f.note && <p className="small"><Rich text={f.note} /></p>}
      <ChapterLine chapter={f.chapter} rule={f.rule} />
      {f.tables.length ? f.tables.map((t, i) => <FormTable key={i} lang={lang} t={t} />) : <p className="muted small">This word doesn't change.</p>}
    </>
  );
}

export function WordForms({ w }: { w: Word }) {
  const { book } = useForms(w.lang);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!hasGrammar(w.lang) || (!w.forms && !hasClaude())) return null;

  const run = async () => {
    setBusy(true); setErr("");
    try {
      const r = await ask(w.lang, w, book);
      setWordForms(w.id, { tables: r.tables, note: r.note, chapter: r.chapter, rule: r.rule, at: Date.now() });
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  if (!w.forms) {
    return (
      <section className="card">
        <h2>All forms</h2>
        <p className="muted small">Every case or every person and tense of this word, as tables, and which Forms chapter it follows.</p>
        {err && <p className="form-error small" role="alert">{err}</p>}
        <button type="button" className="btn sm" disabled={busy} onClick={() => void run()}><IconSparkle /> {busy ? "Asking Claude… (about half a minute)" : "Show all forms"}</button>
      </section>
    );
  }
  return (
    <section className="card lesson-tables">
      <h2>All forms</h2>
      <FormsBody lang={w.lang} f={w.forms} />
      {err && <p className="form-error small" role="alert">{err}</p>}
      <div className="row-between">
        <span className="muted small">Tap a form to hear it.</span>
        {hasClaude() && <button type="button" className="text-btn" disabled={busy} onClick={() => void run()}>{busy ? "Asking…" : "Ask again"}</button>}
      </div>
    </section>
  );
}

/** "Any word" on the Forms page. */
export function AnyWord({ lang, book }: { lang: Lang; book: FormsBook }) {
  const d = useDisplay(lang);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [r, setR] = useState<Answer | null>(null);

  const run = async (e: FormEvent) => {
    e.preventDefault();
    const word = text.trim();
    if (!word || busy) return;
    setBusy(true); setErr("");
    try { setR(await ask(lang, { lemma: word, gloss: "" }, book)); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <section className="card lesson-tables any-word">
      <h2>Any word</h2>
      {hasClaude() ? (
        <>
          <p className="muted small">Type a verb, noun or adjective, in any form, to see all its forms and which chapter's rule it follows.</p>
          <form className="any-word-form" onSubmit={(e) => void run(e)}>
            <input className="text-input" lang={LANG[lang].bcp} dir="auto" autoCapitalize="off" autoCorrect="off" spellCheck={false}
              aria-label={`A ${LANG[lang].name} word`} placeholder={`A ${LANG[lang].name} word`} value={text} onChange={(e) => setText(e.target.value)} />
            <button type="submit" className="btn sm" disabled={busy || !text.trim()}><IconSparkle /> {busy ? "Asking…" : "Show its forms"}</button>
          </form>
          {busy && <p className="muted small">Asking Claude… (about half a minute)</p>}
          {err && <p className="form-error small" role="alert">{err}</p>}
          {r && !busy && (
            <div className="any-word-answer">
              <p className="any-word-head"><Term lang={lang} text={r.lemma} d={d} />{r.gloss && <span className="muted"> · {r.gloss}</span>}</p>
              <FormsBody lang={lang} f={r} />
            </div>
          )}
        </>
      ) : (
        <p className="muted small">Add a Claude key in Settings to look up all the forms of any word.</p>
      )}
    </section>
  );
}
