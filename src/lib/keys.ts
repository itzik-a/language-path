/* Keyboard shortcuts for exercises (Mac): plain keys only, never while typing a word into an IME or with a sheet open. */
import { useEffect, useRef } from "react";

export type KeyHandler = (e: KeyboardEvent, typing: boolean) => boolean | void;

/** Is this element a text field (letters typed there are answers, not shortcuts)? */
export function inField(t: EventTarget | null): boolean {
  return t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable);
}

/** Enter / Space on a button or link reached with Tab belong to that control. */
function keyboardFocusedControl(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.tagName === "BUTTON" || t.tagName === "A") && t.matches(":focus-visible");
}

/**
 * Listen for shortcut keys while the component is on screen. The handler gets the event and whether focus is in
 * a text field, and returns true when it used the key (its default is then prevented). Skipped: ⌘ / Ctrl / Alt
 * combinations, held-down repeats, IME composition (Enter that confirms kana → kanji), an open sheet, and
 * Enter / Space on a control reached with Tab.
 */
export function useKeys(on: KeyHandler) {
  const ref = useRef(on);
  ref.current = on;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return;
      if ((e.key === "Enter" || e.key === " ") && keyboardFocusedControl(e.target)) return;
      if (ref.current(e, inField(e.target))) e.preventDefault();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
}

/** A mouse or trackpad (the Mac), where focusing a field doesn't pop up an on-screen keyboard. */
export const finePointer = () => typeof matchMedia === "function" && matchMedia("(hover: hover) and (pointer: fine)").matches;

/** Enter or Space. */
export const isGo = (e: KeyboardEvent) => e.key === "Enter" || e.key === " ";
