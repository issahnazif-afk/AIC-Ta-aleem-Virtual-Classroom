// What the Sheikh remembers about a student's reading in the Alif Ba class, how he assesses a page, and the plan he
// makes with the student. Kept in progress.alifClass (saved with the rest of the student's progress). No browser needed.
//
//   progress.alifClass = {
//     v: 1,
//     letters: { ba: [read, wrong] },  signs: { i: [read, wrong] },      every token read, first try only
//     mix: { 'i>u': 3, 'ba>ta': 1 },                                      what was read in its place
//     sessions: [{ at, lesson, part, mode, items, first, tokens, wrong, minutes }],   the last 60
//     plans: { 4: { made, pace, steps: [{ mode, part, focus: { letters, signs }, done }] } },
//   }
import { tokenLetter, tokenSign } from './content.mjs';
import { SIGN, L, pctLine, hardSignLine, mixLine, planLine } from './lines.mjs';

export function classState(progress) {
  const s = (progress.alifClass ??= {});
  s.v ??= 1; s.letters ??= {}; s.signs ??= {}; s.mix ??= {}; s.sessions ??= []; s.plans ??= {};
  return s;
}

const WRONG_SIGN = new Set(['haraka', 'madd', 'tanween', 'sukun']);
const WRONG_LETTER = new Set(['letter', 'name']);
// One item read, on its first try: count every token's letter and sign, and what was read instead.
export function recordItem(state, item, marks) {
  const out = { tokens: 0, wrong: 0 };
  item.toks.forEach((t, i) => {
    if (t.carrier) return;
    const m = marks[i] ?? { ok: true };
    const k = tokenLetter(t), s = tokenSign(t);
    const lw = !m.ok && WRONG_LETTER.has(m.kind), sw = !m.ok && WRONG_SIGN.has(m.kind);
    const a = (state.letters[k] ??= [0, 0]); a[0]++; if (lw) a[1]++;
    const b = (state.signs[s] ??= [0, 0]); b[0]++; if (sw) b[1]++;
    if (lw) { const x = `${k}>${tokenLetter(m.as)}`; state.mix[x] = (state.mix[x] ?? 0) + 1; }
    if (sw) { const x = `${s}>${tokenSign(m.as)}`; state.mix[x] = (state.mix[x] ?? 0) + 1; }
    out.tokens++; if (!m.ok) out.wrong++;
  });
  return out;
}

// how often each letter and sign goes wrong (0 to 1), for choosing what comes up more on a page.
// A few reads are needed before a letter counts as weak; old mistakes fade as the student reads it right.
const rate = ([n, w]) => (n >= 2 ? w / n : 0);
export function weights(state) {
  const pick = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, rate(v)]).filter(([, r]) => r > 0));
  return { letters: pick(state.letters), signs: pick(state.signs) };
}

// the letters and signs that need the most practice, hardest first (only those that went wrong a quarter of the time
// or more), within this lesson's signs if given
// (min: how many reads before it counts; on one page, a single sure mistake is enough)
export function weakest(state, { signs: allowed, min = 2 } = {}) {
  const list = (o, ok = () => true) => Object.entries(o).filter(([k, v]) => ok(k) && v[0] >= min && v[1] > 0 && v[1] / v[0] >= 0.25).sort((a, b) => rate(b[1]) - rate(a[1]) || b[1][1] - a[1][1]).map(([k]) => k);
  return { letters: list(state.letters).slice(0, 4), signs: list(state.signs, (k) => !allowed || allowed.includes(k)).slice(0, 2) };
}

// The Sheikh's assessment of one page: what he says (in order) and what is shown.
//   page: [{ item, marks (first try), tries }]
//   → { first, items, pct, letters, signs, mixes, say: [['en', text] | ['letter', key]] }
export function assessPage(results, { lessonSigns } = {}) {
  const items = results.length;
  const first = results.filter((r) => r.marks.every((m) => m.ok)).length;
  const pct = items ? Math.round((100 * first) / items) : 0;
  // this page's own mistakes
  const st = { letters: {}, signs: {}, mix: {} };
  for (const r of results) recordItem(st, r.item, r.marks);
  const w = weakest(st, { signs: lessonSigns, min: 1 });
  const mixes = Object.entries(st.mix).filter(([k, n]) => n >= 1 && /^(a|i|u|aa|ii|uu|an|in|un)>(a|i|u|aa|ii|uu|an|in|un)$/.test(k)).sort((a, b) => b[1] - a[1]).map(([k]) => k.split('>'));
  const say = [['en', pctLine(pct)]];
  if (first === items) say.push(['en', L.allRight]);
  else {
    if (w.signs.length) say.push(['en', hardSignLine(w.signs[0])]);
    if (mixes.length) say.push(['en', mixLine(mixes[0][0], mixes[0][1])]);
    if (w.letters.length) { say.push(['en', L.hardLetters]); for (const k of w.letters.slice(0, 3)) say.push(['letter', k]); }
    // nothing stood out: "excellent" only when the page went well
    if (say.length === 1) say.push(['en', pct >= 80 ? L.noWeak : L.keepGoing]);
  }
  return { first, items, pct, letters: w.letters, signs: w.signs, mixes, say };
}

// ── the plan ─────────────────────────────────────────────────────
export const PACES = [
  { key: 'short', label: '5 minutes a day', size: 4 },
  { key: 'mid', label: '10 minutes a day', size: 6 },
  { key: 'long', label: '15 minutes a day', size: 8 },
];
export const MODE_NAMES = { teach: 'Teach me', correct: 'Sheikh corrects', free: 'Free reading' };
const PART = { sounds: 'sounds', rows: 'rows', words: 'words' };

// The plan for a lesson, from what was hard: for each hard sign, and then for the hard letters, first learn it
// (Teach me), then read it to the Sheikh (Sheikh corrects); last, read the page freely again.
// vowels: the lesson's own signs. A sign from outside them is practised through the lesson's matching sign (a kes-ra
// slip in the Madd lesson is practised with the ya madd; in the tanween lesson, with two kes-ra).
export function lessonSign(s, vowels) {
  if (!vowels || vowels.includes(s)) return s;
  const own = { sukun: 'sk', shadda: 'sh' }[s];
  if (own && vowels.includes(own)) return own;
  return vowels.find((v) => v[0] === s[0] && 'aiu'.includes(s[0])) ?? null;
}
export function makePlan({ lesson, parts, letters = [], signs: signs0 = [], vowels, pace = 'mid', now = Date.now() }) {
  const steps = [];
  const signs = [...new Set(signs0.map((s) => lessonSign(s, vowels)).filter(Boolean))];
  const later = parts.includes('words') ? 'words' : 'rows';
  for (const s of signs.slice(0, 2)) {
    steps.push({ mode: 'teach', part: 'sounds', focus: { signs: [s] }, title: `Learn the ${SIGN[s]} with the Sheikh` });
    steps.push({ mode: 'correct', part: 'rows', focus: { signs: [s] }, title: `Read rows with the ${SIGN[s]} to the Sheikh` });
  }
  if (letters.length) {
    const ls = letters.slice(0, 3);
    steps.push({ mode: 'teach', part: 'sounds', focus: { letters: ls }, title: 'Learn your hard letters with the Sheikh' });
    steps.push({ mode: 'correct', part: later, focus: { letters: ls }, title: `Read ${PART[later]} with your hard letters to the Sheikh` });
  }
  if (!steps.length) steps.push({ mode: 'correct', part: later, focus: {}, title: `Read ${PART[later]} to the Sheikh` });
  steps.push({ mode: 'free', part: later, focus: {}, title: 'Read the page freely, to see how you have grown' });
  return { lesson, made: now, pace, steps: steps.map((x) => ({ ...x, done: false })), say: [['en', planLine(steps.length)]] };
}
export const nextStep = (plan) => plan?.steps.find((s) => !s.done) ?? null;
export function finishStep(plan, step) { const s = plan?.steps.find((x) => x === step || (x.mode === step.mode && x.part === step.part && !x.done && JSON.stringify(x.focus) === JSON.stringify(step.focus))); if (s) s.done = true; return !nextStep(plan); }

// a page's weights for a focus: the plan's letters and signs come up most, the student's other weak ones too
export function focusWeights(state, focus = {}) {
  const w = weights(state);
  const letters = { ...w.letters }, signs = { ...w.signs };
  for (const k of focus.letters ?? []) letters[k] = 3;
  for (const s of focus.signs ?? []) signs[s] = 6;
  return { weights: letters, signWeights: signs, only: focus };
}

export function logSession(state, s) {
  state.sessions.push(s);
  if (state.sessions.length > 60) state.sessions.splice(0, state.sessions.length - 60);
}
