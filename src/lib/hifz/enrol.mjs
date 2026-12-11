// Joining the Hifz Halqa by oneself (self-enrolment): the request, the automated pre-assessment and the placement.
// Pure rules shared by the Worker (cloudflare/hifz-api.js, which decides everything) and the pages (which only show
// it). Checked by scripts/check-hifz-api.mjs.
//
//   1. The student (child or adult) asks to join: days a week, the listener they want, what they think they hold.
//   2. The pre-assessment, drawn and judged by the Worker:
//        (a) a reading check (nazira): about 5 lines read from the mushaf, text visible, the gentle listener;
//        (b) a memory check, adaptive, in the start order (Juz 30, 29, 28, then Al-Baqarah onward): two passages a
//            juz, each begun from the Sheikh's opening words and carried on from memory. A juz is held when both pass.
//            It stops at the first juz not held, or when the amount the student claimed is reached; at most 5 juz in
//            one sitting ("Continue later"), at most 3 sittings a day.
//   3. The result: the held ajza are credited (confirmed in the map, heard_by 'sheikh-placement'); new lessons begin
//      at the first juz not held; a section (halqa) is suggested by audience, gender and room.
//   4. Ta'aleem's Sheikhs (the staff) approve, change or decline; or, with "Approve automatically" on, a finished
//      assessment whose reading passed is approved at once. "Reading first" always waits for a person.
// Students never see which member of staff approves or teaches them.
import { idx, keyOf } from '../reading.mjs';
import { PAGE_START } from '../quran-index.mjs';
import { QUARTERS } from './ayah-lines.mjs';

// Where the student began memorising (the join form), which sets the order of the memory check and of new lessons:
//   end     from the end: Juz 30, 29, 28, then Al-Baqarah onward (the head's decision D-U1)        → 'from-end'
//   start   from the beginning: Al-Fatihah and Al-Baqarah (Juz 1), then 2, 3, 4 … in mushaf order  → 'from-start'
//   both    some from each end: the end side (30, 29, 28, 27 … down) until a miss, then the beginning side (1, 2, 3 …
//           up) until a miss; new lessons go on on the side where more is held
//   unsure  not sure, or nothing yet: Juz 30 and Juz 1 first, then whichever side is held
export const START_ORDER = [30, 29, 28, ...Array.from({ length: 27 }, (_, i) => i + 1)];
export const FORWARD = Array.from({ length: 30 }, (_, i) => i + 1);
export const BACKWARD = [...FORWARD].reverse();
export const DIRECTIONS = ['end', 'start', 'both', 'unsure'];
export const DIRECTION_INFO = {
  end: { name: "From the end: Juz 'Amma (30), then 29, 28 …", kid: "From the end: An-Nas, Al-Falaq, Al-Ikhlas … (Juz 'Amma)", short: 'From the end' },
  start: { name: "From the beginning: Al-Fatiha, Al-Baqarah, Al Imran, An-Nisa' …", kid: 'From the beginning: Al-Fatiha, Al-Baqarah …', short: 'From the beginning' },
  both: { name: 'Both: some from each end', kid: 'Some from each end', short: 'Both ends' },
  unsure: { name: 'Not sure / nothing yet', kid: 'Not sure, or nothing yet', short: 'Not sure' },
};
export const directionOf = (v) => (DIRECTIONS.includes(v) ? v : 'unsure');
// the plan's start variant (plan.mjs) for a member's direction, kept on member.start_variant
export const VARIANT = { 'from-end': 'juz30', 'from-start': 'baqarah' };
// "1–3 and 30"
export function juzList(list = []) {
  const a = [...new Set(list)].sort((x, y) => x - y), out = [];
  for (let i = 0; i < a.length; i++) { let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++; out.push(j > i ? `${a[i]}–${a[j]}` : String(a[i])); i = j; }
  return out.length > 1 ? `${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}` : out[0] ?? '';
}
export const SITTING_JUZ = 5;        // juz tested in one sitting at most
export const SITTINGS_A_DAY = 3;     // assessment sittings a day at most
export const PASSAGES_A_JUZ = 2;

// the listeners a member can choose for their daily parts (track-recognition.mjs setListener; 'none': no correction)
export const EARS = ['sheikh-h', 'sheikh', 'base', 'none'];
export const EAR_INFO = {
  'sheikh-h': { name: 'Sheikh listener + harakat', line: 'Hears letters and vowel marks. The strictest.', kid: 'Hears every letter and every vowel. The strictest.' },
  sheikh: { name: 'Sheikh listener', line: 'Stops you at a wrong word.', kid: 'Stops you at a wrong word.' },
  base: { name: 'Gentle listener', line: 'Marks mistakes, and you carry on.', kid: 'Marks mistakes. You carry on.' },
  none: { name: 'No correction', line: 'Recite straight through.', kid: 'Say it all the way through.' },
};
export const DEFAULT_EAR = 'sheikh';
export const earOf = (v) => (EARS.includes(v) ? v : DEFAULT_EAR);
// exams and the memory check never use a listener weaker than the Sheikh listener
export const strongEar = (v) => (v === 'sheikh-h' ? 'sheikh-h' : 'sheikh');
// how a listener opens the Learn with the Sheikh room for a recitation from memory
export function earLaunch(ear) {
  const e = earOf(ear);
  return e === 'sheikh-h' || e === 'sheikh' ? { listen: 'correct', listener: e } : { listen: 'free', listener: e };
}

// what the student thinks they hold: 'none' | 'some' (some short surahs) | 'juz:N'
export function claimOf(v) {
  const s = String(v ?? '');
  if (s === 'none' || s === 'some') return s;
  const m = /^juz:(\d{1,2})$/.exec(s);
  return m && Number(m[1]) >= 1 && Number(m[1]) <= 30 ? `juz:${Number(m[1])}` : null;
}
// the most juz the memory check goes to for a claim
export const claimJuz = (c) => (c === 'none' ? 0 : c === 'some' ? 1 : Number(String(c).slice(4)) || 0);
export const claimText = (c) => (c === 'none' ? 'Nothing yet' : c === 'some' ? 'Some short surahs' : `About ${claimJuz(c)} juz`);

const heldSet = (results) => new Set(results.filter((r) => r.held).map((r) => r.juz));
// along an order: the next juz not yet tested while every one before it was held; null at the first miss or the end
function along(order, results) {
  const tested = new Set(results.map((r) => r.juz)), held = heldSet(results);
  for (const j of order) { if (!tested.has(j)) return j; if (!held.has(j)) return null; }
  return null;
}
// how many juz are held in a row along an order
const run = (order, held) => { let n = 0; for (const j of order) { if (!held.has(j)) break; n++; } return n; };

// the next juz to test, or null when the memory check is over (the claimed amount is reached, or a miss ends the side)
export function nextJuz(results, claim, direction = 'end') {
  const held = heldSet(results);
  if (held.size >= claimJuz(claim)) return null;
  const tested = new Set(results.map((r) => r.juz));
  const d = directionOf(direction);
  if (d === 'end') return along(START_ORDER, results);
  if (d === 'start') return along(FORWARD, results);
  if (d === 'both') return along(BACKWARD, results) ?? along(FORWARD, results);
  // not sure: Juz 30 and Juz 1 first, then whichever side is held
  if (!tested.has(30)) return 30;
  if (!tested.has(1)) return 1;
  if (held.has(30) && held.has(1)) return along(BACKWARD, results) ?? along(FORWARD, results);
  if (held.has(30)) return along(START_ORDER, results);
  if (held.has(1)) return along(FORWARD, results);
  return null;
}

// results: [{ juz, held }] in the order tested → every held juz, the direction new lessons go and where they begin
//   { held, startJuz, direction: 'from-end' | 'from-start', end: [held from the end], start: [held from the beginning],
//     note: why this side (for "both") }
export function placementOf(results = [], { readingFirst = false, direction = 'end' } = {}) {
  const d = directionOf(direction);
  if (readingFirst) return { held: [], startJuz: d === 'start' ? 1 : 30, direction: d === 'start' ? 'from-start' : 'from-end', end: [], start: [], note: '' };
  const held = heldSet(results);
  const all = [...held].sort((a, b) => a - b);
  const endRun = BACKWARD.slice(0, run(BACKWARD, held)), startRun = FORWARD.slice(0, run(FORWARD, held));
  const firstMissing = (order) => order.find((j) => !held.has(j)) ?? null;
  let dir = d === 'start' ? 'from-start' : 'from-end', note = '';
  if (d === 'both' || d === 'unsure') {
    if (startRun.length > endRun.length) dir = 'from-start';
    else if (d === 'unsure' && !endRun.length && !startRun.length) dir = 'from-end';
    if (d === 'both' || (endRun.length && startRun.length)) note = `Holds ${endRun.length} juz from the end and ${startRun.length} from the beginning: new lessons go on ${dir === 'from-start' ? 'from the beginning' : 'from the end'}.`;
  }
  // from the end: the D-U1 order (Juz 30, 29, 28, then Al-Baqarah onward), or straight down when the end side runs
  // past Juz 28 ("both"); from the beginning: Juz 1, 2, 3 … up
  const startJuz = dir === 'from-start' ? firstMissing(FORWARD) : endRun.length > 3 ? firstMissing(BACKWARD) : firstMissing(START_ORDER);
  return { held: all, startJuz, direction: dir, end: endRun, start: startRun, note };
}

// the reading check's passage: about 5 lines from the top of a mushaf page (drawn by the Worker, rand → [0, 1))
export function drawReading(rand, lines = 5) {
  const pages = PAGE_START.slice(2, 581);   // pages 3 to 581: a full page of running text
  const from = pages[Math.floor(rand() * pages.length) % pages.length];
  let to = from, q = QUARTERS[from] / 4;
  // about five lines: whole ayahs, stopping short rather than running far past when the next ayah is long
  while (to + 1 < 6236 && q < lines - 1e-9) { const n = QUARTERS[to + 1] / 4; if (q >= 2 && q + n > lines + 2) break; to++; q += n; }
  const a = keyOf(from), b = keyOf(to);
  return { s1: a.s, a1: a.a, s2: b.s, a2: b.a, lines: q };
}
// the reading check passes on a sound reading (session.mjs gradeOf); the grades come from the server setting
// enrol.reading when it is set
export const READING_PASS = ['Excellent', 'Very good'];

// ── the section (halqa) for a request ──
// age band of a child from the class Level when the roster has none (the head can correct it)
export const ageOfLevel = (level) => (Number(level) <= 2 ? 'u10' : Number(level) === 3 ? '10-11' : '12-14');
// mixed halqas take children under 12 only
export const mixedOk = (kind, age) => kind === 'child' && (age === 'u10' || age === '10-11');
// halqas: [{ id, name, audience, gender, members }]; req: { kind, gender, age_band } → the fullest-but-not-full match
// first by the same gender, then mixed; or { new: true, audience, gender, name } when none has room
export function sectionFor(halqas, req, max = 15) {
  const audience = req.kind === 'adult' ? 'adults' : 'children';
  const fits = (h) => h.audience === audience && Number(h.members) < max;
  const same = halqas.filter((h) => fits(h) && h.gender === req.gender);
  const mixed = mixedOk(req.kind, req.age_band) ? halqas.filter((h) => fits(h) && (h.gender === 'mixed' || !h.gender)) : [];
  const pick = (list) => [...list].sort((a, b) => Number(a.members) - Number(b.members) || String(a.name).localeCompare(String(b.name)))[0];
  const h = pick(same) ?? pick(mixed);
  if (h) return { id: h.id, name: h.name };
  const n = halqas.filter((x) => x.audience === audience && x.gender === req.gender).length + 1;
  return { new: true, audience, gender: req.gender, name: sectionName(audience, req.gender, n) };
}
export const sectionName = (audience, gender, n) => `Hifz Halqa · ${audience === 'adults' ? 'Adults' : 'Children'} · ${gender === 'f' ? 'Sisters' : 'Brothers'}${n > 1 ? ` ${n}` : ''}`;

// the request as its student sees it: no staff names, no rubric, no suggested section before approval
export function studentView(r, extra = {}) {
  if (!r) return null;
  let a = {};
  try { a = r.assessment_json ? JSON.parse(r.assessment_json) : {}; } catch { a = {}; }
  return {
    id: r.id, status: r.status, kind: r.kind, listener: r.listener, days: r.days, claim: r.claim, claimText: claimText(r.claim), direction: r.direction ?? 'unsure',
    reading: a.reading?.passed ?? null, readingFirst: !!a.readingFirst, held: a.held ?? [], tested: (a.juz ?? []).length,
    startJuz: r.status === 'pending' || r.status === 'approved' ? r.start_juz : null,
    reason: r.status === 'declined' ? r.reason || '' : '', created: String(r.created).slice(0, 10), ...extra,
  };
}
export { idx };
