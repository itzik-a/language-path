import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setFetchForTests, writeBuild } from "../src/lib/claude";
import { spokenMatch } from "../src/lib/check";
import { topicsFor } from "../src/data/grammar";
import { merge } from "../src/lib/merge";
import { setPrefs } from "../src/lib/prefs";
import { queue, SPEAK_NEW_PER_DAY } from "../src/lib/queue";
import { Rating } from "../src/lib/srs";
import { grade } from "../src/state/actions";
import {
  buildId, buildsForTopic, buildsOf, currentBuild, englishSpoken, hasBuild, sessionReadings, missStep, nextBuildN, noteParts, notePlain, pieceParts, saveBuild, setBuildAt, speakCardId, thinkSeconds,
} from "../src/state/build";
import { defaults, getState, normalize, replaceState } from "../src/state/store";
import { SEED_BUILDS, seedBuilds } from "../src/data/builds";
import { stripHarakat } from "../src/lib/langs";
import type { BuildStep } from "../src/types";

const step = (en: string, answer: string, extra: Partial<BuildStep> = {}): BuildStep => ({ note: "", en, answer, alts: [], ...extra });
const body = (n = 3) => ({
  title: "I want", pieces: ["θέλω = I want"], topics: ["el-present"],
  steps: Array.from({ length: n }, (_, i) => step(`I want ${i}`, `θέλω ${i}`)),
});

beforeEach(() => replaceState(defaults()));
afterEach(() => setFetchForTests(undefined));

describe("build-up sessions", () => {
  it("starts with the five beginner languages", () => {
    expect(["el", "ar", "pl", "ja", "pt"].every((l) => hasBuild(l as never))).toBe(true);
    expect(hasBuild("es")).toBe(false);
  });

  it("numbers sessions in order and carries on with the first not finished", () => {
    expect(nextBuildN(getState(), "el")).toBe(1);
    const a = saveBuild("el", 1, body(), "", "claude-opus-5-5");
    saveBuild("el", 2, body(), "food", "claude-opus-5-5");
    expect(a).toBe(buildId("el", 1));
    expect(nextBuildN(getState(), "el")).toBe(3);
    expect(currentBuild(getState(), "el")!.n).toBe(1);
    setBuildAt(a, 2);
    expect(currentBuild(getState(), "el")!.at).toBe(2);
    setBuildAt(a, 3); // past the last step: done, and starts at the top next time
    const b1 = getState().builds.find((b) => b.id === a)!;
    expect(b1.doneAt).toBeTruthy();
    expect(b1.at).toBe(0);
    expect(currentBuild(getState(), "el")!.n).toBe(2);
    expect(buildsOf(getState(), "el")[1].wish).toBe("food");
    expect(buildsForTopic(getState(), "el", "el-present")).toHaveLength(2);
  });

  it("turns a missed step into one Say it card, capped per day in the reviews", () => {
    const id = saveBuild("pl", 1, body(SPEAK_NEW_PER_DAY + 3), "", "claude-opus-5-5");
    expect(missStep(id, 0)).toBe(true);
    expect(missStep(id, 0)).toBe(false); // once
    const c = getState().cards.find((x) => x.id === speakCardId(id, 0))!;
    expect(c.kind).toBe("speak");
    expect(c.step!.step.answer).toBe("θέλω 0");
    expect(getState().builds.find((b) => b.id === id)!.missed).toEqual([0]);
    for (let i = 1; i < SPEAK_NEW_PER_DAY + 3; i++) missStep(id, i);
    expect(queue(getState(), "pl").fresh.filter((x) => x.kind === "speak")).toHaveLength(SPEAK_NEW_PER_DAY);
    for (const x of getState().cards.filter((y) => y.kind === "speak").slice(0, SPEAK_NEW_PER_DAY)) grade(x.id, Rating.Good);
    expect(queue(getState(), "pl").fresh.filter((x) => x.kind === "speak")).toHaveLength(0); // the day's 10 are used up
  });

  it("syncs sessions per item and loads older copies without them", () => {
    const old = { ...defaults() } as Record<string, unknown>;
    delete old.builds;
    expect(normalize(old).builds.map((b) => b.id)).toEqual(SEED_BUILDS.map((b) => b.id)); // only the shipped ones
    const a = { ...defaults(), builds: [{ id: "b_el_1", updatedAt: 5, lang: "el" as const, n: 1, ...body(), at: 2, missed: [], model: "m", writtenOn: "2026-12-02" }] };
    const b = { ...defaults(), builds: [{ ...a.builds[0], updatedAt: 9, at: 1 }] };
    expect(merge(a, b).builds[0].at).toBe(1);
    expect(merge(a, { ...defaults(), builds: undefined } as never).builds).toHaveLength(1);
  });

  it("checks a spoken answer loosely and leaves longer answers more time", () => {
    expect(spokenMatch("el", "Θέλω καφέ", ["θέλω καφέ."])).toBe("right");
    expect(spokenMatch("el", "θελω καφε", ["Θέλω καφέ"])).toBe("right"); // accents don't count
    expect(spokenMatch("pl", "Chce kawę", ["Chcę kawę."])).toBe("right");
    expect(spokenMatch("pt", "eu quero um café por favor", ["Quero um café, por favor."])).toBe("right"); // an extra pronoun
    expect(spokenMatch("pt", "quero um café", ["Quero um café, por favor."])).toBe("close");
    expect(spokenMatch("pt", "bom dia", ["Quero um café, por favor."])).toBe("off");
    expect(spokenMatch("ja", "コーヒーをください", ["コーヒーをください。", "こーひーをください"])).toBe("right");
    expect(spokenMatch("ar", "أريد قهوة", ["أُرِيدُ قَهْوَةً"])).toBe("right"); // harakat don't count
    expect(spokenMatch("pl", "", ["Tak."])).toBe("off");
    const short = step("yes", "ναι"), long = step("I'd like to go to the sea tomorrow", "Θα ήθελα να πάω στη θάλασσα αύριο");
    expect(thinkSeconds(long, "normal")).toBeGreaterThan(thinkSeconds(short, "normal"));
    expect(thinkSeconds(short, "long")).toBeGreaterThan(thinkSeconds(short, "short"));
  });
});

/** A streamed answer (server-sent events), as messages.stream() expects. */
function fakeStream(payload: unknown) {
  const sent: { body: Record<string, unknown> }[] = [];
  setFetchForTests((async (_url: string | URL | Request, init?: RequestInit) => {
    sent.push({ body: JSON.parse(String(init?.body)) });
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    return new Response([
      ev("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }),
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: JSON.stringify(payload) } }),
      ev("content_block_stop", { index: 0 }),
      ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 10 } }),
      ev("message_stop", {}),
    ].join(""), { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch);
  return sent;
}

describe("writing a session", () => {
  it("asks Opus, streamed, with the earlier sessions' pieces, and cleans the steps", async () => {
    setPrefs({ claudeKey: "sk-ant-test", model: "claude-haiku-5-5" });
    const raw = (en: string, answer: string, reading = "", fresh = "") => ({ note: "", en, answer, alts: [" "], reading, fresh });
    const sent = fakeStream({
      title: " Wanting things ", pieces: ["أُرِيدُ = I want", " "], topics: ["ar-pronouns", "made-up"],
      steps: [{ ...raw("I want", "أُرِيدُ", " urīdu ", "أُرِيدُ = I want"), note: " Hebrew has רוצה. " }, raw("", "x"), raw("I want coffee", "أُرِيدُ قَهْوَةً", "urīdu qahwatan")],
    });
    const r = await writeBuild("ar", {
      level: "from zero", known: "قهوة", n: 2, before: [{ n: 1, title: "Hello", pieces: ["مَرْحَبًا = hello"] }], wish: "ordering in a café", topics: topicsFor("ar"),
    });
    const req = sent[0].body;
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.stream).toBe(true);
    const user = (req.messages as { content: string }[])[0].content;
    expect(user).toContain("Write session 2");
    expect(user).toContain("1. Hello: مَرْحَبًا = hello");
    expect(user).toContain("ordering in a café");
    expect(String(req.system)).toContain("Hebrew");
    expect(String(req.system)).toContain("Teach first, then let the learner build");
    expect(String(req.system)).toContain("[[أَنْتِ|anti]]"); // Arabic marks carry Latin letters
    expect(r.title).toBe("Wanting things");
    expect(r.pieces).toEqual(["أُرِيدُ = I want"]);
    expect(r.topics.every((t) => topicsFor("ar").some((x) => x.id === t))).toBe(true);
    expect(r.steps).toHaveLength(2); // the one without English is dropped
    expect(r.steps[0]).toEqual({ note: "Hebrew has רוצה.", en: "I want", answer: "أُرِيدُ", alts: [], reading: "urīdu", fresh: "أُرِيدُ = I want" });
  });
});

describe("notes and pieces", () => {
  it("splits a marked note into English and the language's words, with readings; Hebrew is its own part", () => {
    expect(noteParts("ar", "Say [[أَنْتِ|anti]] to a woman (Hebrew את).")).toEqual([
      { kind: "en", text: "Say " }, { kind: "x", text: "أَنْتِ", reading: "anti" }, { kind: "en", text: " to a woman (Hebrew " },
      { kind: "he", text: "את" }, { kind: "en", text: ")." },
    ]);
    expect(noteParts("pl", "Coffee is [[kawa]], so [[Poproszę kawę.]]").filter((p) => p.kind === "x").map((p) => p.text)).toEqual(["kawa", "Poproszę kawę."]);
    expect(noteParts("ja", "[[水|みず]] is water.")[0]).toEqual({ kind: "x", text: "水", reading: "みず" });
  });

  it("finds the language's words in older notes without marks, by script", () => {
    expect(noteParts("ar", "The word for 'and' is وَ, so هَذَا كِتَابٌ.").filter((p) => p.kind === "x").map((p) => p.text)).toEqual(["وَ", "هَذَا كِتَابٌ"]);
    expect(noteParts("ru", "Молоко́ means milk.")[0]).toEqual({ kind: "x", text: "Молоко́" });
    expect(noteParts("ja", "So これはペンです.")[1]).toEqual({ kind: "x", text: "これはペンです" });
    expect(noteParts("pl", "Kawa means coffee.")).toEqual([{ kind: "en", text: "Kawa means coffee." }]); // Latin script: can't tell
    expect(notePlain("ar", "Say [[أَنْتِ|anti]].")).toBe("Say أَنْتِ.");
  });

  it("never leaves Hebrew or the language's script for the English voice", () => {
    // a lone letter outside the marks goes to the language's voice; Hebrew (also marked by mistake, or in
    // presentation forms) is never spoken
    const parts = noteParts("ar", "'Yes' is [[نَعَمْ|naʿam]]. The sound in the middle is ع, the throaty Hebrew ע, as in [[אֱמֶת|emet]] and \uFB2Aמע.");
    expect(parts.filter((p) => p.kind === "en").some((p) => /[\u0590-\u05FF\u0600-\u06FF\uFB1D-\uFB4F]/.test(p.text))).toBe(false);
    expect(parts.filter((p) => p.kind === "x").map((p) => p.text)).toEqual(["نَعَمْ", "ع"]);
    expect(parts.filter((p) => p.kind === "he").map((p) => p.text)).toEqual(["ע", "אֱמֶת", "\uFB2Aמע"]);
    expect(englishSpoken("ar", "I'm here. (Hebrew: אני פה)")).toBe("I'm here. (Hebrew: )");
    expect(englishSpoken("ar", "Is he here? (אני)")).toBe("Is he here?");
  });

  it("finds kana for a session's Japanese words, from its answers and marked notes", () => {
    const st = (note: string, answer: string, reading: string) => ({ note, en: "", answer, alts: [], reading });
    const r = sessionReadings({ steps: [st("[[水|みず]] is water. [[お茶|おちゃ]] is tea.", "水をください。", "みずをください。"), st("", "お茶", "おちゃ")] });
    expect(r.get("水")).toBe("みず");
    expect(r.get("お茶")).toBe("おちゃ");
    expect(r.get("水をください。")).toBe("みずをください。");
  });

  it("splits a piece at its first ' = '", () => {
    expect(pieceParts("أَنْتِ = you (to a woman)")).toEqual({ target: "أَنْتِ", en: "you (to a woman)" });
    expect(pieceParts("بَيْتٌ كَبِيرٌ = a big house: x = y")).toEqual({ target: "بَيْتٌ كَبِيرٌ", en: "a big house: x = y" });
    expect(pieceParts("no word for 'is'")).toEqual({ target: "", en: "no word for 'is'" });
  });
});

describe("sessions that come with the app", () => {
  const ar1 = SEED_BUILDS.find((b) => b.id === "b_ar_1")!;
  const removed = { ...ar1, seeded: undefined, title: "Claude's old one", updatedAt: Date.UTC(2026, 11, 14, 9), deletedAt: Date.UTC(2026, 11, 14, 9) };

  it("take the place of a removed Claude session, and win the merge with a device that still has it", () => {
    const got = seedBuilds([removed]);
    expect(got).toHaveLength(1);
    expect(got[0].title).toBe(ar1.title);
    expect(got[0].deletedAt).toBeUndefined();
    expect(merge({ ...defaults(), builds: [removed] }, { ...defaults(), builds: got }).builds[0].title).toBe(ar1.title);
  });

  it("leave a live session alone, and stay removed once I remove them", () => {
    const live = { ...removed, deletedAt: undefined };
    expect(seedBuilds([live])[0].title).toBe("Claude's old one");
    const gone = { ...ar1, deletedAt: Date.now(), updatedAt: Date.now() };
    expect(seedBuilds([gone])[0].deletedAt).toBe(gone.deletedAt);
    const going = { ...ar1, at: 12, updatedAt: Date.now() };
    expect(seedBuilds([going])[0].at).toBe(12);
  });

  it("are well formed: teach every new piece in a note, readings everywhere, Arabic fully vowelled", () => {
    for (const b of SEED_BUILDS) {
      expect(b.steps.length).toBeGreaterThanOrEqual(45);
      expect(b.steps.length).toBeLessThanOrEqual(60);
      for (const st of b.steps) {
        expect(st.en && st.answer && st.reading).toBeTruthy();
        if (st.fresh) expect(st.note).not.toBe("");
        if (b.lang === "ar") {
          // every letter carries a vowel mark, sukun, shadda or tanwin, except long vowels and the silent alif of al-
          for (const w of st.answer.split(/[\s،؟.]+/).filter(Boolean)) expect(w, st.answer).not.toBe(stripHarakat(w));
        }
      }
      expect(b.topics.every((t) => topicsFor(b.lang).some((x) => x.id === t))).toBe(true);
    }
  });

  it("never ask for an Arabic word that no note has said yet", () => {
    // a word counts as taught once a note has said it (al- and wa- may be put on by the learner)
    const bare = (w: string) => stripHarakat(w).replace(/^و(?=ال|[^ا])/, "").replace(/^ال/, "");
    const heard = new Set<string>();
    for (const st of ar1.steps) {
      for (const p of noteParts("ar", st.note)) if (p.kind === "x") p.text.split(/[\s،؟.]+/).filter(Boolean).forEach((w) => heard.add(bare(w)));
      for (const w of st.answer.split(/[\s،؟.]+/).filter(Boolean)) expect(heard.has(bare(w)) || heard.has(bare(w).replace(/ة$/, "")), `${st.en}: ${w}`).toBe(true);
    }
  });
});
