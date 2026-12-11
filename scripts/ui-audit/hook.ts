/* The UI audit's way into the app: added to src/main.tsx only by the audit's own build (vite.audit.ts), never in
   the app the site serves. It gives the harness `window.__audit`: load the made-up state, pick the language, theme
   and style, and find the ids of things to open, so the harness drives the real app with no clicks it can't rely on. */
import { flush, getState, replaceState } from "../../src/state/store";
import { putSource } from "../../src/lib/library";
import { setPrefs } from "../../src/lib/prefs";
import { setStyle, setTheme, type Style, type Theme } from "../../src/lib/theme";
import { hideToast } from "../../src/lib/toast";
import { setsFor, SOUNDS } from "../../src/data/scripts";
import { topicsFor } from "../../src/data/grammar";
import type { FormsBook } from "../../src/data/forms";
import type { Lang } from "../../src/types";
import { DEVICE, fixtureSources, fixtureState } from "./fixture";

type Audit = {
  ready: () => boolean;
  /** the made-up state, the imported files, a Claude key that's never used (every request fails) */
  seed: () => Promise<void>;
  lang: (l: Lang) => void;
  theme: (t: Theme) => void;
  style: (s: Style) => void;
  hideToast: () => void;
  /** what to open in this language */
  ids: (l: Lang) => { story?: string; read?: string; chat?: string; chatOpen?: string; word?: string; topic?: string; topicNoLesson?: string; set?: string; sounds: boolean; build?: string; file: string; chapter?: string };
};

/** The Forms books, loaded with the hook so `ids` can name a chapter without waiting. */
const BOOKS = import.meta.glob<{ default: FormsBook }>("../../src/data/forms/*.ts", { eager: true });

const audit: Audit = {
  ready: () => !!document.querySelector("main"),
  async seed() {
    replaceState(fixtureState());
    for (const src of fixtureSources()) await putSource(src);
    setPrefs({ claudeKey: "sk-ant-audit-never-used", device: DEVICE });
    localStorage.removeItem("talk.handsFree"); // a screen that turned it on leaves it off for the next
    await flush();
  },
  lang: (l) => setPrefs({ lang: l }),
  theme: (t) => setTheme(t),
  style: (s) => setStyle(s),
  hideToast: () => hideToast(),
  ids: (l) => {
    const s = getState();
    const topics = topicsFor(l);
    return {
      story: s.texts.find((t) => t.lang === l && t.source === "seed")?.id,
      read: `t_audit_${l}`,
      chat: `ch_audit_${l}`,
      chatOpen: `ch_audit_open_${l}`,
      word: s.words.find((w) => w.lang === l && w.status === "learning")?.id,
      topic: topics[0]?.id,
      topicNoLesson: topics[1]?.id,
      set: setsFor(l)[0]?.id,
      sounds: !!SOUNDS[l],
      build: s.builds.find((b) => b.lang === l)?.id,
      file: `f_audit_${l}`,
      // the chapter with the most exceptions (the longest page)
      chapter: BOOKS[`../../src/data/forms/${l}.ts`]?.default.chapters.reduce((a, b) => (b.exceptions.length > a.exceptions.length ? b : a)).id,
    };
  },
};

(window as unknown as { __audit: Audit }).__audit = audit;
