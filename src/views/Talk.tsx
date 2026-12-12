/* Talk: role-play conversations with Claude, with quiet corrections, voice in and out, and a review at the end. */
import { useEffect, useRef, useState } from "react";
import { IconBack, IconMic, IconNext, IconPause, IconPlay, IconPlus, IconSpeaker, IconStop, IconTalk } from "../components/Icons";
import { Line, useDisplay } from "../components/Lx";
import { Key, useLocalState } from "../components/ui";
import { finePointer, useKeys, type KeyHandler } from "../lib/keys";
import { WordPop } from "../components/WordPop";
import { ago } from "../lib/dates";
import { LANG, wordKey } from "../lib/langs";
import { canListen, listen, type Listening } from "../lib/listen";
import { hasClaude } from "../lib/prefs";
import { toKana } from "../lib/romaji";
import { go, href } from "../lib/route";
import { keepAwake } from "../lib/jobs";
import { speak, speakEnglish, stopSpeaking } from "../lib/speech";
import { showToast } from "../lib/toast";
import { sentenceText } from "../lib/tokens";
import { addSuggested, addTurn, isLearning, live, logTime, newChat, practiseSaying, removeChat, setChatReview } from "../state/actions";
import { spokenMatch, type Spoken } from "../lib/check";
import { topicById, topicsFor } from "../data/grammar";
import { getState, useAppState } from "../state/store";
import { BuildLink } from "../components/BuildLink";
import type { Chat, Lang, Sentence, Token, Turn } from "../types";

const COMMON = [
  "You're my new neighbour. We meet on the stairs and introduce ourselves.",
  "I'm ordering at a café; you're the waiter.",
  "I'm lost and ask you, a passer-by, the way to the train station.",
  "We're friends talking about what we did today.",
  "We're planning the weekend together.",
  "I'm buying fruit and vegetables at your market stall.",
  "I'm checking in at your hotel.",
  "I'm at the doctor's: I have a headache and a cough.",
];
const SPECIAL: Record<Lang, string[]> = {
  ja: ["I'm paying at a konbini (convenience store); you're the clerk.", "You're a Japanese friend asking about my hobbies."],
  pl: ["I'm buying a train ticket from Warsaw to Kraków at the station.", "You're my Polish friend's grandmother, offering me food."],
  ar: ["I'm haggling over a scarf at your stall in the souq.", "You're a taxi driver; I tell you where to go."],
  el: ["I'm ordering lunch at your taverna on an island; you're the waiter.", "You run a periptero (street kiosk) in Athens; I'm buying a few things and asking the way."],
  es: ["Argue with me about whether working from home is better; take the other side and push back.", "I'm telling you about the last book I read; you're a friend who asks follow-up questions and gives your own opinion.", "You're interviewing me for a job at a company in Madrid.", "We're catching up over coffee after a year without seeing each other; talk like old friends."],
  fr: ["Argue with me about whether Paris is still worth living in; take the other side and push back.", "We've just seen a film together; you're a friend who loved it and I didn't.", "You're my landlord in Lyon and I'm complaining about the heating that still doesn't work.", "We're catching up over an apéro after a year without seeing each other; talk like old friends."],
  it: ["Argue with me about which region of Italy has the best food; defend yours.", "I'm telling you about the last book I read; you're a friend who asks follow-up questions and gives your own opinion.", "You're interviewing me for a job at a design studio in Milan.", "We're catching up over an aperitivo after a year without seeing each other; talk like old friends."],
  de: ["I'm at your bakery in Berlin, ordering for a breakfast with friends; you're the busy baker.", "You're my flatmate in a WG; we're sorting out the cleaning rota and a few complaints.", "You're a clerk at the Bürgeramt; I'm registering my new address and don't have every document.", "You're a colleague asking about my weekend plans over lunch in the canteen."],
  nl: ["We're at a Friday borrel with colleagues in Amsterdam; you're a colleague I don't know well yet.", "I'm renting a bike from your shop in Utrecht and asking for a route along the canals.", "You're the GP's assistant on the phone; I need an appointment this week.", "You're my housemate; we're planning a dinner party and who brings what."],
  ru: ["I'm buying a ticket for the metro in Moscow; you're at the ticket window.", "You're my Russian friend's mother; I've come for tea and you ask about me."],
  pt: ["I'm ordering a bica and a pastel de nata at your pastelaria in Lisbon.", "You're my neighbour in Porto, asking how I'm settling in."],
};

export function Talk({ lang, sub }: { lang: Lang; sub?: string }) {
  if (sub) return <ChatView id={sub} lang={lang} />;
  return <Scenes lang={lang} />;
}

function Scenes({ lang }: { lang: Lang }) {
  const s = useAppState();
  const [custom, setCustom] = useState("");
  const chats = live(s.chats).filter((c) => c.lang === lang).sort((a, b) => b.updatedAt - a.updatedAt);
  const start = (scenario: string) => go("talk", newChat(lang, scenario));
  return (
    <>
      <div className="page-head">
        <span className="eyebrow">{LANG[lang].name}</span>
        <h1 className="display">Talk</h1>
        <p className="muted">A short conversation at your level. Claude plays the other person, keeps it simple, and quietly corrects your lines.</p>
      </div>
      <BuildLink lang={lang} />
      {!hasClaude() && <div className="card note-card"><p>Conversations need Claude. Add your API key in Settings → Claude.</p></div>}
      {chats.length > 0 && (
        <section className="text-group">
          <h2 className="group-h">Recent</h2>
          <ul className="tile-list">
            {chats.slice(0, 6).map((c) => (
              <li key={c.id}>
                <a className="card link-card" href={href("talk", c.id)}>
                  <span className="link-card-main"><b>{c.scenario}</b><span className="muted small">{c.turns.filter((t) => t.who === "me").length} of your lines · {ago(c.updatedAt)}{c.review ? " · reviewed" : ""}</span></span>
                  <IconNext className="chev" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="text-group">
        <h2 className="group-h">Start a conversation</h2>
        <ul className="tile-list">
          {[...SPECIAL[lang], ...COMMON].map((sc) => (
            <li key={sc}><button type="button" className="card link-card scene" disabled={!hasClaude()} onClick={() => start(sc)}><IconTalk className="chev" /><span className="link-card-main">{sc}</span></button></li>
          ))}
        </ul>
        <form className="card scene-own" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) start(custom.trim()); }}>
          <label className="field"><span className="field-label">Or your own scene</span>
            <input className="text-input" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. You're a colleague; we chat at lunch about food" />
          </label>
          <button type="submit" className="btn primary sm" disabled={!custom.trim() || !hasClaude()}><IconPlus /> Start</button>
        </form>
      </section>
    </>
  );
}

const linesOf = (c: Chat) => c.turns.map((t) => ({ who: t.who, text: t.text, ...(t.spoken ? { spoken: true, alts: t.heardAs } : {}) }));
/** My line as said: the recogniser's text, marked spoken, with its other guesses. */
const saidTurn = (text: string, alts: string[]): Turn => ({ who: "me", text, spoken: true, ...(alts.length ? { heardAs: alts } : {}), at: Date.now() });

/** Hands-free: where the loop is. "still" = paused after two silent turns. */
type HF = "paused" | "speaking" | "listening" | "thinking" | "tap" | "still";
const ACTIVE: HF[] = ["speaking", "listening", "thinking"];
/** A line that only says stop or pause (in English or the language) pauses hands-free instead of being sent. */
const STOP = /^(stop|stopp|pause|pausa|basta|para|pare|arrête|arrêtez|halt|stój|przestań|стоп|пауза|στοπ|σταμάτα|ストップ|止めて|توقف)[.!。]*$/i;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function ChatView({ id, lang }: { id: string; lang: Lang }) {
  const s = useAppState();
  const d = useDisplay(lang);
  const chat = s.chats.find((c) => c.id === id && !c.deletedAt);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [voice, setVoice] = useLocalState("talk.voice", true);
  const [hearing, setHearing] = useState<Listening | null>(null);
  const [pop, setPop] = useState<{ tok: Token; s: Sentence } | null>(null);
  const [shownTr, setShownTr] = useState<Set<number>>(new Set());
  const [reviewing, setReviewing] = useState(false);
  const [handsFree, setHandsFree] = useLocalState("talk.handsFree", false);
  const [readFix, setReadFix] = useLocalState("talk.readFix", true);
  const [hf, setHf] = useState<HF>("paused");
  const hfNow = useRef<HF>(hf);
  hfNow.current = hf;
  const run = useRef(0); // bumped to stop the hands-free loop
  const rec = useRef<Listening | null>(null);
  const tapMode = useRef(false); // the browser wouldn't open the mic by itself (iPhone): a tap each turn
  const tapWait = useRef<((h: Listening | null) => void) | null>(null);
  const opts = useRef({ readFix });
  opts.current.readFix = readFix;
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const opened = useRef(false);
  const onKey = useRef<KeyHandler>(() => {});
  useKeys((e, typing) => onKey.current(e, typing));
  // On the Mac the line box has the cursor: on opening, and again when Claude has answered (never on the phone:
  // it would pop up the keyboard over the reply).
  useEffect(() => { if (!busy && !pop && finePointer()) inputRef.current?.focus({ preventScroll: true }); }, [busy, pop, handsFree]);
  useTalkTime(lang);
  useEffect(() => () => { stopSpeaking(); hearing?.stop(); }, [hearing]);
  useEffect(() => () => { run.current++; rec.current?.stop(); tapWait.current?.(null); }, []);
  // a hidden page can't listen or speak: pause
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "hidden" && (ACTIVE.includes(hfNow.current) || hfNow.current === "tap")) halt("paused"); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [chat?.turns.length, busy]);

  /** Claude's next line; spoken when `say`. False when it failed (the error is shown). */
  const partner = async (c: Chat, say = voice): Promise<boolean> => {
    setBusy(true); setErr("");
    try {
      const st = getState();
      const claude = await import("../lib/claude");
      const r = await claude.chatTurn(lang, { level: st.settings.lang[lang].level, known: claude.knownList(st, lang, 400), scenario: c.scenario, lines: linesOf(c), topics: topicsFor(lang) });
      const t: Turn = { who: "them", text: sentenceText(r.reply), tokens: r.reply.tokens, tr: r.reply.tr, at: Date.now() };
      addTurn(c.id, t, { fix: r.fix, heard: r.heard });
      if (say) void speak(t.text, lang);
      return true;
    } catch (e) { setErr((e as Error).message); return false; }
    finally { setBusy(false); }
  };

  // ── hands-free: the reply is spoken, the mic opens, my line is sent, and round again ──

  /** Stop whatever the loop is doing (speaking, listening, waiting for a tap) and show `to`. */
  function halt(to: HF) {
    run.current++;
    stopSpeaking();
    rec.current?.stop(); rec.current = null;
    tapWait.current?.(null); tapWait.current = null;
    setHf(to);
  }

  /** My line, heard (said "" when I said nothing), with the recogniser's other guesses; null when stopped or the mic failed. */
  const hear = async (mine: number): Promise<{ said: string; alts: string[] } | null> => {
    if (!tapMode.current) {
      try {
        const h = listen(lang, setText);
        rec.current = h; setHf("listening");
        const said = (await h.done).trim();
        return { said, alts: h.alts() };
      } catch {
        if (mine !== run.current) return null;
        tapMode.current = true; // opening the mic needs a tap here: from now on, one tap a turn
      }
    }
    const h = await new Promise<Listening | null>((res) => { tapWait.current = res; setHf("tap"); });
    if (!h || mine !== run.current) return null;
    rec.current = h; setHf("listening");
    try { const said = (await h.done).trim(); return { said, alts: h.alts() }; }
    catch (e) { setErr((e as Error).message); return null; }
  };

  /** "Tap to talk": the mic opens inside the tap (the browser's rule), and the loop goes on with it. */
  const tapTalk = () => {
    try {
      const h = listen(lang, setText);
      const w = tapWait.current; tapWait.current = null;
      if (w) w(h); else h.stop();
    } catch (e) { setErr((e as Error).message); }
  };

  const handsFreeLoop = async () => {
    halt("speaking");
    setErr("");
    const mine = run.current;
    const release = await keepAwake();
    let end: HF = "paused", silent = 0, speakIt = true;
    try {
      while (mine === run.current) {
        const c = getState().chats.find((x) => x.id === id && !x.deletedAt);
        if (!c || c.review) break;
        const last = c.turns[c.turns.length - 1];
        if (!last || last.who === "me") {
          setHf("thinking");
          if (!(await partner(c, false))) break;
          speakIt = true;
          continue;
        }
        if (speakIt) {
          setHf("speaking");
          const myLast = c.turns[c.turns.length - 2];
          if (opts.current.readFix && myLast?.who === "me" && myLast.fix) {
            await speakEnglish("Better:");
            if (mine !== run.current) break;
            await speak(myLast.fix.better, lang);
            if (mine !== run.current) break;
            await wait(300);
          }
          await speak(last.text, lang);
          if (mine !== run.current) break;
          await wait(250); // the voice's tail shouldn't reach the mic
          if (mine !== run.current) break;
        }
        const got = await hear(mine);
        rec.current = null;
        if (got === null || mine !== run.current) break;
        const said = got.said;
        if (!said) {
          if (++silent >= 2) { end = "still"; break; }
          speakIt = false; // listen again, without repeating the line
          continue;
        }
        silent = 0;
        setText("");
        if (STOP.test(said)) break;
        addTurn(c.id, saidTurn(said, got.alts));
      }
    } finally {
      release();
      if (mine === run.current) { run.current++; setHf(end); }
    }
  };

  const toggleHandsFree = () => {
    if (handsFree) { halt("paused"); setHandsFree(false); return; }
    hearing?.stop();
    setHandsFree(true);
    void handsFreeLoop();
  };

  // Claude opens the conversation.
  useEffect(() => {
    if (chat && !chat.turns.length && !opened.current && hasClaude()) { opened.current = true; void partner(chat, voice && !handsFree); } // hands-free speaks it on Start
  }, [chat?.id]);

  onKey.current = () => {};
  if (!chat) return (<><a className="back" href={href("talk")}><IconBack /> Talk</a><div className="card"><p className="muted">This conversation was removed.</p></div></>);

  /** Send my line; `alts` when it was said into the mic (then it's marked spoken). */
  const send = async (raw = text, alts?: string[]) => {
    const msg = (lang === "ja" && /^[a-z' -]+$/i.test(raw.trim()) && /[aiueo]/i.test(raw) ? toKana(raw.trim(), { final: true }) : raw).trim();
    if (!msg || busy) return;
    stopSpeaking();
    setText("");
    addTurn(chat.id, alts && msg === raw.trim() ? saidTurn(msg, alts) : { who: "me", text: msg, at: Date.now() });
    await partner(getState().chats.find((c) => c.id === chat.id)!);
  };

  const mic = async () => {
    if (hearing) { hearing.stop(); return; }
    setErr("");
    stopSpeaking();
    try {
      const h = listen(lang, (t) => setText(t));
      setHearing(h);
      const said = await h.done;
      setHearing(null);
      if (said.trim()) await send(said, h.alts());
    } catch (e) { setHearing(null); setErr((e as Error).message); }
  };

  const finish = async () => {
    setReviewing(true); setErr("");
    try {
      const st = getState();
      const claude = await import("../lib/claude");
      const r = await claude.reviewChat(lang, { level: st.settings.lang[lang].level, known: claude.knownList(st, lang, 400), scenario: chat.scenario, lines: linesOf(chat), topics: topicsFor(lang) });
      setChatReview(chat.id, { summary: r.summary, points: r.points.map((p) => ({ said: p.said, better: p.better, why: p.why, ...(p.topic ? { topic: p.topic } : {}) })) });
      const added = addSuggested(lang, [
        ...r.points.filter((p) => p.better.trim()).map((p) => ({ lemma: p.better.trim(), gloss: p.tr, note: p.why, pos: "phrase" })),
        ...r.words.map((w) => ({ lemma: w.lemma, gloss: w.gloss, pos: w.pos, ...(w.reading && lang === "ja" && w.reading !== w.lemma ? { reading: w.reading } : {}), ...(w.translit ? { translit: w.translit } : {}) })),
      ], true);
      if (added) showToast(`${added} phrases and words added to the front of your queue`);
    } catch (e) { setErr((e as Error).message); }
    finally { setReviewing(false); }
  };

  const mine = chat.turns.filter((t) => t.who === "me").length;
  const hfOn = handsFree && !chat.review && canListen();
  const hfActive = ACTIVE.includes(hf);
  /** Claude's last line (P plays it, T translates it). */
  let lastThem = -1;
  chat.turns.forEach((t, i) => { if (t.who === "them") lastThem = i; });
  const toggleTr = (i: number) => setShownTr((x) => { const n = new Set(x); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  /** Space in hands-free: whatever its main button does (Start / Go on, Tap to talk, Done, Pause). */
  const hfSpace = () => {
    if (hf === "tap") tapTalk();
    else if (hf === "listening") rec.current?.stop();
    else if (hfActive) halt("paused");
    else void handsFreeLoop();
  };

  // Keys: Enter or / goes to the line box (Enter there sends, Esc leaves it); M speaks (the mic); P plays and
  // T translates Claude's last line; H turns hands-free on and off; Space in hands-free = its main button.
  onKey.current = (e, typing) => {
    if (typing) {
      if (e.key === "Escape" && e.target === inputRef.current) { inputRef.current?.blur(); return true; }
      return;
    }
    const k = e.key.toLowerCase();
    if (k === "p" && lastThem >= 0) { void speak(chat.turns[lastThem].text, lang); return true; }
    if (k === "t" && lastThem >= 0 && chat.turns[lastThem].tr) { toggleTr(lastThem); return true; }
    if (chat.review) return;
    if (k === "h" && canListen()) { toggleHandsFree(); return true; }
    if (hfOn) { if (e.key === " ") { hfSpace(); return true; } return; }
    if (e.key === "Escape" && hearing) { hearing.stop(); return true; }
    if ((e.key === "Enter" || e.key === "/") && inputRef.current) { inputRef.current.focus(); return true; }
    if (k === "m" && canListen() && !busy) { void mic(); return true; }
  };

  return (
    <div className={`chat${hfOn ? " hf" : ""}`}>
      <div className="row-between">
        <a className="back" href={href("talk")}><IconBack /> Talk</a>
        <div className="btn-row">
          {!handsFree && <button type="button" className={`icon-btn${voice ? " on" : " subtle"}`} aria-pressed={voice} aria-label="Read replies aloud" title="Read replies aloud" onClick={() => setVoice(!voice)}><IconSpeaker /></button>}
          {canListen() && !chat.review && <button type="button" className={`btn sm${handsFree ? " hf-on" : ""}`} aria-pressed={handsFree} disabled={busy && !handsFree} onClick={toggleHandsFree}><IconMic /> Hands-free <Key k="H" /></button>}
          {mine >= 2 && !chat.review && <button type="button" className="btn sm" disabled={reviewing || busy} onClick={() => void finish()}>{reviewing ? "Reviewing…" : "Finish"}</button>}
        </div>
      </div>
      <p className="muted small scene-line">{chat.scenario}</p>

      <div className="turns">
        {chat.turns.map((t, i) => t.who === "them" ? (
          <div key={i} className="turn them">
            <div className="bubble" dir={LANG[lang].dir}>
              {t.tokens ? <Line lang={lang} s={{ tokens: t.tokens, tr: t.tr ?? "" }} d={d} className="chat-line" onWord={(tok) => { setPop({ tok, s: { tokens: t.tokens!, tr: t.tr ?? "" } }); void speak(tok.r && lang === "ja" ? tok.r : tok.t, lang); }} /> : <span className={`lx-${lang}`}>{t.text}</span>}
              {shownTr.has(i) && t.tr && <p className="bubble-tr" dir="ltr">{t.tr}</p>}
            </div>
            <div className="turn-tools">
              <button type="button" className="text-btn" onClick={() => void speak(t.text, lang)}>Play{i === lastThem && <Key k="P" />}</button>
              {t.tr && <button type="button" className="text-btn" onClick={() => toggleTr(i)}>{shownTr.has(i) ? "Hide" : "Translate"}{i === lastThem && <Key k="T" />}</button>}
            </div>
          </div>
        ) : (
          <div key={i} className="turn me">
            <div className="bubble" dir="auto" lang={LANG[lang].bcp}>{t.text}</div>
            {t.heard?.map((h, k) => <HeardFlag key={k} lang={lang} h={h} />)}
            {t.fix && (
              <div className="fix">
                <button type="button" className="fix-better" lang={LANG[lang].bcp} dir="auto" onClick={() => void speak(t.fix!.better, lang)}>{t.fix.better}</button>
                <span className="muted small">{t.fix.why}</span>
                <TopicLink lang={lang} id={t.fix.topic} />
              </div>
            )}
          </div>
        ))}
        {busy && <div className="turn them"><div className="bubble typing" aria-label="Typing"><span /><span /><span /></div></div>}
        <div ref={endRef} />
      </div>

      {chat.review && (
        <section className="card review-card">
          <h2>How it went</h2>
          <p>{chat.review.summary}</p>
          {chat.review.points.length > 0 && (
            <ul className="points">
              {chat.review.points.map((p, i) => (
                <li key={i}>
                  <span className="muted small" lang={LANG[lang].bcp} dir="auto"><s>{p.said}</s></span>
                  <button type="button" className="fix-better" lang={LANG[lang].bcp} dir="auto" onClick={() => void speak(p.better, lang)}>{p.better}</button>
                  <span className="small">{p.why}</span>
                  <TopicLink lang={lang} id={p.topic} />
                </li>
              ))}
            </ul>
          )}
          <p className="muted small">The corrected phrases are at the front of your word queue, so they come up as cards.</p>
          <MissedWords lang={lang} chat={chat} />
          <div className="btn-row">
            <a className="btn primary sm" href={href("talk")}>Another conversation</a>
            <button type="button" className="btn ghost sm danger" onClick={() => { removeChat(chat.id); go("talk"); }}>Remove</button>
          </div>
        </section>
      )}

      {err && <p className="form-error" role="alert">{err} <button type="button" className="text-btn" onClick={() => void partner(getState().chats.find((c) => c.id === chat.id)!)}>Try again</button></p>}

      {hfOn && (
        <div className="composer hf-bar" role="group" aria-label="Hands-free">
          <p className="hf-state" aria-live="polite">
            {hf === "listening" ? <><span className="rec-dot" /> Listening… {text && <span lang={LANG[lang].bcp} dir="auto">{text}</span>}</>
              : hf === "speaking" ? "Speaking…"
              : hf === "thinking" ? "Thinking…"
              : hf === "tap" ? "Your turn: tap to talk"
              : hf === "still" ? "Still there? Go on when you're ready."
              : mine ? "Paused" : "Hands-free: listen, answer out loud, and it goes on by itself."}
          </p>
          <div className="hf-actions">
            {hf === "tap" ? <button type="button" className="btn primary" onClick={tapTalk}><IconMic /> Tap to talk <Key k="Space" /></button>
              : hf === "listening" ? <button type="button" className="btn primary" onClick={() => rec.current?.stop()}>Done <Key k="Space" /></button>
              : !hfActive && <button type="button" className="btn primary" onClick={() => void handsFreeLoop()}><IconPlay /> {mine ? "Go on" : "Start"} <Key k="Space" /></button>}
            {(hfActive || hf === "tap") && <button type="button" className="btn" onClick={() => halt("paused")}><IconPause /> Pause <Key k="Space" /></button>}
            <button type="button" className="text-btn small" aria-pressed={readFix} onClick={() => setReadFix(!readFix)}>Corrections aloud: {readFix ? "on" : "off"}</button>
          </div>
        </div>
      )}

      {!chat.review && !hfOn && (
        <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          {canListen() && (
            <button type="button" className={`icon-btn mic${hearing ? " live" : ""}`} aria-label={hearing ? "Stop listening" : "Speak"} title={hearing ? "Stop listening (Esc)" : "Speak (M)"} onClick={() => void mic()} disabled={busy}>
              {hearing ? <IconStop /> : <IconMic />}
            </button>
          )}
          <input ref={inputRef} className="text-input grow" lang={LANG[lang].bcp} dir="auto" value={text} onChange={(e) => setText(e.target.value)}
            placeholder={hearing ? "Listening…" : lang === "ja" ? "Say it or type (romaji works)" : `Answer in ${LANG[lang].name}`} autoCapitalize="sentences" />
          <button type="submit" className="btn primary" disabled={!text.trim() || busy}>Send <Key k="↵" /></button>
        </form>
      )}
      {pop && <WordPop lang={lang} tok={pop.tok} sentence={pop.s} source="chat" onClose={() => setPop(null)} />}
    </div>
  );
}

/** A word the mic seems to have misheard in my spoken line: tap to hear what I meant, then say it again to check. */
function HeardFlag({ lang, h }: { lang: Lang; h: NonNullable<Turn["heard"]>[number] }) {
  const [rec, setRec] = useState<Listening | null>(null);
  const [said, setSaid] = useState("");
  const [verdict, setVerdict] = useState<Spoken | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => () => rec?.stop(), [rec]);
  const again = async () => {
    if (rec) { rec.stop(); return; }
    stopSpeaking(); setErr(""); setSaid(""); setVerdict(null);
    try {
      const r = listen(lang, setSaid);
      setRec(r);
      const text = (await r.done).trim();
      setRec(null);
      setVerdict(text ? spokenMatch(lang, text, [h.meant]) : null);
    } catch (e) { setRec(null); setErr((e as Error).message); }
  };
  return (
    <div className="heard">
      <span className="small">
        <span className="muted">The mic heard </span><s lang={LANG[lang].bcp} dir="auto">{h.heard}</s><span className="muted">: </span>
        <button type="button" className="heard-word" lang={LANG[lang].bcp} dir="auto" onClick={() => void speak(h.meant, lang)}>{h.meant}</button>
        <span className="muted">?</span>
      </span>
      {canListen() && (
        <button type="button" className={`text-btn small${rec ? " live" : ""}`} onClick={() => void again()}>{rec ? "Done" : "Say it again"}</button>
      )}
      {(said || verdict) && !rec && (
        <span className={`small verdict ${verdict === "right" ? "right" : verdict === "close" ? "almost" : "wrong"}`}>
          {verdict === "right" ? "That's it" : verdict === "close" ? "Close" : "Heard"}: <span lang={LANG[lang].bcp} dir="auto">{said || "nothing"}</span>
        </span>
      )}
      {err && <span className="form-error small" role="alert">{err}</span>}
    </div>
  );
}

/** The review's list of words the mic didn't catch in the chat; a word I'm learning can get a "say" card. */
function MissedWords({ lang, chat }: { lang: Lang; chat: Chat }) {
  const s = useAppState();
  const words = [...new Map(chat.turns.flatMap((t) => t.heard ?? []).map((h) => [h.meant.toLowerCase(), h])).values()];
  if (!words.length) return null;
  const hasSay = (lemma: string) => s.cards.some((c) => c.kind === "say" && !c.deletedAt && !c.suspended && c.wordId === wordKey(lang, lemma));
  return (
    <div className="missed">
      <h3 className="eyebrow">Words the mic didn't catch</h3>
      <ul className="points">
        {words.map((h) => (
          <li key={h.meant} className="row-between">
            <span>
              <button type="button" className="heard-word" lang={LANG[lang].bcp} dir="auto" onClick={() => void speak(h.meant, lang)}>{h.meant}</button>
              <span className="muted small"> heard as <s lang={LANG[lang].bcp} dir="auto">{h.heard}</s></span>
            </span>
            {isLearning(s, lang, h.lemma) && (hasSay(h.lemma)
              ? <span className="muted small">Say card on</span>
              : <button type="button" className="text-btn small" onClick={() => { if (practiseSaying(lang, h.lemma)) showToast("It comes up as a say card"); }}>Practise saying it</button>)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A correction's grammar topic, as a link to its lesson. */
function TopicLink({ lang, id }: { lang: Lang; id?: string }) {
  const t = topicById(lang, id);
  return t ? <a className="link small" href={href("grammar", t.id)}>Grammar: {t.title}</a> : null;
}

function useTalkTime(lang: Lang) {
  useEffect(() => {
    let sec = 0;
    const iv = setInterval(() => { if (document.visibilityState === "visible") sec++; }, 1000);
    return () => { clearInterval(iv); logTime(lang, "talkSec", Math.min(sec, 3600)); };
  }, [lang]);
}
