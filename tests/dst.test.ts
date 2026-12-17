/* The day's cards on a day that is 23 or 25 hours long (daylight saving time starts or ends, here in Israel).
   Node picks up a new TZ at once, so the dates below are Israel's whatever the machine's zone is. */
import { afterEach, describe, expect, it, vi } from "vitest";

declare const process: { env: Record<string, string | undefined> };
process.env.TZ = "Asia/Jerusalem";
import { dayProgress, forecast } from "../src/lib/queue";
import { newSrs } from "../src/lib/srs";
import { defaults, getState, replaceState } from "../src/state/store";
import type { Card } from "../src/types";

afterEach(() => { vi.useRealTimers(); });

/** A script card (no word needed) answered at these local times. */
function answeredAt(...times: string[]) {
  const card: Card = {
    id: "c_script_hira:a", updatedAt: 1, lang: "ja", kind: "script", charId: "hira:a", srs: newSrs(0),
    log: times.map((t) => [new Date(t).getTime(), 3] as [number, number]), addedOn: "2026-01-01",
  };
  replaceState({ ...defaults(), cards: [card] });
}

describe("today on a daylight-saving day", () => {
  it("doesn't count last night's answers on the day the clocks go forward (23 hours)", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-27T10:00:00"));
    answeredAt("2026-03-26T23:30:00");
    expect(dayProgress(getState(), "ja").done).toBe(0);
  });
  it("counts the first hour's answers on the day the clocks go back (25 hours)", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-25T10:00:00"));
    answeredAt("2026-10-25T00:30:00");
    expect(dayProgress(getState(), "ja").done).toBe(1);
  });
  it("puts a review due just after midnight in the next day's bar of the forecast", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-27T10:00:00")); // 23 hours long
    answeredAt("2026-03-20T10:00:00");
    replaceState({ ...getState(), cards: getState().cards.map((c) => ({ ...c, srs: { ...c.srs, state: 2 as const, due: new Date("2026-03-28T00:30:00").getTime() } })) });
    expect(forecast(getState(), "ja", 3)).toEqual([0, 1, 0]);
  });
});
