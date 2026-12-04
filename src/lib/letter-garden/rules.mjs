// The Letter Garden's rules: the letters, the stops on the map, how each game picks a round, and every English line
// the Sheikh says. A line is a list of parts: an English sentence (shown and said in the Sheikh's voice, recorded
// with the rest of his lines: scripts/voice/narration-list.mjs) or a letter or sound (shown in Arabic and played from
// Ta'aleem's own clips in public/audio/voice: n-<letter> its name, s-<letter>-a/i/u with fatha, kasra, damma).
// Kept free of the page so scripts can list the lines (allLines) and check the rounds (scripts/games/check.mjs).

export const LETTERS = [
  ['ا', 'Alif', 'alif'], ['ب', 'Ba', 'ba'], ['ت', 'Ta', 'ta'], ['ث', 'Tha', 'tha'], ['ج', 'Jim', 'jim'], ['ح', 'Ḥa', 'ha-hollow'],
  ['خ', 'Kha', 'kha'], ['د', 'Dal', 'dal'], ['ذ', 'Dhal', 'dhal'], ['ر', 'Ra', 'ra'], ['ز', 'Zay', 'zay'], ['س', 'Sin', 'sin'],
  ['ش', 'Shin', 'shin'], ['ص', 'Ṣad', 'sad'], ['ض', 'Ḍad', 'dad'], ['ط', 'Ṭa', 'ta-heavy'], ['ظ', 'Ẓa', 'dha-heavy'], ['ع', 'ʿAyn', 'ayn'],
  ['غ', 'Ghayn', 'ghayn'], ['ف', 'Fa', 'fa'], ['ق', 'Qaf', 'qaf'], ['ك', 'Kaf', 'kaf'], ['ل', 'Lam', 'lam'], ['م', 'Mim', 'mim'],
  ['ن', 'Nun', 'nun'], ['ه', 'Ha', 'ha'], ['و', 'Waw', 'waw'], ['ي', 'Ya', 'ya'],
].map(([letter, latin, file], i) => ({ i, letter, latin, file }));
export const byL = (l) => LETTERS.find((x) => x.letter === l);
// letters that look alike: the same shape, told apart by the dots
export const LOOKALIKE = [['ب', 'ت', 'ث', 'ن', 'ي'], ['ج', 'ح', 'خ'], ['د', 'ذ'], ['ر', 'ز'], ['س', 'ش'], ['ص', 'ض'], ['ط', 'ظ'], ['ع', 'غ'], ['ف', 'ق'], ['ك', 'ل'], ['ه', 'و', 'م']];
export const looks = (l) => (LOOKALIKE.find((g) => g.includes(l)) ?? []).filter((x) => x !== l);
const DOTS = { 'ب': [0, 1], 'ت': [2, 0], 'ث': [3, 0], 'ج': [0, 1], 'خ': [1, 0], 'ذ': [1, 0], 'ز': [1, 0], 'ش': [3, 0], 'ض': [1, 0], 'ظ': [1, 0], 'غ': [1, 0], 'ف': [1, 0], 'ق': [2, 0], 'ن': [1, 0], 'ي': [0, 2] };
const N = ['', 'one', 'two', 'three'];
export const dotsOf = (l) => { const [up, dn] = DOTS[l] ?? [0, 0]; return up ? `with ${N[up]} ${up > 1 ? 'dots' : 'dot'} on top.` : dn ? `with ${N[dn]} ${dn > 1 ? 'dots' : 'dot'} underneath.` : 'with no dots.'; };
export const hasDots = (l) => !!DOTS[l];
export const HARAKA = { a: ['َ', 'A fatha on top says it.'], i: ['ِ', 'A kasra underneath says it.'], u: ['ُ', 'A damma on top says it.'] };
export const PRAISE = ['p-mashaallah', 'p-mumtaz', 'p-jayyid-jiddan', 'p-barakallahu-fik'];

// parts of a line: a letter's name, a sound with a haraka
export const name = (L) => ({ ar: L.letter, clip: `n-${L.file}` });
export const sound = (L, v) => ({ ar: L.letter + HARAKA[v][0], clip: `s-${L.file}-${v}` });

// the map, right to left: four games open first, the rest coming
export const STOPS = [
  { n: 1, id: 'alpaca', name: 'Feed the Alpaca', corner: 'Letters Corner', does: 'Hear a letter and give Alpaca its carrot.', lesson: 1 },
  { n: 2, id: 'lanterns', name: 'Letter Lanterns', corner: 'Letters Corner', does: 'The letter at the start, middle and end of a word.' },
  { n: 3, id: 'stones', name: 'Alif-Ba Stones', corner: 'Letters Corner', does: 'Which letter comes next? Help Fox cross, right to left.', lesson: 1 },
  { n: 4, id: 'puppies', name: 'Dot Hunt', corner: 'Dots Meadow', does: 'Find every puppy carrying the letter. Look at the dots!', lesson: 3 },
  { n: 5, id: 'twins', name: 'Twin Letters', corner: 'Dots Meadow', does: 'Match look-alike letters to their names.' },
  { n: 6, id: 'kitty', name: 'Harakat Hop', corner: 'Harakat Hill', does: 'Hear ba, bi or bu and help Kitty onto that lily pad.', lesson: 4 },
  { n: 7, id: 'sukun', name: 'Sukun Stones', corner: 'Harakat Hill', does: 'Hear a joined sound and find the sukun.' },
  { n: 8, id: 'shadda', name: 'Shadda Bees', corner: 'Harakat Hill', does: 'Find the letter with shadda.' },
  { n: 9, id: 'tanween', name: 'Tanween Bubbles', corner: 'Harakat Hill', does: 'Pop the bubble with an, in or un.' },
  { n: 10, id: 'madd', name: 'Madd Stream', corner: 'Harakat Hill', does: 'Hold the long sound as the boat floats.' },
  { n: 11, id: 'gate', name: 'The Garden Gate', corner: 'Gate', does: 'Read a short word to the Sheikh to open the gate.' },
];
export const OPEN = new Set(['alpaca', 'stones', 'puppies', 'kitty']);
export const STOP = Object.fromEntries(STOPS.map((s) => [s.id, s]));
// the game for an Alif Ba lesson's Play step
export const gameForLesson = (n) => ({ 1: 'alpaca', 3: 'puppies', 4: 'kitty' })[n] ?? 'alpaca';
export const LANTERN_STREAK = 3;   // three right in a row, first try, lights a lantern

// ── rounds (rnd: () => 0..1) ──
const int = (rnd, a, b) => a + Math.floor(rnd() * (b - a + 1));
const shuffle = (rnd, xs) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export function alpacaRound(rnd) {
  const T = LETTERS[int(rnd, 0, 27)];
  const lk = shuffle(rnd, looks(T.letter)).slice(0, 2).map(byL);
  const others = shuffle(rnd, LETTERS.filter((x) => x !== T && !lk.includes(x))).slice(0, 3 - lk.length);
  return { T, opts: shuffle(rnd, [T, ...lk, ...others]) };
}
export function kittyRound(rnd) {
  const L = LETTERS[int(rnd, 1, 27)];   // not alif: with a haraka it is a hamza
  const order = shuffle(rnd, ['a', 'i', 'u']);
  return { L, order, target: order[int(rnd, 0, 2)] };
}
export function puppyRound(rnd, count = 7) {
  const grp = shuffle(rnd, LOOKALIKE.filter((g) => g.some(hasDots)))[0];
  const T = byL(grp[int(rnd, 0, grp.length - 1)]);
  const need = int(rnd, 2, 3), rest = grp.filter((x) => x !== T.letter);
  return { T, need, letters: shuffle(rnd, [...Array(need).fill(T.letter), ...Array.from({ length: count - need }, (_, k) => rest[k % rest.length])]) };
}
export function stoneRound(rnd) {
  const s = int(rnd, 0, LETTERS.length - 6), seq = LETTERS.slice(s, s + 5), next = LETTERS[s + 5];
  const opts = [...new Set([next, ...looks(next.letter).map(byL), LETTERS[s + 6] ?? LETTERS[s + 4]])].slice(0, 3);
  while (opts.length < 3) { const x = LETTERS[int(rnd, 0, 27)]; if (!opts.includes(x)) opts.push(x); }
  return { seq, next, opts: shuffle(rnd, opts) };
}

// ── what the Sheikh says ──
const FOUND = ['', 'One found!', 'Two found!', 'Three found!'];
export const say = {
  welcome: () => ['Assalamu alaykum! Welcome to the Letter Garden. Tap a house, and Fox will walk there.'],
  soon: () => ['This one is still being built. Come back soon, in sha Allah.'],
  lantern: () => ['A lantern is lit! Three in a row, first try. Masha’Allah!'],
  tryAgain: () => ['Try again!'],
  alpaca: {
    ask: (T) => ['Listen, then give Alpaca the carrot with this letter.', name(T)],
    right: (T) => [name(T), 'Alpaca loves it!'],
    wrong: (L, T) => ['That is', name(L), dotsOf(L.letter), 'We want', name(T), dotsOf(T.letter), 'Try again!'],
  },
  kitty: {
    ask: (L, v) => ['Listen. Help Kitty jump to the sound you hear.', sound(L, v)],
    right: (L, v) => [sound(L, v), HARAKA[v][1]],
    each: () => ['Listen to each one.'],
    wrong: (L, v) => ['We heard', sound(L, v), HARAKA[v][1], 'Try again!'],
  },
  puppies: {
    ask: (T) => ['Find every puppy carrying this letter. Look at the dots!', name(T)],
    found: (T, n) => [name(T), dotsOf(T.letter), FOUND[n]],
    wrong: (L, T) => ['This puppy has', name(L), dotsOf(L.letter), 'We want', name(T), dotsOf(T.letter)],
  },
  stones: {
    ask: (last) => ['Read the stones from right to left. Which letter comes after this one?', name(last)],
    right: (last, next) => ['Yes! After', name(last), 'comes', name(next)],
    order: () => ['Let’s read them in order.'],
    wrong: (last, next) => ['After', name(last), 'comes', name(next), 'Try again!'],
  },
};

// every English sentence the Sheikh can say here, for the recording list
export function allLines() {
  const out = new Set(), add = (parts) => parts.forEach((p) => typeof p === 'string' && out.add(p));
  const L = LETTERS;
  add(say.welcome()); add(say.soon()); add(say.lantern()); add(say.tryAgain());
  for (const T of L) for (const X of L) { add(say.alpaca.wrong(X, T)); add(say.puppies.wrong(X, T)); add(say.stones.wrong(X, T)); add(say.stones.right(X, T)); }
  for (const T of L) { add(say.alpaca.ask(T)); add(say.alpaca.right(T)); add(say.puppies.ask(T)); add(say.stones.ask(T)); for (const n of [1, 2, 3]) add(say.puppies.found(T, n)); }
  for (const v of ['a', 'i', 'u']) { add(say.kitty.ask(L[1], v)); add(say.kitty.right(L[1], v)); add(say.kitty.wrong(L[1], v)); }
  add(say.kitty.each()); add(say.stones.order());
  return [...out];
}
