/* Build-up sessions that come with the app (PLAN.md §7d), written by Claude Opus 5.5 in the session style the app asks
   for: every new piece taught first (said in the language's voice, explained, often modelled), then built with.
   A shipped session takes its place when there's none with its id, or only one I removed that Claude wrote
   (`seedBuilds()`); once I remove a shipped one it stays removed. Never change a shipped session's id.

   Arabic session 1 (2026-12-14): nominal sentences only (no verbs or prepositions yet), so every noun and
   adjective is in the nominative (-un / -u), fully vowelled, readings with the endings as written. */
import type { Build, BuildStep } from "../types";

/** When the shipped sessions were added (a replaced removed copy is outdone by one ms: seedBuilds). */
const SEED_AT = Date.UTC(2026, 11, 14, 7, 30);

const st = (en: string, answer: string, reading: string, note = "", fresh = "", alts: string[] = []): BuildStep =>
  ({ note, en, answer, alts, reading, ...(fresh ? { fresh } : {}) });

const arSteps: BuildStep[] = [
  // I, here, no "am"
  st("I", "أَنَا", "anā",
    "Let's start with a word you nearly know. 'I' in Arabic is [[أَنَا|anā]], very close to Hebrew אני. Once more: [[أَنَا|anā]].",
    "أَنَا = I"),
  st("I'm here.", "أَنَا هُنَا", "anā hunā",
    "'Here' is [[هُنَا|hunā]]. Hebrew has a cousin of it in הֵנָּה, 'to here'. And the good news: Arabic has no word for 'am', 'is' or 'are'. As in Hebrew אני פה, you just put the two words side by side.",
    "هُنَا = here"),
  st("He's here.", "هُوَ هُنَا", "huwa hunā",
    "'He' is [[هُوَ|huwa]], Hebrew הוּא with an 'a' on the end: [[هُوَ|huwa]].",
    "هُوَ = he"),
  st("She's here.", "هِيَ هُنَا", "hiya hunā",
    "And 'she' is [[هِيَ|hiya]], like Hebrew הִיא: [[هِيَ|hiya]].",
    "هِيَ = she"),
  st("You're here. (to a man)", "أَنْتَ هُنَا", "anta hunā",
    "'You', to a man, is [[أَنْتَ|anta]]. It's Hebrew אַתָּה, with the n that Hebrew swallowed still there: [[أَنْتَ|anta]].",
    "أَنْتَ = you (to a man)"),
  st("You're here. (to a woman)", "أَنْتِ هُنَا", "anti hunā",
    "To a woman, it ends in i: [[أَنْتِ|anti]], like Hebrew אַתְּ. [[أَنْتَ|anta]] to a man, [[أَنْتِ|anti]] to a woman.",
    "أَنْتِ = you (to a woman)"),
  st("I'm here.", "أَنَا هُنَا", "anā hunā"),

  // questions, yes and no
  st("Is she here?", "هَلْ هِيَ هُنَا؟", "hal hiya hunā?",
    "To ask a yes-or-no question, put [[هَلْ|hal]] in front, like Hebrew הַאִם. Nothing else changes: [[هَلْ هُوَ هُنَا؟|hal huwa hunā?]], is he here?",
    "هَلْ = (starts a yes / no question)"),
  st("Are you here? (to a man)", "هَلْ أَنْتَ هُنَا؟", "hal anta hunā?"),
  st("Are you here? (to a woman)", "هَلْ أَنْتِ هُنَا؟", "hal anti hunā?"),
  st("Yes, I'm here.", "نَعَمْ، أَنَا هُنَا", "naʿam, anā hunā",
    "'Yes' is [[نَعَمْ|naʿam]]. The sound in the middle is ع, the throaty Hebrew ע as Arabic still says it: [[نَعَمْ|naʿam]].",
    "نَعَمْ = yes"),
  st("No, she's here.", "لَا، هِيَ هُنَا", "lā, hiya hunā",
    "'No' is [[لَا|lā]], just like Hebrew לֹא.",
    "لَا = no"),
  st("Is he here? Yes, he's here.", "هَلْ هُوَ هُنَا؟ نَعَمْ، هُوَ هُنَا", "hal huwa hunā? naʿam, huwa hunā"),

  // where, there
  st("Where is she?", "أَيْنَ هِيَ؟", "ayna hiya?",
    "'Where' is [[أَيْنَ|ayna]]. Hebrew has it in אַיֵּה, and inside אֵיפֹה. It goes first, and again there's no 'is': [[أَيْنَ هُوَ؟|ayna huwa?]], where is he?",
    "أَيْنَ = where"),
  st("Where are you? (to a woman)", "أَيْنَ أَنْتِ؟", "ayna anti?"),
  st("Where are you? (to a man)", "أَيْنَ أَنْتَ؟", "ayna anta?"),
  st("Where am I?", "أَيْنَ أَنَا؟", "ayna anā?"),
  st("He's there.", "هُوَ هُنَاكَ", "huwa hunāka",
    "'There' is 'here' with -ka on the end: [[هُنَا|hunā]], here; [[هُنَاكَ|hunāka]], there.",
    "هُنَاكَ = there"),
  st("Where is she? She's there.", "أَيْنَ هِيَ؟ هِيَ هُنَاكَ", "ayna hiya? hiya hunāka"),
  st("Is he there? No, he's here.", "هَلْ هُوَ هُنَاكَ؟ لَا، هُوَ هُنَا", "hal huwa hunāka? lā, huwa hunā"),

  // a house, a book: the -un ending
  st("a house", "بَيْتٌ", "baytun",
    "Now a thing. 'House' is [[بَيْت|bayt]], Hebrew בַּיִת. As 'a house' it gets an ending you hear as -un: [[بَيْتٌ|baytun]]. That -un is Arabic's 'a'. In relaxed speech it's often dropped at the end of a sentence, but say it for now.",
    "بَيْتٌ = a house (the -un ending = a)"),
  st("a book", "كِتَابٌ", "kitābun",
    "'Book' is [[كِتَاب|kitāb]], from k-t-b, the root of Hebrew כָּתַב, to write. Put the 'a' ending on it yourself.",
    "كِتَابٌ = a book"),
  st("This is a book.", "هٰذَا كِتَابٌ", "hādhā kitābun",
    "'This' is [[هٰذَا|hādhā]]. The dh sound, ذ, matches Hebrew ז, so its second half is a cousin of Hebrew זֶה. Again no 'is': [[هٰذَا بَيْتٌ|hādhā baytun]], this is a house.",
    "هٰذَا = this (for a masculine thing)"),
  st("Is this a house?", "هَلْ هٰذَا بَيْتٌ؟", "hal hādhā baytun?"),
  st("Yes, this is a house.", "نَعَمْ، هٰذَا بَيْتٌ", "naʿam, hādhā baytun"),
  st("Is this a book? No, this is a house.", "هَلْ هٰذَا كِتَابٌ؟ لَا، هٰذَا بَيْتٌ", "hal hādhā kitābun? lā, hādhā baytun"),

  // the: al-, and -un becomes -u
  st("the book", "الْكِتَابُ", "al-kitābu",
    "'The' is al-, joined to the front of the word, just like Hebrew ה. With it, the -un ending loses its n and becomes -u: [[بَيْتٌ|baytun]], a house; [[الْبَيْتُ|al-baytu]], the house.",
    "الْبَيْتُ = the house (al- = the; -un becomes -u)"),
  st("Where's the book?", "أَيْنَ الْكِتَابُ؟", "ayna l-kitābu?",
    "After a word that ends in a vowel, the a of al- slips away and the l joins on: [[أَيْنَ الْبَيْتُ؟|ayna l-baytu?]], where's the house?"),
  st("The book is here.", "الْكِتَابُ هُنَا", "al-kitābu hunā"),
  st("The house is there.", "الْبَيْتُ هُنَاكَ", "al-baytu hunāka"),
  st("Where's the house? It's there.", "أَيْنَ الْبَيْتُ؟ هُوَ هُنَاكَ", "ayna l-baytu? huwa hunāka",
    "Arabic has no 'it'. A masculine thing, like a house or a book, is simply [[هُوَ|huwa]], he.",
    "هُوَ = it (a masculine thing)"),
  st("Where's the book? It's here.", "أَيْنَ الْكِتَابُ؟ هُوَ هُنَا", "ayna l-kitābu? huwa hunā"),

  // big, small
  st("The book is big.", "الْكِتَابُ كَبِيرٌ", "al-kitābu kabīrun",
    "'Big' is [[كَبِيرٌ|kabīrun]], the root of Hebrew כַּבִּיר, mighty. It takes the same -un as a noun: [[الْبَيْتُ كَبِيرٌ|al-baytu kabīrun]], the house is big.",
    "كَبِيرٌ = big"),
  st("The house is small.", "الْبَيْتُ صَغِيرٌ", "al-baytu ṣaghīrun",
    "'Small' is [[صَغِيرٌ|ṣaghīrun]]. Hebrew has the same root in צָעִיר, young. It starts with a heavy, dark s: [[صَغِيرٌ|ṣaghīrun]].",
    "صَغِيرٌ = small"),
  st("Is it big? No, it's small.", "هَلْ هُوَ كَبِيرٌ؟ لَا، هُوَ صَغِيرٌ", "hal huwa kabīrun? lā, huwa ṣaghīrun"),
  st("This is big.", "هٰذَا كَبِيرٌ", "hādhā kabīrun"),

  // a big house: the adjective after the noun
  st("a big house", "بَيْتٌ كَبِيرٌ", "baytun kabīrun",
    "For 'a big house', the adjective comes after the noun, as in Hebrew בַּיִת גָּדוֹל, and both get the -un: [[كِتَابٌ صَغِيرٌ|kitābun ṣaghīrun]], a small book.",
    "بَيْتٌ كَبِيرٌ = a big house (the adjective comes after)"),
  st("This is a big house.", "هٰذَا بَيْتٌ كَبِيرٌ", "hādhā baytun kabīrun"),
  st("This is a small book.", "هٰذَا كِتَابٌ صَغِيرٌ", "hādhā kitābun ṣaghīrun"),
  st("Is this a big book?", "هَلْ هٰذَا كِتَابٌ كَبِيرٌ؟", "hal hādhā kitābun kabīrun?"),

  // the big house: al- on both
  st("the big house", "الْبَيْتُ الْكَبِيرُ", "al-baytu l-kabīru",
    "'The big house' takes al- twice, like Hebrew הַבַּיִת הַגָּדוֹל: [[الْكِتَابُ الْكَبِيرُ|al-kitābu l-kabīru]], the big book. Without the second al-, it's a sentence: [[الْكِتَابُ كَبِيرٌ|al-kitābu kabīrun]], the book is big.",
    "الْبَيْتُ الْكَبِيرُ = the big house (al- on both)"),
  st("Where's the big book?", "أَيْنَ الْكِتَابُ الْكَبِيرُ؟", "ayna l-kitābu l-kabīru?"),
  st("The big house is there.", "الْبَيْتُ الْكَبِيرُ هُنَاكَ", "al-baytu l-kabīru hunāka"),
  st("The house is big.", "الْبَيْتُ كَبِيرٌ", "al-baytu kabīrun"),

  // sun letters
  st("the small book", "الْكِتَابُ الصَّغِيرُ", "al-kitābu ṣ-ṣaghīru",
    "Some letters swallow the l of al-: the ones made with the tip of the tongue, like t, d, s, sh, r, z and n. The l becomes that letter, said twice. 'The sun' is [[الشَّمْسُ|ash-shamsu]], not al-shamsu, and these are called sun letters after it. So 'the small' is [[الصَّغِيرُ|aṣ-ṣaghīru]].",
    "الشَّمْسُ = the sun (al- blends into a sun letter)"),
  st("Where's the small house?", "أَيْنَ الْبَيْتُ الصَّغِيرُ؟", "ayna l-baytu ṣ-ṣaghīru?"),
  st("The small book is here.", "الْكِتَابُ الصَّغِيرُ هُنَا", "al-kitābu ṣ-ṣaghīru hunā"),

  // feminine: ة
  st("Where's the city? It's there.", "أَيْنَ الْمَدِينَةُ؟ هِيَ هُنَاكَ", "ayna l-madīnatu? hiya hunāka",
    "'A city' is [[مَدِينَةٌ|madīnatun]], Hebrew מְדִינָה. Words ending in this ة are feminine, like Hebrew words in ־ָה. With al-: [[الْمَدِينَةُ|al-madīnatu]], the city. And a feminine thing is [[هِيَ|hiya]], she.",
    "مَدِينَةٌ = a city (ـة = feminine; it = هِيَ)"),
  st("The city is small.", "الْمَدِينَةُ صَغِيرَةٌ", "al-madīnatu ṣaghīratun",
    "An adjective for a feminine word takes the ة too, as Hebrew adds ־ָה: [[كَبِيرٌ|kabīrun]] becomes [[كَبِيرَةٌ|kabīratun]]. [[الْمَدِينَةُ كَبِيرَةٌ|al-madīnatu kabīratun]]: the city is big.",
    "كَبِيرَةٌ = big (feminine: add ـة)"),
  st("a big city", "مَدِينَةٌ كَبِيرَةٌ", "madīnatun kabīratun"),
  st("the small city", "الْمَدِينَةُ الصَّغِيرَةُ", "al-madīnatu ṣ-ṣaghīratu"),
  st("This is a big city.", "هٰذِهِ مَدِينَةٌ كَبِيرَةٌ", "hādhihi madīnatun kabīratun",
    "For a feminine thing, 'this' is [[هٰذِهِ|hādhihi]], as Hebrew has זֹאת next to זֶה: [[هٰذَا بَيْتٌ|hādhā baytun]], this is a house; [[هٰذِهِ مَدِينَةٌ|hādhihi madīnatun]], this is a city.",
    "هٰذِهِ = this (for a feminine thing)"),
  st("Is this a small city?", "هَلْ هٰذِهِ مَدِينَةٌ صَغِيرَةٌ؟", "hal hādhihi madīnatun ṣaghīratun?"),
  st("No, it's a big city.", "لَا، هِيَ مَدِينَةٌ كَبِيرَةٌ", "lā, hiya madīnatun kabīratun"),

  // and
  st("a house and a book", "بَيْتٌ وَكِتَابٌ", "baytun wa-kitābun",
    "'And' is [[وَ|wa]], written joined to the next word, just like Hebrew ו: [[أَنَا وَأَنْتَ|anā wa-anta]], me and you.",
    "وَ = and (joined to the next word)"),
  st("He's here and she's there.", "هُوَ هُنَا وَهِيَ هُنَاكَ", "huwa hunā wa-hiya hunāka"),
  st("The city is big and the house is small.", "الْمَدِينَةُ كَبِيرَةٌ وَالْبَيْتُ صَغِيرٌ", "al-madīnatu kabīratun wa-l-baytu ṣaghīrun",
    "After wa, as after any vowel, the a of al- slips away: [[وَالْكِتَابُ|wa-l-kitābu]], and the book."),
  st("Are you here? (to a woman) Yes, I'm here.", "هَلْ أَنْتِ هُنَا؟ نَعَمْ، أَنَا هُنَا", "hal anti hunā? naʿam, anā hunā"),
  st("Where's the big book? It's there.", "أَيْنَ الْكِتَابُ الْكَبِيرُ؟ هُوَ هُنَاكَ", "ayna l-kitābu l-kabīru? huwa hunāka"),
  st("This is a small house and this is a big city.", "هٰذَا بَيْتٌ صَغِيرٌ وَهٰذِهِ مَدِينَةٌ كَبِيرَةٌ", "hādhā baytun ṣaghīrun wa-hādhihi madīnatun kabīratun"),
];

const arPieces = [
  "أَنَا = I",
  "هُنَا = here",
  "أَنَا هُنَا = I'm here: no word for am / is / are",
  "هُوَ = he",
  "هِيَ = she",
  "أَنْتَ = you (to a man)",
  "أَنْتِ = you (to a woman)",
  "هَلْ = starts a yes / no question",
  "نَعَمْ = yes",
  "لَا = no",
  "أَيْنَ = where",
  "هُنَاكَ = there",
  "بَيْتٌ = a house: the -un ending means 'a'",
  "كِتَابٌ = a book",
  "هٰذَا = this (masculine)",
  "الْبَيْتُ = the house: al- = the, and -un becomes -u",
  "هُوَ = it (a masculine thing)",
  "كَبِيرٌ = big",
  "صَغِيرٌ = small",
  "بَيْتٌ كَبِيرٌ = a big house: the adjective comes after",
  "الْبَيْتُ الْكَبِيرُ = the big house: al- on both",
  "الشَّمْسُ = the sun: al- blends into a sun letter",
  "مَدِينَةٌ = a city: ـة = feminine",
  "هِيَ = it (a feminine thing)",
  "كَبِيرَةٌ = big (feminine: add ـة)",
  "هٰذِهِ = this (feminine)",
  "وَ = and (joined to the next word)",
];

export const SEED_BUILDS: Build[] = [
  {
    id: "b_ar_1", updatedAt: SEED_AT, lang: "ar", n: 1, title: "I'm here: this, the, big and small",
    steps: arSteps, pieces: arPieces, topics: ["ar-nominal", "ar-article", "ar-adj", "ar-gender", "ar-cases"],
    at: 0, missed: [], model: "claude-opus-5-5", writtenOn: "2026-12-14", seeded: true,
  },
];

/** Add the shipped sessions: where there's no session with the id, or only one I removed that Claude wrote. */
export function seedBuilds(have: Build[]): Build[] {
  const byId = new Map(have.map((b) => [b.id, b]));
  const take = SEED_BUILDS.filter((s) => { const b = byId.get(s.id); return !b || (b.deletedAt && !b.seeded); });
  if (!take.length) return have;
  const ids = new Set(take.map((s) => s.id));
  // newer than the removed copy it replaces, so it wins the merge with a device that still has that copy
  return [...have.filter((b) => !ids.has(b.id)), ...take.map((s) => ({ ...structuredClone(s), updatedAt: Math.max(s.updatedAt, (byId.get(s.id)?.updatedAt ?? 0) + 1) }))];
}
