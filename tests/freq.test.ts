import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { coverage, isKnown, knownSet } from "../src/lib/coverage";
import { cover, lemmaOf, loadFreq, nextCommon, rankOf, type Freq } from "../src/lib/freq";
import { fold } from "../src/lib/langs";
import { knownList } from "../src/lib/claude";
import { setKnownTop } from "../src/state/actions";
import { defaults, getState, replaceState } from "../src/state/store";
import { LANGS, type Lang } from "../src/types";

const lists = new Map<Lang, Freq>();
const list = (lang: Lang) => lists.get(lang)!;
beforeAll(async () => { for (const lang of LANGS) lists.set(lang, (await loadFreq(lang))!); });

beforeEach(() => replaceState(defaults()));

describe("frequency lists", () => {
  it("has 10,000 lemmas for every language, covering most of everyday speech", () => {
    for (const lang of LANGS) {
      const f = list(lang);
      expect(f.lemmas.length, lang).toBe(10000);
      expect(cover(f, 10000), lang).toBeGreaterThan(0.9);
      expect(cover(f, 1000), lang).toBeGreaterThan(0.6);
      expect(cover(f, 1000), lang).toBeLessThan(cover(f, 2000));
    }
  });

  it("ranks lemmas the way the app writes them", () => {
    const es = list("es");
    expect(rankOf(es, "ser")).toBeLessThan(10);
    expect(rankOf(es, "enterarse")).toBe(rankOf(es, "enterar")); // pronominal -se
    expect(rankOf(list("ru"), "молоко́")).toBe(rankOf(list("ru"), "молоко")); // stress marks
    expect(rankOf(list("ar"), "كِتَاب")).toBeTruthy(); // vowelled
    expect(rankOf(list("de"), "Haus")).toBeLessThan(500);
    expect(rankOf(list("ja"), "食べる")).toBeLessThan(3000);
    expect(rankOf(list("pl"), "xyzzy")).toBeUndefined();
  });

  it("finds a form's lemma", () => {
    expect(lemmaOf(list("es"), "dijo")).toBe("decir");
    expect(lemmaOf(list("pl"), "kawę")).toBe("kawa");
    expect(lemmaOf(list("fr"), "j'")).toBe("je");
    expect(lemmaOf(list("ja"), "食べ")).toBe("食べる");
    expect(lemmaOf(list("ar"), "والكتاب")).toBe("كتاب");
  });

  it("loads a list on demand", async () => {
    const f = await loadFreq("nl");
    expect(f?.lemmas.length).toBe(10000);
    expect(await loadFreq("nl")).toBe(f);
  });

  it("picks the next common words I don't have, without names", () => {
    const ru = list("ru");
    const first = nextCommon(ru, new Set(), 5);
    expect(first.length).toBe(5);
    const skip = new Set(first.map((l) => fold("ru", l)));
    const after = nextCommon(ru, skip, 5);
    expect(after.some((l) => first.includes(l))).toBe(false);
    expect(nextCommon(ru, new Set(), 400).every((l) => l === l.toLowerCase())).toBe(true);
  });
});

describe("I know the most common words", () => {
  it("counts them as known in texts and for Claude, and marks queued ones known", async () => {
    const es = (await loadFreq("es"))!;
    const tok = { t: "fueron", l: "ser" };
    expect(isKnown("es", knownSet(getState(), "es", es), tok)).toBe(false);
    setKnownTop("es", 500, es);
    const s = getState();
    expect(s.settings.lang.es.knownTop).toBe(500);
    expect(isKnown("es", knownSet(s, "es", es), tok)).toBe(true);
    expect(coverage("es", knownSet(s, "es", es), [{ tokens: [tok, { t: " " }, { t: "ornitorrinco", l: "ornitorrinco" }], tr: "" }]).pct).toBe(0.5);
    expect(knownList(s, "es")).toContain("the 500 most common words");
    const top = new Set(es.lemmas.slice(0, 500).map((l) => fold("es", l)));
    const queuedTop = s.words.filter((w) => w.lang === "es" && !w.deletedAt && top.has(fold("es", w.lemma)));
    expect(queuedTop.every((w) => w.status !== "new")).toBe(true);
  });
});
