// Teach in class: the tools a teacher puts on the board or projector. Each fills the screen (#stage).
//   quiz     Class Quiz: teams, questions from the school's approved Question bank for this level, a timer,
//            the teacher reveals the answer and awards points.
//   repeat   Listen & Repeat: an ayah at a time from the reciter, then a pause for the class to repeat it together.
//   letters  Letter Flash: big Arabic letters (or letters with harakat); reveal the name and hear it.
//   picker   Name Picker: picks the next student fairly (no repeats until everyone has had a turn), with a class star.
// No music or sound effects: only the reciter and the letter recordings.
import { LETTERS, letterAudioUrl, hasLetterRecording, levelNumber } from '../alifba.mjs';
import { levelOk } from './stats.mjs';
import { audioUrl, getJson } from '../client.mjs';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (text, cls = 'sbtn', onclick) => { const b = el('button', cls, text); b.type = 'button'; if (onclick) b.onclick = onclick; return b; };
const shuffle = (xs) => { const a = xs.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const AR = /[؀-ۿ]/;
// text with Arabic parts in the Quran font
function rich(text) {
  const f = document.createDocumentFragment();
  for (const part of String(text).split(/(\s*·\s*)/)) { if (AR.test(part)) f.append(el('span', 'ar', part)); else f.append(document.createTextNode(part)); }
  return f;
}

let cleanup = [];
let keyHandler = null;
const onCleanup = (fn) => cleanup.push(fn);

export function openTool(tool, ctx) {
  const stage = $('stage');
  closeTool();
  stage.hidden = false;
  document.body.style.overflow = 'hidden';
  $('stage-close').onclick = closeTool;
  $('stage-full').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else stage.requestFullscreen?.().catch(() => {}); };
  const onFs = () => { $('stage-full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; };
  document.addEventListener('fullscreenchange', onFs); onCleanup(() => document.removeEventListener('fullscreenchange', onFs));
  const esc = (e) => { if (e.key === 'Escape' && !document.fullscreenElement) closeTool(); else keyHandler?.(e); };
  document.addEventListener('keydown', esc); onCleanup(() => document.removeEventListener('keydown', esc));
  ({ quiz, repeat, letters, picker })[tool]?.(ctx);
}
function closeTool() {
  for (const fn of cleanup.splice(0)) { try { fn(); } catch {} }
  keyHandler = null;
  const stage = $('stage');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  stage.hidden = true; $('stage-body').replaceChildren();
  document.querySelectorAll('.confetti').forEach((c) => c.remove());
  document.body.style.overflow = '';
}
const body = () => $('stage-body');
const title = (t) => { $('stage-title').textContent = t; };
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = el('div', 'confetti'), colors = ['#0E6B4E', '#C9A24E', '#1F6FB2', '#B5462E', '#7A5BB0'];
  for (let i = 0; i < 90; i++) {
    const c = el('i');
    c.style.left = `${Math.random() * 100}%`; c.style.background = colors[i % colors.length];
    c.style.animationDuration = `${2.2 + Math.random() * 2}s`; c.style.animationDelay = `${Math.random() * .8}s`;
    box.append(c);
  }
  document.body.append(box); setTimeout(() => box.remove(), 5000);
}

// ── Class Quiz ───────────────────────────────────────────────
const TEAM_NAMES = ['Team Sabr', 'Team Shukr', 'Team Ihsan', 'Team Ikhlas'];
const TEAM_COLORS = ['#1F6FB2', '#B5462E', '#7A5BB0', '#0E7C66'];

function buildQuestions(all, level, topic, count) {
  const usable = all.filter((q) => levelOk(q.levels, level) && (topic === '' || q.topic === topic));
  const out = [];
  for (const q of usable) {
    if (q.kind === 'choice' && q.answer && q.wrong.length) out.push({ kind: 'choice', prompt: q.prompt, options: shuffle([q.answer, ...shuffle(q.wrong).slice(0, 3)]), answer: q.answer, explain: q.explain });
    else if (q.kind === 'pair' && q.answer) {
      const others = usable.filter((x) => x.kind === 'pair' && x.topic === q.topic && x.answer && x.answer !== q.answer).map((x) => x.answer);
      if (others.length >= 2) out.push({ kind: 'choice', prompt: `What does ${q.prompt} mean?`, options: shuffle([q.answer, ...shuffle(others).slice(0, 3)]), answer: q.answer, explain: q.explain });
    } else if (q.kind === 'order' && q.answer.includes('|')) {
      const steps = q.answer.split('|').map((s) => s.trim()).filter(Boolean);
      out.push({ kind: 'order', prompt: q.prompt || 'Put these in order', steps, shown: shuffle(steps), explain: q.explain });
    }
  }
  return shuffle(out).slice(0, count);
}

async function quiz(ctx) {
  title('Class Quiz');
  const level = levelNumber(ctx.data?.className);
  body().replaceChildren(el('p', 'big-msg', 'Loading questions…'));
  const r = await ctx.api.questions();
  if (!r.ok) { body().replaceChildren(el('p', 'big-msg', r.message)); return; }
  const all = r.questions ?? [];
  const forLevel = all.filter((q) => levelOk(q.levels, level));
  const topics = [...new Set(forLevel.map((q) => q.topic).filter(Boolean))].sort();

  // set up
  const box = el('div', 'st-setup');
  box.append(el('h2', null, 'Set up the quiz'));
  if (r.example) box.append(el('p', 'st-note', 'These are example questions. On taaleem.ca the quiz uses your school’s Question bank: only the rows a teacher approved, for this level.'));
  if (!forLevel.length) {
    box.append(el('p', 'st-note', `No approved questions for Level ${level} yet. In the admin sheet’s Question bank tab, set Approved to Yes for the rows you have checked, then open the quiz again.`));
    body().replaceChildren(box); return;
  }
  const row = el('div', 'st-row');
  const tl = el('label', null, 'Topic'), ts = el('select', 'field');
  ts.append(new Option(`Every topic (${forLevel.length} questions)`, ''));
  for (const t of topics) ts.append(new Option(`${t} (${forLevel.filter((q) => q.topic === t).length})`, t));
  tl.append(ts);
  const nl = el('label', null, 'Questions'), ns = el('select', 'field');
  for (const n of [5, 10, 15, 20]) ns.append(new Option(String(n), String(n)));
  ns.value = '10'; nl.append(ns);
  const ml = el('label', null, 'Timer'), ms = el('select', 'field');
  for (const [v, t] of [['20', '20 seconds'], ['30', '30 seconds'], ['45', '45 seconds'], ['0', 'No timer']]) ms.append(new Option(t, v));
  ms.value = '30'; ml.append(ms);
  const kl = el('label', null, 'Teams'), ks = el('select', 'field');
  for (const n of [2, 3, 4]) ks.append(new Option(String(n), String(n)));
  kl.append(ks);
  row.append(tl, nl, ml, kl);
  box.append(row);
  const names = el('div', 'st-row');
  const drawNames = () => {
    const old = [...names.querySelectorAll('input')].map((i) => i.value);
    names.replaceChildren();
    for (let i = 0; i < Number(ks.value); i++) { const l = el('label', null, `Team ${i + 1} name`), inp = el('input', 'field'); inp.value = old[i] ?? TEAM_NAMES[i]; inp.maxLength = 24; l.append(inp); names.append(l); }
  };
  ks.onchange = drawNames; drawNames();
  box.append(names);
  const go = btn('Start the quiz', 'sbtn big primary');
  const foot = el('div', 'st-foot'); foot.append(go);
  box.append(foot);
  body().replaceChildren(box);
  go.onclick = () => {
    const qs = buildQuestions(all, level, ts.value, Number(ns.value));
    if (!qs.length) { go.textContent = 'Not enough questions in this topic. Choose another.'; return; }
    const teams = [...names.querySelectorAll('input')].map((inp, i) => ({ name: inp.value.trim() || TEAM_NAMES[i], color: TEAM_COLORS[i], pts: 0 }));
    play(qs, teams, Number(ms.value));
  };
}

function play(qs, teams, secs) {
  let i = 0, timer = null, shown = false, awarded = new Set();
  const stop = () => { if (timer) cancelAnimationFrame(timer); timer = null; };
  onCleanup(stop);
  function draw() {
    stop(); shown = false; awarded = new Set();
    const q = qs[i], b = body();
    b.replaceChildren();
    const top = el('div', 'qz-top');
    const bar = el('div', 'qz-timer'), fill = el('i'); bar.append(fill);
    top.append(el('span', null, `Question ${i + 1} of ${qs.length}`), secs ? bar : el('span'), el('span', null, q.kind === 'order' ? 'Put in order' : 'Choose one'));
    b.append(top);
    const h = el('p', 'qz-q'); h.append(rich(q.prompt)); b.append(h);
    let opts;
    if (q.kind === 'order') {
      opts = el('ol', 'qz-order');
      for (const s of q.shown) { const li = el('li'); li.append(rich(s)); opts.append(li); }
    } else {
      opts = el('div', 'qz-opts');
      q.options.forEach((o, k) => { const d = el('div', 'qz-opt' + (o === q.answer ? ' right' : '')); d.append(el('span', 'k', 'ABCD'[k])); const t = el('span'); t.append(rich(o)); d.append(t); opts.append(d); });
    }
    b.append(opts);
    const ex = el('p', 'qz-explain'); b.append(ex);
    const ctrl = el('div', 'st-foot');
    const reveal = btn('Show the answer', 'sbtn big primary', show);
    const next = btn(i + 1 < qs.length ? 'Next question' : 'See the winners', 'sbtn big', () => { if (i + 1 < qs.length) { i++; draw(); } else finish(); });
    next.disabled = true;
    ctrl.append(reveal, next);
    b.append(ctrl, teamBar());
    function show() {
      if (shown) return;
      shown = true; stop(); fill.style.transform = 'scaleX(0)';
      if (q.kind === 'order') {
        opts.replaceChildren(); opts.classList.add('shown');
        for (const s of q.steps) { const li = el('li'); li.append(rich(s)); opts.append(li); }
      } else {
        opts.classList.add('shown');
        const right = opts.querySelector('.right'); if (right) right.append(el('span', 'tick', '✓'));
      }
      ex.textContent = q.explain || 'Which team had it right? Give them the point.';
      reveal.hidden = true; next.disabled = false; next.classList.add('primary'); next.focus();
    }
    keyHandler = (e) => {
      if (e.target.closest?.('input, select')) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!shown) show(); else next.click(); }
      if (/^[1-4]$/.test(e.key)) b.querySelectorAll('.team button')[Number(e.key) - 1]?.click();
    };
    if (secs) {
      const t0 = performance.now();
      const tick = (now) => {
        const left = Math.max(0, 1 - (now - t0) / (secs * 1000));
        fill.style.transform = `scaleX(${left})`;
        if (left <= 0) { show(); return; }
        timer = requestAnimationFrame(tick);
      };
      timer = requestAnimationFrame(tick);
    }
  }
  function teamBar() {
    const bar = el('div', 'teams');
    teams.forEach((t, k) => {
      const d = el('div', 'team'), sw = el('span', 'sw'), pts = el('span', 'pts', String(t.pts));
      sw.style.background = t.color;
      const plus = btn('+1', null, () => {
        if (awarded.has(k)) { awarded.delete(k); t.pts--; plus.setAttribute('aria-pressed', 'false'); plus.textContent = '+1'; }
        else { awarded.add(k); t.pts++; plus.setAttribute('aria-pressed', 'true'); plus.textContent = '✓ +1'; }
        pts.textContent = String(t.pts);
      });
      plus.setAttribute('aria-pressed', 'false'); plus.setAttribute('aria-label', `Give ${t.name} a point (key ${k + 1})`);
      d.append(sw, el('span', null, t.name), pts, plus);
      bar.append(d);
    });
    return bar;
  }
  function finish() {
    stop(); keyHandler = null;
    const b = body(), best = Math.max(...teams.map((t) => t.pts));
    const winners = teams.filter((t) => t.pts === best);
    b.replaceChildren();
    b.append(el('p', 'big-msg', best === 0 ? 'Well done, everyone!' : winners.length > 1 ? `A tie: ${winners.map((t) => t.name).join(' and ')}!` : `${winners[0].name} wins, masha’Allah!`));
    const pod = el('div', 'podium');
    const top = Math.max(1, best);
    for (const t of teams.slice().sort((a, c) => c.pts - a.pts)) {
      const d = el('div', t.pts === best && best > 0 ? 'win' : ''), bar = el('i', null, String(t.pts));
      bar.style.height = `${60 + Math.round((t.pts / top) * 220)}px`;
      d.append(bar, el('span', null, t.name));
      pod.append(d);
    }
    b.append(pod);
    const ctrl = el('div', 'st-foot');
    ctrl.append(btn('Play again with new questions', 'sbtn big primary', () => { teams.forEach((t) => { t.pts = 0; }); qs = shuffle(qs.map((q) => (q.kind === 'choice' ? { ...q, options: shuffle(q.options) } : { ...q, shown: shuffle(q.steps) }))); i = 0; draw(); }));
    b.append(ctrl);
    if (best > 0) confetti();
  }
  draw();
}

// ── Listen & Repeat ──────────────────────────────────────────
const SHORT = [1, 114, 113, 112, 111, 110, 109, 108, 107, 106, 105, 104, 103, 102, 101, 100, 99, 98, 97, 96, 95, 94, 93, 92, 91, 90, 89, 88, 87, 86, 85, 84, 83, 82, 81, 80, 79, 78, 67, 36, 18];

function repeat(ctx) {
  title('Listen & Repeat');
  const box = el('div', 'st-setup');
  box.append(el('h2', null, 'Choose the ayahs'));
  box.append(el('p', 'st-note', 'The reciter reads one ayah, then the class repeats it together while the screen says “Your turn”. Then the next ayah.'));
  const row = el('div', 'st-row');
  const sl = el('label', null, 'Surah'), ss = el('select', 'field');
  const byN = new Map(ctx.surahs.map((s) => [s.n, s]));
  const og1 = el('optgroup'); og1.label = 'Often taught in class';
  for (const n of SHORT) { const s = byN.get(n); if (s) og1.append(new Option(`${s.n}. ${s.en} · ${s.ar}`, String(s.n))); }
  const og2 = el('optgroup'); og2.label = 'Every surah';
  for (const s of ctx.surahs) og2.append(new Option(`${s.n}. ${s.en} · ${s.ar}`, String(s.n)));
  ss.append(og1, og2); sl.append(ss);
  const fl = el('label', null, 'From ayah'), fi = el('input', 'field'); fi.type = 'number'; fi.min = '1'; fl.append(fi);
  const tl = el('label', null, 'To ayah'), ti = el('input', 'field'); ti.type = 'number'; ti.min = '1'; tl.append(ti);
  const syncRange = () => { const s = byN.get(Number(ss.value)); fi.max = ti.max = String(s.ayahs); fi.value = '1'; ti.value = String(Math.min(s.ayahs, 10)); };
  ss.onchange = syncRange; ss.value = localStorage.getItem('qc-teach-surah') || '1'; syncRange();
  row.append(sl, fl, tl);
  const row2 = el('div', 'st-row');
  const rl = el('label', null, 'The class repeats each ayah'), rs = el('select', 'field');
  for (const [v, t] of [['1', 'Once'], ['2', 'Twice'], ['3', 'Three times']]) rs.append(new Option(t, v));
  rl.append(rs);
  const cl = el('label', null, 'Reciter'), cs = el('select', 'field');
  for (const r of ctx.reciters) cs.append(new Option(r.name, r.id));
  cs.value = ctx.reciter; cl.append(cs);
  const pl = el('label', null, 'Time to repeat'), ps = el('select', 'field');
  for (const [v, t] of [['1.2', 'Normal'], ['1.6', 'Slower (young children)'], ['1', 'Quicker']]) ps.append(new Option(t, v));
  pl.append(ps);
  row2.append(rl, cl, pl);
  box.append(row, row2);
  const foot = el('div', 'st-foot'), go = btn('Start', 'sbtn big primary');
  foot.append(go); box.append(foot);
  body().replaceChildren(box);
  go.onclick = async () => {
    const n = Number(ss.value), s = byN.get(n);
    let from = Math.max(1, Math.min(s.ayahs, Number(fi.value) || 1)), to = Math.max(from, Math.min(s.ayahs, Number(ti.value) || from));
    localStorage.setItem('qc-teach-surah', String(n));
    go.disabled = true; go.textContent = 'Loading…';
    try {
      const data = await getJson(`surah/${String(n).padStart(3, '0')}.json`);
      runRepeat({ surah: data, from, to, times: Number(rs.value), reciter: cs.value, pace: Number(ps.value) });
    } catch { go.disabled = false; go.textContent = 'Could not load the surah. Try again.'; }
  };
}

function runRepeat({ surah, from, to, times, reciter, pace }) {
  const audio = new Audio();
  audio.preload = 'auto';
  let a = from, round = 0, paused = false, wait = null, phase = 'listen', alive = true;
  onCleanup(() => { alive = false; audio.pause(); audio.src = ''; clearTimeout(wait); });
  const b = body();
  b.replaceChildren();
  const bism = el('p', 'rp-bism');
  if (surah.n !== 1 && surah.n !== 9 && from === 1 && surah.bismillah) bism.textContent = surah.bismillah;
  const ayah = el('p', 'rp-ayah'); ayah.lang = 'ar';
  const state = el('div', 'rp-state'), dot = el('span', 'rp-dot'), label = el('span');
  state.append(dot, label);
  const prog = el('p', 'rp-prog');
  const ctrl = el('div', 'st-foot');
  const prev = btn('Previous ayah', 'sbtn big', () => go(a - 1));
  const pp = btn('Pause', 'sbtn big primary', toggle);
  const again = btn('Hear it again', 'sbtn big', () => go(a));
  const next = btn('Next ayah', 'sbtn big', () => go(a + 1));
  ctrl.append(prev, pp, again, next);
  b.append(bism, ayah, state, prog, ctrl);
  const ayahOf = (k) => surah.ayahs.find((x) => x.a === k);
  function paint() {
    const x = ayahOf(a);
    ayah.replaceChildren(document.createTextNode(x.ar + ' '), el('span', 'num', `﴿${a.toLocaleString('ar-EG')}﴾`));
    prog.textContent = `${surah.en} · ayah ${a} of ${from}–${to}`;
    prev.disabled = a <= from; next.disabled = a >= to;
    if (a !== from || surah.n === 1) bism.textContent = '';
  }
  function setPhase(p, extra = '') {
    phase = p;
    state.className = 'rp-state ' + (p === 'you' ? 'you' : p === 'listen' ? 'listen' : '');
    label.textContent = p === 'listen' ? 'Listen' : p === 'you' ? `Your turn${extra}` : p === 'done' ? 'Masha’Allah! All done.' : 'Paused';
  }
  function listen() {
    if (!alive) return;
    round = 0; paint(); setPhase('listen');
    audio.src = audioUrl(reciter, surah.n, a);
    audio.play().catch(() => { setPhase('paused'); paused = true; pp.textContent = 'Play'; });
  }
  audio.onended = () => yourTurn();
  audio.onerror = () => { label.textContent = 'The recitation could not play. Check the internet, then press Hear it again.'; };
  function yourTurn() {
    if (!alive || paused) return;
    round++;
    setPhase('you', times > 1 ? ` (${round} of ${times})` : '');
    const ms = Math.max(3000, (audio.duration || 4) * 1000 * pace + 800);
    clearTimeout(wait);
    wait = setTimeout(() => {
      if (paused) return;
      if (round < times) { audio.currentTime = 0; setPhase('listen'); audio.play().catch(() => {}); return; }
      if (a < to) { a++; listen(); } else { setPhase('done'); confetti(); }
    }, ms);
  }
  function go(k) { if (k < from || k > to) return; clearTimeout(wait); audio.pause(); paused = false; pp.textContent = 'Pause'; a = k; listen(); }
  function toggle() {
    if (phase === 'done') { go(from); return; }
    paused = !paused;
    pp.textContent = paused ? 'Play' : 'Pause';
    if (paused) { clearTimeout(wait); audio.pause(); setPhase('paused'); }
    else if (phase === 'paused' || audio.ended || !audio.src) listen();
    else audio.play().catch(() => {});
  }
  keyHandler = (e) => {
    if (e.key === ' ') { e.preventDefault(); toggle(); }
    if (e.key === 'ArrowLeft') go(a + 1);     // right to left: the next ayah is to the left
    if (e.key === 'ArrowRight') go(a - 1);
  };
  listen();
}

// ── Letter Flash ─────────────────────────────────────────────
const HARAKAT = [['َ', 'a', 'fatḥah'], ['ِ', 'i', 'kasrah'], ['ُ', 'u', 'ḍammah']];

function letters() {
  title('Letter Flash');
  const box = el('div', 'st-setup');
  box.append(el('h2', null, 'Letter Flash'));
  box.append(el('p', 'st-note', 'Show a letter; the class says its name (or its sound). Then reveal it and hear it.'));
  const row = el('div', 'st-row');
  const ml = el('label', null, 'Show'), ms = el('select', 'field');
  for (const [v, t] of [['names', 'Letters (say the name)'], ['harakat', 'Letters with harakat (say the sound)']]) ms.append(new Option(t, v));
  ml.append(ms);
  const ol = el('label', null, 'Order'), os = el('select', 'field');
  for (const [v, t] of [['shuffle', 'Mixed up'], ['order', 'Alif to Ya']]) os.append(new Option(t, v));
  ol.append(os);
  const rl = el('label', null, 'Letters'), rs = el('select', 'field');
  for (const [v, t] of [['all', 'All 28'], ['1', 'Alif to Kha'], ['2', 'Dal to Dad'], ['3', 'Ta to Qaf'], ['4', 'Kaf to Ya'], ['look', 'Look-alikes (dots)']]) rs.append(new Option(t, v));
  rl.append(rs);
  row.append(ml, ol, rl);
  box.append(row);
  const foot = el('div', 'st-foot'), go = btn('Start', 'sbtn big primary');
  foot.append(go); box.append(foot);
  body().replaceChildren(box);
  go.onclick = () => {
    const pick = { all: [0, 28], 1: [0, 7], 2: [7, 15], 3: [15, 21], 4: [21, 28] }[rs.value];
    let set = rs.value === 'look' ? LETTERS.filter((l) => 'بتثنيجحخدذرزسشصضطظعغفق'.includes(l.letter)) : LETTERS.slice(...pick);
    const cards = [];
    for (const l of set) {
      if (ms.value === 'names') cards.push({ show: l.letter, say: l.latin, ar: l.name, file: l.file });
      else if (l.letter !== 'ا') for (const [h, v] of HARAKAT) cards.push({ show: l.letter + h, say: (l.sound === 'ʾ' ? '' : l.sound) + v, ar: '', file: '' , extra: `${l.latin} with ${HARAKAT.find((x) => x[0] === h)[2]}` });
    }
    flash(os.value === 'shuffle' ? shuffle(cards) : cards);
  };
}

function flash(cards) {
  let i = 0, open = false;
  const audio = new Audio();
  onCleanup(() => { audio.pause(); audio.src = ''; });
  const b = body();
  b.replaceChildren();
  const card = el('div', 'lf-card'), letter = el('div', 'lf-letter'), name = el('div', 'lf-name'), count = el('div', 'lf-count');
  letter.lang = 'ar'; letter.dir = 'rtl';
  card.append(letter, name, count);
  const ctrl = el('div', 'st-foot');
  const prev = btn('Back', 'sbtn big', () => go(i - 1));
  const rev = btn('Reveal', 'sbtn big primary', reveal);
  const hear = btn('Hear it', 'sbtn big', play);
  const next = btn('Next letter', 'sbtn big', () => go(i + 1));
  ctrl.append(prev, rev, hear, next);
  b.append(card, ctrl);
  function draw() {
    open = false;
    const c = cards[i];
    letter.textContent = c.show; name.replaceChildren(); count.textContent = `${i + 1} of ${cards.length}`;
    prev.disabled = i === 0; rev.hidden = false; hear.hidden = true;
    next.textContent = i + 1 < cards.length ? 'Next letter' : 'Start again';
    if (c.file) hasLetterRecording(`n-${c.file}`).then((ok) => { if (cards[i] === c) hear.hidden = !ok; });
  }
  function reveal() {
    if (open) return;
    open = true;
    const c = cards[i];
    name.append(document.createTextNode(c.say));
    if (c.ar) name.append(el('span', 'ar-text', c.ar));
    if (c.extra) { const sm = el('div', 'lf-count', c.extra); name.append(sm); }
    rev.hidden = true;
    play();
  }
  function play() { const c = cards[i]; if (!c.file) return; audio.src = letterAudioUrl(`n-${c.file}`); audio.play().catch(() => {}); }
  function go(k) { i = k >= cards.length ? 0 : Math.max(0, k); draw(); }
  keyHandler = (e) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!open) reveal(); else go(i + 1); }
    if (e.key === 'ArrowRight') go(i + 1);
    if (e.key === 'ArrowLeft') go(i - 1);
  };
  draw();
}

// ── Name Picker ──────────────────────────────────────────────
function picker(ctx) {
  title('Name Picker');
  const students = (ctx.data?.students ?? []).map((s) => ({ username: s.username, name: s.name, here: true, used: false }));
  const b = body();
  b.replaceChildren();
  if (!students.length) { b.append(el('p', 'big-msg', 'No students in this class yet.')); return; }
  const big = el('p', 'pk-name', 'Who is next?');
  const star = el('div', 'pk-star');
  const msg = el('p', 'rp-prog');
  const ctrl = el('div', 'st-foot');
  const spin = btn('Pick a name', 'sbtn big primary', roll);
  const reset = btn('Everyone again', 'sbtn big', () => { students.forEach((s) => { s.used = false; }); drawList(); msg.textContent = 'Everyone can be picked again.'; });
  ctrl.append(spin, reset);
  const list = el('div', 'pk-list');
  const hint = el('p', 'st-note', 'Tap a name below to mark someone absent today. Each student is picked once before anyone is picked again.');
  hint.style.textAlign = 'center';
  b.append(big, star, msg, ctrl, list, hint);
  let rolling = false, current = null;
  function drawList() {
    list.replaceChildren();
    for (const s of students) {
      const x = btn(s.name.split(' ')[0] + (students.filter((o) => o.name.split(' ')[0] === s.name.split(' ')[0]).length > 1 ? ' ' + (s.name.split(' ')[1] ?? '').charAt(0) + '.' : ''), s.used ? 'used' : '');
      x.setAttribute('aria-pressed', String(s.here));
      x.title = s.here ? `${s.name}: here (tap to mark absent)` : `${s.name}: absent (tap to mark here)`;
      x.onclick = () => { s.here = !s.here; drawList(); };
      list.append(x);
    }
  }
  function roll() {
    if (rolling) return;
    let pool = students.filter((s) => s.here && !s.used);
    if (!pool.length) { students.forEach((s) => { s.used = false; }); pool = students.filter((s) => s.here); }
    if (!pool.length) { msg.textContent = 'Everyone is marked absent.'; return; }
    rolling = true; star.replaceChildren(); msg.textContent = '';
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const here = students.filter((s) => s.here);
    let n = 0;
    const steps = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 18;
    big.className = 'pk-name rolling';
    const tick = () => {
      n++;
      if (n < steps) { big.textContent = here[Math.floor(Math.random() * here.length)].name.split(' ')[0]; setTimeout(tick, 50 + n * 9); return; }
      big.textContent = pick.name; big.className = 'pk-name done';
      pick.used = true; current = pick; rolling = false; drawList(); stars();
    };
    tick();
  }
  function stars() {
    star.replaceChildren();
    for (const why of ['Great answer', 'Beautiful recitation', 'Good try']) {
      const s = btn(`★ ${why}`, 'sbtn', async () => {
        s.disabled = true;
        const who = current;
        const r = await ctx.api.giveStars([{ username: who.username, stars: 1, why }]);
        msg.textContent = r.ok ? `A class star for ${who.name.split(' ')[0]}, masha’Allah!` : 'Star kept on this device; it will be sent when the connection is back.';
        if (r.ok && !r.example) ctx.onStars?.();
      });
      star.append(s);
    }
  }
  keyHandler = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); roll(); } };
  drawList();
}
