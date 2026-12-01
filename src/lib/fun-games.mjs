// More Alif Ba games, so learning never feels like a list. Each builds inside `stage` (the night courtyard) and reports
// through `ui`, exactly like games.mjs (round0: rounds, first-try answers, praise and the end):
//   Balloon Pop     hear a sound, pop its balloon before it floats away            (letters, syllables, Qur'an examples)
//   Memory Match    turn two cards at a time, find the pairs                        (letter ↔ name, shape, sound, rule)
//   Trace           trace the letter along its shape with a finger                  (Lessons 1 and 3)
//   Dot Detective   hear a letter, give its shape the right dots                    (Lessons 1 and 3)
//   Lantern Path    tap the letters in order, alif to ya                            (Lesson 1)
//   Sign Drop       put the sign on the letter that makes the sound you heard       (Lessons 4 and 5)
//   Word Builder    hear a word, build it from its pieces, right to left            (Lessons 4, 5 and 7)
//   Madd Stretch    hold the sound for the length of its Madd                       (Lessons 6, 7 and 8)
import { round0, el, wait, shuffle, pick, mark, playAyah } from './games.mjs';
import { say, sayLetter, stopSound } from './voice.mjs';
import { playJoined } from './alif-class/joined.mjs';
import { LETTERS } from './alifba.mjs';
import { SIGN_TILES, signName, syllableOf } from './alifba-journey.mjs';

// hear: { letter } | { id, ar } | { ref } | { word: [clip ids], ar }
export async function hear(h, reciter) {
  if (!h) return;
  if (h.letter) return sayLetter(h.letter);
  if (h.ref) return playAyah(h.ref, reciter);
  if (h.word) { const ok = await playJoined(h.word).catch(() => false); if (!ok) for (const id of h.word) await say(id, ''); return; }
  if (h.id) return say(h.id, h.ar);
}
const isAr = (s) => /[؀-ۿ]/.test(s);

// ── Balloon Pop ─────────────────────────────────────────────────
// items: [{ ar, hear, key, L?, v? }]
const BALLOON = ['#E0565B', '#F2A93B', '#3FA27B', '#4E8FD6', '#A66BD3', '#E27CB3'];
export function createBalloons({ stage, items, level = 1, gender, ui, reciter }) {
  const g = round0({ level, gender, ui });
  const rise = { 1: 10, 2: 8.5, 3: 7, 4: 5.5 }[level] ?? 8;
  const count = Math.min(6, g.cfg.lanterns + 1);
  let target = null, timer = null, prev = null;
  stage.replaceChildren(); stage.dataset.type = 'balloons';
  const sky = el('div', 'bl-sky'); stage.append(sky);
  async function next() {
    if (g.done) return;
    clearTimeout(timer);
    g.round++; g.attempts = 0; g.status();
    if (g.round > g.n) return g.finish();
    target = pick(items, 1, prev ? [prev] : [])[0]; prev = target;
    const near = items.filter((x) => x !== target && ((x.L && x.L === target.L) || (x.v && x.v === target.v)));
    const others = shuffle([...pick(near, count - 1), ...pick(items, count, [target])]).filter((x, i, a) => a.indexOf(x) === i && x.ar !== target.ar).slice(0, count - 1);
    const choice = shuffle([target, ...others]);
    sky.replaceChildren(); ui.feedback?.('', '');
    choice.forEach((it, i) => {
      const b = el('button', 'balloon' + (it.ar.length > 6 ? ' wide' : ''));
      b.type = 'button'; b.setAttribute('aria-label', `Balloon ${it.ar}`);
      b.style.setProperty('--c', BALLOON[i % BALLOON.length]);
      b.style.left = `${6 + (80 / Math.max(1, choice.length - 1)) * i}%`;
      b.style.animationDuration = `${rise + (i % 3) * 0.7}s`;
      b.style.animationDelay = `${(i % 2) * 0.35}s`;
      const t = el('span', 'bl-t', it.ar); t.lang = 'ar'; t.dir = 'rtl';
      b.append(t, el('i', 'bl-string'));
      b.addEventListener('click', () => choose(b, it));
      sky.append(b);
    });
    sky.classList.remove('rising'); void sky.offsetWidth;
    mark(stage, target.ar);
    ui.sheikh?.('speaking', '', 'Listen');
    await hear(target.hear, reciter);
    if (g.done || !target) return;
    sky.classList.add('rising');
    ui.sheikh?.('listening', '', 'Pop its balloon');
    timer = setTimeout(missed, (rise + 1.6) * 1000);
  }
  async function choose(b, it) {
    if (g.done || b.disabled || !target) return;
    if (it === target || it.ar === target.ar) {
      clearTimeout(timer);
      sky.querySelectorAll('.balloon').forEach((x) => (x.disabled = true));
      b.classList.add('popped'); sky.classList.add('paused');
      const t = target; target = null;
      await g.right(t.ar);
      next();
    } else {
      b.disabled = true; b.classList.add('wobble');
      g.wrong(target.ar, 'Not that one. Listen again.');
      if (level <= 2) hear(target.hear, reciter);
    }
  }
  async function missed() {
    if (g.done || !target) return;
    sky.classList.add('paused');
    sky.querySelectorAll('.balloon').forEach((x) => { x.disabled = true; if (x.textContent === target.ar) x.classList.add('shown'); });
    g.attempts++; g.wrong(target.ar, `It floated away. It was ${target.ar}.`);
    await hear(target.hear, reciter); await wait(900);
    next();
  }
  return { start: next, replay: () => target && hear(target.hear, reciter), stop: () => { g.done = true; clearTimeout(timer); stopSound(); } };
}

// ── Memory Match ────────────────────────────────────────────────
// pairs: [{ key, group?, a: { show, hear? }, b: { show, hear?, latin?, small? } }]
export function createMemory({ stage, pairs, level = 1, gender, ui, reciter }) {
  const size = { 1: 4, 2: 5, 3: 6, 4: 8 }[level] ?? 6;
  // no two pairs with the same answer card (two examples of the same rule would be ambiguous)
  const chosen = [];
  for (const p of shuffle(pairs)) { if (chosen.length >= size) break; if (!chosen.some((c) => c.b.show === p.b.show || c.a.show === p.a.show)) chosen.push(p); }
  const g = round0({ level, gender, ui, rounds: chosen.length });
  stage.replaceChildren(); stage.dataset.type = 'memory';
  const grid = el('div', 'mm-grid'); grid.style.setProperty('--cols', chosen.length === 5 ? 5 : 4);
  stage.append(grid);
  const cards = shuffle(chosen.flatMap((p) => [{ p, side: p.a }, { p, side: p.b }]));
  let open = [], busy = false;
  const missed = new Set();
  cards.forEach((c) => {
    const b = el('button', 'mm-card'); b.type = 'button'; b.setAttribute('aria-label', 'A card, face down');
    const face = el('span', 'mm-face' + (c.side.small ? ' small' : '') + (isAr(c.side.show) ? ' ar' : ''), c.side.show);
    if (isAr(c.side.show)) { face.lang = 'ar'; face.dir = 'rtl'; }
    b.append(el('span', 'mm-back'), face);
    c.b = b;
    mark(b, c.p.key);
    b.addEventListener('click', () => flip(c));
    grid.append(b);
  });
  ui.feedback?.('Find the pairs that belong together.', '');
  ui.sheikh?.('listening', '', 'Find the pairs');
  async function flip(c) {
    if (g.done || busy || c.b.classList.contains('up')) return;
    c.b.classList.add('up'); c.b.setAttribute('aria-label', c.side.show);
    open.push(c);
    hear(c.side.hear, reciter);
    if (open.length < 2) return;
    const [x, y] = open; open = [];
    if (x.p === y.p) {
      busy = true;
      x.b.classList.add('matched'); y.b.classList.add('matched');
      g.round++; g.attempts = missed.has(x.p) ? 1 : 0;
      await g.right(`${x.p.a.show} · ${x.p.b.show}`);
      busy = false;
      if (g.round >= g.n) { await wait(400); g.finish(); }
    } else {
      busy = true;
      missed.add(x.p); missed.add(y.p);
      g.wrong(null, 'Not a pair. Remember where they are!');
      g.attempts = 0;
      await wait(level <= 2 ? 1300 : 900);
      x.b.classList.remove('up'); y.b.classList.remove('up');
      x.b.setAttribute('aria-label', 'A card, face down'); y.b.setAttribute('aria-label', 'A card, face down');
      busy = false;
    }
  }
  return { start: () => g.status(), replay: () => {}, stop: () => { g.done = true; stopSound(); } };
}

// ── Trace the Letter ────────────────────────────────────────────
// items: [{ ar, label, hear, key }]. The letter is drawn faintly; the student traces it. Coverage of the letter's ink,
// and not too much outside it, makes a good tracing.
export function createTrace({ stage, items, level = 1, gender, ui, reciter }) {
  const g = round0({ level, gender, ui, rounds: { 1: 5, 2: 6, 3: 8, 4: 10 }[level] ?? 6 });
  const list = shuffle(items).slice(0, g.n);
  stage.replaceChildren(); stage.dataset.type = 'trace';
  const S = 360, GRID = 72;
  const wrap = el('div', 'tr-wrap');
  const cv = document.createElement('canvas'); cv.width = S; cv.height = S; cv.className = 'tr-canvas';
  cv.setAttribute('aria-label', 'Trace the letter here');
  const tools = el('div', 'tr-tools');
  const clearB = el('button', 'btn', 'Start again'); clearB.type = 'button';
  const doneB = el('button', 'btn btn-primary', 'Done'); doneB.type = 'button';
  const hearB = el('button', 'btn', 'Hear it'); hearB.type = 'button';
  tools.append(hearB, clearB, doneB);
  wrap.append(cv, tools); stage.append(wrap);
  const ctx = cv.getContext('2d');
  const font = getComputedStyle(document.body).getPropertyValue('--font-quran').trim() || 'serif';
  let it = null, mask = null, drawn = null, tries = 0, down = false, last = null;
  const LW = S * 0.075;

  // the letter as large as the box allows, centred on its own ink
  let size = S * 0.7, cx = S / 2, cy = S / 2;
  const put = (x) => { x.font = `${Math.round(size)}px ${font}`; x.direction = 'rtl'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; };
  function fit(ar) {
    const c = document.createElement('canvas').getContext('2d');
    c.font = `100px ${font}`; c.direction = 'rtl'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    const m = c.measureText(ar);
    const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    size = Math.min((S * 0.74) / ((w || 50) / 100), (S * 0.74) / ((h || 50) / 100), S * 1.6);
    const k = size / 100;
    cx = S / 2 + ((m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2) * k;
    cy = S / 2 + ((m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2) * k;
  }
  function letterMask(ar) {
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const x = c.getContext('2d');
    x.fillStyle = '#000'; put(x);
    x.fillText(ar, cx, cy);
    const d = x.getImageData(0, 0, S, S).data;
    const m = new Uint8Array(GRID * GRID), k = S / GRID;
    for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) if (d[(y * S + xx) * 4 + 3] > 100) m[Math.floor(y / k) * GRID + Math.floor(xx / k)] = 1;
    return m;
  }
  function paintGuide() {
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(255,233,168,.22)'; put(ctx);
    ctx.fillText(it.ar, cx, cy);
    ctx.setLineDash([2, 7]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,233,168,.7)'; ctx.strokeText(it.ar, cx, cy); ctx.setLineDash([]);
    // where to start: the top right of the letter's ink (Arabic is written from the right, from the top)
    let best = null, bs = Infinity;
    for (let gy = 0; gy < GRID; gy++) for (let gx = 0; gx < GRID; gx++) if (mask[gy * GRID + gx]) { const v = gy - 0.5 * gx; if (v < bs) { bs = v; best = [gx, gy]; } }
    if (best) { const k = S / GRID; ctx.fillStyle = '#3FA27B'; ctx.beginPath(); ctx.arc(best[0] * k + k / 2, best[1] * k + k / 2, 9, 0, 7); ctx.fill(); }
  }
  async function next() {
    if (g.done) return;
    g.round++; g.attempts = 0; tries = 0; g.status();
    if (g.round > g.n) return g.finish();
    it = list[g.round - 1];
    fit(it.ar); mask = letterMask(it.ar); drawn = new Uint8Array(GRID * GRID);
    paintGuide();
    ui.feedback?.(`Trace ${it.label}`, '');
    const now = it;
    ui.sheikh?.('speaking', now.ar, 'Trace it');
    mark(stage, now.key);
    await hear(now.hear, reciter);
    if (it === now) ui.sheikh?.('listening', now.ar, 'Trace it');
  }
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * S, ((e.clientY - r.top) / r.height) * S]; };
  function paint(a, b) {
    ctx.strokeStyle = '#FFE9A8'; ctx.lineWidth = LW; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    const k = S / GRID, steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)), rr = Math.ceil(LW / 2 / k);
    for (let s = 0; s <= steps; s++) {
      const x = a[0] + ((b[0] - a[0]) * s) / steps, y = a[1] + ((b[1] - a[1]) * s) / steps;
      const cx = Math.floor(x / k), cy = Math.floor(y / k);
      for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) { const X = cx + dx, Y = cy + dy; if (X >= 0 && Y >= 0 && X < GRID && Y < GRID && dx * dx + dy * dy <= rr * rr) drawn[Y * GRID + X] = 1; }
    }
  }
  cv.addEventListener('pointerdown', (e) => { if (!it) return; down = true; cv.setPointerCapture(e.pointerId); last = pos(e); paint(last, last); });
  cv.addEventListener('pointermove', (e) => { if (!down) return; const p = pos(e); paint(last, p); last = p; });
  const up = () => { down = false; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  clearB.addEventListener('click', () => { if (!it) return; drawn = new Uint8Array(GRID * GRID); paintGuide(); });
  hearB.addEventListener('click', () => it && hear(it.hear, reciter));
  doneB.addEventListener('click', async () => {
    if (!it || g.done) return;
    // dilate the letter a little: a child's finger is wider than the pen
    let ink = 0, hit = 0, out = 0, all = 0;
    const near = (i) => { const x = i % GRID, y = (i / GRID) | 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < GRID && Y < GRID && mask[Y * GRID + X]) return true; } return false; };
    for (let i = 0; i < mask.length; i++) { if (mask[i]) { ink++; if (drawn[i]) hit++; } if (drawn[i]) { all++; if (!near(i)) out++; } }
    const cover = ink ? hit / ink : 0, spill = all ? out / all : 1;
    const need = { 1: 0.5, 2: 0.55, 3: 0.62, 4: 0.68 }[level] ?? 0.55;
    if (cover >= need && spill <= 0.35) {
      const t = it; it = null;
      await g.right(t.label);
      next();
    } else {
      tries++;
      g.wrong(it.label, cover < need ? 'Follow the whole shape, all the way along.' : 'Stay on the letter’s shape.');
      if (tries >= 3) { const t = it; it = null; ui.feedback?.(`Good effort! That was ${t.label}.`, ''); await wait(1400); next(); }
      else { drawn = new Uint8Array(GRID * GRID); paintGuide(); }
    }
  });
  return { start: next, replay: () => it && hear(it.hear, reciter), stop: () => { g.done = true; stopSound(); } };
}

// ── Dot Detective ───────────────────────────────────────────────
// The letter's shape without dots; the student gives it dots above or below. Letters that share a shape:
const SHAPES = [
  ['ٮ', [['ب', 0, 1], ['ت', 2, 0], ['ث', 3, 0]]], ['ح', [['ج', 0, 1], ['ح', 0, 0], ['خ', 1, 0]]], ['د', [['د', 0, 0], ['ذ', 1, 0]]],
  ['ر', [['ر', 0, 0], ['ز', 1, 0]]], ['س', [['س', 0, 0], ['ش', 3, 0]]], ['ص', [['ص', 0, 0], ['ض', 1, 0]]], ['ط', [['ط', 0, 0], ['ظ', 1, 0]]],
  ['ع', [['ع', 0, 0], ['غ', 1, 0]]], ['ڡ', [['ف', 1, 0], ['ق', 2, 0]]], ['ں', [['ن', 1, 0]]], ['ى', [['ي', 0, 2]]],
];
export function createDots({ stage, level = 1, gender, ui }) {
  const all = SHAPES.flatMap(([shape, fam]) => fam.map(([letter, up, dn]) => ({ shape, letter, up, dn, L: LETTERS.find((x) => x.letter === letter) })));
  const g = round0({ level, gender, ui, rounds: { 1: 6, 2: 8, 3: 10, 4: 12 }[level] ?? 8 });
  const list = shuffle(all).slice(0, g.n);
  stage.replaceChildren(); stage.dataset.type = 'dots';
  const box = el('div', 'dd-box');
  const glyph = el('div', 'dd-glyph'); glyph.lang = 'ar'; glyph.dir = 'rtl';
  const above = el('div', 'dd-row up'), below = el('div', 'dd-row dn');
  glyph.append(above, el('span', 'dd-shape'), below);
  const tools = el('div', 'dd-tools');
  const B = (t, f) => { const b = el('button', 'btn', t); b.type = 'button'; b.addEventListener('click', f); tools.append(b); return b; };
  let it = null, up = 0, dn = 0;
  const show = () => { above.replaceChildren(...Array.from({ length: up }, () => el('i', 'dd-dot'))); below.replaceChildren(...Array.from({ length: dn }, () => el('i', 'dd-dot'))); };
  B('Dot above', () => { if (it && up < 3) { up++; dn = 0; show(); } });
  B('Dot below', () => { if (it && dn < 2) { dn++; up = 0; show(); } });
  B('No dots', () => { up = 0; dn = 0; show(); });
  const check = B('Check', () => answer()); check.classList.add('btn-primary');
  B('Hear it', () => it && sayLetter(it.L));
  box.append(glyph, tools); stage.append(box);
  async function next() {
    if (g.done) return;
    g.round++; g.attempts = 0; g.status();
    if (g.round > g.n) return g.finish();
    it = list[g.round - 1]; up = 0; dn = 0; show();
    glyph.querySelector('.dd-shape').textContent = it.shape;
    glyph.classList.remove('solved');
    mark(stage, `${it.up}:${it.dn}`);
    ui.feedback?.('What letter did you hear? Give it its dots.', '');
    ui.sheikh?.('speaking', '', 'Listen');
    await sayLetter(it.L);
    ui.sheikh?.('listening', '', 'Give it its dots');
  }
  async function answer() {
    if (!it || g.done) return;
    if (up === it.up && dn === it.dn) {
      glyph.querySelector('.dd-shape').textContent = it.letter; above.replaceChildren(); below.replaceChildren(); glyph.classList.add('solved');
      const t = it; it = null;
      await g.right(`${t.letter} · ${t.L.latin}`);
      next();
    } else {
      const have = all.find((x) => x.shape === it.shape && x.up === up && x.dn === dn);
      g.wrong(it.letter, have ? `With those dots it is ${have.letter}, ${have.L.latin}. Listen again.` : 'No letter has those dots. Listen again.');
      if (have) await sayLetter(have.L);
      await wait(250); if (it) sayLetter(it.L);
    }
  }
  return { start: next, replay: () => it && sayLetter(it.L), stop: () => { g.done = true; stopSound(); } };
}

// ── Lantern Path ────────────────────────────────────────────────
// The letters in order, a stretch of the alphabet at a time; tap them in order to light the path.
export function createPath({ stage, level = 1, gender, ui }) {
  const len = { 1: 7, 2: 10, 3: 14, 4: 28 }[level] ?? 10;
  const from = Math.floor(Math.random() * (28 - len + 1));
  const seq = LETTERS.slice(from, from + len);
  const g = round0({ level, gender, ui, rounds: seq.length });
  stage.replaceChildren(); stage.dataset.type = 'path';
  const field = el('div', 'lp-field'); stage.append(field);
  const spots = shuffle(seq.map((x, i) => ({ x, i })));
  let at = 0, wrongs = 0;
  spots.forEach(({ x, i }) => {
    const b = el('button', 'lp-stone', x.letter); b.type = 'button'; b.lang = 'ar'; mark(b, i);
    b.addEventListener('click', () => tap(b, x, i));
    field.append(b);
  });
  ui.feedback?.(`Start with ${seq[0].latin}, ${seq[0].letter}.`, '');
  ui.sheikh?.('listening', seq[0].letter, 'Light the path in order');
  async function tap(b, x, i) {
    if (g.done || b.disabled) return;
    if (i === at) {
      b.disabled = true; b.classList.add('lit'); b.dataset.n = String(i + 1);
      g.round = at + 1; g.attempts = wrongs ? 1 : 0; wrongs = 0;
      if (g.attempts === 0) { g.first++; g.streak++; } else g.streak = 0;
      if (g.cfg.score) g.score += g.attempts === 0 ? 100 + 25 * Math.min(g.streak, 8) : 40;
      g.status();
      sayLetter(x);
      at++;
      if (at >= seq.length) { await wait(700); return g.finish(); }
      ui.feedback?.(`Next: ${seq[at].latin}`, 'good');
    } else {
      wrongs++; b.classList.add('shake'); setTimeout(() => b.classList.remove('shake'), 500);
      g.wrong(seq[at].letter, wrongs >= 2 ? `Look for ${seq[at].letter}, ${seq[at].latin}.` : 'Not yet. Which letter comes next?');
      g.attempts = 0;
      if (wrongs >= 2) field.querySelectorAll('.lp-stone').forEach((s) => s.classList.toggle('hint', s.textContent === seq[at].letter));
    }
  }
  return { start: () => g.status(), replay: () => sayLetter(seq[at] ?? seq[0]), stop: () => { g.done = true; stopSound(); } };
}

// ── Sign Drop ───────────────────────────────────────────────────
// items: [{ L, v, ar, hear, latin }]. The bare letter; the student drops (taps or drags) the sign that makes the sound.
export function createSignDrop({ stage, items, level = 1, gender, ui }) {
  const g = round0({ level, gender, ui });
  const signs = [...new Set(items.map((x) => x.v))];
  stage.replaceChildren(); stage.dataset.type = 'signdrop';
  const target = el('div', 'sd-target'); target.lang = 'ar'; target.dir = 'rtl';
  const tray = el('div', 'sd-tray');
  stage.append(target, tray);
  let it = null, prev = null;
  const bare = (x) => (x.v === 'sk' || x.v === 'sh' ? 'أَ' + (x.L.letter === 'ا' ? 'ء' : x.L.letter) : x.L.letter === 'ا' ? 'ا' : x.L.letter);
  signs.forEach((v) => {
    const b = el('button', 'sd-sign'); b.type = 'button'; b.draggable = true; b.dataset.v = v;
    const m = el('span', 'sd-mark', '◌' + SIGN_TILES[v]); m.lang = 'ar';
    b.append(m, el('small', null, signName(v)));
    b.addEventListener('click', () => drop(v));
    b.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', v));
    tray.append(b);
  });
  target.addEventListener('dragover', (e) => e.preventDefault());
  target.addEventListener('drop', (e) => { e.preventDefault(); drop(e.dataTransfer.getData('text/plain')); });
  async function next() {
    if (g.done) return;
    g.round++; g.attempts = 0; g.status();
    if (g.round > g.n) return g.finish();
    it = pick(items, 1, prev ? [prev] : [])[0]; prev = it;
    target.textContent = bare(it); target.className = 'sd-target';
    mark(stage, it.v);
    ui.feedback?.('Which sign makes this sound?', '');
    ui.sheikh?.('speaking', '', 'Listen');
    await say(it.hear.id, it.ar);
    ui.sheikh?.('listening', '', 'Put on the right sign');
  }
  async function drop(v) {
    if (!it || g.done || !v) return;
    if (v === it.v) {
      target.textContent = it.ar; target.className = 'sd-target right';
      const t = it; it = null;
      await say(t.hear.id, t.ar);
      await g.right(`${t.ar} · ${t.latin}`);
      next();
    } else {
      const other = syllableOf(it.L, v);
      target.textContent = other.ar; target.className = 'sd-target nope';
      g.wrong(it.ar, `That says ${other.latin}. Listen again.`);
      await say(other.id, other.ar); await wait(400);
      if (!it) return;
      target.textContent = bare(it); target.className = 'sd-target';
      say(it.hear.id, it.ar);
    }
  }
  return { start: next, replay: () => it && say(it.hear.id, it.ar), stop: () => { g.done = true; stopSound(); } };
}

// ── Word Builder ────────────────────────────────────────────────
// items: [{ tiles: [{ ar, clips }], ar, clips }]. Hear the word, tap its pieces in order (right to left).
export function createWords({ stage, items, level = 1, gender, ui }) {
  const g = round0({ level, gender, ui, rounds: { 1: 5, 2: 6, 3: 8, 4: 10 }[level] ?? 6 });
  const list = shuffle(items).slice(0, g.n);
  stage.replaceChildren(); stage.dataset.type = 'words';
  const built = el('div', 'wb-built'); built.lang = 'ar'; built.dir = 'rtl';
  const tiles = el('div', 'wb-tiles'); tiles.dir = 'rtl';
  stage.append(built, tiles);
  let w = null, at = 0;
  const play = (x) => hear({ word: x.clips, ar: x.ar });
  async function next() {
    if (g.done) return;
    g.round++; g.attempts = 0; g.status();
    if (g.round > g.n || !list[g.round - 1]) return g.finish();
    w = list[g.round - 1]; at = 0;
    built.replaceChildren(...w.tiles.map(() => el('span', 'wb-slot')));
    // one or two tiles that do not belong: the same letter with another vowel
    const decoys = pick(items.flatMap((x) => x.tiles).filter((t) => !w.tiles.some((u) => u.ar === t.ar)), level <= 1 ? 1 : 2);
    tiles.replaceChildren();
    shuffle([...w.tiles.map((t, i) => ({ ...t, i })), ...decoys.map((t) => ({ ...t, i: -1 }))]).forEach((t) => {
      const b = el('button', 'wb-tile', t.ar); b.type = 'button'; b.lang = 'ar'; mark(b, t.i);
      b.addEventListener('click', () => tap(b, t));
      tiles.append(b);
    });
    ui.feedback?.('Build the word you hear, from right to left.', '');
    ui.sheikh?.('speaking', '', 'Listen');
    await play(w);
    ui.sheikh?.('listening', '', 'Build the word');
  }
  async function tap(b, t) {
    if (!w || g.done || b.disabled) return;
    if (t.ar === w.tiles[at].ar && t.i !== -1) {
      b.disabled = true; b.classList.add('used');
      built.children[at].textContent = t.ar; built.children[at].classList.add('on');
      for (const id of t.clips) await say(id, '');
      at++;
      if (at === w.tiles.length) {
        built.replaceChildren(el('span', 'wb-word', w.ar));
        const done = w; w = null;
        await play(done);
        await g.right(done.ar);
        next();
      }
    } else {
      b.classList.add('nope'); setTimeout(() => b.classList.remove('nope'), 500);
      g.wrong(w.ar, 'Not that piece. Listen to the word again.');
      play(w);
    }
  }
  return { start: next, replay: () => w && play(w), stop: () => { g.done = true; stopSound(); } };
}

// ── Madd Stretch ────────────────────────────────────────────────
// items: [{ ar?, text?, hear?, alifs: [min, max], label }]. Hold the button while saying it; each alif lights a lamp.
const ALIF_MS = 650;      // one alif: two counts
export function createStretch({ stage, items, level = 1, gender, ui, reciter }) {
  const g = round0({ level, gender, ui, rounds: { 1: 6, 2: 8, 3: 10, 4: 12 }[level] ?? 8 });
  const list = shuffle(items).slice(0, g.n);
  const most = Math.max(2, ...items.map((x) => x.alifs[1]));
  stage.replaceChildren(); stage.dataset.type = 'stretch';
  const prompt = el('div', 'ms-prompt');
  const lamps = el('div', 'ms-lamps'); lamps.dir = 'rtl';
  for (let k = 0; k < most; k++) lamps.append(el('span', 'ms-lamp', 'ا'));
  const hold = el('button', 'ms-hold', 'Hold'); hold.type = 'button';
  const note = el('p', 'ms-note', 'Press and hold while you say it. Let go at the end of the sound.');
  stage.append(prompt, lamps, hold, note);
  let it = null, t0 = 0, tick = null, holding = false;
  const lampsOn = (n) => [...lamps.children].forEach((x, k) => x.classList.toggle('on', k < n));
  async function next() {
    if (g.done) return;
    g.round++; g.attempts = 0; g.status();
    if (g.round > g.n) return g.finish();
    it = list[g.round - 1];
    prompt.replaceChildren();
    if (it.ar) { const a = el('span', 'ms-ar', it.ar); a.lang = 'ar'; a.dir = 'rtl'; prompt.append(a); }
    if (it.text) prompt.append(el('span', 'ms-text', it.text));
    lampsOn(0);
    [...lamps.children].forEach((x, k) => x.classList.toggle('goal', k >= it.alifs[0] - 1 && k <= it.alifs[1] - 1 && it.alifs[1] > 0 && level <= 2));
    mark(stage, it.alifs.join('-'));
    ui.feedback?.(it.alifs[1] === 0 ? 'Is it short or long? Hold for as long as it is said.' : 'How long is it held? Hold the button for that long.', '');
    ui.sheikh?.('speaking', '', 'Listen');
    if (it.hear) await hear(it.hear, reciter);
    ui.sheikh?.('listening', '', 'Hold it');
  }
  function press(e) { e?.preventDefault?.(); if (!it || holding || g.done) return; holding = true; hold.classList.add('down'); t0 = performance.now(); tick = setInterval(() => lampsOn(Math.floor((performance.now() - t0) / ALIF_MS)), 50); }
  async function release() {
    if (!holding) return; holding = false; hold.classList.remove('down'); clearInterval(tick);
    if (!it) return;
    const ms = performance.now() - t0;
    const got = Math.round(ms / ALIF_MS * 2) / 2;        // to the nearest half alif
    lampsOn(Math.floor(ms / ALIF_MS));
    const [a, b] = it.alifs;
    const ok = b === 0 ? ms < ALIF_MS * 0.7 : got >= a - 0.25 && got <= b + 0.5;
    const said = b === 0 ? 'short, with no Madd' : a === b ? `${a} alif${a > 1 ? 's' : ''}` : `${a} to ${b} alifs`;
    if (ok) { const t = it; it = null; await g.right(`${t.label}`); next(); }
    else { g.wrong(it.label, `${it.label}: ${said}. You held ${got < 0.5 ? 'it short' : `${got} alif${got === 1 ? '' : 's'}`}. Try again.`); if (it.hear && level <= 2) hear(it.hear, reciter); }
  }
  hold.addEventListener('pointerdown', press);
  hold.addEventListener('pointerup', release); hold.addEventListener('pointerleave', release); hold.addEventListener('pointercancel', release);
  const key = (e) => { if (e.code !== 'Space' || !stage.isConnected) return; e.preventDefault(); if (e.type === 'keydown' && !e.repeat) press(); if (e.type === 'keyup') release(); };
  window.addEventListener('keydown', key); window.addEventListener('keyup', key);
  return { start: next, replay: () => it?.hear && hear(it.hear, reciter), stop: () => { g.done = true; clearInterval(tick); stopSound(); window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); } };
}
