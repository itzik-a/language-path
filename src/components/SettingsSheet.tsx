/* Settings, in tabs so it stays short: Study (the active language's settings), Voice (device or Google voices, the
   Google key), Claude, Sync (sync and backup), Look (theme and style). The tab is remembered for the session. */
import { useEffect, useState } from "react";
import { LANG } from "../lib/langs";
import { setPrefs, usePrefs } from "../lib/prefs";
import { listEnglishVoices, listVoices, type CloudVoice } from "../lib/cloudTts";
import { canSpeak, speak, speakEnglish, useVoices } from "../lib/speech";
import { setLangSettings } from "../state/actions";
import { useAppState } from "../state/store";
import type { Lang } from "../types";
import { IconSpeaker } from "./Icons";
import { StylePicker, ThemePicker } from "./ThemePicker";
import { BackupSection, SyncSection } from "./SyncSection";
import { ClaudeSection } from "./ClaudeSection";
import { GoogleSection } from "./GoogleSection";
import { ServerSection } from "./ServerSection";
import { Field, Seg, Select, Sheet, Stepper, Switch } from "./ui";

const SAMPLE: Record<Lang, string> = {
  ja: "こんにちは。今日はいい天気ですね。",
  pl: "Dzień dobry! Jak się masz?",
  ar: "مَرْحَبًا، كَيْفَ حَالُكَ؟",
  el: "Καλημέρα! Τι κάνεις;",
  pt: "Bom dia! Tudo bem contigo?",
  ru: "Приве́т! Как дела́?",
  es: "¡Hola! ¿Qué tal te va?",
  fr: "Salut ! Ça va, depuis le temps ?",
  it: "Ciao! Come va, tutto bene?",
  de: "Hallo! Wie geht's dir heute?",
  nl: "Hoi! Hoe gaat het met je?",
};

/** "pt-PT" → "Portugal", "pt-BR" → "Brazil". */
function regionName(tag: string): string {
  const r = tag.replace("_", "-").split("-")[1];
  if (!r) return tag;
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(r.toUpperCase()) ?? r; } catch { return r; }
}

type Tab = "study" | "voice" | "claude" | "sync" | "look";
const TABS: { id: Tab; label: string }[] = [
  { id: "study", label: "Study" }, { id: "voice", label: "Voice" }, { id: "claude", label: "Claude" }, { id: "sync", label: "Sync" }, { id: "look", label: "Look" },
];
const TAB_KEY = "languagePath.settingsTab";

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const { lang } = usePrefs();
  const [tab, setTab] = useState<Tab>(() => {
    const t = sessionStorage.getItem(TAB_KEY);
    return TABS.some((x) => x.id === t) ? (t as Tab) : "study";
  });
  const pick = (t: Tab) => { setTab(t); sessionStorage.setItem(TAB_KEY, t); };
  return (
    <Sheet title="Settings" onClose={onClose}>
      <Seg label="Settings section" className="full settings-tabs" value={tab} onChange={pick} options={TABS} />
      {tab === "study" && <LangSection lang={lang} />}
      {tab === "voice" && <><VoiceSection lang={lang} /><GoogleSection /></>}
      {tab === "claude" && <><ClaudeSection /><ServerSection /></>}
      {tab === "sync" && <><SyncSection /><BackupSection /></>}
      {tab === "look" && (
        <section className="dlg-section" aria-labelledby="theme-title">
          <h3 id="theme-title">Appearance</h3>
          <ThemePicker />
          <StylePicker />
          <p className="muted small">System follows this device's light or dark setting. Bear is cool greys with a dark sidebar, keeping the accent. Each device keeps its own choice.</p>
        </section>
      )}
    </Sheet>
  );
}

function LangSection({ lang }: { lang: Lang }) {
  const s = useAppState().settings.lang[lang];
  return (
    <section className="dlg-section" aria-labelledby="lang-title">
      <h3 id="lang-title">{LANG[lang].name}</h3>
      <Stepper label="New words a day" value={s.newPerDay} min={0} max={40} step={1} onChange={(v) => setLangSettings(lang, { newPerDay: v })} />
      <Field label="My level, in my words" hint="Claude reads this when it writes stories and talks with you.">
        <textarea className="text-input" rows={3} value={s.level} onChange={(e) => setLangSettings(lang, { level: e.target.value })} />
      </Field>
      {lang === "ja" && (
        <div className="field">
          <span className="field-label">Furigana</span>
          <Seg label="Furigana" value={s.furigana} onChange={(v) => setLangSettings(lang, { furigana: v })}
            options={[{ id: "unknown", label: "New kanji" }, { id: "all", label: "All" }, { id: "none", label: "None" }]} />
          <span className="muted small">"New kanji": readings only over kanji you haven't marked as known (Words → Scripts → Kanji).</span>
        </div>
      )}
      {lang === "ja" && (
        <>
          <Stepper label="New kanji a day" value={s.kanjiPerDay ?? 0} min={0} max={30} step={1} onChange={(v) => setLangSettings(lang, { kanjiPerDay: v })} />
          <span className="muted small">Kanji cards (meaning and readings), most used first. 0: none.</span>
        </>
      )}
      {lang === "ar" && (
        <label className="switch-row"><Switch on={s.harakat} onChange={(v) => setLangSettings(lang, { harakat: v })} label="Vowel marks" /> Vowel marks (harakat)</label>
      )}
      {lang === "ru" && (
        <label className="switch-row"><Switch on={s.harakat} onChange={(v) => setLangSettings(lang, { harakat: v })} label="Stress marks" /> Stress marks (молоко́)</label>
      )}
      {(lang === "ja" || lang === "ar" || lang === "el" || lang === "ru") && (
        <label className="switch-row"><Switch on={s.translit} onChange={(v) => setLangSettings(lang, { translit: v })} label="Transliteration" /> {lang === "ja" ? "Romaji on cards" : "Transliteration under words"}</label>
      )}
      <Stepper label="Practise saying a word after" value={s.sayAfterDays} min={0} max={30} step={1} unit=" days" onChange={(v) => setLangSettings(lang, { sayAfterDays: v })} />
      <span className="muted small">Once you recognise a word reliably for this long, a card asking you to say it is added. 0: right away.</span>
    </section>
  );
}

/** The English voice (the build-up teacher, Talk's "Better:"): Google's best unless I pick another or the device's. */
function EnglishVoice({ googleKey, chosen }: { googleKey: string; chosen?: string }) {
  const [list, setList] = useState<CloudVoice[] | null>(null);
  useEffect(() => {
    let live = true;
    listEnglishVoices(googleKey).then((v) => { if (live) setList(v); }, () => { if (live) setList([]); });
    return () => { live = false; };
  }, [googleKey]);
  const value = chosen ?? list?.[0]?.name ?? "";
  return (
    <div className="voice-row">
      <Select label="English voice (build-up teacher)" value={value} onChange={(v) => setPrefs({ englishVoice: v })}
        options={[{ id: "", label: "Off: the device's voice" }, ...(list ?? (value ? [{ name: value, label: value }] : [])).map((v) => ({ id: v.name, label: v.label }))]} />
      <button type="button" className="icon-btn" aria-label="Play an English sample" onClick={() => void speakEnglish("Let's start with a word you nearly know. Say it after me.")}><IconSpeaker /></button>
    </div>
  );
}

function VoiceSection({ lang }: { lang: Lang }) {
  const prefs = usePrefs();
  const voices = useVoices(lang);
  const chosen = prefs.voice[lang] ?? voices[0]?.voiceURI ?? "";
  const [cloud, setCloud] = useState<CloudVoice[] | null>(null);
  const [cloudErr, setCloudErr] = useState("");
  useEffect(() => {
    setCloud(null); setCloudErr("");
    if (!prefs.googleKey) return;
    let live = true;
    listVoices(lang, prefs.googleKey).then((v) => { if (live) setCloud(v); }, (e: Error) => { if (live) setCloudErr(e.message); });
    return () => { live = false; };
  }, [lang, prefs.googleKey]);
  const cloudChosen = prefs.googleKey ? prefs.cloudVoice[lang] ?? "" : "";
  return (
    <section className="dlg-section" aria-labelledby="voice-title">
      <h3 id="voice-title">Voice</h3>
      {prefs.googleKey && (
        <>
          <div className="voice-row">
            <Select label="Google voice" value={cloudChosen} onChange={(v) => setPrefs({ cloudVoice: { ...prefs.cloudVoice, [lang]: v } })}
              options={[{ id: "", label: "Off: the device's voice" }, ...(cloud ?? (cloudChosen ? [{ name: cloudChosen, label: cloudChosen }] : [])).map((v) => ({ id: v.name, label: v.label }))]} />
            <button type="button" className="icon-btn" aria-label="Play a sample" onClick={() => void speak(SAMPLE[lang], lang)}><IconSpeaker /></button>
          </div>
          {cloudErr ? <p className="small">Google voices: {cloudErr}</p>
            : !cloud ? <p className="muted small">Loading Google voices…</p>
            : <p className="muted small">Most natural first (Chirp 3 HD). Needs a connection; without one the device's voice reads instead.</p>}
          <EnglishVoice googleKey={prefs.googleKey} chosen={prefs.englishVoice} />
        </>
      )}
      {!canSpeak() ? <p className="muted small">This browser can't speak with its own voices.</p>
        : voices.length === 0 ? (
          <p className="small">No {LANG[lang].name} voice on this device yet. On iPhone: Settings → Accessibility → Spoken Content → Voices → {LANG[lang].name}, and download one (the "Enhanced" or "Premium" ones sound best). On Mac: System Settings → Accessibility → Spoken Content → System voice → Manage Voices.{!prefs.googleKey ? " Or add a Google key below for Google's voices." : ""}</p>
        ) : !cloudChosen && (
          <>
            <div className="voice-row">
              <Select label="Voice" value={chosen} onChange={(v) => setPrefs({ voice: { ...prefs.voice, [lang]: v } })}
                options={voices.map((v) => ({ id: v.voiceURI, label: `${v.name}${LANG[lang].strictRegion || new Set(voices.map((x) => x.lang)).size > 1 ? ` (${regionName(v.lang)})` : ""}${v.localService ? "" : " (online)"}` }))} />
              <button type="button" className="icon-btn" aria-label="Play a sample" onClick={() => void speak(SAMPLE[lang], lang)}><IconSpeaker /></button>
            </div>
            {LANG[lang].strictRegion && !voices.some((v) => v.lang.replace("_", "-") === LANG[lang].bcp) && (
              <p className="small">These voices are from {regionName(voices[0].lang)}, not Portugal. Download a Portugal voice (Joana or Catarina): on iPhone, Settings → Accessibility → Spoken Content → Voices → Portuguese (Portugal).</p>
            )}
            <p className="muted small">Better voices: on iPhone, Settings → Accessibility → Spoken Content → Voices; on Mac, System Settings → Accessibility → Spoken Content.{!prefs.googleKey ? " Or add a Google key below." : ""}</p>
          </>
        )}
      <Stepper label="Speed" value={prefs.rate[lang]} min={0.5} max={1.3} step={0.05} format={(v) => `${Math.round(v * 100)}%`}
        onChange={(v) => setPrefs({ rate: { ...prefs.rate, [lang]: v } })} />
    </section>
  );
}
