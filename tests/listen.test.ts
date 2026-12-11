import { describe, expect, it } from "vitest";
import { otherGuesses } from "../src/lib/listen";

const part = (isFinal: boolean, ...guesses: string[]) => Object.assign(guesses.map((transcript) => ({ transcript })), { isFinal });

describe("the recogniser's other guesses", () => {
  it("swaps one part at a time for another guess, without repeats or the line itself", () => {
    expect(otherGuesses([part(true, "mosze kot", "może kot", "mosze kot"), part(true, " śpi", " spi")])).toEqual(["może kot śpi", "mosze kot spi"]);
    expect(otherGuesses([part(true, "tak")])).toEqual([]);
    expect(otherGuesses([])).toEqual([]);
  });
  it("gives at most three", () => {
    expect(otherGuesses([part(true, "a", "b", "c", "d"), part(true, " x", " y")])).toHaveLength(3);
  });
});
