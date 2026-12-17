/* The keyboard shortcuts, for the ? sheet (components/KeysSheet.tsx). Keep these in step with each view's useKeys. */
import type { View } from "./route";

export type KeyRow = [keys: string[], what: string];
export interface KeyGroup { id: string; title: string; rows: KeyRow[] }

export const KEY_GROUPS: KeyGroup[] = [
  { id: "review", title: "Review", rows: [
    [["↵", "Space"], "Show the answer, then take the suggested grade (Good when there is none)"],
    [["1", "2", "3", "4"], "Again / Hard / Good / Easy"],
    [["R"], "Play it again"],
    [["U"], "Undo the last grade"],
    [["Esc"], "Leave the answer box"],
  ] },
  { id: "grammar", title: "Grammar practice", rows: [
    [["↵"], "Check (Show me when the box is empty), then Next"],
  ] },
  { id: "build", title: "Build-up", rows: [
    [["↵", "Space"], "Start / Go on, Try it, Show answer, take it; pause hands-free; Done while the mic listens"],
    [["1", "2"], "Got it / Not quite"],
    [["S"], "Say it into the mic"],
    [["R"], "The note again while it teaches, else the prompt (the answer once shown)"],
  ] },
  { id: "script", title: "Script quiz", rows: [
    [["1", "2", "3", "4"], "Pick an answer"],
    [["↵", "Space"], "Next"],
    [["R"], "Play the sound again"],
  ] },
  { id: "pairs", title: "Sound pairs", rows: [
    [["1", "2"], "Pick one"],
    [["↵", "Space"], "Next"],
    [["R"], "Play it again"],
  ] },
  { id: "read", title: "Reading a text", rows: [
    [["Space"], "Play / pause"],
    [["1", "2", "3"], "After a hidden line: Understood / Partly / Didn't"],
  ] },
  { id: "talk", title: "Talk", rows: [
    [["↵", "/"], "Go to the line box (↵ there sends, Esc leaves it)"],
    [["M"], "Speak into the mic (Esc stops listening)"],
    [["P"], "Play Claude's last line"],
    [["T"], "Translate Claude's last line"],
    [["H"], "Hands-free on / off (Space is then its main button)"],
  ] },
  { id: "words", title: "Words list", rows: [
    [["/"], "Search (↵ opens the first word, ↓ goes to the list, Esc clears)"],
    [["↑", "↓"], "Move through the words, ↵ opens one"],
    [["1", "2", "3", "4"], "In queue / Learning / Known / All"],
    [["S"], "Select (Space ticks a word, Esc leaves)"],
  ] },
  { id: "word", title: "A word's page", rows: [
    [["←", "→"], "Previous / next word in the list"],
    [["Esc"], "Back to the list"],
    [["P"], "Say the word"],
    [["E"], "Play the example"],
    [["N"], "Add or edit the note"],
    [["1", "2", "3", "4"], "In queue / Learning / Known / Ignored"],
  ] },
  { id: "anywhere", title: "Anywhere", rows: [
    [["?"], "These shortcuts"],
    [["⌘S"], "Sync now"],
  ] },
];

/** Which group belongs to the screen at this route, if it has shortcuts of its own. */
export function screenKeys(view: View, sub?: string): string | undefined {
  const parts = (sub ?? "").split("/");
  switch (view) {
    case "review": return "review";
    case "grammar": return parts.includes("practice") ? "grammar" : undefined;
    case "build": return sub ? "build" : undefined;
    case "script": return sub === "pairs" ? "pairs" : sub && !["kanji", "sounds"].includes(sub) ? "script" : undefined;
    case "read": return sub && !sub.startsWith("f_") ? "read" : undefined;
    case "talk": return sub ? "talk" : undefined;
    case "words": return sub ? "word" : "words";
    default: return undefined;
  }
}
