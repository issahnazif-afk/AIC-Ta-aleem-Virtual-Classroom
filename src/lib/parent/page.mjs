// The parent page (/parent/#k=…): one child's week, read only, opened with the private link the teacher sends.
// Data: apps-script/Code.gs parent-view. Numbers: src/lib/teach/stats.mjs (the same as the teacher's page, for one
// child, never compared with classmates). Links a parent has opened are kept on this device, so the page opens
// again without the link, and a family with two children switches between them.
import { studentWeek, weekOf, dayKey, ACT_NAMES } from '../teach/stats.mjs';
import { sampleClass } from '../teach/sample.mjs';
import { store } from '../client.mjs';
import { LETTERS, letterAudioUrl, hasLetterRecording } from '../alifba.mjs';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DOW_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const fmtDay = (d) => new Date(d).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
const fmtWhen = (t) => new Date(t).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' });
const fmtLong = (t) => new Date(t).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' });
const first = (name) => String(name || '').trim().split(/\s+/)[0];

const KIDS = 'parent-links';          // [{ link, name, className }] opened on this device
let URL_ = '', period = 'recent', data = null, current = '';
const OFFLINE = 'Ta’aleem could not be reached. Check the internet connection and try again.';
const ERRORS = {
  'parent-link': 'This link is not complete. Open it again from the teacher’s message, or ask the teacher to send it again.',
  'parent-link-old': 'This link has ended. Ask your child’s teacher for a new one.',
  'parent-link-off': 'This link has been turned off or replaced. Ask your child’s teacher for the new link.',
};

// what the Sheikh's mistake categories mean for practice at home
const TIPS = [
  [/forgot|prompt/i, 'Revise the passage together: you read an ayah, your child reads it back, then try it from memory.'],
  [/wrong word/i, 'Listen to the passage with the reciter once before reciting, following each word with a finger.'],
  [/hint/i, 'Recite slowly together, a few words at a time, before trying alone.'],
  [/unclear|mumbl/i, 'Ask your child to recite a little louder and slower, so each letter is clear.'],
  [/went back|repeat/i, 'Short, steady practice helps: one ayah at a time until it flows.'],
  [/looked away|look/i, 'Find a quiet place without a screen nearby during recitation.'],
];

const kids = () => store.get(KIDS, []);
function remember(link, s, className) {
  const list = kids().filter((k) => k.link !== link && k.name !== s.name);
  store.set(KIDS, [{ link, name: s.name, className }, ...list].slice(0, 8));
}

export function boot() {
  URL_ = document.body.dataset.logUrl || '';
  $('theme').onclick = () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    store.set('parent-theme', root.dataset.theme);
  };
  document.querySelectorAll('[data-w]').forEach((b) => b.addEventListener('click', () => { period = b.dataset.w === 'recent' ? 'recent' : Number(b.dataset.w); render(); }));
  $('kid-pick').onchange = (e) => open(e.target.value);
  $('forget').onclick = () => {
    if (!confirm(`Remove ${data ? first(data.student.name) : 'this child'} from this device? You can open the teacher’s link again at any time.`)) return;
    store.set(KIDS, kids().filter((k) => k.link !== current));
    const next = kids()[0];
    if (next) open(next.link); else { data = null; current = ''; message('Removed from this device. Open the link from your child’s teacher to see their week again.'); }
  };
  $('print').onclick = () => window.print();
  window.addEventListener('hashchange', start);
  start();
}

function start() {
  const k = new URLSearchParams(location.hash.slice(1)).get('k');
  if (k) {
    // keep the link out of the address bar (and the browser history) once it is read
    history.replaceState(null, '', location.pathname + location.search);
    return open(k);
  }
  const last = kids()[0];
  if (last) return open(last.link);
  if (!URL_) return open('example');
  message('Open the private link your child’s teacher sent you to see your child’s week on Ta’aleem.', true);
}

function message(text, help = false) {
  $('p-body').hidden = true;
  $('p-msg').hidden = false;
  $('p-msg').textContent = text;
  $('p-help').hidden = !help;
  fillKids();
}

async function open(link) {
  current = link;
  $('p-msg').hidden = false; $('p-msg').textContent = 'Loading…'; $('p-help').hidden = true;
  let r;
  if (link === 'example' || !URL_) r = example();
  else {
    try {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
      const res = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'parent-view', link }), signal: ctl.signal, redirect: 'follow' });
      clearTimeout(t);
      r = await res.json();
    } catch { return message(OFFLINE); }
  }
  if (!r.ok) {
    if (r.error && r.error !== 'parent-link') store.set(KIDS, kids().filter((k) => k.link !== link));
    return message(ERRORS[r.error] ?? 'That did not work. Please try again later.');
  }
  data = r;
  if (!r.example) remember(link, r.student, r.className);
  $('p-msg').hidden = true; $('p-body').hidden = false;
  $('example').hidden = !r.example;
  fillKids();
  render();
}

function fillKids() {
  const list = kids(), pick = $('kid-pick');
  pick.replaceChildren();
  for (const k of list) { const o = el('option', null, first(k.name)); o.value = k.link; pick.append(o); }
  pick.value = current;
  pick.hidden = list.length < 2;
  $('forget').hidden = !data || !!data.example;
}

// a made-up child for a copy of the site with no class server
function example() {
  const c = sampleClass('LEVEL-2'), s = c.students[0], u = s.username;
  const only = (xs) => xs.filter((x) => x.u === u);
  return { ok: true, example: true, className: c.className, expires: new Date(Date.now() + 120 * 864e5).toISOString(), student: s, sessions: only(c.sessions), games: only(c.games), acts: only(c.acts), stars: only(c.stars).map((x) => ({ ...x, by: 'Ustadha Aminah' })) };
}

function render() {
  if (!data) return;
  document.querySelectorAll('[data-w]').forEach((b) => b.setAttribute('aria-pressed', String(String(b.dataset.w) === String(period))));
  const s = data.student, name = first(s.name);
  const days = weekOf(period), keys = days.map(dayKey);
  const w = studentWeek(s, data, keys);
  const thisWeek = period === 0, span = period === 'recent' ? ' in the last 7 days' : '';
  document.title = `${name}’s week | Ta’aleem`;
  $('p-kicker').textContent = data.className;
  $('p-title').textContent = period === 'recent' ? `${name}’s last 7 days` : `${name}’s week`;
  $('p-range').textContent = `${fmtDay(days[0])} to ${fmtDay(days[6])}`;
  $('p-until').textContent = fmtLong(data.expires);

  // one plain sentence first
  const lead = $('p-lead');
  if (w.daysOn >= 5) lead.textContent = `${name} learned on ${w.daysOn} of ${span ? 'the last 7 days' : '7 days'}${thisWeek ? ' so far' : ''}. Masha’Allah, keep it up together.`;
  else if (w.daysOn > 0) lead.textContent = `${name} learned on ${w.daysOn} ${w.daysOn === 1 ? 'day' : 'days'}${span}${thisWeek ? ' so far this week' : ''}. A short session every day, even ten minutes after Maghrib, makes a big difference.`;
  else lead.textContent = thisWeek ? `${name} has not opened Ta’aleem yet this week. Ten minutes together after Maghrib is a good start.` : `${name} did not use Ta’aleem ${span ? 'in the last 7 days' : 'that week'}.`;

  // the seven days
  const strip = $('p-days'), today = dayKey(new Date());
  strip.replaceChildren();
  days.forEach((d, i) => {
    const on = w.days[i], future = keys[i] > today;
    const c = el('div', 'pd' + (on ? ' on' : '') + (keys[i] === today ? ' today' : '') + (future ? ' future' : ''));
    c.append(el('i', null, on ? '✓' : ''), el('span', null, DOW[(d.getDay() + 6) % 7]));
    c.title = `${DOW_LONG[(d.getDay() + 6) % 7]}: ${future ? 'still to come' : on ? 'learned' : 'no learning'}`;
    strip.append(c);
  });

  const kpi = (value, label, note) => { const k = el('div', 'kpi'); k.append(el('b', null, String(value)), el('span', null, label)); if (note) k.append(el('em', null, note)); return k; };
  $('p-kpis').replaceChildren(
    kpi(w.ayahs, 'ayahs read'),
    kpi(w.recits.length, w.recits.length === 1 ? 'recitation to the Sheikh' : 'recitations to the Sheikh', w.recitPct != null ? `${w.recitPct}% of words right first time` : ''),
    kpi(w.games.length, w.games.length === 1 ? 'game played' : 'games played', w.gamePct != null ? `${w.gamePct}% right` : ''),
    kpi(w.stars, w.stars === 1 ? 'class star' : 'class stars', w.stars ? 'from the teacher' : ''),
    kpi(s.streak || 0, 'day streak'),
    kpi(s.ayahsEver || 0, 'ayahs read ever'),
  );

  renderPractise(w, name);
  renderTeacher(w, name);
  renderLists(w);
}

function renderPractise(w, name) {
  const box = $('p-practise');
  box.replaceChildren();
  const letters = w.practise.map((x) => LETTERS.find((l) => l.letter === x)).filter(Boolean);
  if (letters.length) {
    box.append(el('p', 'sub', `Letters ${name} mixed up in games. Say each one together, and tap to hear it.`));
    const row = el('div', 'letters');
    const audio = new Audio();
    for (const l of letters.slice(0, 8)) {
      const b = el('button', 'letter pl-letter', l.letter);
      b.type = 'button';
      b.append(el('small', null, l.latin));
      b.setAttribute('aria-label', `${l.latin}: play its sound`);
      b.onclick = () => { audio.src = letterAudioUrl(`n-${l.file}`); audio.play().catch(() => {}); };
      hasLetterRecording(`n-${l.file}`).then((ok) => { if (!ok) { b.disabled = true; b.setAttribute('aria-label', l.latin); } });
      row.append(b);
    }
    box.append(row);
  }
  // the Sheikh's mistake categories, turned into one or two tips
  const seen = {};
  for (const r of w.allRecits.slice(0, 6)) for (const part of String(r.top || '').split(';')) {
    const m = /^\s*(.+?)\s*×\s*(\d+)\s*$/.exec(part);
    if (m) seen[m[1]] = (seen[m[1]] ?? 0) + Number(m[2]);
  }
  const tips = [];
  for (const [cat] of Object.entries(seen).sort((a, b) => b[1] - a[1])) {
    const t = TIPS.find(([re]) => re.test(cat));
    if (t && !tips.includes(t[1])) tips.push(t[1]);
  }
  const last = w.allRecits[0];
  if (last?.label) tips.unshift(`${name} last recited ${last.label}${last.pct != null ? ` (${last.pct}% right first time)` : ''}. Ask ${name} to recite it to you.`);
  if (tips.length) {
    box.append(el('p', 'sub', 'With the Quran'));
    const ul = el('ul', 'tips');
    for (const t of tips.slice(0, 3)) ul.append(el('li', null, t));
    box.append(ul);
  }
  if (!box.children.length) box.append(el('p', 'empty', `Nothing special to practise right now. Ask ${name} to show you what they learned on Ta’aleem.`));
}

function renderTeacher(w, name) {
  const box = $('p-teacher');
  box.replaceChildren();
  const stars = w.allStars.slice().sort((a, b) => b.at - a.at);
  if (!stars.length) { box.append(el('p', 'empty', `No class stars yet in the last five weeks. The teacher gives them in class for good recitation, answers and adab.`)); return; }
  const ul = el('ul', 'list');
  for (const x of stars.slice(0, 8)) {
    const li = el('li'), what = el('div', 'what', `${'★'.repeat(Math.min(5, x.stars || 1))} ${x.why || 'Class star'}`);
    if (x.by) what.append(el('small', null, `from ${x.by}`));
    li.append(el('span', 'when', fmtWhen(x.at)), what);
    ul.append(li);
  }
  box.append(ul);
}

function renderLists(w) {
  const rl = $('p-recits');
  rl.replaceChildren();
  for (const x of w.allRecits.slice(0, 6)) {
    const li = el('li'), what = el('div', 'what', `${x.mode === 'hifz' ? 'Hifz test · ' : ''}${x.label || 'Recitation'}`);
    if (x.grade) what.append(el('small', null, x.grade));
    li.append(el('span', 'when', fmtWhen(x.at)), what, el('span', 'score', x.pct != null ? `${x.pct}%` : ''));
    rl.append(li);
  }
  if (!rl.children.length) rl.append(el('li', 'empty', 'No recitations to the Sheikh in the last five weeks.'));

  const gl = $('p-games');
  gl.replaceChildren();
  for (const g of w.allGames.slice(0, 6)) {
    const li = el('li'), what = el('div', 'what', g.game);
    const notes = [g.lesson, g.known != null ? `${g.known} of 28 letters known` : ''].filter(Boolean).join(' · ');
    if (notes) what.append(el('small', null, notes));
    li.append(el('span', 'when', fmtWhen(g.at)), what, el('span', 'score', g.accuracy != null ? `${g.accuracy}%` : ''));
    gl.append(li);
  }
  if (!gl.children.length) gl.append(el('li', 'empty', 'No games in the last five weeks.'));

  const mix = $('p-mix');
  mix.replaceChildren();
  for (const [k, n] of Object.entries(w.mix).sort((a, b) => b[1] - a[1])) mix.append(el('span', 'chip', `${ACT_NAMES[k] ?? k} ×${n}`));
  $('p-mix-sec').hidden = !mix.children.length;
  const badges = $('p-badges');
  badges.replaceChildren();
  for (const b of String(data.student.badgeNames || '').split(',').map((t) => t.trim()).filter(Boolean)) badges.append(el('span', 'chip gold', b));
  $('p-badges-sec').hidden = !badges.children.length;
}
