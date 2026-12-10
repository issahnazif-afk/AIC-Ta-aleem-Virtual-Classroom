// The teacher page (/teach/): sign-in, Class progress (the dashboard and one student's page) and Teach in class.
import * as api from './api.mjs';
import { classWeek, studentWeek, weekOf, dayKey, ACT_NAMES } from './stats.mjs';
import { openTool } from './classmode.mjs';
import { store } from '../client.mjs';
import { LETTERS } from '../alifba.mjs';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const fmtDay = (d) => new Date(d).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
const fmtWhen = (t) => new Date(t).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' });
const first = (name) => String(name || '').trim().split(/\s+/)[0];
function ago(t) {
  if (!t) return 'not yet';
  const days = Math.floor((Date.now() - t) / 864e5);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}
const STAR_REASONS = ['Beautiful recitation', 'Great answer', 'Good adab', 'Helping others', 'Hard work', 'Memorised well'];

let data = null, period = store.get('teach-period', 'recent'), sortBy = 'name', sortDir = 1, find = '';

export function boot() {
  const body = document.body;
  api.configure(body.dataset.logUrl);
  $('theme').onclick = () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    store.set('teach-theme', root.dataset.theme);
  };
  $('signout').onclick = () => { api.signOut(); data = null; show('signin'); };
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => tab(b.dataset.tab)));
  document.querySelectorAll('[data-w]').forEach((b) => b.addEventListener('click', () => { period = b.dataset.w === 'recent' ? 'recent' : Number(b.dataset.w); store.set('teach-period', period); render(); }));
  document.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.sort;
    if (sortBy === k) sortDir = -sortDir; else { sortBy = k; sortDir = k === 'name' ? 1 : -1; }
    renderRoster();
  }));
  $('find').addEventListener('input', (e) => { find = e.target.value.trim().toLowerCase(); renderRoster(); });
  $('refresh').onclick = () => load();
  $('print').onclick = () => window.print();
  $('csv').onclick = downloadCsv;
  $('cls-pick').onchange = (e) => { api.switchClass(e.target.value); load(); };
  $('sd-close').onclick = () => $('student').close();
  $('student').addEventListener('click', (e) => { if (e.target === $('student')) $('student').close(); });
  document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => openTool(b.dataset.tool, { data, reciters: JSON.parse(body.dataset.reciters || '[]'), reciter: body.dataset.defaultReciter, surahs: JSON.parse(body.dataset.surahs || '[]'), api, onStars: () => load(true) })));
  $('signin').addEventListener('submit', signIn);
  window.addEventListener('hashchange', route);
  if (route()) { if (api.me()) load(); return; }
  if (api.me()) { show('app'); tab(store.get('teach-tab', 'progress')); load(); }
  else if (store.get('hifz-staff', null)) { show('halqa'); tab('halqa'); }
  else show('signin');
}

// ── Hifz Halqa: the Halqa tab works with the class sign-in or on its own (a staff sign-in); #exam=<id> is the exam panel
let halqaTab = null;
function route() {
  const m = /^#exam=([A-Za-z0-9-]+)$/.exec(location.hash);
  document.querySelector('.tc-top').hidden = !!m;
  $('v-exam').hidden = !m;
  if (m && store.get('hifz-staff', null)) {
    for (const v of ['v-signin', 'v-progress', 'v-class', 'v-halqa']) $(v).hidden = true;
    import('../hifz/exam-panel.mjs').then(({ mountExamPanel }) => {
      const box = $('v-exam'); box.replaceChildren(); box.className = '';
      mountExamPanel(box, { id: m[1], token: store.get('hifz-staff', null)?.token, surahs: JSON.parse(document.body.dataset.surahs || '[]'), onClose: () => { location.hash = 'halqa'; } });
    });
    return true;
  }
  if (m || location.hash === '#halqa') { show(api.me() ? 'app' : 'halqa'); tab('halqa'); return true; }
  return false;
}

function show(which) {
  const app = which === 'app', halqa = which === 'halqa';   // halqa: signed in as staff only
  $('v-signin').hidden = app || halqa;
  $('tabs').hidden = !(app || halqa); $('who').hidden = !app;
  document.querySelectorAll('[data-tab="progress"], [data-tab="class"]').forEach((b) => { b.hidden = !app; });
  if (!app) { $('v-progress').hidden = true; $('v-class').hidden = true; }
  if (!app && !halqa) { $('v-halqa').hidden = true; fillSignin(); }
}
function tab(t) {
  store.set('teach-tab', t);
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === t)));
  $('v-progress').hidden = t !== 'progress';
  $('v-class').hidden = t !== 'class';
  $('v-halqa').hidden = t !== 'halqa';
  if (t === 'halqa') {
    if (halqaTab) halqaTab.refresh();
    else import('../hifz/teach.mjs').then(({ mountHalqaTab }) => { halqaTab = mountHalqaTab($('v-halqa'), { logUrl: document.body.dataset.logUrl, surahs: JSON.parse(document.body.dataset.surahs || '[]') }); });
  }
}

async function fillSignin() {
  const sel = $('si-class');
  sel.replaceChildren(el('option', null, 'Loading classes…'));
  const r = await api.listClasses();
  sel.replaceChildren();
  if (!r.ok) { $('si-msg').className = 'tc-msg err'; $('si-msg').textContent = r.message; return; }
  for (const c of r.classes) { const o = el('option', null, c.name); o.value = c.code; sel.append(o); }
  const last = store.get('teach-last-class', '');
  if (last) sel.value = last;
  $('si-name').value = store.get('teach-name', '');
  if (api.isDemo()) { $('si-help').textContent = 'This copy of the site is not connected to the class server: any password opens an example class.'; }
}
async function signIn(e) {
  e.preventDefault();
  const msg = $('si-msg'), btn = $('si-go');
  btn.disabled = true; msg.className = 'tc-msg'; msg.textContent = 'Checking…';
  const name = $('si-name').value.trim();
  const r = await api.login({ classCode: $('si-class').value, password: $('si-pass').value, name });
  btn.disabled = false; $('si-pass').value = '';
  if (!r.ok) { msg.className = 'tc-msg err'; msg.textContent = r.message; return; }
  store.set('teach-last-class', $('si-class').value); store.set('teach-name', name);
  msg.textContent = '';
  show('app'); tab('progress'); load();
}

async function load(quiet = false) {
  if (!quiet) { $('d-msg').hidden = false; $('d-msg').className = 'tc-msg'; $('d-msg').textContent = 'Loading your class…'; }
  const r = await api.loadClass();
  if (!r.ok) {
    if (r.error === 'teacher-signed-out') { show('signin'); $('si-msg').className = 'tc-msg err'; $('si-msg').textContent = r.message ?? 'Please sign in again.'; return; }
    $('d-msg').hidden = false; $('d-msg').className = 'tc-msg err'; $('d-msg').textContent = r.message; return;
  }
  data = r;
  $('d-msg').hidden = true; $('d-body').hidden = false;
  $('example').hidden = !r.example;
  const pick = $('cls-pick');
  pick.replaceChildren();
  for (const c of r.classes ?? []) { const o = el('option', null, c.name); o.value = c.code; pick.append(o); }
  pick.value = r.classCode; pick.disabled = (r.classes ?? []).length < 2;
  render();
}

let week = null;
function render() {
  if (!data) return;
  document.querySelectorAll('[data-w]').forEach((b) => b.setAttribute('aria-pressed', String(String(b.dataset.w) === String(period))));
  week = classWeek(data, period);
  $('d-title').textContent = data.className;
  $('d-kicker').textContent = `Class progress · ${week.n} ${week.n === 1 ? 'student' : 'students'}`;
  $('d-range').textContent = `${fmtDay(week.days[0])} to ${fmtDay(week.days[6])}`;
  renderKpis(); renderDaily(); renderNudge(); renderPractise(); renderMix(); renderRoster();
}

function kpi(value, label, note, small) {
  const k = el('div', 'kpi'), b = el('b', null, String(value));
  if (small) b.append(el('small', null, ' ' + small));
  k.append(b, el('span', null, label));
  if (note) k.append(el('em', null, note));
  return k;
}
function renderKpis() {
  const w = week;
  $('kpis').replaceChildren(
    kpi(w.activeN, 'students active', w.n ? `${Math.round((w.activeN / w.n) * 100)}% of the class` : '', `of ${w.n}`),
    kpi(w.ayahs, 'ayahs read'),
    kpi(w.recitations, 'recitations to the Sheikh', w.recitPct != null ? `${w.recitPct}% of words right first time` : ''),
    kpi(w.games, 'games played', w.gamePct != null ? `${w.gamePct}% accuracy` : ''),
    kpi(w.minutes, 'minutes of recitation and games'),
    kpi(w.stars, 'class stars given'),
  );
}
function renderDaily() {
  const box = $('daily'), max = Math.max(1, week.n), today = dayKey(new Date());
  box.replaceChildren();
  week.days.forEach((d, i) => {
    const v = week.daily[i], col = el('div', 'dbar' + (week.keys[i] === today ? ' today' : ''));
    const bar = el('div', 'col'), fill = el('i');
    fill.style.height = `${Math.round((v / max) * 100)}%`;
    bar.append(fill);
    col.title = `${d.toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' })}: ${v} of ${week.n} students active`;
    col.append(el('span', 'v', String(v)), bar, el('span', 'd', DOW[(d.getDay() + 6) % 7]));
    box.append(col);
  });
}
function renderNudge() {
  const ul = $('nudge');
  ul.replaceChildren();
  if (!week.nudge.length) { ul.append(el('li', 'empty', 'Everyone has been active, and no one is struggling. Masha’Allah.')); return; }
  for (const r of week.nudge) {
    const li = el('li'), b = el('button');
    b.type = 'button';
    const why = el('span', 'why');
    for (const f of r.flags) why.append(el('span', 'chip warn', f.text));
    b.append(el('b', null, r.s.name), why);
    b.onclick = () => openStudent(r.s.username);
    li.append(b); ul.append(li);
  }
}
function renderPractise() {
  const box = $('practise');
  box.replaceChildren();
  const letters = week.practise.filter(([x]) => LETTERS.some((l) => l.letter === x));
  const other = week.practise.filter(([x]) => !LETTERS.some((l) => l.letter === x));
  if (letters.length) {
    box.append(el('p', 'sub', 'Letters missed in games'));
    const row = el('div', 'letters');
    for (const [x, n] of letters.slice(0, 10)) { const c = el('div', 'letter', x); c.append(el('small', null, `×${n}`)); c.title = `${LETTERS.find((l) => l.letter === x)?.latin}: missed ${n} times`; row.append(c); }
    box.append(row);
  }
  if (other.length) {
    box.append(el('p', 'sub', 'Also missed in games'));
    const row = el('div', 'sd-row');
    for (const [x, n] of other.slice(0, 10)) row.append(el('span', 'chip', `${x} ×${n}`));
    box.append(row);
  }
  if (week.mistakes.length) {
    box.append(el('p', 'sub', 'Where the Sheikh helped most in recitation'));
    const row = el('div', 'sd-row');
    for (const [x, n] of week.mistakes) row.append(el('span', 'chip gold', `${x} ×${n}`));
    box.append(row);
  }
  if (!box.children.length) box.append(el('p', 'empty', 'Nothing to practise in this period yet.'));
}
function renderMix() {
  const box = $('mix');
  box.replaceChildren();
  if (!week.mix.length) { box.append(el('p', 'empty', 'No finished activities in this period.')); return; }
  const max = week.mix[0][1];
  for (const [k, n] of week.mix.slice(0, 8)) {
    const row = el('div', 'mrow'), tr = el('div', 'track'), f = el('i');
    f.style.width = `${Math.round((n / max) * 100)}%`; tr.append(f);
    row.append(el('span', null, ACT_NAMES[k] ?? k), tr, el('b', null, String(n)));
    row.title = `${ACT_NAMES[k] ?? k}: ${n} finished`;
    box.append(row);
  }
}

function sortKey(r) {
  switch (sortBy) {
    case 'last': return r.last || 0;
    case 'ayahs': return r.ayahs;
    case 'recits': return r.recits.length * 1000 + (r.recitPct ?? 0);
    case 'games': return r.games.length * 1000 + (r.gamePct ?? 0);
    case 'stars': return r.stars;
    case 'streak': return r.s.streak || 0;
    default: return r.s.name.toLowerCase();
  }
}
function renderRoster() {
  if (!week) return;
  document.querySelectorAll('[data-sort]').forEach((b) => { if (b.dataset.sort === sortBy) b.setAttribute('aria-sort', sortDir > 0 ? 'ascending' : 'descending'); else b.removeAttribute('aria-sort'); });
  const tb = document.querySelector('#roster tbody');
  tb.replaceChildren();
  const rows = week.rows.filter((r) => !find || r.s.name.toLowerCase().includes(find) || r.s.username.includes(find))
    .sort((a, b) => { const x = sortKey(a), y = sortKey(b); return (x < y ? -1 : x > y ? 1 : 0) * sortDir; });
  if (!rows.length) { const tr = el('tr'), td = el('td', 'empty', week.n ? 'No student matches.' : 'No students in this class yet. They join with the class password on the classroom’s Create account tab.'); td.colSpan = 8; tr.append(td); tb.append(tr); return; }
  for (const r of rows) {
    const tr = el('tr');
    const who = el('td'), w = el('div', 'who'), nb = el('button', null, r.s.name);
    nb.type = 'button';
    w.append(el('span', 'av', first(r.s.name).charAt(0).toUpperCase()), nb); who.append(w);
    const dots = el('span', 'dots');
    r.days.forEach((on, i) => { const d = el('i', on ? 'on' : ''); d.title = `${DOW[(week.days[i].getDay() + 6) % 7]}: ${on ? 'active' : 'not active'}`; dots.append(d); });
    const dd = el('td'); dd.append(dots); dd.setAttribute('aria-label', `${r.daysOn} of 7 days active`);
    const last = el('td', r.idle == null || r.idle >= 7 ? 'quiet' : '', ago(r.last));
    const n = (v, pct) => { const td = el('td', 'n', String(v)); if (pct != null) td.append(el('span', 'pct', `${pct}%`)); return td; };
    tr.append(who, dd, last, n(r.ayahs), n(r.recits.length, r.recitPct), n(r.games.length, r.gamePct), n(r.stars || '·'), n(r.s.streak || 0));
    tr.onclick = () => openStudent(r.s.username);
    tb.append(tr);
  }
}

// ── one student ─────────────────────────────────────────────
function openStudent(username) {
  const s = data.students.find((x) => x.username === username);
  if (!s) return;
  const keys = week.keys, r = studentWeek(s, data, keys);
  $('sd-av').textContent = first(s.name).charAt(0).toUpperCase();
  $('sd-name').textContent = s.name;
  $('sd-sub').textContent = `${data.className} · username ${s.username} · last active ${ago(r.last)}`;
  const box = $('sd-body');
  box.replaceChildren();

  const days = el('div', 'sd-days');
  keys.forEach((k, i) => { const d = el('div'), dot = el('i', r.days[i] ? 'on' : '', r.days[i] ? '✓' : ''); d.append(dot, el('span', null, DOW[(week.days[i].getDay() + 6) % 7])); days.append(d); });
  box.append(sec(`${fmtDay(week.days[0])} to ${fmtDay(week.days[6])}`, days));

  const stats = el('div', 'sd-stats');
  stats.append(kpi(r.ayahs, 'ayahs read'), kpi(r.recits.length, 'recitations', r.recitPct != null ? `${r.recitPct}% right first time` : ''),
    kpi(r.games.length, 'games', r.gamePct != null ? `${r.gamePct}% accuracy` : ''), kpi(s.streak || 0, 'day streak'), kpi(s.stars || 0, 'stars earned'), kpi(s.ayahsEver || 0, 'ayahs read ever'));
  box.append(stats);
  if (r.flags.length) { const f = el('div', 'sd-row'); for (const x of r.flags) f.append(el('span', 'chip warn', x.text)); box.append(f); }

  // recitations (the last five weeks)
  const rl = el('ul', 'list');
  for (const x of r.allRecits.slice(0, 8)) {
    const li = el('li'), what = el('div', 'what', `${x.mode === 'hifz' ? 'Hifz test · ' : ''}${x.label || 'Recitation'}`);
    const notes = [x.grade, x.top].filter(Boolean).join(' · ');
    if (notes) what.append(el('small', null, notes));
    if (x.review) what.append(el('small', null, x.review));
    li.append(el('span', 'when', fmtWhen(x.at)), what, el('span', 'score', x.pct != null ? `${x.pct}%` : ''));
    rl.append(li);
  }
  box.append(sec('Recitations to the Sheikh', r.allRecits.length ? rl : el('p', 'empty', 'No recitations in the last five weeks.')));

  const gl = el('ul', 'list');
  for (const g of r.allGames.slice(0, 8)) {
    const li = el('li'), what = el('div', 'what', g.game);
    const notes = [g.lesson, g.practise ? `to practise: ${g.practise}` : '', g.known != null ? `${g.known} of 28 letters known` : ''].filter(Boolean).join(' · ');
    if (notes) what.append(el('small', null, notes));
    li.append(el('span', 'when', fmtWhen(g.at)), what, el('span', 'score', g.accuracy != null ? `${g.accuracy}%` : ''));
    gl.append(li);
  }
  box.append(sec('Games', r.allGames.length ? gl : el('p', 'empty', 'No games in the last five weeks.')));

  if (Object.keys(r.mix).length) {
    const m = el('div', 'sd-row');
    for (const [k, n] of Object.entries(r.mix).sort((a, b) => b[1] - a[1])) m.append(el('span', 'chip', `${ACT_NAMES[k] ?? k} ×${n}`));
    box.append(sec('What they did in this period', m));
  }
  if (s.badgeNames) { const b = el('div', 'sd-row'); for (const x of s.badgeNames.split(',').map((t) => t.trim()).filter(Boolean)) b.append(el('span', 'chip gold', x)); box.append(sec('Badges', b)); }

  // class stars
  const st = el('div');
  const given = r.allStars.length ? `${r.allStars.reduce((n, a) => n + a.stars, 0)} class stars in the last five weeks.` : 'No class stars yet.';
  st.append(el('p', 'empty', given));
  const chips = el('div', 'sd-row');
  for (const why of STAR_REASONS) {
    const b = el('button', 'btn tc-ghost', `★ ${why}`); b.type = 'button';
    b.onclick = async () => {
      b.disabled = true;
      const res = await api.giveStars([{ username: s.username, stars: 1, why }]);
      b.textContent = res.ok ? `★ Given: ${why}` : '★ Saved on this device; will send when online';
      if (res.ok && !res.example) load(true);
    };
    chips.append(b);
  }
  st.append(chips);
  box.append(sec('Give a class star', st));

  box.append(sec('Parent link', parentLinkBox(s)));

  // password reset
  const form = el('form', 'sd-form');
  const inp = el('input', 'field'); inp.placeholder = 'Temporary password'; inp.minLength = 6; inp.required = true; inp.autocomplete = 'off';
  const go = el('button', 'btn', 'Set temporary password'); go.type = 'submit';
  const msg = el('p', 'tc-msg'); msg.setAttribute('role', 'status');
  form.append(inp, go);
  form.onsubmit = async (e) => {
    e.preventDefault();
    go.disabled = true;
    const res = await api.resetPassword(s.username, inp.value.trim());
    go.disabled = false;
    msg.className = 'tc-msg ' + (res.ok ? 'ok' : 'err');
    msg.textContent = res.ok ? `Done. ${first(s.name)} signs in once with “${inp.value.trim()}”, then it becomes their password.` : res.message;
    if (res.ok) inp.value = '';
  };
  const pw = el('div'); pw.append(el('p', 'empty', 'Forgotten password? Give them a temporary one: they sign in with it once, and it becomes their password.'), form, msg);
  box.append(sec('Password', pw));
  $('student').showModal();
}
// the family's private link to this child's week: make, copy or share, replace, turn off
function parentLinkBox(s) {
  const box = el('div', 'pl'), note = el('p', 'empty'), row = el('div', 'sd-row'), msg = el('p', 'tc-msg');
  msg.setAttribute('role', 'status');
  const name = first(s.name);
  const fmtUntil = (t) => new Date(t).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' });
  const btn = (text, cls = 'btn tc-ghost') => { const b = el('button', cls, text); b.type = 'button'; return b; };
  const say = (text, kind = '') => { msg.className = 'tc-msg ' + kind; msg.textContent = text; };
  let link = '';
  const greeting = () => `Assalamu alaykum. Here is ${name}’s private Ta’aleem page from ${data.className}. It shows what ${name} practised this week and what to practise together at home. Please keep this link private.`;

  function draw() {
    row.replaceChildren();
    if (!s.parentLink) {
      note.textContent = `Send ${name}’s family a private link to their child’s week. No account or password is needed. The link shows only ${name}, cannot change anything, and works for about four months.`;
      const make = btn('Make parent link', 'btn btn-primary');
      make.onclick = () => get(false, make);
      row.append(make);
      return;
    }
    note.textContent = `${name}’s family has a private link. It works until ${fmtUntil(s.parentLink)}.`;
    const copy = btn('Copy link'), whole = btn('Copy message for parents'), share = btn('Share…'), renew = btn('Make a new link'), off = btn('Turn off');
    copy.onclick = async () => { if (await ensure(copy)) copyText(link, 'Link copied. Paste it into a message to the family.'); };
    whole.onclick = async () => { if (await ensure(whole)) copyText(`${greeting()}\n${link}`, 'Message copied, with the link.'); };
    share.hidden = !navigator.share;
    share.onclick = async () => { if (await ensure(share)) navigator.share({ title: `${name} on Ta’aleem`, text: greeting(), url: link }).catch(() => {}); };
    renew.onclick = async () => {
      if (!confirm(`Make a new link for ${name}? The link the family has now will stop working.`)) return;
      await get(true, renew);
    };
    off.onclick = async () => {
      if (!confirm(`Turn off ${name}’s parent link? The family will no longer be able to open it.`)) return;
      off.disabled = true;
      const r = await api.parentOff(s.username);
      off.disabled = false;
      if (!r.ok) return say(r.message, 'err');
      s.parentLink = ''; link = ''; draw(); say('The link is turned off.', 'ok');
    };
    row.append(copy, whole, share, renew, off);
  }
  // the link itself is not kept in the dashboard data: asking for it again returns the same working link
  const ensure = (b) => (link ? Promise.resolve(true) : get(false, b, true));
  async function get(renew, b, quiet = false) {
    b.disabled = true;
    const r = await api.parentLink(s.username, renew);
    b.disabled = false;
    if (!r.ok) { say(r.message, 'err'); return false; }
    link = api.parentUrl(r.link);
    s.parentLink = r.expires;
    draw();
    if (r.example) say('Example only: this copy of the site is not connected, so the link opens an example page.', 'ok');
    else if (!quiet) say(renew ? 'A new link is ready, and the old one no longer works. Copy it and send it to the family.' : 'The link is ready. Copy it, or copy a message with it, and send it to the family.', 'ok');
    return true;
  }
  async function copyText(text, done) {
    try { await navigator.clipboard.writeText(text); say(done, 'ok'); }
    catch { prompt('Copy this:', text); }
  }
  box.append(note, row, msg);
  draw();
  return box;
}

function sec(title, content) { const d = el('section'); d.append(el('h3', null, title), content); return d; }

function downloadCsv() {
  if (!week) return;
  const head = ['Student', 'Username', 'Days active', 'Last active', 'Ayahs read', 'Recitations', 'Right first time (%)', 'Games', 'Accuracy (%)', 'Minutes', 'Class stars', 'Day streak', 'Needs a nudge'];
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [head.map(q).join(',')];
  for (const r of week.rows) lines.push([r.s.name, r.s.username, r.daysOn, r.last ? new Date(r.last).toLocaleDateString('en-CA') : '', r.ayahs, r.recits.length, r.recitPct ?? '', r.games.length, r.gamePct ?? '', r.minutes, r.stars, r.s.streak || 0, r.flags.map((f) => f.text).join('; ')].map(q).join(','));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = el('a'); a.href = URL.createObjectURL(blob);
  a.download = `${data.className} ${dayKey(week.days[0])} to ${dayKey(week.days[6])}.csv`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export { weekOf };
