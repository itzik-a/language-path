# Word-frequency lists

One file per language: `<lang>.txt`. The first line is `# <lang> total=<tokens>`; then one lemma per line, most
common first (10,000 of them): `lemma <TAB> count <TAB> other forms, space-separated` (lower-cased; Arabic without
vowel marks, hamza seats folded the way `foldArabic()` does).

Built by `scripts/freq/build.py` from:

- **FrequencyWords** by Hermit Dave (https://github.com/hermitdave/FrequencyWords), 2018 lists, word counts from
  the OpenSubtitles 2018 corpus (http://opus.nlpl.eu/OpenSubtitles2018.php): every language but Japanese.
- **wordfreq** by Robyn Speer (https://github.com/rspeer/wordfreq), for Japanese.

Both are licensed **CC BY-SA 4.0**, and so are these derived lists. Forms were turned into lemmas with simplemma
(Adrien Barbaresi), and SudachiPy (Works Applications) for Japanese.
