// Today's hifz on the children's home (the Hifz Halqa section) and the Hifz Halqa screen (big cards, Levels 1–2 style).
// Shown only to a child in a halqa: the three parts from GET /api/hifz/me/today, each opened in one tap
// (onOpen(part, step)), and a small map tile. Children under 10 see stars and Ready / Nearly / Not yet, no numbers.
// In a Sheikh halqa (data.listener 'sheikh') the Sheikh hears and confirms the new lesson, and the juz exam is taken
// with him from here (onExam(exam)); its certificate still comes from the Ustadh's signature.
import { PART_INFO, rangeLabel, starText } from './today.mjs';
import { earLine } from './join.mjs';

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
// the juz exam, in a Sheikh halqa: one block under the parts (or the My Hifz screen)
export function examBlock(data, { surahs, onExam, big = false }) {
  const ex = data.exam;
  if (!ex) return null;
  const d = el('div', `hz-exam-card${big ? ' big' : ''}`);
  d.append(el('span', 'k', `${ex.title} exam`));
  if (ex.state === 'ready') {
    d.append(el('span', 'r', data.examGate ? `You hold all of Juz ${ex.juz}. Pass its exam with the Sheikh, then Juz ${nextJuz(ex.juz)} begins.` : `You hold all of Juz ${ex.juz}. Take its exam with the Sheikh: three questions, from memory.`));
    const b = btn('hz-btn primary', 'Start the exam'); b.addEventListener('click', () => onExam(ex)); d.append(b);
  } else if (ex.state === 'open' && ex.q) {
    d.append(el('span', 'r', `Question ${ex.q.q} of ${ex.of}: begin from ${surahs?.[ex.q.s1 - 1]?.en ?? `Surah ${ex.q.s1}`}, ayah ${ex.q.a1}, and carry on from memory.`));
    const b = btn('hz-btn primary', `Recite question ${ex.q.q}`); b.addEventListener('click', () => onExam(ex)); d.append(b);
  } else if (ex.state === 'passed') {
    d.classList.add('done');
    d.append(el('span', 'r', 'Passed with the Sheikh. Your certificate comes when your Ustadh signs it.'));
  } else if (ex.state === 'notyet') {
    d.append(el('span', 'r', `Not yet. Revise the pages on your list. You can take the exam again in ${ex.wait} day${ex.wait === 1 ? '' : 's'}.`));
  } else if (ex.state === 'booked') {
    d.append(el('span', 'r', `Your Ustadh will hold this exam with you.`));
  }
  return d;
}
const nextJuz = (j) => (j === 30 ? 29 : j === 29 ? 28 : j === 28 ? 1 : j + 1);
const sheikhHears = (data) => data.listener === 'sheikh';
function stops(data, holder) {
  if (data.placement) { holder.append(el('p', 'hz-note', `Your Ustadh will hear you read first. Then your hifz starts here.`)); return true; }
  if (data.paused) { holder.append(el('p', 'hz-note', 'Your hifz is paused for now.')); return true; }
  return false;
}

// "You're in!": once, the first time the home opens after the request was approved (onSeen marks it seen)
export function welcomeBlock(data, onSeen, { big = false } = {}) {
  if (!data.welcome) return null;
  const w = el('div', `hz-welcome${big ? ' big' : ''}`);
  w.append(el('p', 'hz-welcome-h', "You're in!"), el('p', null, `Your class: ${data.welcome.section}.`),
    el('p', null, data.welcome.startJuz ? `You start at Juz ${data.welcome.startJuz}.` : 'You hold it all: your revision starts now.'));
  const b = btn('hz-btn primary', "Let's begin"); b.addEventListener('click', () => onSeen?.());
  w.append(b);
  return w;
}

// the card on the home screen (Levels 3–4 layout, and the Hifz Halqa section)
export function renderTodayCard(root, data, { surahs, onOpen, onExam = () => {}, onSeen, call }) {
  root.replaceChildren();
  const card = el('section', 'hz hz-today'); card.setAttribute('aria-labelledby', 'hz-today-h');
  const h = el('div', 'hz-today-h');
  const h2 = el('h2', null, "Today's hifz"); h2.id = 'hz-today-h';
  h.append(h2, el('span', null, `${data.halqa.name}${data.juz ? ` · Juz ${data.juz.juz}` : ''}`));
  card.append(h);
  const wb = welcomeBlock(data, onSeen);
  if (wb) card.append(wb);
  if (stops(data, card)) { root.append(card); return; }
  const grid = el('div', 'hz-parts');
  if (data.examGate && !data.dohr && !data.planPaused) {
    const d = el('div', 'hz-part');
    d.append(el('span', 'k', '1 · New'), el('span', 'r', 'Waiting for your exam'), el('span', 's', `New lessons begin again when you pass the Juz ${data.examGate} exam.`));
    grid.append(d);
  }
  if (data.dohr || data.planPaused) {
    const d = el('div', 'hz-part');
    d.append(el('span', 'k', '1 · New'), el('span', 'r', 'Paused for now'), el('span', 's', data.dohr ? `Revise your old ones well first. Your Ustadh will start new lessons again.` : `Your Ustadh has paused new lessons.`));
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
      else ok.textContent = p.part === 'sabaq' ? (p.verdict === 'confirmed' ? (sheikhHears(data) ? 'Done · the Sheikh heard it' : 'Done · confirmed') : `Done · waiting for your Ustadh`) : 'Done';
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
  const eb = examBlock(data, { surahs, onExam });
  if (eb) card.append(eb);
  if (data.notes?.length) { const n = el('p', 'hz-note'); n.append(el('b', null, 'Your Ustadh left you a note: '), document.createTextNode(data.notes[0].text)); card.append(n); }
  const f = el('div', 'hz-today-f');
  f.append(el('span', null, sheikhHears(data) ? `The Sheikh hears you each day. Your Ustadh looks over your week.` : `Read your week to your Ustadh in class.`));
  if (data.week) f.append(el('span', null, data.young ? '●'.repeat(Math.min(7, data.week.days)) + '○'.repeat(Math.max(0, data.week.of - data.week.days)) : `${data.week.days} of ${data.week.of} days this week`));
  card.append(f);
  if (data.juz) card.append(stripTile(data));
  if (call) card.append(earLine(data.ear, { call, kid: true, onChanged: (k) => { data.ear = k; } }));
  root.append(card);
}

// the My Hifz screen: big cards, one tap each (Levels 1–2 picture home)
export function renderBig(root, data, { surahs, onOpen, first, onExam = () => {}, onSeen, call }) {
  root.replaceChildren();
  const wrap = el('div', 'hz hz-big');
  const wb = welcomeBlock(data, onSeen, { big: true });
  if (wb) wrap.append(wb);
  if (stops(data, wrap)) { root.append(wrap); return; }
  const n = data.parts.length + (data.dohr ? 0 : 0);
  wrap.append(el('p', 'hz-hello', n === 3 ? `Three little steps today, ${first}!` : `Your hifz today, ${first}!`));
  if (data.dohr || data.planPaused) wrap.append(el('p', 'hz-note', `No new lesson today. Say your old ones beautifully for ${sheikhHears(data) ? 'the Sheikh' : 'your Ustadh'}.`));
  else if (data.examGate) wrap.append(el('p', 'hz-note', `Your new lessons wait for your Juz ${data.examGate} exam.`));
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
  const tx = el('span');
  if (sheikhHears(data)) tx.append(document.createTextNode('The Sheikh listens to you every day. '), el('b', null, 'Your Ustadh'), document.createTextNode(' looks over your week.'));
  else tx.append(document.createTextNode('In class you read your week to '), el('b', null, 'your Ustadh!'));
  ard.append(tx);
  const eb = examBlock(data, { surahs, onExam, big: true });
  if (eb) wrap.append(eb);
  wrap.append(ard);
  if (data.juz) wrap.append(stripTile(data));
  if (call) wrap.append(earLine(data.ear, { call, kid: true, onChanged: (k) => { data.ear = k; } }));
  root.append(wrap);
}
