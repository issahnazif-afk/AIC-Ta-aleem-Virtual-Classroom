// The Hifz Halqa plan: what a student memorises and revises each study day. Pure functions, used by the Worker
// (cloudflare/hifz-api.js, which decides "today" for a student) and by the pages (the Ustadh's plan editor shows the
// same numbers). Checked by scripts/check-hifz-plan.mjs.
//
// Ayahs are numbered 0 to 6235 in mushaf order (reading.mjs idx / keyOf). A range is { from, to } (both included).
// The three daily parts:
//   sabaq   the new lesson: the next ayahs not yet memorised, in the order of the student's start variant, sized in
//           mushaf lines by the band (or the lines the Ustadh set), and never across a surah or segment boundary
//   sabqi   recent revision: the student's last lessons (2 by default), joined into one passage
//   manzil  old revision: everything else memorised, cut into equal slices so that all of it comes round within the
//           cycle (30 days by default), counted over the days the student actually studies (days per week)
// The brakes (the Ustadh can switch either off in the plan):
//   a weak sabqi halves the next sabaq; two weak manzil checks within 7 days stop new lessons ("dohr") until the
//   Ustadh releases them (plan.released), as in the halqa.
// The pass rule for a daily part (how many hifz errors per lines) comes from the server settings, never from here.
import { idx, keyOf, pageOf, juzOf, pageRange, unpack, TOTAL_AYAHS, addDays, daysBetween } from '../reading.mjs';
import { AYAHS, JUZ_START, PAGE_START } from '../quran-index.mjs';
import { QUARTERS } from './ayah-lines.mjs';

export const PARTS = ['sabaq', 'sabqi', 'manzil'];
// the daily new lesson by band (the Saudi society plan's four age bands; the Ustadh can set any number of lines)
export const BANDS = {
  b3: { lines: 3, name: '3 lines a day', who: 'ages 6–8' },
  b5: { lines: 5, name: '5 lines a day', who: 'ages 9–11' },
  b8: { lines: 8, name: '8 lines a day', who: 'ages 12–14' },
  b15: { lines: 15, name: '1 page a day', who: '15 and over, adults' },
};
export const START_VARIANTS = {
  juz30: 'Juz 30 first (Al-Fatihah, then An-Nas back to An-Naba), then Juz 29 and 28, then Al-Baqarah onward',
  baqarah: 'From the beginning (Al-Fatihah, Al-Baqarah onward), in mushaf order',
  custom: 'From an ayah the Ustadh chooses, in mushaf order',
};
export const JUZ_NAMES = ['Alif Lam Mim', 'Sayaqul', 'Tilka ar-Rusul', 'Lan Tanalu', 'Wal-Muhsanat', 'La Yuhibbullah', 'Wa Idha Sami\'u', 'Wa Law Annana', 'Qal al-Mala\'', 'Wa\'lamu',
  'Ya\'tadhirun', 'Wa Ma min Dabbah', 'Wa Ma Ubarri\'u', 'Rubama', 'Subhan alladhi', 'Qal Alam', 'Iqtaraba', 'Qad Aflaha', 'Wa Qal alladhina', 'Amman Khalaq',
  'Utlu Ma Uhiya', 'Wa Man Yaqnut', 'Wa Mali', 'Fa Man Azlam', 'Ilayhi Yuraddu', 'Ha Mim', 'Qala Fa Ma Khatbukum', 'Qad Sami\'allah', 'Tabarak', '\'Amma'];
export const juzTitle = (j) => `Juz ${j} (${JUZ_NAMES[j - 1]})`;

export const DEFAULT_PLAN = { v: 1, band: 'b5', lines: null, start: 'juz30', from: null, daysPerWeek: 5, sabqiLessons: 2, cycleDays: 30, manzilMinLines: 0, brakes: { sabqi: true, manzil: true }, released: null, paused: false };

// a plan from the stored JSON (or the Ustadh's form), with every field checked and defaulted
export function normalisePlan(p = {}) {
  const n = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) && x >= lo && x <= hi ? x : d; };
  const out = { ...DEFAULT_PLAN, brakes: { ...DEFAULT_PLAN.brakes } };
  if (BANDS[p.band]) out.band = p.band;
  out.lines = p.lines == null || p.lines === '' ? null : n(p.lines, 0.5, 60, null);
  if (START_VARIANTS[p.start]) out.start = p.start;
  if (p.from && idx(Number(p.from.s), Number(p.from.a)) >= 0) out.from = { s: Number(p.from.s), a: Number(p.from.a) };
  out.daysPerWeek = Math.round(n(p.daysPerWeek, 1, 7, DEFAULT_PLAN.daysPerWeek));
  out.sabqiLessons = Math.round(n(p.sabqiLessons, 0, 10, DEFAULT_PLAN.sabqiLessons));
  out.cycleDays = Math.round(n(p.cycleDays, 7, 120, DEFAULT_PLAN.cycleDays));
  out.manzilMinLines = n(p.manzilMinLines, 0, 300, 0);
  if (p.brakes) { out.brakes.sabqi = p.brakes.sabqi !== false; out.brakes.manzil = p.brakes.manzil !== false; }
  out.released = typeof p.released === 'string' && /^\d{4}-\d\d-\d\dT/.test(p.released) ? p.released : null;
  out.paused = !!p.paused;
  return out;
}
export const linesPerDay = (plan) => plan.lines ?? BANDS[plan.band]?.lines ?? 5;

// ── ranges ──
export const lineCount = (from, to) => { let q = 0; for (let g = from; g <= to; g++) q += QUARTERS[g]; return q / 4; };
export function toKeys(r) { if (!r) return null; const a = keyOf(r.from), b = keyOf(r.to); return { s1: a.s, a1: a.a, s2: b.s, a2: b.a }; }
export function fromKeys(k) {
  if (!k) return null;
  const from = idx(Number(k.s1), Number(k.a1)), to = idx(Number(k.s2 ?? k.s1), Number(k.a2));
  return from < 0 || to < 0 || to < from ? null : { from, to };
}
export const sameRange = (a, b) => !!a && !!b && a.from === b.from && a.to === b.to;
export const pagesOf = (r) => { const out = []; for (let p = pageOf(r.from); p <= pageOf(r.to); p++) out.push(p); return out; };
const surahStart = (s) => idx(s, 1), surahEnd = (s) => idx(s, AYAHS[s - 1]);

// ── the memorisation order: segments [from, to] in the order they are learnt ──
export function segments(plan) {
  // from the beginning (Al-Fatihah, Al-Baqarah, Al Imran …): forward in ayah order through the mushaf; with a starting
  // ayah (plan.from: placed at a later juz by the pre-assessment) it begins there and comes round to Al-Fatihah last
  if (plan.start === 'baqarah') {
    const g = plan.from ? idx(plan.from.s, plan.from.a) : -1;
    return g > 0 ? [[g, TOTAL_AYAHS - 1], [0, g - 1]] : [[0, TOTAL_AYAHS - 1]];
  }
  if (plan.start === 'custom' && plan.from) {
    const g = idx(plan.from.s, plan.from.a);
    return g > 0 ? [[g, TOTAL_AYAHS - 1], [0, g - 1]] : [[0, TOTAL_AYAHS - 1]];
  }
  // juz30: Al-Fatihah; Juz 30 from An-Nas back to An-Naba; Juz 29 from Al-Mursalat back to Al-Mulk; Juz 28 from
  // At-Tahrim back to Al-Mujadilah; then Al-Baqarah forward to the end of Juz 27
  const segs = [[surahStart(1), surahEnd(1)]];
  for (let s = 114; s >= 58; s--) segs.push([surahStart(s), surahEnd(s)]);
  segs.push([surahStart(2), surahEnd(57)]);
  // juz30 with a starting ayah (plan.from: a student placed at a later juz by the pre-assessment): the same order,
  // begun at that ayah; whatever comes before it in the order follows at the end
  const g = plan.start === 'juz30' && plan.from ? idx(plan.from.s, plan.from.a) : -1;
  const at = g >= 0 ? segs.findIndex(([a, b]) => g >= a && g <= b) : -1;
  if (at < 0 || (at === 0 && g === segs[0][0])) return segs;
  const [a, b] = segs[at];
  return [[g, b], ...segs.slice(at + 1), ...segs.slice(0, at), ...(g > a ? [[a, g - 1]] : [])];
}
// where new lessons begin for a student placed at Juz j: its first ayah in the student's order, or null for the
// default start. from-end (juz30: Juz 30 first, then 29, 28, then Al-Baqarah onward): null for Juz 30 (Al-Fatihah, then
// An-Nas); Juz 29 and 28 from their last surah back. from-start (baqarah, forward): null for Juz 1 (Al-Fatihah).
export function startFromJuz(j, direction = 'from-end') {
  j = Number(j);
  if (direction === 'from-start') { if (!(j >= 2 && j <= 30)) return null; const k = keyOf(JUZ_START[j - 1]); return { s: k.s, a: k.a }; }
  if (!(j >= 1 && j <= 29)) return null;
  const s = j === 29 ? 77 : j === 28 ? 66 : null;   // Juz 29 and 28 are learnt from their last surah back
  if (s) return { s, a: 1 };
  const k = keyOf(j === 1 ? idx(2, 1) : JUZ_START[j - 1]);
  return { s: k.s, a: k.a };
}

const has = (bits, g) => (bits[g >> 3] >> (g & 7)) & 1;
export const setBits = (bits, r, on = true) => { for (let g = r.from; g <= r.to; g++) { if (on) bits[g >> 3] |= 1 << (g & 7); else bits[g >> 3] &= ~(1 << (g & 7)); } return bits; };
export const countBits = (bits, from = 0, to = TOTAL_AYAHS - 1) => { let n = 0; for (let g = from; g <= to; g++) n += has(bits, g); return n; };
export const allIn = (bits, r) => { for (let g = r.from; g <= r.to; g++) if (!has(bits, g)) return false; return true; };
export const union = (...sets) => { const out = new Uint8Array(sets[0].length); for (const s of sets) for (let i = 0; i < out.length; i++) out[i] |= s[i]; return out; };
export const juzRange = (j) => ({ from: JUZ_START[j - 1], to: j < 30 ? JUZ_START[j] - 1 : TOTAL_AYAHS - 1 });

// the next new lesson: { from, to, lines, target } or null when everything in the order is memorised
export function nextSabaq(memorised, plan, { halve = false } = {}) {
  const target = Math.max(0.5, linesPerDay(plan) / (halve ? 2 : 1));
  for (const [a, b] of segments(plan)) {
    let g = a;
    while (g <= b && has(memorised, g)) g++;
    if (g > b) continue;
    let to = g, lines = QUARTERS[g] / 4;
    while (to + 1 <= b && !has(memorised, to + 1) && lines + QUARTERS[to + 1] / 4 <= target + 1e-9) { to++; lines += QUARTERS[to] / 4; }
    return { from: g, to, lines, target };
  }
  return null;
}

// recent revision: the last lessons (newest first) joined into one passage, as long as they touch each other
export function sabqiRange(recent, plan) {
  const list = (recent ?? []).filter(Boolean).slice(0, plan.sabqiLessons ?? 2);
  if (!list.length) return null;
  let r = { ...list[0] };
  for (const x of list.slice(1)) {
    if (x.to + 1 >= r.from && x.from <= r.to + 1) r = { from: Math.min(r.from, x.from), to: Math.max(r.to, x.to) };
    else break;
  }
  return r;
}

// old revision: one slice of everything memorised outside `exclude`, starting after `after` (the end of the last
// manzil, or -1), so that the whole of it comes round within cycleDays at daysPerWeek
export function manzilSlice(memorised, plan, { exclude = [], after = -1 } = {}) {
  const ex = (Array.isArray(exclude) ? exclude : [exclude]).filter(Boolean);
  const ok = (g) => has(memorised, g) && !ex.some((r) => g >= r.from && g <= r.to);
  let total = 0;
  for (let g = 0; g < TOTAL_AYAHS; g++) if (ok(g)) total += QUARTERS[g];
  if (!total) return null;
  const sessions = Math.max(1, Math.round((plan.cycleDays * plan.daysPerWeek) / 7));
  const target = Math.max(plan.manzilMinLines || 0, total / 4 / sessions);
  let start = -1;
  for (let i = 1; i <= TOTAL_AYAHS; i++) { const g = (after + i + TOTAL_AYAHS) % TOTAL_AYAHS; if (ok(g)) { start = g; break; } }
  if (start < 0) return null;
  let to = start, lines = QUARTERS[start] / 4;
  while (to + 1 < TOTAL_AYAHS && ok(to + 1) && lines < target - 1e-9) { to++; lines += QUARTERS[to] / 4; }
  // finish the ayah's page when the rest of the page is memorised and short (at most 3 lines more)
  const pEnd = pageRange(pageOf(to))[1] - 1;
  let extra = 0, k = to;
  while (k + 1 <= pEnd && ok(k + 1)) { k++; extra += QUARTERS[k] / 4; }
  if (k > to && extra <= 3) { to = k; lines += extra; }
  return { from: start, to, lines, target, sessions, totalLines: total / 4 };
}

// ── the brakes ── lessons: [{ day, part, verdict, created }] (any order); today: 'YYYY-MM-DD'
const byTime = (a, b) => String(a.created ?? a.day).localeCompare(String(b.created ?? b.day));
export function brakes(lessons, plan, today) {
  const ls = [...(lessons ?? [])].sort(byTime);
  const lastSabqi = ls.filter((l) => l.part === 'sabqi' && (l.verdict === 'pass' || l.verdict === 'repeat')).pop();
  const sabaqAfter = lastSabqi && ls.some((l) => l.part === 'sabaq' && byTime(l, lastSabqi) > 0 && l.day > lastSabqi.day);
  const sabqiWeak = !!lastSabqi && lastSabqi.verdict === 'repeat' && !sabaqAfter;
  const since = addDays(today, -6);
  const released = plan.released ? plan.released.slice(0, 19).replace('T', ' ') : '';
  const weakManzil = ls.filter((l) => l.part === 'manzil' && l.verdict === 'repeat' && l.day >= since && l.day <= today && (!released || String(l.created ?? l.day) > released));
  const dohr = plan.brakes.manzil && weakManzil.length >= 2;
  const halve = plan.brakes.sabqi && sabqiWeak;
  return { halve, dohr, paused: !!plan.paused, sabqiWeak, weakManzil: weakManzil.length };
}

// ── today ──
// state: { plan, memorised (Uint8Array bits: heard ∪ confirmed), lessons: [{ day, part, verdict, from, to, created }] }
// Returns { sabaq, sabqi, manzil, brakes }: each part is null or { from, to, lines, done, verdict }; sabaq is null in dohr
// or when the plan is paused (with brakes.dohr / brakes.paused saying why).
export function todayPlan({ plan: p, memorised, lessons = [], today }) {
  const plan = normalisePlan(p);
  const ls = [...lessons].sort(byTime);
  const before = ls.filter((l) => l.day < today);
  const todays = (part) => ls.filter((l) => l.day === today && l.part === part).pop();
  const br = brakes(before.concat(ls.filter((l) => l.day === today && l.part !== 'sabaq')), plan, today);
  const counts = (l) => l && (l.verdict === 'pass' || l.verdict === 'confirmed');
  const parts = {};
  // sabaq: today's own lesson (passed, or to repeat) stays today's lesson; otherwise the next one
  const ts = todays('sabaq');
  if (ts) parts.sabaq = { from: ts.from, to: ts.to, lines: lineCount(ts.from, ts.to), done: counts(ts), verdict: ts.verdict };
  else if (br.dohr || br.paused) parts.sabaq = null;
  else { const n = nextSabaq(memorised, plan, { halve: br.halve }); parts.sabaq = n ? { ...n, halved: br.halve, done: false, verdict: null } : null; }
  // sabqi: the lessons before today
  const tq = todays('sabqi');
  const recent = before.filter((l) => l.part === 'sabaq' && counts(l)).reverse().map((l) => ({ from: l.from, to: l.to }));
  const sq = tq ? { from: tq.from, to: tq.to } : sabqiRange(recent, plan);
  parts.sabqi = sq ? { ...sq, lines: lineCount(sq.from, sq.to), done: counts(tq), verdict: tq?.verdict ?? null } : null;
  // manzil: after the last manzil before today
  const tm = todays('manzil');
  const lastM = before.filter((l) => l.part === 'manzil').pop();
  const window = sabqiRange(recent, plan);
  const mz = tm ? { from: tm.from, to: tm.to } : manzilSlice(memorised, plan, { exclude: [window, parts.sabaq], after: lastM ? lastM.to : -1 });
  parts.manzil = mz ? { ...mz, lines: lineCount(mz.from, mz.to), done: counts(tm), verdict: tm?.verdict ?? null } : null;
  return { ...parts, brakes: br, plan };
}

// The Sheikh's advisory verdict for a daily part, against the pass rule from the server settings:
//   rule = { maxHifzErrorsPer5Lines, fathAllowed }. Hifz errors are wrong words and words the Sheikh had to give;
//   a given word (or a hint) is a fath. Returns 'pass' or 'repeat'.
export function verdictOf(tally, lines, rule) {
  if (!rule || rule.maxHifzErrorsPer5Lines == null) throw new Error('verdictOf needs the pass rule from the server settings');
  const t = tally ?? {};
  if (!(Number(t.words) > 0)) return 'repeat';
  const fath = (Number(t.prompt ?? t.prompts) || 0) + (Number(t.hint ?? t.help) || 0);
  if (fath > 0 && !rule.fathAllowed) return 'repeat';
  const errors = (Number(t.wrong) || 0) + fath;
  const allowed = Number(rule.maxHifzErrorsPer5Lines) * Math.max(1, Math.round((Number(lines) || 5) / 5));
  return errors <= allowed ? 'pass' : 'repeat';
}

// what a child under 10 sees instead of numbers: stars and ready / nearly / not yet
export function childMark(verdict, tally) {
  const t = tally ?? {};
  const pct = Number(t.words) > 0 ? (Number(t.first) || 0) / Number(t.words) : 0;
  if (verdict === 'pass' || verdict === 'confirmed') return { stars: pct >= 0.95 ? 3 : 2, word: 'Ready' };
  if (verdict === 'repeat') return pct >= 0.8 ? { stars: 1, word: 'Nearly' } : { stars: 0, word: 'Not yet' };
  return { stars: 0, word: '' };
}

// ── exams ──
// A juz exam is open only when every ayah of the juz is confirmed by a human (an Ustadh at the 'ard or placement).
export const juzReady = (confirmed, j) => allIn(confirmed, juzRange(j));
// Draw n questions for a juz: each starts at the top of a mushaf page or at a surah's first ayah, and runs on for about
// half a page (7.5 lines). The juz is split into n equal parts and one opening is drawn from each, so the questions are
// spread and never overlap. rand() → [0, 1) (the Worker passes crypto.getRandomValues).
export function drawQuestions(j, n, rand) {
  const r = juzRange(j);
  const open = new Set();
  for (const g of PAGE_START) if (g >= r.from && g <= r.to) open.add(g);
  for (let s = 1; s <= 114; s++) { const g = idx(s, 1); if (g >= r.from && g <= r.to) open.add(g); }
  const all = [...open].sort((a, b) => a - b);
  const out = [];
  for (let k = 0; k < n; k++) {
    const lo = r.from + Math.floor(((r.to - r.from + 1) * k) / n), hi = r.from + Math.floor(((r.to - r.from + 1) * (k + 1)) / n) - 1;
    const prevEnd = out.length ? out[out.length - 1].to : -1;
    const cand = all.filter((g) => g >= lo && g <= hi && g > prevEnd);
    const pool = cand.length ? cand : all.filter((g) => g > prevEnd);
    if (!pool.length) break;
    const from = pool[Math.floor(rand() * pool.length) % pool.length];
    let to = from, lines = QUARTERS[from] / 4;
    while (to + 1 <= r.to && lines + QUARTERS[to + 1] / 4 <= 7.5 + 1e-9) { to++; lines += QUARTERS[to] / 4; }
    out.push({ q: k + 1, from, to, lines });
  }
  return out;
}

// the juz a student is working in (where today's new lesson is), for "Juz 30 map" and the next exam
export const currentJuz = (memorised, plan) => { const n = nextSabaq(memorised, normalisePlan(plan)); return n ? juzOf(n.from) : 30; };
// lines left to memorise in a juz, and the study days that takes at the plan's pace
export function juzLeft(memorised, plan, j) {
  const r = juzRange(j); let q = 0;
  for (let g = r.from; g <= r.to; g++) if (!has(memorised, g)) q += QUARTERS[g];
  const lines = q / 4, per = linesPerDay(normalisePlan(plan));
  return { lines, days: Math.ceil(lines / per), weeks: Math.ceil(lines / per / normalisePlan(plan).daysPerWeek) };
}
export { unpack, juzOf, pageOf, keyOf, idx, daysBetween };
