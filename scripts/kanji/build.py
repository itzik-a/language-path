"""Build src/data/kanji.txt: the kanji in everyday use, most used first, with meanings, readings and example words.

Sources (all from the Electronic Dictionary Research and Development Group, CC BY-SA 4.0; see src/data/kanji-README.md):
  - KANJIDIC2 (kanjidic2.xml): meanings, on / kun readings, school grade, stroke count, newspaper frequency rank.
  - JMdict (JMdict_e): readings and English meanings of the example words.
and the app's own Japanese frequency list (src/data/freq/ja.txt, wordfreq, CC BY-SA 4.0) for how often each kanji is
used: a kanji's count is the sum of the counts of the words it is written in.

Which kanji: the 2,136 jōyō kanji (KANJIDIC grades 1–6 and 8) plus the other kanji in the 10,000 most common words
(嘘, 噂, 貰…: common in speech, left off the official list).
Order: by the wordfreq count where the kanji is in the 10,000 most common words, blended with the newspaper rank
(so one odd word doesn't push a kanji up); the rest by newspaper rank, then school grade.

One line per kanji, tab-separated:
  kanji  grade  strokes  ppm  on  kun  meanings  examples
grade: 1–6 taught in primary school, 8 the rest of the jōyō list, 9/10 name kanji, 0 none; ppm: uses per million kanji
in the word list (0 = not in it); on: katakana, space-separated; kun: hiragana, okurigana after a dot (た.べる),
space-separated; meanings: "; "-separated; examples: up to 3 "word:reading:meaning", "|"-separated, most common first.

Run:  python3 scripts/kanji/build.py <dir with kanjidic2.xml and JMdict_e> src/data/freq/ja.txt src/data/kanji.txt
"""
import math
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

KANJI = re.compile(r"[一-鿿㐀-䶿豈-﫿々]")
EXAMPLES = 3
JOUYOU = (1, 2, 3, 4, 5, 6, 8)


def is_kanji(c):
    return bool(KANJI.fullmatch(c)) and c != "々"


def kanjidic(path):
    out = {}
    for _, el in ET.iterparse(path, events=("end",)):
        if el.tag != "character":
            continue
        lit = el.findtext("literal")
        misc = el.find("misc")
        grade = int(misc.findtext("grade") or 0)
        freq = int(misc.findtext("freq") or 0)
        strokes = int(misc.findtext("stroke_count") or 0)
        rm = el.find("reading_meaning")
        on, kun, means = [], [], []
        if rm is not None:
            for g in rm.findall("rmgroup"):
                for r in g.findall("reading"):
                    if r.get("r_type") == "ja_on":
                        on.append(r.text)
                    elif r.get("r_type") == "ja_kun":
                        kun.append(r.text)
                for m in g.findall("meaning"):
                    if m.get("m_lang") is None:
                        means.append(m.text)
        out[lit] = dict(grade=grade, freq=freq, strokes=strokes, on=on, kun=kun, means=means)
        el.clear()
    return out


def score(pri):
    """How common a JMdict spelling is, from its priority tags: everyday-use lists (ichi, spec) count more than newspaper
    counts (news, nf), since the app is about speech first."""
    sc = 0.0
    if pri & {"ichi1", "spec1"}:
        sc += 2
    elif pri & {"ichi2", "spec2"}:
        sc += 1
    if "news1" in pri:
        sc += 1
    for p in pri:
        if p.startswith("nf"):
            sc += (49 - int(p[2:])) / 49
    return sc


def kun_forms(kun):
    """た.べる → {"た", "たべる"}; prefixes and suffixes (-び, ひと-) without the dash."""
    out = set()
    for k in kun:
        k = k.strip("-")
        out.add(k.replace(".", ""))
        out.add(k.split(".")[0])
    return out


def jmdict(path, wanted, kd):
    """For each word in `wanted` (written with kanji): (reading, gloss, score), from its most common entry (a kanji on
    its own: an entry read with one of its kun readings first) and the entry's first reading (JMdict lists the usual
    one first); and every common word, for kanji the frequency list has no word for."""
    words = {}
    common_words = []
    for _, el in ET.iterparse(path, events=("end",)):
        if el.tag != "entry":
            continue
        kebs = [(k.findtext("keb"), {p.text for p in k.findall("ke_pri")}) for k in el.findall("k_ele")]
        rebs = [(r.findtext("reb"), {x.text for x in r.findall("re_restr")}, r.find("re_nokanji") is not None) for r in el.findall("r_ele")]
        sense = el.find("sense")
        glosses = [g.text for g in sense.findall("gloss")] if sense is not None else []
        gloss = "; ".join(glosses[:2])
        for keb, kpri in kebs:
            reading = next((r for r, restr, nok in rebs if not nok and (not restr or keb in restr)), None)
            if not reading or not gloss:
                continue
            sc = score(kpri)
            if len(keb) == 1 and keb in kd and reading in kun_forms(kd[keb]["kun"]):
                sc += 3
            if keb in wanted and (keb not in words or sc > words[keb][2]):
                words[keb] = (reading, gloss, sc)
            if score(kpri) >= 1:
                common_words.append((keb, reading, gloss))
        el.clear()
    return words, common_words


def read_freq(path):
    rows = []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        lemma, count = line.split("\t")[:2]
        rows.append((lemma, int(count)))
    return rows


def clean(s):
    return re.sub(r"[\t|:]", ",", s).strip()


def main(src_dir, freq_path, out_path):
    src = Path(src_dir)
    kd = kanjidic(src / "kanjidic2.xml")
    freq = read_freq(freq_path)

    counts = defaultdict(int)
    words_of = defaultdict(list)  # kanji → lemmas containing it, most common first
    for lemma, count in freq:
        for c in set(lemma):
            if c in kd:
                counts[c] += count * lemma.count(c)
                words_of[c].append(lemma)
    total = sum(counts.values())
    # radical forms the word list's tokens pick up (丶 丿 彡) and 曰, a radical in all but one rare word: not kanji to learn
    not_kanji = {"丶", "丿", "彡", "曰"}
    chosen = {k: v for k, v in kd.items() if (v["grade"] in JOUYOU or counts[k]) and k not in not_kanji}

    # order: blend the wordfreq rank with the newspaper rank where both exist
    by_count = sorted((c for c in chosen if counts[c]), key=lambda c: -counts[c])
    wf_rank = {c: i + 1 for i, c in enumerate(by_count)}

    def key(c):
        v = chosen[c]
        if c in wf_rank:
            r = wf_rank[c]
            if v["freq"]:
                r = math.sqrt(r * v["freq"])
            return (0, r, v["grade"] or 99)
        return (1, v["freq"] or 9999, v["grade"] or 99, v["strokes"])

    order = sorted(chosen, key=key)

    wanted = {w for c in order for w in words_of[c][:20]}
    jm, common_words = jmdict(src / "JMdict_e", wanted, kd)
    common_by_kanji = defaultdict(list)
    for keb, reading, gloss in sorted(common_words, key=lambda x: len(x[0])):
        for c in set(keb):
            if c in chosen and len(common_by_kanji[c]) < EXAMPLES:
                common_by_kanji[c].append((keb, reading, gloss))

    lines = []
    for c in order:
        v = chosen[c]
        ex = []
        listed = set(words_of[c])
        for w in words_of[c]:
            # a stem the word list split off (出来 of 出来る) is no example
            if any(x != w and x.startswith(w) and re.fullmatch(r"[ぁ-ゖ]+", x[len(w):]) for x in listed):
                continue
            if w in jm and jm[w][2] > 0 and not w.startswith(("ヶ", "か", "カ", "ケ")):
                r, g, _ = jm[w]
                if all(g != e[2] for e in ex):
                    ex.append((w, r, g))
            if len(ex) >= EXAMPLES:
                break
        for w, r, g in common_by_kanji[c]:
            if len(ex) >= EXAMPLES:
                break
            if all(w != e[0] for e in ex):
                ex.append((w, r, g))
        ppm = round(counts[c] * 1e6 / total) if counts[c] else 0
        lines.append("\t".join([
            c, str(v["grade"]), str(v["strokes"]), str(ppm),
            " ".join(v["on"][:3]), " ".join(v["kun"][:6]), "; ".join(clean(m) for m in v["means"]),
            "|".join(f"{clean(w)}:{clean(r)}:{clean(g)}" for w, r, g in ex),
        ]))
    head = f"# kanji n={len(lines)} jouyou={sum(1 for c in order if chosen[c]['grade'] in JOUYOU)}"
    Path(out_path).write_text(head + "\n" + "\n".join(lines) + "\n", encoding="utf-8")
    print(head, file=sys.stderr)


if __name__ == "__main__":
    main(*sys.argv[1:4])
