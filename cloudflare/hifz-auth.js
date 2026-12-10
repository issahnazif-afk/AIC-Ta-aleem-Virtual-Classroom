// Sign-in tokens made by the Apps Script (apps-script/Code.gs: makeToken, staffToken), checked here so the Hifz Halqa
// API knows who is calling.
//   token   = base64url(payload) + "." + base64url(HMAC-SHA256(payload, TOKEN_SECRET))
//   payload = "<username>|<expiry ms>"                                   a child (Students tab)
//             "adult:<username>|<expiry ms>"                             an adult (Adults tab)
//             "staff:<username>|<role>|<gender>|<halqa scope>|<expiry>"  an Ustadh, examiner or head (Staff tab)
// Two ways to check the signature:
//   - with a TOKEN_SECRET Worker secret (a copy of the Apps Script's), by WebCrypto: verifyToken
//   - otherwise by asking the Apps Script web app (CLASS_LOG_URL, action "token-check"), which answers with the signed
//     payload when the signature is its own: checkToken. Good answers are kept (by the token's SHA-256) in D1
//     (token_cache) and in memory until the token expires or for 6 hours, whichever is sooner; refusals for 60 s.
// Either way the payload is read by claimsOf, which also refuses expired tokens (token-check does not look at expiry).
// Teacher (class password) tokens and parent links are not accepted here.

const enc = new TextEncoder();
const USER_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const ROLES = ['ustadh', 'examiner', 'head'];
const keys = new Map();
const KEEP_MS = 6 * 3600e3, NO_MS = 60e3, ASK_MS = 8000;
const good = new Map(), bad = new Map();   // per isolate: sha → { payload, until } / until
export const _forgetTokens = () => { good.clear(); bad.clear(); };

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

// { kind: 'child' | 'adult' | 'staff', user, learner, role?, gender?, scope?, exp } from a signed payload, or null
// (unknown shape, bad username or role, or expired)
export function claimsOf(payload, now = Date.now()) {
  if (typeof payload !== 'string' || payload.length > 1500) return null;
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

// the payload a token carries (not yet trusted), or null
function payloadOf(token) {
  if (typeof token !== 'string' || token.length > 2048) return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  try { return { body: b64urlBytes(parts[0]), sig: b64urlBytes(parts[1]), text: new TextDecoder('utf-8', { fatal: true }).decode(b64urlBytes(parts[0])) }; } catch { return null; }
}

// with the secret itself
export async function verifyToken(token, secret, now = Date.now()) {
  if (!secret) return null;
  const t = payloadOf(token);
  if (!t || t.sig.length !== 32) return null;
  if (!(await crypto.subtle.verify('HMAC', await hmacKey(secret), t.sig, t.body))) return null;
  return claimsOf(t.text, now);
}

const sha = async (s) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))).map((x) => x.toString(16).padStart(2, '0')).join('');

// with the secret when the Worker has it, otherwise through the Apps Script's token-check (cached)
export async function checkToken(token, env, now = Date.now()) {
  if (env.TOKEN_SECRET) return verifyToken(token, env.TOKEN_SECRET, now);
  const t = payloadOf(token);
  if (!t || t.sig.length !== 32 || !claimsOf(t.text, now)) return null;   // unreadable or expired: no need to ask
  const h = await sha(token.trim());
  const mem = good.get(h);
  if (mem && mem.until > now) return claimsOf(mem.payload, now);
  if ((bad.get(h) ?? 0) > now) return null;
  if (env.HIFZ) {
    const row = await env.HIFZ.prepare('SELECT payload, until FROM token_cache WHERE h = ? AND until > ?').bind(h, now).first();
    if (row && row.payload === t.text) { good.set(h, { payload: row.payload, until: row.until }); return claimsOf(row.payload, now); }
  }
  if (!env.CLASS_LOG_URL) return null;
  let answer = null;
  try {
    const r = await fetch(env.CLASS_LOG_URL, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'token-check', token: token.trim() }), redirect: 'follow', signal: AbortSignal.timeout(Number(env.TOKEN_CHECK_MS) || ASK_MS) });
    if (r.ok) answer = await r.json();
  } catch { return null; }   // the Apps Script did not answer: refuse now, ask again next time
  // the payload must be the one in the token, and still good
  const c = answer?.ok === true && answer.payload === t.text ? claimsOf(answer.payload, now) : null;
  if (!c) { bad.set(h, now + NO_MS); if (bad.size > 5000) bad.clear(); return null; }
  const until = Math.min(c.exp, now + KEEP_MS);
  good.set(h, { payload: answer.payload, until });
  if (good.size > 5000) good.clear();
  if (env.HIFZ) {
    await env.HIFZ.prepare('INSERT OR REPLACE INTO token_cache (h, payload, until) VALUES (?, ?, ?)').bind(h, answer.payload, until).run();
    if (Math.random() < 0.02) await env.HIFZ.prepare('DELETE FROM token_cache WHERE until < ?').bind(now).run();
  }
  return c;
}

// the token from "Authorization: Bearer …" (or the x-taaleem-token header)
export function tokenOf(request) {
  const a = request.headers.get('authorization') || '';
  const m = /^Bearer\s+(\S+)$/i.exec(a);
  return m ? m[1] : request.headers.get('x-taaleem-token') || '';
}
