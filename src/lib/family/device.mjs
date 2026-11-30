// A family device (a home tablet, phone or computer): the parent set it up once at /family/ ("Who's learning?").
// Kept only in this browser:
//   qc-family-home   the parent's account { username, name, token }: it opens the family's members (Code.gs family-enter)
//   qc-family-pin    { salt, hash } of the parent's 4-digit PIN, which keeps children out of the grown-ups' profiles
//   qc-family-enter  (sessionStorage) the sign-in of the member just chosen, handed to the classroom once
// The PIN never leaves the device. A forgotten PIN is replaced after the parent signs in again with their password.
import { store } from '../client.mjs';

export const home = () => store.get('family-home', null);
export const isFamilyDevice = () => !!home()?.token;
export function setHome(account, pin) {
  store.set('family-home', { username: account.username, name: account.name, token: account.token });
  return setPin(pin);
}
export function forget() { store.del('family-home'); store.del('family-pin'); store.del('family-pin-tries'); }
export function updateToken(token) { const h = home(); if (h) store.set('family-home', { ...h, token }); }

async function digest(text) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export async function setPin(pin) {
  const salt = crypto.getRandomValues(new Uint32Array(4)).join('-');
  store.set('family-pin', { salt, hash: await digest(salt + '|' + pin) });
  store.del('family-pin-tries');
}
// true when right; after 5 wrong tries a pause grows (30 s, 60 s, …) so a child cannot try every PIN
export async function checkPin(pin) {
  const p = store.get('family-pin', null);
  if (!p) return { ok: false, why: 'none' };
  const t = store.get('family-pin-tries', { n: 0, until: 0 });
  if (Date.now() < t.until) return { ok: false, why: 'wait', seconds: Math.ceil((t.until - Date.now()) / 1000) };
  if ((await digest(p.salt + '|' + pin)) === p.hash) { store.del('family-pin-tries'); return { ok: true }; }
  const n = t.n + 1;
  store.set('family-pin-tries', { n, until: n >= 5 ? Date.now() + 30e3 * (n - 4) : 0 });
  return { ok: false, why: 'wrong', left: Math.max(0, 5 - n) };
}

// the classroom picks this up once, when it opens
export function handToClassroom(signin) { try { sessionStorage.setItem('qc-family-enter', JSON.stringify(signin)); } catch {} }
export function takeHandoff() {
  try {
    const v = sessionStorage.getItem('qc-family-enter');
    if (!v) return null;
    sessionStorage.removeItem('qc-family-enter');
    return JSON.parse(v);
  } catch { return null; }
}
