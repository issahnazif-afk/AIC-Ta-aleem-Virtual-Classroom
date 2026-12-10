// Checks the Hifz Halqa groundwork offline: the Worker's token check (cloudflare/hifz-auth.js) against tokens made
// exactly as apps-script/Code.gs makes them, the /api/hifz/whoami route, and the grading helpers in session.mjs.
// Run: node scripts/check-hifz-auth.mjs   (a made-up secret is used; never the real TOKEN_SECRET)
import { createHmac, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { verifyToken } from '../cloudflare/hifz-auth.js';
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
  return new Function('Utilities', 'PropertiesService', `${src}\nreturn { makeToken, staffToken, staffClaims, readToken, readTeacher, readStaff, ADULT_PREFIX };`)(Utilities, PropertiesService);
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
await ok('/api/hifz/whoami refuses tampered, expired, missing; 503 without the secret', async () => {
  assert.equal((await call('/api/hifz/whoami', token(`amina.k|${earlier}`))).status, 401);
  assert.equal((await call('/api/hifz/whoami', token(`amina.k|${later}`, 'x'))).status, 401);
  assert.equal((await call('/api/hifz/whoami', '')).status, 401);
  assert.equal((await call('/api/hifz/whoami', token(`amina.k|${later}`), {})).status, 503);
});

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
