// What the Sheikh says on the Learn slides of each Alif Ba lesson, in the words of the booklet
// "Alif Ba, Your Road to Reading Qur'an Al-Kerim". Plain data with no imports, so scripts/voice/narration-list.mjs can
// list every sentence for his voice (Kokoro at deploy, then his own recorded voice).

export const LEARN = {
  1: {
    start: 'The Qur’an is written with 28 letters. Let us meet them one by one. Tap Hear, and say each letter after me.',
    end: 'Masha’Allah, you have met all 28 letters. Now practise them, and play to light their lanterns.',
  },
  2: {
    start: 'In the Qur’an, 29 surahs begin with letters on their own. These letters are read by their names, not with their vowel signs.',
    end: 'These openings are read by the names of their letters. Listen to each one again whenever you like.',
  },
  3: {
    start: 'A letter changes its shape at the beginning, in the middle and at the end of a word. Look at each letter’s four shapes.',
    nonjoin: 'Six letters never join the letter after them: alif, dal, dhal, ra, zay and waw. Look for the little gap after them.',
    end: 'Now you know how the letters are written in a word. Try tracing them, and find them in their shapes.',
  },
  4: {
    start: 'The harakat are the vowel signs. With fat-ha, kes-ra and dom-ma, a letter says a, i or u.',
    a: 'The fat-ha is placed above the letter. It makes the letter sound a.',
    i: 'The kes-ra is placed below the letter. It makes the letter sound i.',
    u: 'The dom-ma is placed above the letter. It makes the letter sound u.',
    rowA: 'Read every letter with a fat-ha. Tap each one to hear it, and say it after me.',
    rowI: 'Read every letter with a kes-ra.',
    rowU: 'Read every letter with a dom-ma.',
    end: 'Masha’Allah! Now you can read a, i and u with every letter.',
  },
  5: {
    start: 'Sukun, shadda and tanween are signs too. They help us say the letters, together with fat-ha, kes-ra and dom-ma.',
    sk: 'The sukun means the letter has no vowel of its own. No word begins with a sukun, so we join it to the letter before it.',
    rowSk: 'Read each letter with a sukun, joined to the alif before it.',
    sh: 'The shadda joins the letter to the one before it, like a sukun, and then reads it again with its vowel.',
    rowSh: 'Read each letter with a shadda.',
    tanween: 'At the end of a word, two fat-ha, two kes-ra and two dom-ma are called tanween. They say an, in and un.',
    rowAn: 'Two fat-ha make the letter sound an.',
    rowIn: 'Two kes-ra make the letter sound in.',
    rowUn: 'Two dom-ma make the letter sound un.',
    end: 'Masha’Allah! Sukun, shadda and tanween are now your friends.',
  },
  6: {
    start: 'Madd means lengthening. There are two kinds: the primary Madd, called Madd Asli, and the secondary Madd, called Madd Far’i.',
    asli: 'Madd Asli, or Madd Tabi’i, is held for the length of one alif. It has no cause to be longer.',
    fari: 'Madd Far’i is longer, because a hamzah or a sukun comes after the Madd letter. There are five of them.',
    end: 'Masha’Allah! Now listen for how long each Madd is held when the Sheikh recites.',
  },
  7: {
    start: 'The letters of Madd are alif, waw and ya, when they have no vowel of their own. Each is held for the length of one alif.',
    aa: 'An alif with no vowel is not read on its own. The fat-ha before it makes a long aa.',
    ii: 'A ya with no vowel, after a kes-ra, makes a long ee.',
    uu: 'A waw with no vowel, after a dom-ma, makes a long oo.',
    rowAa: 'Read each letter with the alif madd. Hold it for one alif.',
    rowIi: 'Read each letter with the ya madd.',
    rowUu: 'Read each letter with the waw madd.',
    end: 'Masha’Allah! Now try holding each Madd for just the right length.',
  },
  8: {
    start: 'The Qur’an is recited at three speeds. How long each Madd and ghunnah is held depends on the speed.',
    tahqeeq: 'Tahqeeq is the slow, careful reading that gives every letter its full right.',
    tadweer: 'Tadweer is the middle speed, between Tahqeeq and Hadr. It is used when leading the prayer.',
    hadr: 'Hadr is the quick reading. It is fast, but it still keeps every rule.',
    table: 'Here is how long each Madd and ghunnah is held at each speed.',
    end: 'Masha’Allah! Now hold each Madd for the right length at each speed.',
  },
  9: {
    start: 'Some words have special ways of being read. Let us look at the pronoun ha, and the small upright alif.',
    end: 'Masha’Allah! Listen for these in your recitation.',
  },
  10: {
    start: 'The Name of Allah has a special rule for its lam. It depends on the vowel before it.',
    end: 'Masha’Allah! Heavy after fat-ha and dom-ma, light after kes-ra.',
  },
  11: {
    start: 'The letter ra is sometimes heavy and sometimes light. Its vowel tells us which.',
    end: 'Masha’Allah! Now you can hear the heavy ra and the light ra.',
  },
  12: {
    start: 'When we stop at the end of an ayah, or to take a breath, the last letter changes. Let us see how.',
    end: 'Masha’Allah! Now you know how to stop well.',
  },
  13: {
    start: 'Idgham means merging. A nun with sukun, or a tanween, merges into the letter after it.',
    end: 'Masha’Allah! Listen for the merging in your recitation.',
  },
  14: {
    start: 'Iqlab means changing. A nun with sukun, or a tanween, before ba turns into a meem.',
    end: 'Masha’Allah! Look for the small meem in the mushaf.',
  },
  15: {
    start: 'Izhar means making clear. Before the throat letters, the nun is said fully and clearly.',
    end: 'Masha’Allah! Say the nun clearly before the throat letters.',
  },
  16: {
    start: 'Ikhfa means hiding. Before the fifteen letters of ikhfa, the nun is hidden and said softly in the nose.',
    end: 'Masha’Allah! Hide the nun gently before the letters of ikhfa.',
  },
  17: {
    start: 'These are the supplications we say in every prayer. Learn them a line at a time.',
    end: 'Masha’Allah! Now string the pearls of each supplication in order.',
  },
  18: {
    start: 'These are the short surahs. Listen to the Sheikh recite each one, then recite it to him yourself.',
    end: 'Masha’Allah! Choose a surah and recite it to the Sheikh.',
  },
};

// the steps of every lesson, and what the Sheikh says about each game before it starts
export const STEP_LINES = {
  learn: 'Learn',
  practice: 'Practise',
  play: 'Play',
  read: 'Read to the Sheikh',
};

export const GAME_LINES = {
  balloons: 'Listen, then pop the balloon with the sound you heard before it floats away.',
  memory: 'Turn over two cards at a time, and find the pairs that belong together.',
  trace: 'Trace the letter with your finger. Start at the green dot, and follow its shape.',
  dots: 'Listen to the letter, then give it its dots: above or below, one, two or three.',
  path: 'Light the path! Tap the letters in their order, from alif to ya.',
  signdrop: 'Listen, then put the right sign on the letter to make the sound you heard.',
  words: 'Listen to the word, then build it from its pieces, from right to left.',
  stretch: 'Hold the button while you say the sound, and let go when it is long enough.',
};

export function allJourneyLines() {
  const out = new Set();
  for (const l of Object.values(LEARN)) for (const t of Object.values(l)) out.add(t);
  for (const t of Object.values(GAME_LINES)) out.add(t);
  return [...out];
}
