/* "Fill in meanings": words I have without a meaning (imported word lists) get one from Claude (glossWords), a batch
   at a time, three batches at once. Each batch is saved as it comes back, so a cut-off run keeps what was done and
   the next run picks up the rest. */
import { useState } from "react";
import { useJob } from "../lib/jobs";
import { hasClaude } from "../lib/prefs";
import { showToast } from "../lib/toast";
import { fillGlosses } from "../state/actions";
import { getState } from "../state/store";
import type { Lang, Word } from "../types";
import { IconSparkle } from "./Icons";

const BATCH = 60, AT_ONCE = 3;

export const needsMeaning = (w: Word) => !w.deletedAt && !w.gloss.trim() && w.status !== "ignored";

export function FillMeanings({ lang, count }: { lang: Lang; count: number }) {
  const job = useJob(`gloss:${lang}`, "The last fill-in was cut off (the app closed or reloaded). The meanings it got are kept: tap to do the rest.");
  const [done, setDone] = useState(0);
  if (!hasClaude() || (!count && !job.busy)) return null;

  const run = () => {
    setDone(0);
    job.start(async () => {
      const s = getState();
      const words = s.words.filter((w) => w.lang === lang && needsMeaning(w));
      const batches: Word[][] = [];
      for (let i = 0; i < words.length; i += BATCH) batches.push(words.slice(i, i + BATCH));
      const claude = await import("../lib/claude");
      let filled = 0, next = 0;
      const worker = async () => {
        while (next < batches.length) {
          const b = batches[next++];
          const answers = await claude.glossWords(lang, { level: s.settings.lang[lang].level, words: b.map((w) => ({ lemma: w.lemma, reading: w.reading })) });
          filled += fillGlosses(b.map((w) => w.id), answers);
          setDone(filled);
        }
      };
      await Promise.all(Array.from({ length: Math.min(AT_ONCE, batches.length) }, worker));
      showToast(`${filled.toLocaleString("en")} meanings filled in`);
    }, (reason) => `Filling in meanings stopped: ${reason}`);
  };

  return (
    <div className="fill-meanings">
      <p className="muted small">
        {job.busy ? <>Filling in meanings… <b>{done.toLocaleString("en")}</b> so far</> : <><b>{count.toLocaleString("en")}</b> {count === 1 ? "word has" : "words have"} no meaning yet.</>}
      </p>
      <button type="button" className="btn sm" disabled={job.busy} onClick={run}><IconSparkle /> {job.busy ? "Working…" : "Fill in meanings"}</button>
      {job.err && !job.busy && <p className="form-error small" role="alert">{job.err}</p>}
    </div>
  );
}
