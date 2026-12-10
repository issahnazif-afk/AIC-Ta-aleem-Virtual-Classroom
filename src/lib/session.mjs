// Levels, the session tally, grades and the Sheikh's short review.
//
// What the Sheikh can judge depends on the speech model. The Qāf model (and the browser's speech
// recognition) hear the letters of each word without its harakat, so the classroom checks memorisation
// and word errors: wrong words, forgotten words, hints, unclear words, going back, and looking away.
// With tajweed chosen (Levels 3 and 4), the Sheikh's tajweed ear (src/lib/tajweed-ear/) also judges the rules the
// student picked: each rule broken is a mistake on that word.

export const LEVELS = {
  beginner: {
    name: 'Beginner', checking: 'lenient', silenceMs: 8000, hints: true, unclearIsMistake: false,
    text: 'Gentle checking. The Sheikh waits 8 seconds before helping, and hints are allowed.',
  },
  intermediate: {
    name: 'Intermediate', checking: 'normal', silenceMs: 6000, hints: true, unclearIsMistake: false,
    text: 'Normal checking. The Sheikh helps after 6 seconds of silence.',
  },
  advanced: {
    name: 'Advanced', checking: 'strict', silenceMs: 5000, hints: true, unclearIsMistake: false,
    text: 'Strict checking of every word. The Sheikh helps after 5 seconds.',
  },
  ijazah: {   // the key stays 'ijazah' (saved choices and logs use it); the name shown is "Exam"
    name: 'Exam', checking: 'strict', silenceMs: 4000, hints: false, unclearIsMistake: true,
    text: 'Strictest. No hints, unclear words count as mistakes, and the Sheikh helps after 4 seconds.',
  },
};

export const CATEGORIES = {
  wrong: 'Wrong word',
  prompt: 'Forgotten word (Sheikh prompted)',
  hint: 'Hint used',
  unclear: 'Unclear word',
  back: 'Went back over words',
  tajweed: 'Tajweed rule to fix',
  // marked only by a human examiner or Ustadh (the Hifz Halqa exam panel), never by the Sheikh
  tanbih: 'Alert (corrected after a tanbih)',
  fath: 'Word supplied (fath)',
  hesitation: 'Hesitation',
  skip: 'Ayah skipped',
  lahnJali: 'Clear tajweed error (lahn jali)',
  lahnKhafi: 'Subtle tajweed error (lahn khafi)',
  waqf: 'Stop or start (waqf / ibtida)',
  adaa: 'Delivery (adaa)',
};
// the categories only an examiner marks (see examScore)
export const EXAM_TAPS = ['tanbih', 'fath', 'hesitation', 'skip', 'lahnJali', 'lahnKhafi', 'waqf', 'adaa'];

export function newTally() {
  return { words: 0, first: 0, wrong: 0, prompt: 0, hint: 0, unclear: 0, back: 0, tajweed: 0, lookAways: 0, awayMs: 0 };
}

// The Sheikh's mark (an AI pre-mark, never a grade of record). One function for the classroom tally
// ({ words, first, prompt, hint }) and the adults' Hifz test ({ words, first, prompts, help, skipped, ended }).
// `none` is what to show when nothing was recited.
export function gradeOf(t, { none = 'No recitation' } = {}) {
  if (t.skipped) return 'Skipped';
  if (t.ended) return 'Ended early';
  if (!t.words) return none;
  const prompts = t.prompt ?? t.prompts ?? 0, hints = t.hint ?? t.help ?? 0;
  const known = Math.max(0, t.first) / t.words;
  if (known >= 0.95 && prompts === 0 && hints === 0) return 'Excellent';
  if (known >= 0.85) return 'Very good';
  if (known >= 0.70) return 'Good';
  return 'Needs revision';
}

// The grade of record for a human-examined recitation, from the examiner's taps only (never blended with gradeOf).
//   taps:   [{ q, kind, pos }]  q = question number, kind = an EXAM_TAPS key, pos = where in the question (word index)
//   rubric: comes from the server's settings (never written here), shaped as
//     { sections: { <name>: max points },
//       deduct: { <kind>: { section, points, repeat?, cap?, supersedes?: [kinds] } },
//       bands: [{ min, name }], below: name }
//     repeat     points for the same kind marked twice or more at one place (instead of points × count)
//     cap        most points one kind can take in one question
//     supersedes kinds at the same place that are not counted when this kind is marked there
//     perRule    counted at most once per question and tajweed rule (the tap's `rule`); a tap with no rule counts alone
//   taps may carry `rule` (e.g. 'ghunna') for perRule kinds.
// Returns { sections: { <name>: score }, total, band, passed, questions: { <q>: points deducted } }.
export function examScore(taps = [], rubric) {
  if (!rubric?.sections || !rubric?.deduct || !rubric?.bands) throw new Error('examScore needs the rubric from the server settings');
  const places = new Map();
  const ruled = new Set();
  for (const tp of taps) {
    if (!tp || !rubric.deduct[tp.kind]) continue;
    if (rubric.deduct[tp.kind].perRule && tp.rule) {   // once per question and rule, however many words it occurs at
      const rk = `${tp.q ?? 0}|${tp.kind}|${tp.rule}`;
      if (ruled.has(rk)) continue;
      ruled.add(rk);
    }
    const k = `${tp.q ?? 0}|${tp.pos ?? ''}`;
    if (!places.has(k)) places.set(k, { q: tp.q ?? 0, kinds: new Map() });
    const kinds = places.get(k).kinds;
    kinds.set(tp.kind, (kinds.get(tp.kind) ?? 0) + 1);
  }
  const perQK = new Map();   // `${q}|${kind}` → points
  for (const { q, kinds } of places.values()) {
    const dropped = new Set();
    for (const kind of kinds.keys()) for (const s of rubric.deduct[kind].supersedes ?? []) if (s !== kind && kinds.has(s)) dropped.add(s);
    for (const [kind, n] of kinds) {
      if (dropped.has(kind)) continue;
      const d = rubric.deduct[kind];
      const pts = n >= 2 && d.repeat != null ? Number(d.repeat) : n * Number(d.points || 0);
      const qk = `${q}|${kind}`;
      perQK.set(qk, (perQK.get(qk) ?? 0) + pts);
    }
  }
  const lost = {}, questions = {};
  for (const [qk, pts0] of perQK) {
    const [q, kind] = qk.split('|');
    const d = rubric.deduct[kind];
    const pts = d.cap != null ? Math.min(pts0, Number(d.cap)) : pts0;
    lost[d.section] = (lost[d.section] ?? 0) + pts;
    questions[q] = (questions[q] ?? 0) + pts;
  }
  const sections = {};
  let total = 0;
  for (const [name, max] of Object.entries(rubric.sections)) {
    sections[name] = Math.max(0, Math.round((Number(max) - (lost[name] ?? 0)) * 100) / 100);
    total += sections[name];
  }
  total = Math.round(total * 100) / 100;
  const band = [...rubric.bands].sort((a, b) => b.min - a.min).find((b) => total >= b.min);
  return { sections, total, band: band ? band.name : (rubric.below ?? 'Not yet'), passed: !!band, questions };
}

export function mistakesTotal(t, level) {
  return t.wrong + t.prompt + (t.tajweed ?? 0) + (LEVELS[level]?.unclearIsMistake ? t.unclear : 0);
}

export function topMistakes(t) {
  return Object.keys(CATEGORIES)
    .map((k) => ({ k, label: CATEGORIES[k], n: t[k] }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
}

// One or two plain sentences, as the Sheikh would say them.
export function review(t, { mode, passage, weakAyahs = [] }) {
  if (!t.words) return 'No recitation was heard in this session.';
  const g = gradeOf(t);
  const parts = [];
  const what = mode === 'hifz' ? 'memorisation of ' + passage : 'reading of ' + passage;
  if (g === 'Excellent') parts.push(t.unclear || t.back ? `Excellent ${what}.` : `Excellent ${what}, with every word right first time.`);
  else if (g === 'Very good') parts.push(`Very good ${what}.`);
  else if (g === 'Good') parts.push(`Good ${what}, with some places to strengthen.`);
  else parts.push(`${what[0].toUpperCase() + what.slice(1)} needs more revision.`);
  const top = topMistakes(t)[0];
  if (top) {
    const where = weakAyahs.length ? ` (${weakAyahs.slice(0, 3).join(', ')})` : '';
    const tips = {
      wrong: `Most mistakes were wrong words${where}; read these ayahs from the mushaf several times before the next test.`,
      prompt: `The Sheikh had to prompt ${t.prompt} time${t.prompt === 1 ? '' : 's'}${where}; revise the links between these ayahs.`,
      hint: `${t.hint} hint${t.hint === 1 ? ' was' : 's were'} used${where}; try the passage again without hints.`,
      unclear: `Some words were not heard clearly${where}; recite a little slower and more clearly.`,
      back: 'You often went back over words; aim for one smooth pass.',
    };
    parts.push(tips[top.k]);
  }
  if (t.lookAways) parts.push(`Looked away from the screen ${t.lookAways} time${t.lookAways === 1 ? '' : 's'} during the test.`);
  return parts.join(' ');
}

export function newSessionId(classCode) {
  const d = new Date();
  const p = (n, w = 2) => String(n).padStart(w, '0');
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `QC-${String(classCode || 'X').replace(/[^A-Za-z0-9]/g, '').slice(0, 10)}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}-${rnd}`;
}
