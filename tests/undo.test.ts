/* Undo and "Count it as right" when a sync comes in between: the answer taken back must not come back from the gist
   (or another device), whose copy of the card still has it in its log. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { merge } from "../src/lib/merge";
import { nextCard } from "../src/lib/queue";
import { Rating } from "../src/lib/srs";
import { grade, startNewWords, undoGrade } from "../src/state/actions";
import { answerDrill, regradeDrill } from "../src/state/grammar";
import { defaults, getState, replaceState } from "../src/state/store";
import type { AppState } from "../src/types";

const copy = (s: AppState): AppState => structuredClone(s);
let clock = Date.parse("2026-12-17T10:00:00");
const tick = () => { clock += 5_000; vi.setSystemTime(clock); };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  tick();
  replaceState(defaults());
});
afterEach(() => vi.useRealTimers());

describe("Undo after a sync", () => {
  const card = (s: AppState, id: string) => s.cards.find((c) => c.id === id)!;

  it("keeps the answer gone, here, in the gist and on another device", () => {
    startNewWords("ar", 1); tick();
    const c = nextCard(getState(), "ar", 0)!;
    const prev = grade(c.id, Rating.Again)!; tick();
    const gist = copy(getState()); // the answer went up with a sync
    const other = copy(gist); // and down to another device
    undoGrade(prev); tick();

    const here = merge(getState(), gist); // the next sync on this device
    expect(card(here, c.id).log).toEqual([]);
    expect(card(here, c.id).srs).toEqual(prev.srs);
    const there = merge(other, here); // the other device pulls the gist
    expect(card(there, c.id).log).toEqual([]);
    expect(card(merge(there, other), c.id).log).toEqual([]); // and merging its old copy again doesn't revive it
  });

  it("keeps the other device's later answer", () => {
    startNewWords("ar", 1); tick();
    const c = nextCard(getState(), "ar", 0)!;
    const prev = grade(c.id, Rating.Again)!; tick();
    const other = copy(getState());
    undoGrade(prev); tick();
    const mine = copy(getState());

    replaceState(other); // the other device answers the card after the undo, before it has synced
    grade(c.id, Rating.Good); tick();
    const later = card(getState(), c.id).log.at(-1)!;

    expect(card(merge(mine, getState()), c.id).log).toEqual([later]);
    expect(card(merge(getState(), mine), c.id).log).toEqual([later]);
  });

  it("still brings in an answer from another device that wasn't taken back", () => {
    startNewWords("ar", 1); tick();
    const c = nextCard(getState(), "ar", 0)!;
    const other = copy(getState());
    const prev = grade(c.id, Rating.Again)!; tick();
    undoGrade(prev); tick();
    const mine = copy(getState());

    replaceState(other); // answered offline on the other device, before this one undid its own
    grade(c.id, Rating.Hard);
    const theirs = card(getState(), c.id).log[0];
    expect(card(merge(mine, getState()), c.id).log).toEqual([theirs]);
  });
});

describe("Count it as right after a sync", () => {
  const gcard = (s: AppState) => s.gcards.find((c) => c.topic === "t1" && c.drill === "d1")!;

  it("drops the wrong answer, for a drill's first answer too", () => {
    const before = answerDrill("pl", "t1", "d1", Rating.Again); tick();
    expect(before).toBeUndefined();
    const gist = copy(getState());
    regradeDrill("pl", "t1", "d1", before, Rating.Good); tick();

    for (const m of [merge(getState(), gist), merge(gist, getState())]) {
      expect(gcard(m).log.map(([, g]) => g)).toEqual([Rating.Good]);
    }
  });

  it("drops it on a drill answered before", () => {
    answerDrill("pl", "t1", "d1", Rating.Good); tick();
    const before = answerDrill("pl", "t1", "d1", Rating.Again); tick();
    const gist = copy(getState());
    regradeDrill("pl", "t1", "d1", before, Rating.Good); tick();

    expect(gcard(merge(gist, getState())).log.map(([, g]) => g)).toEqual([Rating.Good, Rating.Good]);
  });
});
