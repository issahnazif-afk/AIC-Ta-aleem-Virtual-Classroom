// The Hifz Halqa API (/api/hifz/*), on D1 (binding HIFZ, cloudflare/hifz-schema.sql). worker.js checks the caller's
// token first (hifz-auth.js) and hands over `who`; only GET /api/hifz/verify/<code> is public.
//
// Who may do what (every staff call is checked against the halqa's scope, and every staff action is written to audit):
//   head      create a halqa and assign its Ustadh; add or remove members; record parent consent; revoke a
//             certificate; and everything an Ustadh may do, in the halqas of their scope (* = all)
//   ustadh    placement, plan and overrides, roster and today, the 'ard queue (confirm or send back), notes, the weak
//             and mutashabih lists, release dohr, book juz exams, examine their own students and issue certificates
//   examiner  open, mark and grade exams, issue certificates, and read the student's card, in their scope
//   student   (child or adult token) today's three parts, a part's result, their own map, exam questions once released
// A staff member's scope: the halqa ids in their Staff-tab row (in the token), or the halqa they lead (halqa.ustadh_id).
// The rubric and the daily pass rule are settings rows, read here and never sent to a student. The token cache is
// only read by hifz-auth.js.
//
// Who listens (phase 1b, the head's decision): the Sheikh is the default listener and Ustadh of every halqa. In a
// Sheikh halqa a daily sabaq the Sheikh passes is confirmed at once (heard_by 'ai', confirmed_by 'sheikh', an audit row
// by 'sheikh'), a new member is placed at the default start, and a student can take a juz exam with the Sheikh. A human
// Ustadh can step in for the whole halqa (settings_json.listener = 'ustadh') or for one student (member.ustadh_hears),
// and then the Phase 1 rules hold: a passed sabaq stays provisional until the Ustadh confirms it.
// Licence rule: certificates never rest on model scoring alone. A juz exam the Sheikh ran is scored with examScore and
// the D1 rubric, but its certificate is issued only by a human staff member's signature (exam .../certify, staff token).
import { examScore, EXAM_TAPS } from '../src/lib/session.mjs';
import { listenerOf, halqaListener, settingsOf, bandOfAge, sheikhTaps, LISTENERS } from '../src/lib/hifz/sheikh.mjs';
import * as P from '../src/lib/hifz/plan.mjs';
import { readMap, writeMap, memorisedOf, juzStrip, juzSummary } from '../src/lib/hifz/map.mjs';
import { pageRange, keyOf, pageOf, juzOf } from '../src/lib/reading.mjs';

const LEARNER_RE = /^[ca]:[a-z0-9][a-z0-9._-]{0,63}$/;
const HALQA_RE = /^[A-Za-z0-9_-]{1,40}$/;
const USER_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const CODE_ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';   // Crockford base32
const AGE_BANDS = ['u10', '10-11', '12-14', '15+', 'adult'];
const VIS = ['staff', 'learner', 'parent'];
const LIST_KINDS = ['weak', 'mutashabih', 'tajweed'];
export const TAJWEED_RULES = ['ghunna', 'madd', 'ikhfa', 'idgham', 'iqlab', 'qalqala', 'tafkhim', 'other'];

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new Fail(status, message); };
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const nowIso = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const utcDay = () => new Date().toISOString().slice(0, 10);
// the student's own day (sent by the page), allowed within a day of UTC; otherwise UTC's
function dayOf(v) {
  const d = String(v ?? '');
  if (!/^\d{4}-\d\d-\d\d$/.test(d)) return utcDay();
  return Math.abs(P.daysBetween(utcDay(), d)) <= 1 ? d : utcDay();
}
function randomCode(n) { const b = new Uint8Array(n); crypto.getRandomValues(b); let s = ''; for (const x of b) s += CODE_ABC[x & 31]; return s; }
const rand = () => { const b = new Uint32Array(1); crypto.getRandomValues(b); return b[0] / 2 ** 32; };
const honorific = (gender) => (gender === 'f' ? 'Ustadha' : 'Ustadh');
export function normaliseCode(s) {
  let t = String(s ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (t.startsWith('TA') && t.length === 12) t = t.slice(2);
  return /^[0-9A-HJKMNP-TV-Z]{10}$/.test(t) ? `TA-${t.slice(0, 5)}-${t.slice(5)}` : null;
}

// ── storage helpers ──
const one = (env, sql, ...a) => env.HIFZ.prepare(sql).bind(...a).first();
const all = async (env, sql, ...a) => (await env.HIFZ.prepare(sql).bind(...a).all()).results ?? [];
const run = (env, sql, ...a) => env.HIFZ.prepare(sql).bind(...a).run();
async function audit(env, who, action, target) { await run(env, 'INSERT INTO audit (who, action, target) VALUES (?, ?, ?)', who === SHEIKH ? 'sheikh' : `${who.role}:${who.user}`, action, String(target ?? '').slice(0, 200)); }
// the Sheikh as an actor: in the audit ('sheikh'), on plans it sets (set_by 'sheikh') and as an exam's examiner
const SHEIKH = { kind: 'sheikh', role: 'sheikh', user: 'sheikh', scope: [] };
async function setting(env, key) {
  const r = await one(env, 'SELECT json FROM settings WHERE key = ?', key);
  if (!r) return null;
  try { return JSON.parse(r.json); } catch { return null; }
}
async function getMap(env, learner) { return readMap(await one(env, 'SELECT * FROM hifz_map WHERE learner = ?', learner)); }
async function putMap(env, learner, m) {
  const w = writeMap(m);
  await run(env, `INSERT INTO hifz_map (learner, sabaq, heard, confirmed, weak, certified, page_last_rev, updated) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT (learner) DO UPDATE SET sabaq = excluded.sabaq, heard = excluded.heard, confirmed = excluded.confirmed, weak = excluded.weak, certified = excluded.certified, page_last_rev = excluded.page_last_rev, updated = excluded.updated`,
  learner, w.sabaq, w.heard, w.confirmed, w.weak, w.certified, w.page_last_rev);
}
async function currentPlan(env, learner) {
  const r = await one(env, 'SELECT id, json, set_by, reason, created FROM plan WHERE learner = ? ORDER BY id DESC LIMIT 1', learner);
  let p = {}; try { p = r ? JSON.parse(r.json) : {}; } catch { p = {}; }
  return { plan: P.normalisePlan(p), row: r };
}
async function savePlan(env, who, learner, plan, reason) {
  const p = P.normalisePlan(plan);
  await run(env, 'INSERT INTO plan (learner, set_by, json, reason) VALUES (?, ?, ?, ?)', learner, who.user, JSON.stringify(p), clean(reason, 300) || null);
  return p;
}
const lessonView = (l) => { const r = P.fromKeys({ s1: l.range_from.split(':')[0], a1: l.range_from.split(':')[1], s2: l.range_to.split(':')[0], a2: l.range_to.split(':')[1] }); return { ...l, from: r?.from ?? 0, to: r?.to ?? 0 }; };
async function recentLessons(env, learner, days = 60) {
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  return (await all(env, "SELECT * FROM lesson WHERE learner = ? AND day >= ? AND part IN ('sabaq','sabqi','manzil') ORDER BY id", learner, since)).map(lessonView);
}
const keyStr = (g) => { const k = keyOf(g); return `${k.s}:${k.a}`; };
const rangeOut = (r) => (r ? { ...P.toKeys(r), lines: Math.round((r.lines ?? P.lineCount(r.from, r.to)) * 4) / 4 } : null);
async function names(env, ids) {
  const out = {};
  const list = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < list.length; i += 50) {
    const part = list.slice(i, i + 50);
    for (const r of await all(env, `SELECT id, name, age_band, gender FROM person WHERE id IN (${part.map(() => '?').join(',')})`, ...part)) out[r.id] = r;
  }
  return out;
}
const staffLabel = (nm, u) => (u === 'sheikh' ? 'the Sheikh' : `${honorific(nm[`s:${u}`]?.gender)} ${nm[`s:${u}`]?.name ?? u}`);
const humans = (examiners) => String(examiners || '').split(',').filter((u) => u && u !== 'sheikh');

// ── scope ──
const isStaff = (who) => who.kind === 'staff';
const covers = (who, h) => who.scope.includes('*') || who.scope.includes(h.id) || h.ustadh_id === who.user;
async function halqaFor(env, who, id, roles = ['head', 'ustadh']) {
  if (!isStaff(who)) fail(403, 'For an Ustadh or the head only.');
  if (!roles.includes(who.role)) fail(403, 'Your role cannot do this.');
  if (!HALQA_RE.test(String(id))) fail(400, 'Unknown halqa.');
  const h = await one(env, 'SELECT * FROM halqa WHERE id = ?', id);
  if (!h) fail(404, 'That halqa was not found.');
  if (!covers(who, h)) fail(403, 'That halqa is not in your scope.');
  return h;
}
// the learner's halqa, if the staff member may act on them with this role
async function learnerFor(env, who, learner, roles = ['head', 'ustadh']) {
  if (!isStaff(who)) fail(403, 'For an Ustadh or the head only.');
  if (!roles.includes(who.role)) fail(403, 'Your role cannot do this.');
  if (!LEARNER_RE.test(String(learner))) fail(400, 'Unknown student.');
  const rows = await all(env, "SELECT m.*, h.name AS halqa_name, h.ustadh_id, h.audience, h.settings_json FROM member m JOIN halqa h ON h.id = m.halqa_id WHERE m.learner = ? AND m.status != 'left'", learner);
  const m = rows.find((r) => covers(who, { id: r.halqa_id, ustadh_id: r.ustadh_id }));
  if (!m) fail(rows.length ? 403 : 404, rows.length ? 'That student is not in your scope.' : 'That student is not in a halqa.');
  return m;
}
const body = async (request) => { try { const b = await request.json(); return b && typeof b === 'object' ? b : {}; } catch { return {}; } };

// ── today, for one learner ──
// gate (a Sheikh halqa): no new juz before the last one is passed. When the student's latest new lesson finished a juz
// (all of it confirmed) and the next lesson would start another, new lessons wait until that juz exam is passed
// (brakes.examGate = the juz); revision goes on as usual.
async function todayFor(env, learner, day, { gate = false } = {}) {
  const [{ plan }, map, lessons] = await Promise.all([currentPlan(env, learner), getMap(env, learner), recentLessons(env, learner)]);
  const t = P.todayPlan({ plan, memorised: memorisedOf(map), lessons, today: day });
  if (gate && t.sabaq && !t.sabaq.done && t.sabaq.verdict == null) {
    const last = lessons.filter((l) => l.part === 'sabaq' && (l.verdict === 'pass' || l.verdict === 'confirmed')).pop();
    const lastJ = last ? juzOf(last.from) : 0;
    if (lastJ && lastJ !== juzOf(t.sabaq.from) && P.juzReady(map.confirmed, lastJ) && !(await juzPassed(env, learner, lastJ))) {
      t.sabaq = null; t.brakes = { ...t.brakes, examGate: lastJ };
    }
  }
  return { t, plan, map, lessons };
}
// a juz is passed when it has a certificate, or a graded exam with a passing band (waiting for its signature)
async function juzPassed(env, learner, j) {
  const scope = `Juz ${j}`;
  if (await one(env, 'SELECT code FROM certificate WHERE learner = ? AND scope = ? AND revoked = 0', learner, scope)) return true;
  for (const e of await all(env, "SELECT band FROM exam WHERE learner = ? AND scope = ? AND status = 'graded'", learner, scope)) if (await passedExam(env, e)) return true;
  return false;
}
// a member the Sheikh places at the default start (Juz 30, the band from age) so they can begin at once; the Ustadh can
// re-place them. Only a member never placed (no placement row), in a Sheikh halqa.
async function autoPlace(env, h, learner) {
  if (await one(env, "SELECT id FROM lesson WHERE learner = ? AND part = 'placement'", learner)) return false;
  const person = await one(env, 'SELECT age_band FROM person WHERE id = ?', learner);
  const plan = P.normalisePlan({ band: bandOfAge(person?.age_band, h.audience), start: 'juz30' });
  await run(env, "INSERT INTO lesson (learner, day, part, range_from, range_to, heard_by, verdict, note) VALUES (?, ?, 'placement', '1:1', '1:1', 'sheikh', 'pass', ?)",
    learner, utcDay(), `Default start by the Sheikh: ${P.BANDS[plan.band].name}, Juz 30 first. The Ustadh can re-place.`);
  await run(env, "UPDATE member SET status = 'active', band = ?, start_variant = ?, days_per_week = ? WHERE halqa_id = ? AND learner = ?", plan.band, plan.start, plan.daysPerWeek, h.id, learner);
  await savePlan(env, SHEIKH, learner, plan, 'Default start (the Sheikh listens for this halqa)');
  await audit(env, SHEIKH, 'placement.default', `${learner} ${plan.band}`);
  return true;
}

// ── public: check a certificate ──
async function verify(request, env, code) {
  if (env.DB) {   // at most 60 checks an hour from one connection (the plans database's hits table)
    const ip = request.headers.get('cf-connecting-ip') || 'unknown', now = Date.now();
    const k = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ip}|verify`)))).slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join('');
    const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM hits WHERE ip = ? AND at > ?').bind(`v:${k}`, now - 3600e3).first();
    if (n >= 60) return [429, { error: 'Too many checks from this connection. Please try again in an hour.' }];
    await env.DB.prepare('INSERT INTO hits (ip, at) VALUES (?, ?)').bind(`v:${k}`, now).run();
  }
  const c = normaliseCode(code);
  if (!c) return [404, { ok: false, status: 'unknown', error: 'No certificate has that code.' }];
  const r = await one(env, 'SELECT code, title, scope, band, examiners, display_name, issued, revoked, learner FROM certificate WHERE code = ?', c);
  if (!r) return [404, { ok: false, status: 'unknown', error: 'No certificate has that code.' }];
  return [200, { ok: true, code: r.code, status: r.revoked ? 'revoked' : r.learner ? 'valid' : 'withdrawn', name: r.learner ? r.display_name || '' : '', title: r.title, scope: r.scope, band: r.band, examiner: r.examiners, date: String(r.issued).slice(0, 10) }];
}

// ── the routes ──
export async function hifzPublic(request, env, url) {
  const m = /^\/api\/hifz\/verify\/([^/]+)$/.exec(url.pathname);
  if (m && request.method === 'GET') return verify(request, env, decodeURIComponent(m[1]));
  return null;
}

export async function hifzRoutes(request, env, url, who) {
  try { return await route(request, env, url, who); }
  catch (e) { if (e instanceof Fail) return [e.status, { error: e.message }]; throw e; }
}

async function route(request, env, url, who) {
  const path = url.pathname.replace(/^\/api\/hifz/, '');
  const GET = request.method === 'GET', POST = request.method === 'POST';
  let m;

  // ── staff: their own name (shown on certificates and to students), from the Staff-tab sign-in ──
  if (path === '/staff/name' && POST) {
    if (!isStaff(who)) fail(403, 'For staff only.');
    const b = await body(request);
    const name = clean(b.name, 80);
    if (!name) fail(400, 'Write your name.');
    await run(env, "INSERT INTO person (id, name, gender, updated) VALUES (?, ?, ?, datetime('now')) ON CONFLICT (id) DO UPDATE SET name = excluded.name, gender = excluded.gender, updated = excluded.updated", `s:${who.user}`, name, who.gender || null);
    return [200, { ok: true, name: `${honorific(who.gender)} ${name}` }];
  }

  // ── student ──
  if (path === '/me/today' && GET) return meToday(env, who, dayOf(url.searchParams.get('day')));
  if (path === '/me/lesson' && POST) return meLesson(request, env, who);
  if (path === '/me/map' && GET) return meMap(env, who);
  if (path === '/me/exam' && GET) return meExam(env, who);
  if (path === '/me/exam/start' && POST) return meExamStart(request, env, who);
  if (path === '/me/exam/answer' && POST) return meExamAnswer(request, env, who);

  // ── head: halqas and members ──
  if (path === '/halqas' && GET) {
    if (!isStaff(who)) fail(403, 'For staff only.');
    const rows = await all(env, 'SELECT h.*, (SELECT COUNT(*) FROM member m WHERE m.halqa_id = h.id AND m.status != \'left\') AS members FROM halqa h ORDER BY h.name');
    const mine = rows.filter((h) => covers(who, h));
    const nm = await names(env, mine.map((h) => `s:${h.ustadh_id}`));
    return [200, { ok: true, role: who.role, halqas: mine.map((h) => ({ id: h.id, name: h.name, audience: h.audience, gender: h.gender, org: h.org, ustadh: h.ustadh_id, ustadhName: staffLabel(nm, h.ustadh_id), members: h.members })) }];
  }
  if (path === '/halqa' && POST) {
    if (!isStaff(who) || who.role !== 'head') fail(403, 'Only the head can create a halqa.');
    const b = await body(request);
    const id = clean(b.id, 40) || `hq-${randomCode(6).toLowerCase()}`;
    if (!HALQA_RE.test(id)) fail(400, 'A halqa id has letters, digits, - and _ only.');
    if (!who.scope.includes('*') && !who.scope.includes(id)) fail(403, 'That halqa is not in your scope.');
    const name = clean(b.name, 80), audience = b.audience === 'adults' ? 'adults' : b.audience === 'children' ? 'children' : '';
    const ustadh = clean(b.ustadh, 64).toLowerCase();
    if (!name || !audience || !USER_RE.test(ustadh)) fail(400, 'Give the halqa a name, children or adults, and its Ustadh\'s username.');
    if (await one(env, 'SELECT id FROM halqa WHERE id = ?', id)) fail(409, 'A halqa with that id already exists.');
    const listener = b.listener === 'ustadh' ? 'ustadh' : 'sheikh';   // the Sheikh listens unless the head says otherwise
    await run(env, 'INSERT INTO halqa (id, name, audience, gender, ustadh_id, org, settings_json) VALUES (?, ?, ?, ?, ?, ?, ?)', id, name, audience, ['m', 'f', 'mixed'].includes(b.gender) ? b.gender : null, ustadh, clean(b.org, 80) || null, JSON.stringify({ listener }));
    await audit(env, who, 'halqa.create', `${id} ustadh=${ustadh}`);
    return [200, { ok: true, id }];
  }
  if ((m = /^\/halqa\/([^/]+)\/ustadh$/.exec(path)) && POST) {
    const h = await halqaFor(env, who, m[1], ['head']);
    const ustadh = clean((await body(request)).ustadh, 64).toLowerCase();
    if (!USER_RE.test(ustadh)) fail(400, 'Write the Ustadh\'s username.');
    await run(env, 'UPDATE halqa SET ustadh_id = ? WHERE id = ?', ustadh, h.id);
    await audit(env, who, 'halqa.ustadh', `${h.id} ${h.ustadh_id}->${ustadh}`);
    return [200, { ok: true }];
  }
  if ((m = /^\/halqa\/([^/]+)\/member$/.exec(path)) && POST) {
    const h = await halqaFor(env, who, m[1], ['head']);
    const b = await body(request);
    // a child or an adult account: chosen (kind), typed as c:<user> or a:<user>, or by the halqa's audience. An adults'
    // halqa takes adults only; a children's halqa may also take an adult if the head adds one (each student still sees
    // only their own record, never another's notes or name)
    let raw = clean(b.username, 66).toLowerCase(), kind = b.kind === 'adult' ? 'a' : b.kind === 'child' ? 'c' : '';
    const pre = /^([ac]):(.*)$/.exec(raw);
    if (pre) { kind = pre[1]; raw = pre[2]; }
    const user = raw.trim();
    if (!USER_RE.test(user)) fail(400, 'Write the student\'s username.');
    if (!kind) kind = h.audience === 'adults' ? 'a' : 'c';
    if (h.audience === 'adults' && kind === 'c') fail(400, 'An adults\' halqa takes adult accounts only.');
    const learner = `${kind}:${user}`;
    const other = await one(env, "SELECT halqa_id FROM member WHERE learner = ? AND status != 'left' AND halqa_id != ?", learner, h.id);
    if (other) fail(409, `That student is already in halqa ${other.halqa_id}.`);
    await run(env, "INSERT INTO member (halqa_id, learner, status) VALUES (?, ?, 'placement') ON CONFLICT (halqa_id, learner) DO UPDATE SET status = CASE WHEN member.status = 'left' THEN 'placement' ELSE member.status END", h.id, learner);
    const name = clean(b.name, 60), age = AGE_BANDS.includes(b.age) ? b.age : kind === 'a' ? 'adult' : null;
    if (name || age) await run(env, "INSERT INTO person (id, name, age_band) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = COALESCE(excluded.name, person.name), age_band = COALESCE(excluded.age_band, person.age_band), updated = datetime('now')", learner, name || null, age);
    await audit(env, who, 'member.add', `${h.id} ${learner}`);
    const mem = await one(env, 'SELECT status FROM member WHERE halqa_id = ? AND learner = ?', h.id, learner);
    const placed = mem?.status === 'placement' && halqaListener(h) === 'sheikh' ? await autoPlace(env, h, learner) : false;
    return [200, { ok: true, learner, placed }];
  }
  // who listens: the Sheikh (default) or the Ustadh, for the whole halqa
  if ((m = /^\/halqa\/([^/]+)\/listener$/.exec(path)) && POST) {
    const h = await halqaFor(env, who, m[1]);
    const listener = (await body(request)).listener;
    if (!LISTENERS.includes(listener)) fail(400, 'Choose the Sheikh or the Ustadh.');
    await run(env, 'UPDATE halqa SET settings_json = ? WHERE id = ?', JSON.stringify({ ...settingsOf(h), listener }), h.id);
    await audit(env, who, 'halqa.listener', `${h.id} ${listener}`);
    return [200, { ok: true, listener }];
  }
  if ((m = /^\/halqa\/([^/]+)\/member\/remove$/.exec(path)) && POST) {
    const h = await halqaFor(env, who, m[1], ['head']);
    const learner = String((await body(request)).learner ?? '');
    if (!LEARNER_RE.test(learner)) fail(400, 'Unknown student.');
    const r = await run(env, "UPDATE member SET status = 'left' WHERE halqa_id = ? AND learner = ?", h.id, learner);
    if (!r.meta?.changes) fail(404, 'That student is not in this halqa.');
    await audit(env, who, 'member.remove', `${h.id} ${learner}`);
    return [200, { ok: true }];
  }
  if ((m = /^\/halqa\/([^/]+)\/consent$/.exec(path)) && POST) {
    const h = await halqaFor(env, who, m[1], ['head']);
    const b = await body(request);
    const learner = String(b.learner ?? ''), parent = clean(b.parent, 64).toLowerCase();
    if (!LEARNER_RE.test(learner) || !USER_RE.test(parent)) fail(400, 'Give the student and the parent\'s username.');
    const r = await run(env, "UPDATE member SET consent_by = ? WHERE halqa_id = ? AND learner = ? AND status != 'left'", parent, h.id, learner);
    if (!r.meta?.changes) fail(404, 'That student is not in this halqa.');
    await audit(env, who, 'member.consent', `${h.id} ${learner} parent=${parent}`);
    return [200, { ok: true }];
  }

  // ── Ustadh: the halqa ──
  if ((m = /^\/halqa\/([^/]+)\/roster$/.exec(path)) && GET) return roster(env, await halqaFor(env, who, m[1], ['head', 'ustadh', 'examiner']), dayOf(url.searchParams.get('day')));
  if ((m = /^\/halqa\/([^/]+)\/queue$/.exec(path)) && GET) {
    const h = await halqaFor(env, who, m[1]);
    // Step in: "waiting for you" (a passed sabaq the Ustadh has still to hear: students in Ustadh mode) and "heard by
    // the Sheikh this week" (confirmed by the Sheikh in the last 7 days, each one can be sent back)
    const rows = await all(env, "SELECT l.* FROM lesson l JOIN member m ON m.learner = l.learner AND m.halqa_id = ? AND m.status != 'left' WHERE l.part = 'sabaq' AND l.verdict = 'pass' ORDER BY l.learner, l.id", h.id);
    const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    const heard = await all(env, "SELECT l.* FROM lesson l JOIN member m ON m.learner = l.learner AND m.halqa_id = ? AND m.status != 'left' WHERE l.part = 'sabaq' AND l.verdict = 'confirmed' AND l.confirmed_by = 'sheikh' AND l.day >= ? ORDER BY l.id DESC LIMIT 200", h.id, since);
    const nm = await names(env, [...rows, ...heard].map((r) => r.learner));
    const item = (l) => ({ id: l.id, learner: l.learner, name: nm[l.learner]?.name ?? l.learner.slice(2), day: l.day, from: l.range_from, to: l.range_to, session: l.session_ref, tally: safeJson(l.ai_tally_json), listener: l.listener });
    const waiting = rows.map(item);
    return [200, { ok: true, listener: halqaListener(h), queue: waiting, waiting, heard: heard.map(item) }];
  }
  if ((m = /^\/learner\/([^/]+)\/stepin$/.exec(path)) && POST) {   // "I'll hear this student myself"
    const mem = await learnerFor(env, who, decodeURIComponent(m[1]));
    const on = !!(await body(request)).on;
    await run(env, 'UPDATE member SET ustadh_hears = ? WHERE halqa_id = ? AND learner = ?', on ? 1 : 0, mem.halqa_id, mem.learner);
    await audit(env, who, 'member.stepin', `${mem.learner} ${on ? 'ustadh' : 'sheikh'}`);
    return [200, { ok: true, listener: listenerOf(mem, { ustadh_hears: on ? 1 : 0 }) }];
  }
  if ((m = /^\/lesson\/(\d+)\/(confirm|sendback)$/.exec(path)) && POST) {
    const l = await one(env, 'SELECT * FROM lesson WHERE id = ?', Number(m[1]));
    if (!l) fail(404, 'That lesson was not found.');
    await learnerFor(env, who, l.learner);
    // waiting for the Ustadh: confirm or send back; confirmed by the Sheikh: the Ustadh can still send it back
    const bySheikh = l.verdict === 'confirmed' && l.confirmed_by === 'sheikh';
    if (l.part !== 'sabaq' || !(l.verdict === 'pass' || (bySheikh && m[2] === 'sendback'))) fail(409, 'Only a sabaq heard by the Sheikh and waiting can be confirmed or sent back.');
    const r = lessonView(l), b = await body(request);
    const map = await getMap(env, l.learner);
    const day = dayOf(b.day);
    if (m[2] === 'confirm') {
      P.setBits(map.confirmed, r, true);
      await run(env, "UPDATE lesson SET verdict = 'confirmed', confirmed_by = ? WHERE id = ?", who.user, l.id);
      await run(env, "INSERT INTO lesson (learner, day, part, range_from, range_to, heard_by, verdict, note) VALUES (?, ?, 'ard', ?, ?, ?, 'confirmed', ?)", l.learner, day, l.range_from, l.range_to, who.user, `Confirmed lesson ${l.id}${b.note ? `: ${clean(b.note, 200)}` : ''}`);
    } else {
      P.setBits(map.heard, r, false);
      P.setBits(map.confirmed, r, false);
      await run(env, "UPDATE lesson SET verdict = 'sent_back' WHERE id = ?", l.id);
      await run(env, "INSERT INTO lesson (learner, day, part, range_from, range_to, heard_by, verdict, note) VALUES (?, ?, 'ard', ?, ?, ?, 'sent_back', ?)", l.learner, day, l.range_from, l.range_to, who.user, `Sent back lesson ${l.id}${b.note ? `: ${clean(b.note, 200)}` : ''}`);
    }
    await putMap(env, l.learner, map);
    await audit(env, who, `lesson.${m[2]}`, `lesson:${l.id} ${l.learner}`);
    return [200, { ok: true }];
  }

  // ── Ustadh: one student ──
  if ((m = /^\/learner\/([^/]+)\/card$/.exec(path)) && GET) return card(env, await learnerFor(env, who, decodeURIComponent(m[1]), ['head', 'ustadh', 'examiner']), who, dayOf(url.searchParams.get('day')));
  if ((m = /^\/learner\/([^/]+)\/(placement|plan|note|list|release|exam)$/.exec(path)) && POST) {
    const mem = await learnerFor(env, who, decodeURIComponent(m[1]));
    const learner = mem.learner, b = await body(request);
    if (m[2] === 'placement') return placement(env, who, mem, b);
    if (m[2] === 'plan') {
      const prev = (await currentPlan(env, learner)).plan;
      const p = await savePlan(env, who, learner, { ...prev, ...(b.plan ?? {}), released: prev.released }, b.reason || 'Plan changed by the Ustadh');
      await run(env, 'UPDATE member SET band = ?, days_per_week = ? WHERE halqa_id = ? AND learner = ?', p.band, p.daysPerWeek, mem.halqa_id, learner);
      await audit(env, who, 'plan.set', learner);
      return [200, { ok: true, plan: p }];
    }
    if (m[2] === 'release') {
      const prev = (await currentPlan(env, learner)).plan;
      const p = await savePlan(env, who, learner, { ...prev, released: new Date().toISOString() }, clean(b.reason, 200) || 'Dohr released: new lessons start again');
      await audit(env, who, 'dohr.release', learner);
      return [200, { ok: true, plan: p }];
    }
    if (m[2] === 'note') {
      const text = clean(b.body, 1500), vis = VIS.includes(b.visibility) ? b.visibility : 'staff';
      if (!text) fail(400, 'Write the note.');
      const r = await run(env, 'INSERT INTO note (learner, author, visibility, body) VALUES (?, ?, ?, ?)', learner, who.user, vis, text);
      await audit(env, who, 'note.add', `${learner} ${vis}`);
      return [200, { ok: true, id: r.meta?.last_row_id }];
    }
    if (m[2] === 'list') {
      const kind = LIST_KINDS.includes(b.kind) ? b.kind : null, ref = clean(b.ref, 60);
      if (!kind || !ref) fail(400, 'Choose the list and write the page or ayahs.');
      const r = await run(env, 'INSERT INTO list_item (learner, kind, ref, note) VALUES (?, ?, ?, ?)', learner, kind, ref, clean(b.note, 300) || null);
      if (kind === 'weak') await weakBits(env, learner, ref, true);
      await audit(env, who, 'list.add', `${learner} ${kind} ${ref}`);
      return [200, { ok: true, id: r.meta?.last_row_id }];
    }
    if (m[2] === 'exam') return bookExam(env, who, mem, b);
  }
  if ((m = /^\/list\/(\d+)\/resolve$/.exec(path)) && POST) {
    const it = await one(env, 'SELECT * FROM list_item WHERE id = ?', Number(m[1]));
    if (!it) fail(404, 'Not found.');
    await learnerFor(env, who, it.learner);
    await run(env, "UPDATE list_item SET resolved = datetime('now') WHERE id = ?", it.id);
    if (it.kind === 'weak') await weakBits(env, it.learner, it.ref, false);
    await audit(env, who, 'list.resolve', `${it.learner} ${it.kind} ${it.ref}`);
    return [200, { ok: true }];
  }

  // ── exams ──
  if ((m = /^\/exam\/([A-Z0-9-]+)(?:\/(open|release|tap|untap|premark|grade|certify))?$/.exec(path))) {
    const ex = await one(env, 'SELECT * FROM exam WHERE id = ?', m[1]);
    if (!ex) fail(404, 'That exam was not found.');
    await learnerFor(env, who, ex.learner, ['head', 'ustadh', 'examiner']);
    if (!m[2] && GET) return examView(env, ex, who);
    if (m[2] && POST) return examAction(request, env, who, ex, m[2]);
  }
  if ((m = /^\/certificate\/([^/]+)\/revoke$/.exec(path)) && POST) {
    if (!isStaff(who) || who.role !== 'head') fail(403, 'Only the head can revoke a certificate.');
    const c = await one(env, 'SELECT * FROM certificate WHERE code = ?', normaliseCode(decodeURIComponent(m[1])) ?? '');
    if (!c) fail(404, 'No certificate has that code.');
    if (c.learner) await learnerFor(env, who, c.learner, ['head']);
    const reason = clean((await body(request)).reason, 300);
    if (!reason) fail(400, 'Write the reason.');
    await run(env, 'UPDATE certificate SET revoked = 1, reason = ? WHERE code = ?', reason, c.code);
    await audit(env, who, 'certificate.revoke', c.code);
    return [200, { ok: true }];
  }
  if (path === '/audit' && GET) {
    if (!isStaff(who) || who.role !== 'head') fail(403, 'Only the head can read the audit.');
    const target = clean(url.searchParams.get('target'), 120);
    const rows = target ? await all(env, 'SELECT * FROM audit WHERE target LIKE ? ORDER BY id DESC LIMIT 200', `%${target}%`) : await all(env, 'SELECT * FROM audit ORDER BY id DESC LIMIT 200');
    return [200, { ok: true, audit: rows }];
  }
  return [404, { error: 'Not found.' }];
}
const safeJson = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

async function weakBits(env, learner, ref, on) {
  const p = /^p:?(\d{1,3})$/i.exec(String(ref).trim()) ?? /^page\s*(\d{1,3})$/i.exec(String(ref).trim());
  if (!p || Number(p[1]) < 1 || Number(p[1]) > 604) return;
  const [a, b] = pageRange(Number(p[1]));
  const map = await getMap(env, learner);
  P.setBits(map.weak, { from: a, to: b - 1 }, on);
  await putMap(env, learner, map);
}

// ── the student's side ──
async function memberOf(env, who) {
  if (who.kind !== 'child' && who.kind !== 'adult') fail(403, 'For a student\'s own sign-in.');
  return one(env, "SELECT m.*, h.name AS halqa_name, h.ustadh_id, h.audience, h.settings_json FROM member m JOIN halqa h ON h.id = m.halqa_id WHERE m.learner = ? AND m.status != 'left' ORDER BY m.joined DESC LIMIT 1", who.learner);
}
function partOut(x, lessons, part, day) {
  if (!x) return null;
  const l = lessons.filter((r) => r.part === part && r.day === day).pop();
  const tally = l ? safeJson(l.ai_tally_json) : null;
  return { part, ...rangeOut(x), done: !!x.done, verdict: x.verdict ?? null, halved: !!x.halved, mark: P.childMark(x.verdict, tally) };
}
// the juz exam as the student sees it in a Sheikh halqa: open (the question to recite now), passed (waiting for the
// Ustadh's signature), not yet (with the days to wait), or ready to start; null when there is none
async function examState(env, learner, map, gateJ) {
  const ex = await one(env, "SELECT * FROM exam WHERE learner = ? AND status IN ('scheduled', 'open') ORDER BY created DESC LIMIT 1", learner);
  if (ex) {
    const j = Number(/^Juz (\d+)$/.exec(ex.scope)?.[1]);
    if (ex.mode !== 'sheikh') return { state: 'booked', juz: j, title: P.juzTitle(j) };
    const integ = safeJson(ex.integrity_json) ?? {}, qs = safeJson(ex.questions_json) ?? [];
    const q = qs.find((x) => !(integ.answered ?? []).includes(x.q));
    return { state: 'open', id: ex.id, juz: j, title: P.juzTitle(j), of: qs.length, q: q ? { q: q.q, ...P.toKeys(q) } : null };
  }
  const graded = await all(env, "SELECT id, scope, band, graded, mode FROM exam WHERE learner = ? AND status = 'graded' ORDER BY graded DESC LIMIT 20", learner);
  for (const e of graded) {
    if (!(await passedExam(env, e))) continue;
    if (await one(env, 'SELECT code FROM certificate WHERE exam_id = ?', e.id)) continue;
    const j = Number(/^Juz (\d+)$/.exec(e.scope)?.[1]);
    return { state: 'passed', juz: j, title: P.juzTitle(j), band: e.band };
  }
  const certs = new Set((await all(env, 'SELECT scope FROM certificate WHERE learner = ? AND revoked = 0', learner)).map((c) => c.scope));
  const ready = [];
  for (let k = 1; k <= 30; k++) if (P.juzReady(map.confirmed, k) && !certs.has(`Juz ${k}`)) ready.push(k);
  const j = gateJ && ready.includes(gateJ) ? gateJ : ready[ready.length - 1];   // the juz that holds new lessons, else the latest
  if (!j) return null;
  const last = graded.find((e) => e.scope === `Juz ${j}`);
  if (last) {
    const days = Number(await setting(env, 'exam.retakeDays')) || 7;
    const since = (Date.now() - Date.parse(String(last.graded).replace(' ', 'T') + 'Z')) / 864e5;
    if (since < days) return { state: 'notyet', juz: j, title: P.juzTitle(j), wait: Math.ceil(days - since) };
  }
  return { state: 'ready', juz: j, title: P.juzTitle(j) };
}
async function meToday(env, who, day) {
  let mem = await memberOf(env, who);
  if (!mem) return [200, { ok: true, member: false }];
  const listener = listenerOf(mem, mem);
  if (mem.status === 'placement' && listener === 'sheikh' && (await autoPlace(env, { id: mem.halqa_id, audience: mem.audience }, who.learner))) mem = await memberOf(env, who);
  const person = await one(env, 'SELECT name, age_band FROM person WHERE id = ?', who.learner);
  const ustadh = await one(env, 'SELECT name, gender FROM person WHERE id = ?', `s:${mem.ustadh_id}`);
  const base = { ok: true, member: true, listener, halqa: { name: mem.halqa_name, ustadh: `${honorific(ustadh?.gender)} ${ustadh?.name || mem.ustadh_id}` }, young: person?.age_band === 'u10', day };
  if (mem.status === 'placement') return [200, { ...base, placement: true, parts: [] }];
  if (mem.status !== 'active') return [200, { ...base, paused: true, parts: [] }];
  const { t, plan, map, lessons } = await todayFor(env, who.learner, day, { gate: listener === 'sheikh' });
  const exam = listener === 'sheikh' ? await examState(env, who.learner, map, t.brakes.examGate) : null;
  const notes = await all(env, "SELECT body, created FROM note WHERE learner = ? AND visibility = 'learner' ORDER BY id DESC LIMIT 2", who.learner);
  const watch = await all(env, 'SELECT kind, ref FROM list_item WHERE learner = ? AND resolved IS NULL ORDER BY id DESC LIMIT 6', who.learner);
  const weekStart = new Date(Date.parse(day) - 6 * 864e5).toISOString().slice(0, 10);
  const week = new Set(lessons.filter((l) => l.day >= weekStart && l.day <= day).map((l) => l.day)).size;
  const j = P.currentJuz(memorisedOf(map), plan);
  const sum = juzSummary(map)[j - 1];
  return [200, { ...base, parts: P.PARTS.map((k) => partOut(t[k], lessons, k, day)).filter(Boolean),
    dohr: t.brakes.dohr, planPaused: t.brakes.paused, halved: !!t.sabaq?.halved, examGate: t.brakes.examGate ?? null, exam,
    plan: { lines: P.linesPerDay(plan), daysPerWeek: plan.daysPerWeek }, week: { days: week, of: plan.daysPerWeek },
    juz: { juz: j, title: P.juzTitle(j), ayahs: sum.ayahs, memorised: sum.memorised, confirmed: sum.confirmed, strip: juzStrip(map, j).map((x) => x.state) },
    notes: notes.map((n) => ({ text: n.body, date: String(n.created).slice(0, 10) })), watch: watch.map((w) => ({ kind: w.kind, ref: w.ref })) }];
}
async function meLesson(request, env, who) {
  const mem = await memberOf(env, who);
  if (!mem || mem.status !== 'active') fail(403, 'You are not in a halqa yet.');
  const b = await body(request);
  const part = P.PARTS.includes(b.part) ? b.part : null;
  const r = P.fromKeys(b.range ?? {});
  if (!part || !r) fail(400, 'Unknown part or range.');
  const day = dayOf(b.day);
  const mode = listenerOf(mem, mem);
  const { t, map } = await todayFor(env, who.learner, day, { gate: mode === 'sheikh' });
  const want = t[part];
  if (!want || want.from !== r.from || want.to !== r.to) fail(409, 'That is not today\'s ' + part + '. Open it again from Today.');
  const rule = await setting(env, 'sabaq.pass');
  if (!rule) fail(503, 'The Hifz Halqa is not set up yet.');
  // only these numbers are kept from the Sheikh's tally; nothing else from the device is stored
  const tl = b.tally ?? {};
  const tally = {};
  for (const k of ['words', 'first', 'wrong', 'prompt', 'hint', 'unclear', 'back', 'tajweed']) tally[k] = Math.max(0, Math.min(100000, Math.round(Number(tl[k]) || 0)));
  const verdict = P.verdictOf(tally, P.lineCount(r.from, r.to), rule);
  const errors = (Array.isArray(b.errors) ? b.errors : []).slice(0, 50).map((e) => ({ s: Number(e?.s), a: Number(e?.a), kind: clean(e?.kind, 20) })).filter((e) => P.idx(e.s, e.a) >= r.from && P.idx(e.s, e.a) <= r.to);
  const listener = ['sheikh', 'sheikh-h', 'base'].includes(b.listener) ? b.listener : 'base';
  const session = clean(b.session_ref, 80) || null;
  // the Sheikh listens for this student: a passed sabaq is confirmed at once, as the Sheikh's confirmation; with the
  // Ustadh stepping in it stays provisional ('pass') until he hears it
  const bySheikh = part === 'sabaq' && verdict === 'pass' && mode === 'sheikh';
  const res = await run(env, "INSERT INTO lesson (learner, day, part, range_from, range_to, heard_by, listener, ai_tally_json, verdict, errors_json, session_ref, confirmed_by) VALUES (?, ?, ?, ?, ?, 'ai', ?, ?, ?, ?, ?, ?)",
    who.learner, day, part, keyStr(r.from), keyStr(r.to), listener, JSON.stringify(tally), bySheikh ? 'confirmed' : verdict, errors.length ? JSON.stringify(errors) : null, session, bySheikh ? 'sheikh' : null);
  // the map: a passed sabaq is heard (and confirmed, when the Sheikh is the listener); revision dates its pages
  if (part === 'sabaq') { P.setBits(map.sabaq, r, verdict !== 'pass'); if (verdict === 'pass') P.setBits(map.heard, r, true); if (bySheikh) P.setBits(map.confirmed, r, true); }
  else for (const p of P.pagesOf(r)) map.pageRev[p] = day;
  // a weak manzil puts its pages (where the errors were, or the first page) on the weak list
  if (part === 'manzil' && verdict === 'repeat') {
    const pages = errors.length ? [...new Set(errors.map((e) => pageOf(P.idx(e.s, e.a))))] : [pageOf(r.from)];
    for (const p of pages.slice(0, 5)) {
      if (!(await one(env, "SELECT id FROM list_item WHERE learner = ? AND kind = 'weak' AND ref = ? AND resolved IS NULL", who.learner, `p:${p}`))) await run(env, "INSERT INTO list_item (learner, kind, ref, note) VALUES (?, 'weak', ?, ?)", who.learner, `p:${p}`, `Manzil ${day}`);
      const [a, z] = pageRange(p); P.setBits(map.weak, { from: a, to: z - 1 }, true);
    }
  }
  await putMap(env, who.learner, map);
  if (bySheikh) await audit(env, SHEIKH, 'lesson.confirm', `lesson:${res.meta?.last_row_id} ${who.learner}`);
  return [200, { ok: true, id: res.meta?.last_row_id, verdict, mark: P.childMark(verdict, tally), provisional: part === 'sabaq' && verdict === 'pass' && !bySheikh, heardBy: bySheikh ? 'sheikh' : part === 'sabaq' ? 'ustadh' : null }];
}
async function meMap(env, who) {
  const mem = await memberOf(env, who);
  if (!mem) return [200, { ok: true, member: false }];
  const map = await getMap(env, who.learner);
  const certs = await all(env, 'SELECT code, title, band, issued, revoked FROM certificate WHERE learner = ? ORDER BY issued DESC', who.learner);
  const exams = await all(env, 'SELECT scope, attempt, status, mode, total, band, created, graded FROM exam WHERE learner = ? ORDER BY created DESC LIMIT 30', who.learner);
  const w = writeMap(map);
  return [200, { ok: true, member: true, juz: juzSummary(map), bits: { heard: w.heard, confirmed: w.confirmed, weak: w.weak, certified: w.certified },
    certificates: certs.map((c) => ({ code: c.code, title: c.title, band: c.band, date: String(c.issued).slice(0, 10), revoked: !!c.revoked })),
    exams: exams.map((e) => ({ scope: e.scope, attempt: e.attempt, status: e.status, mode: e.mode, total: e.status === 'graded' ? e.total : null, band: e.status === 'graded' ? e.band : null, date: String(e.graded || e.created).slice(0, 10) })) }];
}
async function meExam(env, who) {
  if (who.kind !== 'child' && who.kind !== 'adult') fail(403, 'For a student\'s own sign-in.');
  const ex = await one(env, "SELECT id, scope, status, questions_json, integrity_json FROM exam WHERE learner = ? AND status IN ('scheduled', 'open') ORDER BY created DESC LIMIT 1", who.learner);
  if (!ex) return [200, { ok: true, exam: null }];
  const released = Number(safeJson(ex.integrity_json)?.released) || 0;
  const qs = (safeJson(ex.questions_json) ?? []).filter((q) => q.q <= released).map((q) => ({ q: q.q, ...P.toKeys(q) }));
  return [200, { ok: true, exam: { id: ex.id, scope: ex.scope, status: ex.status, questions: qs } }];
}
// ── a juz exam with the Sheikh (a Sheikh halqa): the student starts it from Today once the whole juz is confirmed. The
// Worker draws the questions as for an Ustadh's exam and releases them one at a time; each is recited in the
// recitation room (locked range, from memory, the Sheikh listening), and its tally comes back as exam taps
// (sheikh.mjs sheikhTaps). After the last question the exam is graded with examScore and the D1 rubric, as mode
// 'sheikh' with the examiner 'sheikh'. A pass unlocks the next juz; the certificate waits for a human signature.
async function meExamStart(request, env, who) {
  const mem = await memberOf(env, who);
  if (!mem || mem.status !== 'active') fail(403, 'You are not in a halqa yet.');
  if (listenerOf(mem, mem) !== 'sheikh') fail(409, 'Your Ustadh holds your juz exam with you.');
  const map = await getMap(env, who.learner);
  const st = await examState(env, who.learner, map, Number((await body(request)).juz) || 0);
  if (st?.state === 'open') return [200, { ok: true, exam: st }];
  if (st?.state !== 'ready') fail(409, st?.state === 'notyet' ? `You can take the ${st.title} exam again in ${st.wait} day${st.wait === 1 ? '' : 's'}.` : 'There is no juz exam to start.');
  const scope = `Juz ${st.juz}`;
  const attempt = 1 + Number((await one(env, "SELECT COUNT(*) AS n FROM exam WHERE learner = ? AND scope = ? AND status = 'graded'", who.learner, scope))?.n || 0);
  const id = `EX-${randomCode(10)}`;
  const qs = P.drawQuestions(st.juz, 3, rand);   // drawn here, once, as when an Ustadh opens an exam
  await run(env, "INSERT INTO exam (id, learner, type, scope, attempt, mode, examiners, status, questions_json, integrity_json) VALUES (?, ?, 'juz', ?, ?, 'sheikh', 'sheikh', 'open', ?, ?)",
    id, who.learner, scope, attempt, JSON.stringify(qs), JSON.stringify({ released: 1, answered: [], opened: nowIso() }));
  await audit(env, SHEIKH, 'exam.open', `${id} ${who.learner} ${scope}`);
  return [200, { ok: true, exam: await examState(env, who.learner, map) }];
}
async function meExamAnswer(request, env, who) {
  const mem = await memberOf(env, who);
  if (!mem) fail(403, 'You are not in a halqa yet.');
  const b = await body(request);
  const ex = await one(env, "SELECT * FROM exam WHERE id = ? AND learner = ? AND mode = 'sheikh' AND status = 'open'", clean(b.id, 20), who.learner);
  if (!ex) fail(404, 'That exam is not open.');
  const qs = safeJson(ex.questions_json) ?? [], integ = safeJson(ex.integrity_json) ?? {};
  const answered = integ.answered ?? [];
  const q = qs.find((x) => !answered.includes(x.q));
  if (!q || Number(b.q) !== q.q) fail(409, 'That is not the question to recite now. Open the exam again from Today.');
  // only numbers come from the device: the Sheikh's tally and how many ayahs were recited
  const tl = b.tally ?? {}, tally = {};
  for (const k of ['words', 'first', 'wrong', 'prompt', 'hint', 'unclear', 'back', 'tajweed']) tally[k] = Math.max(0, Math.min(100000, Math.round(Number(tl[k]) || 0)));
  const taps = sheikhTaps(q.q, tally, { expectedAyahs: q.to - q.from + 1, ayahs: b.ayahs == null ? null : Number(b.ayahs) });
  for (const t of taps) await run(env, 'INSERT INTO exam_tap (exam_id, q, kind, pos, t_ms, rule) VALUES (?, ?, ?, ?, 0, NULL)', ex.id, t.q, t.kind, t.pos);
  answered.push(q.q);
  const next = qs.find((x) => !answered.includes(x.q));
  const pm = safeJson(ex.ai_premark_json) ?? { by: 'sheikh', questions: {} };
  pm.questions[q.q] = tally;
  pm.text = `Run by the Sheikh: ${Object.entries(pm.questions).map(([k, t]) => `question ${k}, ${t.words} words, ${t.wrong} wrong, ${t.prompt + t.hint} given`).join('; ')}.`;
  await run(env, 'UPDATE exam SET integrity_json = ?, ai_premark_json = ? WHERE id = ?', JSON.stringify({ ...integ, answered, released: next ? next.q : qs.length }), JSON.stringify(pm), ex.id);
  await audit(env, SHEIKH, 'exam.answer', `${ex.id} q${q.q} taps=${taps.length}`);
  if (next) return [200, { ok: true, done: false, next: { q: next.q, ...P.toKeys(next) }, of: qs.length }];
  const score = await gradeExam(env, SHEIKH, ex);
  return [200, { ok: true, done: true, passed: score.passed, band: score.passed ? score.band : null, juz: Number(/^Juz (\d+)$/.exec(ex.scope)?.[1]) }];
}

// ── the Ustadh's views ──
async function roster(env, h, day) {
  const mems = await all(env, "SELECT * FROM member WHERE halqa_id = ? AND status != 'left' ORDER BY joined", h.id);
  const nm = await names(env, [...mems.map((x) => x.learner), `s:${h.ustadh_id}`]);
  const weekStart = new Date(Date.parse(day) - 6 * 864e5).toISOString().slice(0, 10);
  const out = [];
  for (const mem of mems) {
    const listener = listenerOf(h, mem);
    const row = { learner: mem.learner, name: nm[mem.learner]?.name ?? mem.learner.slice(2), age: nm[mem.learner]?.age_band ?? null, status: mem.status, band: mem.band, daysPerWeek: mem.days_per_week, consent: !!mem.consent_by, listener, stepIn: !!Number(mem.ustadh_hears) };
    if (mem.status === 'active') {
      const { t, map, lessons, plan } = await todayFor(env, mem.learner, day, { gate: listener === 'sheikh' });
      row.examGate = t.brakes.examGate ?? null;
      row.today = Object.fromEntries(P.PARTS.map((k) => [k, t[k] ? (t[k].done ? 'done' : t[k].verdict === 'repeat' ? 'repeat' : 'todo') : 'none']));
      row.dohr = t.brakes.dohr; row.halved = t.brakes.halve; row.paused = t.brakes.paused;
      row.week = new Set(lessons.filter((l) => l.day >= weekStart && l.day <= day).map((l) => l.day)).size;
      const last = lessons.map((l) => l.day).sort().pop();
      row.missed = last ? Math.max(0, P.daysBetween(last, day)) : null;
      row.provisional = lessons.filter((l) => l.part === 'sabaq' && l.verdict === 'pass').length;
      const j = P.currentJuz(memorisedOf(map), plan);
      row.juz = j;
      const ready = [];
      for (let k = 1; k <= 30; k++) if (P.juzReady(map.confirmed, k)) ready.push(k);
      const certs = new Set((await all(env, 'SELECT scope FROM certificate WHERE learner = ? AND revoked = 0', mem.learner)).map((c) => c.scope));
      // ready for an exam: confirmed, not certified, and not passed already (a pass waits in Ready to sign)
      row.examReady = [];
      for (const k of ready) if (!certs.has(`Juz ${k}`) && !(await juzPassed(env, mem.learner, k))) row.examReady.push(k);
    }
    out.push(row);
  }
  const certs = await all(env, "SELECT e.id, e.learner, e.scope, e.band, e.mode, e.total, e.graded FROM exam e JOIN member m ON m.learner = e.learner AND m.halqa_id = ? WHERE e.status = 'graded' AND e.id NOT IN (SELECT exam_id FROM certificate WHERE exam_id IS NOT NULL)", h.id);
  const passedNoCert = [];
  for (const e of certs) { if (await passedExam(env, e)) passedNoCert.push({ id: e.id, learner: e.learner, name: nm[e.learner]?.name ?? e.learner.slice(2), scope: e.scope, band: e.band, mode: e.mode, total: e.total, graded: e.graded }); }
  const exams = await all(env, "SELECT e.id, e.learner, e.scope, e.status, e.attempt, e.mode FROM exam e JOIN member m ON m.learner = e.learner AND m.halqa_id = ? WHERE e.status IN ('scheduled', 'open') ORDER BY e.created", h.id);
  return [200, { ok: true, halqa: { id: h.id, name: h.name, audience: h.audience, gender: h.gender, org: h.org, ustadh: h.ustadh_id, ustadhName: staffLabel(nm, h.ustadh_id), listener: halqaListener(h) }, day, members: out,
    exams: exams.map((e) => ({ ...e, name: nm[e.learner]?.name ?? e.learner.slice(2) })), toSign: passedNoCert }];
}
async function passedExam(env, e) {
  const rubric = await setting(env, 'exam.rubric');
  if (!rubric) return false;
  const bands = [...rubric.bands].map((b) => b.name);
  return bands.includes(e.band);
}
async function card(env, mem, who, day) {
  const learner = mem.learner;
  const { t, plan, map, lessons } = await todayFor(env, learner, day, { gate: listenerOf(mem, mem) === 'sheikh' });
  const nm = await names(env, [learner]);
  const versions = await all(env, 'SELECT id, set_by, reason, created FROM plan WHERE learner = ? ORDER BY id DESC LIMIT 12', learner);
  const notes = await all(env, 'SELECT id, author, visibility, body, created FROM note WHERE learner = ? ORDER BY id DESC LIMIT 30', learner);
  const lists = await all(env, 'SELECT id, kind, ref, note, created FROM list_item WHERE learner = ? AND resolved IS NULL ORDER BY kind, id', learner);
  const recent = await all(env, 'SELECT id, day, part, range_from, range_to, heard_by, listener, verdict, confirmed_by, ai_tally_json, session_ref, note FROM lesson WHERE learner = ? ORDER BY id DESC LIMIT 40', learner);
  const exams = await all(env, 'SELECT id, type, scope, attempt, status, mode, total, band, created, graded FROM exam WHERE learner = ? ORDER BY created DESC', learner);
  const certs = await all(env, 'SELECT code, title, band, issued, revoked, reason, exam_id FROM certificate WHERE learner = ? ORDER BY issued DESC', learner);
  const mm = memorisedOf(map);
  const j = P.currentJuz(mm, plan);
  const ready = [];
  for (let k = 1; k <= 30; k++) if (P.juzReady(map.confirmed, k)) ready.push(k);
  const placement = await one(env, "SELECT day, verdict, note, heard_by FROM lesson WHERE learner = ? AND part = 'placement' ORDER BY id DESC LIMIT 1", learner);
  return [200, { ok: true, learner, name: nm[learner]?.name ?? learner.slice(2), age: nm[learner]?.age_band ?? null,
    listener: listenerOf(mem, mem), halqaListener: halqaListener(mem), stepIn: !!Number(mem.ustadh_hears),
    member: { halqa: mem.halqa_id, halqaName: mem.halqa_name, status: mem.status, band: mem.band, start: mem.start_variant, daysPerWeek: mem.days_per_week, consent: mem.consent_by, joined: mem.joined },
    placement, plan, linesPerDay: P.linesPerDay(plan), versions,
    today: Object.fromEntries(P.PARTS.map((k) => [k, t[k] ? { ...rangeOut(t[k]), done: !!t[k].done, verdict: t[k].verdict ?? null, halved: !!t[k].halved } : null])), brakes: t.brakes,
    juz: j, juzTitle: P.juzTitle(j), left: P.juzLeft(mm, plan, j), strip: juzStrip(map, j), summary: juzSummary(map), examReady: await (async () => { const out = []; for (const k of ready) if (!(await juzPassed(env, learner, k))) out.push(k); return out; })(),
    notes: notes.filter((n) => who.role !== 'examiner' || n.visibility !== 'staff' || n.author === who.user), lists, lessons: recent, exams, certificates: certs }];
}
async function placement(env, who, mem, b) {
  const learner = mem.learner;
  const gate = b.gate === 'yes' ? 'yes' : b.gate === 'no' ? 'no' : null;
  if (!gate) fail(400, 'Choose whether the student reads soundly enough to begin hifz.');
  const plan = P.normalisePlan({ ...(b.plan ?? {}) });
  // credited: what the student already holds, heard by the Ustadh at the placement sitting (confirmed by a human)
  const credited = [];
  for (const k of Array.isArray(b.credited) ? b.credited.slice(0, 40) : []) { const r = P.fromKeys(k); if (r) credited.push(r); }
  for (const j of Array.isArray(b.creditedJuz) ? b.creditedJuz.slice(0, 30) : []) if (Number(j) >= 1 && Number(j) <= 30) credited.push(P.juzRange(Number(j)));
  if (gate === 'yes' && credited.length) {
    const map = await getMap(env, learner);
    for (const r of credited) { P.setBits(map.confirmed, r, true); P.setBits(map.heard, r, true); }
    await putMap(env, learner, map);
  }
  const note = clean(b.note, 500);
  const first = credited[0];
  await run(env, "INSERT INTO lesson (learner, day, part, range_from, range_to, heard_by, verdict, note) VALUES (?, ?, 'placement', ?, ?, ?, ?, ?)",
    learner, dayOf(b.day), first ? keyStr(first.from) : '1:1', first ? keyStr(first.to) : '1:1', who.user, gate === 'yes' ? 'pass' : 'repeat',
    [`Gate: ${gate}`, credited.length ? `credited ${credited.map((r) => `${keyStr(r.from)}-${keyStr(r.to)}`).join(', ')}` : '', note].filter(Boolean).join(' · '));
  await run(env, 'UPDATE member SET status = ?, band = ?, start_variant = ?, days_per_week = ? WHERE halqa_id = ? AND learner = ?', gate === 'yes' ? 'active' : 'placement', plan.band, plan.start, plan.daysPerWeek, mem.halqa_id, learner);
  const p = gate === 'yes' ? await savePlan(env, who, learner, plan, 'Placement') : null;
  await audit(env, who, 'placement', `${learner} gate=${gate}`);
  return [200, { ok: true, gate, plan: p }];
}

// ── exams ──
async function bookExam(env, who, mem, b) {
  const j = Number(b.juz);
  if (!(j >= 1 && j <= 30)) fail(400, 'Choose the juz.');
  const learner = mem.learner, scope = `Juz ${j}`;
  const map = await getMap(env, learner);
  if (!P.juzReady(map.confirmed, j)) fail(409, `The juz exam opens when all of Juz ${j} is confirmed by the Ustadh.`);
  if (await one(env, "SELECT id FROM exam WHERE learner = ? AND scope = ? AND status IN ('scheduled', 'open')", learner, scope)) fail(409, 'That exam is already booked.');
  if (await one(env, 'SELECT code FROM certificate WHERE learner = ? AND scope = ? AND revoked = 0', learner, scope)) fail(409, 'That juz is already certified.');
  const graded = await all(env, "SELECT * FROM exam WHERE learner = ? AND scope = ? AND status = 'graded' ORDER BY graded DESC", learner, scope);
  const last = graded[0];
  if (last) {
    if (await passedExam(env, last)) fail(409, 'That exam was passed: issue its certificate.');
    const days = Number(await setting(env, 'exam.retakeDays')) || 7;
    const since = (Date.now() - Date.parse(String(last.graded).replace(' ', 'T') + 'Z')) / 864e5;
    if (since < days) fail(409, `A retake can be booked ${days} days after the last attempt (${Math.ceil(days - since)} more).`);
  }
  const id = `EX-${randomCode(10)}`;
  await run(env, "INSERT INTO exam (id, learner, type, scope, attempt, mode, examiners, status) VALUES (?, ?, 'juz', ?, ?, 'in-person', ?, 'scheduled')", id, learner, scope, graded.length + 1, who.user);
  await audit(env, who, 'exam.book', `${id} ${learner} ${scope}`);
  return [200, { ok: true, id, attempt: graded.length + 1 }];
}
// the grade of record: examScore of the taps with the D1 rubric, nothing else (an Ustadh's taps, or the Sheikh's tally
// turned into taps); a fail puts the pages where marks fell on the weak list, for the revision plan
async function gradeExam(env, who, ex) {
  const { score, taps } = await scoreOf(env, ex.id);
  const s = score.sections;
  await run(env, "UPDATE exam SET status = 'graded', hifz = ?, tajweed = ?, adaa = ?, total = ?, band = ?, graded = datetime('now') WHERE id = ?", s.hifz ?? null, s.tajweed ?? null, s.adaa ?? null, score.total, score.band, ex.id);
  if (!score.passed) {
    const qs = safeJson(ex.questions_json) ?? [];
    const map = await getMap(env, ex.learner);
    for (const q of qs) {
      if (!score.questions[q.q]) continue;
      const p = pageOf(q.from);
      if (!(await one(env, "SELECT id FROM list_item WHERE learner = ? AND kind = 'weak' AND ref = ? AND resolved IS NULL", ex.learner, `p:${p}`))) await run(env, "INSERT INTO list_item (learner, kind, ref, note) VALUES (?, 'weak', ?, ?)", ex.learner, `p:${p}`, `${ex.scope} exam, question ${q.q}`);
      const [a, z] = pageRange(p); P.setBits(map.weak, { from: a, to: z - 1 }, true);
    }
    await putMap(env, ex.learner, map);
  }
  await audit(env, who, 'exam.grade', `${ex.id} ${score.total} ${score.band} taps=${taps.length}`);
  return score;
}
async function examTaps(env, id) { return all(env, 'SELECT rowid AS n, q, kind, pos, t_ms, rule FROM exam_tap WHERE exam_id = ? ORDER BY rowid', id); }
async function scoreOf(env, id) {
  const rubric = await setting(env, 'exam.rubric');
  if (!rubric) fail(503, 'The exam rubric is not set.');
  const taps = await examTaps(env, id);
  return { score: examScore(taps.map((t) => ({ q: t.q, kind: t.kind, pos: t.pos, rule: t.rule || undefined })), rubric), taps, rubric };
}
async function examView(env, ex, who) {
  const { score, taps, rubric } = await scoreOf(env, ex.id);
  const nm = await names(env, [ex.learner, ...String(ex.examiners || '').split(',').map((u) => `s:${u}`)]);
  const qs = safeJson(ex.questions_json);
  return [200, { ok: true, exam: { id: ex.id, learner: ex.learner, name: nm[ex.learner]?.name ?? ex.learner.slice(2), type: ex.type, scope: ex.scope, attempt: ex.attempt, mode: ex.mode, status: ex.status,
    examiners: String(ex.examiners || '').split(',').filter(Boolean).map((u) => staffLabel(nm, u)),
    released: Number(safeJson(ex.integrity_json)?.released) || 0,
    questions: qs ? qs.map((q) => ({ q: q.q, ...P.toKeys(q), lines: q.lines })) : null,
    premark: safeJson(ex.ai_premark_json), graded: ex.graded, total: ex.total, band: ex.band, sections: ex.total != null ? { hifz: ex.hifz, tajweed: ex.tajweed, adaa: ex.adaa } : null,
    certificate: (await one(env, 'SELECT code, revoked FROM certificate WHERE exam_id = ?', ex.id)) ?? null },
  taps, score, rubric: { sections: rubric.sections, bands: rubric.bands, below: rubric.below, kinds: Object.keys(rubric.deduct), perRule: Object.keys(rubric.deduct).filter((k) => rubric.deduct[k].perRule), rules: TAJWEED_RULES }, you: who.user }];
}
async function examAction(request, env, who, ex, action) {
  const b = await body(request);
  const mine = String(ex.examiners || '').split(',').includes(who.user);
  if (action === 'open') {
    if (ex.status !== 'scheduled' && ex.status !== 'open') fail(409, 'This exam is finished.');
    let qs = safeJson(ex.questions_json);
    if (!qs) {   // drawn here, once, at the moment the exam opens
      const j = Number(/^Juz (\d+)$/.exec(ex.scope)?.[1]);
      if (!j) fail(400, 'Unknown exam scope.');
      qs = P.drawQuestions(j, 3, rand);
    }
    const examiners = [...new Set([...String(ex.examiners || '').split(',').filter(Boolean), who.user])].join(',');
    await run(env, "UPDATE exam SET status = 'open', questions_json = ?, examiners = ?, integrity_json = COALESCE(integrity_json, ?) WHERE id = ?", JSON.stringify(qs), examiners, JSON.stringify({ released: 0, opened: nowIso() }), ex.id);
    await audit(env, who, 'exam.open', ex.id);
    return examView(env, await one(env, 'SELECT * FROM exam WHERE id = ?', ex.id), who);
  }
  if (ex.status !== 'open' && action !== 'certify' && action !== 'premark') fail(409, ex.status === 'graded' ? 'This exam is already graded.' : 'Open the exam first.');
  const nq = (safeJson(ex.questions_json) ?? []).length;
  if (action === 'release') {
    const q = Math.round(Number(b.q));
    if (!(q >= 1 && q <= nq)) fail(400, 'Unknown question.');
    const integ = safeJson(ex.integrity_json) ?? {};
    integ.released = Math.max(Number(integ.released) || 0, q);
    await run(env, 'UPDATE exam SET integrity_json = ? WHERE id = ?', JSON.stringify(integ), ex.id);
    await audit(env, who, 'exam.release', `${ex.id} q${q}`);
    return [200, { ok: true, released: integ.released }];
  }
  if (action === 'tap') {
    const q = Math.round(Number(b.q));
    if (!(q >= 1 && q <= nq) || !EXAM_TAPS.includes(b.kind)) fail(400, 'Unknown mark.');
    const rule = TAJWEED_RULES.includes(b.rule) ? b.rule : null;
    await run(env, 'INSERT INTO exam_tap (exam_id, q, kind, pos, t_ms, rule) VALUES (?, ?, ?, ?, ?, ?)', ex.id, q, b.kind, clean(b.pos, 20) || null, Math.max(0, Math.round(Number(b.t_ms) || 0)), rule);
    await audit(env, who, 'exam.tap', `${ex.id} q${q} ${b.kind}${rule ? ` ${rule}` : ''}`);
    const { score, taps } = await scoreOf(env, ex.id);
    return [200, { ok: true, score, taps }];
  }
  if (action === 'untap') {
    const last = await one(env, 'SELECT rowid AS n, q, kind FROM exam_tap WHERE exam_id = ? ORDER BY rowid DESC LIMIT 1', ex.id);
    if (last) { await run(env, 'DELETE FROM exam_tap WHERE rowid = ?', last.n); await audit(env, who, 'exam.untap', `${ex.id} q${last.q} ${last.kind}`); }
    const { score, taps } = await scoreOf(env, ex.id);
    return [200, { ok: true, score, taps }];
  }
  if (action === 'premark') {   // the Sheikh's pre-mark, kept beside the grade, never in it
    const pm = b.premark && typeof b.premark === 'object' ? JSON.stringify(b.premark).slice(0, 4000) : null;
    await run(env, 'UPDATE exam SET ai_premark_json = ? WHERE id = ?', pm, ex.id);
    return [200, { ok: true }];
  }
  if (action === 'grade') {
    if (!mine && who.role !== 'head') fail(403, 'Only this exam\'s examiner can grade it.');
    return [200, { ok: true, score: await gradeExam(env, who, ex) }];
  }
  if (action === 'certify') {
    // Licence rule: a certificate never rests on model scoring alone. Only a signed-in human staff member (never the
    // Sheikh, never a student token) signs one: this exam's examiner or the head, or, for an exam the Sheikh ran, the
    // student's Ustadh or an examiner in scope, who may hear the student first in the exam panel.
    if (!isStaff(who) || !['head', 'ustadh', 'examiner'].includes(who.role) || who.user === 'sheikh') fail(403, 'A certificate is signed by a member of staff.');
    if (ex.status !== 'graded') fail(409, 'Grade the exam first.');
    if (!mine && who.role !== 'head' && ex.mode !== 'sheikh') fail(403, 'Only this exam\'s examiner signs its certificate.');
    if (!(await passedExam(env, ex))) fail(409, 'A certificate is issued only for a pass.');
    if (await one(env, 'SELECT code FROM certificate WHERE exam_id = ?', ex.id)) fail(409, 'This exam already has its certificate.');
    const person = await one(env, 'SELECT name FROM person WHERE id = ?', ex.learner);
    const display = clean(b.name, 60) || person?.name || '';
    if (!display) fail(400, 'Write the name to show on the certificate.');
    // the signer joins the exam's examiners; the certificate names the humans only
    const signers = [...new Set([...humans(ex.examiners), who.user])];
    if (ex.mode === 'sheikh') await run(env, 'UPDATE exam SET examiners = ? WHERE id = ?', ['sheikh', ...signers].join(','), ex.id);
    const nm = await names(env, signers.map((u) => `s:${u}`));
    const examiners = (ex.mode === 'sheikh' ? signers.filter((u) => u === who.user) : humans(ex.examiners).length ? humans(ex.examiners) : [who.user]).map((u) => staffLabel(nm, u)).join(' and ');
    const j = Number(/^Juz (\d+)$/.exec(ex.scope)?.[1]);
    const title = `Ta'aleem Hifz Assessment Certificate: ${P.juzTitle(j)}`;
    let code;
    for (let i = 0; i < 5; i++) { const c = `TA-${randomCode(5)}-${randomCode(5)}`; if (!(await one(env, 'SELECT code FROM certificate WHERE code = ?', c))) { code = c; break; } }
    await run(env, 'INSERT INTO certificate (code, exam_id, learner, title, scope, band, examiners, display_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', code, ex.id, ex.learner, title, ex.scope, ex.band, examiners, display);
    const map = await getMap(env, ex.learner);
    P.setBits(map.certified, P.juzRange(j), true);
    await putMap(env, ex.learner, map);
    await audit(env, who, 'certificate.issue', `${code} ${ex.id} ${ex.learner}`);
    return [200, { ok: true, code }];
  }
  fail(404, 'Not found.');
}
export { juzOf };
