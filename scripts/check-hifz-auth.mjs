// Checks the Hifz Halqa groundwork offline: the Worker's token check (cloudflare/hifz-auth.js) against tokens made
// exactly as apps-script/Code.gs makes them (with the secret, and through Code.gs token-check), the /api/hifz/whoami route, and the grading helpers in session.mjs.
// Run: node scripts/check-hifz-auth.mjs   (a made-up secret is used; never the real TOKEN_SECRET)
import { createHmac, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { verifyToken, checkToken, claimsOf, _forgetTokens } from '../cloudflare/hifz-auth.js';
import { fakeD1 } from './lib/fake-d1.mjs';
import worker from '../cloudflare/worker.js';
import { gradeOf, examScore, CATEGORIES, EXAM_TAPS, LEVELS } from '../src/lib/session.mjs';

const SECRET = randomUUID() + randomUUID();
// Utilities.base64EncodeWebSafe keeps the "=" padding
const b64 = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
const sign = (payload, secret = SECRET) => b64(createHmac('sha256', secret).update(payload, 'utf8').digest());
const token = (payload, secret) => `${b64(Buffer.from(payload, 'utf8'))}.${sign(payload, secret)}`;
const later = Date.now() + 30 * 864e5, earlier = Date.now() - 1000;

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log(`ok  ${name}`); };

await ok('child token verifies', async () => {
  const w = await verifyToken(token(`amina.k|${later}`), SECRET);
  assert.equal(w?.kind, 'child'); assert.equal(w.user, 'amina.k'); assert.equal(w.learner, 'c:amina.k');
});
await ok('adult token verifies', async () => {
  const w = await verifyToken(token(`adult:yusuf_1|${later}`), SECRET);
  assert.equal(w?.kind, 'adult'); assert.equal(w.learner, 'a:yusuf_1');
});
await ok('staff token verifies with role, gender and scope', async () => {
  const w = await verifyToken(token(`staff:ustadh.ali|ustadh|m|hq1,hq2|${later}`), SECRET);
  assert.equal(w?.kind, 'staff'); assert.equal(w.role, 'ustadh'); assert.equal(w.gender, 'm'); assert.deepEqual(w.scope, ['hq1', 'hq2']);
  const h = await verifyToken(token(`staff:head1|head||*|${later}`), SECRET);
  assert.equal(h?.role, 'head'); assert.deepEqual(h.scope, ['*']);
});
await ok('tampered tokens are refused', async () => {
  const t = token(`amina.k|${later}`);
  const [p, s] = t.split('.');
  const forged = b64(Buffer.from(`adult:amina.k|${later}`, 'utf8'));
  assert.equal(await verifyToken(`${forged}.${s}`, SECRET), null);                         // payload changed
  const flip = s[0] === 'A' ? 'B' + s.slice(1) : 'A' + s.slice(1);
  assert.equal(await verifyToken(`${p}.${flip}`, SECRET), null);                            // signature changed
  assert.equal(await verifyToken(token(`amina.k|${later}`, 'another-secret'), SECRET), null);   // wrong key
  const st = token(`staff:ustadh.ali|ustadh|m|hq1|${later}`).split('.');
  const up = b64(Buffer.from(`staff:ustadh.ali|head|m|*|${later}`, 'utf8'));
  assert.equal(await verifyToken(`${up}.${st[1]}`, SECRET), null);                         // role raised
  assert.equal(await verifyToken('not-a-token', SECRET), null);
  assert.equal(await verifyToken('', SECRET), null);
});
await ok('expired tokens are refused', async () => {
  assert.equal(await verifyToken(token(`amina.k|${earlier}`), SECRET), null);
  assert.equal(await verifyToken(token(`adult:yusuf_1|${earlier}`), SECRET), null);
  assert.equal(await verifyToken(token(`staff:ustadh.ali|ustadh|m|hq1|${earlier}`), SECRET), null);
});
await ok('teacher (class password) tokens and unknown roles are refused', async () => {
  assert.equal(await verifyToken(token(`teacher|LEVEL1|${later}`), SECRET), null);
  assert.equal(await verifyToken(token(`staff:x1|owner|m|*|${later}`), SECRET), null);
  assert.equal(await verifyToken(token(`staff:x1|ustadh|m|hq1|${later}`), ''), null);     // no secret set
});

// the real Code.gs token functions, run here with small stand-ins for Apps Script's Utilities and properties
const gs = (() => {
  const src = fs.readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
  const Utilities = {
    base64EncodeWebSafe: (x) => b64(Buffer.from(x)),
    base64DecodeWebSafe: (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64'),
    computeHmacSha256Signature: (text, key) => createHmac('sha256', key).update(text, 'utf8').digest(),
    newBlob: (bytes) => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') }),
    getUuid: randomUUID,
  };
  const PropertiesService = { getScriptProperties: () => ({ getProperty: () => SECRET, setProperty() {} }) };
  return new Function('Utilities', 'PropertiesService', `${src}\nreturn { makeToken, staffToken, staffClaims, readToken, readTeacher, readStaff, tokenCheck, ADULT_PREFIX };`)(Utilities, PropertiesService);
})();
await ok('tokens made by Code.gs verify in the Worker, and Code.gs keeps staff tokens out of other doors', async () => {
  assert.equal((await verifyToken(gs.makeToken('Amina.K'), SECRET))?.learner, 'c:amina.k');
  assert.equal((await verifyToken(gs.makeToken(gs.ADULT_PREFIX + 'yusuf_1'), SECRET))?.learner, 'a:yusuf_1');
  const row = ['Ustadh.Ali', 'Ali', 'Ustadh', 'Male', 'hq1, hq|2', 'yes'];
  const st = gs.staffToken(row[0], gs.staffClaims(row));
  const w = await verifyToken(st, SECRET);
  assert.equal(w?.kind, 'staff'); assert.equal(w.user, 'ustadh.ali'); assert.equal(w.role, 'ustadh'); assert.equal(w.gender, 'm'); assert.deepEqual(w.scope, ['hq1', 'hq2']);
  assert.deepEqual(gs.readStaff(st), { user: 'ustadh.ali', role: 'ustadh', gender: 'm', scope: ['hq1', 'hq2'] });
  assert.equal(gs.readToken(st), null);       // not a student or adult sign-in
  assert.equal(gs.readTeacher(st), null);     // not a class teacher sign-in
  assert.equal(gs.readStaff(gs.makeToken('amina.k')), null);
  assert.equal(gs.staffClaims(['h', 'H', 'head', 'f', '', 'yes']).scope, '*');
});

const call = (path, tok, env = { TOKEN_SECRET: SECRET }) => worker.fetch(new Request(`https://taaleem.ca${path}`, { headers: tok ? { authorization: `Bearer ${tok}`, origin: 'https://taaleem.ca' } : {} }), env);
await ok('/api/hifz/whoami answers for child, adult and staff', async () => {
  for (const [payload, kind] of [[`amina.k|${later}`, 'child'], [`adult:yusuf_1|${later}`, 'adult'], [`staff:ex1|examiner|f|hq1|${later}`, 'staff']]) {
    const r = await call('/api/hifz/whoami', token(payload));
    assert.equal(r.status, 200);
    const b = await r.json();
    assert.equal(b.kind, kind);
    assert.equal(r.headers.get('access-control-allow-origin'), 'https://taaleem.ca');
  }
});
await ok('/api/hifz/whoami refuses tampered, expired, missing; 503 with neither the secret nor the Apps Script address', async () => {
  assert.equal((await call('/api/hifz/whoami', token(`amina.k|${earlier}`))).status, 401);
  assert.equal((await call('/api/hifz/whoami', token(`amina.k|${later}`, 'x'))).status, 401);
  assert.equal((await call('/api/hifz/whoami', '')).status, 401);
  assert.equal((await call('/api/hifz/whoami', token(`amina.k|${later}`), {})).status, 503);
});

// without TOKEN_SECRET: the Worker asks the Apps Script's token-check (the real Code.gs tokenCheck behind a mocked fetch)
const ASK = 'https://script.google.com/macros/s/test/exec';
let asked = 0, down = false;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url) !== ASK) return realFetch(url, init);
  asked++;
  if (down) throw new Error('timeout');
  const b = JSON.parse(init.body);
  assert.equal(b.action, 'token-check'); assert.equal(init.method, 'POST'); assert.ok(init.signal, 'the call has a timeout');
  return new Response(JSON.stringify(gs.tokenCheck(b)), { headers: { 'content-type': 'application/json' } });
};
const HIFZ = fakeD1([new URL('../cloudflare/hifz-schema.sql', import.meta.url)]);
const remote = { CLASS_LOG_URL: ASK, HIFZ };
await ok('claimsOf reads the three payload shapes and refuses expired, bad usernames and unknown roles', async () => {
  assert.equal(claimsOf(`amina.k|${later}`).learner, 'c:amina.k');
  assert.equal(claimsOf(`adult:yusuf_1|${later}`).learner, 'a:yusuf_1');
  assert.equal(claimsOf(`staff:h|head|f|*|${later}`).role, 'head');
  for (const bad of [`amina.k|${earlier}`, `Amina K|${later}`, `staff:h|owner|f|*|${later}`, `staff:h|head|f|*`, `teacher|L1|${later}`, `amina.k|soon`]) assert.equal(claimsOf(bad), null, bad);
});
await ok('no secret: a good token is checked once by token-check, then kept (memory and D1)', async () => {
  _forgetTokens(); asked = 0;
  const t = gs.makeToken('amina.k');
  assert.equal((await checkToken(t, remote))?.learner, 'c:amina.k'); assert.equal(asked, 1);
  assert.equal((await checkToken(t, remote))?.learner, 'c:amina.k'); assert.equal(asked, 1);     // memory
  _forgetTokens();
  assert.equal((await checkToken(t, remote))?.learner, 'c:amina.k'); assert.equal(asked, 1);     // D1 (a new isolate)
  const row = await HIFZ.prepare('SELECT payload, until FROM token_cache').first();
  assert.ok(row.payload.startsWith('amina.k|')); assert.ok(row.until <= Date.now() + 6 * 3600e3 + 1000);
  assert.equal((await checkToken(t, { ...remote, HIFZ: undefined }))?.learner, 'c:amina.k');
  const r = await call('/api/hifz/whoami', gs.staffToken('ustadh.ali', gs.staffClaims(['ustadh.ali', 'Ali', 'ustadh', 'm', 'hq1', 'yes'])), remote);
  assert.equal(r.status, 200); assert.equal((await r.json()).role, 'ustadh');
});
await ok('no secret: forged tokens are refused, and the refusal is kept 60 s', async () => {
  _forgetTokens(); asked = 0;
  const st = gs.makeToken('amina.k').split('.');
  const forged = `${b64(Buffer.from(`staff:amina.k|head|m|*|${later}`, 'utf8'))}.${st[1]}`;
  assert.equal(await checkToken(forged, remote), null); assert.equal(asked, 1);
  assert.equal(await checkToken(forged, remote), null); assert.equal(asked, 1);                    // not asked again within 60 s
  assert.equal(await checkToken(forged, remote, Date.now() + 61e3), null); assert.equal(asked, 2);  // asked again after
  assert.equal(await checkToken(token(`amina.k|${later}`, 'another-secret'), remote), null);
  assert.equal((await call('/api/hifz/whoami', forged, remote)).status, 401);
  assert.equal(await HIFZ.prepare("SELECT COUNT(*) AS n FROM token_cache WHERE payload LIKE 'staff:amina.k%'").first().then((x) => x.n), 0);
});
await ok('no secret: an expired payload is refused even with a good signature, and a kept token stops at its expiry', async () => {
  _forgetTokens(); asked = 0;
  const old = token(`amina.k|${earlier}`);
  assert.equal(gs.tokenCheck({ token: old }).ok, true);         // token-check itself does not look at expiry
  assert.equal(await checkToken(old, remote), null);
  assert.equal((await call('/api/hifz/whoami', old, remote)).status, 401);
  const soon = Date.now() + 5000, t = token(`adult:yusuf_1|${soon}`);
  assert.equal((await checkToken(t, remote))?.learner, 'a:yusuf_1');
  assert.equal(await checkToken(t, remote, soon + 1), null);    // past its expiry: refused, from the cache too
});
await ok('no secret: when the Apps Script does not answer, the call is refused (not kept)', async () => {
  _forgetTokens(); asked = 0; down = true;
  const t = gs.makeToken('bilal');
  assert.equal(await checkToken(t, { CLASS_LOG_URL: ASK }), null);
  down = false;
  assert.equal((await checkToken(t, { CLASS_LOG_URL: ASK }))?.learner, 'c:bilal'); assert.equal(asked, 2);
});
globalThis.fetch = realFetch;

await ok('gradeOf: one function for the classroom tally and the adults\' test', async () => {
  assert.equal(gradeOf({ words: 0, first: 0, prompt: 0, hint: 0 }), 'No recitation');
  assert.equal(gradeOf({ words: 0, first: 0, prompts: 0, help: 0 }, { none: '—' }), '—');
  assert.equal(gradeOf({ words: 100, first: 96, prompt: 0, hint: 0 }), 'Excellent');
  assert.equal(gradeOf({ words: 100, first: 96, prompts: 1, help: 0 }), 'Very good');
  assert.equal(gradeOf({ words: 100, first: 70, prompts: 0, help: 0 }), 'Good');
  assert.equal(gradeOf({ words: 100, first: 50, prompt: 0, hint: 0 }), 'Needs revision');
  assert.equal(gradeOf({ skipped: true, words: 0 }), 'Skipped');
  assert.equal(gradeOf({ ended: true, words: 10, first: 10 }), 'Ended early');
  assert.equal(LEVELS.ijazah.name, 'Exam');
  for (const k of EXAM_TAPS) assert.ok(CATEGORIES[k], k);
});
await ok('examScore follows the rubric it is given (made-up test rubric)', async () => {
  const rubric = {
    sections: { a: 10, b: 10 },
    deduct: { x: { section: 'a', points: 2, repeat: 3 }, y: { section: 'a', points: 4, supersedes: ['x'] }, z: { section: 'b', points: 1, cap: 2 } },
    bands: [{ min: 18, name: 'Top' }, { min: 12, name: 'Pass' }], below: 'Not yet',
  };
  assert.deepEqual(examScore([], rubric).total, 20);
  assert.equal(examScore([], rubric).band, 'Top');
  const r = examScore([{ q: 1, kind: 'x', pos: 5 }, { q: 1, kind: 'x', pos: 5 }, { q: 1, kind: 'x', pos: 9 }, { q: 2, kind: 'x', pos: 3 }, { q: 2, kind: 'y', pos: 3 },
    { q: 1, kind: 'z', pos: 1 }, { q: 1, kind: 'z', pos: 2 }, { q: 1, kind: 'z', pos: 3 }, { q: 1, kind: 'nope', pos: 1 }], rubric);
  // a: repeat 3 + single 2 + y 4 (x at q2 superseded) = 9 → 1; b: three z capped at 2 → 8
  assert.deepEqual(r.sections, { a: 1, b: 8 });
  assert.equal(r.total, 9); assert.equal(r.band, 'Not yet'); assert.equal(r.passed, false);
  assert.throws(() => examScore([], null));
});

await ok('examScore: a perRule kind counts once per question and rule; a tap with no rule counts alone (made-up rubric)', async () => {
  const rubric = { sections: { t: 10 }, deduct: { k: { section: 't', points: 1, perRule: true }, j: { section: 't', points: 1 } }, bands: [{ min: 5, name: 'Pass' }], below: 'Not yet' };
  const taps = [{ q: 1, kind: 'k', pos: 1, rule: 'ghunna' }, { q: 1, kind: 'k', pos: 7, rule: 'ghunna' }, { q: 1, kind: 'k', pos: 9, rule: 'madd' },
    { q: 2, kind: 'k', pos: 1, rule: 'ghunna' }, { q: 2, kind: 'k', pos: 3 }, { q: 2, kind: 'k', pos: 4 }];
  // q1: ghunna once + madd once = 2; q2: ghunna 1 + two taps without a rule 2 = 3
  const r = examScore(taps, rubric);
  assert.deepEqual(r.questions, { 1: 2, 2: 3 }); assert.equal(r.total, 5);
  // without perRule every tap counts
  assert.equal(examScore(taps.map((t) => ({ ...t, kind: 'j' })), rubric).total, 4);
});

console.log(`\n${n} checks passed`);
