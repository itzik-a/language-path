"""Build the word-frequency lists in src/data/freq/<lang>.txt.

Sources (CC BY-SA 4.0, see src/data/freq/README.md):
  - FrequencyWords 2018 (Hermit Dave), word counts from OpenSubtitles: every language but Japanese.
    Subtitles are spoken language, and subtitle frequencies predict which words people know better
    than book or web counts do (Brysbaert & New 2009).
  - wordfreq (Robyn Speer) for Japanese: FrequencyWords' Japanese list is split into single characters.

Each surface form is turned into its dictionary form (simplemma; SudachiPy for Japanese; for Arabic only
clitics are taken off, and only when what's left is itself in the list), the counts are added up per
lemma, and the top lemmas are written one per line:  lemma <TAB> count <TAB> other forms, space-separated
(the forms let the app guess the lemma of a word in a text nobody has annotated yet).

Run:  python3 -m venv venv && venv/bin/pip install wordfreq simplemma sudachipy sudachidict_core
      venv/bin/python scripts/freq/build.py <dir with FrequencyWords {lang}.txt files> src/data/freq
"""
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

TOP = 10000
LANGS = ["pl", "ar", "el", "pt", "ru", "es", "fr", "it", "de", "nl"]
SCRIPT = {
    "ru": r"[а-яё\-]+", "el": r"[α-ωάέήίόύώϊϋΐΰς\-]+", "ar": r"[ء-ي]+",
    "pl": r"[a-ząćęłńóśźż\-]+", "pt": r"[a-záàâãçéêíóôõú\-]+", "es": r"[a-záéíóúüñ\-]+",
    "fr": r"[a-zàâæçéèêëîïôœùûüÿ'\-]+", "it": r"[a-zàèéìíîòóùú'\-]+", "de": r"[a-zäöüß\-]+", "nl": r"[a-zàáäéèëïóöü'\-]+",
}
# elided forms: the app's lemma for them (src/lib/claude.ts LANG_RULES)
ELIDED = {
    "fr": {"j'": "je", "l'": "le", "d'": "de", "qu'": "que", "c'": "ce", "n'": "ne", "s'": "se", "m'": "me", "t'": "te", "jusqu'": "jusque", "lorsqu'": "lorsque", "puisqu'": "puisque"},
    "it": {"l'": "il", "un'": "uno", "dell'": "di", "all'": "a", "nell'": "in", "dall'": "da", "sull'": "su", "c'": "ci", "m'": "mi", "t'": "ti", "s'": "si", "d'": "di", "quell'": "quello", "po'": "poco"},
}
# grammar words whose lemma simplemma gets wrong for this app (the app's own conventions)
FIX = {
    "fr": {"tu": "tu", "je": "je", "me": "me", "te": "te", "moi": "moi", "toi": "toi", "le": "le", "la": "le", "les": "le"},
    "es": {"la": "el", "los": "el", "las": "el"},
    "it": {"la": "il", "lo": "il", "i": "il", "gli": "il", "le": "il"},
    "de": {"die": "der", "das": "der", "den": "der", "dem": "der", "des": "der"},
}

# Japanese verb stems and endings that SudachiPy, given them alone, reads as something else
JA_FIX = {
    "し": "する", "さ": "する", "せ": "する", "され": "する", "させ": "する", "しよ": "する", "い": "いる", "なっ": "なる", "なり": "なる",
    "なら": "なる", "あっ": "ある", "あり": "ある", "まし": "ます", "ませ": "ます", "でし": "です", "でしょ": "です", "だっ": "だ", "だろ": "だ",
    "き": "来る", "こ": "来る", "来": "来る", "見": "見る", "言": "言う", "行": "行く", "知": "知る", "思": "思う", "出": "出る",
}
# Arabic spellings the app treats as one word (src/lib/langs.ts foldArabic)
def fold_ar(s):
    return re.sub("[أإآٱ]", "ا", s).replace("ى", "ي").replace("ة", "ه").replace("ؤ", "و").replace("ئ", "ي")


def nfc(s):
    return unicodedata.normalize("NFC", s)


def read_counts(path):
    out = []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        parts = line.rsplit(" ", 1)
        if len(parts) == 2 and parts[1].isdigit():
            out.append((nfc(parts[0].strip().lower()), int(parts[1])))
    return out


AR_PRE = ["وال", "فال", "بال", "كال", "لل", "ال", "و", "ف", "ب", "ل", "ك", "س"]
AR_SUF = ["هما", "كما", "هم", "هن", "كم", "كن", "نا", "ها", "ني", "ه", "ك", "ي"]


def arabic_base(w, have):
    """The word without its clitics, if that is itself a listed word (والكتاب → كتاب, بيته → بيت)."""
    best = w
    for p in [""] + AR_PRE:
        if p and not w.startswith(p):
            continue
        rest = w[len(p):]
        for s in [""] + AR_SUF:
            if s and not rest.endswith(s):
                continue
            core = rest[: len(rest) - len(s)] if s else rest
            # the article off (الكتاب → كتاب) when what's left is a listed word of 3+ letters; other clitics only when
            # the bare form is the more frequent one (بيته → بيت, but لكن stays: كن is rarer)
            article = p.endswith("ال") or p == "لل"
            ok = (article and not s and len(core) >= 3 and core in have) or (len(core) >= 2 and have.get(core, 0) > have[w])
            if core != w and ok and len(core) < len(best):
                best = core
    return best


def german_lemma(simplemma, w, have):
    """Subtitles are lower-cased, so read a word as a noun when that's the likely reading: the capitalised word
    lemmatises to a noun (hause → Haus, frauen → Frau), or it is a noun and the verb reading is rare (haus → Haus,
    not hausen). ja, hat, habe, dich stay what they are."""
    low = simplemma.lemmatize(w, lang="de")
    cap_w = w.capitalize()
    if not simplemma.is_known(cap_w, lang="de"):
        return low
    cap = simplemma.lemmatize(cap_w, lang="de")
    if not cap[:1].isupper():
        return low
    if cap != cap_w and low == w:
        return low  # the word is a lemma itself (a verb or adjective), e.g. leben
    if cap != cap_w or have.get(low.lower(), 0) < have.get(w, 0) / 20:
        return cap
    return low


def build_lang(lang, counts):
    import simplemma
    ok = re.compile(f"^{SCRIPT[lang]}$")
    have = {}
    for w, n in counts:
        have[w] = have.get(w, 0) + n
    by = defaultdict(lambda: [0, defaultdict(int)])
    total = 0
    for w, n in counts:
        if not ok.match(w) or not re.search(r"\w", w):
            continue
        total += n
        if lang in ELIDED and w in ELIDED[lang]:
            lem = ELIDED[lang][w]
        elif lang in FIX and w in FIX[lang]:
            lem = FIX[lang][w]
        elif lang == "ar":
            lem = fold_ar(arabic_base(w, have))
        elif lang == "de":
            lem = nfc(german_lemma(simplemma, w, have))
        else:
            lem = nfc(simplemma.lemmatize(w, lang=lang))
        if "|" in lem:  # simplemma's "er|es|sie": keep the form
            lem = w
        e = by[lem]
        e[0] += n
        e[1][w] += n
    return by, total


def build_ja():
    import wordfreq
    from sudachipy import dictionary, tokenizer
    tok = dictionary.Dictionary().create()
    mode = tokenizer.Tokenizer.SplitMode.C
    by = defaultdict(lambda: [0, defaultdict(int)])
    total = 0
    freqs = wordfreq.get_frequency_dict("ja")  # the stored list: no tokenizer (MeCab) needed
    for w in sorted(freqs, key=lambda k: -freqs[k])[:40000]:
        if not re.match(r"^[぀-ヿ一-鿿々ー]+$", w):
            continue
        n = round(freqs[w] * 1e9)
        if n <= 0:
            continue
        total += n
        if w in JA_FIX:
            lem = JA_FIX[w]
        else:
            ms = tok.tokenize(w, mode)
            lem = ms[0].dictionary_form() if len(ms) == 1 else w
        e = by[nfc(lem)]
        e[0] += n
        e[1][w] += n
    return by, total


def write(lang, by, total, out_dir):
    rows = sorted(by.items(), key=lambda kv: -kv[1][0])[:TOP]
    lines = [f"# {lang} total={total}"]
    for lem, (n, forms) in rows:
        fs = [f for f, _ in sorted(forms.items(), key=lambda kv: -kv[1]) if f != lem.lower()][:15]
        lines.append(f"{lem}\t{n}\t{' '.join(fs)}")
    p = Path(out_dir) / f"{lang}.txt"
    p.write_text("\n".join(lines) + "\n", encoding="utf-8")
    covered = sum(n for _, (n, _) in rows)
    print(f"{lang}: {len(rows)} lemmas, {covered / total:.1%} of tokens, {p.stat().st_size // 1024} KB")


def main():
    src, out = sys.argv[1], sys.argv[2]
    Path(out).mkdir(parents=True, exist_ok=True)
    only = sys.argv[3:] or ["ja"] + LANGS
    for lang in only:
        if lang == "ja":
            by, total = build_ja()
        else:
            by, total = build_lang(lang, read_counts(Path(src) / f"{lang}.txt"))
        write(lang, by, total, out)


if __name__ == "__main__":
    main()
