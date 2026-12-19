/* A build-up note or piece on screen: English with words of the language in it (src/state/build.ts: noteParts). The
   language's words are set apart (their own font and direction, kept in order inside the English) and tap to hear. */
import type { ReactNode } from "react";
import { LANG } from "../lib/langs";
import { speak } from "../lib/speech";
import { noteParts, pieceParts, type NotePart } from "../state/build";
import type { Lang } from "../types";
import { Term, type Display } from "./Lx";

/** How a word of the language in a note is spoken: Japanese from its kana. */
export const partSpoken = (lang: Lang, p: NotePart) => (lang === "ja" && p.reading ? p.reading : p.text);

function Part({ lang, p, d, k }: { lang: Lang; p: NotePart; d: Display; k: number }): ReactNode {
  if (p.kind === "en") return p.text;
  if (p.kind === "he") return <bdi key={k} lang="he" dir="rtl">{p.text}</bdi>;
  return (
    <bdi key={k} className="note-x">
      <button type="button" className="note-word" aria-label={`Hear ${p.text}`} onClick={() => void speak(partSpoken(lang, p), lang)}>
        <Term lang={lang} text={p.text} reading={lang === "ja" ? p.reading : undefined} translit={lang === "ar" ? p.reading : undefined} d={d} />
      </button>
      {lang === "ar" && p.reading && !d.translit && <span className="note-reading" dir="ltr">{p.reading}</span>}
    </bdi>
  );
}

/** A note: the language's words tap to hear. */
export function NoteText({ lang, note, d, className }: { lang: Lang; note: string; d: Display; className?: string }) {
  return <p className={className} dir="ltr">{noteParts(lang, note).map((p, k) => <Part key={k} lang={lang} p={p} d={d} k={k} />)}</p>;
}

/** Text that mixes English and the language, kept in reading order; the language's words tap to hear. */
function Mixed({ lang, text, say }: { lang: Lang; text: string; say: (t: string) => void }) {
  return (
    <>
      {noteParts(lang, text).map((p, k) =>
        p.kind === "en" ? p.text
        : p.kind === "he" ? <bdi key={k} lang="he">{p.text}</bdi>
        : <bdi key={k}><button type="button" className="note-word" aria-label={`Hear ${p.text}`} onClick={() => say(p.text)}><span className={`lx-${lang}`} lang={LANG[lang].bcp}>{p.text}</span></button></bdi>)}
    </>
  );
}

/** The left side of a piece is all the language (its own direction, transliteration…): in Latin-script languages
    it's taken as written; in the others when it has no English letters in it. */
const onlyLang = (lang: Lang, text: string) =>
  !OWN_SCRIPT.includes(lang) || noteParts(lang, text).every((p) => p.kind === "x" || !/\p{L}/u.test(p.text));
const OWN_SCRIPT: Lang[] = ["ar", "el", "ru", "ja"];

/** "What this session brings in": each piece as the language's form (tap to hear), then what it means.
    `readings`: Japanese kana for words the session's notes marked, so a piece in kanji is spoken right. */
export function PieceList({ lang, pieces, d, readings }: { lang: Lang; pieces: string[]; d: Display; readings?: Map<string, string> }) {
  const say = (t: string) => void speak((lang === "ja" && readings?.get(t)) || t, lang);
  return (
    <ul className="build-pieces" dir="ltr">
      {pieces.map((piece, k) => {
        const { target, en } = pieceParts(piece);
        return (
          <li key={k}>
            {target && (onlyLang(lang, target)
              ? <button type="button" className="note-word piece-target" aria-label={`Hear ${target}`} onClick={() => say(target)}><Term lang={lang} text={target} d={d} /></button>
              : <span className="piece-target"><Mixed lang={lang} text={target} say={say} /></span>)}
            <span className={target ? "piece-en muted" : "piece-en"}><Mixed lang={lang} text={en} say={say} /></span>
          </li>
        );
      })}
    </ul>
  );
}
