/* Imported files in Read: the import button, "Best for me" (the parts nearest my aim), my files, and a file's page
   (its parts in order or best first). Opening a part annotates it (Claude) and makes it a text. */
import { useMemo, useRef, useState } from "react";
import { aimDistance, estimate, type Estimate } from "../lib/estimate";
import { knownSet } from "../lib/coverage";
import { loadFreq, useFreq } from "../lib/freq";
import { parseFile } from "../lib/importers";
import { LANG } from "../lib/langs";
import { putSource, removeSource, useSources, addSource, type Source } from "../lib/library";
import { hasClaude } from "../lib/prefs";
import { go, href } from "../lib/route";
import { showToast } from "../lib/toast";
import { roughTokens } from "../lib/tokens";
import { today } from "../lib/dates";
import { addText, live, setLangSettings } from "../state/actions";
import { getState, useAppState } from "../state/store";
import type { Lang, Text } from "../types";
import { IconBack, IconCheck, IconNext, IconUpload } from "./Icons";
import { Seg, useSessionState } from "./ui";

const KIND = { epub: "Book", subs: "Subtitles", text: "Text" } as const;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const partKey = (src: string, i: number) => `${src}:${i}`;

// ── shared ────────────────────────────────────────────────────

/** Estimates for every part of these files: "<file id>:<part>" → estimate. */
function useEstimates(lang: Lang, sources: Source[]): Map<string, Estimate> {
  const s = useAppState();
  const freq = useFreq(lang);
  const known = useMemo(() => knownSet(s, lang, freq), [s, lang, freq]);
  return useMemo(() => {
    const m = new Map<string, Estimate>();
    for (const src of sources) src.parts.forEach((p, i) => m.set(partKey(src.id, i), estimate(lang, p.lines, known, freq)));
    return m;
  }, [sources, known, freq, lang]);
}

/** The texts made from parts, by "<file id>:<part>". */
function useOpened(lang: Lang): Map<string, Text> {
  const s = useAppState();
  return useMemo(() => new Map(live(s.texts).filter((t) => t.lang === lang && t.from).map((t) => [partKey(t.from!.src, t.from!.part), t])), [s.texts, lang]);
}

/** Open a part: its text if it has one, else annotate it (Claude; without Claude, split on the device) and make one. */
function useOpenPart(lang: Lang) {
  const [busy, setBusy] = useState<{ key: string; done: number; total: number } | null>(null);
  const open = async (src: Source, i: number) => {
    const key = partKey(src.id, i);
    const have = live(getState().texts).find((t) => t.from?.src === src.id && t.from.part === i);
    if (have) { go("read", have.id); return; }
    if (busy) return;
    const part = src.parts[i];
    const from = location.hash;
    setBusy({ key, done: 0, total: part.lines.length });
    try {
      let sentences: Text["sentences"], titleTr: string | undefined;
      if (hasClaude()) {
        const r = await (await import("../lib/claude")).annotate(lang, part.lines, (n) => setBusy({ key, done: n, total: part.lines.length }));
        sentences = r.sentences; titleTr = r.titleTr;
      } else {
        const freq = await loadFreq(lang);
        sentences = part.lines.map((l) => ({ tokens: roughTokens(lang, l, freq), tr: "" }));
      }
      const t: Text = {
        id: `t_${Date.now().toString(36)}`, updatedAt: Date.now(), lang, title: part.title, source: "import", createdOn: today(),
        sentences, from: { src: src.id, part: i, title: src.title }, ...(titleTr ? { titleTr } : {}),
      };
      addText(t);
      if (location.hash === from) go("read", t.id);
      else showToast(`"${part.title}" is ready in Read`);
    } catch (e) { showToast((e as Error).message); }
    finally { setBusy(null); }
  };
  return { open, busy };
}

function PartRow({ src, i, est, opened, busy, onOpen, showFile }: {
  src: Source; i: number; est?: Estimate; opened?: Text; busy: { key: string; done: number; total: number } | null; onOpen: () => void; showFile?: boolean;
}) {
  const p = src.parts[i];
  const mine = busy?.key === partKey(src.id, i);
  return (
    <li>
      <button type="button" className="card link-card part-row" disabled={!!busy && !mine} onClick={onOpen}>
        <span className="link-card-main">
          <b className={`lx-${src.lang}`} lang={LANG[src.lang].bcp} dir={LANG[src.lang].dir}>{p.title}</b>
          <span className="muted small">
            {showFile ? `${src.title} · ` : ""}{p.lines.length} lines
            {est ? ` · ≈${pct(est.pct)} known${est.unknown ? ` · ${est.unknown} new` : ""}` : ""}
            {opened ? (opened.readAt ? " · read" : " · opened") : ""}
          </span>
          {mine ? <span className="small accent-text">Annotating… {busy!.done} of {busy!.total}</span>
            : est && <span className="meter"><span style={{ width: pct(est.pct) }} /></span>}
        </span>
        {opened?.readAt ? <IconCheck className="chev" /> : <IconNext className="chev" />}
      </button>
    </li>
  );
}

// ── in the library ────────────────────────────────────────────

export function ImportButton({ lang }: { lang: Lang }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const parsed = await parseFile(lang, file.name, await file.arrayBuffer());
      const src = await addSource(lang, parsed);
      showToast(`${parsed.parts.length} part${parsed.parts.length === 1 ? "" : "s"} to read`);
      go("read", src.id);
    } catch (e) { showToast((e as Error).message || "Couldn't read that file."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  return (
    <>
      <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}><IconUpload /> {busy ? "Reading the file…" : "Import a file"}</button>
      <input ref={input} type="file" hidden accept=".epub,.srt,.vtt,.txt,application/epub+zip,text/plain" onChange={(e) => void pick(e.target.files?.[0])} />
    </>
  );
}

/** The unopened parts nearest my aim, across my files. */
export function BestForMe({ lang }: { lang: Lang }) {
  const s = useAppState();
  const sources = useSources().filter((x) => x.lang === lang);
  const est = useEstimates(lang, sources);
  const opened = useOpened(lang);
  const { open, busy } = useOpenPart(lang);
  const aim = s.settings.lang[lang].aim ?? 0.95;
  const best = sources.flatMap((src) => src.parts.map((_, i) => ({ src, i, e: est.get(partKey(src.id, i)) })))
    .filter((x) => x.e && x.e.words > 0 && !opened.has(partKey(x.src.id, x.i)))
    .sort((a, b) => aimDistance(a.e!.pct, aim) - aimDistance(b.e!.pct, aim))
    .slice(0, 3);
  if (!best.length) return null;
  return (
    <section className="text-group">
      <h2 className="group-h">Best for me <span className="group-note">· from your files, aim {pct(aim)} known</span></h2>
      <ul className="tile-list">
        {best.map(({ src, i, e }) => <PartRow key={partKey(src.id, i)} src={src} i={i} est={e} busy={busy} onOpen={() => void open(src, i)} showFile />)}
      </ul>
    </section>
  );
}

/** My imported files in this language. */
export function MyFiles({ lang }: { lang: Lang }) {
  const sources = useSources().filter((x) => x.lang === lang);
  const opened = useOpened(lang);
  if (!sources.length) return null;
  return (
    <section className="text-group">
      <h2 className="group-h">My files</h2>
      <ul className="tile-list">
        {sources.map((src) => {
          const n = src.parts.filter((_, i) => opened.has(partKey(src.id, i))).length;
          return (
            <li key={src.id}>
              <a className="card link-card" href={href("read", src.id)}>
                <span className="link-card-main">
                  <b className={`lx-${lang}`} lang={LANG[lang].bcp} dir={LANG[lang].dir}>{src.title}</b>
                  <span className="muted small">{KIND[src.kind]} · {src.parts.length} part{src.parts.length === 1 ? "" : "s"}{n ? ` · ${n} opened` : ""}</span>
                </span>
                <IconNext className="chev" />
              </a>
            </li>
          );
        })}
      </ul>
      <p className="muted small">Imported files stay on this device; the parts you open sync like any text.</p>
    </section>
  );
}

// ── a file's page ─────────────────────────────────────────────

export function FilePage({ id, lang }: { id: string; lang: Lang }) {
  const s = useAppState();
  const all = useSources();
  const src = all.find((x) => x.id === id);
  const list = useMemo(() => (src ? [src] : []), [src]);
  const est = useEstimates(lang, list);
  const opened = useOpened(lang);
  const { open, busy } = useOpenPart(lang);
  const [order, setOrder] = useSessionState<"order" | "best">(`file.order`, "order");
  const aim = s.settings.lang[lang].aim ?? 0.95;

  if (!src) return (<><a className="back" href={href("read")}><IconBack /> Read</a><div className="card"><p className="muted">{all.length ? "This file was removed." : "Loading…"}</p></div></>);
  const idx = src.parts.map((_, i) => i);
  if (order === "best") idx.sort((a, b) => aimDistance(est.get(partKey(src.id, a))?.pct ?? 0, aim) - aimDistance(est.get(partKey(src.id, b))?.pct ?? 0, aim));
  const remove = async () => {
    const gone = await removeSource(src.id);
    go("read");
    if (gone) showToast(`Removed "${gone.title}"`, { label: "Undo", run: () => void putSource(gone) });
  };

  return (
    <>
      <a className="back" href={href("read")}><IconBack /> Read</a>
      <div className="page-head">
        <span className="eyebrow">{KIND[src.kind]} · {LANG[lang].name}</span>
        <h1 className={`display lx-${lang}`} lang={LANG[lang].bcp} dir={LANG[lang].dir}>{src.title}</h1>
        <span className="muted">{src.parts.length} part{src.parts.length === 1 ? "" : "s"} · ≈ the share of words you know{src.parts.length === 1 ? "" : " in each"}, worked out on this device</span>
      </div>

      <section className="card aim-card">
        <div className="row-between">
          <b>Aim for</b>
          <Seg label="Aim for" value={aim} onChange={(v) => setLangSettings(lang, { aim: v })} options={[0.9, 0.95, 0.98].map((v) => ({ id: v, label: pct(v) }))} />
        </div>
        <p className="muted small">Reading on your own works best when you know 95–98% of the words: enough to follow, a few new ones to pick up.</p>
        {src.parts.length > 1 && <Seg className="full" label="Order" value={order} onChange={setOrder} options={[{ id: "order", label: "In order" }, { id: "best", label: "Best for me" }]} />}
      </section>

      <ul className="tile-list">
        {idx.map((i) => <PartRow key={i} src={src} i={i} est={est.get(partKey(src.id, i))} opened={opened.get(partKey(src.id, i))} busy={busy} onOpen={() => void open(src, i)} />)}
      </ul>

      <div className="card end-row">
        <span className="muted small">{hasClaude() ? "Opening a part has Claude add meanings, readings and a translation per line." : "Without Claude, parts are split into words on this device."}</span>
        <button type="button" className="btn ghost sm danger" onClick={() => void remove()}>Remove file</button>
      </div>
    </>
  );
}
