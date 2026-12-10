// Sign-in tokens made by the Apps Script (apps-script/Code.gs: makeToken, staffToken), checked here with WebCrypto so
// the Hifz Halqa API knows who is calling without asking the Sheet.
//   token   = base64url(payload) + "." + base64url(HMAC-SHA256(payload, TOKEN_SECRET))
//   payload = "<username>|<expiry ms>"                                   a child (Students tab)
//             "adult:<username>|<expiry ms>"                             an adult (Adults tab)
//             "staff:<username>|<role>|<gender>|<halqa scope>|<expiry>"  an Ustadh, examiner or head (Staff tab)
// The Worker holds a copy of TOKEN_SECRET as a secret of the same name; rotating it means changing both.
// Teacher (class password) tokens are not accepted here.

const enc = new TextEncoder();
const USER_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const ROLES = ['ustadh', 'examiner', 'head'];
const keys = new Map();

function b64urlBytes(s) {
  const t = String(s).replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]*$/.test(t)) throw new Error('bad base64');
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacKey(secret) {
  if (!keys.has(secret)) keys.set(secret, crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']));
  return keys.get(secret);
}

// { kind: 'child' | 'adult' | 'staff', user, learner, role?, gender?, scope?, exp } or null when not valid
export async function verifyToken(token, secret, now = Date.now()) {
  if (!secret || typeof token !== 'string' || token.length > 2048) return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  let body, sig, payload;
  try {
    body = b64urlBytes(parts[0]); sig = b64urlBytes(parts[1]);
    payload = new TextDecoder('utf-8', { fatal: true }).decode(body);
  } catch { return null; }
  if (sig.length !== 32) return null;
  if (!(await crypto.subtle.verify('HMAC', await hmacKey(secret), sig, body))) return null;
  const p = payload.split('|');
  const expOk = (x) => /^\d+$/.test(x) && Number(x) > now;
  if (p[0].startsWith('staff:')) {
    if (p.length !== 5 || !expOk(p[4]) || !ROLES.includes(p[1])) return null;
    const user = p[0].slice(6);
    if (!USER_RE.test(user)) return null;
    return { kind: 'staff', user, learner: null, role: p[1], gender: p[2] === 'f' || p[2] === 'm' ? p[2] : '', scope: p[3] ? p[3].split(',') : [], exp: Number(p[4]) };
  }
  if (p.length !== 2 || !expOk(p[1])) return null;
  if (p[0].startsWith('adult:')) {
    const user = p[0].slice(6);
    return USER_RE.test(user) ? { kind: 'adult', user, learner: `a:${user}`, exp: Number(p[1]) } : null;
  }
  return USER_RE.test(p[0]) ? { kind: 'child', user: p[0], learner: `c:${p[0]}`, exp: Number(p[1]) } : null;
}

// the token from "Authorization: Bearer …" (or the x-taaleem-token header)
export function tokenOf(request) {
  const a = request.headers.get('authorization') || '';
  const m = /^Bearer\s+(\S+)$/i.exec(a);
  return m ? m[1] : request.headers.get('x-taaleem-token') || '';
}
