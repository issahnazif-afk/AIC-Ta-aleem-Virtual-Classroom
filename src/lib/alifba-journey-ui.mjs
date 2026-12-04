// The lesson page as a journey (alifba-journey.mjs): the step bar, the Learn slides with the Sheikh, and the games.
// The Practise step is the lesson's board, which the page itself draws; Read opens the Sheikh's class.
//   const j = createJourney({ steps, learn, play, read, practiceEls, progress, onStep, onPlay, onRead, save, reciter })
//   j.open(n)           show lesson n at its first step not yet done
//   j.go(step)          'learn' | 'practice' | 'play' | 'read'
import { stepsFor, stepsDone, journey, learnSlides, gamesFor, FUN } from './alifba-journey.mjs';
import { GAMES, LESSONS } from './lessons.mjs';
import { sheikhAvatar } from './sheikh-avatar.mjs';
import { narrate, hush } from './narration.mjs';
import { spk } from './sheikh-chat.mjs';
import { hear } from './fun-games.mjs';
import { stopSound } from './voice.mjs';
import { hasClass } from './alif-class/content.mjs';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const ar = (tag, cls, text) => { const e = el(tag, cls, text); e.lang = 'ar'; e.dir = 'rtl'; return e; };

// small pictures for the game cards, in the page's own colours
const ICONS = {
  lanterns: '<path d="M24 6v4M18 10h12l3 6v16l-3 6H18l-3-6V16z" fill="var(--jr-gold)"/><path d="M20 18h8v12h-8z" fill="#FFF3C9"/>',
  rain: '<path d="M24 6c6 9 10 14 10 20a10 10 0 0 1-20 0c0-6 4-11 10-20z" fill="#4E8FD6"/>',
  mosaic: '<path d="M24 4l6 12 14 2-10 9 3 14-13-7-13 7 3-14L4 18l14-2z" fill="var(--jr-gold)"/>',
  baskets: '<path d="M6 18h36l-5 22H11z" fill="#A9773A"/><path d="M6 18h36" stroke="#6E5420" stroke-width="3"/>',
  pearls: '<g fill="#E8E2D2" stroke="#B9A77A"><circle cx="10" cy="24" r="5"/><circle cx="22" cy="20" r="5"/><circle cx="34" cy="24" r="5"/></g>',
  surahs: '<path d="M8 10h14a4 4 0 0 1 4 4v24a4 4 0 0 0-4-4H8zM40 10H26v28a4 4 0 0 1 4-4h10z" fill="var(--accent)"/>',
  balloon: '<ellipse cx="24" cy="18" rx="11" ry="13" fill="#E0565B"/><path d="M24 31l-2 3h4zM24 34c-2 4 2 6 0 10" stroke="#888" fill="none" stroke-width="1.5"/>',
  cards: '<rect x="6" y="10" width="16" height="22" rx="3" fill="var(--accent)" transform="rotate(-8 14 21)"/><rect x="24" y="12" width="16" height="22" rx="3" fill="var(--jr-gold)" transform="rotate(8 32 23)"/>',
  pen: '<path d="M34 6l8 8-22 22-10 2 2-10z" fill="var(--accent)"/><path d="M8 40c6-2 10 2 16-1" stroke="var(--jr-gold)" stroke-width="3" fill="none" stroke-linecap="round"/>',
  dots: '<path d="M8 26c0 8 32 8 32 0" stroke="var(--accent)" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="18" cy="14" r="4" fill="var(--jr-gold)"/><circle cx="30" cy="14" r="4" fill="var(--jr-gold)"/>',
  path: '<g fill="var(--jr-gold)"><circle cx="10" cy="36" r="5"/><circle cx="22" cy="26" r="5"/><circle cx="34" cy="18" r="5"/></g><path d="M10 36L22 26 34 18" stroke="var(--accent)" stroke-dasharray="3 3"/>',
  sign: '<rect x="10" y="18" width="28" height="22" rx="5" fill="var(--accent)"/><path d="M16 10l16-4" stroke="var(--jr-gold)" stroke-width="4" stroke-linecap="round"/>',
  blocks: '<rect x="4" y="22" width="12" height="14" rx="3" fill="#4E8FD6"/><rect x="18" y="22" width="12" height="14" rx="3" fill="var(--jr-gold)"/><rect x="32" y="22" width="12" height="14" rx="3" fill="var(--accent)"/>',
  garden: '<path d="M8 40h32" stroke="#6E9A4A" stroke-width="3" stroke-linecap="round"/><path d="M12 40V24l12-10 12 10v16z" fill="var(--jr-gold)"/><path d="M21 40v-9h6v9z" fill="#8A5A2B"/><path d="M34 14c4-6 10-4 10-4s0 7-7 9" fill="#5FA548"/>',
  stretch: '<g fill="var(--jr-gold)"><rect x="6" y="20" width="6" height="12" rx="2"/><rect x="16" y="16" width="6" height="16" rx="2"/><rect x="26" y="12" width="6" height="20" rx="2"/><rect x="36" y="8" width="6" height="24" rx="2" opacity=".4"/></g>',
};
const iconOf = (k) => FUN[k]?.icon ?? ({ lanterns: 'lanterns', rain: 'rain', mosaic: 'mosaic', baskets: 'baskets', pearls: 'pearls', surahs: 'surahs' })[k];
const svg = (k) => `<svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true">${ICONS[iconOf(k)] ?? ''}</svg>`;

export function createJourney({ steps, learn, play, read, practiceEls, progress: getProgress, onStep = () => {}, onPlay = () => {}, onRead = () => {}, save = () => {}, reciter = () => '' }) {
  let n = 1, step = 'learn', slides = [], at = 0, talk = 0;

  // ── the step bar ──
  function bar() {
    const d = stepsDone(getProgress(), n);
    steps.replaceChildren(...stepsFor(n).map((s, i) => {
      const b = el('button', 'jr-step' + (s.key === step ? ' on' : '') + (d[s.key] ? ' done' : ''));
      b.type = 'button'; b.setAttribute('aria-current', s.key === step ? 'step' : 'false');
      b.append(el('span', 'jr-num', d[s.key] ? '★' : String(i + 1)), el('span', 'jr-name', s.name));
      b.addEventListener('click', () => go(s.key));
      return b;
    }));
  }

  // ── Learn: the slides ──
  const av = sheikhAvatar();
  const bubble = el('p', 'jr-bubble');
  const card = el('div', 'jr-card');
  const prev = el('button', 'btn', '‹ Back'), next = el('button', 'btn btn-primary', 'Next ›'), hearB = el('button', 'btn jr-hear', 'Hear the Sheikh');
  [prev, next, hearB].forEach((b) => (b.type = 'button'));
  const count = el('span', 'jr-count');
  const dots = el('div', 'jr-dots');
  const nav = el('div', 'jr-nav'); nav.append(prev, count, hearB, next);
  const sheikhBox = el('div', 'jr-sheikh'); sheikhBox.append(av, bubble);
  learn.replaceChildren(sheikhBox, card, nav, dots);
  prev.addEventListener('click', () => show(at - 1));
  next.addEventListener('click', () => (at < slides.length - 1 ? show(at + 1) : go('practice')));
  hearB.addEventListener('click', () => sayIt(slides[at], true));

  function talking(on) { av.dataset.state = on ? 'speaking' : 'idle'; }
  async function sayIt(s, again) {
    const my = ++talk;
    stopSound(); hush();
    if (s.say && (again || !s.hear)) {
      talking(true);
      await new Promise((res) => { let done = false; const fin = () => { if (!done) { done = true; res(); } }; narrate(spk(s.say), { voice: 'sheikh', onEnd: fin }); setTimeout(fin, 3000 + s.say.length * 85); });
      if (my !== talk) return;
    }
    if (s.hear) { talking(true); await hear(s.hear, reciter()); }
    if (my === talk) talking(false);
  }
  const tapItem = (x) => { const b = el('button', 'jr-item'); b.type = 'button'; b.append(ar('span', 'jr-item-ar', x.ar)); if (x.sub) b.append(el('span', 'jr-item-sub', x.sub)); b.addEventListener('click', () => { stopSound(); hush(); hear(x.hear, reciter()); }); return b; };
  function draw(s) {
    card.replaceChildren(); card.dataset.kind = s.kind;
    card.append(el('p', 'jr-title', s.title));
    if (s.kind === 'intro' || s.kind === 'big' || s.kind === 'end') {
      if (s.ar) card.append(ar('p', 'jr-big', s.ar));
      if (s.latin) card.append(el('p', 'jr-latin', s.latin));
    } else if (s.kind === 'letter') {
      card.append(ar('p', 'jr-big', s.ar), ar('p', 'jr-triple', s.triple), ar('p', 'jr-name-ar', s.sub));
    } else if (s.kind === 'forms') {
      const row = el('div', 'jr-forms'); row.dir = 'rtl';
      for (const [k, f] of s.forms) { const c = el('div', 'jr-form'); c.append(ar('span', 'jr-form-ar', f), el('small', null, k)); row.append(c); }
      card.append(ar('p', 'jr-mid', s.ar), row);
    } else if (s.kind === 'grid' || s.kind === 'examples') {
      const g = el('div', 'jr-grid' + (s.kind === 'examples' ? ' ex' : '')); g.dir = 'rtl';
      g.append(...s.items.map(tapItem));
      card.append(g);
    } else if (s.kind === 'table') {
      const t = el('div', 'jr-table'); t.style.setProperty('--cols', s.table.cols.length + 1);
      t.append(el('b', null, ''), ...s.table.cols.map((c) => el('b', null, c)));
      for (const r of s.table.rows) t.append(el('span', 'jr-th', r[0]), ...r.slice(1).map((v) => el('span', null, v)));
      card.append(t);
    } else if (s.kind === 'stop') {
      const r = el('div', 'jr-stop'); r.dir = 'rtl';
      r.append(ar('span', 'jr-stop-w', s.written), el('span', 'jr-arrow', '←'), ar('span', 'jr-stop-s', s.stop));
      card.append(el('p', 'jr-cap', 'Written  →  when you stop'), r, el('p', 'jr-latin', s.latin));
    } else if (s.kind === 'dua') {
      const box = el('div', 'jr-dua'); box.dir = 'rtl'; box.lang = 'ar';
      s.lines.forEach((l) => box.append(el('p', null, l)));
      card.append(box);
    } else if (s.kind === 'note') {
      card.append(el('p', 'jr-note', s.text));
    } else if (s.kind === 'surahs') {
      card.append(el('p', 'jr-note', 'Choose a surah in the next step, listen to the Sheikh, then recite it to him.'));
    }
  }
  function show(i) {
    at = Math.max(0, Math.min(slides.length - 1, i));
    const s = slides[at];
    draw(s);
    bubble.textContent = s.say ?? s.text ?? (s.kind === 'letter' ? `${s.latin}. Listen, and say it after me.` : s.kind === 'examples' ? 'Tap each one to hear it.' : s.kind === 'grid' ? 'Tap each one to hear it.' : '');
    bubble.hidden = !bubble.textContent;
    count.textContent = `${at + 1} / ${slides.length}`;
    prev.disabled = at === 0;
    next.textContent = at === slides.length - 1 ? 'Practise ›' : 'Next ›';
    hearB.hidden = !s.say && !s.hear;
    dots.replaceChildren(...slides.map((_, k) => { const d = el('i', k === at ? 'on' : k < at ? 'seen' : ''); return d; }));
    const j = journey(getProgress(), n);
    j.seen = Math.max(j.seen ?? 0, at + 1);
    if (at === slides.length - 1 && !j.learn) { j.learn = true; save(); bar(); }
    sayIt(s, false);
  }

  // ── Play: the games ──
  function drawPlay() {
    const j = journey(getProgress(), n);
    play.replaceChildren(el('p', 'jr-lead', 'Choose a game. Get 80% right the first time to earn the Play star.'));
    const grid = el('div', 'jr-games');
    for (const k of gamesFor(n)) {
      const info = FUN[k] ?? GAMES[k];
      const c = el('button', 'jr-game'); c.type = 'button'; c.dataset.game = k;
      const pic = el('span', 'jr-game-pic'); pic.innerHTML = svg(k);
      const best = j.games[k] ?? (k === LESSONS[n - 1].game && n !== 1 ? getProgress().lessons?.[n]?.best : undefined);
      c.append(pic, el('b', null, info.name), el('span', 'jr-game-text', info.text), el('span', 'jr-game-best', best != null ? `Best ${best}%${best >= 80 ? ' ★' : ''}` : FUN[k] ? 'New' : 'Not played yet'));
      if (FUN[k]) c.classList.add('new');
      c.addEventListener('click', () => onPlay(k));
      grid.append(c);
    }
    play.append(grid);
  }

  // ── Read ──
  function drawRead() {
    read.replaceChildren();
    const box = el('div', 'jr-read');
    const a2 = sheikhAvatar(); a2.dataset.state = 'listening';
    const txt = el('div');
    txt.append(el('h2', null, 'Read to the Sheikh'),
      el('p', null, 'The Sheikh listens to you read, follows every letter and helps you when something is not right.'));
    const ul = el('ul', 'jr-modes');
    for (const [t, d] of [['Teach me', 'He reads, then you read after him.'], ['Sheikh corrects', 'You read; he stops you and shows you if something is not right.'], ['Free reading', 'Read the whole page. He tells you how you did and makes a plan with you.']]) { const li = el('li'); li.append(el('b', null, t), el('span', null, d)); ul.append(li); }
    const go1 = el('button', 'btn btn-primary big', 'Open the class'); go1.type = 'button';
    go1.addEventListener('click', () => onRead());
    txt.append(ul, go1, el('p', 'muted small', 'Your voice stays on this device: it is never sent anywhere.'));
    box.append(a2, txt);
    read.append(box);
  }

  function go(s) {
    if (!stepsFor(n).some((x) => x.key === s)) s = 'practice';
    if (s === 'read' && n === 18) s = 'practice';
    step = s; talk++; stopSound(); hush(); talking(false);
    learn.hidden = s !== 'learn'; play.hidden = s !== 'play'; read.hidden = s !== 'read';
    practiceEls.forEach((e) => (e.hidden = s !== 'practice'));
    bar();
    if (s === 'learn') show(Math.min(at, slides.length - 1));
    if (s === 'play') drawPlay();
    if (s === 'read') drawRead();
    onStep(s);
  }
  function open(num, s) {
    n = num; slides = learnSlides(n); at = 0;
    const d = stepsDone(getProgress(), n);
    const first = stepsFor(n).find((x) => !d[x.key])?.key ?? 'play';
    go(s ?? first);
  }
  return { open, go, get step() { return step; }, stop: () => { talk++; hush(); stopSound(); talking(false); }, refresh: () => { bar(); if (step === 'play') drawPlay(); } };
}
export { hasClass };
