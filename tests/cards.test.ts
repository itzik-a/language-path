import { beforeEach, describe, expect, it } from "vitest";
import { check, foldAccents, likeness } from "../src/lib/check";
import { fold } from "../src/lib/langs";
import { DAY } from "../src/lib/dates";
import { nextCard, queue } from "../src/lib/queue";
import { Rating } from "../src/lib/srs";
import { addScriptCards, grade, heardLine, heardShare, setStatus, startNewWords, undoGrade } from "../src/state/actions";
import { defaults, getState, replaceState } from "../src/state/store";

beforeEach(() => replaceState(defaults()));

describe("starting words", () => {
  it("starts the daily number of words, first in the queue, with their cards", () => {
    const n = startNewWords("ja");
    expect(n).toBe(8);
    const s = getState();
    const started = s.words.filter((w) => w.lang === "ja" && w.status === "learning");
    expect(started.map((w) => w.lemma).slice(0, 3)).toEqual(["私", "水", "食べる"]);
    const cards = s.cards.filter((c) => c.wordId === started[0].id);
    expect(cards.map((c) => c.kind).sort()).toEqual(["cloze", "listen", "recog"]);
    expect(startNewWords("ja")).toBe(0); // the day's number is used up
  });

  it("puts a cloze gap on the word in its example", () => {
    setStatus(["w_pl_chłopiec"], "learning");
    const c = getState().cards.find((x) => x.kind === "cloze" && x.wordId === "w_pl_chłopiec")!;
    expect(c.cloze!.sentence.tokens[c.cloze!.at].t).toBe("Chłopcy");
  });

  it("pauses cards when a word is marked known", () => {
    startNewWords("pl", 1);
    setStatus(["w_pl_tak"], "known");
    expect(getState().cards.filter((c) => c.wordId === "w_pl_tak").every((c) => c.suspended)).toBe(true);
    expect(queue(getState(), "pl").fresh.length).toBe(0);
  });
});

describe("queue", () => {
  it("shows one new card per word on its first day", () => {
    startNewWords("ja", 3);
    const q = queue(getState(), "ja");
    expect(q.fresh.length).toBe(3);
    expect(new Set(q.fresh.map((c) => c.wordId)).size).toBe(3);
    expect(q.fresh.every((c) => c.kind === "recog")).toBe(true);
  });

  it("keeps a failed card coming back today, and holds back its siblings", () => {
    startNewWords("ja", 1);
    const first = nextCard(getState(), "ja", 0)!;
    grade(first.id, Rating.Again);
    const q = queue(getState(), "ja", Date.now() + 2 * 60_000);
    expect(q.learningNow.map((c) => c.id)).toContain(first.id);
    expect(q.fresh.some((c) => c.wordId === first.wordId)).toBe(false);
  });

  it("schedules a good answer for another day", () => {
    startNewWords("ar", 1);
    const c = nextCard(getState(), "ar", 0)!;
    grade(c.id, Rating.Good);
    grade(c.id, Rating.Good);
    const after = getState().cards.find((x) => x.id === c.id)!;
    expect(after.srs.due - Date.now()).toBeGreaterThan(DAY / 2);
    expect(after.log.length).toBe(2);
  });

  it("limits new script cards a day", () => {
    addScriptCards("ja", Array.from({ length: 30 }, (_, i) => `hira:x${i}`));
    expect(queue(getState(), "ja").fresh.length).toBe(12);
  });
});

describe("dictation score", () => {
  it("is not thrown off by one wrong word", () => {
    const f = (x: string) => foldAccents("es", fold("es", x));
    const got = likeness(f("mi tio que es con contilla se empeno en enterarse de toda mi vida"), f("Mi tío, que es un cotilla, se empeñó en enterarse de toda mi vida."));
    expect(got).toBeGreaterThan(0.93);
    expect(likeness(f("mi tio"), f("Mi tío, que es un cotilla"))).toBeLessThan(0.5);
    expect(likeness("abc", "abc")).toBe(1);
  });
});

describe("checking answers", () => {
  it("accepts romaji for Japanese", () => {
    expect(check("ja", "taberu", ["食べる", "たべる"])).toBe("right");
    expect(check("ja", "たべる", ["食べる", "たべる"])).toBe("right");
    expect(check("ja", "nomu", ["食べる", "たべる"])).toBe("wrong");
  });
  it("does not count missing accents as a mistake", () => {
    expect(check("pl", "jablko", ["jabłko"])).toBe("right");
    expect(check("pl", "Jabłko", ["jabłko"])).toBe("right");
    expect(check("pl", "dziekuje", ["dziękuję"])).toBe("right");
  });
  it("ignores harakat in Arabic", () => {
    expect(check("ar", "كتاب", ["كِتَاب"])).toBe("right");
    expect(check("pt", "pao", ["pão"])).toBe("right");
    expect(check("pt", "Pão", ["pão"])).toBe("right");
    expect(check("el", "καλημερα", ["καλημέρα"])).toBe("right");
    expect(check("el", "kalimera", ["καλημέρα"])).toBe("right");
    expect(check("el", "kalimeri", ["καλημέρα"])).toBe("almost");
    expect(check("el", "nero", ["καλημέρα"])).toBe("wrong");
    expect(check("ru", "привет", ["приве́т"])).toBe("right");
    expect(check("ru", "Еще", ["ещё"])).toBe("right");
    expect(check("ru", "privet", ["приве́т"])).toBe("right");
    expect(check("ru", "mat", ["мать"])).toBe("right");
    expect(check("ru", "privit", ["приве́т"])).toBe("almost");
    expect(check("ru", "spasibo", ["приве́т"])).toBe("wrong");
    expect(check("es", "lio", ["lío"])).toBe("right");
    expect(check("es", "¿Lío?", ["lío"])).toBe("right");
    expect(check("es", "alargo", ["alargó"])).toBe("right");
    expect(check("es", "si claro que si", ["—¡Sí, claro (que sí)!"])).toBe("right");
    expect(check("fr", "cest leau", ["« C’est l’eau. »"])).toBe("right");
    expect(check("ar", "هل انت بخير", ["هل أنت بخير؟"])).toBe("right");
    expect(check("es", "alargp", ["alargó"])).toBe("almost");
    expect(check("fr", "creve", ["crevé"])).toBe("right");
    expect(check("it", "cioe", ["cioè"])).toBe("right");
    expect(check("de", "Strasse", ["Straße"])).toBe("right");
    expect(check("de", "schoen", ["schön"])).toBe("right");
    expect(check("de", "schon", ["schön"])).toBe("right");
    expect(check("de", "zug", ["Zug"])).toBe("right");
    expect(check("nl", "een", ["één"])).toBe("right");
    expect(check("nl", "Gezellig", ["gezellig"])).toBe("right");
    expect(check("ar", "ام", ["أُمّ"])).toBe("right");
  });
  it("takes what a learner types without special keys", () => {
    expect(check("ru", "yozh", ["ёж"])).toBe("right");
    expect(check("ru", "yezh", ["ёж"])).toBe("right");
    expect(check("ru", "chornyy", ["чёрный"])).toBe("right");
    expect(check("ja", "konnichiwa", ["今日は", "こんにちは", "konnichiwa"])).toBe("right");
    expect(check("ja", "konnichiha", ["今日は", "こんにちは", "konnichiwa"])).toBe("right");
    expect(check("ja", "tokyo", ["東京", "とうきょう", "Tōkyō"])).toBe("right");
    expect(check("fr", "coeur", ["cœur"])).toBe("right");
    expect(check("ar", "kitab", ["كِتَاب", "", "kitāb"])).toBe("right");
    expect(check("ar", "كتاب", ["كِتَاب", "", "kitāb"])).toBe("right");
    expect(check("ru", "мой", ["мои"])).not.toBe("right");
    expect(check("el", "efharisto", ["ευχαριστώ"])).toBe("right");
    expect(check("el", "eycharisto", ["ευχαριστώ"])).toBe("right");
    expect(check("el", "geia", ["γεια"])).toBe("right");
    expect(check("el", "yia", ["γεια"])).toBe("right");
    expect(check("el", "kalhmera", ["καλημέρα"])).toBe("right");
    expect(check("el", "kalimera", ["καλημέρα"])).toBe("right");
    expect(check("el", "pedia", ["παιδιά"])).toBe("right");
    expect(check("el", "paidia", ["παιδιά"])).toBe("right");
    expect(check("el", "nero", ["καλημέρα"])).toBe("wrong");
  });
});

import { dayTotals, streak } from "../src/lib/progress";
import { addDays, today } from "../src/lib/dates";
describe("progress", () => {
  it("sums day logs over devices and counts the streak", () => {
    const s = getState();
    const mk = (date: string, device: string, reviews: number) => ({ id: `d_${date}_ja_${device}`, updatedAt: 1, date, lang: "ja" as const, device, reviews, newWords: 0, readSec: 0, talkSec: 0, turns: 0 });
    const t = today();
    replaceState({ ...s, days: [mk(t, "a", 3), mk(t, "b", 2), mk(addDays(t, -1), "a", 1), mk(addDays(t, -3), "a", 5)] });
    expect(dayTotals(getState(), "ja", 2)[1].reviews).toBe(5);
    expect(streak(getState(), "ja")).toBe(2);
    expect(streak(getState(), "pl")).toBe(0);
  });
});

describe("listening check", () => {
  const text = () => {
    const t = getState().texts.find((x) => x.lang === "es" && !x.deletedAt)!;
    return t;
  };

  it("turns lines I didn't fully understand into hear cards, not the ones I did", () => {
    const t = text();
    expect(heardLine(t.id, 0, 3)).toBe(false);
    expect(heardLine(t.id, 1, 2)).toBe(true);
    expect(heardLine(t.id, 2, 1)).toBe(true);
    expect(heardLine(t.id, 2, 1)).toBe(false); // already a card
    const s = getState();
    const cards = s.cards.filter((c) => c.kind === "hear");
    expect(cards.map((c) => c.id).sort()).toEqual([`c_line_${t.id}_1`, `c_line_${t.id}_2`]);
    expect(cards[0].line!.sentence).toEqual(t.sentences[cards[0].line!.i]);
    const after = s.texts.find((x) => x.id === t.id)!;
    expect(after.heard!.slice(0, 3)).toEqual([3, 2, 1]);
    expect(heardShare(after)).toEqual({ checked: 3, share: 0.5 });
    expect(queue(s, "es").fresh.some((c) => c.kind === "hear")).toBe(true);
  });

  it("shows at most 10 new hear cards a day", () => {
    replaceState({ ...getState(), texts: getState().texts.map((t) => t.lang === "es" ? { ...t, sentences: Array.from({ length: 14 }, (_, i) => ({ tokens: [{ t: `Hola ${i}.` }], tr: "" })) } : t) });
    const t = text();
    for (let i = 0; i < 14; i++) heardLine(t.id, i, 1);
    expect(getState().cards.filter((c) => c.kind === "hear").length).toBe(14);
    expect(queue(getState(), "es").fresh.filter((c) => c.kind === "hear").length).toBe(10);
  });
});

describe("undo", () => {
  it("takes back the say card an undone answer added", () => {
    startNewWords("pl");
    const s = getState();
    const recog = s.cards.find((c) => c.lang === "pl" && c.kind === "recog")!;
    // recognition one answer from solid: the next Easy crosses sayAfterDays and adds a say card
    replaceState({ ...s, settings: { ...s.settings, lang: { ...s.settings.lang, pl: { ...s.settings.lang.pl, sayAfterDays: 1 } } } });
    const prev = grade(recog.id, Rating.Easy)!;
    const sayId = `c_${recog.wordId}_say`;
    expect(getState().cards.find((c) => c.id === sayId && !c.deletedAt)).toBeTruthy();
    undoGrade(prev);
    expect(getState().cards.find((c) => c.id === sayId && !c.deletedAt)).toBeFalsy();
    expect(getState().cards.find((c) => c.id === recog.id)!.log.length).toBe(0);
  });
});

describe("annotating a text split on the device", () => {
  it("is rough until Claude's sentences replace it; the listening check stays when the lines match", async () => {
    const { annotateText, isRough } = await import("../src/state/actions");
    const base = getState().texts.find((t) => t.lang === "pl")!;
    const rough = { ...base, id: "t_rough", source: "import" as const, sentences: [{ tokens: [{ t: "Tak", l: "tak" }], tr: "" }, { tokens: [{ t: "Nie", l: "nie" }], tr: "" }], heard: [3, 1] };
    replaceState({ ...getState(), texts: [...getState().texts, rough] });
    expect(isRough(rough)).toBe(true);
    expect(isRough(base)).toBe(false);
    annotateText("t_rough", [{ tokens: [{ t: "Tak", l: "tak", g: "yes" }], tr: "Yes." }, { tokens: [{ t: "Nie", l: "nie", g: "no" }], tr: "No." }], "Yes and no");
    const t = getState().texts.find((x) => x.id === "t_rough")!;
    expect(isRough(t)).toBe(false);
    expect(t.titleTr).toBe("Yes and no");
    expect(t.heard).toEqual([3, 1]);
    annotateText("t_rough", [{ tokens: [{ t: "Tak. Nie.", l: "" }], tr: "Yes. No." }], "");
    expect(getState().texts.find((x) => x.id === "t_rough")!.heard).toBeUndefined();
  });
});

import { dayProgress } from "../src/lib/queue";
describe("today's progress", () => {
  it("counts cards, not answers, and splits what's left", () => {
    startNewWords("ja", 2);
    const before = dayProgress(getState(), "ja");
    expect(before.done).toBe(0);
    expect(before.fresh).toBe(2);
    const a = nextCard(getState(), "ja", 0)!;
    grade(a.id, Rating.Again);
    grade(a.id, Rating.Again);
    const now = dayProgress(getState(), "ja", Date.now() + 2 * 60_000);
    expect(now.done).toBe(1);
    expect(now.answers).toBe(2);
    expect(now.repeats).toBe(1);
    // not due yet: counted as coming back later today, not as left now
    const soon = dayProgress(getState(), "ja");
    expect(soon.repeats).toBe(0);
    expect(soon.later).toBe(new Date().getHours() === 23 && new Date().getMinutes() >= 50 ? 0 : 1);
  });
});

import { furiganaMode } from "../src/lib/furigana";
describe("furigana", () => {
  const none = new Set<string>();
  it("hides a known word's reading until tapped, shows the rest", () => {
    expect(furiganaMode("自転車", "自転車", "unknown", none, new Set(["自転車"]))).toBe("peek");
    expect(furiganaMode("自由", "自由", "unknown", none, new Set(["自転車"]))).toBe("show");
    expect(furiganaMode("自由", "自由", "unknown", new Set(["自", "由"]), none)).toBe("peek");
    expect(furiganaMode("食べました", "食べる", "unknown", none, new Set(["食べる"]))).toBe("peek");
    expect(furiganaMode("自由", "自由", "all", none, new Set(["自由"]))).toBe("show");
    expect(furiganaMode("自由", "自由", "none", none, none)).toBe("none");
    expect(furiganaMode("たべる", "たべる", "unknown", none, none)).toBe("none");
  });
});
