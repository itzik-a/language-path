import { useState, type ComponentType, type SVGProps } from "react";
import { IconRead, IconSettings, IconTalk, IconToday, IconWords } from "./components/Icons";
import { LangSwitch } from "./components/LangSwitch";
import { SettingsSheet } from "./components/SettingsSheet";
import { KeysSheet } from "./components/KeysSheet";
import { useKeys } from "./lib/keys";
import { DataPill, dotClass } from "./components/SyncSection";
import { useSyncStatus } from "./state/sync";
import { Toast } from "./components/Toast";
import { useLang } from "./lib/prefs";
import { href, useRoute, type View } from "./lib/route";
import { Read } from "./views/Read";
import { Review } from "./views/Review";
import { Script } from "./views/Script";
import { Talk } from "./views/Talk";
import { Today } from "./views/Today";
import { Words } from "./views/Words";
import { Grammar } from "./views/Grammar";
import { hasGrammar } from "./data/grammar";
import { IconBlocks, IconGrammar } from "./components/Icons";
import { Build } from "./views/Build";
import { hasBuild } from "./state/build";

const TABS: { id: View; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { id: "today", label: "Today", Icon: IconToday },
  { id: "read", label: "Read", Icon: IconRead },
  { id: "talk", label: "Talk", Icon: IconTalk },
  { id: "words", label: "Words", Icon: IconWords },
];

/** Which tab a view belongs to (review under Today; scripts and grammar under Words; build-up under Talk). */
const tabOf = (v: View): View => (v === "review" ? "today" : v === "script" || v === "grammar" ? "words" : v === "build" ? "talk" : v);

export function App() {
  const { view, sub } = useRoute();
  const lang = useLang();
  const [settings, setSettings] = useState(false);
  const [keys, setKeys] = useState(false);
  useKeys((e, typing) => {
    if (typing || e.key !== "?") return;
    setKeys(true);
    return true;
  });
  const sync = useSyncStatus();
  const tab = tabOf(view);
  const full = view === "review";

  return (
    <div className={`shell${full ? " full" : ""}`}>
      <aside className="sidebar">
        <a className="brand" href="#today" aria-label="Language Path, today">
          <img src="./icon.svg" alt="" width={30} height={30} />
          <span>Language Path</span>
        </a>
        <LangSwitch />
        <nav className="side-nav" aria-label="Sections">
          {TABS.map(({ id, label, Icon }) => (
            <span key={id} className="side-group">
              <a href={href(id)} aria-current={tab === id && !(view === "grammar" && hasGrammar(lang)) && !(view === "build" && hasBuild(lang)) ? "page" : undefined}><Icon /><span>{label}</span></a>
              {id === "talk" && hasBuild(lang) && <a href={href("build")} className="side-sub" aria-current={view === "build" ? "page" : undefined}><IconBlocks /><span>Build-up</span></a>}
            </span>
          ))}
          {hasGrammar(lang) && <a href={href("grammar")} className="side-sub" aria-current={view === "grammar" ? "page" : undefined}><IconGrammar /><span>Grammar</span></a>}
        </nav>
        <div className="side-foot">
          <DataPill onOpen={() => setSettings(true)} />
          <button type="button" className="keys-link" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" onClick={() => setKeys(true)}><kbd>?</kbd></button>
        </div>
      </aside>

      <header className="topbar">
        <LangSwitch compact />
        <button type="button" className="icon-btn subtle gear" aria-label={`Settings · sync: ${sync.text}`} onClick={() => setSettings(true)}>
          <IconSettings />{sync.kind !== "off" && <span className={`dot ${dotClass(sync)}`} />}
        </button>
      </header>

      <main className={`main view-${view} lang-${lang}`} key={`${view}/${sub ?? ""}/${lang}`}>
        {view === "today" ? <Today lang={lang} />
          : view === "review" ? <Review lang={lang} sub={sub} />
          : view === "read" ? <Read lang={lang} sub={sub} />
          : view === "talk" ? <Talk lang={lang} sub={sub} />
          : view === "script" ? <Script lang={lang} sub={sub} />
          : view === "grammar" ? <Grammar lang={lang} sub={sub} />
          : view === "build" ? <Build lang={lang} sub={sub} />
          : <Words lang={lang} sub={sub} />}
      </main>

      <Toast />
      {settings && <SettingsSheet onClose={() => setSettings(false)} />}
      {keys && <KeysSheet view={view} sub={sub} onClose={() => setKeys(false)} />}

      {!full && (
        <nav className="tabbar" aria-label="Sections">
          {TABS.map(({ id, label, Icon }) => (
            <a key={id} href={href(id)} aria-current={tab === id ? "page" : undefined}><Icon /><span>{label}</span></a>
          ))}
        </nav>
      )}
    </div>
  );
}
