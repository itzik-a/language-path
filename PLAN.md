# Language Path: plan

My language-learning app for **Japanese, Polish, Arabic (MSA), Greek (modern), Portuguese (European), Russian, German, Dutch, Spanish, French and Italian**, aimed at listening, conversation and reading. It installs on the iPhone Home Screen and runs in the browser on the MacBook, works offline, and syncs through an encrypted private gist. Claude (my own key, on the device) writes stories at my level, explains words, and is my conversation partner.

## 1. What the research says, and what the app does with it

| Technique | Evidence | In the app |
|---|---|---|
| Spaced repetition | Strong: spacing beats massed study for L2 vocabulary (Kim & Webb 2022 meta-analysis, small-to-medium effect) | **FSRS-6** (`ts-fsrs`), 90% target recall, a daily cap on new words so reviews stay ~15 min |
| Retrieval practice | Strong: recalling beats re-reading, when recall mostly succeeds | Every card asks first, shows second; I grade myself (Again / Hard / Good / Easy) |
| Comprehensible input | Strong: reading on your own needs ~95–98% known words; incidental learning is real but slow | Stories written for me from my own known-word list, with a few new words each, shown before I read |
| Nation's four strands | The standard course-design framework | Today balances input (listen/read), output (talk), focused study (cards) and fluency (re-listening to easy stories faster) |
| Output + corrective feedback | Good: corrections help; immediate vs delayed makes no difference to gains, learners like immediate | Talk with Claude; each of my lines gets a quiet correction; mistakes become cards |
| Words in context, with audio | Good | Cards carry an example sentence and audio; words added from texts also get a cloze card |
| Perception training (HVPT) | Strong for sounds my languages lack | Minimal-pair listening (Japanese long vowels / double consonants, Polish sz/ś/ł, Arabic emphatics and throat letters) |
| Shadowing, dictation | Moderate | In the reader: repeat a sentence after the voice and hear both; type what you hear |
| Frequency first | Strong: the top ~2,000 words cover most of everyday text | Starter words are the most common ones; Claude adds the next most frequent words I don't have |

Skipped on purpose: learning styles, translation drills of tiny sentences, heavy gamification, unlimited new cards, immersion in material I can't follow.

## 2. My languages

| | Japanese | Polish | Arabic (MSA) |
|---|---|---|---|
| Where I start | Some hiragana / katakana, ~300 kanji | ~35 words (kobieta, chłopcy, jabłka…) | From zero |
| Script | Kana trainer; my known kanji pasted in once; furigana only over kanji I don't know | Latin + ą ę ł ś ź ż ć ń; sounds page (cz, sz, rz…) | Alphabet trainer with each letter's four forms and its Hebrew counterpart; vowel marks (harakat) on by default |
| Typing | Romaji is turned into kana as I type | Missing diacritics accepted as "almost" | Optional; cards are graded by saying the answer |
| Extras | | Case endings shown in word notes | Root and Hebrew cognate on words (كتب ↔ כתב), right-to-left layout |
| Voice | iPhone/Mac Japanese voice (single words read from their kana, so kanji aren't misread) | Polish voice | Arabic voice, fed vowelled text |

Added 2026-11-24:

| | Greek (modern) | Portuguese (European) |
|---|---|---|
| Where I start | From zero | Beginner-intermediate; I speak Spanish |
| Script | Alphabet trainer with each letter's Hebrew counterpart (both come from Phoenician: α–א, β–ב…), and the letter pairs (ου, αι, μπ, ντ…) | Latin; a sounds page for what Portugal sounds like (swallowed vowels, ão, lh, nh, sh for s) |
| Typing | Missing accents are "almost"; typing in Latin letters is checked by sound | Missing accents are "almost" |
| Extras | Transliteration under every word, worked out on the device (stress marked); stress minimal pairs (πότε / ποτέ) | Starter words are Portugal's words (autocarro, comboio, telemóvel) and Spanish false friends (esquisito, polvo, embaraçado); Claude writes pt-PT only (tu, estar a + infinitive) |
| Voice | Greek voice | Portugal voices first (Joana, Catarina); Brazilian ones are labelled |

Added 2026-11-26:

| | Russian |
|---|---|
| Where I start | Beginner: a few words, can barely read Cyrillic yet |
| Script | Alphabet trainer in learning order: the letters that look and sound like English (А К М О Т), the false friends (В Н Р С У Х), the cousins of Greek letters (Г Д Л П Ф), the new consonants (Б З Ж Й Ц Ч Ш Щ), the vowels (И Ы Э Е Ё Ю Я) and the two signs; Hebrew counterparts by sound (ш–ש, ц–צ, х–ח). A sounds page: stress, the reduced о (молоко́ = malakó), soft and hard, ы, final devoicing |
| Typing | Stress marks and ё are ignored; typing in Latin letters is checked by transliteration (privet = приве́т) |
| Extras | Stress marked on every word (setting "Stress marks"), as learner books do; transliteration under words, worked out on the device; stress minimal pairs (за́мок / замо́к) |
| Voice | Russian voice (Milena on Apple devices), fed text without stress marks |

| | Spanish |
|---|---|
| Where I start | Advanced: I read whole books and understand what I hear; I need conversation |
| Script | Nothing to learn; minimal pairs for stress (pago / pagó) and r / rr |
| Typing | Missing accents are "almost" |
| Extras | Starter words are conversation glue and colloquial verbs (pues, encima, total, enterarse, liarse, apetecer), 5 new a day; Talk scenes for arguing, discussing a book, a job interview, catching up; Claude speaks at native level in the variety my level text names |
| Voice | Spain first; the voice picker names each voice's region |

| | French | Italian |
|---|---|---|
| Where I start | Advanced: whole books, understand what I hear; I need conversation | The same |
| Script | Minimal pairs: u / ou, the nasals (vin / vent, bon / banc), eu / é | Minimal pairs: double consonants (pala / palla, nono / nonno), stress, open / closed e |
| Typing | Missing accents are "almost" | Missing accents are "almost" |
| Extras | Spoken French starter words (bah, du coup, carrément, la flemme, bosser, piger, a little verlan: relou, ouf); Claude drops ne and uses on like natives; elided words are their own tokens | Conversation glue (allora, cioè, magari, mica, insomma, boh) and colloquial verbs (arrangiarsi, fregarsene, sbrigarsi); elision handled the same way |
| Voice | France first; regions named | Italy |

| | German |
|---|---|
| Where I start | Intermediate: everyday conversations and simple texts; mistakes with cases, word order, genders |
| Script | Minimal pairs: umlauts (Mutter / Mütter, schon / schön), long and short vowels (Stadt / Staat), ch / sch |
| Typing | ss, ae, oe, ue for ß ä ö ü are right; missing umlauts are "almost"; case ignored |
| Extras | Starter words: modal particles (doch, mal, halt), connectors with the word order they cause (obwohl, trotzdem, deshalb), separable and reflexive verbs (anrufen, sich freuen), nouns with their article; Talk scenes at a bakery, in a WG, at the Bürgeramt, with a colleague |
| Voice | Germany |

| | Dutch |
|---|---|
| Where I start | Intermediate: everyday conversations and simple texts; mix up de / het, word order, separable verbs |
| Script | Minimal pairs: short and long vowels (man / maan, zon / zoon), ij / ui, u / ui |
| Typing | Missing accents (één) are "almost" |
| Extras | Starter words: particles (toch, wel, even, maar, hoor), connectors with their word order (omdat, daarom), separable verbs (opbellen, meevallen / tegenvallen), gezellig, borrel; nouns labelled de / het; Talk scenes at a borrel, a bike shop, the GP, with a housemate |
| Voice | Netherlands first; Flemish voices are labelled |

## 3. Concepts

| Thing | What it is |
|---|---|
| **Word** | A dictionary form in one language: reading, transliteration, meaning, notes (root, Hebrew cognate, mnemonic), an example sentence. Status: *new* (queued) → *learning* (has cards) → *known*; or *ignored*. Its id is the language + lemma, so two devices adding the same word get one word. |
| **Card** | One way to practise a word or a character, with its own FSRS state and review log: **recognise** (see → meaning), **listen** (hear → meaning), **say** (meaning → word, added once recognition is solid), **cloze** (a sentence with the word missing), **script** (a kana or letter). Two cards of the same word never come the same day. |
| **Text** | A story or a pasted text, split into sentences of tokens (surface, lemma, reading, meaning in context), with a translation per sentence. Tap a word to see it or add it. |
| **Chat** | A conversation with Claude in a scenario (café, introducing myself, directions…), at my level, with corrections and an end-of-chat review. |
| **Day log** | Per day, language and device: reviews, new words, minutes of reading/listening, chat turns. Feeds the streak and progress. |

## 4. Screens

Tabs: **Today · Read · Talk · Words**. The active language is a switch at the top (あ · Pl · ع).

- **Today**: the four strands for the active language with today's progress: reviews due (start), the next story, a conversation, a fluency re-listen; the script trainer while the script isn't learned; streak and minutes this week.
- **Review**: one card at a time, audio first, four grade buttons showing the next interval.
- **Read**: my texts (new / read), *Write me a story* (topic, length), *Paste a text*; the reader: tap a word, play sentence by sentence with the line highlighted, speed, listen-first (text hidden), translation per line, shadow (record and compare), dictation.
- **Talk**: scenarios and past chats; the chat with voice in (speech recognition or the keyboard's dictation) and out (the voice reads each reply), tap any word, corrections, and *Finish* for a review that turns mistakes into cards.
- **Words**: search, filter by status, add a word; a word's page with its cards and their next dates; scripts (kana, alphabet, known kanji, Polish sounds, minimal pairs); stats (reviews per day, recall rate, due forecast).
- **Settings** (from the top bar): sync, Claude key and model, per-language settings (new words a day, level description, furigana, harakat, transliteration, voice and speed), backup.

## 5. Storage, sync, Claude

- **On the device**: IndexedDB (localStorage is capped at ~5 MB on Safari), one state object kept in memory. Voice choice, active language and the Claude key are per device.
- **Sync**: one private gist file, gzip-compressed then encrypted (AES-256-GCM, PBKDF2 key from a passphrase per device), the finance-path pattern. Merge per item by `updatedAt`; card review logs are unioned. Backups are encrypted the same way.
- **Claude**: called from the browser with my key (kept only on that device), via the official SDK with structured outputs. Default model Claude Opus 5.5 (changeable in settings), low effort for chat and lookups, server-side fallback on. Jobs: write a story at my level, annotate a pasted text, explain a word, suggest the next words to learn, play a conversation partner, review a chat. Nothing is sent to Claude except the text of that job (my known-word list for stories).

## 6. Milestones

1. **Scaffold**: plan, CLAUDE.md, PWA, Pages deploy, IndexedDB store, the three languages, voices, the shell with the language switch, starter words.
2. **Scripts**: hiragana and katakana, the Arabic alphabet and harakat (with Hebrew counterparts), known-kanji import, romaji → kana, Polish sounds, minimal-pair listening.
3. **Cards**: FSRS scheduling, the five card kinds, the review screen, sibling burying, new words a day, Words list and word page, stats.
4. **Reader & listening**: annotated texts, tap-a-word, furigana for unknown kanji, harakat / transliteration, sentence-by-sentence audio with highlight, speed, listen-first, shadowing, dictation, a starter story per language.
5. **Sync & backup**: encrypted, compressed gist sync; encrypted backup file.
6. **Claude**: key and model, stories at my level (known-word coverage), paste-and-annotate, explain a word, next words to learn.
7. **Talk**: scenarios, chat with corrections, voice in and out, end-of-chat review → cards.
8. **Today & progress**: the four-strand day, minutes and streak, progress charts.

Status 2026-11-23: 1–8 built and live. Checked: phone and desktop widths, light and dark, all three languages (furigana, right-to-left Arabic); 35 tests (starter data, furigana, romaji, queue and grading, merge, encryption with gzip, Claude jobs against a fake API). Since checked on the real devices (2026-12-06).

## 7. Follow-ups

- FSRS parameter optimisation from my own review logs (once there are a few thousand).
- Arabic dialect (Levantine / Egyptian) as a conversation setting.
- ~~Kanji cards (meaning + reading) for kanji met in words.~~ Built 2026-12-07: the 2,311 most used kanji come with the app (KANJIDIC2 + JMdict), new kanji cards each day (5 by default, kanji in my words first, then the most used), and a kanji I know well drops its furigana. See the Kanji bullet in CLAUDE.md.
- ~~Polish declension tables on noun / adjective pages.~~ Built 2026-11-27 as G3 "All forms" (§7b): on any word's page in every language with a Grammar section, its full declension or conjugation, written by Claude Opus on request and kept on the word.
- A phone-friendly "hands-free" talk mode (listen → reply → listen) and pronunciation feedback.
- Import from feed-path (articles in Polish / Japanese / Arabic) into Read.
- Hosting (2026-12-05, for later; for all my Pages apps, not only this one): move from GitHub Pages to Cloudflare Pages or Netlify (both free and both build from a private repo), then make the repos private. GitHub Pages on a private repo needs a paid plan. The new URL is a new origin, so on each device: reinstall the PWA, and re-enter the Claude / Google keys and the gist token + passphrase (the data comes back from the gist). Update the deploy workflow, the CLAUDE.md Deploy section, and the "never commit a real export (the repo is public)" note.

## 7b. Grammar (2026-11-27)

A Grammar section per language: cases, tenses, verb forms. Built first for Polish, Russian and German (the ones that lean most on cases), reviewed by me before it goes live; the other eight languages come after.

- **G1 Topics & lessons**: an ordered topic list per language (A1 → B2); a lesson is written by Claude Opus the first time I open its topic (explanation, tables, examples with my words, Hebrew/English comparison, common mistakes) and kept, synced.
- **G2 Practice**: about a dozen exercises per lesson (fill the gap with the right form), with their own spaced repetition, in a practice I start myself (never in the daily cards); "More exercises" on request.
- **G3 All forms**: on a word's page, its full declension or conjugation.
- **G4 Links**: grammar hints in glosses open their topic; Talk corrections are tagged with a topic, listed on its page and suggested on Today.
- **G5 Stories**: "A story that uses it" writes a story full of the topic's forms.

Decisions: lessons written by Claude (not by hand), always on Opus whatever the model setting; practice separate from the daily reviews; a missing accent that is the ending (kawę) is "almost", one wrong letter is wrong.

Status 2026-11-27: G1–G5 built for pl / ru / de, reviewed and live (2b3b969); then topic lists for the other eight languages (ja, ar, el, pt, es, fr, it, nl; es / fr / it from B1), with kana / Latin readings on Japanese and Arabic drills. Since checked on the real devices (2026-12-06).

## 7c. Ideas from Sluka (2026-12-02)

Sluka (a reading extension) does three proven things this app didn't. Its own method (no spaced repetition, reading with 40% unknown words) is not taken over: the 95–98% known-word threshold and FSRS stay.

- **F1 Frequency lists**: a real word-frequency list per language (10,000 lemmas from film and TV subtitles: FrequencyWords / OpenSubtitles 2018, Japanese from wordfreq; CC BY-SA 4.0; built by `scripts/freq/build.py`). Subtitle frequencies predict which words people know better than book counts (Brysbaert & New 2009). Uses: a word's rank in the word sheet and on its page; "I know the N most common words" (a slider with how much of everyday speech they cover), which counts them as known in coverage and in what Claude writes, without making cards; and "Next common words" picks the next words to learn from the list (Claude writes their meanings and examples) instead of Claude guessing what's frequent.
- **F2 Real content, best for me**: import an EPUB, subtitles (.srt / .vtt) or a .txt file. It stays on the device (not synced: books are big), split into parts of about 24 sentences. Each part gets an estimate of the share of words I know, worked out on the device from the frequency list's forms. "Best for me" lists the parts nearest my aim (95% by default; 90 / 95 / 98). Opening a part annotates it (Claude) and makes it a normal text, which syncs. Extensive reading at 95–98% coverage is the evidence-backed way to grow vocabulary at intermediate and advanced levels (Nation; Hu & Nation 2000).
- **F3 Listening check**: in listen-first mode each hidden line asks "Understood / Partly / Didn't" before it shows. Lines I only partly got or missed become **sentence listening cards** (hear the line, then see it and its translation) in the daily reviews, at most 10 new ones a day. Listening first and checking against the text after is how listening is trained (Vandergrift & Goh); whole spoken sentences were missing from the cards (all were single words).

Status 2026-12-02: F1–F3 built and live. Checked in headless Chrome (phone and desktop widths, light and dark, Spanish): the common-words sheet, importing an EPUB and subtitles, a part opened without Claude, the listening check and a hear card in reviews. Since checked on the real devices (2026-12-06).

## 7d. Build-up sessions (2026-12-02)

Audio lessons in the style of Michel Thomas and Language Transfer, which I find the best way into a new language: the structure is built with me one small piece at a time, and I work out each sentence myself instead of memorising rules. Why it works (Solity's analysis of the method): every answer is something I produce myself (the generation effect, retrieval practice); one new piece at a time, combined straight away with everything I have (low load, sentences from the first minute); earlier pieces come back at growing gaps, mixed in with the new ones; I hear the right version straight after my try; grammar comes out of the examples, never as a table. Its weak spots (few words, slow clear speech only, a lot of English) are covered by the rest of the app: cards, frequency lists, stories, imports and the listening check. No course material is copied: Claude writes the sessions in this style.

Starts with Greek, Arabic, Polish, Japanese and Portuguese (my beginner languages); the others can follow.

- **B1 Sessions and the player**: Claude Opus writes numbered sessions per language, each about 40–60 steps (~15–20 minutes). A step is an optional short spoken explanation (a new piece, or a pattern pointed out), an English sentence to say, and the answer (other right answers too; kana for Japanese, Latin letters for Arabic). One new piece at a time, every prompt answerable with what came before; session n is given the pieces sessions 1 … n − 1 brought in, so it carries on and recycles them. The notes use what I already know: Hebrew roots and words for Arabic, Spanish for Portuguese (where it's the same, where it isn't: false friends, pt-PT forms), English words from Greek. The player says the prompt in an English voice, gives me time to say it out loud, then plays the answer in the language (Google voice when one is chosen); I tap Got it or Not quite, and misses come back a few steps later. Optional: say it into the microphone and the app compares. A hands-free mode moves on by itself after a pause (short / normal / long) and keeps the screen on. A session remembers where I stopped (synced). A wish for the next session ("ordering food") is optional.
- **B2 Links**: steps I got "Not quite" become **"Say it" cards** in the daily reviews (English → say it, then hear and see it; at most 10 new a day). Each session names the grammar topics it touches; the topic page lists those sessions. Entry points: Talk (a card above the scenes), Today's Talk strand (the next session / step), and the sidebar under Talk.

Decisions: sessions written by Claude in the method's style, never copied from a course; always Opus (a wrong form taught by ear sticks); English as the language of the prompts; misses go to the daily reviews as cards (spaced retrieval of whole sentences), capped like hear cards.

Status 2026-12-02: B1–B2 built and live. Checked in headless Chrome (phone and desktop widths, light and dark; Greek, Arabic, Japanese with hand-made sessions): the session list, the player (show, Got it / Not quite, a miss put back, the end), hands-free and pause, a "Say it" card in reviews (Greeklish typed answer counted right), the links on Today, Talk and the sidebar. Since checked on the real devices (2026-12-06).

Not planned yet: audio that keeps playing with the iPhone screen locked (a web page's speech stops then; a whole session rendered into one audio track from Google clips might keep playing, to try later).

## 7e. Forms: the rules behind every form (2026-12-11)

The lessons explain one point at a time; "All forms" shows one word. What was missing: the **system**, so I can make any form of any verb, noun or adjective myself, with the exceptions. A **Forms** section under Grammar for all eleven languages: a fixed list of chapters per language, each one pattern (Spanish -ar verbs, stem-changing verbs, Polish feminine nouns, Arabic hollow verbs, Japanese godan verbs…). A chapter: how to spot the pattern from the dictionary form, the rules, model tables (tap to hear), the exceptions with their key forms (most common first), links to the lessons on the same thing, and drills that ask for a form of a word (many of them words I haven't met: the point is applying the rule), practised like a lesson's drills (own FSRS progress, never in the daily reviews; "Due again" mixes them in).

Decisions (mine, 2026-12-11): the chapters are **shipped with the app**, written and checked when built, not written by Claude (offline, instant, free, fixed); verbs, nouns, adjectives, and pronouns / articles / numbers where a language declines them.

- **F1** The section, chapter pages and practice, and Polish.
- **F2** Russian and German. **F3** Greek and Arabic. **F4** Japanese and Portuguese. **F5** Spanish, French, Italian and Dutch.
- **F6** "Any word": type any verb or noun, see all its forms (Claude, as "All forms") and which chapter's rule it follows, or that it's an exception; "All forms" on a word page names its chapter too.

Status 2026-12-11: F1 and F2 built.

## 8. Decisions (2026-11-23)

- 2026-11-24: Greek (modern, from zero) and European Portuguese (beginner-intermediate, knows Spanish) added.
- 2026-11-26: Google Cloud voices (Chirp 3 HD), optional with my own Google API key on the device: iPhone has no Google voices, and Chrome's leave out Arabic, Greek and European Portuguese. Those three switch to Google as soon as a key is saved; every other language can in Settings → Voice. Clips cached on the device; offline falls back to the device voice.
- 2026-11-26: Dutch added (intermediate).
- 2026-11-26: German added (intermediate). Nouns keep their capital in lemmas.
- 2026-11-26: French and Italian added (both advanced; conversation practice first; 5 new words a day).
- 2026-11-26: Spanish added (advanced; conversation practice first). The phone's language switch became a picker: seven buttons don't fit.
- 2026-11-26: Russian added (beginner, still learning to read Cyrillic). Stress is written with U+0301 in starter words and asked of Claude; ids drop it.

- Three languages, all beginners; goals: listening, conversation, reading.
- Arabic: MSA everywhere (matches the built-in voices); a spoken dialect can come later as a setting.
- Claude key on the device (added at the end); standalone app, not part of knowledge-path.
- Public repo `itzik-a/language-path` for free GitHub Pages; my learning data never goes in the repo.
