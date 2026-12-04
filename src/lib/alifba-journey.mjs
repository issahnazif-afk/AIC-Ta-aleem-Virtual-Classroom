// The Alif Ba lesson as a journey, the way the booklet teaches it: one step at a time.
//   Learn      the booklet's slides: a big letter or sign, the Sheikh explains it, rows to read and hear
//   Practise   every card of the lesson, to tap and hear (the board)
//   Play       the lesson's games (the old ones and the new ones in fun-games.mjs)
//   Read       read to the Sheikh: his class (Lessons 1, 4, 5, 7) or a surah recited to him (Lesson 18)
// What the student has done is kept in progress.journey[n] = { learn, seen, practice, games: { key: best }, read }.
import { LESSONS, syllable, forms, examples, STOPS, DUAS, SPEEDS, SURAHS } from './lessons.mjs';
import { LETTERS } from './alifba.mjs';
import { LEARN, GAME_LINES } from './alifba-journey-text.mjs';
import { hasClass, allWords, tokenClips, tokenAr } from './alif-class/content.mjs';

export const STEPS = [
  { key: 'learn', name: 'Learn', ar: 'تَعَلَّمْ' },
  { key: 'practice', name: 'Practise', ar: 'تَدَرَّبْ' },
  { key: 'play', name: 'Play', ar: 'اِلْعَبْ' },
  { key: 'read', name: 'Read to the Sheikh', ar: 'اِقْرَأْ' },
];
export const hasRead = (n) => hasClass(n) || n === 18;
export const stepsFor = (n) => STEPS.filter((s) => s.key !== 'read' || hasRead(n));

export function journey(progress, n) {
  const j = (progress.journey ??= {});
  const x = (j[n] ??= {});
  x.games ??= {};
  return x;
}
// the steps done: learn (every slide seen), practise (6 cards heard), play (80% in a game), read (a class or a surah)
export function stepsDone(progress, n) {
  const x = progress.journey?.[n] ?? {};
  const played = Object.values(x.games ?? {}).some((b) => b >= 80);
  const legacy = n === 1 ? false : (progress.lessons?.[n]?.best ?? 0) >= 80;
  const read = n === 18 ? (progress.surahs ?? []).length > 0 : !!x.read;
  return { learn: !!x.learn, practice: (x.practice ?? 0) >= 6, play: played || legacy, read };
}
export const starsOf = (progress, n) => { const d = stepsDone(progress, n); return stepsFor(n).filter((s) => d[s.key]).length; };

// ── the Learn slides ───────────────────────────────────────────
// { kind: 'intro' | 'big' | 'grid' | 'forms' | 'examples' | 'table' | 'stop' | 'dua' | 'surahs' | 'end',
//   title, say (the Sheikh's words), ar, sub, latin, items: [{ ar, sub, hear }], hear }
// hear: { letter } | { id, ar } | { ref } | { word: [clip ids], ar }
const HEAD = { a: 'Fat-ha', i: 'Kes-ra', u: 'Dom-ma', an: 'Two fat-ha', in: 'Two kes-ra', un: 'Two dom-ma', aa: 'Alif madd', ii: 'Ya madd', uu: 'Waw madd', sk: 'Sukun', sh: 'Shadda' };
const sylItems = (v) => LETTERS.map((L) => { const s = syllable(L, v); return { ar: s.ar, sub: s.latin, hear: { id: s.id, ar: s.ar } }; });
const exItems = (group, k = 3) => examples({ groups: [[group, '']] })[0].items.slice(0, k).map((x) => ({ ar: x.ar, sub: x.note, hear: { ref: x.ref } }));

export function learnSlides(n) {
  const L = LESSONS[n - 1], T = LEARN[n] ?? {};
  const S = [{ kind: 'intro', title: L.name, ar: L.ar, say: T.start }];
  const intro = (key, title, ar, latin, hear) => S.push({ kind: 'big', title, ar, latin, say: T[key], hear });
  const grid = (key, title, v) => S.push({ kind: 'grid', title, say: T[key], items: sylItems(v), sign: v });
  if (n === 1) {
    for (const x of LETTERS) S.push({ kind: 'letter', title: x.latin, ar: x.letter, sub: x.name, latin: x.latin, triple: x.letter.repeat(3), hear: { letter: x } });
  } else if (n === 2) {
    S.push({ kind: 'examples', title: 'Openings of the surahs', items: examples(L)[0].items.map((x) => ({ ar: x.ar, sub: x.note, hear: { ref: x.ref } })) });
  } else if (n === 3) {
    for (const x of LETTERS) { const f = forms(x); S.push({ kind: 'forms', title: x.latin, ar: x.letter, forms: [['Alone', f.alone], ['Beginning', f.start], ['Middle', f.middle], ['End', f.end]], hear: { letter: x } }); }
    S.splice(7, 0, { kind: 'big', title: 'Letters that do not join', ar: 'ا د ذ ر ز و', say: T.nonjoin });
  } else if (n === 4) {
    S[0].ar = 'دَ دِ دُ';
    intro('a', 'Fat-ha', 'بَ', 'ba', { id: 's-ba-a', ar: 'بَ' }); grid('rowA', 'Read with fat-ha', 'a');
    intro('i', 'Kes-ra', 'بِ', 'bi', { id: 's-ba-i', ar: 'بِ' }); grid('rowI', 'Read with kes-ra', 'i');
    intro('u', 'Dom-ma', 'بُ', 'bu', { id: 's-ba-u', ar: 'بُ' }); grid('rowU', 'Read with dom-ma', 'u');
  } else if (n === 5) {
    intro('sk', 'Sukun', 'أَبْ', 'ab', { id: 's-ba-sk', ar: 'أَبْ' }); grid('rowSk', 'Read with sukun', 'sk');
    intro('sh', 'Shadda', 'أَبَّ', 'abba', { id: 's-ba-sh', ar: 'أَبَّ' }); grid('rowSh', 'Read with shadda', 'sh');
    intro('tanween', 'Tanween', 'بًا بٍ بٌ', 'ban · bin · bun', { word: ['s-ba-an'], ar: 'بًا' });
    grid('rowAn', 'Two fat-ha', 'an'); grid('rowIn', 'Two kes-ra', 'in'); grid('rowUn', 'Two dom-ma', 'un');
  } else if (n === 6) {
    S.push({ kind: 'big', title: 'Madd Asli', ar: 'مَـٰلِكِ', latin: 'Madd Tabi’i · one alif', say: T.asli, hear: { ref: '1:4' } });
    S.push({ kind: 'big', title: 'Madd Far’i', ar: 'جَآءَ', latin: 'Muttasil · Munfasil · ‘Arid · Lazim · Leen', say: T.fari, hear: { ref: '110:1' } });
    for (const g of examples(L)) S.push({ kind: 'examples', title: g.title, items: g.items.map((x) => ({ ar: x.ar, sub: x.note, hear: { ref: x.ref } })) });
  } else if (n === 7) {
    intro('aa', 'Alif madd', 'بَا', 'baa', { id: 's-ba-aa', ar: 'بَا' }); grid('rowAa', 'Read with alif madd', 'aa');
    intro('ii', 'Ya madd', 'بِي', 'bee', { id: 's-ba-ii', ar: 'بِي' }); grid('rowIi', 'Read with ya madd', 'ii');
    intro('uu', 'Waw madd', 'بُو', 'boo', { id: 's-ba-uu', ar: 'بُو' }); grid('rowUu', 'Read with waw madd', 'uu');
  } else if (n === 8) {
    S.push({ kind: 'big', title: 'Tahqeeq', ar: 'تَحْقِيق', latin: 'slow and careful', say: T.tahqeeq });
    S.push({ kind: 'big', title: 'Tadweer', ar: 'تَدْوِير', latin: 'the middle speed', say: T.tadweer });
    S.push({ kind: 'big', title: 'Hadr', ar: 'حَدْر', latin: 'quick, keeping every rule', say: T.hadr });
    S.push({ kind: 'table', title: 'How long to hold', say: T.table, table: SPEEDS });
  } else if (n === 12) {
    for (const x of STOPS) S.push({ kind: 'stop', title: 'Stopping', written: x.written, stop: x.stop, latin: x.rule });
  } else if (n === 17) {
    for (const d of DUAS) S.push({ kind: 'dua', title: d.name, lines: d.lines, hear: d.fromQuran ? { ref: d.ref } : null });
  } else if (n === 18) {
    S.push({ kind: 'surahs', title: 'The short surahs', surahs: SURAHS });
  } else {
    // the rules lessons: the booklet's sentences, then each rule with its Qur'an examples
    L.intro.forEach((t, i) => S.push({ kind: 'note', title: i ? 'And' : 'The rule', text: t }));
    for (const g of examples(L)) S.push({ kind: 'examples', title: g.title, items: g.items.map((x) => ({ ar: x.ar, sub: x.note, hear: { ref: x.ref } })) });
  }
  if (T.end) S.push({ kind: 'end', title: 'Masha’Allah!', ar: 'مَا شَاءَ ٱللَّه', say: T.end });
  return S;
}

// ── the games of each lesson ───────────────────────────────────
export const FUN = {
  balloons: { name: 'Balloon Pop', text: 'Hear a sound and pop its balloon before it floats away.', icon: 'balloon' },
  memory: { name: 'Memory Match', text: 'Turn the cards over and find the pairs.', icon: 'cards' },
  trace: { name: 'Trace the Letter', text: 'Trace each letter with your finger along its shape.', icon: 'pen' },
  dots: { name: 'Dot Detective', text: 'Give each letter its dots, above or below.', icon: 'dots' },
  path: { name: 'Lantern Path', text: 'Tap the letters in order, from alif to ya, to light the path.', icon: 'path' },
  signdrop: { name: 'Sign Drop', text: 'Put the right sign on the letter to make the sound.', icon: 'sign' },
  words: { name: 'Word Builder', text: 'Hear a word and build it from its pieces.', icon: 'blocks' },
  garden: { name: 'Letter Garden', text: 'Play this lesson in the 3D garden with Fox, Alpaca, Kitty and the puppies.', icon: 'garden' },
  stretch: { name: 'Madd Stretch', text: 'Hold the sound for just the right length.', icon: 'stretch' },
};
const GAMES_OF = {
  1: ['garden', 'lanterns', 'balloons', 'memory', 'trace', 'dots', 'path'],
  2: ['mosaic', 'balloons', 'memory'],
  3: ['garden', 'mosaic', 'trace', 'memory', 'dots'],
  4: ['garden', 'rain', 'balloons', 'signdrop', 'words', 'memory'],
  5: ['rain', 'balloons', 'signdrop', 'words'],
  6: ['baskets', 'stretch', 'memory'],
  7: ['rain', 'stretch', 'balloons', 'words'],
  8: ['mosaic', 'stretch'],
  12: ['mosaic', 'memory'],
  17: ['pearls'],
  18: ['surahs'],
};
export const gamesFor = (n) => GAMES_OF[n] ?? ['baskets', 'memory'];
export const gameLine = (k) => GAME_LINES[k] ?? '';

// what each new game asks, built from the lesson
const lettersHear = () => LETTERS.map((x) => ({ ar: x.letter, hear: { letter: x }, key: x.letter, L: x }));
export function balloonItems(n) {
  const L = LESSONS[n - 1];
  if (n === 1) return lettersHear();
  if (L.vowels) return LETTERS.flatMap((x) => L.vowels.map((v) => { const s = syllable(x, v); return { ar: s.ar, hear: { id: s.id, ar: s.ar }, key: s.id, L: x, v }; }));
  return examples(L).flatMap((g) => g.items).map((x) => ({ ar: x.ar, hear: { ref: x.ref }, key: x.ref + x.ar }));
}
// pairs: [{ key, a: { show, hear? }, b: { show, hear?, small? } }]
export function memoryPairs(n) {
  const L = LESSONS[n - 1];
  if (n === 1) return LETTERS.map((x) => ({ key: x.letter, a: { show: x.letter, hear: { letter: x } }, b: { show: x.name, hear: { letter: x } } }));
  if (n === 3) return LETTERS.filter((x) => !'ادذرزو'.includes(x.letter)).map((x) => { const f = forms(x); return { key: x.letter, a: { show: x.letter, hear: { letter: x } }, b: { show: f.middle, hear: { letter: x } } }; });
  if (n === 4) return LETTERS.flatMap((x) => ['a', 'i', 'u'].map((v) => { const s = syllable(x, v); return { key: s.id, a: { show: s.ar, hear: { id: s.id, ar: s.ar } }, b: { show: s.latin, latin: true } }; }));
  if (n === 12) return STOPS.map((x, i) => ({ key: 'st' + i, a: { show: x.written }, b: { show: x.stop } }));
  // Lesson 6: an example and the name of its Madd. The other rules lessons: an example and how it is read
  if (n === 6) return examples(L).flatMap((g) => g.items.map((x) => ({ key: x.ref + x.ar, a: { show: x.ar, hear: { ref: x.ref } }, b: { show: g.title.split(' · ')[0], small: true } })));
  return examples(L).flatMap((g) => g.items.map((x) => ({ key: x.ref + x.ar, a: { show: x.ar, hear: { ref: x.ref } }, b: { show: x.note, small: true } })));
}
export const traceItems = (n) => (n === 3
  ? LETTERS.flatMap((x) => { const f = forms(x); return [['start', 'at the beginning'], ['middle', 'in the middle'], ['end', 'at the end']].map(([k, t]) => ({ ar: f[k], label: `${x.latin} ${t}`, hear: { letter: x }, key: x.letter + k })); })
  : LETTERS.map((x) => ({ ar: x.letter, label: x.latin, hear: { letter: x }, key: x.letter })));
// Sign Drop: the letter, the signs to choose from, the syllable
export function signItems(n) {
  const vs = LESSONS[n - 1].vowels ?? ['a', 'i', 'u'];
  return LETTERS.flatMap((x) => vs.map((v) => { const s = syllable(x, v); return { L: x, v, ar: s.ar, hear: { id: s.id, ar: s.ar }, latin: s.latin }; }));
}
export const SIGN_TILES = { a: 'َ', i: 'ِ', u: 'ُ', an: 'ً', in: 'ٍ', un: 'ٌ', sk: 'ْ', sh: 'ّ' };
export const signName = (v) => HEAD[v];
export const syllableOf = (L, v) => syllable(L, v);
// Word Builder: the lesson's words, each token a tile
export function wordItems(n) {
  return allWords(n).map((toks) => ({
    tiles: toks.map((t, i) => ({ ar: tokenAr(t, i === 0).normalize('NFC'), clips: tokenClips(t) })),
    ar: toks.map((t, i) => tokenAr(t, i === 0)).join('').normalize('NFC'),
    clips: toks.flatMap(tokenClips),
    toks,
  }));
}
// Madd Stretch: how many alifs to hold, [min, max]
export function stretchItems(n) {
  if (n === 7) return LETTERS.flatMap((x) => ['a', 'i', 'u', 'aa', 'ii', 'uu'].map((v) => { const s = syllable(x, v); return { ar: s.ar, hear: { id: s.id, ar: s.ar }, alifs: v.length === 2 ? [1, 1] : [0, 0], label: v.length === 2 ? `${HEAD[v]}: one alif` : `${HEAD[v]}: short, no Madd` }; }));
  if (n === 6) {
    const R = { 'madd-tabii': [1, 1], 'madd-muttasil': [4, 5], 'madd-munfasil': [2, 5], 'madd-lazim': [4, 6], 'madd-arid': [2, 4], 'madd-leen': [2, 4] };
    return examples(LESSONS[5]).flatMap((g) => g.items.map((x) => ({ ar: x.ar, hear: { ref: x.ref }, alifs: R[g.group], label: g.title.split(' · ')[0] })));
  }
  // Lesson 8: a Madd at a speed
  const num = (s) => (s.match(/[\d½]+/g) ?? []).map((v) => (v === '1½' ? 1.5 : parseFloat(v)));
  const out = [];
  SPEEDS.rows.forEach((r) => SPEEDS.cols.forEach((c, k) => { const v = num(r[k + 1]); out.push({ ar: '', text: `${r[0]} in ${c}`, alifs: [Math.floor(v[0]), Math.ceil(v[v.length - 1])], label: `${r[0]} in ${c}: ${r[k + 1]}` }); }));
  return out;
}
