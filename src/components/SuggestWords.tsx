/* The next words to learn, into the queue: the next most common words I don't have, from the frequency list
   (src/lib/freq.ts), with meanings, notes and examples written by Claude. Without a list, Claude picks them. */
import { useState } from "react";
import { hasClaude } from "../lib/prefs";
import { knownSet } from "../lib/coverage";
import { lemmaKeys, loadFreq, nextCommon } from "../lib/freq";
import { stripHarakat } from "../lib/langs";
import { showToast } from "../lib/toast";
import { addSuggested } from "../state/actions";
import { getState } from "../state/store";
import type { Lang } from "../types";
import { IconSparkle } from "./Icons";

const COUNT = 12;

export function SuggestWords({ lang, className = "btn ghost sm", label = "Next words" }: { lang: Lang; className?: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  if (!hasClaude()) return null;
  const run = async () => {
    setBusy(true);
    try {
      const s = getState();
      const claude = await import("../lib/claude");
      const level = s.settings.lang[lang].level;
      const freq = await loadFreq(lang);
      const mine = s.words.filter((w) => w.lang === lang && !w.deletedAt);
      let words;
      if (freq) {
        const skip = knownSet(s, lang, freq);
        for (const w of mine) for (const k of lemmaKeys(lang, w.lemma)) skip.add(k);
        const lemmas = nextCommon(freq, skip, Math.round(COUNT * 1.5));
        if (!lemmas.length) { showToast("You have every word on the list"); return; }
        words = await claude.describeWords(lang, { level, lemmas, want: COUNT });
      } else {
        const have = mine.map((w) => (lang === "ar" ? stripHarakat(w.lemma) : w.lemma)).join(", ");
        words = await claude.suggestWords(lang, { level, have, count: COUNT });
      }
      const n = addSuggested(lang, words.map((w) => ({
        lemma: w.lemma, gloss: w.gloss, pos: w.pos, example: w.example,
        ...(w.reading && w.reading !== w.lemma && lang === "ja" ? { reading: w.reading } : {}),
        ...(w.translit ? { translit: w.translit } : {}), ...(w.note ? { note: w.note } : {}),
        ...(w.root ? { root: w.root } : {}), ...(w.hebrew ? { hebrew: w.hebrew } : {}),
      })));
      showToast(n ? `${n} new words in your queue` : "Claude only came back with words you have");
    } catch (e) { showToast((e as Error).message); }
    finally { setBusy(false); }
  };
  return <button type="button" className={className} disabled={busy} onClick={() => void run()}><IconSparkle /> {busy ? "Picking words…" : label}</button>;
}
