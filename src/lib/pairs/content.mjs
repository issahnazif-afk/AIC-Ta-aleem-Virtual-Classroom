// Twin Doors: what is behind the doors. Every Ta'aleem level (1 to 4) has its own ladder of stages, made only from
// what Ta'aleem already teaches and has approved: the Alif Ba letters, names, shapes and harakat (src/lib/alifba.mjs,
// src/lib/alifba-journey.mjs), the Alif Ba lessons' Qur'an examples, and the approved pairs of the question bank
// (src/data/question-bank.json, the same pairs as Match the Deen). Nothing new is written here.
import { LETTERS, lookalikes } from '../alifba.mjs';
import { memoryPairs } from '../alifba-journey.mjs';
import BANK from '../../data/question-bank.json';
import { u } from '../url.mjs';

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

// ── more boards: the Qur'an's surahs, and the Seerah and the Sahaba ─────────────────────────────
// The surahs come from the site's own Qur'an data (public/data/meta.json and public/data/surah/NNN.json: Tanzil
// Uthmani text, shown verbatim, whole ayahs only). The Seerah boards are the Seerah Quest's own matching pairs and
// people (src/lib/seerah/episodes.mjs), every one taken from a passage of Ibn Kathir in src/data/seerah/sources.json.
const JUZ_AMMA = [1, ...Array.from({ length: 37 }, (_, k) => 78 + k)];
const SHORT = [1, 112, 113, 114, 108, 103, 110, 109, 111, 105, 106, 107, 97, 99, 100, 101, 102, 104, 95, 94, 93];
let metaP = null; const surahP = new Map();
const meta = () => (metaP ??= fetch(u('data/meta.json')).then((r) => { if (!r.ok) throw new Error('meta'); return r.json(); }));
const surah = (n) => { if (!surahP.has(n)) surahP.set(n, fetch(u(`data/surah/${String(n).padStart(3, '0')}.json`)).then((r) => { if (!r.ok) throw new Error('surah'); return r.json(); })); return surahP.get(n); };
const surahFace = (s, extra = {}) => ({ show: s.ar, sub: s.en, ar: true, hear: { ref: `${s.n}:1` }, ...extra });

// the Seerah Quest's matching activity with this source id, as pairs
// (the Seerah Quest's file is loaded only when a Seerah board is opened)
const episodes = () => import('../seerah/episodes.mjs').then((m) => m.EPISODES);
const seerahMatch = async (src) => (await episodes()).flatMap((e) => e.steps).find((st) => st.do === 'match' && st.src === src)?.pairs ?? [];
// the people of the Seerah Quest, by the source of what is said about them
const seerahPeople = async (srcs) => {
  const all = (await episodes()).flatMap((e) => JSON.stringify(e.steps).match(/\{[^{}]*"role"[^{}]*\}/g) ?? []).map((x) => JSON.parse(x));
  return srcs.map((s) => all.find((p) => p.src === s)).filter(Boolean);
};
const person = (name, ar) => ({ show: name, sub: ar || undefined });
const textFace = (t) => ({ show: t, small: t.length > 16 });

// The Prophets' stories: the Stories of the Prophets books (src/lib/library/prophets.mjs, told from the Qur'an and
// checked by Ustadh Issah): who, what happened ("Nuh and the Ark"), the lesson, and the book's own ayah (its Tanzil
// text, already built in src/data/stories-quran.json, with the reciter).
const prophetBooks = () => import('../library/prophets.mjs').then((m) => m.PROPHETS);
const storyAyat = () => import('../../data/stories-quran.json').then((m) => m.default ?? m);
const prophetOf = (b) => { const [name, ...rest] = b.title.split(' and '); return { name, thing: rest.join(' and ').replace(/^the /, 'The ') }; };
const prophetFace = (name) => ({ show: `Prophet ${name}`, sub: 'عَلَيْهِ ٱلسَّلَامُ' });
// Du'as from the Qur'an: My Du'as' approved list (src/lib/deen/duas.mjs) where the du'a is taken from the Qur'an; the
// words exactly as My Du'as shows them (the Tanzil ayah, cut at the same words), with the reciter.
async function quranDuaText(q) {
  const parts = await Promise.all([q].flat().map(async (x) => { const s = await surah(x.s); let t = s.ayahs[x.a - 1].ar; if (x.w) t = t.split(' ').slice(x.w[0] - 1, x.w[1]).join(' '); return t; }));
  return parts.join(' ');
}
const ROLE_HERE = { 'm-adhan': 'Chosen to call the adhan', 'ab-ask': 'Spoke for the believers before the Negus' };
const MORE_DECKS = {
  // the Prophets' stories: who and what happened; who and the lesson; the story's ayah and the story
  prophetStories: async () => (await prophetBooks()).map((b) => { const p = prophetOf(b); return { key: b.id, a: prophetFace(p.name), b: { show: p.thing } }; }),
  prophetLessons: async () => (await prophetBooks()).map((b) => ({ key: b.id, a: prophetFace(prophetOf(b).name), b: textFace(b.theme) })),
  prophetAyat: async () => {
    const [books, ayat] = await Promise.all([prophetBooks(), storyAyat()]);
    return books.map((b) => { const q = b.quran, t = ayat[`${q.s}:${q.a}:${q.w[0]}-${q.w[1]}`]?.ar; return t && { key: b.id, a: { show: t, ar: true, hear: { ref: `${q.s}:${q.a}` } }, b: { show: b.title } }; }).filter(Boolean);
  },
  // du'as from the Qur'an and when we say them (only the du'as of this level and below)
  quranDuas: async (lv) => {
    const { DUAS } = await import('../deen/duas.mjs');
    const list = DUAS.filter((d) => d.quran && (d.level ?? 1) <= lv);
    return Promise.all(list.map(async (d) => { const first = [d.quran].flat()[0]; return { key: d.id, a: { show: await quranDuaText(d.quran), ar: true, hear: { ref: `${first.s}:${first.a}` } }, b: textFace(d.when) }; }));
  },
  // the same surah twice: tap a door to hear the reciter begin it
  surahTwins: async () => { const m = await meta(); return SHORT.map((n) => m.surahs[n - 1]).map((s) => ({ key: 's' + s.n, a: surahFace(s), b: surahFace(s) })); },
  // its name in Arabic, its name in English letters
  surahNames: async () => { const m = await meta(); return JUZ_AMMA.map((n) => m.surahs[n - 1]).map((s) => ({ key: 's' + s.n, a: { show: s.ar, ar: true, hear: { ref: `${s.n}:1` } }, b: { show: s.en } })); },
  // a surah and its number in the Mushaf (Juz ʿAmma, or all 114 at Level 4)
  surahNumbers: async (lv) => { const m = await meta(); return (lv >= 4 ? m.surahs : JUZ_AMMA.map((n) => m.surahs[n - 1])).map((s) => ({ key: 's' + s.n, a: surahFace(s), b: { show: String(s.n), latin: true } })); },
  // a surah and how many ayahs it has (a board never shows the same number twice)
  surahAyahs: async () => { const m = await meta(); return SHORT.concat(JUZ_AMMA).filter((n, k, a) => a.indexOf(n) === k).map((n) => m.surahs[n - 1]).map((s) => ({ key: 's' + s.n, a: surahFace(s), b: { show: `${s.ayahs} ayahs` } })); },
  // its whole first ayah, verbatim, and the surah's name (only surahs whose first ayah is short)
  surahBegins: async () => {
    const list = await Promise.all(JUZ_AMMA.map((n) => surah(n)));
    return list.filter((s) => s.ayahs[0].ar.length <= 34).map((s) => ({ key: 's' + s.n, a: { show: s.ayahs[0].ar, ar: true, hear: { ref: `${s.n}:1` } }, b: { show: s.ar, sub: s.en, ar: true } }));
  },
  // which surah comes after this one (Juz ʿAmma)
  surahNext: async () => { const m = await meta(); return JUZ_AMMA.slice(1, -1).map((n) => [m.surahs[n - 1], m.surahs[n]]).map(([s, t]) => ({ key: 'n' + s.n, a: surahFace(s, { sub: `${s.en} · what comes next?` }), b: { show: t.ar, sub: t.en, ar: true } })); },
  // the Seerah: the people around the Prophet ﷺ and who they were to him
  family: async () => (await seerahPeople(['b-amina', 'b-father', 'b-grand', 'b-abutalib', 'b-halima', 'b-milk', 'r-kalla', 'f-ali', 'f-zayd', 'r-waraqa'])
    ).map((p) => ({ key: p.src, a: person(p.name, p.ar), b: textFace(p.role) })),
  // Companions and what the Seerah tells of them. Two lines are said here exactly as their passage says them: Bilal
  // was told to call the adhan because his voice was more beautiful than ʿAbdullah ibn Zayd's (m-adhan), and Jaʿfar
  // answered the Negus (ab-ask).
  companions: async () => (await seerahPeople(['bl-freed', 'm-adhan', 'ab-ask', 'f-khadija', 'fa-key'])).map((p) => ({ key: p.src, a: person(p.name, p.ar), b: textFace(ROLE_HERE[p.src] ?? p.role) })),
  // the first to believe in each group; who helped in the Hijrah; the brothers of Madinah
  firsts: async () => (await seerahMatch('f-first4')).map(([a, b], k) => ({ key: 'f' + k, a: textFace(a), b: person(b) })),
  hijrah: async () => (await seerahMatch('hj-thawr')).map(([a, b], k) => ({ key: 'h' + k, a: person(a), b: textFace(b) })),
  brothers: async () => (await seerahMatch('m-pairs')).map(([a, b], k) => ({ key: 'm' + k, a: { show: a, sub: 'Muhajir' }, b: { show: b, sub: 'Ansari' } })),
  // the Hijrah helpers and the brothers together (no one is in both, so no card can match two ways)
  hijrahMadinah: async () => [...(await MORE_DECKS.hijrah()), ...(await MORE_DECKS.brothers())],
};

// each level's extra boards, by theme: [theme, [[deck, pairs, title, what to do], ...]]
const PACKS = {
  1: [
    ['The Qur’an', [
      ['surahTwins', 4, 'Surah twins', 'Tap a door to hear how the surah begins. Find its twin!'],
      ['surahTwins', 6, 'More surah twins', 'Six surahs now. Listen, and find each one’s twin.'],
    ]],
  ],
  2: [
    ['The Qur’an', [
      ['surahTwins', 6, 'Surah twins', 'Tap a door to hear how the surah begins. Find its twin!'],
      ['surahNames', 6, 'Surah names', 'Match the surah’s name in Arabic with its name in English letters.'],
      ['surahAyahs', 6, 'How many ayahs?', 'Match each surah with how many ayahs it has.'],
    ]],
    ['The Seerah and the Sahaba', [
      ['family', 6, 'The Prophet’s ﷺ family', 'Match each person with who they were to the Prophet ﷺ.'],
      ['firsts', 4, 'The first believers', 'Match each group with the first of them to believe.'],
    ]],
    ['The Prophets’ stories', [
      ['prophetStories', 4, 'Their stories', 'Match each Prophet with what happened in his story.'],
      ['prophetLessons', 4, 'Lessons from their stories', 'Match each Prophet with a lesson from his story.'],
    ]],
    ['Du’as from the Qur’an', [
      ['quranDuas', 3, 'Du’as and when we say them', 'Match each du’a from the Qur’an with when we say it. Tap to hear it.'],
    ]],
  ],
  3: [
    ['The Qur’an', [
      ['surahNames', 8, 'Surah names', 'Match the surah’s name in Arabic with its name in English letters.'],
      ['surahNumbers', 8, 'Surah numbers', 'Match each surah of Juz ʿAmma with its number in the Mushaf.'],
      ['surahBegins', 8, 'How does it begin?', 'Match each surah’s first ayah with the surah. Tap to hear it.'],
      ['surahAyahs', 8, 'How many ayahs?', 'Match each surah with how many ayahs it has.'],
    ]],
    ['The Seerah and the Sahaba', [
      ['family', 8, 'The Prophet’s ﷺ family', 'Match each person with who they were to the Prophet ﷺ.'],
      ['companions', 5, 'The Sahaba', 'Match each Companion with what the Seerah tells of them.'],
      ['firsts', 4, 'The first believers', 'Match each group with the first of them to believe.'],
      ['hijrah', 5, 'Helpers of the Hijrah', 'Match each person with how they helped in the Hijrah.'],
      ['brothers', 4, 'Brothers two by two', 'Match each of the Muhajirun with his brother from the Ansar.'],
    ]],
    ['The Prophets’ stories', [
      ['prophetStories', 4, 'Their stories', 'Match each Prophet with what happened in his story.'],
      ['prophetLessons', 4, 'Lessons from their stories', 'Match each Prophet with a lesson from his story.'],
      ['prophetAyat', 4, 'Ayat from their stories', 'Match each ayah with the story it comes from. Tap to hear it.'],
    ]],
    ['Du’as from the Qur’an', [
      ['quranDuas', 6, 'Du’as and when we say them', 'Match each du’a from the Qur’an with when we say it. Tap to hear it.'],
    ]],
  ],
  4: [
    ['The Qur’an', [
      ['surahNumbers', 12, 'Surah numbers', 'Any of the 114 surahs: match each with its number in the Mushaf.'],
      ['surahBegins', 10, 'How does it begin?', 'Match each surah’s first ayah with the surah. Tap to hear it.'],
      ['surahNext', 10, 'What comes next?', 'Match each surah with the surah that comes after it in the Mushaf.'],
      ['surahAyahs', 10, 'How many ayahs?', 'Match each surah with how many ayahs it has.'],
    ]],
    ['The Seerah and the Sahaba', [
      ['companions', 5, 'The Sahaba', 'Match each Companion with what the Seerah tells of them.'],
      ['hijrahMadinah', 9, 'The Hijrah and Madinah', 'Who helped in the Hijrah, and which of the Muhajirun and Ansar were made brothers.'],
      ['family', 10, 'The Prophet’s ﷺ family', 'Match each person with who they were to the Prophet ﷺ.'],
      ['firsts', 4, 'The first believers', 'Match each group with the first of them to believe.'],
    ]],
    ['The Prophets’ stories', [
      ['prophetStories', 4, 'Their stories', 'Match each Prophet with what happened in his story.'],
      ['prophetLessons', 4, 'Lessons from their stories', 'Match each Prophet with a lesson from his story.'],
      ['prophetAyat', 4, 'Ayat from their stories', 'Match each ayah with the story it comes from. Tap to hear it.'],
    ]],
    ['Du’as from the Qur’an', [
      ['quranDuas', 6, 'Du’as and when we say them', 'Match each du’a from the Qur’an with when we say it. Tap to hear it.'],
    ]],
  ],
};

// the ladder of a level: [{ level, n, id, title, line, pairs, deck }]
export function stagesOf(level) {
  return (LADDERS[level] ?? LADDERS[1]).map(([deck, pairs, title, line], k) => ({ level, n: k + 1, id: `${level}-${k + 1}`, deck, pairs, title, line }));
}
// the extra boards of a level, by theme: [{ title, stages }] (open to play in any order)
export function packsOf(level) {
  return (PACKS[level] ?? []).map(([title, list], t) => ({ title, stages: list.map(([deck, pairs, st, line], k) => ({ level, n: k + 1, id: `${level}-p${t}-${k + 1}`, deck, pairs, title: st, line, extra: true })) }));
}
export const stageById = (id) => [1, 2, 3, 4].flatMap((lv) => [...stagesOf(lv), ...packsOf(lv).flatMap((p) => p.stages)]).find((s) => s.id === id) ?? null;
// the pairs a stage draws from (the Qur'an boards load the site's Qur'an data first)
export async function pairsOf(stage) {
  const make = DECKS[stage.deck] ?? MORE_DECKS[stage.deck];
  return (await make?.(stage.level)) ?? [];
}
export const LEVELS = [1, 2, 3, 4];
