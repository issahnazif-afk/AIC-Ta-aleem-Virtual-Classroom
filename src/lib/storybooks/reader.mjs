// The story books' shelf and swipe-through reader (src/pages/storybooks/).
//   startStorybooks(root)   #/ the shelf · #/<story id> a story
// A story is one row of full-screen pages the child swipes (or taps the arrows, or uses the keys): the cover, every
// page (a big picture, one or two lines, read aloud with each word lit as it is said), "What did we learn?", two
// quick questions and the end page (the sources, for parents). Pictures: public/storybooks/<id>/<cover|p01..>.webp.
import { STORIES, SERIES, byId } from './books.mjs';
import { narrate, hush } from '../narration.mjs';
import { browserSay } from '../voice.mjs';
import { u } from '../url.mjs';

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
  return e;
};
const svg = (d, s = 26, w = 2.2) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  home: svg('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>'),
  shelf: svg('<path d="M4 5h4v14H4zM10 5h4v14h-4zM16 6l3.5-1 3 13.5-3.5 1z"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>', 30, 2.6),
  next: svg('<path d="M9 5l7 7-7 7"/>', 30, 2.6),
  sound: svg('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12"/>'),
  mute: svg('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
  play: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  star: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/></svg>',
};
const NARRATOR = { musa: 'Grandpa Musa', khadija: 'Grandma Khadija', issah: 'Ustadh Issah' };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const READ = 'storybooks-read', SOUND = 'storybooks-sound';

function picture(s, key) {
  const img = h('img', { src: u(`storybooks/${s.id}/${key}.webp`), alt: '', loading: key === 'cover' || key === 'p01' ? 'eager' : 'lazy', decoding: 'async' });
  const box = h('div', { class: 'sb-pic', style: `--c:${s.color}` }, img);
  img.addEventListener('error', () => { box.classList.add('none'); img.remove(); });
  return box;
}

// ── the shelf ──
function shelf(root) {
  document.title = "Story Books · Ta'aleem";
  const read = store.get(READ, {});
  root.replaceChildren(
    h('header', { class: 'sb-top' },
      h('a', { class: 'sb-round', href: u(''), title: 'Back to the classroom', 'aria-label': 'Back to the classroom', html: ICON.home }),
      h('div', { class: 'sb-title' }, h('b', {}, 'Story Books'), h('span', {}, 'True stories of the Prophet ﷺ, his Companions and the righteous'))),
    h('main', { class: 'sb-shelf' }, STORIES.map((s) => h('a', { class: 'sb-book', href: `#/${s.id}`, style: `--c:${s.color}` },
      picture(s, 'cover'),
      h('div', { class: 'sb-book-b' },
        h('small', {}, SERIES[s.series]),
        h('b', {}, s.title),
        h('span', { class: 'sb-meta' }, h('span', {}, `Ages ${s.ages}`), read[s.id] ? h('em', { html: ICON.star + ' Read' }) : null, s.status === 'review' ? h('i', {}, 'In review') : null))))));
}

// ── a story ──
function story(root, s) {
  document.title = `${s.title} · Story Books · Ta'aleem`;
  let sound = store.get(SOUND, true), at = 0, turn = 0;
  const pages = [];
  // read lines one after another, lighting each word; a newer page (or a tap) stops the older reading
  const say = (lines, words) => {
    hush(); const mine = ++turn;
    if (!sound || !lines.length) return;
    const step = (i) => { if (turn !== mine || i >= lines.length) return; narrate(lines[i], { voice: 'story', words: words[i] ?? [], onEnd: () => step(i + 1) }); };
    step(0);
  };
  const wordsOf = (line) => line.split(/(\s+)/).filter(Boolean).map((w) => (/^\s+$/.test(w) ? document.createTextNode(w) : h('span', { class: 'w' }, w)));
  const spans = (nodes) => nodes.filter((x) => x.nodeType === 1);

  pages.push({ el: h('section', { class: 'sb-page cover' }, picture(s, 'cover'),
    h('div', { class: 'sb-card' },
      h('small', {}, SERIES[s.series]),
      h('h1', {}, s.title),
      h('p', { class: 'sb-ar', lang: 'ar', dir: 'rtl' }, s.ar),
      h('p', { class: 'sb-by' }, `Told by ${NARRATOR[s.narrator]}`),
      h('button', { type: 'button', class: 'sb-go', onclick: () => go(1), html: ICON.play + ' Start' }))),
    lines: [s.title], words: [] });

  s.pages.forEach((p, i) => {
    const key = `p${String(i + 1).padStart(2, '0')}`;
    const lines = [], words = [];
    const lineEls = p.text.map((t) => { const n = wordsOf(t); lines.push(t); words.push(spans(n)); return h('p', { class: 'sb-line' }, n); });
    let arBox = null;
    if (p.ar) {
      const en = p.en ? wordsOf(p.en) : null;
      if (en) { lines.push(p.en); words.push(spans(en)); }
      arBox = h('div', { class: 'sb-hadith' },
        h('button', { type: 'button', class: 'sb-ar big', lang: 'ar', dir: 'rtl', title: 'Hear it in Arabic', onclick: () => { hush(); browserSay(p.ar); } }, p.ar),
        en ? h('p', { class: 'sb-en' }, en) : null);
    }
    pages.push({ el: h('section', { class: 'sb-page' }, picture(s, key),
      h('div', { class: 'sb-card' }, lineEls, arBox,
        h('button', { type: 'button', class: 'sb-again', title: 'Read it to me', 'aria-label': 'Read it to me', onclick: () => { const was = sound; sound = true; say(lines, words); sound = was; }, html: ICON.sound }))),
      lines, words });
  });

  pages.push({ el: h('section', { class: 'sb-page plain' }, h('div', { class: 'sb-card wide' },
    h('h2', {}, 'What did we learn?'),
    h('ol', { class: 'sb-learn' }, s.learn.map((t) => h('li', {}, t))))),
    lines: ['What did we learn?', ...s.learn], words: [] });

  const read = store.get(READ, {});
  let right = 0;
  const quiz = h('div', { class: 'sb-quiz' }, s.quiz.map((q, qi) => {
    const opts = [q.a, ...q.wrong].sort(() => Math.random() - 0.5);
    const row = h('div', { class: 'sb-q' }, h('p', {}, `${qi + 1}. ${q.q}`));
    row.append(h('div', { class: 'sb-opts' }, opts.map((o) => h('button', { type: 'button', onclick: (e) => {
      if (row.dataset.done) return;
      const ok = o === q.a; e.currentTarget.classList.add(ok ? 'ok' : 'no');
      if (ok) { row.dataset.done = '1'; if (++right === s.quiz.length) { read[s.id] = (read[s.id] ?? 0) + 1; store.set(READ, read); } }
      if (sound) { hush(); turn++; narrate(ok ? 'Masha’Allah!' : 'Try again!', { voice: 'story' }); }
    } }, o))));
    return row;
  }));
  pages.push({ el: h('section', { class: 'sb-page plain' }, h('div', { class: 'sb-card wide' }, h('h2', {}, 'Quick questions'), quiz)), lines: [], words: [] });

  pages.push({ el: h('section', { class: 'sb-page plain' }, h('div', { class: 'sb-card wide end' },
    h('div', { class: 'sb-star', html: ICON.star }),
    h('h2', {}, 'The End'),
    h('p', {}, 'Well done for reading!'),
    h('div', { class: 'sb-row' },
      h('button', { type: 'button', class: 'sb-go', onclick: () => go(0) }, 'Read again'),
      h('a', { class: 'sb-go ghost', href: '#/' }, 'More stories')),
    h('details', { class: 'sb-src' }, h('summary', {}, 'For parents and teachers: where this story comes from'), h('ul', {}, s.sources.map((t) => h('li', {}, t)))))),
    lines: ['The End. Well done for reading!'], words: [] });

  // the swipe track: native scroll snapping, so a finger swipe feels like a phone's photo album
  const track = h('div', { class: 'sb-track', tabindex: '0', 'aria-label': s.title }, pages.map((p) => p.el));
  const dots = h('div', { class: 'sb-dots', 'aria-hidden': 'true' }, pages.map(() => h('i', {})));
  const prev = h('button', { type: 'button', class: 'sb-arrow l', 'aria-label': 'Back', onclick: () => go(at - 1), html: ICON.back });
  const next = h('button', { type: 'button', class: 'sb-arrow r', 'aria-label': 'Next page', onclick: () => go(at + 1), html: ICON.next });
  const soundBtn = h('button', { type: 'button', class: 'sb-round', title: 'Reading aloud on or off', 'aria-label': 'Reading aloud on or off', onclick: () => { sound = !sound; store.set(SOUND, sound); soundBtn.innerHTML = ICON[sound ? 'sound' : 'mute']; sound ? arrive() : (hush(), turn++); }, html: ICON[sound ? 'sound' : 'mute'] });
  root.replaceChildren(
    h('header', { class: 'sb-top over' },
      h('a', { class: 'sb-round', href: '#/', title: 'All the stories', 'aria-label': 'All the stories', html: ICON.shelf }),
      h('div', { class: 'sb-title small' }, h('b', {}, s.title)), soundBtn),
    track, prev, next, dots);
  function go(i) { i = Math.max(0, Math.min(pages.length - 1, i)); track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' }); }
  function arrive() {
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i === at));
    prev.disabled = at === 0; next.disabled = at === pages.length - 1;
    say(pages[at].lines, pages[at].words);
  }
  let timer = 0;
  track.addEventListener('scroll', () => { clearTimeout(timer); timer = setTimeout(() => { const i = Math.round(track.scrollLeft / track.clientWidth); if (i !== at) { at = i; arrive(); } }, 120); }, { passive: true });
  const onKey = (e) => { if (e.key === 'ArrowRight') go(at + 1); else if (e.key === 'ArrowLeft') go(at - 1); };
  const onResize = () => track.scrollTo({ left: at * track.clientWidth });
  addEventListener('keydown', onKey); addEventListener('resize', onResize);
  arrive();
  return () => { removeEventListener('keydown', onKey); removeEventListener('resize', onResize); turn++; hush(); };
}

export function startStorybooks(root) {
  let stop = () => {};
  const route = () => {
    stop(); stop = () => {}; hush();
    const s = byId(location.hash.replace(/^#\/?/, ''));
    if (s) { root.className = 'sb reading'; stop = story(root, s); } else { root.className = 'sb'; shelf(root); }
    scrollTo(0, 0);
  };
  addEventListener('hashchange', route);
  route();
}
