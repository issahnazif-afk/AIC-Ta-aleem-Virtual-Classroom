// The Sheikh as the halqa's listener (the head's decision, 2026-12-10): "The Sheikh does the listening and serves as
// the Ustadh for all the Hifz Halqa for now, with an option for a human Ustadh to step in when needed."
// Pure functions shared by the Worker (cloudflare/hifz-api.js) and the pages; checked by scripts/check-hifz-api.mjs.
//
//   listenerOf(halqa, member)  'sheikh' (the default) or 'ustadh'. The halqa's settings_json.listener sets it for
//                              everyone; member.ustadh_hears = 1 ("Ustadh steps in") hands one student to the human.
//   bandOfAge(age, audience)   the default start band for a student placed by the Sheikh (the Ustadh can re-place)
//   sheikhTaps(q, tally, ...)  the Sheikh's tally for one exam question, turned into exam taps for examScore
//
// Licence rule: a certificate never rests on model scoring alone. The Sheikh may run a juz exam and its taps are scored
// with examScore and the rubric in D1, but a certificate is issued only when a human (the Ustadh, an examiner or the
// head) signs it with their own staff sign-in.

export const LISTENERS = ['sheikh', 'ustadh'];

export function settingsOf(h) {
  if (!h?.settings_json) return {};
  try { const s = JSON.parse(h.settings_json); return s && typeof s === 'object' ? s : {}; } catch { return {}; }
}
export const halqaListener = (h) => (settingsOf(h).listener === 'ustadh' ? 'ustadh' : 'sheikh');
export const listenerOf = (h, mem) => (Number(mem?.ustadh_hears) ? 'ustadh' : halqaListener(h));

// the start bands (plan.mjs BANDS) by the age band on the roster
export function bandOfAge(age, audience = 'children') {
  if (age === 'u10') return 'b3';
  if (age === '10-11') return 'b5';
  if (age === '12-14') return 'b8';
  if (age === '15+' || age === 'adult' || audience === 'adults') return 'b15';
  return 'b5';
}

// One exam question recited to the Sheikh (Sheikh corrects, from memory) → exam taps.
//   prompt + hint   fath: the Sheikh had to give the word
//   wrong           tanbih: a wrong word the Sheikh stopped and the student then corrected; a wrong word that ended in a
//                   fath is counted once, as the fath (the rubric's own rule: fath supersedes tanbih at one place)
//   tajweed         lahn khafi (the Sheikh's tajweed ear; it does not say which rule, so each counts on its own)
//   ayahs not reached  skip, one per ayah of the question the student did not recite
// Each tap gets its own place, so nothing is merged that the Sheikh heard apart. Counts are capped at 60 a kind.
export function sheikhTaps(q, tally = {}, { expectedAyahs = 0, ayahs = null } = {}) {
  const n = (v) => Math.max(0, Math.min(60, Math.round(Number(v) || 0)));
  const fath = n(n(tally.prompt) + n(tally.hint));
  const words = Number(tally.words) || 0;
  const tanbih = Math.max(0, n(tally.wrong) - fath);
  const lahn = n(tally.tajweed);
  const said = ayahs == null ? expectedAyahs : n(ayahs);
  const skip = !words ? Math.max(1, n(expectedAyahs)) : Math.max(0, n(expectedAyahs) - said);
  const out = [];
  const add = (kind, k) => { for (let i = 0; i < k; i++) out.push({ q, kind, pos: `s-${kind}-${i + 1}` }); };
  add('fath', fath); add('tanbih', tanbih); add('lahnKhafi', lahn); add('skip', Math.min(60, skip));
  return out;
}
