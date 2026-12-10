// The Sheikh's prayer visit: when a prayer's time comes in, the Sheikh walks in from the left or the right of the
// screen, greets the learner, names what they are doing and tells them which prayer it is time for.
//   "Assalamu alaikum! I know you are enjoying Twin Doors, but it is time to connect with Allah. Time for Salatul-Maghrib."
// - The times are worked out on the device (times.mjs). He comes once per prayer, in one tab only.
// - While a Hifz test or a recitation is listening (html[data-reciting]) or the page is hidden, he waits.
// - "I'm going to pray" pauses the page (sound stops, games hear 'ql:prayer' {state:'pause'}) until "I'm back".
//   "In a minute" brings him back once, 10 minutes later.
// - The Sheikh is pre-rendered video (public/sheikh/*.mp4, made with Blender from motion capture of real people):
//   each frame holds the picture on its left half and its see-through mask on its right half; a small WebGL canvas
//   puts them together, so it works on every browser. public/sheikh/clips.json says, per clip, how far his body moves
//   in each frame, so the page moves him exactly as his feet step (no sliding).
//     walk (loop) → greet (walks on, turns to the learner, stops) → talk (loop, while he speaks) → idle (loop)
//     → leave (turns back and walks on) → walk until he is off the screen. Talk and idle start and end on one pose.
// - His voice is short clips (public/voice/prayer/, listed in clips.json); a missing clip is simply not played.
// - The page's activity name: html[data-activity], else the name given to <PrayerVisit>, else the page title.
// - The prayer lock: from the adhan until 10 minutes after the iqamah (times.mjs lockNow) Ta'aleem is closed on every
//   page: the Sheikh's visit (he says when it opens again; no "In a minute"), then a screen over the page until the
//   time comes. Ways through, for that prayer on this device: a signed-in adult who is excused ("I'm excused"), a
//   parent's family PIN; a device a teacher is signed in on is never closed. The prayer settings (the masjid's
//   iqamah times, Hanafi Asr, location, turning visits off) need a grown-up too: an adult signed in, or the PIN.
// Try it at once with ?prayer-test=maghrib (or fajr, dhuhr, asr, isha); add &lock=1 for the lock (opens in 2 minutes).
import { settings, save, locate, prayerNow, lockNow, NAMES, IQAMAH_GAP, AFTER_IQAMAH } from './times.mjs';
import { niceActivity, slug } from './activity.mjs';
import { checkPin } from '../family/device.mjs';

const BASE = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');
const SEEN = 'ql-prayer-seen';
const day = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const salah = { fajr: 'Salatul-Fajr', dhuhr: 'Salatul-Dhuhr', asr: "Salatul-'Asr", maghrib: 'Salatul-Maghrib', isha: "Salatul-'Isha" };

function seen() {
  try { const s = JSON.parse(localStorage.getItem(SEEN) || '{}'); if (s.day === day()) return { shown: {}, ...s }; } catch {}
  return { day: day(), done: {}, snooze: {}, shown: {}, excused: {} };
}
const keep = (s) => { try { localStorage.setItem(SEEN, JSON.stringify(s)); } catch {} };

export function activityName(fallback) {
  return niceActivity(document.documentElement.dataset.activity || fallback || document.title || '', location.pathname);
}

// ---- who may pass the prayer lock or change the prayer settings ------------------------------------------------------
const ls = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const adult = () => { const a = ls('ql-account'); return !!(a && a.username && a.token); };   // signed in to the Quran Library
const teacher = () => !!ls('qc-teacher');                                                     // signed in at /teach/
const hasPin = () => !!ls('qc-family-pin');
const excused = (p) => teacher() || !!seen().excused?.[p.id];
const clock = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
// a grown-up here? An adult or teacher signed in, or the family PIN typed into `box`. Resolves true or false.
function grownUp(box) {
  if (adult() || teacher()) return Promise.resolve(true);
  if (!hasPin()) { box.innerHTML = '<p class="pv-note">A grown-up needs to do this: sign in as an adult on this device, or set up the family PIN at Family.</p>'; return Promise.resolve(false); }
  return new Promise((done) => {
    box.innerHTML = `<form class="pv-pin"><label>Family PIN <input type="password" inputmode="numeric" autocomplete="off" maxlength="4" pattern="[0-9]*"></label>
      <button class="go" type="submit">OK</button><button type="button" data-x>Cancel</button><p class="pv-note" role="status"></p></form>`;
    const form = box.querySelector('form'), inp = form.querySelector('input'), note = form.querySelector('.pv-note');
    inp.focus();
    form.querySelector('[data-x]').onclick = () => { box.innerHTML = ''; done(false); };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const r = await checkPin(inp.value.trim());
      if (r.ok) { box.innerHTML = ''; return done(true); }
      inp.value = '';
      note.textContent = r.why === 'wait' ? `Too many tries. Wait ${r.seconds} seconds.` : r.why === 'none' ? 'No family PIN on this device.' : 'That PIN is not right.';
    };
  });
}

// ---- the Sheikh on a canvas ------------------------------------------------------------------------------------
let metaP = null;
const loadMeta = () => (metaP ??= fetch(`${BASE}sheikh/clips.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));

class Actor {
  constructor(canvas, meta) {
    this.c = canvas; this.meta = meta; this.flip = false; this.cur = null; this.onFrame = null;
    this.gl = canvas.getContext('webgl', { premultipliedAlpha: false, alpha: true });
    this.v = {};
    for (const [name, m] of Object.entries(meta.clips)) {
      const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto', loop: !!m.loop, src: `${BASE}sheikh/${name}.mp4` });
      v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
      this.v[name] = v;
    }
    canvas.width = meta.w / 2 || 540; canvas.height = meta.h || 960;
    if (this.gl) this.setup();
  }
  ready(ms = 9000) {
    const one = (v) => new Promise((ok) => {
      if (v.readyState >= 3) return ok(true);
      const t = setTimeout(() => ok(false), ms);
      v.addEventListener('canplaythrough', () => { clearTimeout(t); ok(true); }, { once: true });
      v.addEventListener('error', () => { clearTimeout(t); ok(false); }, { once: true });
      v.load();
    });
    return Promise.all(Object.values(this.v).map(one)).then((r) => r.every(Boolean) && !!this.gl);
  }
  setup() {
    const gl = this.gl;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a;varying vec2 t;uniform float f;void main(){t=vec2((a.x+1.)/2.,(1.-a.y)/2.);if(f>.5)t.x=1.-t.x;gl_Position=vec4(a,0.,1.);}'));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec2 t;uniform sampler2D s;void main(){vec3 c=texture2D(s,vec2(t.x*.5,t.y)).rgb;float m=texture2D(s,vec2(.5+t.x*.5,t.y)).r;gl_FragColor=vec4(c,m);}'));
    gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.flipU = gl.getUniformLocation(p, 'f');
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.clearColor(0, 0, 0, 0);
  }
  frame() {
    const c = this.cur; if (!c) return 0;
    const m = this.meta.clips[c.name];
    return Math.min(m.frames - 1, Math.max(0, Math.floor(c.v.currentTime * m.fps + 0.01)));
  }
  draw = () => {
    const { gl } = this, c = this.cur;
    if (gl && c && c.v.readyState >= 2) {
      gl.viewport(0, 0, this.c.width, this.c.height); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(this.flipU, this.flip ? 1 : 0);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c.v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } catch {}
      // a loop came round to its start: the place to change to the next clip (talk, idle and the walk join there)
      if (c.loop && c.v.currentTime + 0.05 < c.last && c.atWrap?.()) { c.v.pause(); c.done(); }
      c.last = c.v.currentTime;
    }
    this.onFrame?.(c?.name, this.frame());
    this.raf = requestAnimationFrame(this.draw);
  };
  // play a clip from its start. A loop runs until atWrap() says yes at the moment it comes round.
  play(name, atWrap) {
    return new Promise((done) => {
      if (this.cur && this.cur.v !== this.v[name]) this.cur.v.pause();
      const v = this.v[name];
      const c = { name, v, loop: v.loop, last: 0, atWrap, done };
      v.currentTime = 0;
      if (!v.loop) v.onended = () => { if (this.cur === c) done(); };
      this.cur = c;
      v.play().catch(() => done());
      if (!this.raf) this.draw();
    });
  }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; for (const v of Object.values(this.v)) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch {} } }
}

// ---- voice ----------------------------------------------------------------------------------------------------
let clips = null;
async function clipList() {
  if (clips) return clips;
  try { clips = new Set((await (await fetch(`${BASE}voice/prayer/clips.json`)).json()).clips); } catch { clips = new Set(); }
  return clips;
}
async function sayClips(names, stopped) {
  const have = await clipList();
  for (const n of names) {
    if (stopped()) return;
    if (!have.has(n)) continue;
    await new Promise((ok) => {
      const a = new Audio(`${BASE}voice/prayer/${n}.mp3`);
      a.onended = a.onerror = ok;
      a.play().catch(ok);
    });
  }
}

// ---- the page's own sounds pause while the learner prays ---------------------------------------------------------
const paused = [];
function pausePage(on) {
  if (on) {
    document.querySelectorAll('audio,video').forEach((m) => { if (!m.paused && !m.closest('.pv')) { m.pause(); paused.push(m); } });
    try { speechSynthesis.pause(); } catch {}
  } else {
    while (paused.length) paused.pop().play?.().catch(() => {});
    try { speechSynthesis.resume(); } catch {}
  }
  window.dispatchEvent(new CustomEvent('ql:prayer', { detail: { state: on ? 'pause' : 'resume' } }));
}

// ---- the visit ----------------------------------------------------------------------------------------------------
const CSS = `
.pv{position:fixed;inset:0;z-index:2147483000;pointer-events:none;font-family:'IBM Plex Sans',system-ui,sans-serif;overflow:hidden}
.pv-dim{position:absolute;inset:0;background:rgba(10,28,58,.38);opacity:0;transition:opacity .6s}
.pv.on .pv-dim{opacity:1;pointer-events:auto}
.pv-stage{position:absolute;left:0;bottom:0;height:min(40vh,320px);aspect-ratio:9/16;will-change:transform}
.pv-stage canvas{width:100%;height:100%;display:block}
.pv-say{position:absolute;bottom:min(22vh,180px);max-width:min(420px,calc(100vw - 32px));background:#fff;color:#0A1C3A;border-radius:18px;
  padding:18px 20px 16px;box-shadow:0 10px 30px rgba(10,28,58,.25);opacity:0;transform:translateY(8px);transition:opacity .35s,transform .35s;pointer-events:none}
.pv-say.on{opacity:1;transform:none;pointer-events:auto}
.pv-say p{margin:0 0 6px;font-size:18px;line-height:1.45}
.pv-say .pv-time{font-weight:700;font-size:21px;color:#0A1C3A}
.pv-say .pv-time b{color:#E8642C}
.pv-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.pv-btns button{font:inherit;font-size:16px;border-radius:999px;padding:10px 16px;border:2px solid #0A1C3A;background:#fff;color:#0A1C3A;cursor:pointer}
.pv-btns button.go{background:#E8642C;border-color:#E8642C;color:#fff;font-weight:600}
.pv-small{display:block;margin-top:10px;font-size:13px;color:#4a5872;background:none;border:0;padding:0;cursor:pointer;text-decoration:underline}
.pv-set{margin-top:10px;font-size:14px;display:none;gap:8px;flex-direction:column}
.pv-set.on{display:flex}
.pv-set label{display:flex;gap:8px;align-items:center}
.pv-rest{position:absolute;inset:0;display:none;place-items:center;background:#0A1C3A;color:#fff;text-align:center;pointer-events:auto;padding:24px}
.pv-rest.on{display:grid}
.pv-rest h2{font-size:28px;margin:0 0 10px}.pv-rest p{font-size:18px;opacity:.85;margin:0 0 22px}
.pv-rest button{font:inherit;font-size:18px;border-radius:999px;padding:12px 24px;border:0;background:#E8642C;color:#fff;font-weight:600;cursor:pointer}
.pv-ask{position:fixed;left:16px;bottom:16px;z-index:2147482999;max-width:340px;background:#fff;color:#0A1C3A;border-radius:14px;padding:12px 14px;
  box-shadow:0 6px 22px rgba(10,28,58,.22);font:14px/1.4 'IBM Plex Sans',system-ui,sans-serif}
.pv-ask div{display:flex;gap:8px;margin-top:8px}
.pv-ask button{font:inherit;border-radius:999px;padding:6px 12px;border:1.5px solid #0A1C3A;background:#fff;color:#0A1C3A;cursor:pointer}
.pv-ask button.go{background:#0A1C3A;color:#fff}
.pv-note{font-size:14px;margin:8px 0 0;color:inherit;opacity:.85}
.pv-pin{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px}
.pv-pin input{font:inherit;font-size:18px;width:5em;padding:6px 8px;border-radius:8px;border:1.5px solid #0A1C3A}
.pv-pin button{font:inherit;border-radius:999px;padding:6px 14px;border:1.5px solid #0A1C3A;background:#fff;color:#0A1C3A;cursor:pointer}
.pv-pin button.go{background:#E8642C;border-color:#E8642C;color:#fff}
.pv-iq{border:0;padding:0;margin:4px 0;display:flex;flex-direction:column;gap:6px}
.pv-iq legend{font-weight:600;margin-bottom:4px}.pv-iq small{opacity:.7}
.pv-iq input{font:inherit;padding:2px 4px}
.pv-open{font-size:16px!important}
.pv-lock{position:fixed;inset:0;z-index:2147483001;display:grid;place-items:center;background:#0A1C3A;color:#fff;text-align:center;padding:24px;
  font-family:'IBM Plex Sans',system-ui,sans-serif;overflow:auto}
.pv-lock>div{max-width:520px}
.pv-lock h2{font-size:30px;margin:0 0 12px}.pv-lock h2 b{color:#E8642C}
.pv-lock p{font-size:18px;opacity:.9;margin:0 0 10px;line-height:1.5}
.pv-lock .pv-left{font-size:22px;font-weight:700;opacity:1;margin:18px 0}
.pv-lock .pv-btns{justify-content:center;margin-top:22px}
.pv-lock .pv-btns button{border-color:#fff;background:transparent;color:#fff}
.pv-lock .pv-small,.pv-lock .pv-note{color:#fff}
.pv-lock-set>.pv-small{margin:16px auto 0}
.pv-lock .pv-set,.pv-lock .pv-pin{text-align:left;background:#fff;color:#0A1C3A;border-radius:14px;padding:14px;margin:12px auto 0}
.pv-lock .pv-set .pv-small{color:#0A1C3A}
@media (max-width:640px){.pv-stage{height:min(36vh,300px)}.pv-say{left:16px;right:16px;bottom:auto;top:16px;max-width:none}}
`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const SETTINGS = `<button class="pv-small" type="button" data-a="set">Prayer time settings</button>
  <div class="pv-gate"></div>
  <div class="pv-set"><span data-place></span>
    <label><input type="checkbox" data-s="hanafi"> Asr time by the Hanafi way</label>
    <fieldset class="pv-iq"><legend>Your masjid's iqamah times (empty: the usual time after the adhan)</legend>
      ${Object.keys(IQAMAH_GAP).map((id) => `<label>${NAMES[id]} <input type="time" data-iq="${id}"> <small>usual: ${IQAMAH_GAP[id]} min after the adhan</small></label>`).join('')}
    </fieldset>
    <button class="pv-small" type="button" data-a="locate">Use my location for the times</button>
    <button class="pv-small" type="button" data-a="off">Turn prayer visits off on this device</button></div>`;
// the settings in `root`: opened by a grown-up only; changes call onChange()
function wireSettings(root, onChange) {
  const s = settings(), set = root.querySelector('.pv-set'), gate = root.querySelector('.pv-gate');
  root.querySelector('[data-place]').textContent = `Times for ${s.place}${s.own ? '' : ' (change with "Use my location")'}.`;
  root.querySelector('[data-s="hanafi"]').checked = s.madhab === 'hanafi';
  root.querySelector('[data-s="hanafi"]').addEventListener('change', (e) => { save({ madhab: e.target.checked ? 'hanafi' : 'shafi' }); onChange(); });
  root.querySelectorAll('[data-iq]').forEach((inp) => {
    inp.value = s.iqamah?.[inp.dataset.iq] || '';
    inp.addEventListener('change', () => { save({ iqamah: { ...settings().iqamah, [inp.dataset.iq]: inp.value } }); onChange(); });
  });
  root.querySelector('[data-a="set"]').addEventListener('click', async () => {
    if (set.classList.contains('on')) return set.classList.remove('on');
    if (await grownUp(gate)) set.classList.add('on');
  });
  root.querySelector('[data-a="locate"]').addEventListener('click', async () => {
    const r = await locate();
    root.querySelector('[data-place]').textContent = r ? 'Times now follow your location.' : 'Your location could not be used; the times stay as they were.';
    onChange();
  });
  root.querySelector('[data-a="off"]').addEventListener('click', () => { save({ off: true }); onChange(); });
}

let showing = false;
export async function visit(prayer, { activity = '', lock = false } = {}) {
  if (showing) return;
  showing = true;
  const fromLeft = Math.random() < 0.5, dir = fromLeft ? 1 : -1;
  const act = activity;
  const root = document.createElement('div');
  root.className = 'pv';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', `Time for ${NAMES[prayer.id]}`);
  root.innerHTML = `<div class="pv-dim"></div><div class="pv-stage"><canvas aria-hidden="true"></canvas></div>
    <div class="pv-say"><p>Assalamu alaikum!</p><p>${act ? `I know you are enjoying <b>${esc(act)}</b>, but it` : 'I know you are enjoying what you are doing, but it'} is time to connect with Allah.</p>
      <p class="pv-time">Time for <b>${salah[prayer.id]}</b></p>
      ${lock ? `<p class="pv-open">Ta'aleem opens again at <b>${clock(prayer.open)}</b>, ${AFTER_IQAMAH} minutes after the iqamah.</p>` : ''}
      <div class="pv-btns"><button class="go" type="button" data-a="pray">I'm going to pray</button>${lock ? '' : '<button type="button" data-a="later">In a minute</button>'}</div>
      ${SETTINGS}</div>
    <div class="pv-rest"><div><h2>May Allah accept your prayer</h2><p>Ta'aleem will wait for you right here.</p><button type="button" data-a="back">I'm back</button></div></div>`;
  if (!document.getElementById('pv-css')) document.head.append(Object.assign(document.createElement('style'), { id: 'pv-css', textContent: CSS }));
  document.body.append(root);
  const stage = root.querySelector('.pv-stage'), say = root.querySelector('.pv-say'), rest = root.querySelector('.pv-rest');

  let gone = false, want = 'talk', actor = null;
  const finish = () => { gone = true; actor?.stop(); root.remove(); showing = false; };
  const showSay = () => {
    say.classList.add('on');
    say.querySelector('.go').focus({ preventScroll: true });
    sayClips(['salam', act && clips?.has(`act-${slug(act)}`) ? `act-${slug(act)}` : 'enjoying', 'connect', `p-${prayer.id}`, ...(lock ? ['lock'] : [])], () => gone)
      .then(() => { if (want === 'talk') want = 'idle'; });
  };
  const leave = () => {
    say.classList.remove('on');
    if (actor) want = 'leave';
    else { root.querySelector('.pv-dim').style.opacity = '0'; setTimeout(finish, 500); }
  };
  root.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    const k = seen();
    if (a === 'pray' && lock) { k.done[prayer.id] = Date.now(); keep(k); finish(); showLock(prayer, { quiet: true }); }
    else if (a === 'pray') {
      k.done[prayer.id] = Date.now(); keep(k);
      gone = true; actor?.stop(); say.classList.remove('on'); stage.remove();
      rest.classList.add('on'); pausePage(true); rest.querySelector('button').focus();
    } else if (a === 'back') { pausePage(false); finish(); }
    else if (a === 'later') {
      k.snooze[prayer.id] = Date.now() + 10 * 60e3;   // he comes back once more (two visits per prayer at most)
      keep(k); leave();
    }
  });
  wireSettings(root, () => {
    if (settings().off) { const k = seen(); k.done[prayer.id] = Date.now(); keep(k); leave(); }
    else if (lock && !lockNow()) leave();   // the masjid's iqamah set earlier: Ta'aleem is open already
  });
  requestAnimationFrame(() => root.classList.add('on'));
  await clipList();

  // ---- the walk on, from the meta (all in pixels on this screen) ----
  const meta = await loadMeta();
  if (meta && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    actor = new Actor(root.querySelector('canvas'), meta);
    actor.flip = !fromLeft;                         // the clips walk to the right; from the right he is mirrored
    if (!(await actor.ready()) || gone) { actor.stop(); actor = null; }
  }
  if (!actor) { stage.remove(); showSay(); }
  else {
    const H = () => stage.getBoundingClientRect().height, Wd = () => stage.getBoundingClientRect().width;
    const ppm = () => H() / meta.metres;              // pixels per metre of the world, at this stage size
    const C = meta.clips;
    const rootX = (name, i) => (C[name].roots[i] - C[name].roots[0]) * ppm() * dir;
    const placeAt = (cx) => { stage.style.transform = `translateX(${cx - Wd() / 2}px)`; };
    const margin = () => Math.max(16, innerWidth * 0.06);
    const standCx = () => (fromLeft ? margin() + Wd() / 2 : innerWidth - margin() - Wd() / 2);
    const greetDx = () => (C.greet.roots.at(-1) - C.greet.roots[0]) * ppm() * dir;
    const v = () => C.walk.speed * ppm() * dir;      // walking speed, px per second
    const cycle = C.walk.frames / C.walk.fps;          // one walk loop, seconds
    // whole walk loops from just off the screen to where the greeting begins (so the greeting starts in step)
    const gx = standCx() - greetDx();
    const offCx = fromLeft ? -Wd() / 2 : innerWidth + Wd() / 2;
    const loops = Math.max(1, Math.ceil(Math.abs(gx - offCx) / Math.abs(v() * cycle)));
    const startCx = gx - v() * cycle * loops;
    let base = startCx, t0 = performance.now(), mode = 'walk';
    actor.onFrame = (name, i) => {
      if (mode === 'walk') placeAt(base + v() * (performance.now() - t0) / 1000);
      else if (name === 'greet' || name === 'leave') placeAt(base + rootX(name, i));
      else placeAt(base);
      if (say.classList.contains('on') && innerWidth > 640) {
        const cx = base, w = Wd();
        say.style.left = fromLeft ? `${cx + w * 0.42}px` : '';
        say.style.right = fromLeft ? '' : `${innerWidth - cx + w * 0.42}px`;
      }
    };
    placeAt(startCx);
    let n = 0;
    await actor.play('walk', () => ++n >= loops);
    if (gone) return;
    mode = 'clip'; base = gx;
    await actor.play('greet');
    if (gone) return;
    base = gx + greetDx();
    showSay();
    while (!gone && want !== 'leave') {
      const now = want;
      await actor.play(now, () => want !== now);
    }
    if (gone) return;
    say.classList.remove('on');
    root.classList.remove('on');   // the page is usable again while he walks away
    await actor.play('leave');
    if (gone) return;
    base = base + rootX('leave', C.leave.frames - 1); mode = 'walk'; t0 = performance.now();
    await actor.play('walk', () => (fromLeft ? base + v() * (performance.now() - t0) / 1000 - Wd() / 2 > innerWidth : base + v() * (performance.now() - t0) / 1000 + Wd() / 2 < 0));
    return finish();
  }

}

// ---- the first-time question about location (once per device) -----------------------------------------------------
function askOnce() {
  const s = settings();
  if (s.asked || s.off || document.querySelector('.pv-ask')) return;
  if (!document.getElementById('pv-css')) document.head.append(Object.assign(document.createElement('style'), { id: 'pv-css', textContent: CSS }));
  const box = document.createElement('div');
  box.className = 'pv-ask';
  box.innerHTML = `The Sheikh will come and tell you when it is time to pray. May Ta'aleem use your location to get the prayer times right?
    <div><button class="go" type="button" data-a="yes">Use my location</button><button type="button" data-a="no">Not now</button></div>`;
  box.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    box.remove();
    if (a === 'yes') await locate(); else save({ asked: true });
  });
  document.body.append(box);
}

// ---- the prayer lock: a screen over the page until 10 minutes after the iqamah -----------------------------------------
let lockEl = null, lockFor = null, lockTimer = 0;
const hidden = [];
export function showLock(prayer, { quiet = false } = {}) {
  if (lockEl) return;
  lockFor = prayer;
  if (!document.getElementById('pv-css')) document.head.append(Object.assign(document.createElement('style'), { id: 'pv-css', textContent: CSS }));
  lockEl = document.createElement('div');
  lockEl.className = 'pv-lock';
  lockEl.setAttribute('role', 'dialog'); lockEl.setAttribute('aria-modal', 'true');
  lockEl.setAttribute('aria-label', `Time for ${NAMES[prayer.id]}`);
  lockEl.innerHTML = `<div><h2>Time for <b>${salah[prayer.id]}</b></h2>
    <p>Ta'aleem opens again at <b data-open></b>, ${AFTER_IQAMAH} minutes after the iqamah (<span data-iq></span>).</p>
    <p class="pv-left" aria-live="polite"></p>
    <p>May Allah accept your prayer.</p>
    <div class="pv-btns">${adult() ? '<button type="button" data-a="excused">I\'m excused from this prayer</button>' : ''}
      ${hasPin() ? '<button type="button" data-a="pin">Parent: open with the PIN</button>' : ''}</div>
    <div class="pv-gate pv-pass"></div>
    <div class="pv-lock-set">${SETTINGS}</div></div>`;
  document.body.append(lockEl);
  // nothing behind it can be reached, by mouse, keyboard or screen reader
  for (const el of document.body.children) if (el !== lockEl && !el.inert) { el.inert = true; hidden.push(el); }
  pausePage(true);
  const pass = lockEl.querySelector('.pv-pass');
  const excuse = () => { const k = seen(); k.excused[lockFor.id] = Date.now(); keep(k); hideLock(false); };
  lockEl.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'excused') {
      pass.innerHTML = `<p class="pv-note">Ta'aleem opens on this device until the next prayer.</p>
        <div class="pv-btns"><button type="button" data-a="sure">Yes, I'm excused</button><button type="button" data-a="nope">Cancel</button></div>`;
    } else if (a === 'sure') excuse();
    else if (a === 'nope') pass.innerHTML = '';
    else if (a === 'pin') { if (await grownUp(pass)) excuse(); }
  });
  wireSettings(lockEl.querySelector('.pv-lock-set'), () => { const p = lockNow(); if (settings().off || !p) hideLock(false); else { lockFor = p; update(); } });
  const update = () => {
    if (!lockEl) return;
    const left = Math.max(0, lockFor.open - Date.now());
    if (left <= 0) return hideLock(true);
    lockEl.querySelector('[data-open]').textContent = clock(lockFor.open);
    lockEl.querySelector('[data-iq]').textContent = `iqamah ${clock(lockFor.iqamah)}`;
    const m = Math.ceil(left / 60e3);
    lockEl.querySelector('.pv-left').textContent = m > 1 ? `${m} minutes to go` : 'Less than a minute to go';
  };
  update();
  lockTimer = setInterval(update, 5000);
  (lockEl.querySelector('.pv-btns button') || lockEl.querySelector('[data-a="set"]'))?.focus({ preventScroll: true });
  if (!quiet) sayClips(['salam', `p-${prayer.id}`, 'lock'], () => !lockEl);
}
function hideLock(back) {
  if (!lockEl) return;
  clearInterval(lockTimer);
  lockEl.remove(); lockEl = null; lockFor = null;
  while (hidden.length) hidden.pop().inert = false;
  pausePage(false);
  if (back) sayClips(['back'], () => false);
}

// ---- watching the clock --------------------------------------------------------------------------------------------
export function startPrayerVisits({ activity = '' } = {}) {
  if (typeof window === 'undefined' || window.__prayerVisits) return;
  window.__prayerVisits = true;
  const q = new URLSearchParams(location.search), test = q.get('prayer-test');
  if (test && NAMES[test]) {
    const now = Date.now(), p = { id: test, name: NAMES[test], at: new Date(now), iqamah: new Date(now + 60e3), open: new Date(now + 120e3) };
    if (q.get('lock')) { window.__prayerTestLock = p; setInterval(() => { if (lockEl && Date.now() >= p.open) hideLock(true); }, 5000); }
    setTimeout(() => visit(p, { activity: activityName(activity), lock: !!q.get('lock') }), 600); return;
  }
  const busy = () => document.hidden || document.documentElement.dataset.reciting === '1' || document.documentElement.dataset.busy === '1' || showing;
  const tick = () => {
    const s = settings();
    if (s.off) return hideLock(false);
    if (!s.asked && !busy()) setTimeout(askOnce, 4000);
    // the prayer lock: the Sheikh first (once, in one tab), then the screen until it opens again
    const L = lockNow(new Date(), s);
    if (L && !excused(L)) {
      if (lockEl) return;
      if (showing || document.hidden || document.documentElement.dataset.reciting === '1') return;   // after the test, the visit
      const k = seen();
      if (!k.done[L.id] && !(k.shown[L.id] ?? 0)) {
        k.shown[L.id] = 1; k.snooze[L.id] = Date.now() + 10 * 60e3; keep(k);
        return visit(L, { activity: activityName(activity), lock: true });
      }
      k.done[L.id] ??= Date.now(); keep(k);
      return showLock(L);
    }
    if (lockEl) hideLock(true);
    const p = prayerNow(new Date(), s);
    if (!p || busy()) return;
    const k = seen();
    if (k.done[p.id] || (k.shown[p.id] ?? 0) >= 2 || (k.snooze[p.id] && Date.now() < k.snooze[p.id])) return;
    k.shown[p.id] = (k.shown[p.id] ?? 0) + 1;
    k.snooze[p.id] = Date.now() + 10 * 60e3;   // claimed: other tabs stay quiet
    keep(k);
    visit(p, { activity: activityName(activity) });
  };
  setTimeout(tick, 3000);
  setInterval(tick, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(tick, 1500); });
}
