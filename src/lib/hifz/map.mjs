// The hifz map: what a student has memorised, ayah by ayah, kept apart from the reading record (My Qur'an), never
// merged with it. One row per student in D1 (hifz_map), each state a bitset over the 6236 ayahs (reading.mjs pack):
//   sabaq      the new lesson in progress (not yet passed)
//   heard      passed with the Sheikh on the student's device (provisional, until the Ustadh hears it)
//   confirmed  heard and confirmed by a human (the Ustadh at the 'ard, or credited at placement)
//   weak       pages the Ustadh or a weak revision put on the weak list
//   certified  passed in a certified exam
// page_last_rev: { page: 'YYYY-MM-DD' } the last day each page was revised.
import { pack, unpack, pageRange, juzOf, TOTAL_PAGES } from '../reading.mjs';
import { JUZ_START } from '../quran-index.mjs';

export const STATES = ['sabaq', 'heard', 'confirmed', 'weak', 'certified'];

export function readMap(row) {
  const m = {};
  for (const k of STATES) m[k] = unpack(row?.[k] ? String(row[k]) : '');
  let rev = {};
  try { rev = row?.page_last_rev ? JSON.parse(String(row.page_last_rev)) : {}; } catch { rev = {}; }
  m.pageRev = rev && typeof rev === 'object' ? rev : {};
  return m;
}
export function writeMap(m) {
  const out = {};
  for (const k of STATES) out[k] = pack(m[k]);
  out.page_last_rev = JSON.stringify(m.pageRev ?? {});
  return out;
}
const has = (bits, g) => (bits[g >> 3] >> (g & 7)) & 1;
export const memorisedOf = (m) => { const out = new Uint8Array(m.heard.length); for (let i = 0; i < out.length; i++) out[i] = m.heard[i] | m.confirmed[i]; return out; };

// the pages of a juz with the state of each: 'weak' (any ayah on the weak list), 'certified', 'confirmed', 'heard'
// (all memorised, some only with the Sheikh), 'part' (some memorised) or 'none'
export function juzStrip(m, j) {
  const pages = [];
  for (let p = 1; p <= TOTAL_PAGES; p++) {
    const [a, b] = pageRange(p);
    if (juzOf(a) > j) break;
    if (juzOf(b - 1) < j) continue;
    let n = 0, conf = 0, cert = 0, mem = 0, weak = 0;
    for (let g = a; g < b; g++) { if (juzOf(g) !== j) continue; n++; conf += has(m.confirmed, g); cert += has(m.certified, g); mem += has(m.heard, g) | has(m.confirmed, g); weak += has(m.weak, g); }
    if (!n) continue;
    pages.push({ page: p, state: weak ? 'weak' : cert === n ? 'certified' : conf === n ? 'confirmed' : mem === n ? 'heard' : mem ? 'part' : 'none' });
  }
  return pages;
}
// how much of each juz is memorised and confirmed (for the student's map tile and the Ustadh's card)
export function juzSummary(m) {
  const out = [];
  for (let j = 1; j <= 30; j++) {
    const a = JUZ_START[j - 1], b = j < 30 ? JUZ_START[j] : m.heard.length * 8;
    let n = 0, mem = 0, conf = 0;
    for (let g = a; g < Math.min(b, 6236); g++) { n++; mem += has(m.heard, g) | has(m.confirmed, g); conf += has(m.confirmed, g); }
    out.push({ juz: j, ayahs: n, memorised: mem, confirmed: conf });
  }
  return out;
}
