/* Build-up sessions (#build, #build/<session id>): audio lessons in the Michel Thomas style (PLAN.md §7d). The player
   says an English sentence, leaves time to say it in the language, then plays the answer; misses come back a few
   steps later and become "Say it" cards (src/state/build.ts). Hands-free mode goes on by itself and keeps the screen on. */
import { useEffect, useRef, useState } from "react";
import { IconBack, IconMic, IconNext, IconPause, IconPlay, IconSparkle, IconSpeaker } from "../components/Icons";
import { NoteText, PieceList, partSpoken } from "../components/BuildNote";
import { Term, useDisplay } from "../components/Lx";
import { Key, Seg, Switch, useLocalState } from "../components/ui";
import { topicById, topicsFor } from "../data/grammar";
import { spokenMatch, type Spoken } from "../lib/check";
import { keepAwake, useJob } from "../lib/jobs";
import { getPushConfig } from "../lib/push";
import { startBuildJob, useServerJob, useServerOn } from "../state/serverJobs";
import { isGo, useKeys } from "../lib/keys";
import { LANG } from "../lib/langs";
import { canListen, listen, type Listening } from "../lib/listen";
import { hasClaude } from "../lib/prefs";
import { go, href } from "../lib/route";
import type { Voiced } from "../lib/cloudTts";
import { prefetchSpeech, speak, speakEnglish, stopSpeaking } from "../lib/speech";
import { showToast } from "../lib/toast";
import {
  buildsOf, currentBuild, englishSpoken, hasBuild, sessionReadings, missStep, nextBuildN, noteParts, removeBuild, restartBuild, saveBuild, setBuildAt, stepAnswers, thinkSeconds,
} from "../state/build";
import { logTime } from "../state/actions";
import { getState, useAppState } from "../state/store";
import type { Build as Session, BuildStep, Lang } from "../types";

export function Build({ lang, sub }: { lang: Lang; sub?: string }) {
  if (!hasBuild(lang)) return <NotYet lang={lang} />;
  if (sub) return <SessionPage lang={lang} id={sub} />;
  return <Overview lang={lang} />;
}

const Back = ({ to }: { to?: string }) => <a className="back" href={to ?? href("talk")}><IconBack /> {to ? "Build-up" : "Talk"}</a>;

function NotYet({ lang }: { lang: Lang }) {
  return (
    <>
      <Back />
      <div className="page-head">
        <span className="eyebrow">{LANG[lang].name}</span>
        <h1 className="display">Build-up</h1>
        <p className="muted">Build-up sessions are there for Greek, Arabic, Polish, Japanese and Portuguese so far.</p>
      </div>
    </>
  );
}

// ── the session list ──────────────────────────────────────────

const CUT_OFF = "The last try was cut off: the app was closed or reloaded while Claude was still writing. It takes a minute or two; keep the app open on this page until the session appears (or set up the jobs server in Settings → Claude, so it goes on with the app closed).";

/** Writing the next session (from the list, or from the end of a session): on the jobs server when it's set up on
    this device (it goes on with the app closed: src/state/serverJobs.ts), else here in the page. */
function useWriteNext(lang: Lang) {
  const job = useJob(`build:${lang}`, CUT_OFF);
  const server = useServerJob(`build:${lang}`);
  const on = useServerOn();
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState("");
  const write = (wish: string, open: boolean) => {
    setSendErr(""); job.setErr("");
    if (on) {
      setSending(true);
      startBuildJob(lang, wish)
        .then((n) => showToast(`Claude is writing session ${n} on the server: you can close the app`))
        .catch((e) => setSendErr(`The next session wasn't started: ${(e as Error).message}`))
        .finally(() => setSending(false));
      return;
    }
    job.start(async () => {
      const claude = await import("../lib/claude");
      const st = getState();
      const n = nextBuildN(st, lang);
      const r = await claude.writeBuild(lang, {
        level: st.settings.lang[lang].level, known: claude.knownList(st, lang, 300), n,
        before: buildsOf(st, lang).map((b) => ({ n: b.n, title: b.title, pieces: b.pieces })), wish, topics: topicsFor(lang),
      });
      const id = saveBuild(lang, n, r, wish, "claude-opus-5-5");
      showToast(`Session ${n} is ready: ${r.title}`);
      if (open) go("build", id);
    }, (msg) => `The next session wasn't written: ${msg}`);
  };
  const busy = job.busy || sending || !!server.running;
  /** what to say while it's written */
  const note = !busy ? "" : server.running
    ? (server.here ? `Written on your jobs server: you can close the app or switch apps.${getPushConfig()?.device ? " You'll get a notification when it's ready." : " It's here when you come back."}` : "Being written on your jobs server (started on another device). It shows here once a device with the jobs server set up has collected it.")
    : "Keep the app open: closing it or switching apps stops the writing. It opens when it's ready.";
  return { busy, err: sendErr || job.err || server.error, note, write };
}

function Overview({ lang }: { lang: Lang }) {
  const s = useAppState();
  const list = buildsOf(s, lang);
  const cur = currentBuild(s, lang);
  const n = nextBuildN(s, lang);
  const [wish, setWish] = useState("");
  const job = useWriteNext(lang);

  return (
    <>
      <Back />
      <div className="page-head">
        <span className="eyebrow">{LANG[lang].name}</span>
        <h1 className="display">Build-up</h1>
        <p className="muted">Audio sessions that build the language with you one small piece at a time. You hear an English sentence, say it out loud in {LANG[lang].name}, then hear how it's said. Nothing to memorise: each sentence uses only what came before.</p>
      </div>

      {cur && (
        <a className="card link-card build-next" href={href("build", cur.id)}>
          <span className="set-mark"><IconPlay /></span>
          <span className="link-card-main"><b>{cur.at ? "Go on with" : "Start"} session {cur.n}</b><span className="muted small">{cur.title}{cur.at ? ` · step ${cur.at + 1} of ${cur.steps.length}` : ` · ${cur.steps.length} steps`}</span></span>
          <IconNext className="chev" />
        </a>
      )}

      {list.length > 0 && (
        <section className="grammar-level">
          <h2 className="eyebrow">Sessions</h2>
          <ul className="tile-list">
            {list.map((b) => (
              <li key={b.id}>
                <a className="card link-card" href={href("build", b.id)}>
                  <span className="link-card-main">
                    <b>{b.n} · {b.title}</b>
                    <span className="muted small">{b.pieces.slice(0, 4).join(" · ")}{b.pieces.length > 4 ? " …" : ""}</span>
                    <span className="small grammar-meta">
                      {b.doneAt ? <span className="tag accent">Done</span> : b.at ? <span className="tag">Step {b.at + 1} of {b.steps.length}</span> : <span className="muted">{b.steps.length} steps</span>}
                      {b.missed.length > 0 && <span className="muted">{b.missed.length} to say again</span>}
                    </span>
                    {!b.doneAt && b.at > 0 && <span className="meter"><span style={{ width: `${(100 * b.at) / b.steps.length}%` }} /></span>}
                  </span>
                  <IconNext className="chev" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>{list.length ? `Session ${n}` : "The first session"}</h2>
        {hasClaude() ? (
          <>
            <p className="muted small">{list.length
              ? "Claude Opus writes the next session for your level: it carries on from the pieces the earlier sessions brought in and keeps bringing them back."
              : "Claude Opus writes the first session for your level, from the words you already know. Each later one builds on the ones before."}
            </p>
            <label className="field">
              <span className="field-label">Anything it should include? <span className="muted">(optional)</span></span>
              <input className="text-input" value={wish} onChange={(e) => setWish(e.target.value)} placeholder="e.g. ordering food, talking about the past" />
            </label>
            {job.err && <p className="form-error" role="alert">{job.err}</p>}
            <button type="button" className="btn primary" disabled={job.busy} onClick={() => { job.write(wish, true); setWish(""); }}>
              <IconSparkle /> {job.busy ? "Writing the session… (a minute or two)" : `Write session ${n}`}
            </button>
            {job.note && <p className="muted small">{job.note}</p>}
          </>
        ) : (
          <p className="muted">Sessions are written by Claude. Add your Claude API key in Settings → Claude to turn this on.</p>
        )}
      </section>
    </>
  );
}

// ── a session ─────────────────────────────────────────────────

/** teach: the note is playing; taught: it has played and waits for "Try it" (not in hands-free). */
type Phase = "start" | "teach" | "taught" | "speaking" | "think" | "listening" | "shown" | "paused" | "end";
type Pace = "short" | "normal" | "long";

/** A step's answer as spoken: Japanese from its kana, so kanji aren't misread. */
const spokenAnswer = (lang: Lang, st: BuildStep) => (lang === "ja" && st.reading ? st.reading : st.answer);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Everything a step says, in order (to fetch Google clips ahead: a note is many short pieces). */
const stepSpeech = (lang: Lang, st: BuildStep): { text: string; lang: Voiced }[] => [
  ...noteParts(lang, st.note).flatMap((p): { text: string; lang: Voiced }[] => (p.kind === "en" && /\p{L}/u.test(p.text) ? [{ text: p.text, lang: "en" }] : p.kind === "x" ? [{ text: partSpoken(lang, p), lang }] : [])),
  { text: englishSpoken(lang, st.en), lang: "en" }, { text: spokenAnswer(lang, st), lang },
];

/** Say a note: the English in the English voice, the language's words in its own voice, Hebrew left out.
    Resolves with how many of the language's words it said (hands-free leaves time to say them after it). */
async function sayNote(lang: Lang, note: string, alive: () => boolean): Promise<number> {
  let said = 0;
  for (const p of noteParts(lang, note)) {
    if (!alive()) return said;
    if (p.kind === "en" && /\p{L}/u.test(p.text)) await speakEnglish(p.text);
    else if (p.kind === "x") { await wait(150); if (!alive()) return said; await speak(partSpoken(lang, p), lang); said++; await wait(300); }
  }
  return said;
}
/** A step's time counts as talking time, at most this much (a step left open doesn't count for hours). */
const STEP_CAP_S = 90;

function SessionPage({ lang, id }: { lang: Lang; id: string }) {
  const s = useAppState();
  const b = s.builds.find((x) => x.id === id && !x.deletedAt);
  if (!b) {
    return (
      <>
        <Back to={href("build")} />
        <section className="card"><p className="muted">This session isn't here (it was removed, or hasn't synced to this device yet).</p></section>
      </>
    );
  }
  return <Player key={b.id} lang={lang} b={b} />;
}

function Player({ lang, b }: { lang: Lang; b: Session }) {
  const d = useDisplay(lang);
  const [handsFree, setHandsFree] = useLocalState("build.handsFree", false);
  const [pace, setPace] = useLocalState<Pace>("build.pace", "normal");
  // the steps of this go: from where I stopped; misses are put back in a few steps later (once each)
  const [order, setOrder] = useState<number[]>(() => b.steps.map((_, i) => i).slice(b.at));
  const [pos, setPos] = useState(0);
  const [phase, setPhase] = useState<Phase>("start");
  const [heard, setHeard] = useState("");
  const [verdict, setVerdict] = useState<Spoken | null>(null);
  const [got, setGot] = useState(0);
  const startAt = useRef(b.at); // steps before this were done in an earlier go
  const run = useRef(0); // bumped to cancel whatever is playing or waiting
  const rec = useRef<Listening | null>(null);
  const putBack = useRef(new Set<number>()); // steps missed in this go (put back once)
  const stepStart = useRef(0);
  const live = useRef({ order, pos, handsFree, pace });
  live.current = { order, pos, handsFree, pace };
  const next = useWriteNext(lang);

  const i = order[pos];
  const st = b.steps[i] as BuildStep | undefined;

  const cancel = () => { run.current++; stopSpeaking(); rec.current?.stop(); rec.current = null; };
  const logStep = () => {
    if (!stepStart.current) return;
    logTime(lang, "talkSec", Math.min(STEP_CAP_S, (Date.now() - stepStart.current) / 1000));
    stepStart.current = 0;
  };
  useEffect(() => () => { run.current++; stopSpeaking(); rec.current?.stop(); logStep(); }, []);

  // hands-free keeps the screen on while it plays (a locked phone stops the speech)
  const playing = handsFree && phase !== "start" && phase !== "paused" && phase !== "end";
  useEffect(() => {
    if (!playing) return;
    let release = () => {};
    let gone = false;
    const take = () => void keepAwake().then((r) => { if (gone) r(); else { release(); release = r; } });
    take();
    const onVis = () => { if (document.visibilityState === "visible") take(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { gone = true; release(); document.removeEventListener("visibilitychange", onVis); };
  }, [playing]);

  /** Play step k of this go: the note first (it teaches the new piece; then "Try it", or in hands-free a pause to
      say the new words), the English, then time to say it (hands-free: then the answer by itself).
      `withNote` false: straight to the prompt. A step that comes back after a miss skips its note. */
  const play = async (k: number, withNote = true) => {
    cancel();
    const mine = run.current;
    const { order: o } = live.current;
    const step = b.steps[o[k]];
    if (!step) return;
    setPos(k); setHeard(""); setVerdict(null);
    if (!stepStart.current) stepStart.current = Date.now();
    const after = b.steps[o[k + 1]];
    void prefetchSpeech([...stepSpeech(lang, step), ...(after ? stepSpeech(lang, after) : [])]);
    if (withNote && step.note && o.indexOf(o[k]) === k) {
      setPhase("teach");
      const words = await sayNote(lang, step.note, () => mine === run.current);
      if (mine !== run.current) return;
      if (!live.current.handsFree) { setPhase("taught"); return; }
      await wait(1200 + 1500 * Math.min(words, 3));
      if (mine !== run.current) return;
      if (!live.current.handsFree) { setPhase("taught"); return; }
    }
    setPhase("speaking");
    await speakEnglish(englishSpoken(lang, step.en));
    if (mine !== run.current) return;
    setPhase("think");
    if (!live.current.handsFree) return;
    await wait(thinkSeconds(step, live.current.pace) * 1000);
    if (mine !== run.current || !live.current.handsFree) return;
    void show(k, mine);
  };

  /** The answer: shown and played (hands-free: twice, then on to the next step). */
  const show = async (k: number, mine = run.current) => {
    const step = b.steps[live.current.order[k]];
    if (!step) return;
    setPhase("shown");
    await speak(spokenAnswer(lang, step), lang);
    if (mine !== run.current || !live.current.handsFree) return;
    await wait(700);
    if (mine !== run.current) return;
    await speak(spokenAnswer(lang, step), lang);
    if (mine !== run.current) return;
    await wait(1200);
    if (mine !== run.current) return;
    advance(k, null);
  };

  /** On from step k: `ok` true / false when graded (hands-free leaves it ungraded). */
  const advance = (k: number, ok: boolean | null) => {
    logStep();
    const o = live.current.order;
    const idx = o[k];
    const repeat = o.indexOf(idx) < k;
    let nextOrder = o;
    if (ok === false) {
      if (missStep(b.id, idx) && !putBack.current.size) showToast("Missed ones come back in your reviews");
      if (!putBack.current.has(idx)) {
        putBack.current.add(idx);
        nextOrder = [...o];
        nextOrder.splice(Math.min(o.length, k + 4), 0, idx);
        setOrder(nextOrder); live.current.order = nextOrder;
      }
    }
    if (ok && !repeat) setGot((x) => x + 1);
    if (k + 1 >= nextOrder.length) {
      setBuildAt(b.id, b.steps.length);
      cancel(); setPhase("end");
      return;
    }
    // next time, go on past the furthest step reached
    setBuildAt(b.id, Math.min(b.steps.length - 1, Math.max(...nextOrder.slice(0, k + 1)) + 1));
    void play(k + 1);
  };

  const sayIt = () => {
    if (!st) return;
    cancel();
    const mine = run.current;
    setHeard(""); setPhase("listening");
    try {
      const r = listen(lang, setHeard);
      rec.current = r;
      void r.done.then((text) => {
        if (mine !== run.current) return;
        rec.current = null;
        setHeard(text);
        setVerdict(text.trim() ? spokenMatch(lang, text, stepAnswers(st)) : null);
        void show(pos);
      }, (e: Error) => { rec.current = null; showToast(e.message); setPhase("think"); });
    } catch (e) { showToast((e as Error).message); setPhase("think"); }
  };

  const pause = () => { cancel(); logStep(); setPhase("paused"); };
  const again = () => {
    restartBuild(b.id); putBack.current.clear(); startAt.current = 0; setGot(0);
    const o = b.steps.map((_, x) => x);
    setOrder(o); live.current.order = o;
    void play(0);
  };

  // Keys: Enter / Space starts, goes from a note to its prompt ("Try it"), shows the answer, takes it (Got it, or
  // Not quite when the mic heard it wrong) and pauses hands-free; 1 / 2 = Got it / Not quite; S = say it into the mic;
  // R = the note again (while it teaches), else the prompt again.
  useKeys((e, typing) => {
    if (typing || !st || phase === "end") return;
    const k = e.key.toLowerCase();
    if (phase === "start") { if (isGo(e)) { void play(0); return true; } return; }
    if (phase === "paused") { if (isGo(e)) { void play(pos); return true; } return; }
    if (handsFree) { if (isGo(e)) { pause(); return true; } return; }
    if (phase === "teach" || phase === "taught") {
      if (isGo(e)) { void play(pos, false); return true; }
      if (k === "r") { void play(pos); return true; }
      return;
    }
    if (phase === "listening") { if (isGo(e)) { rec.current?.stop(); return true; } return; }
    if (phase === "shown") {
      if (k === "1") { advance(pos, true); return true; }
      if (k === "2") { advance(pos, false); return true; }
      if (isGo(e)) { advance(pos, !(verdict && verdict !== "right")); return true; }
      if (k === "r") { void speak(spokenAnswer(lang, st), lang); return true; }
      return;
    }
    if (isGo(e)) { cancel(); void show(pos); return true; }
    if (k === "s" && canListen()) { sayIt(); return true; }
    if (k === "r") { void play(pos, false); return true; }
  });

  const head = (
    <div className="page-head">
      <span className="eyebrow">{LANG[lang].name} · build-up session {b.n}</span>
      <h1 className="display">{b.title}</h1>
    </div>
  );

  if (phase === "end" || !st) {
    const nextN = nextBuildN(getState(), lang);
    return (
      <>
        <Back to={href("build")} />
        {head}
        <section className="card review-done">
          <h2>Session done</h2>
          <p className="muted">
            {got + putBack.current.size > 0 ? `${got} of ${new Set(order).size} right the first time. ` : ""}
            {putBack.current.size > 0 ? `${putBack.current.size} sentence${putBack.current.size === 1 ? "" : "s"} to say again in your daily reviews.` : ""}
          </p>
          {next.err && <p className="form-error" role="alert">{next.err}</p>}
          <div className="btn-row">
            {hasClaude() && <button type="button" className="btn primary" disabled={next.busy} onClick={() => next.write("", true)}><IconSparkle /> {next.busy ? "Writing session " + nextN + "…" : `Write session ${nextN}`}</button>}
            <button type="button" className="btn" onClick={again}>Again from the start</button>
            <a className="btn ghost" href={href("build")}>All sessions</a>
          </div>
          {next.note && <p className="muted small">{next.note}</p>}
        </section>
      </>
    );
  }

  const done = Math.min(b.steps.length - 1, startAt.current + new Set(order.slice(0, pos)).size - (order.indexOf(i) < pos ? 1 : 0));
  const topics = b.topics.map((t) => topicById(lang, t)).filter(Boolean);
  const shown = phase === "shown";
  const teaching = phase === "teach" || phase === "taught";
  const isAgain = order.indexOf(i) < pos;

  return (
    <>
      <Back to={href("build")} />
      {head}

      <section className="card build-step" aria-live="polite">
        <div className="row-between">
          <span className="eyebrow">Step {done + 1} of {b.steps.length}{isAgain ? " · again" : ""}</span>
          {st.fresh && <span className="tag accent" lang={LANG[lang].bcp} dir="auto">New: {st.fresh}</span>}
        </div>
        <span className="meter"><span style={{ width: `${(100 * done) / b.steps.length}%` }} /></span>

        {phase === "start" ? (
          <div className="build-start">
            <p>{b.at ? `Carry on from step ${b.at + 1}.` : "Find a quiet moment where you can talk out loud."} Each new piece is taught first: hear it, say it after the voice. Then you build sentences with it: listen to the English, <b>say it out loud</b> in {LANG[lang].name}, then hear the answer.</p>
            <button type="button" className="btn primary big" onClick={() => void play(0)}><IconPlay /> {b.at ? "Go on" : "Start"} <Key k="↵" /></button>
          </div>
        ) : (
          <>
            {teaching ? (
              <NoteText lang={lang} note={st.note} d={d} className="build-teach" />
            ) : (
              <>
                {st.note && !isAgain && <NoteText lang={lang} note={st.note} d={d} className="build-note" />}
                <p className="build-en">{st.en}</p>
              </>
            )}
            {phase === "taught" && <p className="build-think">Say the new words after the voice (tap one to hear it again), then try it.</p>}

            {(phase === "think" || phase === "listening") && (
              <p className="build-think">{phase === "listening" ? <><span className="rec-dot" /> Listening… {heard && <span lang={LANG[lang].bcp} dir="auto">{heard}</span>}</> : handsFree ? "Say it out loud…" : "Say it out loud, then check."}</p>
            )}

            {shown && (
              <div className="build-answer">
                {heard && (
                  <p className={`verdict ${verdict === "right" ? "right" : verdict === "close" ? "almost" : "wrong"}`}>
                    {verdict === "right" ? "That's it" : verdict === "close" ? "Close" : "Heard"}: <span lang={LANG[lang].bcp} dir="auto">{heard}</span>
                  </p>
                )}
                <div className="row-head">
                  <div>
                    <Term lang={lang} text={st.answer} reading={lang === "ja" ? st.reading : undefined} d={d} className="build-target" />
                    {st.reading && st.reading !== st.answer && <span className="muted build-reading" dir="ltr" lang={lang === "ja" ? "ja" : undefined}>{st.reading}</span>}
                  </div>
                  <button type="button" className="icon-btn" aria-label="Hear it again" onClick={() => void speak(spokenAnswer(lang, st), lang)}><IconSpeaker /></button>
                </div>
                {st.alts.length > 0 && <p className="muted small">Also right: <span lang={LANG[lang].bcp} dir="auto">{st.alts.join(" · ")}</span></p>}
              </div>
            )}
          </>
        )}

        {phase !== "start" && (
          <div className="build-actions">
            {phase === "paused" ? (
              <button type="button" className="btn primary" onClick={() => void play(pos)}><IconPlay /> Go on <Key k="↵" /></button>
            ) : handsFree ? (
              <button type="button" className="btn" onClick={pause}><IconPause /> Pause <Key k="↵" /></button>
            ) : teaching ? (
              <button type="button" className="btn primary" onClick={() => void play(pos, false)}>Try it <IconNext /> <Key k="↵" /></button>
            ) : shown ? (
              <>
                <button type="button" className={`btn${verdict === "right" ? " primary" : ""}`} onClick={() => advance(pos, true)}>Got it <Key k="1" /></button>
                <button type="button" className={`btn${verdict && verdict !== "right" ? " primary" : ""}`} onClick={() => advance(pos, false)}>Not quite <Key k="2" /></button>
              </>
            ) : (
              <>
                <button type="button" className="btn primary" disabled={phase === "listening"} onClick={() => { cancel(); void show(pos); }}>Show answer <Key k="↵" /></button>
                {canListen() && (
                  <button type="button" className={`btn${phase === "listening" ? " on" : ""}`} onClick={() => (phase === "listening" ? rec.current?.stop() : sayIt())}>
                    <IconMic /> {phase === "listening" ? <>Done <Key k="↵" /></> : <>Say it <Key k="S" /></>}
                  </button>
                )}
              </>
            )}
            {phase !== "paused" && (teaching
              ? <button type="button" className="text-btn" onClick={() => void play(pos)}>Hear it again <Key k="R" /></button>
              : <button type="button" className="text-btn" onClick={() => void play(pos, false)}>Repeat <Key k="R" /></button>)}
          </div>
        )}
      </section>

      <section className="card build-settings">
        <label className="switch-row">
          <Switch on={handsFree} onChange={(on) => {
            setHandsFree(on); live.current.handsFree = on;
            if (on && (phase === "think" || phase === "taught")) void play(pos, false);
            if (on && phase === "shown") advance(pos, null);
          }} label="Hands-free" />
          <span className="switch-text"><span>Hands-free</span><span className="muted small">Goes on by itself and keeps the screen on</span></span>
        </label>
        {handsFree && (
          <div className="row-between">
            <span className="muted small">Time to say it</span>
            <Seg label="Time to say it" value={pace} onChange={(v) => { setPace(v); live.current.pace = v; }} options={[{ id: "short", label: "Short" }, { id: "normal", label: "Normal" }, { id: "long", label: "Long" }]} />
          </div>
        )}
      </section>

      <details className="card build-about">
        <summary>What this session brings in</summary>
        <PieceList lang={lang} pieces={b.pieces} d={d} readings={lang === "ja" ? sessionReadings(b) : undefined} />
        {topics.length > 0 && (
          <p className="small">Grammar: {topics.map((t, k) => <span key={t!.id}>{k > 0 && " · "}<a className="link" href={href("grammar", t!.id)}>{t!.title}</a></span>)}</p>
        )}
        <div className="row-between">
          <span className="muted small">Written by Claude Opus 5.5, {b.writtenOn}{b.wish ? ` · asked for: ${b.wish}` : ""}</span>
          <button type="button" className="text-btn" onClick={() => { removeBuild(b.id); go("build"); }}>Remove</button>
        </div>
      </details>
    </>
  );
}
