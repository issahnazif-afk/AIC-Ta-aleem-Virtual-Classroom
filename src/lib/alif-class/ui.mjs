// The Sheikh's reading class for Alif Ba (Lessons 1, 4, 5 and 7): three ways to learn with him.
//   Teach me         he reads, the student reads after him; a mistake: he reads it again, and the student tries again
//   Sheikh corrects  the student reads, he listens; a mistake: he stops, shows the letter and how it is read
//   Free reading     the student reads the whole page; he follows quietly, then gives his assessment and, if something
//                    was hard, makes a plan with the student (kept in progress.alifClass.plans)
// His Arabic is his own clips (letters, syllables, «ٱقْرَأْ», «أَحْسَنْتَ»); his English is his recorded lines (lines.mjs).
//
//   openClass(host, { lesson: { n, name }, progress, gender, onSave(), onFinish(summary), onExit() }) → { close() }
import { CLASS_LESSONS, PART_NAMES, page, clipTokens, tokenClips, tokenSign } from './content.mjs';
import { check, position } from './score.mjs';
import { createEar } from './ear.mjs';
import { classState, recordItem, assessPage, makePlan, nextStep, finishStep, focusWeights, logSession, PACES, MODE_NAMES } from './assess.mjs';
import { L, harakaLine } from './lines.mjs';
import { sheikhAvatar } from '../sheikh-avatar.mjs';
import { narrate, hush } from '../narration.mjs';
import { spk } from '../sheikh-chat.mjs';
import { say, stopSound } from '../voice.mjs';
import { phrase, speak, stopVoice } from '../phrases.mjs';
import { u } from '../url.mjs';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const MODES = [
  ['teach', 'Teach me', 'The Sheikh reads, then you read after him.'],
  ['correct', 'Sheikh corrects', 'You read. He stops you and shows you if something is not right.'],
  ['free', 'Free reading', 'Read the whole page. He follows, then tells you how you did.'],
];
const INTRO = { teach: L.introTeach, correct: L.introCorrect, free: L.introFree };

// ── the Sheikh's voice: English lines and Arabic clips, one after another ──
function sayEn(text) {
  return new Promise((resolve) => {
    let done = false; const fin = () => { if (!done) { done = true; resolve(); } };
    narrate(spk(text), { voice: 'sheikh', onEnd: fin });
    setTimeout(fin, 4000 + text.length * 90);
  });
}

// a word read joined: the Sheikh's syllable clips put together without the gaps (كَ تَ بَ → كَتَبَ)
let actx = null;
const buffers = new Map();
async function clipBuffer(id) {
  if (!buffers.has(id)) {
    buffers.set(id, (async () => {
      const idx = await (clipBuffer.idx ??= fetch(u('audio/voice/index.json')).then((r) => (r.ok ? r.json() : []), () => []).then((xs) => new Set(xs)));
      if (!idx.has(id)) return null;
      const ab = await fetch(u(`audio/voice/${id}.mp3`)).then((r) => r.arrayBuffer());
      actx ??= new (window.AudioContext || window.webkitAudioContext)();
      return await actx.decodeAudioData(ab);
    })().catch(() => null));
  }
  return buffers.get(id);
}
// the sounding part of a clip (the silence before and after trimmed)
function trimmed(b) {
  const x = b.getChannelData(0); let mx = 0; for (let i = 0; i < x.length; i++) mx = Math.max(mx, Math.abs(x[i]));
  const thr = mx * 0.06; let a = 0, z = x.length - 1;
  while (a < z && Math.abs(x[a]) < thr) a++;
  while (z > a && Math.abs(x[z]) < thr) z--;
  return x.subarray(Math.max(0, a - 200), Math.min(x.length, z + 400));
}
async function playJoined(ids) {
  const bs = await Promise.all(ids.map(clipBuffer));
  if (bs.some((b) => !b)) return false;
  const rate = bs[0].sampleRate, fade = Math.round(rate * 0.025);
  const parts = bs.map(trimmed);
  const n = parts.reduce((a, p) => a + p.length - fade, fade);
  const out = actx.createBuffer(1, n, rate), o = out.getChannelData(0);
  let at = 0;
  parts.forEach((p, j) => {
    for (let i = 0; i < p.length; i++) {
      const g = j > 0 && i < fade ? i / fade : j < parts.length - 1 && i >= p.length - fade ? (p.length - i) / fade : 1;
      o[at + i] += p[i] * g;
    }
    at += p.length - fade;
  });
  await actx.resume?.();
  return new Promise((resolve) => {
    const s = actx.createBufferSource(); s.buffer = out; s.connect(actx.destination);
    s.onended = () => resolve(true); s.start();
    setTimeout(() => resolve(true), (n / rate) * 1000 + 800);
  });
}

// seed: a fixed first page, and ear: a stand-in for the microphone (both for tests)
export function openClass(host, { lesson, progress, gender = '', onSave = () => {}, onFinish = () => {}, onExit = () => {}, seed: seed0, ear: testEar } = {}) {
  const C = CLASS_LESSONS[lesson.n];
  const state = classState(progress);
  const ear = testEar ?? createEar();
  let mode = 'teach', part = C.parts[0], items = [], results = [], at = 0, seed = seed0 != null ? seed0 - 1 : (Date.now() % 100000) + 1;
  // stopFlag: the student pressed Stop; quiet: nothing was heard for a while, so the page ends (with his assessment)
  let running = false, stopFlag = false, quiet = false, earOk = null, step = null, started = 0, pageTries = 0;
  const P = (k) => phrase(k, gender);

  // ── the screen ──
  host.replaceChildren();
  const root = el('div', 'ac');
  const top = el('div', 'ac-top');
  const av = sheikhAvatar();
  const bubble = el('div', 'ac-bubble');
  const bAr = el('p', 'ac-ar'); bAr.lang = 'ar'; bAr.dir = 'rtl';
  const bEn = el('p', 'ac-en');
  bubble.append(bAr, bEn);
  const avWrap = el('div', 'ac-sheikh'); avWrap.append(av);
  top.append(avWrap, bubble);

  const modes = el('div', 'ac-modes'); modes.setAttribute('role', 'tablist');
  const modeBtns = MODES.map(([k, name, text]) => {
    const b = el('button', 'ac-mode'); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.mode = k;
    b.append(el('b', null, name), el('span', null, text));
    b.addEventListener('click', () => { if (!running) { step = null; setMode(k, true); } });
    modes.append(b); return b;
  });
  const parts = el('div', 'ac-parts');
  const partBtns = C.parts.map((p) => {
    const b = el('button', 'chip', PART_NAMES[p]); b.type = 'button'; b.dataset.part = p;
    b.addEventListener('click', () => { if (!running) { step = null; part = p; newPage(); } });
    parts.append(b); return b;
  });
  const planBox = el('div', 'ac-plan card');
  const board = el('div', 'ac-board'); board.dir = 'rtl';
  const controls = el('div', 'ac-controls');
  const go = el('button', 'btn btn-primary big', 'Start'); go.type = 'button';
  const stopB = el('button', 'btn', 'Stop'); stopB.type = 'button'; stopB.hidden = true;
  const nextB = el('button', 'btn', 'Next ›'); nextB.type = 'button'; nextB.hidden = true;
  const newB = el('button', 'btn', 'A new page'); newB.type = 'button';
  const meter = el('span', 'ac-meter'); const bar = el('i'); meter.append(bar); meter.hidden = true;
  const status = el('span', 'ac-status muted small');
  controls.append(go, stopB, nextB, newB, meter, status);
  const result = el('div', 'ac-result card'); result.hidden = true;
  const note = el('p', 'muted small ac-note', 'The Sheikh listens on this device only: your voice is never sent or kept. He is still learning to hear children, so if he gets something wrong, ask your teacher.');
  root.append(top, modes, parts, planBox, board, controls, result, note);
  host.append(root);

  const setSheikh = (st, en = '', ar = '') => { av.dataset.state = st; bEn.textContent = en; bAr.textContent = ar; bAr.hidden = !ar; };
  const busy = (on) => { running = on; go.hidden = on; stopB.hidden = !on; newB.disabled = on; modeBtns.forEach((b) => (b.disabled = on && b.dataset.mode !== mode)); partBtns.forEach((b) => (b.disabled = on)); };

  function setMode(k, talk) {
    mode = k;
    modeBtns.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === k)));
    root.dataset.mode = k;
    if (talk) { setSheikh('speaking', INTRO[k]); sayEn(INTRO[k]).then(() => { if (!running) setSheikh('idle', INTRO[k]); }); }
    newPage();
  }

  // ── the page ──
  function newPage() {
    seed++;
    const fw = focusWeights(state, step?.focus);
    const p = step?.part ?? part;
    part = p;
    partBtns.forEach((b) => b.classList.toggle('on', b.dataset.part === p));
    const size = (PACES.find((x) => x.key === (state.plans[lesson.n]?.pace)) ?? PACES[1]).size;
    items = page(lesson.n, p, { seed, weights: fw.weights, signWeights: fw.signWeights, size: p === 'sounds' ? size + 2 : p === 'rows' ? Math.max(3, size - 2) : size });
    results = []; at = 0;
    result.hidden = true;
    renderBoard();
    renderPlan();
  }
  function renderBoard() {
    board.replaceChildren();
    board.dataset.part = part;
    items.forEach((it, n) => {
      const b = el('div', 'ac-item'); b.dataset.n = n;
      const ar = el('span', 'ac-ar-line'); ar.lang = 'ar';
      if (it.parts) {
        let ti = 0;
        it.parts.forEach((p, j) => {
          const g = el('span', 'ac-syl');
          for (const t of p.toks) { const s = el('span', 'ac-t', partText(p, t, ti)); s.dataset.t = ti++; g.append(s); }
          ar.append(g); if (j < it.parts.length - 1) ar.append(document.createTextNode('  '));
        });
      } else {
        // each letter in its own span: the browser still joins the letters of a word across them
        it.toks.forEach((t, i) => { const s = el('span', 'ac-t', tokText(it, i)); s.dataset.t = i; ar.append(s); });
      }
      b.append(ar);
      b.addEventListener('click', () => { if (!running && mode === 'teach') { at = n; showCurrent(); teachOne(it, b, true); } });
      board.append(b);
    });
    showCurrent();
  }
  // the written form of one token inside its item (the whole syllable is in it.ar; split it letter by letter)
  function splitAr(ar) { return [...ar.normalize('NFC')].reduce((acc, ch) => { if (/[ً-ْٰ]/.test(ch) && acc.length) acc[acc.length - 1] += ch; else acc.push(ch); return acc; }, []); }
  // a token's letters: its letter with its marks, and a Madd letter or a fat-ha tanween's alif after it
  function tokText(it, i) {
    const pieces = splitAr(it.ar);
    // map tokens to pieces: each token takes its letter, then a following bare ا/ي/و when it is long (or an alif after -an)
    let p = 0; const map = [];
    it.toks.forEach((t) => { const s = p; p++; if (['aa', 'ii', 'uu'].includes(t.v) || (t.v === 'an' && pieces[p] === 'ا')) { if (!(t.k === 'alif' && t.v === 'aa' && pieces[s] === 'آ')) p++; } map.push([s, p]); });
    const [a, b] = map[i] ?? [0, 0];
    return pieces.slice(a, b).join('');
  }
  function partText(p, t, _ti) { const i = p.toks.indexOf(t); return tokText(p, i); }

  function itemEl(n) { return board.querySelector(`.ac-item[data-n="${n}"]`); }
  function showCurrent() {
    board.querySelectorAll('.ac-item').forEach((b) => b.classList.toggle('cur', +b.dataset.n === at));
    itemEl(at)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function light(b, idx, cls) { b.querySelectorAll('.ac-t').forEach((s) => s.classList.toggle(cls, idx.includes(+s.dataset.t))); }
  function clearMarks(b) { b.querySelectorAll('.ac-t').forEach((s) => s.classList.remove('read', 'say', 'bad', 'unsure', 'good')); b.classList.remove('done-ok', 'done-bad'); }

  // ── the plan card ──
  function renderPlan() {
    const plan = state.plans[lesson.n];
    planBox.replaceChildren();
    planBox.hidden = !plan;
    if (!plan) return;
    const nx = nextStep(plan);
    planBox.append(el('p', 'eyebrow dark', 'Your plan with the Sheikh'));
    const ol = el('ol', 'ac-steps');
    for (const s of plan.steps) { const li = el('li', s.done ? 'done' : s === nx ? 'next' : '', s.title); li.prepend(el('span', 'ac-step-mode', MODE_NAMES[s.mode])); ol.append(li); }
    planBox.append(ol);
    const row = el('div', 'ac-plan-row');
    if (nx) {
      const b = el('button', 'btn btn-primary', step === nx ? 'This step is open below' : 'Start the next step'); b.type = 'button'; b.disabled = step === nx || running;
      b.addEventListener('click', () => { step = nx; setMode(nx.mode, false); setSheikh('idle', nx.title); });
      row.append(b);
    } else row.append(el('span', 'muted small', 'Plan finished. Masha’Allah!'));
    const del = el('button', 'btn btn-ghost small', 'Make a new plan later'); del.type = 'button';
    del.addEventListener('click', () => { if (running) return; delete state.plans[lesson.n]; step = null; onSave(); renderPlan(); });
    row.append(del);
    planBox.append(row);
  }

  // ── the ear ──
  async function ensureEar() {
    if (earOk === true && ear.isOpen) return true;
    try {
      await ear.open();
    } catch {
      earOk = false; setSheikh('idle', L.micNo); await sayEn(L.micNo); return false;
    }
    setSheikh('thinking', L.loading); status.textContent = 'Loading the Sheikh’s ear…';
    const t0 = Date.now();
    const said = wait(1500).then(() => (earOk == null && Date.now() - t0 > 1400 ? sayEn(L.loading) : null));
    try { await ear.ready(); earOk = true; } catch { earOk = false; }
    await said;
    status.textContent = '';
    if (!earOk) { setSheikh('idle', L.noEar); await sayEn(L.noEar); }
    return earOk;
  }

  // listen to one reading of an item, tracing it as the student reads; → { said, marks, offTrack } or null (stopped)
  async function hearItem(it, b) {
    meter.hidden = false;
    setSheikh('listening', 'I am listening…');
    let busyPart = false;
    const r = await ear.listen({
      waitMs: 8000, maxMs: it.parts ? 16000 : 9000, endMs: it.parts ? 1300 : 900,
      onLevel: (v) => { bar.style.width = `${Math.round(v * 100)}%`; },
      onPartial: (audio) => {
        if (busyPart) return; busyPart = true;
        ear.logp(audio).then((lp) => { const k = position(lp, it.toks); light(b, it.toks.map((_, i) => i).filter((i) => i < k), 'read'); }).catch(() => {}).finally(() => { busyPart = false; });
      },
    });
    meter.hidden = true; bar.style.width = '0';
    if (stopFlag) return null;
    if (!r.audio) return { said: false, marks: it.toks.map((_, i) => ({ i, ok: true })) };
    setSheikh('thinking', '');
    const lp = await ear.logp(r.audio);
    const c = check(lp, it);
    light(b, it.toks.map((_, i) => i), 'read');
    return c;
  }
  // show the marks on an item
  function mark(b, it, marks) {
    b.querySelectorAll('.ac-t').forEach((s) => s.classList.remove('read'));
    for (const m of marks) {
      const s = b.querySelector(`.ac-t[data-t="${m.i}"]`);
      if (!s || it.toks[m.i]?.carrier) continue;
      s.classList.toggle('good', m.ok || (!sure(m) && mode === 'free'));
      s.classList.toggle('bad', !m.ok && sure(m));
      s.classList.toggle('unsure', !m.ok && !sure(m) && mode !== 'free');   // in Free reading he keeps his doubts to himself
    }
  }
  // is the Sheikh sure of this mistake? (well over his margin): then he corrects it; otherwise he reads it together again
  const sure = (m) => !m.ok && m.margin >= (m.kind === 'letter' ? 14 : m.kind === 'name' ? 8 : 4);

  // the Sheikh reads an item: each clip with its letters lit, and a word once more joined
  async function readItem(it, b) {
    setSheikh('speaking', '', it.ar);
    const map = clipTokens(it);
    for (let j = 0; j < it.clips.length; j++) {
      if (stopFlag) return;
      light(b, map[j], 'say');
      await say(it.clips[j]);
      await wait(it.parts ? 260 : 120);
    }
    light(b, [], 'say');
    if (it.word && !stopFlag) { await wait(250); light(b, it.toks.map((_, i) => i), 'say'); await playJoined(it.clips); light(b, [], 'say'); }
  }
  // the right sound of one token (for a correction)
  async function sayToken(it, b, i) {
    const t = it.toks[i];
    light(b, [i], 'say');
    if (it.parts) { let k = 0; for (const p of it.parts) { if (i < k + p.toks.length) { for (const c of p.clips) await say(c); break; } k += p.toks.length; } }
    else if (!it.word) { for (const c of it.clips) await say(c); }
    else for (const c of tokenClips(t)) await say(c);
    light(b, [], 'say');
  }
  // what the Sheikh says about one mistake
  async function correct(it, b, m) {
    const t = it.toks[m.i];
    const want = tokenSign(t), got = m.as ? tokenSign(m.as) : '';
    let line = L.letter;
    if (m.kind === 'haraka' && want && got && want !== got) line = harakaLine(want, got);
    else if (m.kind === 'madd') line = L.madd;
    else if (m.kind === 'tanween') line = L.tanween;
    else if (m.kind === 'sukun') line = L.sukun;
    else if (m.kind === 'name') line = L.name;
    setSheikh('stop', line);
    await sayEn(line);
    await sayToken(it, b, m.i);
  }

  // ── Teach me: one item ──
  async function teachOne(it, b, alone = false) {
    if (alone) { stopFlag = false; busy(true); }
    clearMarks(b);
    let first = null;
    for (let tries = 0; tries < 3 && !stopFlag; tries++) {
      if (tries) { setSheikh('speaking', L.listenAgain); await sayEn(L.listenAgain); }
      { const p = P('listen'); setSheikh('speaking', p.en, p.ar); await speak(p); }
      await readItem(it, b);
      if (stopFlag) break;
      if (!earOk) { setSheikh('idle', 'Now read it aloud, then tap Next.'); nextB.hidden = false; await new Promise((r) => { nextB.onclick = r; stopB.onclick = () => { stopFlag = true; r(); }; }); nextB.hidden = true; stopB.onclick = stopNow; first ??= { ok: true, marks: it.toks.map((_, i) => ({ i, ok: true })) }; break; }
      { const p = P('read'); setSheikh('speaking', p.en, p.ar); await speak(p); }
      const c = await hearItem(it, b);
      if (!c) break;
      if (!c.said) { setSheikh('speaking', L.notHeard); await sayEn(L.notHeard); tries--; if (++pageTries > 3) { quiet = true; break; } continue; }
      pageTries = 0;
      first ??= c;
      mark(b, it, c.marks);
      const bad = c.marks.filter((m) => !m.ok);
      // only a doubt, on a second reading: he lets it pass (a child who reads right is not held up)
      const onlyDoubt = bad.length && !bad.some(sure) && !c.offTrack && tries > 0;
      if ((!bad.length && !c.offTrack) || onlyDoubt) { await praise(); b.classList.add('done-ok'); return finishItem(it, first); }
      if (c.offTrack) { setSheikh('speaking', L.offTrack); await sayEn(L.offTrack); continue; }
      const m = bad.find(sure);
      if (m) await correct(it, b, m);
      else { setSheikh('speaking', L.together); await sayEn(L.together); }
    }
    if (!stopFlag && first) { setSheikh('speaking', L.moveOn); await sayEn(L.moveOn); b.classList.add('done-bad'); }
    if (first) finishItem(it, first);
    if (alone) busy(false);
  }
  // ── Sheikh corrects: one item ──
  async function correctOne(it, b) {
    clearMarks(b);
    let first = null;
    for (let tries = 0; tries < 3 && !stopFlag; tries++) {
      const c = await hearItem(it, b);
      if (!c) return;
      if (!c.said) { setSheikh('speaking', L.notHeard); await sayEn(L.notHeard); tries--; if (++pageTries > 3) { quiet = true; return; } continue; }
      pageTries = 0;
      first ??= c;
      mark(b, it, c.marks);
      const bad = c.marks.filter((m) => !m.ok);
      const onlyDoubt = bad.length && !bad.some(sure) && !c.offTrack && tries > 0;
      if ((!bad.length && !c.offTrack) || onlyDoubt) { if (tries || results.length % 3 === 2) await praise(); b.classList.add('done-ok'); return finishItem(it, first); }
      if (c.offTrack) { setSheikh('stop', L.offTrack); await sayEn(L.offTrack); continue; }
      const m = bad.find(sure);
      if (m) await correct(it, b, m);
      else { setSheikh('speaking', L.together); await sayEn(L.together); await readItem(it, b); }
      { const p = P('again'); setSheikh('speaking', 'Read it again.', p.ar); await speak(p); }
    }
    if (!stopFlag && first) { setSheikh('speaking', L.moveOn); await sayEn(L.moveOn); await readItem(it, b); b.classList.add('done-bad'); }
    if (first) finishItem(it, first);
  }
  // ── Free reading: one item, quietly ──
  async function freeOne(it, b) {
    clearMarks(b);
    const c = await hearItem(it, b);
    if (!c) return;
    if (!c.said) { if (++pageTries > 2) { quiet = true; setSheikh('idle', L.notHeard); await sayEn(L.notHeard); } return finishItem(it, { marks: it.toks.map((_, i) => ({ i, ok: true })), skipped: true }); }
    pageTries = 0;
    // he only follows: the marks are shown at the end
    b.dataset.marks = JSON.stringify(c.marks);
    b.classList.add('done-quiet');
    finishItem(it, c);
  }
  let streak = 0;
  async function praise() {
    streak++;
    const p = P(streak % 3 === 0 ? 'mumtaz' : 'ahsant');
    setSheikh('speaking', p.en, p.ar);
    await speak(p);
  }
  // only the mistakes he is sure of count in his assessment and the plan
  function finishItem(it, c) {
    if (!c.skipped) results.push({ item: it, marks: c.marks.map((m) => (m.ok || sure(m) ? m : { i: m.i, ok: true })) });
    if (!c.marks.every((m) => m.ok)) streak = 0;
  }

  // ── a whole page ──
  async function run() {
    stopFlag = false; quiet = false; busy(true); started = Date.now(); pageTries = 0; streak = 0;
    result.hidden = true;
    const listening = await ensureEar();
    if (!listening && mode !== 'teach') { busy(false); return; }
    if (mode === 'free') { const p = P('goahead'); setSheikh('speaking', p.en, p.ar); await speak(p); }
    if (mode === 'correct') { const p = P('read'); setSheikh('speaking', p.en, p.ar); await speak(p); }
    for (; at < items.length && !stopFlag && !quiet; at++) {
      showCurrent();
      const it = items[at], b = itemEl(at);
      if (mode === 'teach') await teachOne(it, b);
      else if (mode === 'correct') await correctOne(it, b);
      else await freeOne(it, b);
    }
    busy(false);
    if (!stopFlag || results.length >= 3) await endPage();
    else setSheikh('idle', '');
  }
  function stopNow() { stopFlag = true; ear.stop(); hush(); stopSound(); stopVoice(); }

  // ── the end of a page: his assessment, and the plan ──
  async function endPage() {
    if (!results.length) { setSheikh('idle', ''); return; }
    // the marks of Free reading are shown now
    if (mode === 'free') board.querySelectorAll('.ac-item.done-quiet').forEach((b) => { const it = items[+b.dataset.n]; mark(b, it, JSON.parse(b.dataset.marks || '[]')); b.classList.add(JSON.parse(b.dataset.marks || '[]').every((m) => m.ok || !sure(m)) ? 'done-ok' : 'done-bad'); });
    const minutes = Math.max(1, Math.round((Date.now() - started) / 60000));
    let tokens = 0, wrong = 0;
    for (const r of results) { const x = recordItem(state, r.item, r.marks); tokens += x.tokens; wrong += x.wrong; }
    const a = assessPage(results);
    logSession(state, { at: Date.now(), lesson: lesson.n, part, mode, items: a.items, first: a.first, tokens, wrong, minutes });
    let planFinished = false;
    const plan = state.plans[lesson.n];
    if (step && plan) { planFinished = finishStep(plan, step); step = null; }
    onSave();
    onFinish({ lesson: lesson.n, part, mode, items: a.items, first: a.first, pct: a.pct, letters: a.letters, signs: a.signs, minutes });

    result.replaceChildren();
    result.hidden = false;
    result.append(el('p', 'eyebrow dark', 'The Sheikh’s assessment'));
    const stats = el('div', 'ac-stats');
    stats.append(statBox(`${a.first} of ${a.items}`, 'right the first time'), statBox(`${a.pct}%`, 'first time'), statBox(`${minutes} min`, 'time'));
    result.append(stats);
    const hard = el('div', 'ac-hard');
    if (a.signs.length) hard.append(el('p', null, `Practise most: ${a.signs.map((s) => SIGN_NAME[s] ?? s).join(', ')}`));
    if (a.letters.length) { const p = el('p', null, 'Hard letters: '); const s = el('span', 'ac-hard-l', a.letters.map((k) => letterOf(k)).join('  ')); s.lang = 'ar'; p.append(s); hard.append(p); }
    result.append(hard);
    renderPlan();
    // he says it
    setSheikh('speaking', L.pageDone); await sayEn(L.pageDone);
    for (const [k, v] of a.say) {
      if (stopFlag) break;
      if (k === 'en') { setSheikh('speaking', v); await sayEn(v); } else { setSheikh('speaking', bEn.textContent, letterOf(v)); await say(`n-${v}`); await wait(250); }
    }
    if (planFinished) { setSheikh('speaking', L.planDone); await sayEn(L.planDone); }
    // a plan, when Free reading found something hard and there is no plan yet (or it is finished)
    const want = (a.letters.length || a.signs.length) && (!state.plans[lesson.n] || !nextStep(state.plans[lesson.n]));
    if (want && mode === 'free') await offerPlan(a);
    else if (state.plans[lesson.n] && nextStep(state.plans[lesson.n])) { setSheikh('idle', L.planNext); await sayEn(L.planNext); }
    else setSheikh('idle', 'Read another page, or choose another way to learn.');
  }
  async function offerPlan(a) {
    setSheikh('speaking', L.planAsk); await sayEn(L.planAsk);
    const box = el('div', 'ac-planask');
    box.append(el('p', null, L.planPace));
    const row = el('div', 'ac-paces');
    const chosen = new Promise((resolve) => {
      for (const p of PACES) { const b = el('button', 'btn', p.label); b.type = 'button'; b.addEventListener('click', () => resolve(p.key)); row.append(b); }
      const no = el('button', 'btn btn-ghost', 'Not now'); no.type = 'button'; no.addEventListener('click', () => resolve(null)); row.append(no);
    });
    box.append(row); result.append(box);
    setSheikh('idle', L.planPace); sayEn(L.planPace);
    const pace = await chosen;
    box.remove();
    if (!pace) { setSheikh('idle', 'That is fine. You can read with me any time.'); return; }
    const plan = makePlan({ lesson: lesson.n, parts: C.parts, letters: a.letters, signs: a.signs, vowels: C.vowels, pace });
    const { say: s, ...keep } = plan;
    state.plans[lesson.n] = keep;
    onSave();
    renderPlan();
    setSheikh('speaking', s[0][1]); await sayEn(s[0][1]);
    setSheikh('idle', L.planNext); await sayEn(L.planNext);
  }
  const statBox = (v, k) => { const d = el('div', 'stat'); d.append(el('b', null, v), el('span', null, k)); return d; };
  const SIGN_NAME = { a: 'fat-ha', i: 'kes-ra', u: 'dom-ma', aa: 'alif madd', ii: 'ya madd', uu: 'waw madd', an: 'two fat-ha', in: 'two kes-ra', un: 'two dom-ma', sukun: 'sukun', shadda: 'shadda', name: 'letter names' };
  const letterOf = (k) => ({ alif: 'ا', ba: 'ب', ta: 'ت', tha: 'ث', jim: 'ج', 'ha-hollow': 'ح', kha: 'خ', dal: 'د', dhal: 'ذ', ra: 'ر', zay: 'ز', sin: 'س', shin: 'ش', sad: 'ص', dad: 'ض', 'ta-heavy': 'ط', 'dha-heavy': 'ظ', ayn: 'ع', ghayn: 'غ', fa: 'ف', qaf: 'ق', kaf: 'ك', lam: 'ل', mim: 'م', nun: 'ن', ha: 'ه', waw: 'و', ya: 'ي' })[k] ?? k;

  go.addEventListener('click', () => { if (at >= items.length) newPage(); run(); });
  stopB.onclick = stopNow;
  newB.addEventListener('click', () => { if (!running) newPage(); });

  // the first words
  const plan = state.plans[lesson.n];
  setMode(plan && nextStep(plan) ? nextStep(plan).mode : 'teach', false);
  const hello = state.sessions.length ? L.welcomeBack : L.welcome;
  setSheikh('speaking', hello);
  sayEn(hello).then(() => { if (!running) setSheikh('idle', plan && nextStep(plan) ? L.planNext : INTRO[mode]); });

  return { close() { stopNow(); ear.close(); host.replaceChildren(); onExit(); }, get items() { return items; }, setMode: (k) => setMode(k, false), setPart: (p) => { part = p; seed = (seed0 ?? 1) - 1; newPage(); } };
}
