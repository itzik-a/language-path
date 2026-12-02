import { beforeAll, describe, expect, it } from "vitest";
import { aimDistance, estimate, wordsOf } from "../src/lib/estimate";
import { loadFreq, type Freq } from "../src/lib/freq";
import { chunk, htmlText, parseFile, subtitleText, unzip } from "../src/lib/importers";
import { addSource, listSources, removeSource } from "../src/lib/library";
import { fold } from "../src/lib/langs";

const enc = new TextEncoder();

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** A minimal ZIP writer: the first file stored, the rest deflated (CRCs left at 0: the reader doesn't check them). */
async function zip(files: [string, string][]): Promise<ArrayBuffer> {
  const parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  for (const [k, [name, text]] of files.entries()) {
    const raw = enc.encode(text), method = k === 0 ? 0 : 8;
    const body = method ? await deflate(raw) : raw;
    const nm = enc.encode(name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(8, method, true);
    local.setUint32(18, body.length, true); local.setUint32(22, raw.length, true); local.setUint16(26, nm.length, true);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(10, method, true); cen.setUint32(20, body.length, true);
    cen.setUint32(24, raw.length, true); cen.setUint16(28, nm.length, true); cen.setUint32(42, offset, true);
    parts.push(new Uint8Array(local.buffer), nm, body);
    central.push(new Uint8Array(cen.buffer), nm);
    offset += 30 + nm.length + body.length;
  }
  const cenSize = central.reduce((n, x) => n + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cenSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[]).arrayBuffer();
}

const chapter = (h: string, ps: string[]) => `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title><style>p{}</style></head><body><h1>${h}</h1>${ps.map((p) => `<p>${p}</p>`).join("")}</body></html>`;

describe("files to read", () => {
  it("unzips stored and deflated entries", async () => {
    const z = await unzip(await zip([["mimetype", "application/epub+zip"], ["a/b.txt", "héllo wörld"]]));
    expect(new TextDecoder().decode(z.get("a/b.txt"))).toBe("héllo wörld");
    expect(new TextDecoder().decode(z.get("mimetype"))).toBe("application/epub+zip");
  });

  it("reads an EPUB: title, chapters in spine order, cover pages skipped", async () => {
    const long = "El perro come pan en la cocina de la casa. ".repeat(4);
    const book = await zip([
      ["mimetype", "application/epub+zip"],
      ["META-INF/container.xml", `<container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`],
      ["OEBPS/content.opf", `<package><metadata><dc:title>Mi libro &amp; yo</dc:title></metadata><manifest>
        <item id="c" href="cover.xhtml" media-type="application/xhtml+xml"/>
        <item id="two" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
        <item id="one" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
        <item id="css" href="s.css" media-type="text/css"/></manifest>
        <spine><itemref idref="c"/><itemref idref="one"/><itemref idref="two"/></spine></package>`],
      ["OEBPS/cover.xhtml", chapter("", ["Cubierta"])],
      ["OEBPS/text/ch1.xhtml", chapter("Uno", [long, "¿Dónde está el gato? No lo sé."])],
      ["OEBPS/text/ch2.xhtml", chapter("Dos", [long])],
    ]);
    const p = await parseFile("es", "mi_libro.epub", book);
    expect(p.kind).toBe("epub");
    expect(p.title).toBe("Mi libro & yo");
    expect(p.parts.map((x) => x.title)).toEqual(["Uno", "Dos"]);
    expect(p.parts[0].lines).toContain("¿Dónde está el gato?");
    expect(p.parts[0].lines[0]).toBe("El perro come pan en la cocina de la casa.");
  });

  it("turns chapter HTML into paragraphs without ruby readings or footnote marks", () => {
    const r = htmlText(`<body><h2>第一章</h2><p><ruby>猫<rt>ねこ</rt></ruby>が好き<sup>1</sup>。</p><p>A&nbsp;&#233;&eacute;</p></body>`);
    expect(r.heading).toBe("第一章");
    expect(r.paragraphs).toEqual(["猫が好き。", "A éé"]);
  });

  it("reads subtitles: no numbers, times, tags, sound notes or dashes", () => {
    const srt = "1\n00:00:01,000 --> 00:00:02,000\n<i>- Hola.</i>\n- ¿Qué tal?\n\n2\n00:00:03,000 --> 00:00:04,000\n[PUERTA] ♪ Bien, gracias. ♪\n\n3\n00:00:05,000 --> 00:00:06,000\n(RISAS)\n";
    expect(subtitleText(srt)).toBe("Hola. ¿Qué tal? Bien, gracias.");
    const vtt = "WEBVTT\n\nNOTE made by hand\n\nintro\n00:01.000 --> 00:02.000 align:start\nBonjour {\\an8}tout le monde.\n";
    expect(subtitleText(vtt)).toBe("Bonjour tout le monde.");
  });

  it("splits into parts of about 24 lines", async () => {
    const lines = Array.from({ length: 60 }, (_, i) => `Line ${i}.`);
    const parts = chunk("Ep", lines);
    expect(parts.length).toBe(3);
    expect(parts.map((p) => p.title)).toEqual(["Ep · 1/3", "Ep · 2/3", "Ep · 3/3"]);
    expect(parts.flatMap((p) => p.lines)).toEqual(lines);
    const p = await parseFile("pl", "notes.txt", enc.encode("Ala ma kota.\n\nKot ma Alę.").buffer as ArrayBuffer);
    expect(p).toMatchObject({ kind: "text", title: "notes", parts: [{ title: "notes", lines: ["Ala ma kota.", "Kot ma Alę."] }] });
  });

  it("keeps files on the device", async () => {
    const src = await addSource("es", { title: "T", kind: "text", parts: [{ title: "T", lines: ["Hola."] }] });
    expect((await listSources()).some((x) => x.id === src.id)).toBe(true);
    await removeSource(src.id);
    expect((await listSources()).some((x) => x.id === src.id)).toBe(false);
  });
});

describe("estimates", () => {
  let es: Freq, ja: Freq, ar: Freq;
  beforeAll(async () => { es = (await loadFreq("es"))!; ja = (await loadFreq("ja"))!; ar = (await loadFreq("ar"))!; });

  it("finds words: names skipped, French elisions split, Japanese by the list's forms", async () => {
    expect(wordsOf("es", "Ayer Pedro comió 3 manzanas.")).toEqual(["Ayer", "comió", "manzanas"]);
    expect(wordsOf("fr", "J’ai vu l’homme.")).toEqual(["J’", "ai", "vu", "l’", "homme"]);
    expect(wordsOf("ja", "私は猫が好きです。", ja)).toEqual(["私", "は", "猫", "が", "好き", "です"]);
  });

  it("counts known words through their lemmas", () => {
    const known = new Set(["comer", "manzana", "ayer"].map((w) => fold("es", w)));
    const e = estimate("es", ["Ayer comió manzanas y peras."], known, es);
    expect(e.words).toBe(5);
    expect(e.pct).toBeCloseTo(3 / 5);
    expect(e.unknown).toBe(2);
    const a = estimate("ar", ["وَالْكِتَابُ"], new Set([fold("ar", "كِتَاب")]), ar);
    expect(a.pct).toBe(1);
  });

  it("prefers parts just above the aim", () => {
    const aim = 0.95;
    const order = [0.8, 0.94, 0.96, 1].sort((a, b) => aimDistance(a, aim) - aimDistance(b, aim));
    expect(order).toEqual([0.96, 0.94, 1, 0.8]);
  });
});
