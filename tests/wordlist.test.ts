import { beforeEach, describe, expect, it } from "vitest";
import { parseWordList, planImport } from "../src/lib/wordlist";
import { fillGlosses, importWordList, startNewWords } from "../src/state/actions";
import { defaults, getState, replaceState } from "../src/state/store";

beforeEach(() => replaceState(defaults()));

const migaku = (words: { word: string; reading: string; status: string }[]) =>
  JSON.stringify({ exported: "2026-12-05T12:00:00Z", language: "ja", totalWords: words.length, filters: ["KNOWN"], count: words.length, words: words.map((w) => ({ ...w, language: "ja" })) });

describe("reading word lists", () => {
  it("reads Migaku's JSON export: statuses, readings, empty entries left out", () => {
    const l = parseWordList("migaku_ja_known_words.json", migaku([
      { word: "猫", reading: "ねこ", status: "KNOWN" },
      { word: "ベッド", reading: "べっど", status: "KNOWN" },
      { word: "", reading: "", status: "KNOWN" },
      { word: "犬", reading: "いぬ", status: "LEARNING" },
      { word: "は", reading: "は", status: "IGNORED" },
      { word: "鏡", reading: "かがみ", status: "UNKNOWN" },
    ]));
    expect(l.lang).toBe("ja");
    expect(l.skipped).toBe(2);
    expect(l.words).toEqual([
      { word: "猫", reading: "ねこ", status: "known" },
      { word: "ベッド", reading: "べっど", status: "known" },
      { word: "犬", reading: "いぬ", status: "learning" },
      { word: "は", status: "ignored" },
    ]);
  });

  it("reads a CSV with a header, quoted fields included", () => {
    const l = parseWordList("words.csv", 'word,reading,status,language\n猫,ねこ,KNOWN,ja\n"犬",いぬ,LEARNING,ja\n');
    expect(l.lang).toBe("ja");
    expect(l.words.map((w) => [w.word, w.status])).toEqual([["猫", "known"], ["犬", "learning"]]);
  });

  it("reads one word a line as known, a reading after a tab", () => {
    const l = parseWordList("known.txt", "kot\npies\n\n猫\tねこ\n");
    expect(l.words).toEqual([{ word: "kot", status: "known" }, { word: "pies", status: "known" }, { word: "猫", reading: "ねこ", status: "known" }]);
  });

  it("says so when a file isn't a list", () => {
    expect(() => parseWordList("x.json", '{"a":1}')).toThrow(/isn't a word list/);
    expect(() => parseWordList("x.json", "{oops")).toThrow(/isn't a word list/);
  });
});

describe("importing a list", () => {
  it("adds known words without cards, marks queued ones known, keeps words I'm learning", () => {
    startNewWords("ja", 1); // 私 is learning
    const before = getState();
    const queued = before.words.find((w) => w.lang === "ja" && w.status === "new")!;
    const list = parseWordList("m.json", migaku([
      { word: "私", reading: "わたし", status: "KNOWN" },
      { word: queued.lemma, reading: "", status: "KNOWN" },
      { word: "議員", reading: "ぎいん", status: "KNOWN" },
      { word: "良い", reading: "よい", status: "KNOWN" },
      { word: "良い", reading: "いい", status: "KNOWN" },
      { word: "ベッド", reading: "べっど", status: "KNOWN" },
      { word: "鏡", reading: "かがみ", status: "LEARNING" },
    ]));
    const plan = planImport(before, "ja", list);
    expect(plan.keptLearning).toBe(1);
    expect(plan.dupes).toBe(1);
    expect(plan.change).toEqual([{ id: queued.id, status: "known", front: false }]);
    expect(plan.add.map((x) => [x.word, x.status])).toEqual([["議員", "known"], ["良い", "known"], ["ベッド", "known"], ["鏡", "new"]]);
    expect(plan.add.find((x) => x.word === "ベッド")!.reading).toBeUndefined(); // katakana's own reading isn't kept
    expect(plan.kanji).toEqual(expect.arrayContaining(["議", "員", "良"]));

    const cardsBefore = before.cards.length;
    importWordList(plan, true);
    const s = getState();
    const w = (lemma: string) => s.words.find((x) => x.lang === "ja" && x.lemma === lemma && !x.deletedAt)!;
    expect(w("議員")).toMatchObject({ status: "known", reading: "ぎいん", source: "import", gloss: "" });
    expect(w("良い").reading).toBe("よい");
    expect(w("私").status).toBe("learning");
    expect(w(queued.lemma).status).toBe("known");
    expect(s.cards.length).toBe(cardsBefore);
    const newRanks = s.words.filter((x) => x.lang === "ja" && x.status === "new").map((x) => x.rank);
    expect(w("鏡")).toMatchObject({ status: "new" });
    expect(w("鏡").rank).toBe(Math.min(...newRanks)); // first in the queue
    expect(s.settings.lang.ja.knownKanji).toContain("議");
  });

  it("changes nothing the second time", () => {
    const list = parseWordList("m.json", migaku([{ word: "議員", reading: "ぎいん", status: "KNOWN" }]));
    importWordList(planImport(getState(), "ja", list));
    const again = planImport(getState(), "ja", list);
    expect(again.add.length + again.change.length).toBe(0);
    expect(again.same).toBe(1);
  });
});

describe("filling in meanings", () => {
  it("fills empty meanings, fixes imported readings, leaves meanings I have", () => {
    importWordList(planImport(getState(), "ja", parseWordList("m.json", migaku([
      { word: "金", reading: "きむ", status: "KNOWN" },
      { word: "ベッド", reading: "べっど", status: "KNOWN" },
    ]))));
    const id = (l: string) => getState().words.find((w) => w.lang === "ja" && w.lemma === l)!.id;
    const ids = [id("金"), id("ベッド"), id("私")];
    const n = fillGlosses(ids, [
      { n: 1, gloss: "money; gold", pos: "noun", reading: "かね", translit: "kane" },
      { n: 2, gloss: "bed", pos: "noun", reading: "べっど", translit: "beddo" },
      { n: 3, gloss: "SHOULD NOT REPLACE", pos: "", reading: "", translit: "" },
    ]);
    expect(n).toBe(2);
    const w = (l: string) => getState().words.find((x) => x.lang === "ja" && x.lemma === l)!;
    expect(w("金")).toMatchObject({ gloss: "money; gold", pos: "noun", reading: "かね", translit: "kane" });
    expect(w("ベッド").reading).toBeUndefined();
    expect(w("ベッド").gloss).toBe("bed");
    expect(w("私").gloss).not.toBe("SHOULD NOT REPLACE");
  });
});
