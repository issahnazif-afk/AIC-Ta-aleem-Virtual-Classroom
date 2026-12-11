// Walks joining the Hifz Halqa by oneself (phase 1c) end to end, offline: the real Worker code (cloudflare/worker.js →
// hifz-api.js) against a local SQLite database made from cloudflare/hifz-schema.sql (scripts/lib/fake-d1.mjs).
// Never touches the live D1. Made-up secret and pass rule (the real ones stay in D1).
// Covers: the request and the one-open-request rule; the adaptive pre-assessment in the start order (Juz 30, 29, 28,
// then Al-Baqarah onward) and the start juz; credited ajza in the map; Approve (member, placement, listener); Approve
// all (skips "reading first"); Approve automatically; Decline; Change; section auto-creation; scope and student
// isolation; the sitting limits; and no staff name in any student-facing answer.
// Run: node scripts/check-hifz-enrol.mjs
import { createHmac, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import worker from '../cloudflare/worker.js';
import { fakeD1 } from './lib/fake-d1.mjs';
import * as P from '../src/lib/hifz/plan.mjs';
import * as E from '../src/lib/hifz/enrol.mjs';
import { readMap, juzSummary } from '../src/lib/hifz/map.mjs';

const SECRET = randomUUID() + randomUUID();
const b64 = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
const token = (payload) => `${b64(Buffer.from(payload, 'utf8'))}.${b64(createHmac('sha256', SECRET).update(payload, 'utf8').digest())}`;
const later = Date.now() + 864e5;
const RULE = { maxHifzErrorsPer5Lines: 2, fathAllowed: false };   // made up for the test

const HIFZ = fakeD1([new URL('../cloudflare/hifz-schema.sql', import.meta.url)]);
HIFZ.exec(`INSERT INTO settings (key, json) VALUES ('sabaq.pass', '${JSON.stringify(RULE)}')`);
const env = { TOKEN_SECRET: SECRET, HIFZ, DEBUG: process.env.DEBUG };
const day = new Date().toISOString().slice(0, 10);

const T = {
  head: token(`staff:issah_nazif|head|m|*|${later}`),
  yusuf: token(`staff:yusuf|ustadh|m|hq-boys|${later}`),
  bilal: token(`staff:bilal|ustadh|m|hq-elsewhere|${later}`),
  exam: token(`staff:ex1|examiner|m|*|${later}`),
};
const kid = (u) => token(`${u}|${later}`), adult = (u) => token(`adult:${u}|${later}`);
async function call(method, path, tok, body) {
  const headers = { origin: 'https://taaleem.ca' };
  if (tok) headers.authorization = `Bearer ${tok}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await worker.fetch(new Request(`https://taaleem.issahnazif.workers.dev/api/hifz${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }), env);
  return { status: r.status, ...(await r.json()) };
}
const get = (p, t) => call('GET', p, t), post = (p, t, b = {}) => call('POST', p, t, b);
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log(`ok  ${name}`); };
const good = (w = 40) => ({ words: w, first: w, wrong: 0, prompt: 0, hint: 0, unclear: 0, back: 0, tajweed: 0 });
const weak = (w = 40) => ({ words: w, first: Math.round(w / 2), wrong: 9, prompt: 3, hint: 0, unclear: 0, back: 0, tajweed: 0 });
const row = (id) => HIFZ.db.prepare('SELECT * FROM request WHERE id = ?').get(id);
const mapOf = (learner) => readMap(HIFZ.db.prepare('SELECT * FROM hifz_map WHERE learner = ?').get(learner) ?? null);
// every student-facing answer is checked for staff names (the Ustadh's username and his name on the roster)
const STAFF_NAMES = ['Yusuf', 'yusuf', 'Issah', 'issah_nazif', 'Bilal', 'bilal', 'ustadh_id', 'decided_by'];
const clean = (r, what) => { const s = JSON.stringify(r); for (const x of STAFF_NAMES) assert.equal(s.includes(x), false, `${what}: "${x}" in ${s.slice(0, 300)}`); return r; };
const sget = async (p, t) => clean(await get(p, t), p), spost = async (p, t, b) => clean(await post(p, t, b), p);
// recite every step of the pre-assessment: reading (passes unless readingFails), then per juz the given results
async function assess(tok, { readingFails = false, juz = {} } = {}) {
  let s = await spost('/me/enrol/begin', tok, {});
  const seen = [];
  for (let guard = 0; guard < 80 && s.ok && s.step && s.step.kind !== 'done' && s.step.kind !== 'later'; guard++) {
    const st = s.step;
    if (st.kind === 'reading') s = await spost('/me/enrol/answer', tok, { step: 'reading', tally: readingFails ? weak(30) : good(30) });
    else {
      seen.push({ juz: st.juz, q: st.q, range: st.range, listener: st.listener });
      const pass = (juz[st.juz] ?? [true, true])[st.q - 1] !== false;
      s = await spost('/me/enrol/answer', tok, { step: 'memory', q: st.q, tally: { ...(pass ? good() : weak()), audio: 'AAAA' } });
    }
  }
  return { last: s, seen };
}

// ── setup: the head's halqas, with Ustadh Yusuf's name on the roster ──
await post('/staff/name', T.head, { name: 'Issah Nazif' });
await post('/staff/name', T.yusuf, { name: 'Yusuf' });
assert.equal((await post('/halqa', T.head, { id: 'hq-boys', name: 'Hifz Halqa · Children · Brothers', audience: 'children', gender: 'm', ustadh: 'yusuf' })).ok, true);
assert.equal((await post('/halqa', T.head, { id: 'hq-little', name: 'Little ones', audience: 'children', gender: 'mixed', ustadh: 'yusuf' })).ok, true);

await ok('rules: the start order is 30, 29, 28, then Al-Baqarah onward; the start juz follows the held ajza', async () => {
  assert.deepEqual(E.START_ORDER.slice(0, 6), [30, 29, 28, 1, 2, 3]);
  assert.equal(E.START_ORDER.length, 30); assert.equal(new Set(E.START_ORDER).size, 30);
  const hs = (r) => ({ held: r.held, startJuz: r.startJuz });
  const R = (...xs) => xs.map(([juz, held]) => ({ juz, held }));
  assert.deepEqual(hs(E.placementOf([])), { held: [], startJuz: 30 });
  assert.deepEqual(hs(E.placementOf(R([30, true], [29, false]))), { held: [30], startJuz: 29 });
  assert.deepEqual(hs(E.placementOf(R([30, true], [29, true], [28, true], [1, false]))), { held: [28, 29, 30], startJuz: 1 });
  assert.deepEqual(hs(E.placementOf(R([30, true], [29, true], [28, true], [1, true]))), { held: [1, 28, 29, 30], startJuz: 2 });
  assert.deepEqual(hs(E.placementOf(R([30, true]), { readingFirst: true })), { held: [], startJuz: 30 });
  assert.equal(E.nextJuz([], 'none', 'end'), null); assert.equal(E.nextJuz([], 'some', 'end'), 30); assert.equal(E.nextJuz(R([30, true]), 'some', 'end'), null);
  assert.equal(E.nextJuz(R([30, true], [29, true], [28, true]), 'juz:5', 'end'), 1);
  assert.equal(E.nextJuz(R([30, false]), 'juz:5', 'end'), null);
  for (let i = 0; i < 2000; i++) { const d = E.drawReading(Math.random); const r = P.fromKeys(d); assert.ok(d.lines >= 2 && (d.lines <= 7 || r.to - r.from <= 1), JSON.stringify(d)); }
  assert.equal(E.juzList([3, 1, 2, 30]), '1–3 and 30'); assert.equal(E.juzList([30, 29, 28, 5]), '5 and 28–30');
  assert.equal(E.strongEar('none'), 'sheikh'); assert.equal(E.strongEar('base'), 'sheikh'); assert.equal(E.strongEar('sheikh-h'), 'sheikh-h');
  // new lessons for a student placed at Juz 28: At-Tahrim first (the juz30 order, begun there), then back to Al-Mujadilah
  const m = new Uint8Array(780);
  for (const j of [30, 29]) P.setBits(m, P.juzRange(j), true);
  const plan = P.normalisePlan({ start: 'juz30', from: P.startFromJuz(28), band: 'b5' });
  assert.equal(P.keyOf(P.nextSabaq(m, plan).from).s, 66);
  assert.equal(P.keyOf(P.nextSabaq(m, P.normalisePlan({ start: 'juz30', from: P.startFromJuz(1) })).from).s, 2);
  assert.equal(P.startFromJuz(30), null); assert.deepEqual(P.startFromJuz(29), { s: 77, a: 1 }); assert.deepEqual(P.startFromJuz(3), { s: 2, a: 253 });
  const segs = P.segments(plan), seen = new Set();
  for (const [a, b] of segs) for (let g = a; g <= b; g++) { assert.ok(!seen.has(g)); seen.add(g); }
  assert.equal(seen.size, 6236);
  // with no start ayah the order is unchanged
  assert.deepEqual(P.segments(P.normalisePlan({ start: 'juz30' }))[0], [0, 6]);
});

await ok('directions: from the beginning goes 1, 2, 3 … up; both tests the end side, then the beginning side; not sure tests 30 and 1 first', async () => {
  const hs = (r) => ({ held: r.held, startJuz: r.startJuz });
  const R = (...xs) => xs.map(([juz, held]) => ({ juz, held }));
  // from the beginning: Juz 1 (Al-Fatihah and the start of Al-Baqarah), then 2, 3, 4 …; a student holding 1–3 starts at Juz 4, forward
  assert.equal(E.nextJuz([], 'juz:10', 'start'), 1);
  assert.equal(E.nextJuz(R([1, true], [2, true]), 'juz:10', 'start'), 3);
  assert.equal(E.nextJuz(R([1, true], [2, true], [3, true], [4, false]), 'juz:10', 'start'), null);
  const fs = E.placementOf(R([1, true], [2, true], [3, true], [4, false]), { direction: 'start' });
  assert.deepEqual(hs(fs), { held: [1, 2, 3], startJuz: 4 }); assert.equal(fs.direction, 'from-start');
  assert.equal(E.placementOf([], { direction: 'start' }).startJuz, 1);
  // both: 30, 29 … down until a miss, then 1, 2 … up until a miss; new lessons go on where more is held
  assert.equal(E.nextJuz(R([30, true], [29, true], [28, false]), 'juz:30', 'both'), 1);
  assert.equal(E.nextJuz(R([30, true], [29, false], [1, true], [2, true]), 'juz:30', 'both'), 3);
  assert.equal(E.nextJuz(R([30, true], [29, false], [1, true], [2, false]), 'juz:30', 'both'), null);
  const b1 = E.placementOf(R([30, true], [29, false], [1, true], [2, true], [3, true], [4, false]), { direction: 'both' });
  assert.deepEqual(hs(b1), { held: [1, 2, 3, 30], startJuz: 4 }); assert.equal(b1.direction, 'from-start'); assert.deepEqual(b1.end, [30]); assert.deepEqual(b1.start, [1, 2, 3]);
  assert.ok(b1.note.includes('1 juz from the end and 3 from the beginning'));
  const b2 = E.placementOf(R([30, true], [29, true], [28, false], [1, true], [2, false]), { direction: 'both' });
  assert.deepEqual(hs(b2), { held: [1, 29, 30], startJuz: 28 }); assert.equal(b2.direction, 'from-end');
  // not sure: Juz 30, then Juz 1, then whichever side is held
  assert.equal(E.nextJuz([], 'juz:5', 'unsure'), 30);
  assert.equal(E.nextJuz(R([30, false]), 'juz:5', 'unsure'), 1);
  assert.equal(E.nextJuz(R([30, false], [1, true]), 'juz:5', 'unsure'), 2);
  assert.equal(E.nextJuz(R([30, true], [1, false]), 'juz:5', 'unsure'), 29);
  assert.equal(E.nextJuz(R([30, false], [1, false]), 'juz:5', 'unsure'), null);
  const u = E.placementOf(R([30, false], [1, true], [2, true], [3, false]), { direction: 'unsure' });
  assert.equal(u.direction, 'from-start'); assert.equal(u.startJuz, 3);
  assert.equal(E.placementOf(R([30, false], [1, false]), { direction: 'unsure' }).direction, 'from-end');
  // plan.mjs: from the beginning moves forward in ayah order through Al-Baqarah; from a later juz it begins there
  const m = new Uint8Array(780);
  const fwd = P.normalisePlan({ start: 'baqarah', band: 'b15' });
  let s = P.nextSabaq(m, fwd);
  assert.equal(s.from, 0);   // Al-Fatihah 1
  P.setBits(m, { from: 0, to: 6 }, true);
  s = P.nextSabaq(m, fwd); assert.deepEqual(P.keyOf(s.from), { s: 2, a: 1 });
  P.setBits(m, s, true);
  const s2 = P.nextSabaq(m, fwd); assert.equal(s2.from, s.to + 1); assert.equal(P.keyOf(s2.from).s, 2);   // on through Al-Baqarah, forward
  for (const j of [1, 2, 3]) P.setBits(m, P.juzRange(j), true);
  const at4 = P.normalisePlan({ start: 'baqarah', from: P.startFromJuz(4, 'from-start'), band: 'b15' });
  assert.deepEqual(P.startFromJuz(4, 'from-start'), { s: 3, a: 93 }); assert.equal(P.startFromJuz(1, 'from-start'), null);
  const s4 = P.nextSabaq(m, at4); assert.deepEqual(P.keyOf(s4.from), { s: 3, a: 93 });
  P.setBits(m, s4, true); assert.equal(P.nextSabaq(m, at4).from, s4.to + 1);
  const segs = P.segments(at4), seen = new Set();
  for (const [a, b] of segs) for (let g = a; g <= b; g++) { assert.ok(!seen.has(g)); seen.add(g); }
  assert.equal(seen.size, 6236);
  // and from the end stays backward by surah: after An-Nas comes Al-Falaq
  const back = new Uint8Array(780); P.setBits(back, { from: 0, to: 6 }, true); P.setBits(back, { from: P.idx(114, 1), to: P.idx(114, 6) }, true);
  assert.equal(P.keyOf(P.nextSabaq(back, P.normalisePlan({ start: 'juz30' })).from).s, 113);
});

await ok('request: created by the student, one open request per learner, checked fields, students only', async () => {
  assert.equal((await post('/me/enrol', T.head, { days: 5, claim: 'none', listener: 'sheikh', gender: 'm' })).status, 403);   // staff cannot
  assert.equal((await post('/me/enrol', kid('hamza'), { days: 2, claim: 'none', gender: 'boy' })).status, 400);
  assert.equal((await post('/me/enrol', kid('hamza'), { days: 5, claim: 'juz:31', gender: 'boy' })).status, 400);
  assert.equal((await post('/me/enrol', kid('hamza'), { days: 5, claim: 'none' })).status, 400);   // boy or girl
  const r = await spost('/me/enrol', kid('hamza'), { days: 5, claim: 'juz:5', direction: 'end', listener: 'sheikh-h', gender: 'boy', level: 3, name: 'Hamza Khalid Ali', parent: 'k.ali' });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.request.status, 'assessing'); assert.equal(r.request.next.kind, 'reading');
  const db = row(r.request.id);
  assert.equal(db.kind, 'child'); assert.equal(db.name, 'Hamza A.'); assert.equal(db.age_band, '10-11'); assert.equal(db.gender, 'm'); assert.equal(db.listener, 'sheikh-h'); assert.equal(db.parent, 'k.ali');
  const again = await post('/me/enrol', kid('hamza'), { days: 5, claim: 'none', gender: 'boy' });
  assert.equal(again.status, 409);
  assert.equal(HIFZ.db.prepare("SELECT COUNT(*) AS n FROM request WHERE learner = 'c:hamza'").get().n, 1);
  // the index holds too, even past the route's own check
  assert.throws(() => HIFZ.db.prepare("INSERT INTO request (learner, kind, status) VALUES ('c:hamza', 'child', 'pending')").run());
  assert.ok((await get('/audit?target=c:hamza', T.head)).audit.some((a) => a.action === 'enrol.request' && a.who === 'student:c:hamza'));
});

let hamzaSeen;
await ok('pre-assessment: the Worker draws every passage; reading, then Juz 30, 29, 28 in order; the first juz not held is the start', async () => {
  assert.equal((await post('/me/enrol/answer', kid('hamza'), { step: 'reading', tally: good() })).status, 409);   // no sitting yet
  const b = await spost('/me/enrol/begin', kid('hamza'), {});
  assert.equal(b.step.kind, 'reading'); assert.equal(b.step.listener, 'base');
  const rg = P.fromKeys(b.step.range); assert.ok(rg && b.step.lines >= 2 && (b.step.lines <= 7 || rg.to - rg.from <= 1), JSON.stringify(b.step));
  assert.deepEqual((await spost('/me/enrol/begin', kid('hamza'), {})).step.range, b.step.range);   // the same sitting, the same passage
  const a1 = await spost('/me/enrol/answer', kid('hamza'), { step: 'reading', tally: good(35) });
  assert.equal(a1.result.passed, true); assert.equal(a1.step.kind, 'memory'); assert.equal(a1.step.juz, 30); assert.equal(a1.step.q, 1); assert.equal(a1.step.of, 2);
  assert.equal(a1.step.listener, 'sheikh-h');   // the listener chosen (never weaker than the Sheikh listener)
  assert.equal((await post('/me/enrol/answer', kid('hamza'), { step: 'memory', q: 2, tally: good() })).status, 409);   // in order; the client never chooses
  const { last, seen } = await assess(kid('hamza'), { juz: { 28: [true, false] } });
  hamzaSeen = seen;
  assert.deepEqual(seen.map((x) => `${x.juz}.${x.q}`), ['30.1', '30.2', '29.1', '29.2', '28.1', '28.2']);
  for (const x of seen) { const r = P.fromKeys(x.range), j = P.juzRange(x.juz); assert.ok(r.from >= j.from && r.to <= j.to, `${x.juz}`); }
  assert.equal(last.step.kind, 'done'); assert.equal(last.request.status, 'pending');
  assert.deepEqual(last.request.held, [29, 30]); assert.equal(last.request.startJuz, 28);
  const db = row(last.request.id);
  assert.equal(db.start_juz, 28); assert.equal(db.section, 'hq-boys');
  assert.equal(JSON.stringify(db).includes('AAAA'), false);   // only numbers are kept
});

await ok('credited ajza are written to the map as confirmed, with a placement row heard by sheikh-placement', async () => {
  const sum = juzSummary(mapOf('c:hamza'));
  assert.equal(sum[29].confirmed, sum[29].ayahs); assert.equal(sum[28].confirmed, sum[28].ayahs);
  assert.equal(sum[27].confirmed, 0); assert.equal(sum[0].confirmed, 0);
  const pl = HIFZ.db.prepare("SELECT * FROM lesson WHERE learner = 'c:hamza' AND part = 'placement'").get();
  assert.equal(pl.heard_by, 'sheikh-placement'); assert.equal(pl.verdict, 'pass'); assert.ok(pl.note.includes('Juz 29–30'));
  assert.ok((await get('/audit?target=c:hamza', T.head)).audit.some((a) => a.who === 'sheikh' && a.action === 'enrol.assess'));
});

await ok('the order goes on past Juz 28 to Al-Baqarah (Juz 1, 2 …); 5 juz a sitting, then "Continue later"; the claim ends it', async () => {
  assert.equal((await spost('/me/enrol', adult('salma'), { days: 6, claim: 'juz:7', direction: 'end', listener: 'none', gender: 'f' })).ok, true);
  const s1 = await assess(adult('salma'));
  assert.deepEqual([...new Set(s1.seen.map((x) => x.juz))], [30, 29, 28, 1, 2]);
  assert.ok(s1.seen.every((x) => x.listener === 'sheikh'));   // 'No correction' chosen: the memory check still uses the Sheikh listener
  assert.equal(s1.last.step.kind, 'later'); assert.equal(s1.last.request.status, 'assessing');
  const v = await sget('/me/enrol', adult('salma'));
  assert.equal(v.request.next.begin, true); assert.equal(v.request.next.juz, 3); assert.equal(v.request.sittingsLeft, 2);
  const s2 = await assess(adult('salma'));
  assert.deepEqual([...new Set(s2.seen.map((x) => x.juz))], [3, 4]);   // the claim (about 7 juz) is reached
  assert.equal(s2.last.request.status, 'pending'); assert.deepEqual(s2.last.request.held, [1, 2, 3, 4, 28, 29, 30]); assert.equal(s2.last.request.startJuz, 5);
  assert.equal(row(s2.last.request.id).section, 'new:adults:f');   // no adults' sisters section yet
});

await ok('at most 3 sittings a day', async () => {
  assert.equal((await spost('/me/enrol', adult('rania'), { days: 4, claim: 'juz:30', gender: 'f' })).ok, true);
  const id = HIFZ.db.prepare("SELECT id FROM request WHERE learner = 'a:rania'").get().id;
  HIFZ.db.prepare('UPDATE request SET assessment_json = ? WHERE id = ?').run(JSON.stringify({ sittings: [day, day, day], juz: [], sitting: { day, open: false, juz: 5 } }), id);
  const r = await post('/me/enrol/begin', adult('rania'), {});
  assert.equal(r.status, 429);
  assert.equal((await sget('/me/enrol', adult('rania'))).request.sittingsLeft, 0);
  assert.equal((await post('/me/enrol/withdraw', adult('rania'), {})).ok, true);
  assert.equal(row(id).status, 'withdrawn');
});

await ok('"nothing yet": straight to the result after the reading; a failed reading is filed as "reading first", start Juz 30', async () => {
  assert.equal((await spost('/me/enrol', kid('nuh'), { days: 3, claim: 'none', gender: 'boy', level: 1 })).ok, true);
  const a = await assess(kid('nuh'));
  assert.equal(a.seen.length, 0); assert.equal(a.last.request.status, 'pending'); assert.equal(a.last.request.startJuz, 30); assert.deepEqual(a.last.request.held, []);
  assert.equal((await spost('/me/enrol', kid('idris'), { days: 5, claim: 'juz:2', gender: 'boy', level: 2 })).ok, true);
  const f = await assess(kid('idris'), { readingFails: true });
  assert.equal(f.seen.length, 0);   // no memory check before the reading is ready
  assert.equal(f.last.request.status, 'pending'); assert.equal(f.last.request.readingFirst, true); assert.equal(f.last.request.reading, false); assert.equal(f.last.request.startJuz, 30);
  assert.equal(HIFZ.db.prepare("SELECT verdict FROM lesson WHERE learner = 'c:idris' AND part = 'placement'").get().verdict, 'repeat');
});

await ok('students cannot read or decide anyone\'s request; an Ustadh sees only his sections\' requests; an examiner none', async () => {
  for (const t of [kid('hamza'), adult('salma')]) {
    assert.equal((await get('/enrol/requests', t)).status, 403);
    assert.equal((await post(`/enrol/request/${row(1).id}/approve`, t, {})).status, 403);
    assert.equal((await post(`/enrol/request/${row(1).id}/decline`, t, {})).status, 403);
    assert.equal((await post('/enrol/approve-all', t, {})).status, 403);
    assert.equal((await post('/enrol/settings', t, { autoApprove: true })).status, 403);
  }
  assert.equal((await get('/enrol/requests', T.exam)).status, 403);
  const mine = await sget('/me/enrol', kid('nuh'));
  assert.equal(mine.request.id, HIFZ.db.prepare("SELECT id FROM request WHERE learner = 'c:nuh'").get().id);   // only their own
  const y = await get('/enrol/requests', T.yusuf);
  assert.ok(y.requests.length >= 1 && y.requests.every((r) => r.section?.id === 'hq-boys' || ['hq-boys', 'hq-little'].includes(r.section?.id)), JSON.stringify(y.requests.map((r) => r.section)));
  assert.equal(y.requests.some((r) => r.learner === 'a:salma'), false);
  const b = await get('/enrol/requests', T.bilal);
  assert.equal(b.requests.length, 0);
  assert.equal((await post(`/enrol/request/${row(1).id}/approve`, T.bilal, {})).status, 404);
  assert.equal((await post('/enrol/settings', T.yusuf, { autoApprove: true })).status, 403);   // the head only
});

await ok('Requests card: each request with reading, held ajza, start juz, suggested section, listener; count of waiting', async () => {
  const r = await get('/enrol/requests', T.head);
  assert.equal(r.ok, true);
  const h = r.requests.find((x) => x.learner === 'c:hamza');
  assert.equal(h.reading, true); assert.deepEqual(h.held, [29, 30]); assert.equal(h.startJuz, 28); assert.equal(h.listener, 'sheikh-h'); assert.equal(h.days, 5);
  assert.deepEqual(h.section, { id: 'hq-boys', name: 'Hifz Halqa · Children · Brothers', new: false });
  const s = r.requests.find((x) => x.learner === 'a:salma');
  assert.deepEqual(s.section, { id: null, name: 'Hifz Halqa · Adults · Sisters', new: true });
  assert.equal(r.counts.pending, r.requests.filter((x) => x.status === 'pending').length);
  assert.equal(r.settings.autoApprove, false); assert.equal(r.settings.sectionMax, 15);
});

await ok('Approve: one tap adds the member to the suggested section, placed by the assessment, with the listener chosen (audited)', async () => {
  const id = HIFZ.db.prepare("SELECT id FROM request WHERE learner = 'c:hamza'").get().id;
  const a = await post(`/enrol/request/${id}/approve`, T.yusuf, {});
  assert.equal(a.ok, true, JSON.stringify(a)); assert.equal(a.halqa.id, 'hq-boys');
  const m = HIFZ.db.prepare("SELECT * FROM member WHERE learner = 'c:hamza'").get();
  assert.equal(m.halqa_id, 'hq-boys'); assert.equal(m.status, 'active'); assert.equal(m.ear, 'sheikh-h'); assert.equal(m.days_per_week, 5); assert.equal(m.consent_by, 'yusuf'); assert.equal(m.band, 'b5');
  const c = await get(`/learner/c%3Ahamza/card?day=${day}`, T.yusuf);
  assert.equal(c.plan.start, 'juz30'); assert.deepEqual(c.plan.from, { s: 66, a: 1 }); assert.equal(c.plan.daysPerWeek, 5); assert.equal(c.ear, 'sheikh-h');
  assert.equal(c.today.sabaq.s1, 66);   // new lessons begin in Juz 28, from At-Tahrim
  assert.equal(c.placement.heard_by, 'sheikh-placement');
  const ro = await get(`/halqa/hq-boys/roster?day=${day}`, T.yusuf);
  assert.equal(ro.members.find((x) => x.learner === 'c:hamza').ear, 'sheikh-h');
  assert.equal(row(id).status, 'approved'); assert.equal(row(id).decided_by, 'yusuf');
  assert.ok((await get('/audit?target=c:hamza', T.head)).audit.some((x) => x.action === 'enrol.approve' && x.who === 'ustadh:yusuf'));
  assert.equal((await post(`/enrol/request/${id}/approve`, T.head, {})).status, 409);   // once
});

await ok('"You\'re in!": the student\'s home shows the section and start juz once, never a staff name', async () => {
  const t = await sget(`/me/today?day=${day}`, kid('hamza'));
  assert.equal(t.member, true); assert.deepEqual({ section: t.welcome.section, startJuz: t.welcome.startJuz }, { section: 'Hifz Halqa · Children · Brothers', startJuz: 28 });
  assert.equal(t.halqa.ustadh, 'Your Ustadh'); assert.equal(t.ear, 'sheikh-h');
  assert.equal(t.parts.find((p) => p.part === 'sabaq').s1, 66);
  const v = await sget('/me/enrol', kid('hamza'));
  assert.equal(v.request.status, 'approved'); assert.equal(v.request.section, 'Hifz Halqa · Children · Brothers');
  assert.equal((await post('/me/enrol/seen', kid('hamza'), {})).ok, true);
  assert.equal((await sget(`/me/today?day=${day}`, kid('hamza'))).welcome, null);
  assert.equal((await post('/me/enrol', kid('hamza'), { days: 5, claim: 'none', gender: 'boy' })).status, 409);   // a member does not ask again
});

await ok('the member changes their own listener; exams and the memory check never go below the Sheikh listener', async () => {
  assert.equal((await post('/me/ear', kid('hamza'), { ear: 'loud' })).status, 400);
  assert.equal((await post('/me/ear', kid('hamza'), { ear: 'base' })).ear, 'base');
  assert.equal((await get(`/halqa/hq-boys/roster?day=${day}`, T.yusuf)).members.find((x) => x.learner === 'c:hamza').ear, 'base');
  assert.equal((await post('/me/ear', kid('nobody'), { ear: 'base' })).status, 403);
  assert.deepEqual(E.earLaunch('base'), { listen: 'free', listener: 'base' });
  assert.deepEqual(E.earLaunch('none'), { listen: 'free', listener: 'none' });
  assert.deepEqual(E.earLaunch('sheikh-h'), { listen: 'correct', listener: 'sheikh-h' });
  assert.deepEqual(E.earLaunch(E.strongEar('base')), { listen: 'correct', listener: 'sheikh' });
});

await ok('section auto-creation: none fits, the head approves, a new section is made (the head as Ustadh, the Sheikh listening)', async () => {
  const id = HIFZ.db.prepare("SELECT id FROM request WHERE learner = 'a:salma'").get().id;
  const a = await post(`/enrol/request/${id}/approve`, T.head, {});
  assert.equal(a.ok, true, JSON.stringify(a)); assert.equal(a.halqa.name, 'Hifz Halqa · Adults · Sisters');
  const h = HIFZ.db.prepare('SELECT * FROM halqa WHERE id = ?').get(a.halqa.id);
  assert.equal(h.audience, 'adults'); assert.equal(h.gender, 'f'); assert.equal(h.ustadh_id, 'issah_nazif'); assert.equal(JSON.parse(h.settings_json).listener, 'sheikh');
  assert.equal(HIFZ.db.prepare("SELECT ear FROM member WHERE learner = 'a:salma'").get().ear, 'none');
  const c = await get(`/learner/a%3Asalma/card?day=${day}`, T.head);
  assert.equal(c.plan.band, 'b15'); assert.equal(c.today.sabaq.s1, 4);   // Juz 5 begins in An-Nisa
  // a full section: the size limit (enrol.sectionMax) sends the next brother to a new section, numbered
  assert.equal((await post('/enrol/settings', T.head, { sectionMax: 1 })).status, 400);
  assert.equal((await post('/enrol/settings', T.head, { sectionMax: 2 })).settings.sectionMax, 2);
  // hq-boys fills up: the head adds Bakr by hand, which also answers Bakr's own waiting request
  assert.equal((await spost('/me/enrol', kid('bakr'), { days: 5, claim: 'none', gender: 'boy', level: 3 })).ok, true);
  assert.equal((await post('/halqa/hq-boys/member', T.head, { username: 'bakr', name: 'Bakr T.', age: '10-11' })).ok, true);
  assert.equal(HIFZ.db.prepare("SELECT status FROM request WHERE learner = 'c:bakr'").get().status, 'approved');
  for (const u of ['umar2', 'ali2']) {
    assert.equal((await spost('/me/enrol', kid(u), { days: 5, claim: 'none', gender: 'boy', level: 4 })).ok, true);
    await assess(kid(u));
  }
  const list = await get('/enrol/requests', T.head);
  const um = list.requests.find((x) => x.learner === 'c:umar2');
  assert.deepEqual(um.section, { id: null, name: 'Hifz Halqa · Children · Brothers 2', new: true });   // hq-boys is full, and age 12–14 cannot go to the mixed one
  assert.equal((await post(`/enrol/request/${um.id}/approve`, T.yusuf, {})).status, 404);   // a new section is the head's: an Ustadh does not see it
  assert.equal((await get('/enrol/requests', T.yusuf)).requests.some((x) => x.id === um.id), false);
});

await ok('Approve all approves every waiting request whose reading passed, and skips "reading first"', async () => {
  const r = await post('/enrol/approve-all', T.head, {});
  assert.equal(r.ok, true);
  const st = (u) => HIFZ.db.prepare('SELECT status FROM request WHERE learner = ? ORDER BY id DESC').get(u).status;
  assert.equal(st('c:umar2'), 'approved'); assert.equal(st('c:ali2'), 'approved'); assert.equal(st('c:nuh'), 'approved');
  assert.equal(st('c:idris'), 'pending');   // reading first: waits for a person
  const um = HIFZ.db.prepare("SELECT halqa_id FROM member WHERE learner = 'c:umar2'").get().halqa_id, al = HIFZ.db.prepare("SELECT halqa_id FROM member WHERE learner = 'c:ali2'").get().halqa_id;
  assert.equal(um, al);   // the second fits the section the first one opened
  assert.equal(HIFZ.db.prepare('SELECT name FROM halqa WHERE id = ?').get(um).name, 'Hifz Halqa · Children · Brothers 2');
  // nuh (Level 1, under 10): the fullest-but-not-full match, or the mixed section for little ones
  assert.ok(['hq-boys', 'hq-little', um].includes(HIFZ.db.prepare("SELECT halqa_id FROM member WHERE learner = 'c:nuh'").get().halqa_id));
});

await ok('Change: another section and another start juz, then approve; a child is never put in an adults\' section', async () => {
  const id = HIFZ.db.prepare("SELECT id FROM request WHERE learner = 'c:idris'").get().id;
  const adultsHq = HIFZ.db.prepare("SELECT id FROM halqa WHERE audience = 'adults'").get().id;
  assert.equal((await post(`/enrol/request/${id}/approve`, T.head, { halqa: adultsHq })).status, 400);
  const a = await post(`/enrol/request/${id}/approve`, T.head, { halqa: 'hq-little', startJuz: 29 });
  assert.equal(a.ok, true, JSON.stringify(a)); assert.equal(a.halqa.id, 'hq-little');
  const c = await get(`/learner/c%3Aidris/card?day=${day}`, T.head);
  assert.deepEqual(c.plan.from, { s: 77, a: 1 }); assert.equal(row(id).start_juz, 29); assert.equal(c.plan.band, 'b3');
});

await ok('Decline with a short reason the student sees (and nothing else); they may ask again later', async () => {
  assert.equal((await spost('/me/enrol', adult('mona'), { days: 5, claim: 'some', gender: 'f' })).ok, true);
  const id = HIFZ.db.prepare("SELECT id FROM request WHERE learner = 'a:mona'").get().id;
  assert.equal((await post(`/enrol/request/${id}/decline`, T.head, { reason: 'Please finish the reading course first.' })).ok, true);
  const v = await sget('/me/enrol', adult('mona'));
  assert.equal(v.request.status, 'declined'); assert.equal(v.request.reason, 'Please finish the reading course first.');
  assert.equal((await sget(`/me/today?day=${day}`, adult('mona'))).enrol.status, 'declined');
  assert.ok((await get('/audit?target=a:mona', T.head)).audit.some((x) => x.action === 'enrol.decline'));
  assert.equal((await spost('/me/enrol', adult('mona'), { days: 5, claim: 'some', direction: 'end', gender: 'f' })).request.status, 'assessing');
});

await ok('Approve automatically (head, default off): a finished assessment with a passed reading joins at once; "reading first" waits', async () => {
  assert.equal((await post('/enrol/settings', T.head, { autoApprove: true, sectionMax: 15 })).settings.autoApprove, true);
  const a = await assess(adult('mona'), { juz: { 30: [false] } });
  assert.equal(a.last.request.status, 'approved');
  assert.equal(a.last.request.section, 'Hifz Halqa · Adults · Sisters'); assert.equal(a.last.request.startJuz, 30);
  const req = HIFZ.db.prepare("SELECT * FROM request WHERE learner = 'a:mona' ORDER BY id DESC").get();
  assert.equal(req.decided_by, 'auto');
  assert.equal(HIFZ.db.prepare("SELECT consent_by FROM member WHERE learner = 'a:mona'").get().consent_by, 'issah_nazif');
  assert.ok((await get('/audit?target=a:mona', T.head)).audit.some((x) => x.action === 'enrol.approve' && x.who === 'auto:issah_nazif'));
  assert.equal((await spost('/me/enrol', kid('zakariya'), { days: 5, claim: 'juz:1', gender: 'boy', level: 3 })).ok, true);
  const f = await assess(kid('zakariya'), { readingFails: true });
  assert.equal(f.last.request.status, 'pending'); assert.equal(f.last.request.readingFirst, true);
  assert.equal((await post('/enrol/settings', T.head, { autoApprove: false })).settings.autoApprove, false);
});

await ok('the Ustadh\'s name never appears in a student-facing request or status answer', async () => {
  // every student call above went through clean(); and once more for each state
  for (const t of [kid('hamza'), adult('salma'), adult('mona'), kid('zakariya'), kid('idris'), kid('stranger')]) {
    await sget('/me/enrol', t); await sget(`/me/today?day=${day}`, t);
  }
  assert.ok(hamzaSeen.length === 6);
});

await ok('from the beginning, end to end: tested 1, 2, 3, 4; held 1–3 credited; new lessons from Juz 4 forward (start_variant from-start)', async () => {
  assert.equal((await spost('/me/enrol', adult('khadija'), { days: 5, claim: 'juz:10', direction: 'start', gender: 'f' })).ok, true);
  const a = await assess(adult('khadija'), { juz: { 4: [false] } });
  assert.deepEqual(a.seen.map((x) => x.juz), [1, 1, 2, 2, 3, 3, 4]);
  for (const x of a.seen) { const r = P.fromKeys(x.range), j = P.juzRange(x.juz); assert.ok(r.from >= j.from && r.to <= j.to); }
  assert.deepEqual(a.last.request.held, [1, 2, 3]); assert.equal(a.last.request.startJuz, 4);
  const sum = juzSummary(mapOf('a:khadija'));
  for (const j of [1, 2, 3]) assert.equal(sum[j - 1].confirmed, sum[j - 1].ayahs);
  assert.equal(sum[3].confirmed, 0);
  const list = await get('/enrol/requests', T.head);
  const k = list.requests.find((x) => x.learner === 'a:khadija');
  assert.equal(k.directionText, 'From the beginning'); assert.equal(k.goes, 'from-start'); assert.equal(k.heldText, '1–3');
  const ap = await post(`/enrol/request/${k.id}/approve`, T.head, {});
  assert.equal(ap.ok, true, JSON.stringify(ap));
  assert.equal(HIFZ.db.prepare("SELECT start_variant FROM member WHERE learner = 'a:khadija'").get().start_variant, 'from-start');
  const c = await get(`/learner/a%3Akhadija/card?day=${day}`, T.head);
  assert.equal(c.plan.start, 'baqarah'); assert.deepEqual(c.plan.from, { s: 3, a: 93 });
  assert.deepEqual({ s: c.today.sabaq.s1, a: c.today.sabaq.a1 }, { s: 3, a: 93 });   // Juz 4, forward
});

await ok('both ends, end to end: the end side then the beginning side; every held juz credited; the request says which side goes on', async () => {
  assert.equal((await spost('/me/enrol', adult('hafsa'), { days: 5, claim: 'juz:30', direction: 'both', gender: 'f' })).ok, true);
  const a = await assess(adult('hafsa'), { juz: { 29: [true, false], 3: [false] } });
  assert.deepEqual([...new Set(a.seen.map((x) => x.juz))], [30, 29, 1, 2, 3]);
  assert.deepEqual(a.last.request.held, [1, 2, 30]); assert.equal(a.last.request.startJuz, 3);
  const sum = juzSummary(mapOf('a:hafsa'));
  for (const j of [1, 2, 30]) assert.equal(sum[j - 1].confirmed, sum[j - 1].ayahs);
  const k = (await get('/enrol/requests', T.head)).requests.find((x) => x.learner === 'a:hafsa');
  assert.equal(k.heldText, '1–2 and 30'); assert.deepEqual(k.heldEnd, [30]); assert.deepEqual(k.heldStart, [1, 2]); assert.equal(k.goes, 'from-start');
  assert.ok(k.note.includes('from the beginning'));
  // a "not sure" student who holds Juz 30 only goes on from the end
  assert.equal((await spost('/me/enrol', adult('asma'), { days: 5, claim: 'juz:3', direction: 'unsure', gender: 'f' })).ok, true);
  const u = await assess(adult('asma'), { juz: { 1: [false], 29: [false] } });
  assert.deepEqual([...new Set(u.seen.map((x) => x.juz))], [30, 1, 29]);
  assert.deepEqual(u.last.request.held, [30]); assert.equal(u.last.request.startJuz, 29);
});

await ok('Remove: only the head takes an approved member out; their record stays; they see the brief again and may ask to join again', async () => {
  assert.equal((await post('/halqa/hq-boys/member/remove', T.yusuf, { learner: 'c:hamza' })).status, 403);   // an Ustadh cannot
  assert.equal((await post('/halqa/hq-boys/member/remove', kid('hamza'), { learner: 'c:hamza' })).status, 403);   // nor the student
  const r = await post('/halqa/hq-boys/member/remove', T.head, { learner: 'c:hamza' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(HIFZ.db.prepare("SELECT status FROM member WHERE learner = 'c:hamza' AND halqa_id = 'hq-boys'").get().status, 'left');
  assert.ok(!(await get(`/halqa/hq-boys/roster?day=${day}`, T.head)).members.some((x) => x.learner === 'c:hamza'));
  assert.ok(mapOf('c:hamza'));   // the map is kept
  const v = await sget('/me/enrol', kid('hamza'));
  assert.equal(v.member, false); assert.equal(v.request.status, 'withdrawn');
  assert.equal((await sget(`/me/today?day=${day}`, kid('hamza'))).member, false);
  assert.ok((await get('/audit?target=c:hamza', T.head)).audit.some((x) => x.action === 'member.remove'));
  assert.equal((await post('/halqa/hq-boys/member/remove', T.head, { learner: 'c:hamza' })).status, 404);   // once
  const again = await spost('/me/enrol', kid('hamza'), { days: 5, claim: 'none', direction: 'from-end', gender: 'boy' });
  assert.equal(again.ok, true, JSON.stringify(again));   // may ask to join again
});

console.log(`\n${n} checks passed`);
