// Today's hifz on the children's home (the My Hifz section) and the My Hifz screen (big cards, Levels 1–2 style).
// Shown only to a child in a halqa: the three parts from GET /api/hifz/me/today, each opened in one tap
// (onOpen(part, step)), and a small map tile. Children under 10 see stars and Ready / Nearly / Not yet, no numbers.
import { PART_INFO, rangeLabel, starText } from './today.mjs';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
const ICON = {
  sabaq: '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" fill="none" stroke="#173D32" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M10 46V18c8-4 15-4 22 2 7-6 14-6 22-2v28c-8-4-15-4-22 2-7-6-14-6-22-2z" fill="#FFFFFF"/><path d="M32 20v28"/><path d="M48 8v8M44 12h8" stroke="#B8430B"/></svg>',
  sabqi: '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" fill="none" stroke="#173D32" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><circle cx="32" cy="32" r="22"/><path d="M21 33l8 8 15-17"/></svg>',
  manzil: '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" fill="none" stroke="#173D32" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M42 10a22 22 0 1 0 12 30A18 18 0 0 1 42 10z"/></svg>',
};
// learnt with "Teach me" today on this device (then the button says Recite)
const LEARNT = 'hz-learnt';
export const learntToday = (day, r) => { try { return (JSON.parse(localStorage.getItem(LEARNT) || '{}')[day] ?? []).includes(`${r.s1}:${r.a1}`); } catch { return false; } };
export function markLearnt(day, r) { try { const x = JSON.parse(localStorage.getItem(LEARNT) || '{}'); localStorage.setItem(LEARNT, JSON.stringify({ [day]: [...(x[day] ?? []), `${r.s1}:${r.a1}`] })); } catch { /* private mode */ } }

function stateOf(p, data) {
  if (p.done) return { done: true, word: data.young ? p.mark?.word || 'Ready' : 'Done', stars: p.mark?.stars ?? 2 };
  if (p.verdict === 'repeat') return { again: true, word: data.young ? p.mark?.word || 'Nearly' : 'Not yet: try again', stars: p.mark?.stars ?? 0 };
  return {};
}
function stripTile(data) {
  const t = el('div', 'hz-maptile');
  t.append(el('b', null, data.young ? data.juz.title : `${data.juz.title}: ${data.juz.confirmed} of ${data.juz.ayahs} ayahs confirmed`));
  const s = el('div', 'hz-strip'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `Your map of ${data.juz.title}, page by page`);
  for (const st of data.juz.strip) s.append(el('i', st));
  t.append(s);
  return t;
}
function stops(data, holder) {
  if (data.placement) { holder.append(el('p', 'hz-note', `${data.halqa.ustadh} will hear you read first. Then your hifz starts here.`)); return true; }
  if (data.paused) { holder.append(el('p', 'hz-note', 'Your hifz is paused for now.')); return true; }
  return false;
}

// the card on the home screen (Levels 3–4 layout, and the My Hifz section)
export function renderTodayCard(root, data, { surahs, onOpen }) {
  root.replaceChildren();
  const card = el('section', 'hz hz-today'); card.setAttribute('aria-labelledby', 'hz-today-h');
  const h = el('div', 'hz-today-h');
  const h2 = el('h2', null, "Today's hifz"); h2.id = 'hz-today-h';
  h.append(h2, el('span', null, `Halqa of ${data.halqa.ustadh}${data.juz ? ` · Juz ${data.juz.juz}` : ''}`));
  card.append(h);
  if (stops(data, card)) { root.append(card); return; }
  const grid = el('div', 'hz-parts');
  if (data.dohr || data.planPaused) {
    const d = el('div', 'hz-part');
    d.append(el('span', 'k', '1 · New'), el('span', 'r', 'Paused for now'), el('span', 's', data.dohr ? `Revise your old ones well first. ${data.halqa.ustadh} will start new lessons again.` : `${data.halqa.ustadh} has paused new lessons.`));
    grid.append(d);
  }
  for (const p of data.parts) {
    const info = PART_INFO[p.part], st = stateOf(p, data);
    const d = el('div', `hz-part p-${p.part}${st.done ? ' done' : ''}`);
    d.append(el('span', 'k', `${info.n} · ${data.young ? info.kid : info.title}`), el('span', 'r', rangeLabel(p, surahs)));
    if (!data.young && p.lines) d.append(el('span', 's', `${p.lines} line${p.lines === 1 ? '' : 's'}${p.halved ? ' · a shorter lesson today' : ''}`));
    if (st.done) {
      const ok = el('div', 'hz-done');
      if (data.young) { ok.append(el('span', 'hz-stars', starText(st.stars)), document.createTextNode(` ${st.word}`)); }
      else ok.textContent = p.part === 'sabaq' ? `Done · ${st.word === 'Done' ? `waiting for ${data.halqa.ustadh}` : st.word}` : 'Done';
      d.append(ok);
    } else if (p.part === 'sabaq' && !st.again && !learntToday(data.day, p)) {
      const b = btn('hz-btn accent', 'Learn it'); b.addEventListener('click', () => onOpen(p, 'learn'));
      const r = btn('hz-btn link', 'I know it: recite'); r.addEventListener('click', () => onOpen(p, 'recite'));
      d.append(b, r);
    } else {
      if (st.again) { const a = el('div', 'hz-done again'); if (data.young) a.append(el('span', 'hz-stars', starText(st.stars)), document.createTextNode(` ${st.word}`)); else a.textContent = st.word; d.append(a); }
      const b = btn('hz-btn primary', st.again ? 'Try again' : 'Recite'); b.addEventListener('click', () => onOpen(p, 'recite'));
      d.append(b);
    }
    grid.append(d);
  }
  if (!data.parts.length && !data.dohr) grid.append(el('p', 'hz-muted', 'Nothing to recite today.'));
  card.append(grid);
  if (data.notes?.length) { const n = el('p', 'hz-note'); n.append(el('b', null, `${data.halqa.ustadh} left you a note: `), document.createTextNode(data.notes[0].text)); card.append(n); }
  const f = el('div', 'hz-today-f');
  f.append(el('span', null, `Read your week to ${data.halqa.ustadh} in class.`));
  if (data.week) f.append(el('span', null, data.young ? '●'.repeat(Math.min(7, data.week.days)) + '○'.repeat(Math.max(0, data.week.of - data.week.days)) : `${data.week.days} of ${data.week.of} days this week`));
  card.append(f);
  if (data.juz) card.append(stripTile(data));
  root.append(card);
}

// the My Hifz screen: big cards, one tap each (Levels 1–2 picture home)
export function renderBig(root, data, { surahs, onOpen, first }) {
  root.replaceChildren();
  const wrap = el('div', 'hz hz-big');
  if (stops(data, wrap)) { root.append(wrap); return; }
  const n = data.parts.length + (data.dohr ? 0 : 0);
  wrap.append(el('p', 'hz-hello', n === 3 ? `Three little steps today, ${first}!` : `Your hifz today, ${first}!`));
  if (data.dohr || data.planPaused) wrap.append(el('p', 'hz-note', `No new lesson today. Say your old ones beautifully for ${data.halqa.ustadh}.`));
  for (const p of data.parts) {
    const info = PART_INFO[p.part], st = stateOf(p, data);
    const b = btn(`hz-bigpart p-${p.part}${st.done ? ' done' : ''}`);
    b.insertAdjacentHTML('afterbegin', st.done ? ICON.sabqi : ICON[p.part]);
    const t = el('span');
    t.append(el('span', 'k', `${info.n} · ${info.kid}`), el('span', 'r', rangeLabel(p, surahs)));
    if (st.done || st.again) { const w = el('span', 'w'); w.append(el('span', 'hz-stars', starText(st.stars)), document.createTextNode(data.young ? '' : ` ${st.word}`)); t.append(w); }
    b.append(t);
    const step = p.part === 'sabaq' && !st.again && !st.done && !learntToday(data.day, p) ? 'learn' : 'recite';
    b.setAttribute('aria-label', `${info.kid}: ${rangeLabel(p, surahs)}${st.done ? ', done' : step === 'learn' ? ', learn it' : ', recite'}`);
    b.addEventListener('click', () => onOpen(p, step));
    wrap.append(b);
  }
  const ard = el('div', 'hz-ard');
  ard.innerHTML = '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11 12 4l8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/></svg>';
  const tx = el('span'); tx.append(document.createTextNode('In class you read your week to '), el('b', null, `${data.halqa.ustadh}!`));
  ard.append(tx);
  wrap.append(ard);
  if (data.juz) wrap.append(stripTile(data));
  root.append(wrap);
}
