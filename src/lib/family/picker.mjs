// "Who's learning?" (/family/): the family device's front door. The parent sets the device up once (signed in to the
// Quran Library, choosing a 4-digit PIN). Then each member taps their own card:
//   a child    → the classroom opens as that child (no password; the server checks they are in this family)
//   a grown-up → after the PIN, the Quran Library opens as that adult
// Manage family (PIN) opens /quran/family/ as the parent. Data: Code.gs family, family-enter.
import * as dev from './device.mjs';
import { stageLine, shortName } from './stages.mjs';
import { me, adopt, familyCallAs } from '../../quran/lib/account.mjs';
import { store } from '../client.mjs';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const first = shortName;
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
let base = '/', demo = false, fam = null;
const go = (path) => location.assign(base + path);

export function boot() {
  base = document.body.dataset.base || '/';
  demo = !document.body.dataset.logUrl;
  $('theme').onclick = () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    store.set('family-theme', root.dataset.theme);
  };
  $('setup-form').addEventListener('submit', setUp);
  $('manage').onclick = () => withPin('Manage your family', async () => { if (await enter({ ...fam.me, kind: 'parent' })) go('quran/family/'); });
  $('stop').onclick = () => withPin('Stop using this device for the family', () => {
    dev.forget();
    show('setup');
  });
  $('forgot').onclick = forgotPin;
  $('pin-cancel').onclick = () => $('pin').close();
  start();
}

function show(which) {
  for (const v of ['setup', 'pick', 'msg']) $('v-' + v).hidden = v !== which;
  if (which === 'setup') fillSetup();
}
function message(text, signIn = false) {
  show('msg');
  $('m-text').textContent = text;
  $('m-signin').hidden = !signIn;
  $('m-signin').href = base + 'quran/signin/?next=' + encodeURIComponent(location.pathname);
}

async function start() {
  const params = new URLSearchParams(location.search);
  // a forgotten PIN: the parent has just signed in again with their password
  const resetFrom = store.get('family-pin-reset', null);
  if (resetFrom && me()?.username === resetFrom.username && me()?.token !== resetFrom.token) {
    store.del('family-pin-reset');
    dev.forget();
    show('setup');
    $('s-lede').textContent = 'You signed in again. Choose a new PIN for this device.';
    return;
  }
  if (!dev.isFamilyDevice() && !(demo && params.has('example'))) return show('setup');
  await load();
}

async function load() {
  $('p-msg').textContent = 'Loading your family…';
  show('pick');
  let r;
  if (demo) r = example();
  else r = await familyCallAs(dev.home().token, 'family');
  if (!r.ok) {
    if (r.error === 'signed-out') {
      dev.forget();
      return message('The family sign-in on this device has ended (it lasts 30 days). A parent needs to sign in again and set the device up.', true);
    }
    $('p-msg').textContent = r.message;
    return;
  }
  if (r.allowed === false) return message('Family profiles are part of the Family plan. A parent can see the plans on the Plans page.');
  fam = r;
  $('p-msg').textContent = '';
  render();
}

function render() {
  const today = dayKey(new Date());
  const grid = $('who');
  grid.replaceChildren();
  const members = [
    ...fam.children.map((c) => ({ ...c, kind: 'child' })),
    { ...fam.me, kind: 'parent' },
    ...fam.adults.map((a) => ({ ...a, kind: 'adult' })),
  ];
  for (const m of members) {
    const b = el('button', 'who-card ' + m.kind);
    b.type = 'button';
    const done = m.kind === 'child'
      ? (m.active ?? []).includes(today) || Number(m.reading?.[today]) > 0
      : !!m.lastActivity && dayKey(new Date(m.lastActivity)) === today;
    const av = el('span', 'who-av', first(m.name).charAt(0).toUpperCase());
    av.dataset.g = m.gender || '';
    const name = el('b', null, first(m.name));
    const line = el('span', 'who-stage', m.kind === 'parent' ? 'You · Quran Library' : stageLine(m));
    const today_ = el('span', 'who-today' + (done ? ' on' : ''), done ? 'Learned today' : 'Not yet today');
    b.append(av, name, line, today_);
    if (m.kind !== 'child') { const lock = el('span', 'who-lock', 'PIN'); lock.setAttribute('aria-label', 'needs the parent PIN'); b.append(lock); }
    b.setAttribute('aria-label', `${first(m.name)}${m.kind === 'child' ? '' : ', needs the parent PIN'}. ${done ? 'Learned today' : 'Not yet today'}`);
    b.onclick = () => (m.kind === 'child' ? open(m, b) : withPin(`Open ${first(m.name)}’s Quran Library`, () => open(m, b)));
    grid.append(b);
  }
  $('p-empty').hidden = fam.children.length + fam.adults.length > 0;
  $('example').hidden = !demo;
  $('p-family').textContent = `${first(fam.me.name)}’s family`;
}

// sign in as the chosen member, then open their place
async function enter(m) {
  if (demo) {
    if (m.kind === 'child') dev.handToClassroom({ ok: true, demo: true, username: m.username, name: m.name, gender: m.gender, classCode: 'LEVEL-' + (/(\d)/.exec(m.className)?.[1] || 1), className: m.className, token: 'demo' });
    return true;
  }
  const r = await familyCallAs(dev.home().token, 'family-enter', { member: m.username });
  if (!r.ok) { $('p-msg').textContent = r.message; return false; }
  if (m.kind === 'child') dev.handToClassroom(r);
  else {
    await adopt(r);
    if (m.kind === 'parent') dev.updateToken(r.token);   // a fresh 30 days for the family device
  }
  return true;
}
async function open(m, b) {
  b.disabled = true; b.classList.add('busy');
  $('p-msg').textContent = `Opening ${first(m.name)}’s place…`;
  const ok = await enter(m);
  b.disabled = false; b.classList.remove('busy');
  if (!ok) return;
  go(m.kind === 'child' ? '' : 'quran/');
}

// the PIN, for grown-ups' profiles and family settings
function withPin(title, then) {
  const dlg = $('pin'), inp = $('pin-in'), msg = $('pin-msg');
  $('pin-title').textContent = title;
  inp.value = ''; msg.textContent = ''; msg.className = 'tc-msg';
  $('pin-form').onsubmit = async (e) => {
    e.preventDefault();
    if (demo) { dlg.close(); return then(); }
    const r = await dev.checkPin(inp.value.trim());
    if (r.ok) { dlg.close(); return then(); }
    inp.value = '';
    msg.className = 'tc-msg err';
    msg.textContent = r.why === 'wait' ? `Too many tries. Wait ${r.seconds} seconds.` : r.why === 'none' ? 'No PIN is set on this device.' : r.left ? `That PIN is not right. ${r.left} ${r.left === 1 ? 'try' : 'tries'} left before a pause.` : 'That PIN is not right.';
  };
  dlg.showModal();
  inp.focus();
}
function forgotPin() {
  if (!confirm('Forgot the PIN? Sign in again with the parent’s Quran Library password, then choose a new PIN.')) return;
  const h = dev.home();
  store.set('family-pin-reset', { username: h?.username, token: me()?.token || '' });
  location.assign(base + 'quran/signin/?next=' + encodeURIComponent(location.pathname));
}

// setting the device up: the signed-in adult becomes the family's parent here
function fillSetup() {
  const a = me();
  $('s-signed').hidden = !a && !demo;
  $('s-signin').hidden = !!a || demo;
  $('s-signin').href = base + 'quran/signin/?next=' + encodeURIComponent(location.pathname);
  $('s-who').textContent = a ? a.name : demo ? 'Example parent' : '';
}
async function setUp(e) {
  e.preventDefault();
  const p1 = $('s-pin').value.trim(), p2 = $('s-pin2').value.trim(), msg = $('s-msg');
  msg.className = 'tc-msg err';
  if (!/^\d{4}$/.test(p1)) { msg.textContent = 'The PIN is 4 numbers.'; return; }
  if (p1 !== p2) { msg.textContent = 'The two PINs are not the same.'; return; }
  if (demo) { location.search = '?example'; return; }
  const a = me();
  if (!a) return;
  // check the account can have a family before keeping it on the device
  const r = await familyCallAs(a.token, 'family');
  if (!r.ok) { msg.textContent = r.message; return; }
  if (r.allowed === false) { msg.textContent = 'Family profiles are part of the Family plan.'; return; }
  await dev.setHome(a, p1);
  $('s-pin').value = ''; $('s-pin2').value = '';
  await load();
}

// a made-up family for a copy of the site with no class server
function example() {
  const t = dayKey(new Date());
  return { ok: true, allowed: true, me: { username: 'example-parent', name: 'Umm Yusuf', gender: 'f', lastActivity: new Date().toISOString() },
    children: [
      { username: 'example-1', name: 'Maryam', gender: 'f', className: 'Level 3', birthYear: new Date().getFullYear() - 9, active: [t], reading: { [t]: 12 } },
      { username: 'example-2', name: 'Yusuf', gender: 'm', className: 'Home · Level 1', birthYear: new Date().getFullYear() - 5, active: [], reading: {} },
      { username: 'example-3', name: 'Safiya', gender: 'f', className: 'Home · Level 1', birthYear: new Date().getFullYear() - 2, active: [], reading: {} },
    ],
    adults: [{ username: 'example-4', name: 'Nana Khadija', gender: 'f', birthYear: 1958, lastActivity: '' }] };
}
