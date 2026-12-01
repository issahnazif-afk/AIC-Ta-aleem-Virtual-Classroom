// The Sheikh's ear for Alif Ba: did the student read this item, and if not, which letter or haraka went wrong?
//
// The tajweed model (HisnLabs tajweed-v2, the same one as the Sheikh's tajweed ear) writes what it hears in the Quran
// phonetic script, harakat included. Here we know what the student should read, so instead of trusting the model's
// own spelling we ask it how well the audio fits the expected reading, and how well it fits each small change of it:
// another haraka on one letter, a short vowel for a long one, a missed shadda or sukun, or a letter that looks or
// sounds alike. A change has to fit clearly better than the expected reading before the Sheikh corrects it.
// Tried on the Sheikh's own clips joined into rows: every haraka mistake was found and placed, no right row was
// corrected, and about two letter mistakes in three were found (letters are harder for the model when read alone).
// No imports from the browser: tested in Node (scripts/lessons/alif-class-check.mjs).
import { BY_KEY } from './content.mjs';

// the model's symbols, in order after the blank (tajweed-ear/worker.mjs)
export const PHONEMES = ['ء', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ك', 'ل',
  'م', 'ن', 'ه', 'و', 'ي', 'ا', 'ۦ', 'ۥ', 'َ', 'ُ', 'ِ', '۪', 'ـ', 'ٲ', 'ڇ', 'ں', '۾', 'ۜ', 'ؙ'];
const IDX = Object.fromEntries(PHONEMES.map((p, i) => [p, i + 1]));

// how sure a change must be before the Sheikh says so (log-likelihood margin)
export const MARGIN = { haraka: 2, madd: 10, tanween: 6, sukun: 8, letter: 10, name: 5 };

// ── the expected sounds ─────────────────────────────────────────
// a Madd letter is held for one alif (two counts): the model writes two counts as two marks, but a child (and the
// Sheikh's own clips) often hold it a little less, so both are right; only a Madd read plainly short is corrected
const VOW = { a: 'َ', i: 'ِ', u: 'ُ', aa: 'َا', ii: 'ِۦ', uu: 'ُۥ', an: 'َن', in: 'ِن', un: 'ُن', '': '' };
const VOW2 = { aa: 'َاا', ii: 'ِۦۦ', uu: 'ُۥۥ' };
const cons = (k) => (k === 'alif' ? 'ء' : BY_KEY[k].letter);
// the letter names, as the model writes them
const NAMES = { alif: 'ءَلِف', ba: 'بَاء', ta: 'تَاء', tha: 'ثَاء', jim: 'جِۦم', 'ha-hollow': 'حَاء', kha: 'خَاء', dal: 'دَال', dhal: 'ذَال', ra: 'رَاء',
  zay: 'زَاي', sin: 'سِۦن', shin: 'شِۦن', sad: 'صَاد', dad: 'ضَاد', 'ta-heavy': 'طَاء', 'dha-heavy': 'ظَاء', ayn: 'عَين', ghayn: 'غَين', fa: 'فَاء',
  qaf: 'قَاف', kaf: 'كَاف', lam: 'لَام', mim: 'مِۦم', nun: 'نُۥن', ha: 'هَاء', waw: 'وَاو', ya: 'يَاء' };
export function tokenPhon(t, held = false) {
  if (t.name) return NAMES[t.name];
  const c = cons(t.k);
  return (t.d ? c + c : c) + ((held && VOW2[t.v]) || VOW[t.v ?? '']);
}
export const phon = (toks, held = false) => toks.map((t) => tokenPhon(t, held)).join('');
// how well the audio fits a reading: the best of the Madd held one count or two, and of a tanween's nasal heard as
// ن, as the hidden nun ں, or closed to a م (the model hears all three in a child's tanween)
const NASAL = ['ن', 'ں', 'م'];
function fit(lp, toks0) {
  // a shadda: the letter doubled, or (as the model often hears a child) single
  if (toks0.some((t) => t.d)) return Math.max(fit(lp, toks0.map((t) => ({ ...t, d: false }))), fitOne(lp, toks0));
  return fitOne(lp, toks0);
}
function fitOne(lp, toks) {
  const tan = toks.some((t) => ['an', 'in', 'un'].includes(t.v));
  let best = -Infinity;
  for (const held of toks.some((t) => VOW2[t.v]) ? [false, true] : [false]) {
    const p = phon(toks, held);
    for (const n of tan ? NASAL : ['ن']) best = Math.max(best, ctcScore(lp, tan ? swapNasal(toks, held, n) : p));
  }
  return best;
}
const swapNasal = (toks, held, n) => toks.map((t) => (['an', 'in', 'un'].includes(t.v) ? tokenPhon(t, held).slice(0, -1) + n : tokenPhon(t, held))).join('');

// letters a reader mixes up: by their shape (only the dots differ) or by their sound
const SHAPE = [['ba', 'ta', 'tha', 'nun', 'ya'], ['jim', 'ha-hollow', 'kha'], ['dal', 'dhal'], ['ra', 'zay'], ['sin', 'shin'], ['sad', 'dad'],
  ['ta-heavy', 'dha-heavy'], ['ayn', 'ghayn'], ['fa', 'qaf'], ['kaf', 'lam'], ['ha', 'waw', 'mim']];
const SOUND = { tha: ['sin', 'ta'], dhal: ['zay', 'dal'], 'dha-heavy': ['zay', 'dhal', 'dad'], sad: ['sin'], dad: ['dal', 'dha-heavy'], 'ta-heavy': ['ta'],
  'ha-hollow': ['ha'], ha: ['ha-hollow'], ayn: ['alif'], alif: ['ayn'], qaf: ['kaf'], kaf: ['qaf'], kha: ['ha-hollow', 'ghayn'], ghayn: ['kha'],
  sin: ['sad', 'tha', 'shin'], zay: ['dhal'], dal: ['dad', 'dhal'], ta: ['ta-heavy', 'tha'] };
export function confusable(k) {
  const s = new Set([...(SHAPE.find((g) => g.includes(k)) ?? []), ...(SOUND[k] ?? [])]);
  s.delete(k);
  return [...s];
}

// the changes to try on one token: [kind, token as it would have been read]
// kind: 'haraka' (another short vowel), 'madd' (a long vowel read short), 'tanween' (read without its nun), 'sukun' (a vowel
// added), 'letter' (a look-alike or sound-alike letter). A shadda read single is not corrected: the model cannot tell it
// apart reliably yet (see fit).
// alone: the token is read on its own (one sound): then every other letter is tried, not only the look-alikes
const ALL_KEYS = Object.keys(BY_KEY);
function changes(t, alone = false) {
  const others = (k) => (alone ? ALL_KEYS.filter((x) => x !== k) : confusable(k));
  if (t.name) return others(t.name).map((k) => ['name', { name: k }]);
  const out = [];
  const v = t.v ?? '';
  const shortOf = { aa: 'a', ii: 'i', uu: 'u', an: 'a', in: 'i', un: 'u' };
  if (['a', 'i', 'u'].includes(v)) for (const w of ['a', 'i', 'u']) if (w !== v) out.push(['haraka', { ...t, v: w }]);
  if (['aa', 'ii', 'uu'].includes(v)) {
    for (const w of ['aa', 'ii', 'uu']) if (w !== v) out.push(['haraka', { ...t, v: w }]);
    out.push(['madd', { ...t, v: shortOf[v] }]);
  }
  if (['an', 'in', 'un'].includes(v)) {
    for (const w of ['an', 'in', 'un']) if (w !== v) out.push(['haraka', { ...t, v: w }]);
    out.push(['tanween', { ...t, v: shortOf[v] }]);
  }
  if (v === '') for (const w of ['a', 'i', 'u']) out.push(['sukun', { ...t, v: w }]);
  for (const k of others(t.k)) out.push(['letter', { ...t, k }]);
  return out;
}

// ── scoring ─────────────────────────────────────────────────────
const lse = (a, b) => (a === -Infinity ? b : b === -Infinity ? a : Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a - b))));
// log-likelihood of a phonetic string under the model's output (CTC); lp: { T, C, d } log-probabilities, blank = 0
export function ctcScore(lp, str) {
  const lab = [...str].map((c) => IDX[c]).filter((x) => x != null);
  const { T, C, d } = lp;
  const S = 2 * lab.length + 1;
  const ext = new Int32Array(S);
  for (let s = 0; s < S; s++) ext[s] = s % 2 ? lab[(s - 1) / 2] : 0;
  let al = new Float64Array(S).fill(-Infinity), nx = new Float64Array(S);
  al[0] = d[0]; if (S > 1) al[1] = d[ext[1]];
  for (let t = 1; t < T; t++) {
    for (let s = 0; s < S; s++) {
      let v = al[s];
      if (s > 0) v = lse(v, al[s - 1]);
      if (s > 1 && ext[s] !== 0 && ext[s] !== ext[s - 2]) v = lse(v, al[s - 2]);
      nx[s] = v + d[t * C + ext[s]];
    }
    [al, nx] = [nx, al];
  }
  return S > 1 ? lse(al[S - 1], al[S - 2]) : al[0];
}
// the model's own reading (best symbol per frame, repeats and blanks dropped)
export function greedy(lp) {
  const { T, C, d } = lp;
  let s = '', prev = 0;
  for (let t = 0; t < T; t++) {
    let b = 0, bv = -Infinity;
    for (let c = 0; c < C; c++) if (d[t * C + c] > bv) { bv = d[t * C + c]; b = c; }
    if (b !== prev && b) s += PHONEMES[b - 1] ?? '';
    prev = b;
  }
  return s;
}
// only letters and harakat (the model's other marks, such as qalqalah, do not matter here)
const plain = (s) => [...s].filter((c) => /[ء-يَ-ِۥۦ]/.test(c)).join('');
function editDistance(a, b) {
  const A = [...a], B = [...b];
  let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[B.length];
}
// the readings that count as right: as written, and (for a word) stopped on its last letter (كَتَبْ for كَتَبَ)
function rightReadings(toks, word) {
  const out = [toks];
  const last = toks[toks.length - 1];
  if (word && last && !last.name) {
    const stop = { a: '', i: '', u: '', un: '', in: '', an: 'aa' }[last.v];
    if (stop != null) out.push([...toks.slice(0, -1), { ...last, v: stop }]);
  }
  return out;
}

// Check one reading.
//   check(lp, item) → { said, heard, offTrack, base, marks: [{ i, ok, kind, as, margin }] }
//   said: false if nothing was heard; offTrack: the student read something quite different (another line?)
//   marks[i]: the token's result; when not ok, `as` is the token as the student read it and `kind` what went wrong
export function check(lp, item, margin = MARGIN) {
  const toks = item.toks;
  const heard = plain(greedy(lp));
  if (!heard.replace(/[َُِ]/g, '')) return { said: false, heard, offTrack: false, base: -Infinity, marks: toks.map((_, i) => ({ i, ok: true })) };
  const readings = rightReadings(toks, item.word);
  const scores = readings.map((r) => fit(lp, r));
  const best = scores.indexOf(Math.max(...scores));
  const base = scores[best], ref = readings[best];
  const want = plain(phon(ref));
  const offTrack = editDistance(heard, want) > Math.max(3, 0.7 * [...want].length);
  const marks = ref.map((t, i) => {
    if (t.carrier) return { i, ok: true };
    let top = null;
    for (const [kind, alt] of changes(t, ref.filter((x) => !x.carrier).length === 1)) {
      const s = fit(lp, [...ref.slice(0, i), alt, ...ref.slice(i + 1)]) - base;
      const need = margin[kind] ?? margin.haraka;
      if (s > need && (!top || s - need > top.margin - top.need)) top = { kind, as: alt, margin: s, need };
    }
    return top ? { i, ok: false, kind: top.kind, as: top.as, margin: Math.round(top.margin * 10) / 10 } : { i, ok: true };
  });
  return { said: true, heard, offTrack, base, marks };
}

// While the student is reading: how far along the item are they? (the number of tokens read so far, for the tracer)
export function position(lp, toks) {
  const heard = plain(greedy(lp));
  if (!heard) return 0;
  let best = 0, bestD = Infinity;
  for (let k = 1; k <= toks.length; k++) {
    const d = editDistance(heard, plain(phon(toks.slice(0, k))));
    if (d <= bestD) { bestD = d; best = k; }
  }
  return best;
}
