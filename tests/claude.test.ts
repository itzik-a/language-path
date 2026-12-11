import { afterEach, describe, expect, it } from "vitest";
import { annotate, ClaudeError, describeWords, glossWords, setFetchForTests, writeStory } from "../src/lib/claude";
import { setPrefs } from "../src/lib/prefs";
import { sentenceText } from "../src/lib/tokens";
import { getState } from "../src/state/store";

type Sent = { url: string; headers: Headers; body: Record<string, unknown> };

function fake(payload: unknown, opts: { status?: number; stop?: string } = {}) {
  const sent: Sent[] = [];
  setFetchForTests((async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
    if (opts.status && opts.status !== 200) {
      return new Response(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }), { status: opts.status, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({
      id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5",
      content: [{ type: "text", text: JSON.stringify(payload) }],
      stop_reason: opts.stop ?? "end_turn", stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 },
    }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch);
  return sent;
}

const tok = (t: string, l = "", g = "", r = "", x = "") => ({ t, l, g, r, x });

afterEach(() => setFetchForTests(undefined));

describe("Claude jobs", () => {
  it("writes a story: structured output, Opus 5.5 with fallback, cleaned tokens", async () => {
    setPrefs({ claudeKey: "sk-ant-test", model: "claude-opus-5-5" });
    const sent = fake({
      title: "Kot", title_tr: "The cat", new_words: ["spać"],
      sentences: [{ tokens: [tok("Kot", "kot", "cat"), tok("śpi", "spać", "sleeps"), tok(".")], tr: "The cat sleeps." }],
    });
    const r = await writeStory("pl", { level: "beginner", known: "kot", topic: "cats", lines: 3, newWords: 1 });
    expect(sentenceText(r.sentences[0])).toBe("Kot śpi.");
    expect(r.sentences[0].tokens[2]).toEqual({ t: "śpi", l: "spać", g: "sleeps" });
    expect(r.sentences[0].tokens[3]).toEqual({ t: "." });
    const req = sent[0];
    expect(req.url).toContain("/v1/messages");
    expect(req.body.model).toBe("claude-opus-5-5");
    expect(req.body.fallbacks).toBe("default");
    expect(req.headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    expect(req.headers.get("authorization")).toBe("Bearer sk-ant-test");
    expect((req.body.output_config as { format: { type: string } }).format.type).toBe("json_schema");
    expect((req.body.output_config as { effort: string }).effort).toBe("medium");
  });

  it("counts each answer's calls and cost toward this month", async () => {
    setPrefs({ claudeKey: "sk-ant-test", model: "claude-opus-5-5" });
    const before = getState().usage.reduce((n, x) => n + x.calls, 0);
    const usdBefore = getState().usage.reduce((n, x) => n + x.usd, 0);
    fake({ title_tr: "Yes", sentences: [{ tokens: [tok("Tak", "tak", "yes"), tok(".")], tr: "Yes." }] });
    await annotate("pl", ["Tak."]);
    const usage = getState().usage;
    expect(usage.reduce((n, x) => n + x.calls, 0)).toBe(before + 1);
    expect(usage.reduce((n, x) => n + x.usd, 0) - usdBefore).toBeCloseTo((10 * 4 + 10 * 20) / 1e6, 8); // 10 in, 10 out on Opus 5.5
    expect(usage[0].id).toMatch(/^u_\d{4}-\d{2}_/);
    expect(usage[0].inTok).toBeGreaterThanOrEqual(10); // prompt tokens counted, for the share read from the cache
  });

  it("annotates in chunks and keeps Japanese readings", async () => {
    setPrefs({ claudeKey: "sk-ant-test", model: "claude-haiku-5-5" });
    const sent = fake({ title_tr: "Water", sentences: [{ tokens: [tok("水", "水", "water", "みず"), tok("を", "を", "(object)"), tok("飲む", "飲む", "drink", "のむ"), tok("。")], tr: "I drink water." }] });
    const r = await annotate("ja", ["水を飲む。"]);
    expect(r.sentences[0].tokens[0]).toEqual({ t: "水", l: "水", g: "water", r: "みず" });
    expect(sent[0].body.fallbacks).toBeUndefined(); // Haiku has no server-side fallback
  });

  it("passes on what the API said about a server error", async () => {
    setPrefs({ claudeKey: "sk-ant-test", model: "claude-opus-5-5" });
    setFetchForTests((async () => new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }),
      { status: 529, headers: { "content-type": "application/json", "x-should-retry": "false" } })) as typeof fetch);
    await expect(annotate("pl", ["Tak."])).rejects.toThrow("Claude had a problem (529: Overloaded). Try again.");
  });

  it("explains errors in plain words", async () => {
    setPrefs({ claudeKey: "sk-ant-bad" });
    fake({}, { status: 401 });
    await expect(annotate("pl", ["Tak."])).rejects.toThrow(ClaudeError);
    await expect(annotate("pl", ["Tak."])).rejects.toThrow(/API key/);
  });

  it("reports a refusal", async () => {
    setPrefs({ claudeKey: "sk-ant-test", model: "claude-opus-5-5" });
    fake({ title_tr: "", sentences: [] }, { stop: "refusal" });
    await expect(annotate("pl", ["Tak."])).rejects.toThrow(/declined/);
  });
});

import { chatTurn } from "../src/lib/claude";
describe("next common words", () => {
  it("sends the frequency list's next lemmas and cleans the entries", async () => {
    setPrefs({ claudeKey: "sk-ant-test", model: "claude-opus-5-5" });
    const sent = fake({
      words: [{
        lemma: "kawa", reading: "", translit: "", gloss: "coffee", pos: "noun (f)", note: "", root: "", hebrew: "",
        example: { tokens: [tok("Piję", "pić", "I drink"), tok("kawę", "kawa", "coffee (acc.)"), tok(".")], tr: "I drink coffee." },
      }],
    });
    const r = await describeWords("pl", { level: "beginner", lemmas: ["kawa", "Marek", "herbata"], want: 2 });
    expect(r[0].lemma).toBe("kawa");
    expect(sentenceText(r[0].example)).toBe("Piję kawę.");
    const user = (sent[0].body.messages as { content: string }[])[0].content;
    expect(user).toContain("kawa, Marek, herbata");
    expect(user).toContain("at most 2");
    expect((sent[0].body.output_config as { format: { type: string } }).format.type).toBe("json_schema");
  });
});

describe("meanings for imported words", () => {
  it("numbers the words with their readings and drops answers that don't match a number", async () => {
    setPrefs({ claudeKey: "sk-ant-test", model: "claude-opus-5-5" });
    const sent = fake({ words: [
      { n: 1, gloss: "cat", pos: "noun", reading: "ねこ", translit: "neko" },
      { n: 2, gloss: "money; gold", pos: "noun", reading: "かね", translit: "kane" },
      { n: 7, gloss: "stray", pos: "noun", reading: "", translit: "" },
      { n: 3, gloss: "", pos: "", reading: "", translit: "" },
    ] });
    const r = await glossWords("ja", { level: "beginner", words: [{ lemma: "猫", reading: "ねこ" }, { lemma: "金", reading: "きむ" }, { lemma: "は" }] });
    expect(r.map((w) => w.n)).toEqual([1, 2]);
    const user = (sent[0].body.messages as { content: string }[])[0].content;
    expect(user).toContain("1. 猫 (ねこ)");
    expect(user).toContain("2. 金 (きむ)");
    expect(user).toContain("3. は");
    expect((sent[0].body.output_config as { format: { type: string } }).format.type).toBe("json_schema");
  });
});

describe("conversation", () => {
  it("returns the reply and a correction of my line", async () => {
    setPrefs({ claudeKey: "sk-ant-test", model: "claude-opus-5-5" });
    const sent = fake({
      fix: { needed: true, better: "Poproszę kawę.", why: "kawa → kawę: the object takes the accusative.", topic: "pl-acc" },
      reply: { tokens: [tok("Proszę", "proszę", "here you are"), tok(" "), tok("bardzo", "bardzo", "very"), tok("!")], tr: "Here you are!" },
      heard: [],
    });
    const r = await chatTurn("pl", { level: "beginner", known: "kawa", scenario: "café", lines: [{ who: "them", text: "Dzień dobry!" }, { who: "me", text: "Poproszę kawa." }] });
    expect(r.fix).toEqual({ better: "Poproszę kawę.", why: "kawa → kawę: the object takes the accusative." }); // no topic list given: no topic
    expect(sentenceText(r.reply)).toBe("Proszę bardzo!");
    expect(JSON.stringify(sent[0].body.messages)).toContain("Learner: Poproszę kawa.");
    // the system prompt is cached: every turn of a chat sends the same one
    const system = sent[0].body.system as { type: string; text: string; cache_control?: { type: string } }[];
    expect(system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(system[0].text).toContain("café");
  });
  it("leaves out a correction that isn't needed", async () => {
    setPrefs({ claudeKey: "sk-ant-test" });
    fake({ fix: { needed: false, better: "", why: "", topic: "" }, reply: { tokens: [tok("Tak", "tak", "yes"), tok(".")], tr: "Yes." }, heard: [] });
    const r = await chatTurn("pl", { level: "", known: "", scenario: "x", lines: [] });
    expect(r.fix).toBeUndefined();
  });
});

import { moreDrills, reviewChat, writeLesson } from "../src/lib/claude";
import { topicById, topicsFor } from "../src/data/grammar";

/** A streamed answer (server-sent events), as messages.stream() expects. */
function fakeStream(payload: unknown) {
  const sent: Sent[] = [];
  setFetchForTests((async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
    const text = JSON.stringify(payload);
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    const body = [
      ev("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }),
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } }),
      ev("content_block_stop", { index: 0 }),
      ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 10 } }),
      ev("message_stop", {}),
    ].join("");
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch);
  return sent;
}

const drillRaw = (sentence: string, answer: string, reading = "", answer_reading = "") => ({ sentence, base: "kawa", hint: "accusative", answer, alts: [], tr: "I'd like a coffee.", why: "-a → -ę", reading, answer_reading });

describe("grammar", () => {
  it("writes a lesson with Opus, streamed, whatever the model setting", async () => {
    setPrefs({ claudeKey: "sk-ant-test", model: "claude-haiku-5-5" });
    const sent = fakeStream({
      intro: ["The **accusative** is for objects.", ""],
      tables: [{ title: "Endings", cols: ["gender", "nominative", "accusative"], rows: [{ head: "feminine", cells: ["kawa", "kawę"] }], note: "" }],
      examples: [{ sentence: { tokens: [tok("Poproszę", "prosić", "I'd like"), tok(" "), tok("kawę", "kawa", "coffee (acc.)"), tok(".")], tr: "A coffee, please." }, focus: ["kawę"] }],
      compare: "",
      mistakes: [{ wrong: "Poproszę kawa.", right: "Poproszę kawę.", why: "object → accusative" }],
      drills: [drillRaw("Poproszę ___.", "kawę"), drillRaw("No gap here.", "x")],
    });
    const r = await writeLesson("pl", topicById("pl", "pl-acc")!, { level: "beginner", known: "kawa" });
    expect(sent[0].body.model).toBe("claude-opus-5-5");
    expect(sent[0].body.stream).toBe(true);
    expect((sent[0].body.output_config as { effort: string }).effort).toBe("high");
    expect(sent[0].body.max_tokens).toBe(64000); // thinking at effort high counts toward it
    expect(r.intro).toEqual(["The **accusative** is for objects."]);
    expect(r.examples[0].focus).toEqual([2]);
    expect(r.tables[0].note).toBeUndefined();
    expect(r.drills).toHaveLength(1); // the one without ___ is dropped
    expect(r.drills[0]).toMatchObject({ sentence: "Poproszę ___.", answer: "kawę", base: "kawa" });
    expect(r.drills[0].id).toMatch(/-1$/);
  });

  it("asks for more drills without repeating the ones I have", async () => {
    setPrefs({ claudeKey: "sk-ant-test" });
    const sent = fake({ drills: [drillRaw("Mam ___.", "kawę")] });
    const have = [{ id: "a-1", sentence: "Poproszę ___.", base: "kawa", hint: "acc", answer: "kawę", alts: [], tr: "", why: "" }];
    const r = await moreDrills("pl", topicById("pl", "pl-acc")!, { level: "", known: "", have });
    expect(JSON.stringify(sent[0].body.messages)).toContain("Poproszę ___. → kawę");
    expect(r[0].id).not.toBe("a-1");
    expect(r[0].reading).toBeUndefined();
  });

  it("keeps a Japanese drill's readings", async () => {
    setPrefs({ claudeKey: "sk-ant-test" });
    fake({ drills: [drillRaw("水を ___。", "飲みます", "みずを ___。", "のみます")] });
    const r = await moreDrills("ja", topicById("ja", "ja-masu")!, { level: "", known: "", have: [] });
    expect(r[0]).toMatchObject({ reading: "みずを ___。", answerReading: "のみます" });
  });

  it("tags a chat review's points with a known topic only", async () => {
    setPrefs({ claudeKey: "sk-ant-test" });
    const sent = fake({ summary: "Good.", points: [
      { said: "Poproszę kawa.", better: "Poproszę kawę.", tr: "", why: "acc.", topic: "pl-acc" },
      { said: "a", better: "b", tr: "", why: "", topic: "made-up" },
    ], words: [] });
    const r = await reviewChat("pl", { level: "", known: "", scenario: "café", lines: [], topics: topicsFor("pl") });
    expect(r.points.map((p) => p.topic)).toEqual(["pl-acc", ""]);
    expect(sent[0].body.system).toContain("pl-acc = Accusative");
  });
});

import { wordForms } from "../src/lib/claude";
describe("all forms of a word", () => {
  const table = { title: "Present", cols: ["person", "form"], rows: [{ head: "ja", cells: ["mówię"] }], note: "" };
  const chapters = [{ id: "pl-f-v-present", title: "Present tense" }, { id: "pl-f-n-masc", title: "Masculine nouns" }];

  it("sends the chapter list on Opus and keeps a chapter the book has, with its rule", async () => {
    setPrefs({ claudeKey: "sk-ant-test", model: "claude-haiku-5-5" });
    const sent = fake({ lemma: "mówić", gloss: "to speak", tables: [table], note: "", chapter: " pl-f-v-present ", rule: "-ić verb: mówię, mówisz" });
    const r = await wordForms("pl", { lemma: "mówi", gloss: "" }, "beginner", chapters);
    expect(sent[0].body.model).toBe("claude-opus-5-5");
    const user = JSON.stringify(sent[0].body.messages);
    expect(user).toContain("Give every form of: mówi.");
    expect(user).toContain("pl-f-v-present: Present tense");
    expect(r).toMatchObject({ lemma: "mówić", gloss: "to speak", chapter: "pl-f-v-present", rule: "-ić verb: mówię, mówisz" });
    expect(r.tables[0].rows[0].cells).toEqual(["mówię"]);
  });

  it("drops a chapter the book doesn't have, and keeps the typed word when no lemma comes back", async () => {
    setPrefs({ claudeKey: "sk-ant-test" });
    const sent = fake({ lemma: "", gloss: "", tables: [], note: "", chapter: "pl-f-made-up", rule: "whatever" });
    const r = await wordForms("pl", { lemma: "kot", gloss: "cat", pos: "noun" }, "", chapters);
    expect(JSON.stringify(sent[0].body.messages)).toContain("Give every form of: kot (cat, noun).");
    expect(r).toMatchObject({ lemma: "kot", chapter: "", rule: "" });
  });
});

describe("the mic heard", () => {
  const reply = { tokens: [tok("Tak", "tak", "yes"), tok(".")], tr: "Yes." };
  const noFix = { needed: false, better: "", why: "", topic: "" };

  it("tells Claude a line was said, with the recogniser's other guesses, and keeps flags for words in it", async () => {
    setPrefs({ claudeKey: "sk-ant-test" });
    const sent = fake({ fix: noFix, reply, heard: [
      { heard: "mosze", meant: "może", lemma: "móc" },
      { heard: "kot", meant: "kot", lemma: "kot" }, // the same word: not a flag
      { heard: "pies", meant: "pięć", lemma: "pięć" }, // not in my line
    ] });
    const r = await chatTurn("pl", { level: "", known: "", scenario: "x", lines: [
      { who: "them", text: "Co robisz?" },
      { who: "me", text: "Mosze kot śpi", spoken: true, alts: ["Może kot śpi"] },
    ] });
    const user = JSON.stringify(sent[0].body.messages);
    expect(user).toContain("Learner (said aloud");
    expect(user).toContain("Może kot śpi");
    expect(r.heard).toEqual([{ heard: "mosze", meant: "może", lemma: "móc" }]);
  });

  it("drops flags on a typed line", async () => {
    setPrefs({ claudeKey: "sk-ant-test" });
    const sent = fake({ fix: noFix, reply, heard: [{ heard: "mosze", meant: "może", lemma: "móc" }] });
    const r = await chatTurn("pl", { level: "", known: "", scenario: "x", lines: [{ who: "me", text: "Mosze kot śpi" }] });
    expect(JSON.stringify(sent[0].body.messages)).not.toContain("said aloud");
    expect(r.heard).toEqual([]);
  });
});
