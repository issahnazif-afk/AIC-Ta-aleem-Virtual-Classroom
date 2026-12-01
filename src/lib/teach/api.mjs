// The teacher side of the class server (apps-script/Code.gs: teacher-login, teacher-class, teacher-reset,
// teacher-questions, teacher-stars). A teacher signs in with their class and its Teacher password (Classes tab), or
// the Head teacher password (Settings tab) for every class. The sign-in stays on this device for two weeks.
// With no class server (a local copy of the site) everything runs on a clearly marked example class.
import { store } from '../client.mjs';
import { sampleClass, SAMPLE_QUESTIONS } from './sample.mjs';

let URL_ = '';
export const configure = (url) => { URL_ = url || ''; };
export const isDemo = () => !URL_;

const KEY = 'teacher';
export const me = () => store.get(KEY, null);
export const signOut = () => store.del(KEY);
const keep = (x) => store.set(KEY, x);

const OFFLINE = 'The class server could not be reached. Check the internet connection and try again.';
const MESSAGES = {
  'teacher-login': 'That teacher password is not right for this class. It is in the Classes tab of the admin sheet (Teacher password).',
  'teacher-used-class-password': 'That is the class password for students. Teachers sign in with the Teacher password: column G (Teacher password) of the Classes tab in the admin sheet, or the Head teacher password in Settings.',
  'too-many': 'Too many wrong passwords. Wait 15 minutes and try again.',
  'teacher-signed-out': 'Your sign-in has ended. Please sign in again.',
  'unknown-class': 'That class was not found.',
  'not-your-class': 'This sign-in is for another class.',
  'not-your-student': 'That student is not in this class.',
  'short-password': 'Use at least 6 characters for the temporary password.',
};

async function post(body, timeout = 30000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: ctl.signal, redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
async function call(action, extra = {}) {
  const t = me();
  try {
    const r = await post({ action, token: t?.token, classCode: t?.classCode, ...extra });
    if (r.ok) return r;
    if (r.error === 'teacher-signed-out') signOut();
    return { ...r, message: MESSAGES[r.error] ?? r.message ?? 'That did not work. Please try again.' };
  } catch {
    return { ok: false, offline: true, message: OFFLINE };
  }
}

export async function listClasses() {
  if (isDemo()) return { ok: true, classes: [1, 2, 3, 4].map((n) => ({ code: `LEVEL-${n}`, name: `Level ${n}` })) };
  try { const r = await post({ action: 'classes' }); return r.ok ? r : { ok: false, message: OFFLINE }; }
  catch { return { ok: false, message: OFFLINE }; }
}

export async function login({ classCode, password, name }) {
  if (isDemo()) {
    const x = { token: 'demo', demo: true, classCode, all: false, name, classes: [{ code: classCode, name: classCode.replace('LEVEL-', 'Level ') }] };
    keep(x); return { ok: true, ...x };
  }
  try {
    const r = await post({ action: 'teacher-login', classCode, password });
    if (!r.ok) return { ok: false, message: MESSAGES[r.error] ?? 'That did not work. Please try again.' };
    const x = { token: r.token, classCode: r.classCode, all: r.all, classes: r.classes, name };
    keep(x); return { ok: true, ...x };
  } catch { return { ok: false, message: OFFLINE }; }
}

export function switchClass(code) { const t = me(); if (t) keep({ ...t, classCode: code }); }

export async function loadClass() {
  const t = me();
  if (!t) return { ok: false, error: 'teacher-signed-out' };
  if (t.demo || isDemo()) return { ok: true, example: true, ...sampleClass(t.classCode) };
  const r = await call('teacher-class');
  if (r.ok) keep({ ...t, classes: r.classes, classCode: r.classCode, all: r.all });
  return r;
}

export async function resetPassword(username, temp) {
  if (isDemo() || me()?.demo) return { ok: true, example: true };
  return call('teacher-reset', { username, temp });
}

export async function questions() {
  if (isDemo() || me()?.demo) return { ok: true, example: true, questions: SAMPLE_QUESTIONS };
  return call('teacher-questions');
}

// parent links: a private read-only page of one child's week, sent to the family (taaleem.ca/parent/#k=…)
export const parentUrl = (link) => new URL(`parent/#k=${link}`, new URL(document.body.dataset.base || '/', location.href)).href;
export async function parentLink(username, renew = false) {
  if (isDemo() || me()?.demo) return { ok: true, example: true, link: 'example', expires: new Date(Date.now() + 120 * 864e5).toISOString(), made: true };
  return call('teacher-parent-link', { username, renew, teacher: me()?.name || '' });
}
export async function parentOff(username) {
  if (isDemo() || me()?.demo) return { ok: true, example: true };
  return call('teacher-parent-off', { username });
}

// class stars: kept on this device until the server has them, so a dropped connection loses nothing
const OUT = 'teacher-stars-out';
export const pendingStars = () => store.get(OUT, []);
export async function giveStars(awards) {
  const t = me();
  const list = [...pendingStars(), ...awards.map((a) => ({ ...a, at: a.at ?? Date.now(), classCode: t?.classCode }))];
  if (isDemo() || t?.demo) return { ok: true, example: true };
  store.set(OUT, list);
  const mine = list.filter((a) => a.classCode === t?.classCode);
  if (!mine.length) return { ok: true };
  const r = await call('teacher-stars', { awards: mine, teacher: t?.name || '' });
  if (r.ok) store.set(OUT, list.filter((a) => a.classCode !== t?.classCode));
  return r;
}
