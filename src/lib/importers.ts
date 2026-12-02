/* Files to read, turned into parts of about 24 sentences: EPUB books (chapters), subtitles (.srt / .vtt) and plain
   text. Everything runs on the device; EPUBs are unzipped with the browser's DecompressionStream (no library). */
import type { Lang } from "../types";
import { splitSentences } from "./tokens";

export const PART_LINES = 24;

export interface Part { title: string; lines: string[] }
export interface Parsed { title: string; kind: "epub" | "subs" | "text"; parts: Part[] }

/** Read a file by its name: .epub, .srt, .vtt, anything else as text. */
export async function parseFile(lang: Lang, name: string, data: ArrayBuffer): Promise<Parsed> {
  const base = name.replace(/\.[^.]+$/, "").replace(/[._]+/g, " ").trim() || "Untitled";
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "epub") return parseEpub(lang, data, base);
  const text = decodeText(data);
  if (ext === "srt" || ext === "vtt" || /^WEBVTT/.test(text) || /^\s*\d+\s*\r?\n\d\d:\d\d:\d\d[,.]\d+\s*-->/.test(text)) {
    return { title: base, kind: "subs", parts: chunk(base, splitSentences(lang, subtitleText(text))) };
  }
  return { title: base, kind: "text", parts: textParts(lang, base, text) };
}

/** UTF-8 (with or without BOM), else Windows-1252 (older subtitle files). */
function decodeText(data: ArrayBuffer): string {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(data).replace(/^\uFEFF/, ""); }
  catch { return new TextDecoder("windows-1252").decode(data); }
}

/** Split sentences into parts of about PART_LINES; the last part takes a short remainder. */
export function chunk(title: string, lines: string[]): Part[] {
  const n = Math.max(1, Math.round(lines.length / PART_LINES));
  const size = Math.ceil(lines.length / n);
  const out: Part[] = [];
  for (let i = 0; i < lines.length; i += size) out.push({ title: n > 1 ? `${title} · ${out.length + 1}/${n}` : title, lines: lines.slice(i, i + size) });
  return out;
}

// ── subtitles ─────────────────────────────────────────────────

/** The spoken lines of an SRT or WebVTT file, as running text: no numbers, times, tags, sound notes or speaker dashes. */
export function subtitleText(raw: string): string {
  const out: string[] = [];
  for (const block of raw.replace(/\r/g, "").split(/\n{2,}/)) {
    let lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length || /^(WEBVTT|NOTE|STYLE|REGION)\b/.test(lines[0])) continue;
    const time = lines.findIndex((l) => l.includes("-->"));
    if (time >= 0) lines = lines.slice(time + 1); // the cue's number or id and its times
    for (const l of lines) {
      if (/^\d+$/.test(l) || l.includes("-->")) continue;
      const clean = l
        .replace(/<[^>]+>/g, "").replace(/\{\\[^}]*\}/g, "") // <i>, <font>, {\an8}
        .replace(/\[[^\]]*\]|\([A-ZÀ-Ý\s]+\)/g, "") // [door slams], (LAUGHS)
        .replace(/[♪♫#]/g, "").replace(/^[-–—]\s*/, "").replace(/\s[-–—]\s/g, " ")
        .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
        .trim();
      if (clean && /\p{L}/u.test(clean)) out.push(clean);
    }
  }
  return out.join(" ");
}

// ── plain text ────────────────────────────────────────────────

function textParts(lang: Lang, title: string, text: string): Part[] {
  return chunk(title, text.split(/\n\s*\n/).flatMap((p) => splitSentences(lang, p)));
}

// ── EPUB ──────────────────────────────────────────────────────

export async function parseEpub(lang: Lang, data: ArrayBuffer, fallbackTitle: string): Promise<Parsed> {
  const zip = await unzip(data);
  const text = (path: string) => { const b = zip.get(path); return b ? new TextDecoder().decode(b) : ""; };
  const container = text("META-INF/container.xml");
  const opfPath = attr(/<rootfile\b[^>]*>/i.exec(container)?.[0] ?? "", "full-path");
  if (!opfPath) throw new Error("This EPUB has no table of contents (container.xml).");
  const opf = text(opfPath);
  const dir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";
  const title = decodeEntities(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i.exec(opf)?.[1]?.trim() ?? "") || fallbackTitle;
  const manifest = new Map<string, string>();
  for (const m of opf.matchAll(/<item\b[^>]*>/gi)) {
    const id = attr(m[0], "id"), href = attr(m[0], "href"), type = attr(m[0], "media-type");
    if (id && href && /html/.test(type)) manifest.set(id, resolve(dir, decodeURIComponent(href)));
  }
  const parts: Part[] = [];
  let n = 0;
  for (const m of opf.matchAll(/<itemref\b[^>]*>/gi)) {
    const path = manifest.get(attr(m[0], "idref"));
    if (!path) continue;
    const { heading, paragraphs } = htmlText(text(path));
    const body = paragraphs.join("\n");
    if (body.replace(/\s/g, "").length < 120) continue; // cover, title page, copyright
    n++;
    parts.push(...chunk(heading || `Chapter ${n}`, paragraphs.flatMap((p) => splitSentences(lang, p))));
  }
  if (!parts.length) throw new Error("Found no text in this EPUB.");
  return { title, kind: "epub", parts };
}

const attr = (tag: string, name: string) => decodeEntities(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag)?.slice(2).find((x) => x !== undefined) ?? "");

function resolve(dir: string, href: string): string {
  const out: string[] = [];
  for (const p of (dir + href.split("#")[0]).split("/")) { if (p === "..") out.pop(); else if (p && p !== ".") out.push(p); }
  return out.join("/");
}

/** An XHTML chapter as paragraphs of plain text, and its first heading. */
export function htmlText(html: string): { heading: string; paragraphs: string[] } {
  const body = (/<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html)
    .replace(/<(script|style|head)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<rt[^>]*>[\s\S]*?<\/rt>|<rp[^>]*>[\s\S]*?<\/rp>/gi, "") // ruby readings: keep the base text only
    .replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, ""); // footnote marks
  const heading = decodeEntities((/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(body)?.[1] ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  const paragraphs = decodeEntities(body
    .replace(/<\/(p|div|h[1-6]|li|blockquote|dd|dt|tr|section|article)>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, ""))
    .split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter((p) => /\p{L}/u.test(p));
  if (heading && paragraphs[0] === heading) paragraphs.shift();
  return { heading: heading.slice(0, 80), paragraphs };
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–", laquo: "«", raquo: "»",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bdquo: "„", iexcl: "¡", iquest: "¿", szlig: "ß", aelig: "æ", AElig: "Æ",
  oelig: "œ", OElig: "Œ", oslash: "ø", Oslash: "Ø", euro: "€", copy: "©", middot: "·", shy: "",
};
/** Accented letters by name: &eacute; → é, &Uuml; → Ü, &ccedil; → ç. */
const MARKS: Record<string, string> = { acute: "\u0301", grave: "\u0300", circ: "\u0302", tilde: "\u0303", uml: "\u0308", ring: "\u030A", cedil: "\u0327" };
export const decodeEntities = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  if (ENTITIES[e] !== undefined) return ENTITIES[e];
  const acc = /^([a-z])(acute|grave|circ|tilde|uml|ring|cedil)$/i.exec(e);
  return acc ? (acc[1] + MARKS[acc[2]]).normalize("NFC") : ENTITIES[e.toLowerCase()] ?? m;
});

// ── ZIP ───────────────────────────────────────────────────────

/** The files in a ZIP (stored or deflated entries; no ZIP64, which EPUBs don't need). */
export async function unzip(data: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const v = new DataView(data), u8 = new Uint8Array(data);
  let eocd = -1;
  for (let i = data.byteLength - 22; i >= Math.max(0, data.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("This file isn't a valid EPUB (not a ZIP).");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  for (let k = 0; k < count && v.getUint32(p, true) === 0x02014b50; k++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/")) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = u8.subarray(start, start + size);
    if (method === 0) out.set(name, raw);
    else if (method === 8) out.set(name, await inflate(raw));
  }
  return out;
}

async function inflate(raw: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
