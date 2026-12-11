// Walks the Hifz Halqa API (cloudflare/worker.js → hifz-api.js) end to end, offline: the real Worker code against a
// local SQLite database made from cloudflare/hifz-schema.sql (scripts/lib/fake-d1.mjs). Never touches the live D1.
// Covers the Phase 1 acceptance tests 1–7 and 9, plus refused tokens, roles and scope.
// Run: node scripts/check-hifz-api.mjs   (made-up secret, made-up rubric and pass rule: the real ones stay in D1)
import { createHmac, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import worker from '../cloudflare/worker.js';
import { fakeD1 } from './lib/fake-d1.mjs';
import { examScore } from '../src/lib/session.mjs';
import * as P from '../src/lib/hifz/plan.mjs';
import { lessonPayload } from '../src/lib/hifz/today.mjs';
import { sheikhTaps, listenerOf, bandOfAge } from '../src/lib/hifz/sheikh.mjs';
import { AYAHS } from '../src/lib/quran-index.mjs';

const SECRET = randomUUID() + randomUUID();
const b64 = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
const token = (payload, secret = SECRET) => `${b64(Buffer.from(payload, 'utf8'))}.${b64(createHmac('sha256', secret).update(payload, 'utf8').digest())}`;
const later = Date.now() + 864e5, earlier = Date.now() - 1000;
// made-up values for the test only (the real rubric and pass rule are rows in the live D1 settings table)
const RUBRIC = { sections: { hifz: 60, tajweed: 30, adaa: 10 }, deduct: { tanbih: { section: 'hifz', points: 0.7, repeat: 1.5 }, fath: { section: 'hifz', points: 2, supersedes: ['tanbih'] }, skip: { section: 'hifz', points: 2 }, hesitation: { section: 'hifz', points: 0.3 }, lahnJali: { section: 'tajweed', points: 1.5 }, lahnKhafi: { section: 'tajweed', points: 0.4, perRule: true }, waqf: { section: 'adaa', points: 2 }, adaa: { section: 'adaa', points: 2 } }, bands: [{ min: 92, name: 'Mumtaz' }, { min: 84, name: 'Jayyid Jiddan' }, { min: 75, name: 'Jayyid' }], below: 'Not yet' };
const RULE = { maxHifzErrorsPer5Lines: 2, fathAllowed: false };

const HIFZ = fakeD1([new URL('../cloudflare/hifz-schema.sql', import.meta.url)]);
HIFZ.exec(`INSERT INTO settings (key, json) VALUES ('exam.rubric', '${JSON.stringify(RUBRIC)}'), ('sabaq.pass', '${JSON.stringify(RULE)}'), ('exam.retakeDays', '7')`);
const DB = fakeD1([new URL('../cloudflare/schema.sql', import.meta.url)]);
const env = { TOKEN_SECRET: SECRET, HIFZ, DB, DEBUG: process.env.DEBUG };
const day = new Date().toISOString().slice(0, 10);
const back = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

const T = {
  head: token(`staff:head1|head|m|*|${later}`),
  yusuf: token(`staff:yusuf|ustadh|m|hq-fajr|${later}`),
  bilal: token(`staff:bilal|ustadh|m|hq-other|${later}`),
  exam: token(`staff:ex1|examiner|m|hq-fajr|${later}`),
  amina: token(`amina|${later}`),
  yahya: token(`yahya|${later}`),
  adult: token(`adult:umar|${later}`),
};
const sent = [];
async function call(method, path, tok, body) {
  const headers = { origin: 'https://taaleem.ca' };
  if (tok) headers.authorization = `Bearer ${tok}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const raw = body !== undefined ? JSON.stringify(body) : undefined;
  sent.push({ path, raw });
  const r = await worker.fetch(new Request(`https://taaleem.issahnazif.workers.dev/api/hifz${path}`, { method, headers, body: raw }), env);
  const j = await r.json();
  return { status: r.status, ...j };
}
const get = (p, t) => call('GET', p, t), post = (p, t, b = {}) => call('POST', p, t, b);
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log(`ok  ${name}`); };
const surah = (s) => ({ s1: s, a1: 1, s2: s, a2: AYAHS[s - 1] });
const good = (words = 30) => ({ words, first: words, wrong: 0, prompt: 0, hint: 0, unclear: 0, back: 0 });
const weak = (words = 30) => ({ words, first: words - 8, wrong: 6, prompt: 2, hint: 0, unclear: 0, back: 0 });

await ok('setup: head creates the halqa, assigns Ustadh Yusuf, adds members and records consent (audited)', async () => {
  assert.equal((await post('/staff/name', T.yusuf, { name: 'Yusuf' })).ok, true);
  assert.equal((await post('/staff/name', T.head, { name: 'Head Teacher' })).ok, true);
  assert.equal((await post('/halqa', T.yusuf, { id: 'hq-x', name: 'X', audience: 'children', ustadh: 'yusuf' })).status, 403);   // an Ustadh cannot
  assert.equal((await post('/halqa', T.amina, { id: 'hq-x', name: 'X', audience: 'children', ustadh: 'yusuf' })).status, 403);   // a student cannot
  const h = await post('/halqa', T.head, { id: 'hq-fajr', name: 'Halqa Al-Fajr', audience: 'children', gender: 'm', ustadh: 'bilal', org: 'Weekend school' });
  assert.equal(h.ok, true);
  assert.equal((await post('/halqa/hq-fajr/ustadh', T.head, { ustadh: 'yusuf' })).ok, true);
  // phase 1b: a new halqa has the Sheikh as its listener; this one is switched to the Ustadh, so the Phase 1 checks
  // below (provisional until the Ustadh confirms) run as before
  assert.equal((await get('/halqa/hq-fajr/queue', T.yusuf)).listener, 'sheikh');
  assert.equal((await post('/halqa/hq-fajr/listener', T.amina, { listener: 'ustadh' })).status, 403);
  assert.equal((await post('/halqa/hq-fajr/listener', T.bilal, { listener: 'ustadh' })).status, 403);
  assert.equal((await post('/halqa/hq-fajr/listener', T.exam, { listener: 'ustadh' })).status, 403);
  assert.equal((await post('/halqa/hq-fajr/listener', T.yusuf, { listener: 'nobody' })).status, 400);
  assert.equal((await post('/halqa/hq-fajr/listener', T.yusuf, { listener: 'ustadh' })).ok, true);
  for (const [u, name, age] of [['amina', 'Amina K.', 'u10'], ['yahya', 'Yahya S.', '10-11'], ['musa', 'Musa K.', '10-11']]) {
    const r = await post('/halqa/hq-fajr/member', T.head, { username: u, name, age });
    assert.equal(r.learner, `c:${u}`);
  }
  assert.equal((await post('/halqa/hq-fajr/consent', T.head, { learner: 'c:amina', parent: 'k.parent' })).ok, true);
  assert.equal((await post('/halqa/hq-fajr/member/remove', T.head, { learner: 'c:musa' })).ok, true);
  assert.equal((await post('/halqa', T.head, { id: 'hq-other', name: 'Other', audience: 'adults', ustadh: 'bilal' })).ok, true);
  assert.equal((await post('/halqa', T.head, { id: 'hq-asr', name: 'Asr', audience: 'children', ustadh: 'bilal' })).ok, true);
  assert.equal((await post('/halqa/hq-asr/member', T.head, { username: 'amina' })).status, 409);   // one halqa at a time
  assert.equal((await post('/halqa/hq-other/member', T.head, { username: 'umar' })).learner, 'a:umar');   // adults' halqa: adult accounts
  const audit = await get('/audit', T.head);
  assert.ok(['halqa.create', 'halqa.ustadh', 'member.add', 'member.consent', 'member.remove'].every((a) => audit.audit.some((r) => r.action === a && r.who === 'head:head1')));
  assert.equal((await get('/audit', T.yusuf)).status, 403);
});

await ok('forged, tampered and expired tokens are refused', async () => {
  for (const t of [token(`amina|${earlier}`), token(`amina|${later}`, 'wrong-secret'), token(`staff:yusuf|ustadh|m|hq-fajr|${earlier}`), token(`staff:yusuf|head|m|*|${later}`, 'x'), 'garbage', ''])
    for (const p of ['/me/today', '/halqa/hq-fajr/roster', '/halqas']) assert.equal((await get(p, t)).status, 401, p);
  const [p, s] = T.yusuf.split('.');
  const raised = `${b64(Buffer.from(`staff:yusuf|head|m|*|${later}`, 'utf8'))}.${s}`;
  assert.equal((await get('/halqa/hq-fajr/roster', raised)).status, 401);
  void p;
  // a token signed with any other key is refused
  assert.equal((await worker.fetch(new Request('https://x/api/hifz/me/today', { headers: { authorization: `Bearer ${token(`amina|${later}`, 'not-the-env-secret')}` } }), env)).status, 401);
});

await ok('a student cannot call staff routes, and an Ustadh or examiner out of scope is refused', async () => {
  for (const [m, p] of [['GET', '/halqa/hq-fajr/roster'], ['GET', '/halqa/hq-fajr/queue'], ['GET', '/learner/c%3Aamina/card'], ['POST', '/learner/c%3Aamina/placement'], ['POST', '/learner/c%3Aamina/note'], ['POST', '/halqa/hq-fajr/member'], ['GET', '/halqas']])
    for (const t of [T.amina, T.adult]) assert.equal((await call(m, p, t, m === 'POST' ? { gate: 'yes' } : undefined)).status, 403, `${m} ${p}`);
  assert.equal((await get('/halqa/hq-fajr/roster', T.bilal)).status, 403);
  assert.equal((await get('/learner/c%3Aamina/card', T.bilal)).status, 403);
  assert.equal((await post('/learner/c%3Aamina/placement', T.bilal, { gate: 'yes' })).status, 403);
  assert.equal((await post('/learner/c%3Aamina/placement', T.exam, { gate: 'yes' })).status, 403);   // an examiner does not place
  assert.equal((await get('/learner/c%3Aamina/card', T.exam)).status, 200);                           // but reads the card
  assert.equal((await get('/halqas', T.bilal)).halqas.some((h) => h.id === 'hq-fajr'), false);
});

let today;
await ok('acceptance 1: the Ustadh places a child; the plan shows the band\'s sabaq and a manzil slice', async () => {
  assert.equal((await get('/me/today', T.amina)).placement, true);   // before placement: no parts yet
  const credited = [{ s1: 1, a1: 1, s2: 1, a2: 7 }, ...[114, 113, 112, 111, 110, 109, 108, 107, 106, 105].map(surah)];
  const r = await post('/learner/c%3Aamina/placement', T.yusuf, { gate: 'yes', plan: { band: 'b3', start: 'juz30', daysPerWeek: 2 }, credited, note: 'Reads soundly', day });
  assert.equal(r.ok, true); assert.equal(r.plan.band, 'b3');
  const c = await get(`/learner/c%3Aamina/card?day=${day}`, T.yusuf);
  assert.equal(c.member.status, 'active'); assert.equal(c.linesPerDay, 3);
  assert.equal(c.today.sabaq.s1, 104); assert.ok(c.today.sabaq.lines <= 3);
  assert.ok(c.today.manzil && c.today.manzil.lines > 0);
  assert.equal(c.placement.heard_by, 'yusuf');
  today = await get(`/me/today?day=${day}`, T.amina);
  assert.equal(today.member, true); assert.equal(today.young, true); assert.equal(today.halqa.ustadh, 'Your Ustadh');   // phase 1c: never a staff name on a student's screen
  assert.equal(JSON.stringify(today).includes('Yusuf'), false);
  assert.deepEqual(today.parts.map((p) => p.part), ['sabaq', 'manzil']);   // no sabqi before the first lessons
  assert.equal(JSON.stringify(today).includes('deduct'), false);   // no rubric to a student
  assert.equal(JSON.stringify(today).includes('maxHifzErrors'), false);
});

let sabaqId;
await ok('acceptance 2: each part opens from Today and its result reaches the Ustadh\'s queue, linked to its session row', async () => {
  // stage two earlier lessons, so all three parts are there today
  HIFZ.exec(`INSERT INTO lesson (learner, day, part, range_from, range_to, heard_by, verdict, created) VALUES
    ('c:amina', '${back(3)}', 'sabaq', '105:1', '105:5', 'ai', 'confirmed', '${back(3)} 10:00:00'), ('c:amina', '${back(1)}', 'sabaq', '104:1', '104:9', 'ai', 'confirmed', '${back(1)} 10:00:00')`);
  HIFZ.exec(`UPDATE hifz_map SET confirmed = heard WHERE learner = 'c:amina'`);
  // mark 104 as held (it was yesterday's lesson)
  const card0 = await get(`/me/today?day=${day}`, T.amina);
  assert.deepEqual(card0.parts.map((p) => p.part), ['sabaq', 'sabqi', 'manzil']);
  for (const p of card0.parts) {
    const res = { tally: good(), weakAyahs: [] };
    const body = lessonPayload({ part: p.part, range: p, res, sessionRef: `QC-L1-${p.part}`, day });
    const r = await post('/me/lesson', T.amina, body);
    assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.verdict, 'pass');
    if (p.part === 'sabaq') { sabaqId = r.id; assert.equal(r.provisional, true); }
  }
  const after = await get(`/me/today?day=${day}`, T.amina);
  assert.ok(after.parts.every((p) => p.done));
  const q = await get('/halqa/hq-fajr/queue', T.yusuf);
  const item = q.queue.find((x) => x.id === sabaqId);
  assert.ok(item); assert.equal(item.session, 'QC-L1-sabaq'); assert.equal(item.name, 'Amina K.');
  const ro = await get(`/halqa/hq-fajr/roster?day=${day}`, T.yusuf);
  const a = ro.members.find((m) => m.learner === 'c:amina');
  assert.deepEqual(a.today, { sabaq: 'done', sabqi: 'done', manzil: 'done' });
  // a range that is not today's is refused
  assert.equal((await post('/me/lesson', T.amina, { part: 'sabaq', range: surah(2), tally: good(), day })).status, 409);
});

await ok('acceptance 3: a provisional sabaq becomes confirmed only by a staff action, and the audit shows who', async () => {
  let c = await get(`/learner/c%3Aamina/card?day=${day}`, T.yusuf);
  assert.equal(c.lessons.find((l) => l.id === sabaqId).verdict, 'pass');
  assert.equal((await post(`/lesson/${sabaqId}/confirm`, T.amina)).status, 403);
  assert.equal((await post(`/lesson/${sabaqId}/confirm`, T.bilal)).status, 403);
  assert.equal((await post(`/lesson/${sabaqId}/confirm`, T.exam)).status, 403);
  assert.equal((await post(`/lesson/${sabaqId}/confirm`, T.yusuf, { day })).ok, true);
  assert.equal((await post(`/lesson/${sabaqId}/confirm`, T.yusuf, { day })).status, 409);   // only once
  c = await get(`/learner/c%3Aamina/card?day=${day}`, T.yusuf);
  assert.equal(c.lessons.find((l) => l.id === sabaqId).verdict, 'confirmed');
  assert.ok(c.lessons.some((l) => l.part === 'ard' && l.heard_by === 'yusuf' && l.verdict === 'confirmed'));
  const au = await get(`/audit?target=lesson:${sabaqId}`, T.head);
  assert.equal(au.audit[0].who, 'ustadh:yusuf'); assert.equal(au.audit[0].action, 'lesson.confirm');
  assert.equal((await get('/halqa/hq-fajr/queue', T.yusuf)).queue.some((x) => x.id === sabaqId), false);
  // and sending back: the ayahs are no longer heard, so the lesson comes back
  const id = Number(HIFZ.db.prepare("INSERT INTO lesson (learner, day, part, range_from, range_to, heard_by, verdict) VALUES ('c:amina', ?, 'sabaq', '103:1', '103:3', 'ai', 'pass')").run(back(2)).lastInsertRowid);
  assert.equal((await post(`/lesson/${id}/sendback`, T.yusuf, { note: 'Rushed' })).ok, true);
  assert.equal((await get(`/audit?target=lesson:${id}`, T.head)).audit[0].action, 'lesson.sendback');
});

await ok('acceptance 4: the sabqi and manzil brakes fire on staged data, and the Ustadh can override them', async () => {
  // yahya: placed with Juz 30 held up to An-Naba's start; a weak sabqi yesterday
  assert.equal((await post('/learner/c%3Ayahya/placement', T.yusuf, { gate: 'yes', plan: { band: 'b5', start: 'juz30', daysPerWeek: 5 }, credited: [{ s1: 1, a1: 1, s2: 1, a2: 7 }, { s1: 79, a1: 1, s2: 114, a2: 6 }], day })).ok, true);
  const full = (await get(`/learner/c%3Ayahya/card?day=${day}`, T.yusuf)).today.sabaq;
  HIFZ.db.prepare("INSERT INTO lesson (learner, day, part, range_from, range_to, heard_by, verdict, created) VALUES ('c:yahya', ?, 'sabqi', '79:1', '79:20', 'ai', 'repeat', ?)").run(back(1), `${back(1)} 18:00:00`);
  let c = await get(`/learner/c%3Ayahya/card?day=${day}`, T.yusuf);
  assert.equal(c.brakes.halve, true); assert.equal(c.today.sabaq.halved, true); assert.ok(c.today.sabaq.lines <= full.lines / 2 + 0.01 && c.today.sabaq.lines < full.lines);
  assert.equal((await post('/learner/c%3Ayahya/plan', T.yusuf, { plan: { brakes: { sabqi: false } }, reason: 'Ustadh: he knows it, keep the full lesson' })).ok, true);
  c = await get(`/learner/c%3Ayahya/card?day=${day}`, T.yusuf);
  assert.equal(c.brakes.halve, false); assert.equal(c.today.sabaq.lines, full.lines);
  // two weak manzil checks this week: dohr (no new lesson), until the Ustadh releases it
  for (const d of [back(4), back(2)]) HIFZ.db.prepare("INSERT INTO lesson (learner, day, part, range_from, range_to, heard_by, verdict, created) VALUES ('c:yahya', ?, 'manzil', '80:1', '80:42', 'ai', 'repeat', ?)").run(d, `${d} 18:00:00`);
  c = await get(`/learner/c%3Ayahya/card?day=${day}`, T.yusuf);
  assert.equal(c.brakes.dohr, true); assert.equal(c.today.sabaq, null);
  const st = await get(`/me/today?day=${day}`, T.yahya);
  assert.equal(st.dohr, true); assert.equal(st.parts.some((p) => p.part === 'sabaq'), false);
  assert.equal((await get(`/halqa/hq-fajr/roster?day=${day}`, T.yusuf)).members.find((m) => m.learner === 'c:yahya').dohr, true);
  assert.equal((await post('/learner/c%3Ayahya/release', T.yusuf)).ok, true);
  c = await get(`/learner/c%3Ayahya/card?day=${day}`, T.yusuf);
  assert.equal(c.brakes.dohr, false); assert.ok(c.today.sabaq);
  assert.ok(c.versions.length >= 3 && c.versions[0].reason.startsWith('Dohr released'));
  // a weak manzil through the API also puts its page on the weak list
  const t = await get(`/me/today?day=${day}`, T.yahya);
  const mz = t.parts.find((p) => p.part === 'manzil');
  const r = await post('/me/lesson', T.yahya, lessonPayload({ part: 'manzil', range: mz, res: { tally: weak(), weakAyahs: [`${mz.s1}:${mz.a1}`] }, sessionRef: 'QC-x', day }));
  assert.equal(r.verdict, 'repeat');
  assert.ok((await get(`/learner/c%3Ayahya/card?day=${day}`, T.yusuf)).lists.some((l) => l.kind === 'weak'));
});

let examId;
await ok('acceptance 5: the juz exam opens only when the whole juz is confirmed; questions drawn by the server, hidden until released', async () => {
  assert.equal((await post('/learner/c%3Aamina/exam', T.yusuf, { juz: 30 })).status, 409);    // Juz 30 is not all confirmed
  assert.equal((await post('/learner/c%3Ayahya/exam', T.yusuf, { juz: 30 })).status, 409);    // An-Naba is not held yet
  // stage: An-Naba heard by the Sheikh and confirmed at the 'ard
  const id = Number(HIFZ.db.prepare("INSERT INTO lesson (learner, day, part, range_from, range_to, heard_by, verdict) VALUES ('c:yahya', ?, 'sabaq', '78:1', '78:40', 'ai', 'pass')").run(back(1)).lastInsertRowid);
  assert.equal((await post(`/lesson/${id}/confirm`, T.yusuf)).ok, true);
  assert.ok((await get(`/halqa/hq-fajr/roster?day=${day}`, T.yusuf)).members.find((m) => m.learner === 'c:yahya').examReady.includes(30));
  assert.equal((await post('/learner/c%3Ayahya/exam', T.amina, { juz: 30 })).status, 403);
  const b = await post('/learner/c%3Ayahya/exam', T.yusuf, { juz: 30 });
  assert.equal(b.ok, true); examId = b.id;
  assert.equal((await post('/learner/c%3Ayahya/exam', T.yusuf, { juz: 30 })).status, 409);   // booked once
  let s = await get('/me/exam', T.yahya);
  assert.equal(s.exam.id, examId); assert.deepEqual(s.exam.questions, []);
  let e = await get(`/exam/${examId}`, T.yusuf);
  assert.equal(e.exam.questions, null);                         // not drawn before the exam opens
  assert.equal((await post(`/exam/${examId}/open`, T.amina)).status, 403);
  e = await post(`/exam/${examId}/open`, T.yusuf);
  assert.equal(e.exam.questions.length, 3);
  const r30 = P.juzRange(30);
  for (const q of e.exam.questions) { const g = P.fromKeys(q); assert.ok(g.from >= r30.from && g.to <= r30.to); }
  const again = await post(`/exam/${examId}/open`, T.yusuf);
  assert.deepEqual(again.exam.questions, e.exam.questions);     // drawn once, tied to the exam
  s = await get('/me/exam', T.yahya);
  assert.deepEqual(s.exam.questions, []);                       // still hidden from the student
  assert.equal((await get('/me/exam', T.amina)).exam, null);
  assert.equal((await post(`/exam/${examId}/release`, T.yusuf, { q: 1 })).released, 1);
  s = await get('/me/exam', T.yahya);
  assert.equal(s.exam.questions.length, 1); assert.equal(s.exam.questions[0].s1, e.exam.questions[0].s1);
  assert.equal(JSON.stringify(s).includes('deduct'), false);
});

await ok('acceptance 6: the grade of record equals examScore of the taps; the Sheikh\'s pre-mark is kept apart', async () => {
  const taps = [{ q: 1, kind: 'tanbih', pos: '4' }, { q: 1, kind: 'tanbih', pos: '4' }, { q: 2, kind: 'lahnKhafi', pos: '7', rule: 'ghunna' }, { q: 2, kind: 'lahnKhafi', pos: '9', rule: 'ghunna' }, { q: 2, kind: 'lahnKhafi', pos: '12', rule: 'madd' }, { q: 3, kind: 'hesitation', pos: '2' }, { q: 3, kind: 'fath', pos: '15' }, { q: 3, kind: 'adaa', pos: '' }];
  assert.equal((await post(`/exam/${examId}/tap`, T.amina, taps[0])).status, 403);
  assert.equal((await post(`/exam/${examId}/tap`, T.bilal, taps[0])).status, 403);
  assert.equal((await post(`/exam/${examId}/tap`, T.yusuf, { q: 9, kind: 'fath' })).status, 400);
  assert.equal((await post(`/exam/${examId}/tap`, T.yusuf, { q: 1, kind: 'wrong' })).status, 400);   // the Sheikh's categories are not examiner marks
  let last;
  for (const t of taps) last = await post(`/exam/${examId}/tap`, T.yusuf, t);
  await post(`/exam/${examId}/tap`, T.yusuf, { q: 3, kind: 'skip', pos: '20' });
  last = await post(`/exam/${examId}/untap`, T.yusuf);       // undo the last mark
  assert.deepEqual(last.score, examScore(taps, RUBRIC));     // live score, the same function
  assert.equal((await post(`/exam/${examId}/premark`, T.yusuf, { premark: { words: 41, first: 40, prompts: 0, grade: 'Excellent' } })).ok, true);
  assert.equal((await post(`/exam/${examId}/grade`, T.amina)).status, 403);
  const g = await post(`/exam/${examId}/grade`, T.yusuf);
  const want = examScore(taps, RUBRIC);
  assert.deepEqual(g.score, want);
  assert.equal(want.sections.tajweed, RUBRIC.sections.tajweed - 2 * RUBRIC.deduct.lahnKhafi.points);   // ghunna once, madd once
  const e = await get(`/exam/${examId}`, T.yusuf);
  assert.equal(e.taps.filter((t) => t.rule === 'ghunna').length, 2);
  assert.equal(e.exam.total, want.total); assert.equal(e.exam.band, want.band);
  assert.deepEqual(e.exam.sections, { hifz: want.sections.hifz, tajweed: want.sections.tajweed, adaa: want.sections.adaa });
  assert.equal(e.exam.premark.grade, 'Excellent');           // stored beside, never blended
  assert.equal(want.passed, true);
  assert.equal((await post(`/exam/${examId}/tap`, T.yusuf, taps[0])).status, 409);   // graded: no more marks
});

let code;
await ok('acceptance 7: a pass issues a certificate; /verify shows only the minimum fields; revoking changes the result', async () => {
  assert.equal((await post(`/exam/${examId}/certify`, T.amina, {})).status, 403);
  assert.equal((await post(`/exam/${examId}/certify`, T.exam, {})).status, 403);   // not this exam's examiner
  const c = await post(`/exam/${examId}/certify`, T.yusuf, {});
  assert.equal(c.ok, true); code = c.code;
  assert.match(code, /^TA-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);
  assert.equal((await post(`/exam/${examId}/certify`, T.yusuf, {})).status, 409);   // one per exam
  const v = await get(`/verify/${code}`);                       // no sign-in
  assert.equal(v.status, 'valid');
  assert.deepEqual(Object.keys(v).sort(), ['band', 'code', 'date', 'examiner', 'name', 'ok', 'scope', 'status', 'title']);
  assert.equal(v.name, 'Yahya S.'); assert.equal(v.examiner, 'Ustadh Yusuf'); assert.equal(v.scope, 'Juz 30');
  assert.equal(v.title, "Ta'aleem Hifz Assessment Certificate: Juz 30 ('Amma)");
  assert.equal(JSON.stringify(v).includes('yahya'), false);    // no username
  assert.equal((await get(`/verify/${code.toLowerCase().replace(/-/g, '')}`)).status, 'valid');   // typed loosely
  assert.equal((await get('/verify/TA-00000-00000')).status, 'unknown');
  assert.equal((await post(`/certificate/${code}/revoke`, T.yusuf, { reason: 'x' })).status, 403);
  assert.equal((await post(`/certificate/${code}/revoke`, T.head, { reason: 'Issued in error' })).ok, true);
  const r = await get(`/verify/${code}`);
  assert.equal(r.status, 'revoked'); assert.equal(JSON.stringify(r).includes('Issued in error'), false);
  assert.ok((await get(`/audit?target=${code}`, T.head)).audit.some((x) => x.action === 'certificate.issue' && x.who === 'ustadh:yusuf'));
});

await ok('retakes: "Not yet" gets no certificate, puts the question pages on the weak list, and waits the retake days', async () => {
  HIFZ.exec("UPDATE hifz_map SET confirmed = (SELECT confirmed FROM hifz_map WHERE learner = 'c:yahya') WHERE learner = 'c:amina'");
  const b = await post('/learner/c%3Aamina/exam', T.yusuf, { juz: 30 });
  assert.equal(b.ok, true, JSON.stringify(b));
  await post(`/exam/${b.id}/open`, T.yusuf);
  for (let i = 0; i < 20; i++) await post(`/exam/${b.id}/tap`, T.yusuf, { q: 1 + (i % 3), kind: 'fath', pos: String(i) });
  const g = await post(`/exam/${b.id}/grade`, T.yusuf);
  assert.equal(g.score.passed, false); assert.equal(g.score.band, 'Not yet');
  assert.equal((await post(`/exam/${b.id}/certify`, T.yusuf, {})).status, 409);
  assert.equal((await post('/learner/c%3Aamina/exam', T.yusuf, { juz: 30 })).status, 409);   // too soon
  assert.ok((await get(`/learner/c%3Aamina/card?day=${day}`, T.yusuf)).lists.filter((l) => l.kind === 'weak' && /exam/.test(l.note)).length >= 1);
  HIFZ.db.prepare("UPDATE exam SET graded = datetime('now', '-8 days') WHERE id = ?").run(b.id);
  const r = await post('/learner/c%3Aamina/exam', T.yusuf, { juz: 30 });
  assert.equal(r.ok, true); assert.equal(r.attempt, 2);
});

await ok('acceptance 9: no audio leaves the device: the lesson payload is numbers, a range and a session id; extra fields are not kept', async () => {
  const p = lessonPayload({ part: 'sabaq', range: { s1: 1, a1: 1, s2: 1, a2: 7 }, res: { tally: { ...good(), audio: 'x' }, weakAyahs: ['1:3'], spots: [{ audio: 'blob:' }], ms: 9 }, sessionRef: 'QC-1', day });
  assert.deepEqual(Object.keys(p).sort(), ['day', 'errors', 'listener', 'part', 'range', 'session_ref', 'tally']);
  assert.deepEqual(Object.keys(p.tally).sort(), ['back', 'first', 'hint', 'prompt', 'tajweed', 'unclear', 'words', 'wrong']);
  for (const v of Object.values(p.tally)) assert.equal(typeof v, 'number');
  const lessonCalls = sent.filter((x) => x.path === '/me/lesson');
  assert.ok(lessonCalls.length >= 4 && lessonCalls.every((x) => x.raw.length < 2000 && !/audio|blob:|data:|base64|webm|wav/i.test(x.raw)));
  // a device that sends more: nothing beyond the tally numbers is stored
  const t = await get(`/me/today?day=${day}`, T.yahya);
  const sq = t.parts.find((x) => x.part === 'sabqi');
  await post('/me/lesson', T.yahya, { ...lessonPayload({ part: 'sabqi', range: sq, res: { tally: good() }, sessionRef: 'QC-2', day }), audio: 'data:audio/webm;base64,AAAA', tally: { ...good(), audio: 'AAAA' } });
  const row = HIFZ.db.prepare("SELECT * FROM lesson WHERE learner = 'c:yahya' AND part = 'sabqi' ORDER BY id DESC LIMIT 1").get();
  assert.equal(JSON.stringify(row).includes('AAAA'), false);
  // and no page module of the halqa records or uploads sound
  for (const f of fs.readdirSync(new URL('../src/lib/hifz/', import.meta.url))) {
    const src = fs.readFileSync(new URL(`../src/lib/hifz/${f}`, import.meta.url), 'utf8');
    assert.equal(/MediaRecorder|getUserMedia|AudioContext|FormData/.test(src), false, f);
  }
});

await ok('the token cache and the rubric never reach a student, and /verify needs no sign-in but nothing else is public', async () => {
  for (const p of ['/me/today', '/me/map', '/me/exam']) {
    const r = await get(`${p}?day=${day}`, T.yahya);
    assert.equal(/token_cache|payload/.test(JSON.stringify(r)), false);
    assert.equal(/deduct|maxHifzErrors|retakeDays/.test(JSON.stringify(r)), false);
  }
  assert.equal((await get('/me/today')).status, 401);
  assert.equal((await get('/halqas')).status, 401);
  assert.equal(fs.readFileSync(new URL('../cloudflare/hifz-api.js', import.meta.url), 'utf8').includes('token_cache'), false);
});

await ok('the owner as head creates a halqa, names themselves its Ustadh, and teaches it', async () => {
  const owner = token(`staff:issah_nazif|head|m|*|${later}`);
  assert.equal((await post('/staff/name', owner, { name: 'Issah' })).name, 'Ustadh Issah');
  assert.equal((await post('/halqa', owner, { id: 'hq-issah', name: 'Halqa An-Nur', audience: 'children', ustadh: 'issah_nazif' })).ok, true);
  assert.equal((await post('/halqa/hq-issah/member', owner, { username: 'zayd', name: 'Zayd H.', age: '10-11' })).ok, true);
  assert.equal((await post('/learner/c%3Azayd/placement', owner, { gate: 'yes', plan: { band: 'b5' }, creditedJuz: [30], day })).ok, true);
  const ro = await get(`/halqa/hq-issah/roster?day=${day}`, owner);
  assert.equal(ro.halqa.ustadhName, 'Ustadh Issah'); assert.ok(ro.members[0].examReady.includes(30));
  const b = await post('/learner/c%3Azayd/exam', owner, { juz: 30 });
  await post(`/exam/${b.id}/open`, owner);
  await post(`/exam/${b.id}/grade`, owner);
  const c = await post(`/exam/${b.id}/certify`, owner, {});
  assert.equal((await get(`/verify/${c.code}`)).examiner, 'Ustadh Issah');
  assert.equal((await get('/me/today', token(`zayd|${later}`))).halqa.ustadh, 'Your Ustadh');
});

// ── phase 1b: the Sheikh listens ──
const S = { bakr: token(`bakr|${later}`), dawud: token(`dawud|${later}`), ilyas: token(`ilyas|${later}`) };
const lessonRow = (id) => HIFZ.db.prepare('SELECT * FROM lesson WHERE id = ?').get(id);
const juzConf = async (tok, j) => (await get('/me/map', tok)).juz[j - 1].confirmed;
let bakrSabaq;
await ok('1b: a Sheikh halqa places a new member at the default start, so they can begin at once', async () => {
  assert.equal(listenerOf({ settings_json: '{}' }, {}), 'sheikh');
  assert.equal(listenerOf({ settings_json: '{"listener":"ustadh"}' }, {}), 'ustadh');
  assert.equal(listenerOf({ settings_json: '{}' }, { ustadh_hears: 1 }), 'ustadh');
  assert.equal(bandOfAge('u10'), 'b3'); assert.equal(bandOfAge('12-14'), 'b8');
  assert.equal((await post('/halqa', T.head, { id: 'hq-dhuhr', name: 'Halqa Adh-Dhuhr', audience: 'children', gender: 'm', ustadh: 'yusuf' })).ok, true);
  for (const [u, nm, age] of [['bakr', 'Bakr T.', '10-11'], ['dawud', 'Dawud R.', 'u10'], ['ilyas', 'Ilyas M.', '12-14']]) {
    const r = await post('/halqa/hq-dhuhr/member', T.head, { username: u, name: nm, age });
    assert.equal(r.placed, true, u);
  }
  const c = await get(`/learner/c%3Abakr/card?day=${day}`, T.yusuf);
  assert.equal(c.member.status, 'active'); assert.equal(c.plan.band, 'b5'); assert.equal(c.plan.start, 'juz30'); assert.equal(c.placement.heard_by, 'sheikh');
  assert.equal(c.listener, 'sheikh');
  assert.equal((await get(`/learner/c%3Adawud/card?day=${day}`, T.yusuf)).plan.band, 'b3');
  assert.ok((await get('/audit?target=c:bakr', T.head)).audit.some((a) => a.who === 'sheikh' && a.action === 'placement.default'));
  const t = await get(`/me/today?day=${day}`, S.bakr);
  assert.equal(t.listener, 'sheikh'); assert.equal(t.placement, undefined); assert.equal(t.parts[0].part, 'sabaq');
  // the Ustadh can still re-place
  assert.equal((await post('/learner/c%3Abakr/placement', T.yusuf, { gate: 'yes', plan: { band: 'b5', start: 'juz30', daysPerWeek: 5 }, day })).ok, true);
});

await ok('1b: in Sheikh mode a passed sabaq is confirmed at once (heard_by ai, confirmed by the Sheikh, audited), and nothing waits', async () => {
  const t = await get(`/me/today?day=${day}`, S.bakr);
  const sab = t.parts.find((p) => p.part === 'sabaq');
  const before = await juzConf(S.bakr, 1);
  const r = await post('/me/lesson', S.bakr, lessonPayload({ part: 'sabaq', range: sab, res: { tally: good(20) }, sessionRef: 'QC-b1', day }));
  assert.equal(r.ok, true); assert.equal(r.verdict, 'pass'); assert.equal(r.provisional, false); assert.equal(r.heardBy, 'sheikh');
  bakrSabaq = r.id;
  const row = lessonRow(r.id);
  assert.equal(row.heard_by, 'ai'); assert.equal(row.verdict, 'confirmed'); assert.equal(row.confirmed_by, 'sheikh');
  assert.ok((await juzConf(S.bakr, 1)) > before);   // the map: confirmed
  const au = await get(`/audit?target=lesson:${r.id}`, T.head);
  assert.equal(au.audit[0].who, 'sheikh'); assert.equal(au.audit[0].action, 'lesson.confirm');
  const q = await get('/halqa/hq-dhuhr/queue', T.yusuf);
  assert.equal(q.waiting.length, 0);
  assert.ok(q.heard.some((x) => x.id === r.id && x.name === 'Bakr T.'));
  const after = await get(`/me/today?day=${day}`, S.bakr);
  const sb = after.parts.find((p) => p.part === 'sabaq');
  assert.equal(sb.done, true); assert.equal(sb.verdict, 'confirmed');
  assert.equal((await post(`/lesson/${r.id}/confirm`, T.yusuf)).status, 409);   // nothing to confirm
});

await ok('1b: "I\'ll hear this student myself": the step-in toggle makes that one student provisional again, Phase 1 style', async () => {
  assert.equal((await post('/learner/c%3Adawud/stepin', S.dawud, { on: true })).status, 403);
  assert.equal((await post('/learner/c%3Adawud/stepin', T.bilal, { on: true })).status, 403);
  assert.equal((await post('/learner/c%3Adawud/stepin', T.yusuf, { on: true })).listener, 'ustadh');
  assert.ok((await get('/audit?target=c:dawud', T.head)).audit.some((a) => a.who === 'ustadh:yusuf' && a.action === 'member.stepin'));
  const ro = await get(`/halqa/hq-dhuhr/roster?day=${day}`, T.yusuf);
  assert.equal(ro.halqa.listener, 'sheikh');
  assert.deepEqual(ro.members.map((m) => [m.learner, m.listener]), [['c:bakr', 'sheikh'], ['c:dawud', 'ustadh'], ['c:ilyas', 'sheikh']]);
  const t = await get(`/me/today?day=${day}`, S.dawud);
  assert.equal(t.listener, 'ustadh');
  const sab = t.parts.find((p) => p.part === 'sabaq');
  const r = await post('/me/lesson', S.dawud, lessonPayload({ part: 'sabaq', range: sab, res: { tally: good(15) }, sessionRef: 'QC-d1', day }));
  assert.equal(r.provisional, true); assert.equal(r.heardBy, 'ustadh');
  assert.equal(lessonRow(r.id).verdict, 'pass'); assert.equal(lessonRow(r.id).confirmed_by, null);
  assert.equal(await juzConf(S.dawud, 1), 0);   // heard, not confirmed
  const q = await get('/halqa/hq-dhuhr/queue', T.yusuf);
  assert.deepEqual(q.waiting.map((x) => x.id), [r.id]);
  assert.equal((await post('/me/exam/start', S.dawud, {})).status, 409);   // the Ustadh holds his exams
  assert.equal((await post(`/lesson/${r.id}/confirm`, T.yusuf, { day })).ok, true);
  assert.equal(lessonRow(r.id).confirmed_by, 'yusuf');
  assert.equal((await post('/learner/c%3Adawud/stepin', T.yusuf, { on: false })).listener, 'sheikh');
  // and a whole halqa switched to the Ustadh: a fresh lesson stays provisional (hq-fajr, acceptance 2 and 3 above)
  assert.equal((await get('/halqa/hq-fajr/queue', T.yusuf)).listener, 'ustadh');
});

await ok('1b: the Ustadh sends back a lesson the Sheikh heard: it is un-confirmed, audited, and comes back', async () => {
  assert.equal((await post(`/lesson/${bakrSabaq}/sendback`, S.bakr)).status, 403);
  assert.equal((await post(`/lesson/${bakrSabaq}/sendback`, T.bilal)).status, 403);
  const c0 = await juzConf(S.bakr, 1);
  assert.equal((await post(`/lesson/${bakrSabaq}/sendback`, T.yusuf, { day, note: 'Rushed the madd' })).ok, true);
  assert.equal(lessonRow(bakrSabaq).verdict, 'sent_back');
  assert.ok((await juzConf(S.bakr, 1)) < c0);
  const m = await get('/me/map', S.bakr);
  assert.equal(m.juz[0].memorised, 0);
  const au = await get(`/audit?target=lesson:${bakrSabaq}`, T.head);
  assert.equal(au.audit[0].who, 'ustadh:yusuf'); assert.equal(au.audit[0].action, 'lesson.sendback');
  assert.equal((await get('/halqa/hq-dhuhr/queue', T.yusuf)).heard.some((x) => x.id === bakrSabaq), false);
  assert.equal((await post(`/lesson/${bakrSabaq}/sendback`, T.yusuf)).status, 409);   // once
  assert.equal((await get(`/me/today?day=${day}`, S.bakr)).parts.find((p) => p.part === 'sabaq').done, false);
});

let sheikhExam;
await ok('1b: a finished juz holds new lessons until its exam; the Sheikh runs it and examScore grades it (mode sheikh)', async () => {
  assert.deepEqual(sheikhTaps(1, { words: 40, wrong: 3, prompt: 1, hint: 1, tajweed: 2 }, { expectedAyahs: 5, ayahs: 4 }).map((t) => t.kind).sort(),
    ['fath', 'fath', 'lahnKhafi', 'lahnKhafi', 'skip', 'tanbih']);
  assert.equal(sheikhTaps(2, { words: 0 }, { expectedAyahs: 3 }).filter((t) => t.kind === 'skip').length, 3);
  // ilyas holds Al-Fatihah and Juz 30 (credited by the Ustadh), and An-Naba was his last lesson
  assert.equal((await post('/learner/c%3Ailyas/placement', T.yusuf, { gate: 'yes', plan: { band: 'b8', start: 'juz30', daysPerWeek: 5 }, credited: [{ s1: 1, a1: 1, s2: 1, a2: 7 }], creditedJuz: [30], day })).ok, true);
  HIFZ.db.prepare("INSERT INTO lesson (learner, day, part, range_from, range_to, heard_by, verdict, confirmed_by, created) VALUES ('c:ilyas', ?, 'sabaq', '78:1', '78:40', 'ai', 'confirmed', 'sheikh', ?)").run(back(1), `${back(1)} 10:00:00`);
  let t = await get(`/me/today?day=${day}`, S.ilyas);
  assert.equal(t.examGate, 30); assert.equal(t.parts.some((p) => p.part === 'sabaq'), false);
  assert.equal(t.exam.state, 'ready'); assert.equal(t.exam.juz, 30);
  assert.equal((await get(`/halqa/hq-dhuhr/roster?day=${day}`, T.yusuf)).members.find((m) => m.learner === 'c:ilyas').examGate, 30);
  const st = await post('/me/exam/start', S.ilyas, { juz: 30 });
  assert.equal(st.ok, true); assert.equal(st.exam.state, 'open'); assert.equal(st.exam.of, 3); assert.equal(st.exam.q.q, 1);
  sheikhExam = st.exam.id;
  const row = HIFZ.db.prepare('SELECT * FROM exam WHERE id = ?').get(sheikhExam);
  assert.equal(row.mode, 'sheikh'); assert.equal(row.examiners, 'sheikh'); assert.equal(row.status, 'open');
  const qs = JSON.parse(row.questions_json), r30 = P.juzRange(30);
  for (const q of qs) assert.ok(q.from >= r30.from && q.to <= r30.to);
  assert.deepEqual((await post('/me/exam/start', S.ilyas, { juz: 30 })).exam.id, sheikhExam);   // the same exam, not a second
  assert.equal((await post('/me/exam/answer', S.ilyas, { id: sheikhExam, q: 2, tally: good() })).status, 409);   // in order
  assert.equal((await post('/me/exam/answer', S.bakr, { id: sheikhExam, q: 1, tally: good() })).status, 404);    // not his
  const tallies = [{ words: 50, first: 49, wrong: 1, prompt: 0, hint: 0, tajweed: 0 }, { words: 45, first: 44, wrong: 1, prompt: 1, hint: 0, tajweed: 1 }, { words: 52, first: 52, wrong: 0, prompt: 0, hint: 0, tajweed: 2 }];
  const want = [];
  let res;
  for (const q of qs) {
    want.push(...sheikhTaps(q.q, tallies[q.q - 1], { expectedAyahs: q.to - q.from + 1, ayahs: q.to - q.from + 1 }));
    res = await post('/me/exam/answer', S.ilyas, { id: sheikhExam, q: q.q, tally: { ...tallies[q.q - 1], audio: 'AAAA' }, ayahs: q.to - q.from + 1 });
    assert.equal(res.ok, true, JSON.stringify(res));
  }
  assert.equal(res.done, true);
  const score = examScore(want, RUBRIC);
  assert.equal(res.passed, score.passed); assert.equal(score.passed, true);
  const g = HIFZ.db.prepare('SELECT * FROM exam WHERE id = ?').get(sheikhExam);
  assert.equal(g.status, 'graded'); assert.equal(g.total, score.total); assert.equal(g.band, score.band); assert.equal(g.examiners, 'sheikh');
  assert.equal(JSON.stringify(g).includes('AAAA'), false);
  assert.ok((await get(`/audit?target=${sheikhExam}`, T.head)).audit.some((a) => a.who === 'sheikh' && a.action === 'exam.grade'));
  // a pass unlocks the next juz; the certificate waits for the Ustadh
  t = await get(`/me/today?day=${day}`, S.ilyas);
  assert.equal(t.examGate, null); assert.ok(t.parts.some((p) => p.part === 'sabaq')); assert.equal(P.juzOf(P.fromKeys(t.parts[0]).from), 29);
  assert.equal(t.exam.state, 'passed'); assert.equal(t.exam.juz, 30);
  const ro = await get(`/halqa/hq-dhuhr/roster?day=${day}`, T.yusuf);
  assert.ok(ro.toSign.some((x) => x.id === sheikhExam && x.mode === 'sheikh'));
});

await ok('1b: a certificate is never issued without a staff signature, even after a pass with the Sheikh', async () => {
  assert.equal(HIFZ.db.prepare('SELECT COUNT(*) AS n FROM certificate WHERE exam_id = ?').get(sheikhExam).n, 0);   // nothing automatic
  assert.equal((await post(`/exam/${sheikhExam}/certify`, S.ilyas, {})).status, 403);   // the student
  assert.equal((await post(`/exam/${sheikhExam}/certify`, T.adult, {})).status, 403);
  assert.equal((await post(`/exam/${sheikhExam}/certify`, T.bilal, {})).status, 403);  // an Ustadh out of scope
  assert.equal((await post(`/exam/${sheikhExam}/certify`, T.exam, {})).status, 403);   // an examiner out of scope
  assert.equal((await post(`/exam/${sheikhExam}/certify`, token(`staff:sheikh|ustadh|m|*|${later}`), {})).status, 403);   // never 'sheikh'
  assert.equal(HIFZ.db.prepare('SELECT COUNT(*) AS n FROM certificate WHERE exam_id = ?').get(sheikhExam).n, 0);
  const c = await post(`/exam/${sheikhExam}/certify`, T.yusuf, {});   // the student's Ustadh signs with one tap
  assert.equal(c.ok, true, JSON.stringify(c));
  const v = await get(`/verify/${c.code}`);
  assert.equal(v.examiner, 'Ustadh Yusuf'); assert.equal(v.name, 'Ilyas M.');
  assert.equal(HIFZ.db.prepare('SELECT examiners FROM exam WHERE id = ?').get(sheikhExam).examiners, 'sheikh,yusuf');
  assert.ok((await get(`/audit?target=${c.code}`, T.head)).audit.some((a) => a.who === 'ustadh:yusuf' && a.action === 'certificate.issue'));
  assert.equal((await get(`/me/today?day=${day}`, S.ilyas)).exam, null);
});

await ok('1b: adults: an adult username can join (chosen, or typed a:), an adults\' halqa refuses a child, and the Sheikh hears an adult the same way', async () => {
  assert.equal((await post('/halqa/hq-other/member', T.head, { username: 'c:kid1' })).status, 400);
  assert.equal((await post('/halqa/hq-asr/member', T.head, { username: 'omar2', kind: 'adult' })).learner, 'a:omar2');
  const h = await post('/halqa/hq-dhuhr/member', T.head, { username: 'a:hana', name: 'Hana B.' });
  assert.equal(h.learner, 'a:hana'); assert.equal(h.placed, true);
  const hana = token(`adult:hana|${later}`);
  const ht = await get(`/me/today?day=${day}`, hana);
  assert.equal(ht.listener, 'sheikh'); assert.equal(ht.young, false);
  assert.deepEqual(ht.notes, []);   // a child's notes in the same halqa are never shown to her
  assert.equal(JSON.stringify(ht).includes('Bakr') || JSON.stringify(ht).includes('c:'), false);
  // umar, in the adults' halqa (the Sheikh listens, the default): placed at once, and his sabaq is confirmed by the Sheikh
  const t = await get(`/me/today?day=${day}`, T.adult);
  assert.equal(t.member, true); assert.equal(t.listener, 'sheikh');
  const sab = t.parts.find((p) => p.part === 'sabaq');
  assert.equal((await get('/learner/a%3Aumar/card', T.head)).plan.band, 'b15');
  const r = await post('/me/lesson', T.adult, lessonPayload({ part: 'sabaq', range: sab, res: { tally: good(60) }, sessionRef: 'QL-u1', day }));
  assert.equal(r.heardBy, 'sheikh'); assert.equal(r.provisional, false);
  const m = await get('/me/map', T.adult);
  assert.ok(m.juz[0].confirmed > 0); assert.deepEqual(m.exams, []); assert.deepEqual(m.certificates, []);
  assert.equal((await get('/me/map', token(`adult:nobody|${later}`))).member, false);
});

console.log(`\n${n} checks passed`);
