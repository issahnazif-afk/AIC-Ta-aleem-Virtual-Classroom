// Twin Doors: what is behind the doors. Every Ta'aleem level (1 to 4) has its own ladder of stages, made only from
// what Ta'aleem already teaches and has approved: the Alif Ba letters, names, shapes and harakat (src/lib/alifba.mjs,
// src/lib/alifba-journey.mjs), the Alif Ba lessons' Qur'an examples, and the approved pairs of the question bank
// (src/data/question-bank.json, the same pairs as Match the Deen). Nothing new is written here.
import { LETTERS, lookalikes } from '../alifba.mjs';
import { memoryPairs } from '../alifba-journey.mjs';
import BANK from '../../data/question-bank.json';

// The game's name, in one place (change it here and the page, the home tile and the online rooms follow).
export const GAME = { name: 'Twin Doors', ar: 'أَبْوَابُ ٱلتَّوَائِم', line: 'Open two doors. Find the twins. Remember where everything is.' };

export const LEVEL_INFO = {
  1: { label: 'Level 1', ages: 'Ages 4–6' },
  2: { label: 'Level 2', ages: 'Ages 7–8' },
  3: { label: 'Level 3', ages: 'Ages 8–10' },
  4: { label: 'Level 4', ages: 'Ages 11–16' },
};

const isAr = (s) => /[؀-ۿ]/.test(s);
// a face from a line of text: "ٱلرَّحْمَٰن · Ar-Rahman" → the Arabic big, the English letters under it
function face(text, extra = {}) {
  const [a, b] = String(text).split(' · ');
  if (b && isAr(a)) return { show: a, sub: b, ar: true, ...extra };
  return { show: text, ar: isAr(text), small: !isAr(text) && text.length > 16, ...extra };
}
// the journey's pairs, with their sounds written so they can travel to an online room and back
function fromJourney(n) {
  const fix = (s) => {
    const h = s.hear?.letter ? { letter: s.hear.letter.letter } : s.hear ?? null;
    return { show: s.show, ar: isAr(s.show), latin: !!s.latin, small: !!s.small || (!isAr(s.show) && s.show.length > 16), hear: h };
  };
  return memoryPairs(n).map((p) => ({ key: p.key, a: fix(p.a), b: fix(p.b) }));
}
const letter = (x) => ({ show: x.letter, ar: true, hear: { letter: x.letter } });
const bank = (topics, level) => BANK.filter((q) => q.kind === 'pair' && topics.includes(q.topic) && inLevels(q.levels, level))
  .map((q) => ({ key: q.id, a: face(q.prompt), b: face(q.answer) }));
function inLevels(text, n) {
  return String(text || '1-4').split(',').some((part) => { const [a, b] = part.split('-').map(Number); return n >= a && n <= (b || a); });
}

const DECKS = {
  // the same letter twice, from the first letters (alif to kha) or all of them
  twinsFirst: () => LETTERS.slice(0, 7).map((x) => ({ key: x.letter, a: letter(x), b: letter(x) })),
  twins: () => LETTERS.map((x) => ({ key: x.letter, a: letter(x), b: letter(x) })),
  // look-alike letters on the same board: only the dots tell them apart
  lookalike: () => LETTERS.filter((x) => lookalikes(x.letter).length).map((x) => ({ key: x.letter, a: letter(x), b: letter(x) })),
  names: () => fromJourney(1),
  shapes: () => fromJourney(3),
  harakat: () => fromJourney(4),
  madd: () => fromJourney(6),
  stops: () => fromJourney(12),
  arabicWords: (lv) => bank(['Arabic words'], lv),
  namesOfAllah: (lv) => bank(['Names of Allah'], lv),
  duas: (lv) => bank(['Duas and when we say them', 'What we say, and when'], lv),
  islamicWords: (lv) => bank(['Islamic words'], lv),
  prophets: (lv) => bank(['Prophets'], lv),
  review: (lv) => bank(['Names of Allah', 'Arabic words', 'Islamic words', 'Prophets', 'Duas and when we say them', 'What we say, and when'], lv),
};

// each level's ladder: [deck, pairs on the board, title, what to do]
const LADDERS = {
  1: [
    ['twinsFirst', 4, 'Letter twins', 'Find the same letter twice. Tap a door to hear its letter.'],
    ['twins', 6, 'More letter twins', 'All the letters now. Find each one’s twin.'],
    ['names', 6, 'Letters and their names', 'Match each letter with its name.'],
    ['lookalike', 6, 'Look at the dots', 'These letters look alike. Only the dots are different!'],
    ['harakat', 6, 'Harakat sounds', 'Match each letter with a haraka to how it sounds.'],
  ],
  2: [
    ['names', 8, 'Letters and their names', 'Match each letter with its name.'],
    ['shapes', 8, 'Letter shapes', 'Match each letter with how it looks in the middle of a word.'],
    ['harakat', 8, 'Harakat sounds', 'Match each letter with a haraka to how it sounds.'],
    ['arabicWords', 8, 'Arabic words', 'Match the Arabic word with its meaning.'],
    ['duas', 8, 'What we say, and when', 'Match the du’a or words with when we say them.'],
    ['namesOfAllah', 8, 'Names of Allah', 'Match each Name of Allah with its meaning.'],
  ],
  3: [
    ['shapes', 10, 'Letter shapes', 'Match each letter with how it looks in the middle of a word.'],
    ['harakat', 10, 'Harakat sounds', 'Match each letter with a haraka to how it sounds.'],
    ['arabicWords', 10, 'Arabic words', 'Match the Arabic word with its meaning.'],
    ['namesOfAllah', 10, 'Names of Allah', 'Match each Name of Allah with its meaning.'],
    ['islamicWords', 10, 'Islamic words', 'Match each word with what it means.'],
    ['prophets', 10, 'The Prophets', 'Match each Prophet with what we learn about him.'],
    ['duas', 12, 'What we say, and when', 'Match the du’a or words with when we say them.'],
  ],
  4: [
    ['namesOfAllah', 12, 'Names of Allah', 'Match each Name of Allah with its meaning.'],
    ['arabicWords', 12, 'Arabic words', 'Match the Arabic word with its meaning.'],
    ['islamicWords', 12, 'Islamic words', 'Match each word with what it means.'],
    ['prophets', 10, 'The Prophets', 'Match each Prophet with what we learn about him.'],
    ['duas', 14, 'What we say, and when', 'Match the du’a or words with when we say them.'],
    ['madd', 12, 'The Madd', 'Match each Qur’an example with its kind of Madd.'],
    ['stops', 8, 'Stopping on a word', 'Match how a word is written with how it is read when you stop on it.'],
    ['review', 16, 'The big review', 'Sixteen pairs from everything. The full board!'],
  ],
};

// the stages of a level: [{ level, n, id, title, line, pairs, deck }]
export function stagesOf(level) {
  return (LADDERS[level] ?? LADDERS[1]).map(([deck, pairs, title, line], k) => ({ level, n: k + 1, id: `${level}-${k + 1}`, deck, pairs, title, line }));
}
export const stageById = (id) => { const [lv, n] = String(id).split('-').map(Number); return stagesOf(lv)[n - 1] ?? null; };
// the pairs a stage draws from
export function pairsOf(stage) {
  const all = DECKS[stage.deck]?.(stage.level) ?? [];
  return all;
}
export const LEVELS = [1, 2, 3, 4];
