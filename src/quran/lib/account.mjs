// Adults' accounts for the Quran Library (taaleem.ca/quran/): register and sign in with a username and password,
// kept by the class server (apps-script/Code.gs, the "Adults" tab), apart from the children's accounts.
// What an adult keeps on the device (bookmarks, where they stopped reading, their Hifz test and Recite set-ups,
// reciter, translation and reading settings) is saved to their account too, so it follows them to another
// computer or phone. Finished Hifz tests are added to the "Adult sessions" tab.
//
// With no class server address (a local build), accounts are kept on this device only.

const ACCOUNT = 'ql-account';
// the device's ql-* settings that belong to the person (saved to their account, cleared on signing out)
const MINE = ['bookmarks', 'last-read', 'reading', 'khatm', 'hifz', 'practice3', 'translation', 'reciter', 'wbw', 'riwayah', 'script', 'reveal', 'spread', 'focus', 'engine', 'paper', 'bold', 'arabic-size', 'theme', 'rwc', 'tjc', 'tjcheck', 'reciter-warsh', 'reciter-qaloon', 'reciter-doori', 'reciter-soosi', 'reciter-shouba', 'reciter-bazzi'];

const serverUrl = () => document.body?.dataset.logUrl || '';
export const isDemo = () => !serverUrl();

export function me() {
  try { const a = JSON.parse(localStorage.getItem(ACCOUNT) || 'null'); return a && a.username && a.token ? a : null; }
  catch { return null; }
}
const keep = (a) => { try { localStorage.setItem(ACCOUNT, JSON.stringify(a)); } catch {} };

async function post(body, { timeout = 20000, keepalive = false } = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    // text/plain: a simple request with no preflight, which Apps Script web apps accept from any website
    const r = await fetch(serverUrl(), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: ctl.signal, redirect: 'follow', keepalive });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

const MESSAGES = {
  'no-name': 'Enter your full name.',
  'bad-username': 'Usernames are 3 to 24 letters or numbers, and may use . _ or - (no spaces).',
  'short-password': 'Choose a password of at least 8 characters.',
  'username-taken': 'That username is already taken. Try another one.',
  'bad-login': 'The username or password is not right.',
  'bad-gender': 'Choose Brother or Sister.',
  'too-many': 'Too many tries. Wait 15 minutes, then try again.',
  'busy': 'Many people are joining right now. Please try again in a little while.',
  'unknown-action': 'Adult accounts are not switched on yet. Please try again later.',
  'signed-out': 'Your sign-in has expired. Please sign in again.',
};
const OFFLINE = 'The server could not be reached. Check your internet connection and try again.';

function snapshot() {
  const out = {};
  for (const k of MINE) { try { const v = localStorage.getItem('ql-' + k); if (v !== null) out[k] = v; } catch {} }
  return out;
}
function apply(progress) {
  for (const k of MINE) {
    try {
      if (progress && typeof progress[k] === 'string') localStorage.setItem('ql-' + k, progress[k]);
      else localStorage.removeItem('ql-' + k);
    } catch {}
  }
}
const SENT = 'ql-account-sent';
const lastSent = () => { try { return sessionStorage.getItem(SENT) || ''; } catch { return ''; } };
const markSent = (s) => { try { sessionStorage.setItem(SENT, s); } catch {} };

async function signedIn(r) {
  const a = { username: r.username, name: r.name, gender: r.gender, token: r.token, demo: !!r.demo, plan: r.plan || 'free', access: r.access || { access: 'full' } };
  // the account's own bookmarks and settings replace whatever another person left on this device
  if (!a.demo) {
    try {
      const p = await post({ action: 'adult-progress', token: a.token });
      if (p.ok) { const has = p.progress && Object.keys(p.progress).length; if (has) apply(p.progress); else if (me()?.username !== a.username) apply({}); }
    } catch {}
  } else if (me()?.username !== a.username) apply({});
  keep(a);
  markSent(JSON.stringify(snapshot()));
  return { ok: true, account: a };
}

async function account(body) {
  if (isDemo()) return signedIn({ username: String(body.username || '').trim().toLowerCase(), name: body.name || body.username, gender: body.gender || 'm', token: 'demo', demo: true });
  try {
    const r = await post(body);
    if (r.ok) return signedIn(r);
    return { ok: false, error: r.error, message: MESSAGES[r.error] ?? 'That did not work. Please try again.' };
  } catch {
    return { ok: false, message: OFFLINE };
  }
}
export const register = (b) => account({ action: 'adult-register', ...b });
export const login = (b) => account({ action: 'adult-login', ...b });

// Saves the person's bookmarks and settings to their account when they have changed.
export async function save({ leaving = false } = {}) {
  const a = me();
  if (!a || a.demo) return;
  const now = JSON.stringify(snapshot());
  if (now === lastSent()) return;
  try {
    const r = await post({ action: 'adult-save-progress', token: a.token, progress: JSON.parse(now) }, { keepalive: leaving, timeout: leaving ? 5000 : 20000 });
    if (r.ok) markSent(now);
    else if (r.error === 'signed-out') expired();
  } catch {}
}

function expired() {
  try { localStorage.removeItem(ACCOUNT); } catch {}
  location.replace(signinUrl());
}
export const signinUrl = () => {
  const base = (document.body?.dataset.signin || '/quran/signin/');
  return base + '?next=' + encodeURIComponent(location.pathname + location.search + location.hash);
};

export async function signOut() {
  await save();
  apply({});
  try { localStorage.removeItem(ACCOUNT); sessionStorage.removeItem(SENT); } catch {}
}

// A family device (/family/): the grown-up chosen in "Who's learning?" becomes the signed-in adult. The person who was
// signed in is saved first; then the chosen person's bookmarks and settings replace theirs on this device.
export async function adopt(r) {
  await save();
  try { sessionStorage.removeItem(SENT); } catch {}
  return signedIn(r);
}

// One finished Hifz test, for the "Adult sessions" tab.
export async function logTest(test) {
  const a = me();
  if (!a || a.demo) return;
  try { await post({ action: 'adult-log', token: a.token, test }, { timeout: 30000 }); } catch {}
}

// The Family dashboard (/quran/family/): a parent's linked children and their week (apps-script/Code.gs, "Families").
const FAMILY_MESSAGES = {
  'no-plan': 'The parent dashboard is part of the Family plan.',
  'child-login': 'That child’s username or password is not right. Use the sign-in your child uses in the classroom.',
  'already-linked': 'That child is already on your dashboard.',
  'family-full': 'A family has up to six members besides you.',
  'no-such-code': 'That friend code was not found. Check it with the other family: it looks like ABC-123.',
  'own-code': 'That is your own child’s friend code. Ask the other family for their child’s code.',
  'no-parent': 'That child’s parent needs a Ta’aleem family account to approve friends. Ask them to add their child on their Family page first.',
  'too-many-friends': 'A child can have up to 40 friends.',
  'not-your-child': 'That child is not in your family.',
  'not-linked': 'That person is not in your family.',
  'adult-login': 'That username or password is not right. Use the sign-in they use for the Quran Library.',
  'is-you': 'That is your own account: you are already in the family.',
  'bad-age': 'Check the year of birth. Children from birth to 16 have a child account; older members join as adults.',
  'bad-gender': 'Choose boy or girl.',
  'no-name': 'Enter the child’s name.',
  'class-removed': 'That child’s class was removed. Ask their teacher, or add them again.',
};
// the same, with the family's own sign-in (a family device, whoever is using it now)
export async function familyCallAs(token, action, extra = {}) {
  if (!serverUrl()) return { ok: false, error: 'demo', message: 'Families need the class server; this copy of the site has none.' };
  try {
    const r = await post({ action, token, ...extra }, { timeout: 30000 });
    if (r.ok) return r;
    return { ...r, message: FAMILY_MESSAGES[r.error] ?? MESSAGES[r.error] ?? 'That did not work. Please try again.' };
  } catch {
    return { ok: false, offline: true, message: OFFLINE };
  }
}
export async function familyCall(action, extra = {}) {
  const a = me();
  if (!a) { expired(); return { ok: false }; }
  if (a.demo) return { ok: false, error: 'demo', message: 'The parent dashboard needs the class server; this copy of the site has none.' };
  try {
    const r = await post({ action, token: a.token, ...extra }, { timeout: 30000 });
    if (r.ok) return r;
    if (r.error === 'signed-out') expired();
    return { ...r, message: FAMILY_MESSAGES[r.error] ?? MESSAGES[r.error] ?? 'That did not work. Please try again.' };
  } catch {
    return { ok: false, message: OFFLINE };
  }
}

// Subscriptions (apps-script/Code.gs, adultAccess): the Quran Library's study tools need Plus or Family once the
// adults' switch is On. 'full' unless the server says otherwise (so a lost connection never locks anyone out).
export const locked = () => me()?.access?.access === 'free';
export async function refreshAccess() {
  const a = me();
  if (!a || a.demo) return a;
  try {
    if (sessionStorage.getItem('ql-access-checked') === a.username) return a;
    const r = await post({ action: 'adult-access', token: a.token }, { timeout: 15000 });
    if (r.ok) { a.plan = r.plan; a.access = r.access; keep(a); sessionStorage.setItem('ql-access-checked', a.username); }
    else if (r.error === 'signed-out') expired();
  } catch {}
  return me();
}
