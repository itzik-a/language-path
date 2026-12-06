# Kanji list

`kanji.txt`: 2,311 kanji, most used first: the 2,136 jōyō kanji and the 175 other kanji found in the 10,000 most
common Japanese words (`freq/ja.txt`), such as 嘘, 噂 and 貰. The first line is `# kanji n=<count> jouyou=<count>`,
then one kanji a line, tab-separated:

`kanji  grade  strokes  ppm  on  kun  meanings  examples`

- grade: 1–6 taught in primary school, 8 the rest of the jōyō list, 9 / 10 name kanji, 0 none
- ppm: uses per million kanji in the 10,000 most common words (0 = not in them)
- on: katakana; kun: hiragana, with okurigana after a dot (た.べる) and a dash for a prefix or suffix (both space-separated)
- meanings: separated by `; `
- examples: up to three `word:reading:meaning`, separated by `|`, most common first

Order: by use in the word list (each word's count added to every kanji in it), blended with KANJIDIC's newspaper
rank where a kanji has both. Kanji that aren't in the word list come after, by newspaper rank and then school grade.

Built by `scripts/kanji/build.py` from:

- **KANJIDIC2** (meanings, readings, grade, strokes, newspaper rank) and **JMdict** (the example words' readings and
  meanings), both © the Electronic Dictionary Research and Development Group (https://www.edrdg.org/), used under
  their licence, **CC BY-SA 4.0** (https://www.edrdg.org/edrdg/licence.html).
- The app's Japanese frequency list (`freq/ja.txt`, from wordfreq by Robyn Speer, CC BY-SA 4.0).

This derived list is licensed **CC BY-SA 4.0** too. The Kanji page in the app credits the sources.
