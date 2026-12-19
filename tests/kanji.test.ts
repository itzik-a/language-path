import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isJouyou, kanjiCover, kunParts, loadKanji, nextKanji, topFor, type KanjiData } from "../src/lib/kanji";
import { queue } from "../src/lib/queue";
import { Rating } from "../src/lib/srs";
import { addKanjiCards, grade, KANJI_KNOWN_DAYS, setLangSettings, setStatus, startNewKanji, undoGrade, unseenKanji } from "../src/state/actions";
import { defaults, getState, replaceState, update } from "../src/state/store";

let data: KanjiData;
beforeAll(async () => { data = (await loadKanji())!; });
beforeEach(() => replaceState(defaults()));

describe("kanji list", () => {
  it("has every jōyō kanji, most used first, with readings and examples", () => {
    expect(data.jouyou).toBe(2136);
    expect(data.list.filter(isJouyou).length).toBe(2136);
    expect(data.list.length).toBeGreaterThan(2136);
    const top = data.list.slice(0, 50).map((x) => x.k);
    for (const k of ["日", "人", "一", "大", "見", "行"]) expect(top).toContain(k);
    const hi = data.byChar.get("日")!;
    expect(hi.on).toContain("ニチ");
    expect(hi.means).toContain("day");
    expect(hi.ex.some((e) => e.w === "日本" && e.r === "にほん")).toBe(true);
    expect(data.byChar.get("人")!.ex[0]).toMatchObject({ w: "人", r: "ひと" });
    expect(data.list.filter((x) => x.rank <= 1000 && !x.ex.length)).toEqual([]);
  });

  it("knows how much a set of kanji covers", () => {
    expect(kanjiCover(data, [])).toBe(0);
    expect(kanjiCover(data, data.list.map((x) => x.k))).toBeCloseTo(1);
    expect(kanjiCover(data, data.list.slice(0, 500).map((x) => x.k))).toBeGreaterThan(0.7);
    expect(topFor(data, 0.9)).toBeGreaterThan(500);
    expect(topFor(data, 0.9)).toBeLessThan(1200);
  });

  it("splits kun readings for display", () => {
    expect(kunParts("た.べる")).toEqual({ pre: false, stem: "た", oku: "べる", post: false });
    expect(kunParts("-び")).toEqual({ pre: false, stem: "び", oku: "", post: true });
    expect(kunParts("ひと-")).toEqual({ pre: true, stem: "ひと", oku: "", post: false });
  });
});

describe("kanji cards", () => {
  it("picks kanji in words I'm learning first, then the most used, skipping known ones", () => {
    setLangSettings("ja", { knownKanji: "日人" });
    setStatus(["w_ja_水"], "learning");
    const next = nextKanji(data, getState(), 4);
    expect(next[0]).toEqual({ k: "水" }); // in a word I'm learning: no word to bring
    const ks = next.map((x) => x.k);
    expect(ks).not.toContain("日");
    expect(ks).not.toContain("人");
    expect(ks.slice(1)).toEqual(data.list.map((x) => x.k).filter((k) => k !== "日" && k !== "人" && k !== "水").slice(0, 3));
    expect(next.slice(1).every((x) => x.word && x.word.w.includes(x.k))).toBe(true);
  });

  it("brings each kanji outside my words with a word: one of my queued words, else its most common example", () => {
    const top = data.list[0];
    // nothing of mine has it: its first example word I don't have, whose other kanji I have
    update((s) => { s.words = s.words.filter((w) => w.lang !== "ja"); });
    const first = nextKanji(data, getState(), 1)[0];
    expect(first.k).toBe(top.k);
    expect(top.ex).toContainEqual(first.word);
    // a word of mine waiting in the queue with that kanji goes first
    update((s) => { s.words.push({ id: "w_ja_x" + top.k, updatedAt: 1, lang: "ja", lemma: "x" + top.k, reading: "えっくす", gloss: "test word", status: "new", rank: 5, source: "manual" }); });
    expect(nextKanji(data, getState(), 1)[0]).toEqual({ k: top.k, word: { w: "x" + top.k, r: "えっくす", g: "test word" } });
    // a word I know with it: no new word
    update((s) => { s.words.find((w) => w.id === "w_ja_x" + top.k)!.status = "known"; });
    expect(nextKanji(data, getState(), 1)[0]).toEqual({ k: top.k });
  });

  it("starts the word a new kanji comes with, counted in the day's new words", () => {
    update((s) => { s.words = s.words.filter((w) => w.lang !== "ja"); });
    expect(startNewKanji(data)).toBe(5);
    const st = getState();
    const kanjiWords = st.words.filter((w) => w.lang === "ja" && w.source === "kanji");
    expect(kanjiWords.length).toBeGreaterThan(0);
    expect(kanjiWords.every((w) => w.status === "learning" && w.gloss && w.startedOn)).toBe(true);
    for (const w of kanjiWords) expect(st.cards.some((c) => c.wordId === w.id && c.kind === "recog")).toBe(true);
    // every new kanji card has one of my learning words with it
    const learning = st.words.filter((w) => w.lang === "ja" && w.status === "learning").map((w) => w.lemma).join("");
    for (const c of st.cards.filter((x) => x.kind === "kanji")) expect(learning).toContain(c.kanji!);
  });

  it("has no radicals on their own", () => {
    for (const k of ["丶", "丿", "彡", "曰"]) expect(data.byChar.has(k)).toBe(false);
  });

  it("tops the unseen kanji cards up to the daily number, and the queue shows that many new a day", () => {
    expect(getState().settings.lang.ja.kanjiPerDay).toBe(5);
    expect(startNewKanji(data)).toBe(5);
    expect(unseenKanji(getState())).toBe(5);
    expect(startNewKanji(data)).toBe(0); // already 5 waiting
    addKanjiCards(["雨", "雪", "空"]);
    const fresh = queue(getState(), "ja").fresh.filter((c) => c.kind === "kanji");
    expect(fresh.length).toBe(5);
    expect(queue(getState(), "pl").fresh.some((c) => c.kind === "kanji")).toBe(false);
    setLangSettings("ja", { kanjiPerDay: 0 });
    expect(queue(getState(), "ja").fresh.filter((c) => c.kind === "kanji").length).toBe(0);
    expect(startNewKanji(data)).toBe(0);
  });

  it("puts a kanji I know well in Kanji I know, and Undo takes it out", () => {
    addKanjiCards(["雨"]);
    const id = "c_kanji_雨";
    update((s) => { const c = s.cards.find((x) => x.id === id)!; c.srs = { ...c.srs, state: 2, difficulty: 3, stability: KANJI_KNOWN_DAYS - 1, last_review: Date.now() - 30 * 86400_000, due: Date.now() - 86400_000, reps: 5 }; });
    const before = grade(id, Rating.Good)!;
    expect(getState().cards.find((x) => x.id === id)!.srs.stability).toBeGreaterThanOrEqual(KANJI_KNOWN_DAYS);
    expect(getState().settings.lang.ja.knownKanji).toContain("雨");
    undoGrade(before);
    expect(getState().settings.lang.ja.knownKanji).not.toContain("雨");
  });

  it("doesn't make a card twice", () => {
    expect(addKanjiCards(["雨", "雨"])).toBe(1);
    expect(addKanjiCards(["雨"])).toBe(0);
    expect(getState().cards.filter((c) => c.kind === "kanji").length).toBe(1);
  });
});
