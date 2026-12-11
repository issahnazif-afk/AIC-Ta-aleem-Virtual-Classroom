// Today's hifz for a student: the three parts the Worker gives (GET /api/hifz/me/today), how each one opens the
// existing Learn with the Sheikh room (halaqah.mjs mountHalaqah, locked on the range), and the result sent back.
// Node-safe (scripts/check-hifz-api.mjs checks lessonPayload).
import { earLaunch, strongEar } from './enrol.mjs';

export const PART_INFO = {
  sabaq: { n: 1, title: 'New lesson', kid: 'New', ar: 'سَبَق' },
  sabqi: { n: 2, title: 'Recent revision', kid: 'Again', ar: 'سَبْقِي' },
  manzil: { n: 3, title: 'Old revision', kid: 'Old ones', ar: 'مَنْزِل' },
};

// How a part opens the room. The new lesson is learnt first with "Teach me" (the Sheikh recites, the student repeats),
// then recited from memory with "Sheikh corrects" (the Qāf Sheikh listener); revision is recited from memory.
// Only a recitation from memory is sent to the halqa. ear: the member's own listener (enrol.mjs EARS): the Sheikh
// listener (+ harakat) stops at a wrong word; the gentle listener marks it and lets them carry on; 'none' does not correct.
export function launchOf(part, step, { young = false, ear = null } = {}) {
  const check = young ? 'beginner' : 'intermediate';
  if (part === 'sabaq' && step === 'learn') return { listen: 'teach', byHeart: false, check, counts: false };
  return { ...(ear ? earLaunch(ear) : { listen: 'correct' }), byHeart: true, check, counts: true };
}
// a juz exam: from memory, never with a listener weaker than the Sheikh listener
export const examLaunch = (ear, young = false) => ({ ...earLaunch(strongEar(ear)), byHeart: true, check: young ? 'advanced' : 'ijazah', counts: true });

// The result for POST /api/hifz/me/lesson: numbers from the Sheikh's tally, the range, the session id that links the
// row in the class log, and the ayahs where mistakes fell. Nothing else (no audio, no text the student said).
const TALLY = ['words', 'first', 'wrong', 'prompt', 'hint', 'unclear', 'back', 'tajweed'];
export function lessonPayload({ part, range, res, sessionRef, day, listener = 'sheikh' }) {
  const t = res?.tally ?? {};
  const tally = {};
  for (const k of TALLY) tally[k] = Math.max(0, Math.round(Number(t[k]) || 0));
  const errors = (res?.weakAyahs ?? []).slice(0, 50).map((x) => { const [s, a] = String(x).split(':').map(Number); return { s, a, kind: 'hifz' }; }).filter((e) => e.s > 0 && e.a > 0);
  return { part, range: { s1: Number(range.s1), a1: Number(range.a1), s2: Number(range.s2), a2: Number(range.a2) }, day, listener, session_ref: String(sessionRef ?? '').slice(0, 80), tally, errors };
}

// "Al-Ikhlas", "Al-Mulk 23–30", "Al-Fajr – Ash-Shams" (surahs: meta.json's list)
export function rangeLabel(r, surahs) {
  if (!r) return '';
  const nm = (s) => surahs?.[s - 1]?.en ?? `Surah ${s}`;
  const whole = (s, a1, a2) => a1 === 1 && a2 === (surahs?.[s - 1]?.ayahs ?? -1);
  if (r.s1 === r.s2) return whole(r.s1, r.a1, r.a2) ? nm(r.s1) : `${nm(r.s1)} ${r.a1}–${r.a2}`;
  const a = r.a1 === 1 ? nm(r.s1) : `${nm(r.s1)} ${r.a1}`;
  const b = whole(r.s2, 1, r.a2) ? nm(r.s2) : `${nm(r.s2)} ${r.a2}`;
  return `${a} – ${b}`;
}
export const starText = (n) => '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
