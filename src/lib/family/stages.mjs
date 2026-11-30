// Ta'aleem Bayt: every age has its own path (docs/strategy, the Bayt concept). A member's stage comes from their year
// of birth when the family gave one; otherwise from their classroom level (children) or simply "Adult".
export const STAGES = [
  { id: 'cradle', name: 'Cradle', from: 0, to: 3, note: 'with a parent' },
  { id: 'little', name: 'Little Learners', from: 4, to: 6 },
  { id: 'readers', name: 'Readers', from: 7, to: 9 },
  { id: 'seekers', name: 'Seekers', from: 10, to: 12 },
  { id: 'youth', name: 'Youth', from: 13, to: 17 },
  { id: 'young', name: 'Young Adults', from: 18, to: 25 },
  { id: 'parents', name: 'Parents', from: 26, to: 45 },
  { id: 'deepening', name: 'Deepening', from: 46, to: 64 },
  { id: 'elders', name: 'Elders', from: 65, to: 200 },
];

// the name on a card: the first name, or a kunya in full (Umm Yusuf, Abu Bakr), never just Umm or Abu
export function shortName(name) {
  const w = String(name || '').trim().split(/\s+/);
  return /^(umm|ummu|abu|abū|bint|ibn|bin)$/i.test(w[0]) && w[1] ? `${w[0]} ${w[1]}` : w[0];
}
export function ageOf(birthYear, now = new Date()) { return birthYear ? now.getFullYear() - birthYear : null; }
export function stageOf(birthYear, now = new Date()) {
  const age = ageOf(birthYear, now);
  return age == null || age < 0 ? null : STAGES.find((s) => age >= s.from && age <= s.to) ?? null;
}
// the line under a member's name in the picker
export function stageLine(m) {
  const st = stageOf(m.birthYear);
  const level = /(\d)/.exec(m.className || '')?.[1];
  if (m.kind === 'child') {
    const lv = level ? `Level ${level}` : m.className || '';
    return st ? `${st.name}${st.note ? ` (${st.note})` : ''} · ${lv}` : lv;
  }
  return st ? st.name : 'Quran Library';
}
