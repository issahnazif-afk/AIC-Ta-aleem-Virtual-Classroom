// The Sheikh's reading class for Alif Ba: what the student reads in each lesson, written so the Sheikh knows every
// letter and haraka of it. Used by the class screen (ui.mjs), the checker (score.mjs) and the tests. No browser needed.
//
// A reading is a list of tokens. A token is one letter with what is on it:
//   { k: letter key (alifba.mjs LETTERS[].file), v: 'a' | 'i' | 'u' | 'aa' | 'ii' | 'uu' | 'an' | 'in' | 'un' | '' (sukun), d: shadda }
// or, in Lesson 1, a letter read by its name: { name: letter key }.
// An item is { id, part, toks, ar (as shown), sep (a row: its syllables are read one by one), clips (the Sheikh's clips
// for Teach me, in order) }.
// the 28 letters by their clip keys, in the order of src/lib/alifba.mjs LETTERS (kept here so Node can use it)
const LETTER_KEYS = [['alif', 'ا'], ['ba', 'ب'], ['ta', 'ت'], ['tha', 'ث'], ['jim', 'ج'], ['ha-hollow', 'ح'], ['kha', 'خ'], ['dal', 'د'], ['dhal', 'ذ'],
  ['ra', 'ر'], ['zay', 'ز'], ['sin', 'س'], ['shin', 'ش'], ['sad', 'ص'], ['dad', 'ض'], ['ta-heavy', 'ط'], ['dha-heavy', 'ظ'], ['ayn', 'ع'], ['ghayn', 'غ'],
  ['fa', 'ف'], ['qaf', 'ق'], ['kaf', 'ك'], ['lam', 'ل'], ['mim', 'م'], ['nun', 'ن'], ['ha', 'ه'], ['waw', 'و'], ['ya', 'ي']];
const LETTERS = LETTER_KEYS.map(([file, letter]) => ({ file, letter }));
export const BY_KEY = Object.fromEntries(LETTERS.map((L) => [L.file, L]));
export const LETTER_OF = (k) => BY_KEY[k]?.letter ?? '';
const MARK = { a: 'َ', i: 'ِ', u: 'ُ', an: 'ً', in: 'ٍ', un: 'ٌ', aa: 'َ', ii: 'ِ', uu: 'ُ', '': 'ْ' };
const LONG = { aa: 'ا', ii: 'ي', uu: 'و' };

// how a token is written. `first`: it starts the word (alif with a vowel is then written with its hamza seat)
export function tokenAr(t, first = true) {
  if (t.name) return BY_KEY[t.name].letter;
  const L = BY_KEY[t.k];
  let base = L.letter;
  if (t.k === 'alif') {
    if (t.v === 'aa' && first) return 'آ';
    base = /^i/.test(t.v) ? 'إ' : first || t.v ? 'أ' : 'ء';
  }
  let s = base + (t.d ? 'ّ' : '') + MARK[t.v ?? ''];
  if (LONG[t.v]) s += LONG[t.v];
  if (t.v === 'an' && !'ةءأ'.includes(base)) s += 'ا';
  return s;
}
export const wordAr = (toks) => toks.map((t, i) => tokenAr(t, i === 0)).join('').normalize('NFC');

// how the Sheikh says a token, one clip after another (Teach me): a syllable clip for a letter with a vowel, the
// letter's own sound for a sukun, and for a shadda the letter's sound and then the syllable (رَبَّ: ra · b · ba)
export function tokenClips(t) {
  if (t.name) return [`n-${t.name}`];
  if (!t.v) return [`f-${t.k}`];
  return t.d ? [`f-${t.k}`, `s-${t.k}-${t.v}`] : [`s-${t.k}-${t.v}`];
}

// ── the words to read, lesson by lesson ──────────────────────────
// written as  letter-key:vowel  (shadda: a * before the vowel), one token per letter, separated by spaces
const W = (spec) => spec.trim().split(/\s+/).map((x) => { const [k, v = ''] = x.split(':'); return { k, v: v.replace('*', ''), d: v.includes('*') }; });
const WORDS = {
  // Lesson 4: fat-ha, kes-ra and dom-ma only
  4: [
    'kaf:a ta:a ba:a', 'dhal:a ha:a ba:a', 'jim:a lam:a sin:a', 'fa:a ta:a ha-hollow:a', 'nun:a sad:a ra:a', 'kha:a lam:a qaf:a',
    'ra:a zay:a qaf:a', 'sad:a ba:a ra:a', 'shin:a kaf:a ra:a', 'alif:a kaf:a lam:a', 'sin:a mim:i ayn:a', 'ayn:a lam:i mim:a',
    'shin:a ra:i ba:a', 'fa:a ra:i ha-hollow:a', 'kaf:u ta:i ba:a', 'kha:u lam:i qaf:a', 'kaf:u ta:u ba:u', 'ra:u sin:u lam:u',
    'mim:a lam:i kaf:u', 'alif:u dhal:u nun:u',
  ],
  // Lesson 5: sukun, shadda and tanween
  5: [
    'mim:i nun:', 'ayn:a nun:', 'qaf:u lam:', 'lam:a mim:', 'ha:a lam:', 'ba:a lam:', 'qaf:a dal:', 'kaf:a mim:',
    'alif:a nun: ta:a', 'ya:a kaf: ta:u ba:u', 'ra:a ba:*a', 'tha:u mim:*a', 'alif:i nun:*a', 'ayn:a lam:*a mim:a', 'kaf:u lam:*u',
    'alif:a ha-hollow:a dal:un', 'waw:a lam:a dal:un', 'qaf:a lam:a mim:un', 'qaf:a mim:a ra:un', 'jim:a mim:a lam:in', 'alif:a sin:a dal:an',
  ],
  // Lesson 7: the Madd letters
  7: [
    'qaf:aa lam:a', 'nun:uu ra:un', 'dal:ii nun:un', 'kaf:i ta:aa ba:un', 'ba:aa ba:un', 'nun:aa ra:un', 'ya:a qaf:uu lam:u',
    'fa:ii ha:i', 'qaf:ii lam:a', 'nun:uu ha-hollow:un', 'ra:a sin:uu lam:un', 'mim:aa lam:i kaf:i', 'alif:a mim:ii nun:un', 'sad:i ya:aa mim:un',
    'ta:a ba:aa ra:a kaf:a', 'jim:a mim:ii lam:un',
  ],
};

// ── the parts of each lesson ─────────────────────────────────────
// sounds: one syllable at a time; rows: four syllables read in a row; words: joined reading
export const CLASS_LESSONS = {
  1: { parts: ['sounds', 'rows'], names: true },
  4: { parts: ['sounds', 'rows', 'words'], vowels: ['a', 'i', 'u'] },
  5: { parts: ['sounds', 'rows', 'words'], vowels: ['sk', 'sh', 'an', 'in', 'un'] },
  7: { parts: ['sounds', 'rows', 'words'], vowels: ['aa', 'ii', 'uu'] },
};
export const hasClass = (n) => !!CLASS_LESSONS[n];
export const PART_NAMES = { sounds: 'Sounds', rows: 'Rows', words: 'Words' };

// the board's own syllables (lessons.mjs): sukun and shadda are read after a fat-ha alif, as in the booklet (أَبْ أَبَّ)
function syllableToks(k, v) {
  // the alif in front only carries the sound: it is not marked or counted (carrier)
  if (v === 'sk') return [{ k: 'alif', v: 'a', d: false, carrier: true }, { k, v: '', d: false }];
  if (v === 'sh') return [{ k: 'alif', v: 'a', d: false, carrier: true }, { k, v: 'a', d: true }];
  return [{ k, v, d: false }];
}
function syllableItem(k, v) {
  const toks = syllableToks(k, v);
  return { id: `s:${k}:${v}`, toks, ar: wordAr(toks), clips: [`s-${k}-${v}`], letters: [k], signs: [v] };
}
function nameItem(k) { return { id: `n:${k}`, toks: [{ name: k }], ar: BY_KEY[k].letter, clips: [`n-${k}`], letters: [k], signs: ['name'] }; }

// a small, repeatable random (the same page for the same seed), so a page can be read again
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296); }
const KEYS = LETTERS.map((L) => L.file);

// pick letters for a page: the student's weak letters come up more often (weights from assess.mjs), every letter can come
function pickLetters(n, rand, weights = {}) {
  const pool = KEYS.map((k) => [k, 1 + 3 * (weights[k] ?? 0)]);
  const out = [];
  for (let j = 0; j < n; j++) {
    const left = pool.filter(([k]) => !out.includes(k) || out.length >= KEYS.length);
    const total = left.reduce((a, [, w]) => a + w, 0);
    let r = rand() * total;
    const hit = left.find(([, w]) => (r -= w) <= 0) ?? left[left.length - 1];
    out.push(hit[0]);
  }
  return out;
}

// One page of a lesson part: what the student reads in one sitting.
//   page(4, 'rows', { seed, weights: { ba: .5 }, signWeights: { i: .4 } })
export function page(n, part, { seed = 1, weights = {}, signWeights = {}, size } = {}) {
  const C = CLASS_LESSONS[n];
  if (!C) return [];
  const rand = rng(seed * 7919 + n * 131 + part.length);
  const vowel = () => {
    const vs = C.vowels.map((v) => [v, 1 + 3 * (signWeights[v] ?? 0)]);
    let r = rand() * vs.reduce((a, [, w]) => a + w, 0);
    return (vs.find(([, w]) => (r -= w) <= 0) ?? vs[0])[0];
  };
  if (part === 'sounds') {
    const ks = pickLetters(size ?? 8, rand, weights);
    return ks.map((k) => (C.names ? nameItem(k) : syllableItem(k, vowel())));
  }
  if (part === 'rows') {
    return Array.from({ length: size ?? 5 }, (_, r) => {
      const ks = pickLetters(4, rand, weights);
      const xs = ks.map((k) => (C.names ? nameItem(k) : syllableItem(k, vowel())));
      return { id: `r:${r}:${xs.map((x) => x.id).join(',')}`, sep: true, parts: xs, toks: xs.flatMap((x) => x.toks), ar: xs.map((x) => x.ar).join('  '), clips: xs.flatMap((x) => x.clips), letters: xs.flatMap((x) => x.letters), signs: xs.flatMap((x) => x.signs) };
    });
  }
  if (part === 'words') {
    const all = (WORDS[n] ?? []).map((spec) => { const toks = W(spec); return { id: `w:${spec}`, toks, ar: wordAr(toks), clips: toks.flatMap(tokenClips), letters: toks.map((t) => t.k), signs: toks.map((t) => (t.d ? 'shadda' : t.v || 'sukun')), word: true }; });
    // weak letters first, then the rest in a shuffled order
    const score = (w) => w.letters.reduce((a, k) => a + (weights[k] ?? 0), 0) + rand() * 0.5;
    return all.sort((a, b) => score(b) - score(a)).slice(0, size ?? 6);
  }
  return [];
}

export const allWords = (n) => (WORDS[n] ?? []).map(W);

// what a token practises: its letter, and its sign (a vowel, sukun, shadda, or the letter's name)
export const tokenLetter = (t) => t.name ?? t.k;
export const tokenSign = (t) => (t.name ? 'name' : t.d ? 'shadda' : t.v || 'sukun');

// which tokens each of the Sheikh's clips reads, for lighting them as he says them (Teach me)
export function clipTokens(item) {
  if (item.parts) { let at = 0; return item.parts.flatMap((p) => { const r = p.toks.map((_, j) => at + j); at += p.toks.length; return p.clips.map(() => r); }); }
  if (item.word) return item.toks.flatMap((t, i) => tokenClips(t).map(() => [i]));
  return item.clips.map(() => item.toks.map((_, i) => i));
}
