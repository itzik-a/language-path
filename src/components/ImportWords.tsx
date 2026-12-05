/* "Import a list": words I know from another app (Migaku's word export, a CSV, one word a line) into my words.
   Shows what it would change first (src/lib/wordlist.ts: planImport), then applies it with Undo. */
import { useMemo, useRef, useState } from "react";
import { LANG } from "../lib/langs";
import { parseWordList, planImport, type WordList } from "../lib/wordlist";
import { importWordList } from "../state/actions";
import { useAppState } from "../state/store";
import { LANGS, type Lang } from "../types";
import { IconUpload } from "./Icons";
import { Sheet, Switch } from "./ui";

const n = (x: number, one: string, many = `${one}s`) => `${x.toLocaleString("en")} ${x === 1 ? one : many}`;

export function ImportWords({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const s = useAppState();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; list: WordList } | null>(null);
  const [error, setError] = useState("");
  const [kanji, setKanji] = useState(false);
  const plan = useMemo(() => (file ? planImport(s, lang, file.list) : null), [s, lang, file]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setError("");
    try { setFile({ name: f.name, list: parseWordList(f.name, await f.text()) }); }
    catch (e) { setFile(null); setError((e as Error).message); }
    finally { if (input.current) input.current.value = ""; }
  };

  const other = file?.list.lang && file.list.lang !== lang && (LANGS as string[]).includes(file.list.lang) ? LANG[file.list.lang as Lang].name : "";
  const st = (k: string) => plan?.add.filter((x) => x.status === k).length ?? 0;
  const ch = (k: string, front?: boolean) => plan?.change.filter((x) => x.status === k && (front === undefined || x.front === front)).length ?? 0;
  const total = plan ? plan.add.length + plan.change.length : 0;

  return (
    <Sheet title="Import a word list" onClose={onClose}>
      <p className="muted small">
        Words you know from another app: Migaku's word export (JSON or CSV), or a text file with one word a line.
        Known words count as known: in a text's "% known" and in the words Claude writes with. They don't become cards.
        Words you were learning go to the front of your queue. Review history doesn't come across.
      </p>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => input.current?.click()}><IconUpload /> {file ? "Another file" : "Choose a file"}</button>
        <input ref={input} type="file" hidden accept=".json,.csv,.txt,.tsv,application/json,text/csv,text/plain" onChange={(e) => void pick(e.target.files?.[0])} />
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}

      {file && plan && (
        <section className="import-plan">
          <span className="eyebrow">{file.name}</span>
          {other && <p className="form-error">This list is {other} words, and you're on {LANG[lang].name}. They'd be added as {LANG[lang].name} words.</p>}
          <p>{n(file.list.words.length, "word")} in the list{plan.dupes ? ` (${plan.dupes} twice, with another reading)` : ""}{file.list.skipped ? ` · ${file.list.skipped} left out (empty or unknown)` : ""}.</p>
          <ul className="import-list small">
            {st("known") > 0 && <li><b>{st("known").toLocaleString("en")}</b> new to your words, as known</li>}
            {ch("known") > 0 && <li><b>{ch("known")}</b> from your queue, marked known</li>}
            {st("new") + ch("new", true) > 0 && <li><b>{st("new") + ch("new", true)}</b> you were learning, to the front of your queue</li>}
            {st("ignored") + ch("ignored") > 0 && <li><b>{st("ignored") + ch("ignored")}</b> ignored</li>}
            {plan.keptLearning > 0 && <li><b>{plan.keptLearning}</b> you're learning here stay learning, with their cards</li>}
            {plan.same > 0 && <li><b>{plan.same}</b> already as the list says</li>}
          </ul>
          {total === 0 && <p className="muted">Nothing to change: you have every word already.</p>}
          {lang === "ja" && plan.kanji.length > 0 && total > 0 && (
            <>
              <label className="switch-row"><Switch on={kanji} onChange={setKanji} label="Add their kanji to Kanji I know" /> Add their {n(plan.kanji.length, "kanji", "kanji")} to Kanji I know (no furigana over them)</label>
              {kanji && <p className="lx-ja muted import-kanji" lang="ja">{plan.kanji.join(" ")}</p>}
            </>
          )}
          {total > 0 && (
            <div className="btn-row">
              <button type="button" className="btn primary" onClick={() => { importWordList(plan, lang === "ja" && kanji); onClose(); }}>Import {n(total, "word")}</button>
            </div>
          )}
        </section>
      )}
    </Sheet>
  );
}
