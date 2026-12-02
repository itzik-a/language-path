/* The way into build-up sessions (Talk, Today): the session to go on with, or the next one to write. */
import { href } from "../lib/route";
import { buildsOf, currentBuild, hasBuild, nextBuildN } from "../state/build";
import { useAppState } from "../state/store";
import type { Lang } from "../types";
import { IconBlocks, IconNext } from "./Icons";

export function BuildLink({ lang, className }: { lang: Lang; className?: string }) {
  const s = useAppState();
  if (!hasBuild(lang)) return null;
  const cur = currentBuild(s, lang);
  const any = buildsOf(s, lang).length > 0;
  const text = cur
    ? `Session ${cur.n} · ${cur.title}${cur.at ? ` · step ${cur.at + 1} of ${cur.steps.length}` : ""}`
    : any ? `Session ${nextBuildN(s, lang)} is next` : "Say sentences out loud, built up one piece at a time";
  return (
    <a className={`card link-card ${className ?? ""}`} href={cur ? href("build", cur.id) : href("build")}>
      <span className="set-mark"><IconBlocks /></span>
      <span className="link-card-main"><b>Build-up</b><span className="muted small">{text}</span></span>
      <IconNext className="chev" />
    </a>
  );
}
