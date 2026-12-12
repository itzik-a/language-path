/* Read: my texts (library) and the reader (tap a word, sentence-by-sentence audio, listen first, shadow, dictation). */
import { useEffect, useMemo, useRef, useState } from "react";
import { IconBack, IconEye, IconMic, IconNext, IconPause, IconPlay, IconPlus, IconSparkle, IconStop, IconTranslate } from "../components/Icons";
import { Line, useDisplay } from "../components/Lx";
import { PasteSheet } from "../components/PasteSheet";
import { BestForMe, FilePage, ImportButton, MyFiles } from "../components/Imports";
import { StorySheet } from "../components/StorySheet";
import { Key, Seg, useLocalState } from "../components/ui";
import { useKeys, type KeyHandler } from "../lib/keys";
import { WordPop } from "../components/WordPop";
import { check, foldAccents, likeness } from "../lib/check";
import { coverage, isKnown, knownSet } from "../lib/coverage";
import { useFreq } from "../lib/freq";
import { fold, LANG } from "../lib/langs";
import { hasClaude, setPrefs, usePrefs } from "../lib/prefs";
import { useJob } from "../lib/jobs";
import { showToast } from "../lib/toast";
import { canRecord, playUrl, record, releaseMic } from "../lib/recorder";
import { href } from "../lib/route";
import { speak, speakLines, stopSpeaking } from "../lib/speech";
import { sentenceText, speakText } from "../lib/tokens";
import { toKana } from "../lib/romaji";
import { annotateText, countListen, heardLine, heardShare, isRough, live, logTime, markRead, removeText } from "../state/actions";
import { useAppState } from "../state/store";
import type { Lang, Sentence, Text, Token } from "../types";

export function Read({ lang, sub }: { lang: Lang; sub?: string }) {
  if (sub?.startsWith("f_")) return <FilePage id={sub} lang={lang} />;
  if (sub) return <Reader id={sub} lang={lang} />;
  return <Library lang={lang} />;
}

// ── library ───────────────────────────────────────────────────

function Library({ lang }: { lang: Lang }) {
  const s = useAppState();
  const [paste, setPaste] = useState(false);
  const [story, setStory] = useState(false);
  const freq = useFreq(lang);
  const known = useMemo(() => knownSet(s, lang, freq), [s, lang, freq]);
  const texts = live(s.texts).filter((t) => t.lang === lang).sort((a, b) => Number(!!a.readAt) - Number(!!b.readAt) || b.updatedAt - a.updatedAt);
  const fresh = texts.filter((t) => !t.readAt), read = texts.filter((t) => t.readAt);

  return (
    <>
      <div className="page-head">
        <span className="eyebrow">{LANG[lang].name}</span>
        <h1 className="display">Read & listen</h1>
      </div>
      <div className="btn-row">
        <button type="button" className="btn primary" onClick={() => setStory(true)}><IconSparkle /> Write me a story</button>
        <button type="button" className="btn" onClick={() => setPaste(true)}><IconPlus /> Paste a text</button>
        <ImportButton lang={lang} />
      </div>
      <BestForMe lang={lang} />
      {fresh.length > 0 && <TextList title="To read" texts={fresh} known={known} lang={lang} />}
      {read.length > 0 && <TextList title="Read" texts={read} known={known} lang={lang} />}
      <MyFiles lang={lang} />
      {!texts.length && <div className="card"><p className="muted">No texts yet. Ask for a story at your level, paste one, or import a book (EPUB) or subtitles (.srt, .vtt).</p></div>}
      {paste && <PasteSheet lang={lang} onClose={() => setPaste(false)} />}
      {story && <StorySheet lang={lang} onClose={() => setStory(false)} />}
    </>
  );
}

function TextList({ title, texts, known, lang }: { title: string; texts: Text[]; known: Set<string>; lang: Lang }) {
  return (
    <section className="text-group">
      <h2 className="group-h">{title}</h2>
      <ul className="tile-list">
        {texts.map((t) => {
          const c = coverage(lang, known, t.sentences);
          const ear = heardShare(t);
          return (
            <li key={t.id}>
              <a className="card link-card" href={href("read", t.id)}>
                <span className="link-card-main">
                  <b className={`lx-${lang}`} lang={LANG[lang].bcp} dir={LANG[lang].dir}>{t.title}</b>
                  <span className="muted small">
                    {t.from ? `${t.from.title} · ` : ""}{t.titleTr ? `${t.titleTr} · ` : ""}{t.sentences.length} lines · {Math.round(c.pct * 100)}% known{c.unknown.length ? ` · ${c.unknown.length} new` : ""}{t.listens ? ` · heard ${t.listens}×` : ""}{ear ? ` · ${Math.round(ear.share * 100)}% by ear` : ""}
                  </span>
                  <span className="meter"><span style={{ width: `${Math.round(c.pct * 100)}%` }} /></span>
                </span>
                <IconNext className="chev" />
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ── reader ────────────────────────────────────────────────────

type Tool = null | "shadow" | "dictate";

function Reader({ id, lang }: { id: string; lang: Lang }) {
  const s = useAppState();
  const prefs = usePrefs();
  const d = useDisplay(lang);
  const t = s.texts.find((x) => x.id === id && !x.deletedAt);
  const freq = useFreq(lang);
  const known = useMemo(() => knownSet(s, lang, freq), [s, lang, freq]);
  const [playing, setPlaying] = useState(-1);
  /** Paused "Play all": the line it goes on from (-1: not paused). */
  const [paused, setPaused] = useState(-1);
  const [focus, setFocus] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool>(null);
  const [hide, setHide] = useLocalState(`reader.hide`, false);
  const [shownLines, setShownLines] = useState<Set<number>>(new Set());
  /** Listen first: the line that has just played and waits for "Understood / Partly / Didn't" (-1: none). */
  const [waiting, setWaiting] = useState(-1);
  const [rate, setRate] = useLocalState<number>(`reader.rate.${lang}`, prefs.rate[lang]);
  const [pop, setPop] = useState<{ tok: Token; s: Sentence } | null>(null);
  const stopRef = useRef<() => void>(() => {});
  /** Bumped by Stop and on leaving: a "go on to the next hidden line" waiting to start is dropped. */
  const goOn = useRef(0);
  useReadingTime(lang);
  useEffect(() => () => { goOn.current++; stopSpeaking(); releaseMic(); }, []);
  const onKey = useRef<KeyHandler>(() => {});
  useKeys((e, typing) => onKey.current(e, typing));

  if (!t) return (<><a className="back" href={href("read")}><IconBack /> Read</a><div className="card"><p className="muted">This text was removed.</p></div></>);
  const c = coverage(lang, known, t.sentences);
  const newSet = new Set((t.newWords ?? []).map((w) => fold(lang, w)));
  const mark = (tok: Token) => !tok.l ? undefined
    : pop?.tok === tok ? "sel"
    : isKnown(lang, known, tok) ? undefined
    : newSet.has(fold(lang, tok.l)) ? "new" : "unknown";

  const lines = t.sentences.map((x) => sentenceText(x));
  /** Anything else spoken meanwhile (a word, one line, Slower, shadowing) pauses "Play all" where it was. */
  const onBreak = (i: number) => { setPlaying(-1); setPaused(i); };
  const playAll = () => {
    if (hide && playHiddenAll()) return;
    if (playing >= 0) { stopRef.current(); setPlaying(-1); setPaused(playing); return; }
    const from = paused >= 0 ? paused : 0;
    if (paused < 0) countListen(t.id);
    setPaused(-1);
    stopRef.current = speakLines(lines, lang, (i) => setPlaying(i), { from, rate, gapMs: 350, onBreak });
  };
  const stopAll = () => { goOn.current++; stopRef.current(); stopSpeaking(); setPlaying(-1); setPaused(-1); setWaiting(-1); };
  const playOne = (i: number) => {
    if (hide && !shownLines.has(i)) return void playHidden(i);
    setFocus(i); void speak(lines[i], lang, { rate });
  };

  // ── listen first: one hidden line at a time, then the check ──
  const nextHidden = (from: number, shown = shownLines) => { for (let j = from; j < lines.length; j++) if (!shown.has(j)) return j; return -1; };
  const playHidden = async (i: number) => {
    setPaused(-1); setWaiting(-1); setPlaying(i);
    const ok = await speak(lines[i], lang, { rate });
    setPlaying((p) => (p === i ? -1 : p));
    if (ok) setWaiting(i);
  };
  const answer = (i: number, how: 1 | 2 | 3) => {
    heardLine(t.id, i, how);
    const shown = new Set(shownLines).add(i);
    setShownLines(shown);
    const going = waiting === i || playing === i;
    setWaiting(-1);
    const j = nextHidden(i + 1, shown);
    if (how === 3 && going && j >= 0) { const at = goOn.current; setTimeout(() => { if (goOn.current === at) void playHidden(j); }, 450); }
    else { if (how < 3) setFocus(i); if (j >= 0) setPaused(j); }
  };
  const playHiddenAll = () => {
    if (playing >= 0) { stopSpeaking(); setPaused(playing); setPlaying(-1); return true; }
    const i = nextHidden(paused >= 0 ? paused : 0);
    if (i < 0) return false; // every line shown: play them all as usual
    if (paused < 0 && i === nextHidden(0)) countListen(t.id);
    void playHidden(i);
    return true;
  };

  // Keys: Space plays / pauses; after a hidden line, 1 / 2 / 3 = Understood / Partly / Didn't.
  onKey.current = (e, typing) => {
    if (typing) return;
    if (e.key === " ") { playAll(); return true; }
    const how = ({ "1": 3, "2": 2, "3": 1 } as const)[e.key as "1" | "2" | "3"];
    if (how && waiting >= 0) { answer(waiting, how); return true; }
  };

  return (
    <>
      <a className="back" href={href("read")}><IconBack /> Read</a>
      <div className="page-head">
        <h1 className={`display lx-${lang}`} lang={LANG[lang].bcp} dir={LANG[lang].dir}>{t.title}</h1>
        <span className="muted">{t.titleTr ? `${t.titleTr} · ` : ""}{Math.round(c.pct * 100)}% of the words known</span>
      </div>

      {isRough(t) && <Annotate t={t} lang={lang} />}

      {(t.newWords?.length ?? 0) > 0 && <NewWords t={t} lang={lang} known={known} onPick={(tok, sn) => setPop({ tok, s: sn })} />}

      <section className="card reader" dir={LANG[lang].dir}>
        {t.sentences.map((sn, i) => {
          const hidden = hide && !shownLines.has(i);
          return (
            <div key={i} className={`r-line${playing === i ? " playing" : ""}${paused === i ? " paused" : ""}${focus === i ? " focus" : ""}`} dir={LANG[lang].dir}>
              <button type="button" className="r-play" aria-label={`Play line ${i + 1}`} onClick={() => playOne(i)}><IconPlay width={14} height={14} /></button>
              <div className="r-body">
                {hidden ? (
                  <div className={`r-check${waiting === i ? " ask" : ""}`} dir="ltr">
                    <span className="small">{waiting === i ? "Did you understand it?" : playing === i ? "Listen…" : "Listen, then:"}</span>
                    <div className="chips">
                      <button type="button" className="chip" onClick={() => answer(i, 3)}>Understood{waiting === i && <Key k="1" />}</button>
                      <button type="button" className="chip" onClick={() => answer(i, 2)}>Partly{waiting === i && <Key k="2" />}</button>
                      <button type="button" className="chip" onClick={() => answer(i, 1)}>Didn't{waiting === i && <Key k="3" />}</button>
                    </div>
                  </div>
                ) : (
                  <Line lang={lang} s={sn} d={d} className="big-line" mark={mark} onWord={(tok) => { setPop({ tok, s: sn }); void speak(tok.r && lang === "ja" ? tok.r : tok.t, lang); }} />
                )}
                {(prefs.showTr || focus === i) && !hidden && <p className="r-tr" dir="ltr">{sn.tr}</p>}
                {!hidden && (t.heard?.[i] === 1 || t.heard?.[i] === 2) && <span className="r-heard" dir="ltr">{t.heard[i] === 1 ? "Didn't get it" : "Partly"} by ear · a listening card now</span>}
                {focus === i && (
                  <div className="r-tools" dir="ltr">
                    {canRecord() && <button type="button" className={`chip${tool === "shadow" ? " on" : ""}`} onClick={() => setTool(tool === "shadow" ? null : "shadow")}><IconMic width={16} height={16} /> Shadow</button>}
                    <button type="button" className={`chip${tool === "dictate" ? " on" : ""}`} onClick={() => setTool(tool === "dictate" ? null : "dictate")}>Dictation</button>
                    <button type="button" className="chip" onClick={() => void speak(lines[i], lang, { rate: Math.max(0.5, rate - 0.25) })}>Slower</button>
                  </div>
                )}
                {focus === i && tool === "shadow" && <Shadow key={i} text={lines[i]} lang={lang} rate={rate} />}
                {focus === i && tool === "dictate" && <Dictation key={i} text={lines[i]} alt={speakText(sn, { reading: true })} lang={lang} rate={rate} />}
              </div>
            </div>
          );
        })}
      </section>

      <div className="card end-row">
        {t.readAt ? <span className="muted small">Read · you can come back to it any time</span> : <button type="button" className="btn primary" onClick={() => markRead(t.id)}>I've read it</button>}
        <button type="button" className="btn ghost sm danger" onClick={() => { removeText(t.id); location.hash = "read"; }}>Remove</button>
      </div>

      <div className="player">
        <button type="button" className="play-btn" aria-label={playing >= 0 ? "Pause" : paused >= 0 ? "Resume" : "Play all"} onClick={playAll}>{playing >= 0 ? <IconPause /> : <IconPlay />}</button>
        {(playing >= 0 || paused >= 0) && <button type="button" className="icon-btn subtle" aria-label="Stop" title="Stop" onClick={stopAll}><IconStop /></button>}
        <Seg label="Speed" value={rate} onChange={(v) => setRate(v)} options={[{ id: 0.65, label: "0.65×" }, { id: 0.8, label: "0.8×" }, { id: 1, label: "1×" }]} />
        <button type="button" className={`icon-btn${hide ? " on" : " subtle"}`} aria-pressed={hide} aria-label="Listen first: hide the text" title="Listen first" onClick={() => { stopAll(); setHide(!hide); setShownLines(new Set()); }}><IconEye /></button>
        <button type="button" className={`icon-btn${prefs.showTr ? " on" : " subtle"}`} aria-pressed={prefs.showTr} aria-label="Show translations" title="Translations" onClick={() => setPrefs({ showTr: !prefs.showTr })}><IconTranslate /></button>
      </div>

      {pop && <WordPop lang={lang} tok={pop.tok} sentence={pop.s} onClose={() => setPop(null)} />}
    </>
  );
}

/** A text split into words on this device (an imported part, a text pasted without Claude): Claude adds the meanings,
    readings and a translation per line, only when I ask. */
function Annotate({ t, lang }: { t: Text; lang: Lang }) {
  const job = useJob(`annotate:${t.id}`, "Annotating was cut off (the app was closed or reloaded). Try again.");
  const [done, setDone] = useState(0);
  const go = () => job.start(async () => {
    setDone(0);
    const lines = t.sentences.map((x) => sentenceText(x));
    const r = await (await import("../lib/claude")).annotate(lang, lines, setDone);
    annotateText(t.id, r.sentences, r.titleTr);
    showToast(`"${t.title}" is annotated`);
  }, (msg) => `"${t.title}" wasn't annotated: ${msg}`);
  return (
    <section className="card annotate-card">
      <p className="small">Split into words on this device: no meanings or translations yet.{hasClaude() ? " Claude can add the meanings, readings and a translation of each line." : " With a Claude key (Settings), Claude can add them."}</p>
      {job.err && <p className="form-error" role="alert">{job.err}</p>}
      {hasClaude() && (
        <button type="button" className="btn primary sm" disabled={job.busy} onClick={go}>
          <IconSparkle /> {job.busy ? `Annotating… ${done} of ${t.sentences.length}` : "Annotate with Claude"}
        </button>
      )}
      {job.busy && <p className="muted small">Keep the app open until it's done.</p>}
    </section>
  );
}

function NewWords({ t, lang, known, onPick }: { t: Text; lang: Lang; known: Set<string>; onPick: (tok: Token, s: Sentence) => void }) {
  const items = (t.newWords ?? []).map((lemma) => {
    for (const s of t.sentences) for (const tok of s.tokens) if (tok.l && fold(lang, tok.l) === fold(lang, lemma)) return { tok, s };
    return null;
  }).filter((x): x is { tok: Token; s: Sentence } => !!x && !isKnown(lang, known, x.tok));
  if (!items.length) return null;
  return (
    <section className="card new-words">
      <span className="eyebrow">New in this text</span>
      <div className="chips">
        {items.map(({ tok, s }) => (
          <button key={tok.l} type="button" className="chip new-chip" onClick={() => onPick(tok, s)}>
            <span className={`lx-${lang}`} lang={LANG[lang].bcp}>{tok.l}</span><span className="muted">{tok.g}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Counts the seconds the reader is open and visible; logged when leaving. */
function useReadingTime(lang: Lang) {
  useEffect(() => {
    let sec = 0;
    const iv = setInterval(() => { if (document.visibilityState === "visible") sec++; }, 1000);
    return () => { clearInterval(iv); logTime(lang, "readSec", Math.min(sec, 3600)); };
  }, [lang]);
}

// ── shadowing ─────────────────────────────────────────────────

function Shadow({ text, lang, rate }: { text: string; lang: Lang; rate: number }) {
  const [phase, setPhase] = useState<"idle" | "listen" | "rec" | "play">("idle");
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const recRef = useRef<Awaited<ReturnType<typeof record>> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const alive = useRef(true);
  // Closed (another tool, another line, leaving) while listening or recording: stop there, play nothing.
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; clearTimeout(timer.current); void recRef.current?.stop(); recRef.current = null; };
  }, []);

  const stopRec = async () => {
    clearTimeout(timer.current);
    const u = await recRef.current?.stop();
    recRef.current = null;
    if (!alive.current) return;
    if (u) { setUrl(u); setPhase("play"); await both(u); }
    setPhase("idle");
  };
  const both = async (u: string) => { setPhase("play"); await speak(text, lang, { rate }); await playUrl(u); setPhase("idle"); };
  const go = async () => {
    setErr("");
    try {
      setPhase("listen");
      await speak(text, lang, { rate });
      if (!alive.current) return;
      const r = await record();
      if (!alive.current) { void r.stop(); return; }
      recRef.current = r;
      setPhase("rec");
      timer.current = setTimeout(() => void stopRec(), Math.min(15000, 2500 + text.length * 220));
    } catch {
      setPhase("idle");
      setErr("The microphone isn't available. Allow it for this app in the browser's settings.");
    }
  };
  return (
    <div className="tool-panel" dir="ltr">
      <p className="small muted">Hear the line, then say it the same way: same speed, same melody. Then hear both.</p>
      <div className="btn-row">
        {phase === "rec" ? (
          <button type="button" className="btn primary sm rec" onClick={() => void stopRec()}><span className="rec-dot" /> Recording… tap when done</button>
        ) : (
          <button type="button" className="btn primary sm" disabled={phase !== "idle"} onClick={() => void go()}>{phase === "listen" ? "Listen…" : phase === "play" ? "Playing both…" : url ? "Try again" : "Start"}</button>
        )}
        {url && phase === "idle" && <button type="button" className="btn sm" onClick={() => void both(url)}>Hear both</button>}
        {url && phase === "idle" && <button type="button" className="btn ghost sm" onClick={() => void playUrl(url)}>Just mine</button>}
      </div>
      {err && <p className="form-error">{err}</p>}
    </div>
  );
}

// ── dictation ─────────────────────────────────────────────────

function Dictation({ text, alt, lang, rate }: { text: string; alt: string; lang: Lang; rate: number }) {
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<null | { verdict: string; score: number }>(null);
  const score = () => {
    const input = lang === "ja" && /[a-z]/i.test(typed) ? toKana(typed, { final: true }) : typed;
    const f = (x: string) => foldAccents(lang, fold(lang, x)); // accents don't count
    const a = f(input);
    const v = check(lang, input, [text, alt]);
    setResult({ verdict: v, score: Math.max(likeness(a, f(text)), likeness(a, f(alt))) });
  };
  return (
    <div className="tool-panel" dir="ltr">
      <p className="small muted">Listen and type what you hear{lang === "ja" ? " (romaji turns into kana)" : ""}. Play it as often as you like.</p>
      <form className="row-between" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) score(); }}>
        <button type="button" className="icon-btn" aria-label="Play" onClick={() => void speak(text, lang, { rate })}><IconPlay /></button>
        <input className="text-input grow" lang={LANG[lang].bcp} dir="auto" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={typed} onChange={(e) => { setTyped(e.target.value); setResult(null); }} />
        <button type="submit" className="btn sm" disabled={!typed.trim()}>Check <Key k="↵" /></button>
      </form>
      {result && (
        <p className={`verdict ${result.verdict}`}>
          {result.verdict === "right" ? "Exactly right." : `${Math.round(result.score * 100)}% of it.`} <span className="muted">The line: </span>
          <span className={`lx-${lang}`} lang={LANG[lang].bcp} dir={LANG[lang].dir}>{text}</span>
        </p>
      )}
    </div>
  );
}
