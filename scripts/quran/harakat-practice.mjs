// Practice for the "Reading without harakat" classroom (src/lib/harakat/course.mjs), found in the Qur'an itself.
// Every item is a real āyah, shown in Tanzil's Simple Clean text (no harakat) and checked against Tanzil's Simple text
// (the same words with full harakat). What makes an answer right comes from the Quranic Arabic Corpus (version 0.4,
// public/quran/data/morph/NNN.json): a word's case, a verb's mood, its form and voice, its root.
// Only āyāt whose words line up one to one in all three texts are used, so no answer is guessed.
//
//   node scripts/quran/harakat-practice.mjs   → public/quran/data/harakat-practice.json
//
// { ayahs: [[ "s:a", [clean words], [vowelled words] ]],
//   drills: { <kind>: [[ ayah index, word index, answer, note? ]] } }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = path.join(ROOT, 'public', 'quran', 'data');
process.on('uncaughtException', (e) => { console.warn(`– Harakat practice skipped: ${e.message}`); process.exit(0); });
if (!fs.existsSync(path.join(DATA, 'morph', '001.json'))) { console.log('– Harakat practice skipped (no morphology)'); process.exit(0); }

const read = (f) => Object.fromEntries(fs.readFileSync(path.join(ROOT, 'sources', 'tanzil', f), 'utf8').split('\n')
  .filter((l) => /^\d/.test(l)).map((l) => { const [s, a, t] = l.split('|'); return [`${s}:${a}`, t.trim()]; }));
const VOW = read('quran-simple.txt'), CLEAN = read('quran-simple-clean.txt');
const MARK = /^[ۖ-ۭ]+$/;                       // the pause signs, written apart from the words
const HARAKA = /[ً-ْٰ]/g;
const bare = (w) => w.replace(HARAKA, '');
const PER = 70;                                          // items kept per drill
const MAX_WORDS = 14;

// one word of the corpus, read: { pos, f: Set of features, pre: [prefix tags], root, stem (Uthmani) }
function parse(w) {
  const stem = w.segs.find((s) => s.f.startsWith('STEM')) ?? w.segs[0];
  const f = new Set(stem.f.split('|'));
  const pos = (stem.f.match(/POS:(\w+)/) ?? [])[1] ?? stem.tag;
  const pre = w.segs.slice(0, w.segs.indexOf(stem)).map((s) => s.tag);
  const suf = w.segs.slice(w.segs.indexOf(stem) + 1).map((s) => s.tag);
  const form = (stem.f.match(/\((I{1,3}|IV|V|VI{1,3}|IX|X|XI{1,2})\)/) ?? [])[1] ?? 'I';
  const kase = f.has('NOM') ? 'nom' : f.has('ACC') ? 'acc' : f.has('GEN') ? 'gen' : null;
  const mood = f.has('MOOD:SUBJ') ? 'subj' : f.has('MOOD:JUS') ? 'jus' : f.has('IMPF') ? 'ind' : null;
  const root = (w.root ?? '').split(' ').filter(Boolean);
  return { pos, f, pre, suf, form, kase, mood, root, lem: w.lem ?? '', stemAr: stem.ar };
}
const soundRoot = (r) => r.length === 3 && !r.some((c) => 'اويءأؤئى'.includes(c)) && r[1] !== r[2];

// the āyāt that line up word for word
const ayahs = [], index = new Map();
const items = [];   // every word: { ai, wi, p, c, v, prev }
for (let s = 1; s <= 114; s++) {
  const morph = JSON.parse(fs.readFileSync(path.join(DATA, 'morph', `${String(s).padStart(3, '0')}.json`), 'utf8'));
  for (const a of Object.keys(morph)) {
    if (a.startsWith('_')) continue;
    const k = `${s}:${a}`, m = morph[a];
    const tok = (t) => {
      let w = t.split(' ').filter((x) => x && !MARK.test(x));
      // Tanzil puts the basmalah before the first āyah of a sūrah; the corpus does not
      if (s > 1 && s !== 9 && a === '1' && bare(w[0] ?? '') === 'بسم' && w.length > 4 && bare(m[0].ar) !== 'بسم') w = w.slice(4);
      return w;
    };
    const v = tok(VOW[k] ?? ''), c = tok(CLEAN[k] ?? '');
    if (v.length !== m.length || c.length !== v.length || v.length > MAX_WORDS) continue;
    if (v.some((x, i) => bare(x).replace(/[ٱ]/g, 'ا') !== c[i].replace(/[ٱ]/g, 'ا'))) continue;   // the two Tanzil texts must agree
    const ps = m.map(parse);
    ps.forEach((p, i) => items.push({ k, s, a: Number(a), wi: i, p, c: c[i], v: v[i], prev: ps[i - 1], prevV: v[i - 1], n: v.length }));
    index.set(k, { c, v });
  }
}

// keep an āyah the first time an item needs it
const used = new Map();
function ref(it) {
  if (!used.has(it.k)) { used.set(it.k, ayahs.length); const { c, v } = index.get(it.k); ayahs.push([it.k, c, v]); }
  return used.get(it.k);
}
// a spread of items through the Qur'an, shorter āyāt first, Juz' ʿAmma and al-Fātiḥah favoured
function pick(list, n = PER, key = (x) => x.ans) {
  const score = (x) => x.n + (x.s === 1 || x.s >= 78 ? -6 : 0) + ((x.s * 7 + x.a * 13 + x.wi * 3) % 9);
  const groups = new Map();
  for (const x of list.sort((p, q) => score(p) - score(q))) { const g = key(x); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); }
  const out = []; const gs = [...groups.values()];
  for (let r = 0; out.length < n && gs.some((g) => g.length > r); r++) for (const g of gs) if (g[r] && out.length < n) out.push(g[r]);
  return out;
}
const drills = {};
const put = (kind, list, n, key) => { drills[kind] = pick(list, n, key).map((x) => [ref(x), x.wi, x.ans, ...(x.note ? [x.note] : [])]); };

// the stem of a vowelled word, without the conjunction and the prepositions joined in front
const lead = (it) => it.p.pre.filter((t) => ['CONJ', 'REM', 'CIRC', 'RSLT', 'SUP', 'CAUS', 'P', 'EQ', 'INTG', 'EMPH', 'FUT', 'PRP', 'IMPV'].includes(t)).length;
function stemV(it) { let v = it.v; for (let i = 0; i < lead(it); i++) v = v.replace(/^[^ً-ْ]+[ً-ْ]*/, ''); return v; }

// checks against the harakat themselves, so a slip in the corpus's tags never becomes a wrong answer
const endOf = (it) => stemV(it).replace(/[ٰ]/g, '');
const lastH = (it) => (endOf(it).match(/([ً-ْ])[^ً-ْ]*$/) ?? [])[1] ?? '';
const isImpf = (it) => it.p.f.has('IMPF') && bare(it.p.stemAr) !== bare(it.p.lem);   // the lemma is the past: the same letters = really past
function moodOk(it) {
  const v = endOf(it), m = it.p.mood;
  if (it.p.suf.length) return false;
  if (m === 'ind') return /ُ$/.test(v) || /ن[َِ]$/.test(v);
  if (m === 'subj') return /َ$/.test(v) || /[وا]$/.test(v) || /وْا$|وا$/.test(v);
  if (m === 'jus') return /ْ$/.test(v) || /وا$/.test(v) || (it.p.root.some((c) => 'وي'.includes(c)) && /[َُِ]$/.test(v));
  return false;
}
function caseOk(it) {
  if (it.p.suf.length) return true;
  const v = endOf(it), h = lastH(it), k = it.p.kase;
  if (/(ون|ين|ان|ات|ى|ا|ي|و)[ً-ْ]*$/.test(v) && !/ا$/.test(bare(v))) return true;
  if (/اً?$|ًا$/.test(v)) return k === 'acc';
  if (k === 'nom') return h === 'ُ' || h === 'ٌ';
  if (k === 'acc') return h === 'َ' || h === 'ً';
  if (k === 'gen') return h === 'ِ' || h === 'ٍ' || (h === 'َ' && !it.p.pre.includes('DET'));
  return false;
}
const SKEL = { pI: 'fcl', pII: 'fcl', pIII: 'facl', pIV: 'أfcl', pV: 'تfcl', pVI: 'تfacl', pVII: 'انfcl', pVIII: 'اfتcl', pX: 'استfcl',
  iI: 'fcl', iII: 'fcl', iIII: 'facl', iIV: 'fcl', iV: 'تfcl', iVI: 'تfacl', iVII: 'نfcl', iVIII: 'fتcl', iX: 'ستfcl' };
const skelOk = (it, key) => { const [f, c, l] = it.p.root; return bare(stemV(it)).includes(SKEL[key].replace('f', f).replace('c', c).replace('l', l)); };
const firstH = (it) => (stemV(it).match(/^[^ً-ْ][ّ]?([ً-ْ])/) ?? [])[1] ?? '';

// 1 · look-alike fixed words: مِنْ / مَنْ, إِنْ / إِنَّ, أَنْ / أَنَّ, لَمَّا / لِمَا
const TWINS = { 'من': ['مِنْ', 'مَنْ'], 'إن': ['إِنْ', 'إِنَّ'], 'أن': ['أَنْ', 'أَنَّ'], 'لما': ['لَمَّا', 'لِمَا'] };
const twin = [];
for (const it of items) {
  let c = it.c; if (/^[وف]/.test(c) && TWINS[c.slice(1)] && it.p.pre.some((t) => ['CONJ', 'REM', 'CIRC', 'RSLT', 'SUP', 'CAUS'].includes(t))) c = c.slice(1);
  const opts = TWINS[c]; if (!opts || it.p.suf.length) continue;
  const v = stemV(it);
  let ans = null;
  if (c === 'من') ans = /^مِ/.test(v) ? 0 : /^مَ/.test(v) ? 1 : null;
  else if (c === 'إن' || c === 'أن') ans = /نّ|نَّ|نِّ|نُّ|ّ/.test(v) ? 1 : 0;
  else if (c === 'لما') ans = /^لَمّ|^لَمَّ/.test(v) ? 0 : /^لِ/.test(v) ? 1 : null;
  if (ans == null) continue;
  twin.push({ ...it, ans: `${c}|${ans}` });
}
put('twin', twin, PER, (x) => x.ans);

// 2 · find the root (sound three-letter roots, words with letters added to them)
put('root', items.filter((it) => ['N', 'ADJ', 'V'].includes(it.p.pos) && soundRoot(it.p.root) && it.c.length >= 5 && new RegExp(it.p.root.join('.*')).test(it.c))
  .map((it) => ({ ...it, ans: it.p.root.join('') })), PER, (x) => x.p.pos + (x.c.length > 6));

// 3 · past verbs: done by someone (active) or done to something (passive)
put('voice', items.filter((it) => it.p.pos === 'V' && it.p.f.has('PERF') && !it.p.suf.length && (it.p.f.has('PASS') ? firstH(it) === 'ُ' : firstH(it) && firstH(it) !== 'ُ')).map((it) => ({ ...it, ans: it.p.f.has('PASS') ? 'pass' : 'act' })), 60);

// 4 · present verbs: the prefix letter's vowel (ḍammah for four-letter verbs and the passive, fatḥah for the rest)
const pre = [];
for (const it of items) {
  if (it.p.pos !== 'V' || !isImpf(it)) continue;
  const m = it.p.stemAr.match(/^[أنيتا]([َُ])/); if (!m) continue;
  const u = m[1] === 'ُ';
  const rule = it.p.f.has('PASS') || ['II', 'III', 'IV'].includes(it.p.form) || it.p.root.length === 4;
  if (u !== rule) continue;            // only where the rule and the text agree (no odd cases in the practice)
  pre.push({ ...it, ans: u ? 'u' : 'a', note: it.p.f.has('PASS') ? 'pass' : it.p.root.length === 4 ? 'four' : it.p.form });
}
put('prefix', pre, PER, (x) => x.ans + x.note);

// 5 · the verb's form (wazn), sound roots, active verbs, past or present
const FORMS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'X'];
put('form', items.filter((it) => it.p.pos === 'V' && !it.p.f.has('PASS') && soundRoot(it.p.root) && FORMS.includes(it.p.form) && (it.p.f.has('PERF') || isImpf(it)))
  .map((it) => ({ ...it, ans: `${it.p.f.has('PERF') ? 'p' : 'i'}${it.p.form}` })).filter((it) => skelOk(it, it.ans) && (it.ans[0] === 'p' || /^[أنيت][َُ]/.test(it.p.stemAr) && (it.p.stemAr[1] === 'ُ') === ['II', 'III', 'IV'].includes(it.p.form))), 90, (x) => x.p.form);

// 6 · derived nouns: the doer (ism fāʿil), the done-to (ism mafʿūl), the maṣdar
put('noun', items.filter((it) => ['N', 'ADJ'].includes(it.p.pos) && soundRoot(it.p.root) && (it.p.f.has('PCPL') || it.p.f.has('VN')))
  .filter((it) => { const [f, c, l] = it.p.root, b = bare(stemV(it)); if (it.p.f.has('VN')) return true; if (it.p.form === 'I') return it.p.f.has('PASS') ? b.includes('م' + f + c + 'و' + l) : b.includes(f + 'ا' + c + l); return /^(ال)?م/.test(b); })
  .map((it) => ({ ...it, ans: it.p.f.has('VN') ? 'vn' : it.p.f.has('PASS') ? 'pass' : 'act', note: it.p.form })), PER, (x) => x.ans + (x.note === 'I'));

// 7 · choose the right reading of a word (broken plurals; verbs with a weak letter)
const brokenPl = (it) => ['N', 'ADJ'].includes(it.p.pos) && [...it.p.f].some((x) => /^[MF]?P$/.test(x)) && !/(ون|ين|ات|ان)$/.test(bare(stemV(it))) && !it.p.suf.length;
put('plural', items.filter((it) => brokenPl(it) && it.p.root.length === 3).map((it) => ({ ...it, ans: stemV(it) })), PER, (x) => x.p.kase);
put('weak', items.filter((it) => it.p.pos === 'V' && it.p.root.length === 3 && it.p.root.some((c) => 'وي'.includes(c)) && !it.p.suf.length && !lead(it))
  .map((it) => ({ ...it, ans: it.v })), PER, (x) => x.p.root.findIndex((c) => 'وي'.includes(c)));

// 8 · the case of a noun, and why
const caseItems = [];
for (const it of items) {
  const { p, prev } = it;
  if (!['N', 'ADJ', 'PN'].includes(p.pos) || !p.kase || !caseOk(it)) continue;
  let why = '';
  if (p.pre.includes('P')) why = 'prep';
  else if (prev?.pos === 'P' && !prev.suf.length) why = 'prep';
  else if (p.kase === 'gen' && prev && prev.pos === 'N' && !prev.pre.includes('DET') && !prev.f.has('INDEF') && !prev.suf.length && p.pos !== 'ADJ') why = 'idafa';
  else if (p.kase === 'acc' && prev?.pos === 'ACC') why = 'inna';
  else if (p.kase === 'acc' && prev?.pos === 'V' && !prev.f.has('PASS') && p.pos === 'N') why = 'object';
  else if (p.kase === 'nom' && prev?.pos === 'V' && p.pos !== 'ADJ') why = 'doer';
  else if (p.kase === 'nom' && !prev && p.pos !== 'ADJ') why = 'start';
  else if (p.pos === 'ADJ' && prev && prev.kase === p.kase) why = 'adj';
  if (!why) continue;
  caseItems.push({ ...it, ans: p.kase, note: why });
}
put('caseNom', caseItems.filter((x) => ['doer', 'start', 'object'].includes(x.note)), PER, (x) => x.note);
put('caseGen', caseItems.filter((x) => ['prep', 'idafa', 'adj', 'doer'].includes(x.note)), PER, (x) => x.note);
put('caseAcc', caseItems.filter((x) => ['inna', 'object', 'prep', 'doer'].includes(x.note)), PER, (x) => x.note);
put('caseAll', caseItems, 120, (x) => x.note);

// 9 · the mood of a present verb, and the particle before it
put('mood', items.filter((it) => it.p.pos === 'V' && it.p.mood && isImpf(it) && moodOk(it) && !'وي'.includes(it.p.root[2] ?? ''))
  .map((it) => ({ ...it, ans: it.p.mood, note: it.p.mood !== 'ind' && it.prev && !['V', 'N', 'ADJ', 'PN'].includes(it.prev.pos) ? it.wi - 1 : (it.p.pre.some((t) => ['PRP', 'IMPV'].includes(t)) ? it.wi : '') })), 90, (x) => x.ans);

// 10 · whole āyāt to read alone (3 to 12 words)
const whole = [...index.entries()].filter(([, x]) => x.c.length >= 3 && x.c.length <= 12).map(([k]) => { const [s, a] = k.split(':').map(Number); return { k, s, a, wi: 0, n: index.get(k).c.length, ans: s >= 78 || s === 1 ? 'j30' : 'q' }; });
put('ayah', whole, 140, (x) => x.ans + (x.n > 7));

const out = {
  ayahs, drills,
  _source: 'Qur\'an text: Tanzil Project (https://tanzil.net), Simple and Simple Clean, version 1.1, used verbatim (CC BY 3.0). ' +
    'Grammar: Quranic Arabic Corpus, version 0.4 (https://corpus.quran.com), Copyright (C) 2011 Kais Dukes, GNU GPL.',
};
fs.writeFileSync(path.join(DATA, 'harakat-practice.json'), JSON.stringify(out));
console.log(`✓ Harakat practice: ${ayahs.length} āyāt; ${Object.entries(drills).map(([k, v]) => `${k} ${v.length}`).join(', ')}`);
