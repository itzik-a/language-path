/* Every screen, sheet and flow the UI audit visits. A screen is a route (the URL hash) in a language, plus steps
   (taps, typing) to reach a state. `core`: also on the short list (Bear style). `sweep`: the screens shown in every
   one of the eleven languages, on the phone and the Mac. A hash function that gives null skips the screen (Build-up
   in a language without it…). Add a screen when you add a page, sheet or flow. */
import { sleep, type Page } from "./chrome.ts";
import type { Lang } from "../../src/types";

export type Ids = { story?: string; read?: string; chat?: string; chatOpen?: string; word?: string; topic?: string; topicNoLesson?: string; set?: string; sounds: boolean; build?: string; file: string };

export interface Ctx {
  p: Page;
  lang: Lang;
  ids: Ids;
  fail: (message: string) => void;
}

export type DeviceKind = "phone" | "tablet" | "mac";

export interface Screen {
  id: string;
  name: string;
  hash: string | ((c: Ctx) => string | null);
  /** the language (default Japanese: furigana, its own fonts) */
  lang?: Lang;
  steps?: (c: Ctx) => Promise<void>;
  /** also screenshot the page scrolled to its end */
  bottom?: boolean;
  core?: boolean;
  on?: DeviceKind[];
}

export const MAIN: Lang = "ja";
export const SWEEP_LANGS: Lang[] = ["ja", "pl", "ar", "el", "pt", "ru", "es", "fr", "it", "de", "nl"];

const enc = encodeURIComponent;
const tapOrFail = (text: string, within = "body") => async ({ p, fail }: Ctx) => {
  if (!(await p.tapText(text, within))) fail(`No “${text}” to tap`);
  await sleep(500);
};
/** Words → Import a list, with a made-up Migaku export picked and the kanji switch on. */
const pickList = async (c: Ctx) => {
    await tapOrFail("Import a list")(c);
    // A made-up Migaku export, handed to the file input as if picked.
    const words = ["猫:ねこ", "犬:いぬ", "議員:ぎいん", "図書館:としょかん", "ベッド:べっど", "私:わたし", "良い:よい", "良い:いい", "鏡:かがみ:LEARNING", "は:は:IGNORED"]
      .map((x) => { const [word, reading, status = "KNOWN"] = x.split(":"); return { word, reading, status, language: "ja" }; });
    const json = JSON.stringify({ language: "ja", words });
    await c.p.eval(`(() => { const i = document.querySelector('dialog[open] input[type=file]'); const dt = new DataTransfer();
      dt.items.add(new File([${JSON.stringify(json)}], "migaku_ja_words.json", { type: "application/json" })); i.files = dt.files;
      i.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    await sleep(400);
    if (!(await c.p.tapText("Add their"))) c.fail("No kanji switch");
    await sleep(300);
  };

const SCROLL_SHEET_END = `(() => { const d = document.querySelector("dialog[open]"); const sc = d && ([d, ...d.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 20 && getComputedStyle(e).overflowY !== "visible")); if (sc) sc.scrollTop = sc.scrollHeight; })()`;

const settings = async ({ p, fail }: Ctx) => {
  await p.eval(`sessionStorage.removeItem("languagePath.settingsTab")`); // start on Study
  if (!(await p.tap(".topbar .gear, .side-foot button"))) fail("No settings button");
  await sleep(600);
};
/** Tap the first word of the text (a token button) to open its card. */
const tapWord = async ({ p, fail }: Ctx) => {
  if (!(await p.tap(".main button.tok"))) fail("No word to tap in the text");
  await sleep(500);
};

const base: Screen[] = [
  // ── Today, review ──
  { id: "today", name: "Today", hash: "#today", bottom: true, core: true },
  { id: "review", name: "Review: a card's front", hash: "#review", core: true },
  { id: "review-shown", name: "Review: the answer shown", hash: "#review", steps: tapOrFail("Show answer"), bottom: true },
  { id: "review-ahead", name: "Review: learning ahead (nothing due, cards due in minutes)", hash: "#review", steps: async (c) => {
    // the new cards answered Good come back in 10 minutes: the review goes on with them (new kanji cards too)
    for (let k = 0; k < 30; k++) {
      if (await c.p.eval<boolean>(`/Learning ahead/.test(document.querySelector(".review-count")?.textContent ?? "")`)) return;
      if (!(await c.p.tapText("Show answer"))) break;
      await sleep(150);
      if (!(await c.p.tapText("Good"))) break;
      await sleep(250);
    }
    c.fail("The review didn't get to learning ahead");
  } },
  { id: "review-done", name: "Review: nothing left", hash: "#review", steps: async (c) => {
    for (let k = 0; k < 40; k++) {
      if (await c.p.tapText("Show answer")) { await sleep(150); await c.p.tapText("Easy"); await sleep(200); continue; }
      if (await c.p.eval<boolean>(`!!document.querySelector(".main input")`)) { await c.p.tap(".main input"); await c.p.key("Enter"); await sleep(200); await c.p.tapText("Easy"); await sleep(200); continue; }
      break;
    }
    if (!(await c.p.eval<boolean>(`!!document.querySelector(".review-done")`))) c.fail("Didn't get to the end of the reviews");
  } },
  { id: "review-keys", name: "Review with the keyboard: Enter shows, 1–4 grade, the answer box has the cursor (Mac)", hash: "#review", on: ["mac"], steps: async ({ p, fail }) => {
    const state = () => p.eval<string>(`(() => {
      const i = document.querySelector(".flash .type-box input");
      if (i) return document.activeElement === i ? "typing" : "typing-unfocused";
      return document.querySelector(".flash .grades") ? "shown" : document.querySelector(".flash") ? "front" : "none";
    })()`);
    const count = () => p.eval<string>(`document.querySelector(".review-count")?.textContent ?? ""`);
    for (let k = 0; k < 25; k++) {
      const st = await state();
      if (st === "typing-unfocused") return fail("A typing card's answer box doesn't have the cursor");
      if (st === "none") return fail("No typing card came up");
      if (st === "front") {
        await p.key("Enter"); await sleep(200);
        if ((await state()) !== "shown") return fail("Enter didn't show the answer");
        const before = await count();
        await p.key("3"); await sleep(250);
        if ((await count()) === before) return fail("3 didn't grade the card");
        continue;
      }
      if (st === "typing") {
        await p.type("x"); await p.key("Enter"); await sleep(250);
        if ((await state()) !== "shown") return fail("Enter in the answer box didn't show the answer");
        if (!(await p.eval<boolean>(`!!document.querySelector(".flash .verdict")`))) fail("No verdict for the typed answer");
        return; // the screenshot: a typed answer checked, the grades with their keys
      }
      return fail(`Unexpected state: ${st}`);
    }
    fail("No typing card in 25 cards");
  } },

  // ── Read ──
  { id: "read", name: "Read: the library", hash: "#read", bottom: true, core: true },
  { id: "reader", name: "A story", hash: (c) => (c.ids.story ? `#read/${enc(c.ids.story)}` : null), bottom: true, core: true },
  { id: "reader-tr", name: "A story with translations", hash: (c) => (c.ids.story ? `#read/${enc(c.ids.story)}` : null), steps: async ({ p, fail }) => { if (!(await p.tap(`button[aria-label="Show translations"]`))) fail("No translations button"); await sleep(400); }, bottom: true },
  { id: "reader-hide", name: "A story, listen first (text hidden)", hash: (c) => (c.ids.read ? `#read/${enc(c.ids.read)}` : null), steps: async ({ p, fail }) => { if (!(await p.tap(`button[aria-label="Listen first: hide the text"]`))) fail("No listen-first button"); await sleep(400); }, bottom: true },
  { id: "reader-word", name: "A story, a word tapped", hash: (c) => (c.ids.story ? `#read/${enc(c.ids.story)}` : null), steps: tapWord, core: true },
  { id: "reader-line", name: "A story, a line's tools (dictation)", hash: (c) => (c.ids.story ? `#read/${enc(c.ids.story)}` : null), steps: async (c) => {
    if (!(await c.p.tap(`.main button[aria-label="Play line 2"]`))) return c.fail("No line to play");
    await sleep(400);
    if (!(await c.p.tapText("Dictation"))) c.fail("No Dictation in the line's tools");
    await sleep(400);
  } },
  { id: "read-done", name: "A story read before (listening check)", hash: (c) => (c.ids.read ? `#read/${enc(c.ids.read)}` : null), bottom: true },
  { id: "story-sheet", name: "Write me a story (sheet)", hash: "#read", steps: tapOrFail("Write me a story") },
  { id: "paste-sheet", name: "Paste a text (sheet)", hash: "#read", steps: tapOrFail("Paste a text") },
  { id: "file", name: "An imported file", hash: (c) => `#read/${enc(c.ids.file)}`, bottom: true },
  { id: "file-part", name: "An imported part opened: split on the device, Annotate with Claude", hash: (c) => `#read/${enc(c.ids.file)}`, steps: async (c) => {
    if (!(await c.p.tap(".part-row"))) return c.fail("No part to open");
    await sleep(800);
    if (!(await c.p.eval<boolean>(`!!document.querySelector(".annotate-card")`))) c.fail("The opened part has no Annotate with Claude card");
  } },

  // ── Talk ──
  { id: "talk", name: "Talk: scenes", hash: "#talk", bottom: true, core: true },
  { id: "chat", name: "A conversation with corrections and a review", hash: (c) => (c.ids.chat ? `#talk/${enc(c.ids.chat)}` : null), bottom: true, core: true },
  { id: "chat-word", name: "A conversation, a word tapped", hash: (c) => (c.ids.chat ? `#talk/${enc(c.ids.chat)}` : null), steps: tapWord },
  { id: "chat-open", name: "A conversation going on", hash: (c) => (c.ids.chatOpen ? `#talk/${enc(c.ids.chatOpen)}` : null), bottom: true },
  { id: "chat-keys", name: "A conversation with the keyboard: the line box has the cursor, Esc leaves it, T translates (Mac)", hash: (c) => (c.ids.chatOpen ? `#talk/${enc(c.ids.chatOpen)}` : null), on: ["mac"], steps: async ({ p, fail }) => {
    await sleep(300);
    if (!(await p.eval<boolean>(`document.activeElement === document.querySelector(".composer input")`))) return fail("The line box doesn't have the cursor");
    await p.key("Escape"); await sleep(100);
    const before = await p.eval<number>(`document.querySelectorAll(".bubble-tr").length`);
    await p.key("t"); await sleep(200);
    if ((await p.eval<number>(`document.querySelectorAll(".bubble-tr").length`)) !== before + 1) return fail("T didn't translate Claude's last line");
    await p.key("Enter"); await sleep(100);
    if (!(await p.eval<boolean>(`document.activeElement === document.querySelector(".composer input")`))) fail("Enter didn't go back to the line box");
  } },
  { id: "chat-typing", name: "A conversation, typing (keyboard up)", hash: (c) => (c.ids.chatOpen ? `#talk/${enc(c.ids.chatOpen)}` : null), on: ["phone", "tablet"], steps: async ({ p, fail }) => {
    if (!(await p.tap(".main textarea, .main input"))) return fail("No field to type my line");
    await p.type("Hello");
    if (p.device.touch) await p.setViewport(p.device.height - 336);
    await sleep(700);
  } },
  { id: "chat-handsfree", name: "A conversation, hands-free (paused)", hash: (c) => (c.ids.chatOpen ? `#talk/${enc(c.ids.chatOpen)}` : null), steps: async ({ p, fail }) => {
    if (!(await p.tapText("Hands-free"))) return fail("No Hands-free button");
    await sleep(600);
    if (!(await p.tapText("Pause"))) return fail("No Pause while hands-free");
    await sleep(500);
  } },
  { id: "build", name: "Build-up: sessions", hash: (c) => (c.ids.build ? "#build" : null), bottom: true },
  { id: "build-session", name: "A build-up session", hash: (c) => (c.ids.build ? `#build/${enc(c.ids.build)}` : null), bottom: true },
  { id: "build-teach", name: "A build-up session, a new piece taught before the prompt", hash: (c) => (c.ids.build ? `#build/${enc(c.ids.build)}` : null), steps: async (c) => {
    if (!(await c.p.tapText("Go on")) && !(await c.p.tapText("Start"))) return c.fail("No Start / Go on");
    await sleep(800);
    if (!(await c.p.eval<boolean>(`!!document.querySelector(".build-teach .note-word")`))) return c.fail("No teaching note with a word to tap");
    if (await c.p.eval<boolean>(`!!document.querySelector(".build-en")`)) c.fail("The prompt shows before the note is done");
  } },
  { id: "build-pieces", name: "A build-up session: what it brings in (opened)", hash: (c) => (c.ids.build ? `#build/${enc(c.ids.build)}` : null), steps: async (c) => {
    if (!(await c.p.tapText("What this session brings in"))) return c.fail("No 'What this session brings in'");
    await sleep(400);
    await c.p.eval(`document.querySelector(".build-about")?.scrollIntoView({ block: "end" })`);
    await sleep(300);
    if (!(await c.p.eval<boolean>(`!!document.querySelector(".build-pieces button.note-word")`))) c.fail("The pieces don't tap to hear");
  } },
  { id: "build-step", name: "A build-up session, an answer shown", hash: (c) => (c.ids.build ? `#build/${enc(c.ids.build)}` : null), steps: async (c) => {
    if (!(await c.p.tapText("Go on")) && !(await c.p.tapText("Start"))) return c.fail("No Start / Go on");
    await sleep(800);
    await c.p.tapText("Try it"); await sleep(600);
    if (!(await c.p.tapText("Show answer"))) { await sleep(1500); await c.p.tapText("Show answer"); }
    await sleep(600);
  } },
  { id: "build-keys", name: "A build-up session with the keyboard: Enter starts and shows, 2 = Not quite (Mac)", hash: (c) => (c.ids.build ? `#build/${enc(c.ids.build)}` : null), on: ["mac"], steps: async ({ p, fail }) => {
    const label = () => p.eval<string>(`document.querySelector(".build-step .eyebrow")?.textContent ?? ""`);
    await p.key("Enter"); await sleep(800);
    if (!(await p.eval<boolean>(`!!document.querySelector(".build-teach")`))) return fail("Enter didn't start the session on its teaching note");
    await p.key("Enter"); await sleep(600);
    if (!(await p.eval<boolean>(`!!document.querySelector(".build-en")`))) return fail("Enter didn't go from the note to the prompt");
    await p.key("Enter"); await sleep(600);
    if (!(await p.eval<boolean>(`!!document.querySelector(".build-answer")`))) return fail("Enter didn't show the answer");
    const before = await label();
    await p.key("2"); await sleep(800);
    if ((await label()) === before) return fail("2 didn't go on");
    await p.key("Enter"); await sleep(600);
    if (!(await p.eval<boolean>(`!!document.querySelector(".build-answer")`))) fail("Enter didn't show the next answer");
  } },

  // ── Words, scripts, grammar ──
  { id: "words", name: "Words", hash: "#words", bottom: true, core: true },
  { id: "import-words", name: "Import a word list (sheet)", hash: "#words", steps: tapOrFail("Import a list") },
  { id: "import-words-plan", name: "Import a word list: what it would change", hash: "#words", steps: pickList },
  { id: "words-no-meaning", name: "Words after an import (Fill in meanings)", hash: "#words", steps: async (c) => {
    await pickList(c);
    if (!(await c.p.tapText("Import 8 words"))) c.fail("No Import button");
    await sleep(500);
    if (!(await c.p.tapText("Known"))) c.fail("No Known filter");
    await sleep(400);
  } },
  { id: "words-keys", name: "Words with the keyboard: / searches, ↓ and Enter open a word, → the next, Esc back (Mac)", hash: "#words", on: ["mac"], steps: async ({ p, fail }) => {
    const hash = () => p.eval<string>(`location.hash`);
    await p.key("4"); await sleep(200); // All
    await p.key("/"); await sleep(100);
    if (!(await p.eval<boolean>(`document.activeElement?.type === "search"`))) return fail("/ didn't go to the search");
    await p.key("ArrowDown"); await p.key("ArrowDown"); await sleep(100);
    if (!(await p.eval<boolean>(`document.activeElement === document.querySelectorAll(".word-list .word-row")[1]`))) return fail("↓ didn't move through the words");
    await p.key("Enter"); await sleep(400);
    const first = await hash();
    if (!/^#words\/./.test(first)) return fail("Enter didn't open the word");
    await p.key("ArrowRight"); await sleep(400);
    if ((await hash()) === first) return fail("→ didn't go to the next word");
    await p.key("ArrowLeft"); await sleep(400);
    if ((await hash()) !== first) return fail("← didn't come back");
    await p.key("Escape"); await sleep(400);
    if ((await hash()) !== "#words") return fail("Esc didn't go back to the list");
    await p.key("Enter"); await sleep(100); // nothing focused: nothing happens
    await p.key("/"); await p.type("zzzz-none"); await sleep(200);
    if (!(await p.eval<boolean>(`!!document.querySelector(".empty")`))) fail("The search didn't filter");
    await p.key("Escape"); await sleep(200);
  } },
  { id: "word", name: "A word's page", hash: (c) => (c.ids.word ? `#words/${enc(c.ids.word)}` : null), bottom: true, core: true },
  { id: "script", name: "Scripts & sounds", hash: "#script", bottom: true },
  { id: "script-set", name: "A script (letters)", hash: (c) => (c.ids.set ? `#script/${enc(c.ids.set)}` : null), bottom: true },
  { id: "script-char", name: "A letter tapped", hash: (c) => (c.ids.set ? `#script/${enc(c.ids.set)}` : null), steps: async ({ p, fail }) => { if (!(await p.tap(".char-cell"))) fail("No letter to tap"); await sleep(500); } },
  { id: "script-quiz", name: "A script quiz", hash: (c) => (c.ids.set ? `#script/${enc(c.ids.set)}` : null), steps: async (c) => { await tapOrFail("Quiz me")(c); } },
  { id: "kanji", name: "Kanji: the most used, known, in reviews", hash: "#script/kanji", bottom: true, steps: async ({ p, fail }) => {
    for (let k = 0; k < 20 && !(await p.eval<boolean>(`!!document.querySelector(".kanji-band .kanji-cell")`)); k++) await sleep(150);
    if (!(await p.eval<boolean>(`!!document.querySelector(".kanji-band .kanji-cell")`))) fail("The kanji list didn't load");
  } },
  { id: "kanji-detail", name: "Kanji: one tapped (meanings, readings, words)", hash: "#script/kanji", steps: async ({ p, fail }) => {
    for (let k = 0; k < 20 && !(await p.eval<boolean>(`!!document.querySelector(".kanji-band .kanji-cell")`)); k++) await sleep(150);
    // centred first: "nearest" would leave it under the phone's tab bar
    await p.eval(`document.querySelector(".kanji-band .kanji-cell:not(.known)")?.scrollIntoView({ block: "center" })`);
    await sleep(200);
    if (!(await p.tap(".kanji-band .kanji-cell:not(.known)"))) fail("No kanji to tap");
    await sleep(600);
    if (!(await p.eval<boolean>(`!!document.querySelector("dialog[open] .kanji-detail")`))) fail("The kanji's sheet didn't open");
  } },
  { id: "review-kanji", name: "Review: a kanji card's answer", hash: "#review", bottom: true, steps: async (c) => {
    for (let k = 0; k < 30; k++) {
      await sleep(250);
      if (await c.p.eval<boolean>(`!!document.querySelector(".kind-kanji")`)) { await tapOrFail("Show answer")(c); return; }
      if (await c.p.tapText("Show answer")) { await sleep(150); await c.p.tapText("Good"); continue; }
      if (await c.p.eval<boolean>(`!!document.querySelector(".main input")`)) { await c.p.tap(".main input"); await c.p.key("Enter"); await sleep(200); await c.p.tapText("Good"); continue; }
      break;
    }
    c.fail("No kanji card came up");
  } },
  { id: "sounds", name: "Sounds (Polish)", lang: "pl", hash: "#script/sounds", bottom: true },
  { id: "pairs", name: "Minimal pairs", hash: "#script/pairs", bottom: true },
  { id: "pairs-keys", name: "Minimal pairs with the keyboard: 1 picks, Enter goes on (Mac)", hash: "#script/pairs", on: ["mac"], steps: async ({ p, fail }) => {
    await p.key("1"); await sleep(300);
    if (!(await p.eval<boolean>(`!!document.querySelector(".quiz-after")`))) return fail("1 didn't pick");
    await p.key("Enter"); await sleep(300);
    if (await p.eval<boolean>(`!!document.querySelector(".quiz-after")`)) return fail("Enter didn't go on");
    await p.key("2"); await sleep(300);
  } },
  { id: "grammar", name: "Grammar: topics", hash: "#grammar", bottom: true, core: true },
  { id: "topic", name: "A grammar lesson", hash: (c) => (c.ids.topic ? `#grammar/${enc(c.ids.topic)}` : null), bottom: true, core: true },
  { id: "topic-empty", name: "A grammar topic without its lesson", hash: (c) => (c.ids.topicNoLesson ? `#grammar/${enc(c.ids.topicNoLesson)}` : null) },
  { id: "practice", name: "Grammar practice: a drill", hash: (c) => (c.ids.topic ? `#grammar/${enc(c.ids.topic)}/practice` : null) },
  { id: "practice-wrong", name: "Grammar practice: a wrong answer", hash: (c) => (c.ids.topic ? `#grammar/${enc(c.ids.topic)}/practice` : null), steps: async ({ p, fail }) => {
    if (!(await p.tap(".main input"))) return fail("No answer field");
    await p.type("xyz"); await sleep(200);
    if (!(await p.tapText("Check"))) fail("No Check button");
    await sleep(500);
  } },

  { id: "forms", name: "Grammar: Forms, the chapters", hash: (c) => (c.ids.chapter ? "#grammar/forms" : null), bottom: true },
  { id: "chapter", name: "A Forms chapter", hash: (c) => (c.ids.chapter ? `#grammar/${enc(`forms/${c.ids.chapter}`)}` : null), bottom: true },
  { id: "chapter-practice", name: "Forms practice: the answer shown", hash: (c) => (c.ids.chapter ? `#grammar/${enc(`forms/${c.ids.chapter}/practice`)}` : null), steps: async ({ p, fail }) => {
    if (!(await p.tap(".main input"))) return fail("No drill");
    if (!(await p.tapText("Show me"))) return fail("No Show me button");
    await sleep(500);
    if (!(await p.eval<boolean>(`!!document.querySelector(".drill-back")`))) fail("The answer didn't show");
  } },
  { id: "sidebar-end", name: "The sidebar scrolled to its end (Grammar, the sync button)", hash: "#today", on: ["tablet", "mac"], core: true, steps: async ({ p, fail }) => {
    await p.eval(`(() => { const s = document.querySelector(".sidebar"); s.scrollTop = s.scrollHeight; })()`);
    await sleep(300);
    const ok = await p.eval<string[]>(`[".side-nav a.side-sub[href='#grammar']", ".side-foot button"].filter((q) => {
      const e = document.querySelector(q); if (!e) return true;
      const r = e.getBoundingClientRect(); return r.bottom > innerHeight || r.top < 0;
    })`);
    if (ok.length) fail("Not reachable in the sidebar: " + ok.join(", "));
  } },
  { id: "keys-sheet", name: "Keyboard shortcuts: ? opens them, this screen's first; ? again closes (Mac)", hash: "#review", on: ["mac"], bottom: false, steps: async ({ p, fail }) => {
    if (await p.eval<boolean>(`document.activeElement?.tagName === "INPUT"`)) {
      await p.key("?", 8); await sleep(300);
      if (await p.eval<boolean>(`!!document.querySelector("dialog[open]")`)) return fail("? opened the shortcuts while typing an answer");
      await p.key("Escape"); // leaves the answer box
    }
    await p.key("?", 8); await sleep(500);
    if (!(await p.eval<boolean>(`!!document.querySelector("dialog[open] .keys-sheet")`))) return fail("? didn't open the shortcuts");
    if ((await p.eval<string>(`document.querySelector("dialog[open] .keys-group.here h3")?.textContent ?? ""`)).indexOf("Review") !== 0) fail("Review's shortcuts aren't first");
    await p.key("?", 8); await sleep(500);
    if (await p.eval<boolean>(`!!document.querySelector("dialog[open]")`)) fail("? again didn't close them");
    if (!(await p.tap(".side-foot .keys-link"))) return fail("No shortcuts button in the sidebar");
    await sleep(500);
  } },
  // ── settings ──
  { id: "settings", name: "Settings", hash: "#today", steps: settings, bottom: false, core: true },
  ...(["Voice", "Claude", "Sync", "Look"] as const).flatMap((tab) => {
    const open = async (c: Ctx) => {
      await settings(c);
      if (!(await c.p.tapText(tab, "dialog[open] .settings-tabs"))) c.fail(`No ${tab} tab`);
      await sleep(400);
    };
    return [
      { id: `settings-${tab.toLowerCase()}`, name: `Settings: ${tab}`, hash: "#today", steps: open, bottom: false },
      { id: `settings-${tab.toLowerCase()}-end`, name: `Settings: ${tab}, scrolled to the end`, hash: "#today", steps: async (c: Ctx) => {
        await open(c);
        await c.p.eval(SCROLL_SHEET_END);
        await sleep(400);
      } },
    ];
  }),
  { id: "settings-end", name: "Settings: Study, scrolled to the end", hash: "#today", steps: async (c) => {
    await settings(c);
    await c.p.eval(SCROLL_SHEET_END);
    await sleep(400);
  } },
];

/** The screens each language gets (on the phone and the Mac, light). */
const SWEEP = ["today", "review-shown", "read", "reader", "reader-word", "read-done", "chat", "chat-open", "words", "word", "script", "script-set", "grammar", "topic", "practice", "forms", "chapter", "chapter-practice", "build-session", "build-teach", "build-pieces"];

export const SCREENS: (Screen & { sweep?: boolean })[] = [
  ...base,
  ...SWEEP_LANGS.filter((l) => l !== MAIN).flatMap((lang) => base.filter((s) => SWEEP.includes(s.id)).map((s) => ({ ...s, id: `${lang}-${s.id}`, name: `${s.name} · ${lang}`, lang, core: false, sweep: true }))),
];
