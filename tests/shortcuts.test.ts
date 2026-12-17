import { describe, expect, it } from "vitest";
import { KEY_GROUPS, screenKeys } from "../src/lib/shortcuts";

describe("the ? sheet", () => {
  it("picks the shortcuts of the screen you're on", () => {
    expect(screenKeys("review")).toBe("review");
    expect(screenKeys("grammar", "pl-acc/practice")).toBe("grammar");
    expect(screenKeys("grammar", "practice")).toBe("grammar");
    expect(screenKeys("grammar", "forms/ja-te/practice")).toBe("grammar");
    expect(screenKeys("grammar", "pl-acc")).toBeUndefined();
    expect(screenKeys("grammar")).toBeUndefined();
    expect(screenKeys("build", "s1")).toBe("build");
    expect(screenKeys("build")).toBeUndefined();
    expect(screenKeys("script", "hiragana")).toBe("script");
    expect(screenKeys("script", "pairs")).toBe("pairs");
    expect(screenKeys("script", "kanji")).toBeUndefined();
    expect(screenKeys("read", "t_1")).toBe("read");
    expect(screenKeys("read", "f_1")).toBeUndefined();
    expect(screenKeys("talk", "c_1")).toBe("talk");
    expect(screenKeys("words")).toBe("words");
    expect(screenKeys("words", "w_ja_水")).toBe("word");
    expect(screenKeys("today")).toBeUndefined();
  });

  it("has a group for every screen it can pick", () => {
    const ids = new Set(KEY_GROUPS.map((g) => g.id));
    for (const id of ["review", "grammar", "build", "script", "pairs", "read", "talk", "words", "word", "anywhere"]) expect(ids.has(id)).toBe(true);
  });
});
