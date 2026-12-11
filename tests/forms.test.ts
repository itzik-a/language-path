import { describe, expect, it } from "vitest";
import { chapterDrills, getForms, hasForms, isChapterId, KIND_LABEL, loadForms } from "../src/data/forms";
import { topicById } from "../src/data/grammar";
import { seedState } from "../src/data/seed";
import { newSrs } from "../src/lib/srs";
import { dueDrills, mixedRound, practiceRound, topicProgress } from "../src/state/grammar";
import { LANGS, type AppState, type GCard } from "../src/types";

const withForms = LANGS.filter(hasForms);

describe("forms data", () => {
  it("is there for Polish at least", () => {
    expect(withForms).toContain("pl");
  });

  it.each(withForms)("%s: chapters, tables, exceptions and drills are well formed", async (lang) => {
    const book = (await loadForms(lang))!;
    expect(book.intro.length).toBeGreaterThan(0);
    const ids = book.chapters.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const ch of book.chapters) {
      expect(ch.id.startsWith(`${lang}-f-`), ch.id).toBe(true);
      expect(isChapterId(ch.id)).toBe(true);
      expect(Object.keys(KIND_LABEL)).toContain(ch.kind);
      expect(ch.title && ch.blurb && ch.spot, ch.id).toBeTruthy();
      expect(ch.rules.length, ch.id).toBeGreaterThan(0);
      for (const t of ch.tables) {
        expect(t.cols.length, `${ch.id} ${t.title}`).toBeLessThanOrEqual(5);
        for (const r of t.rows) expect(r.cells.length, `${ch.id} ${t.title} ${r.head}`).toBe(t.cols.length - 1);
      }
      for (const x of ch.exceptions) expect(x[0] && x[1] && x[2], `${ch.id} ${x[0]}`).toBeTruthy();
      for (const t of ch.topics ?? []) expect(topicById(lang, t), `${ch.id} → ${t}`).toBeDefined();
      expect(ch.drills.length, ch.id).toBeGreaterThanOrEqual(12);
      const drills = chapterDrills(ch);
      expect(new Set(drills.map((d) => d.id)).size, ch.id).toBe(drills.length);
      // base + hint is the drill's id: two drills with the same pair would get their ids from their order
      expect(drills.filter((d) => d.id.includes("#")).map((d) => d.id), ch.id).toEqual([]);
      for (const d of drills) expect(d.base && d.hint && d.answer && d.tr, `${ch.id} ${d.id}`).toBeTruthy();
      for (const d of drills) expect(d.alts.every(Boolean), `${ch.id} ${d.id}`).toBe(true);
      if (lang === "ja" || lang === "ar") for (const d of drills) expect(d.answerReading, `${ch.id} ${d.id}`).toBeTruthy();
    }
  });
});

describe("practising a chapter", () => {
  it("uses the shipped drills for progress, rounds and what's due", async () => {
    await loadForms("pl");
    const ch = getForms("pl")!.chapters[0];
    const drills = chapterDrills(ch);
    const s: AppState = seedState();
    expect(topicProgress(s, ch.id)).toMatchObject({ status: "ready", drills: drills.length, practised: 0 });
    expect(practiceRound(s, ch.id, 5)).toHaveLength(5);
    const card: GCard = { id: `gc_${ch.id}_${drills[0].id}`, updatedAt: 1, lang: "pl", topic: ch.id, drill: drills[0].id, srs: newSrs(0), log: [[1, 1]] };
    s.gcards.push(card);
    expect(topicProgress(s, ch.id).practised).toBe(1);
    expect(dueDrills(s, "pl")).toBe(1);
    expect(mixedRound(s, "pl").map((x) => x.drill.id)).toEqual([drills[0].id]);
    // the first round puts the due drill first
    expect(practiceRound(s, ch.id, 3)[0].id).toBe(drills[0].id);
  });
});
