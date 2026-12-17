/* Text in the target language: lang/dir attributes, furigana (Japanese), harakat on/off (Arabic), stress marks on/off
   (Russian) and transliteration under the words (Arabic: from the word or token; Greek, Russian: worked out on the device). */
import { useMemo, useState, type ReactNode } from "react";
import { furiganaMode, furiganaParts } from "../lib/furigana";
import { useFreq } from "../lib/freq";
import { autoTranslit, fold, LANG, stripHarakat, stripStress } from "../lib/langs";
import { useAppState } from "../state/store";
import type { Lang, Sentence, Token } from "../types";

export function useKnownKanji() {
  const s = useAppState();
  const k = s.settings.lang.ja.knownKanji;
  return useMemo(() => new Set([...k]), [k]);
}

const NONE = new Set<string>();

/** Japanese words I know (status known, and "I know the N most common"), folded: their furigana waits for a tap. */
export function useKnownWords(lang: Lang) {
  const s = useAppState();
  const words = s.words;
  const top = s.settings.lang.ja.knownTop ?? 0;
  // the list is needed only for "the N most common": loaded then, and the set is made again once it's there
  const f = useFreq("ja", lang === "ja" && top > 0);
  return useMemo(() => {
    if (lang !== "ja") return NONE;
    const out = new Set<string>();
    for (const w of words) if (w.lang === "ja" && !w.deletedAt && w.status === "known") out.add(fold("ja", w.lemma));
    if (f && top > 0) for (const l of f.lemmas.slice(0, top)) out.add(fold("ja", l));
    return out;
  }, [lang, words, top, f]);
}

export function useDisplay(lang: Lang) {
  const s = useAppState().settings.lang[lang];
  const known = useKnownKanji();
  const knownWords = useKnownWords(lang);
  return { furigana: s.furigana, harakat: s.harakat, translit: s.translit, known, knownWords };
}

export type Display = ReturnType<typeof useDisplay>;

function Ruby({ text, rt, under }: { text: string; rt?: string; under?: boolean }) {
  if (!rt) return <>{text}</>;
  return <ruby className={under ? "under" : undefined}>{text}<rp>(</rp><rt>{rt}</rt><rp>)</rp></ruby>;
}

/** Furigana over a Japanese word; `peek`: the reading is there but hidden until the word is tapped (tap again hides it). */
function Furigana({ text, reading, peek }: { text: string; reading: string; peek: boolean }) {
  const [open, setOpen] = useState(false);
  const parts = furiganaParts(text, reading).map((p, i) => <Ruby key={i} text={p.text} rt={p.rt} />);
  if (!peek) return <>{parts}</>;
  return <span className={`peek${open ? " open" : ""}`} onClick={() => setOpen((o) => !o)}>{parts}</span>;
}

/** One word or phrase, e.g. a card's front. `peek`: a word I know, its furigana on tap. */
export function Term({ lang, text, reading, translit, d, forceReading, peek, className }: {
  lang: Lang; text: string; reading?: string; translit?: string; d: Display; forceReading?: boolean; peek?: boolean; className?: string;
}) {
  let body: ReactNode = text;
  const fm = lang !== "ja" || !reading ? "none" : peek ? "peek" : forceReading ? "show" : furiganaMode(text, text, d.furigana, d.known, d.knownWords);
  if (fm !== "none") {
    body = <Furigana text={text} reading={reading!} peek={fm === "peek"} />;
  } else if (lang === "ar" && !d.harakat) {
    body = stripHarakat(text);
  } else if (lang === "ru" && !d.harakat) {
    body = stripStress(text);
  }
  const under = lang === "ar" ? translit : autoTranslit(lang, text);
  return (
    <span className={`lx lx-${lang} ${className ?? ""}`} lang={LANG[lang].bcp} dir={LANG[lang].dir}>
      {d.translit && under && under !== text ? <Ruby text={typeof body === "string" ? body : text} rt={under} under /> : body}
    </span>
  );
}

/** Render one token (no wrapper). */
export function TokenText({ lang, tok, d }: { lang: Lang; tok: Token; d: Display }) {
  if (lang === "ja" && tok.r) {
    const fm = furiganaMode(tok.t, tok.l, d.furigana, d.known, d.knownWords);
    if (fm !== "none") return <Furigana text={tok.t} reading={tok.r} peek={fm === "peek"} />;
  }
  if (lang === "ar") {
    const t = d.harakat ? tok.t : stripHarakat(tok.t);
    return d.translit && tok.x ? <Ruby text={t} rt={tok.x} under /> : <>{t}</>;
  }
  if (lang === "el" && d.translit && /\p{Script=Greek}/u.test(tok.t)) return <Ruby text={tok.t} rt={autoTranslit(lang, tok.t)} under />;
  if (lang === "ru") {
    const t = d.harakat ? tok.t : stripStress(tok.t);
    return d.translit && /\p{Script=Cyrillic}/u.test(tok.t) ? <Ruby text={t} rt={autoTranslit(lang, tok.t)} under /> : <>{t}</>;
  }
  return <>{tok.t}</>;
}

const CLOSING = /^[\p{Pe}\p{Pf}\p{Po}]+$/u;
const OPENING = /^[\p{Ps}\p{Pi}]+$/u;

/** Tokens grouped so punctuation never starts a line: "見ました" + "。" stay together, "「" sticks to the next word. */
function groups(tokens: Token[]): number[][] {
  const out: number[][] = [];
  let pendingOpen: number[] = [];
  tokens.forEach((tok, i) => {
    if (!tok.l && CLOSING.test(tok.t) && out.length && !pendingOpen.length) { out[out.length - 1].push(i); return; }
    if (!tok.l && OPENING.test(tok.t)) { pendingOpen.push(i); return; }
    out.push([...pendingOpen, i]);
    pendingOpen = [];
  });
  if (pendingOpen.length) out.push(pendingOpen);
  return out;
}

/** A sentence; word tokens are buttons when onWord is given. `hide` blanks one token (cloze). */
export function Line({ lang, s, d, onWord, hide, mark, className }: {
  lang: Lang; s: Sentence; d: Display; onWord?: (tok: Token, i: number) => void; hide?: number; mark?: (tok: Token) => string | undefined; className?: string;
}) {
  const one = (tok: Token, i: number) => {
    if (i === hide) return <span key={i} className="cloze-gap" aria-label="missing word">{"\u2003\u2003"}</span>;
    if (!tok.l || !onWord) return <span key={i} className={tok.l ? mark?.(tok) : undefined}><TokenText lang={lang} tok={tok} d={d} /></span>;
    return (
      <button key={i} type="button" className={`tok ${mark?.(tok) ?? ""}`} onClick={() => onWord(tok, i)}>
        <TokenText lang={lang} tok={tok} d={d} />
      </button>
    );
  };
  return (
    <span className={`lx lx-${lang} line ${className ?? ""}`} lang={LANG[lang].bcp} dir={LANG[lang].dir}>
      {groups(s.tokens).map((g) => (g.length === 1 ? one(s.tokens[g[0]], g[0]) : <span key={g[0]} className="nowrap">{g.map((i) => one(s.tokens[i], i))}</span>))}
    </span>
  );
}
