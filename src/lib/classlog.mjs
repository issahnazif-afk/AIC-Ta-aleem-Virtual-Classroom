// Talks to the class log (the Google Apps Script web app in apps-script/Code.gs):
// the list of classes, student accounts, sign-in, and saving finished sessions.
// Requests are sent as text/plain so the browser makes a simple request with no preflight,
// which Apps Script web apps accept from any website.
//
// With no web app address set, the classroom runs in demo mode: any username works,
// accounts are not kept and sessions are not saved anywhere.
import { store } from './client.mjs';

let URL_ = '';
export const configure = (url) => { URL_ = url || ''; };
export const isDemo = () => !URL_;

async function post(body, { timeout = 20000 } = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: ctl.signal, redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

const MESSAGES = {
  'unknown-class': 'That class was not found. Choose your level from the list.',
  'wrong-class-password': 'That class password is not right. Ask your teacher for your level’s class password.',
  'no-name': 'Enter your full name.',
  'bad-username': 'Usernames are 3 to 24 letters or numbers, and may use . _ or - (no spaces).',
  'short-password': 'Choose a password of at least 6 characters.',
  'username-taken': 'That username is already taken. Try another one.',
  'bad-login': 'The username or password is not right.',
  'class-removed': 'Your class is no longer listed. Ask your teacher.',
  'bad-gender': 'Choose Boy or Girl.',
  'signed-out': 'Your sign-in has expired. Sign in again to send this session.',
};
const OFFLINE = 'The classroom server could not be reached. Check your internet connection and try again.';
const DEMO_CLASSES = [1, 2, 3, 4].map((n) => ({ code: `LEVEL-${n}`, name: `Level ${n}` }));

export async function listClasses() {
  if (isDemo()) return { ok: true, classes: DEMO_CLASSES };
  try { const r = await post({ action: 'classes' }); return r.ok ? r : { ok: false, message: OFFLINE }; }
  catch { return { ok: false, message: OFFLINE }; }
}

async function account(body) {
  if (isDemo()) {
    const cls = DEMO_CLASSES.find((c) => c.code === body.classCode) ?? DEMO_CLASSES[0];
    return { ok: true, demo: true, username: String(body.username || '').toLowerCase(), name: body.name || body.username, gender: body.gender || 'm', classCode: cls.code, className: cls.name, token: 'demo' };
  }
  try {
    const r = await post(body);
    if (r.ok) { keepAccess(r.username, r.access); return r; }
    return { ok: false, error: r.error, message: MESSAGES[r.error] ?? 'That did not work. Try again.' };
  } catch {
    return { ok: false, message: OFFLINE };
  }
}
export const register = (b) => account({ action: 'register', ...b });
export const login = (b) => account({ action: 'login', ...b });
export async function setGender({ token, gender }) {
  if (isDemo()) return { ok: true };
  try { const r = await post({ action: 'profile', token, gender }); return r.ok ? r : { ok: false, message: MESSAGES[r.error] ?? 'That did not work. Try again.' }; }
  catch { return { ok: false, message: OFFLINE }; }
}

// Sessions that could not be sent yet wait here and are retried.
const OUTBOX = 'outbox';
const outbox = () => store.get(OUTBOX, []);

export async function sendSession(entry) {
  if (isDemo()) { console.info('[classroom] demo mode, session not saved:', entry.session); return { ok: true, demo: true }; }
  try {
    const r = await post({ action: 'log', ...entry }, { timeout: 45000 });
    if (r.ok) return r;
    if (r.error === 'signed-out' || r.error === 'class-removed') return { ok: false, final: true, message: MESSAGES[r.error] };
    throw new Error(r.error || 'failed');
  } catch {
    const list = outbox().filter((x) => x.session.id !== entry.session.id);
    list.push(entry);
    store.set(OUTBOX, list.slice(-20));
    return { ok: false, queued: true };
  }
}

export async function flushOutbox() {
  if (isDemo()) return 0;
  const list = outbox();
  if (!list.length) return 0;
  const left = [];
  for (const entry of list) {
    try { const r = await post({ action: 'log', ...entry }, { timeout: 45000 }); if (!r.ok && !['signed-out', 'class-removed'].includes(r.error)) left.push(entry); }
    catch { left.push(entry); }
  }
  store.set(OUTBOX, left);
  return list.length - left.length;
}
export const pendingCount = () => outbox().length;

// ── Alif Ba progress and game results ─────────────────────────
// Subscriptions (apps-script/Code.gs, childAccess): 'full' or 'free'. While the paywall is off, or for a child with a
// plan, a class plan, a parent on the Family plan or an existing account's full-access period, it is 'full'. Kept on
// this device per child, so a lost connection never locks anyone out (no answer = full).
const accessKey = (username) => 'access-' + String(username || '').toLowerCase();
function keepAccess(username, access) { if (username && access?.access) store.set(accessKey(username), access); }
export const accessOf = (username) => store.get(accessKey(username), { access: 'full' });
// a sign-in handed over by the family device's "Who's learning?" (src/lib/family/device.mjs)
export function adoptSignin(r) { keepAccess(r.username, r.access); return r; }

// Progress lives in the student's row of the admin sheet, so it follows them to any computer.
// A copy is kept in the browser too, so nothing is lost if the connection drops.
const localKey = (username) => 'progress-' + username;
export async function getProgress({ token, username }) {
  const local = store.get(localKey(username), {});
  if (isDemo()) return local;
  try {
    const r = await post({ action: 'progress', token });
    if (!r.ok) return local;
    keepAccess(username, r.access);
    const remote = r.progress || {};
    return (remote.updated || 0) >= (local.updated || 0) ? remote : local;
  } catch { return local; }
}
export async function saveProgress({ token, username, progress }) {
  progress.updated = Date.now();
  store.set(localKey(username), progress);
  if (isDemo()) return { ok: true, demo: true };
  try { return await post({ action: 'save-progress', token, progress }); } catch { return { ok: false }; }
}
export async function logGame({ token, game }) {
  if (isDemo()) { console.info('[classroom] demo mode, game not saved:', game); return { ok: true, demo: true }; }
  try { return await post({ action: 'game', token, game }); } catch { return { ok: false }; }
}

// ── the maze leaderboard (the student's own class; first name and initial) ──
// In demo mode (no web app address) the board is the players on this device.
const DEMO_BOARD = 'qc-mazeboard';
const short = (full) => { const p = String(full || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0].toUpperCase()}.` : p[0] || 'Student'; };
function demoBoard() { try { return JSON.parse(localStorage.getItem(DEMO_BOARD) || '[]'); } catch { return []; } }
// maze: { maze, track, stage, secs, moves, bumps, stars, points, best, par, size, floors, ranked } (one finished stage)
export async function logMaze({ token, username, name, className, level, maze }) {
  if (isDemo()) {
    const b = demoBoard(); b.push({ u: username, name: short(name), cls: className, level, ...maze, at: Date.now() });
    try { localStorage.setItem(DEMO_BOARD, JSON.stringify(b.slice(-500))); } catch {}
    return { ok: true, demo: true };
  }
  try { return await post({ action: 'maze', token, maze }); } catch { return { ok: false }; }
}
export async function mazeBoard({ token, username, maze }) {
  if (isDemo()) {
    const best = {};
    for (const x of demoBoard()) if (x.maze === maze) { const b = best[x.u]; if (!b || x.stage > b.stage || (x.stage === b.stage && x.secs < b.secs)) best[x.u] = x; }
    const rows = Object.values(best).sort((a, b) => b.stage - a.stage || a.secs - b.secs);
    const i = rows.findIndex((x) => x.u === username);
    return { ok: true, demo: true, className: 'This device', total: rows.length, rows: rows.slice(0, 10).map((x, k) => ({ rank: k + 1, name: x.name, stage: x.stage, secs: x.secs, stars: x.stars, me: x.u === username })), mine: i >= 0 ? { rank: i + 1, stage: rows[i].stage, secs: rows[i].secs } : null };
  }
  try { return await post({ action: 'maze-board', token, maze }); } catch { return { ok: false, error: 'network' }; }
}

// ── the all-time leaderboards, Levels 1 to 4 (Apps Script "board"; points are worked out there) ──
// In demo mode (no web app address) a clearly marked sample board, so the screens can be seen.
export async function getBoard({ token, name = '', level = 1 }) {
  if (isDemo()) return demoLeaders(name, level);
  try { return await post({ action: 'board', token }); } catch { return { ok: false, error: 'network' }; }
}
// activities that keep no other row in the class log (My Deen, Play & Make) tell the board themselves
export async function boardAdd({ token, act, good = false }) {
  if (isDemo()) return { ok: true, demo: true };
  try { return await post({ action: 'board-add', token, act, good }); } catch { return { ok: false }; }
}
function demoLeaders(name, level) {
  const me = short(name) || 'You';
  const people = [['Aisha K.', 3], ['Yusuf M.', 2], ['Maryam A.', 2], ['Ibrahim S.', 4], ['Khadija O.', 1], ['Bilal R.', 3], ['Zainab H.', 2], ['Umar F.', 1], ['Safiya N.', 4]];
  const acts = ['hifz', 'recite', 'alifba', 'learn', 'stories', 'reading', 'seerah', 'maze', 'adventure', 'deen', 'games'];
  const out = {};
  acts.forEach((act, k) => {
    const list = people.map(([n, l], i) => ({ name: n, level: l, points: 40 + ((i * 37 + k * 53) % 260), me: false }));
    list.push({ name: me, level, points: 60 + ((k * 71) % 200), me: true });
    list.sort((a, b) => b.points - a.points);
    list.forEach((x, i) => (x.rank = i + 1));
    const mineL = list.filter((x) => x.level === level).map((x, i) => ({ ...x, rank: i + 1 }));
    const m = list.find((x) => x.me);
    out[act] = { all: list.slice(0, 10), level: mineL.slice(0, 10), players: list.length, levelPlayers: mineL.length, me: { points: m.points, rankAll: m.rank, rankLevel: mineL.find((x) => x.me).rank } };
  });
  return { ok: true, demo: true, allTime: true, level, acts: out, players: people.length + 1 };
}

// ── the leaderboards (src/lib/games/board.mjs; docs/games-plan.md section 4) ──
// query: { board: 'stage' | 'game' | 'level' | 'all', game, stage, scope: 'class' | 'level', period: 'all' }
// Only ranked runs count (a student's own level track, with the microphone). In demo mode the boards are the players
// on this device, worked out the same way as the class server does it (apps-script/Code.gs, gameBoard).
const DEMO_HIDE = 'qc-board-hidden';
const weekStart = (now = new Date()) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };   // Monday, like the weekly practice board
export function rankBoard(rows, q, me) {
  const pick = rows.filter((x) => x.ranked !== false && x.track === x.level && (q.board !== 'all' || q.period !== 'week' || x.at >= weekStart()));
  const best = {};   // the best run of each stage, for each student
  for (const x of pick) {
    if (q.board !== 'all' && x.track !== me.level) continue;
    if ((q.board === 'stage' || q.board === 'game') && x.maze !== q.game) continue;
    if (q.board === 'stage' && x.stage !== q.stage) continue;
    const u = (best[x.u] ??= { u: x.u, name: x.name, level: x.level, cls: x.cls, stages: {} });
    const s = (u.stages[`${x.maze}:${x.stage}`] ??= { points: 0, secs: Infinity });
    s.points = Math.max(s.points, Number(x.points) || 0);
    s.secs = Math.min(s.secs, Number(x.secs) || Infinity);
  }
  let list = Object.values(best);
  if (q.board !== 'all') list = list.filter((x) => (q.scope === 'class' ? x.cls === me.cls : x.level === me.level));
  const unit = q.board === 'stage' ? 'secs' : 'points';
  for (const x of list) x.value = unit === 'secs' ? Math.min(...Object.values(x.stages).map((s) => s.secs)) : Object.values(x.stages).reduce((a, s) => a + s.points, 0);
  list.sort((a, b) => (unit === 'secs' ? a.value - b.value : b.value - a.value));
  const i = list.findIndex((x) => x.u === me.u);
  return { ok: true, unit, total: list.length, rows: list.slice(0, 10).map((x, k) => ({ rank: k + 1, name: x.name, level: x.level, value: x.value, me: x.u === me.u })), mine: i >= 0 ? { rank: i + 1, value: list[i].value } : null };
}
export async function gameBoard({ token, username, className, level, query }) {
  if (isDemo()) {
    let hidden = false; try { hidden = localStorage.getItem(DEMO_HIDE + username) === '1'; } catch {}
    const rows = demoBoard().filter((x) => x.track != null).map((x) => ({ ...x, level: x.level ?? x.track }));
    const r = rankBoard(rows, query, { u: username, cls: className, level });
    return { ...r, demo: true, label: 'This device', hidden };
  }
  try { return await post({ action: 'game-board', token, query }); } catch { return { ok: false, error: 'network' }; }
}
export async function boardName({ token, username, hide }) {
  if (isDemo()) { try { localStorage.setItem(DEMO_HIDE + username, hide ? '1' : '0'); } catch {} return { ok: true, demo: true }; }
  try { return await post({ action: 'board-name', token, hide: !!hide }); } catch { return { ok: false, error: 'network' }; }
}

// The approved questions from the "Question bank" tab of the admin sheet.
export async function fetchQuestions({ token }) {
  if (isDemo()) return { ok: true, demo: true, questions: null };
  try {
    const r = await post({ action: 'questions', token });
    return r.ok ? { ok: true, questions: r.questions || [] } : { ok: false, questions: [] };
  } catch { return { ok: false, questions: [] }; }
}

// ── the Voice Studio: the teachers' recordings of the Sheikh's voice ──
export async function voiceList() {
  if (isDemo()) return {};
  try { const r = await post({ action: 'voice-list' }, { timeout: 15000 }); return r.ok ? r.clips || {} : {}; } catch { return {}; }
}
export async function voiceClip(id) {
  const r = await post({ action: 'voice-clip', id }, { timeout: 20000 });
  return r.ok ? r : null;
}
export const voiceCheck = (password) => post({ action: 'voice-check', password }).catch(() => ({ ok: false, error: 'network' }));
export const voiceSave = (b) => post({ action: 'voice-save', ...b }, { timeout: 60000 }).catch(() => ({ ok: false, error: 'network' }));
export const voiceDelete = (b) => post({ action: 'voice-delete', ...b }).catch(() => ({ ok: false, error: 'network' }));

// Talking with the Sheikh: an AI model (on the class server) chooses which of his library lines answer what the
// student said (apps-script/Code.gs, sheikhTalk). Off in demo mode, and until the school adds its AI key.
export async function sheikhOn() {
  if (isDemo()) return false;
  try { return !!(await post({ action: 'sheikh-on' }, { timeout: 8000 })).on; } catch { return false; }
}
export async function sheikhTalk({ token, phase, question, options, said, recent, level }) {
  if (isDemo()) return { ok: false, error: 'off' };
  try { return await post({ action: 'sheikh-talk', token, phase, question, options, said, recent, level }, { timeout: 15000 }); } catch { return { ok: false, error: 'network' }; }
}
