// Builds a mushaf page in the browser from the QUL line layout (604 pages × 15 lines),
// so every line breaks exactly where it does in the printed Madani mushaf.
import { tokenize, qpc } from './recite.mjs';
import { classicFit, flexLineWidth } from './mushaf-fit.mjs';
import { qpcFor, qpcLines, qpcGlyph, qpcSpan, qpcPaper, qpcPalette } from './qpc.mjs';

const AR = '٠١٢٣٤٥٦٧٨٩';
export const arNum = (n) => String(n).replace(/\d/g, (d) => AR[d]);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// opts: { getJson, pad, items: Map("s:a" → item), wordSpan(word) → span, markerSpan(item, ayah) → span,
//         script: 'plain' | 'tajweed', riwayah: 'hafs' | 'warsh' | … }
// Hafs pages follow the printed lines exactly. Other riwayat have their own wording, so their ayahs
// are shown as flowing text on the same pages, in the riwayah's own KFGQPC font.
// Items are the ayahs being recited (key "s:0" is a Bismillah). Everything else on the page is shown as "out".
export async function buildPaper(p, opts) {
  const { getJson, pad, items = new Map(), wordSpan, markerSpan, script = 'plain', riwayah = 'hafs' } = opts;
  const layout = await getJson(`layout/${pad(p)}.json`);
  // the printed calligraphy (src/lib/qpc.mjs): each word drawn by the page's own font; tajweed colours by its V4 font
  const flowing = riwayah !== 'hafs' || opts.layout === 'flow';
  const Q = await qpcFor(p, { tajweed: script === 'tajweed', riwayah, next: flowing });
  const nums = new Set();
  for (const l of layout.lines) { if (l.t === 'a') for (const w of l.w) nums.add(w[0]); else nums.add(l.s); }
  const suras = new Map();
  await Promise.all([...nums].map(async (s) => suras.set(s, await getJson(`surah/${pad(s)}.json`))));
  // tajweed colours, one HTML snippet per word (built from Quran Foundation data)
  const tj = new Map();
  if (script === 'tajweed' && !Q) {
    await Promise.all([...nums].map(async (s) => { try { tj.set(s, await getJson(`tajweed/${pad(s)}.json`)); } catch {} }));
  }
  const paint = (span, s, a, wi, g) => {
    span.dataset.k = `${s}:${a}`;
    const h = tj.get(s)?.[a]?.[wi];
    if (Q) return qpcSpan(span, Q, g);
    if (h) { span.innerHTML = h; span.classList.add('tj'); }
    return span;
  };
  const toks = new Map();
  const outWords = (s, a) => {
    const k = `${s}:${a}`;
    if (!toks.has(k)) toks.set(k, tokenize(suras.get(s).ayahs[a - 1].ar, k));
    return toks.get(k);
  };

  // a flowing page: other riwayat, or large text (layout: 'flow'), where the 15 printed lines would be too small
  if (riwayah !== 'hafs' || opts.layout === 'flow') return buildFlowPaper(p, layout, suras, { ...opts, Q });
  const paper = el('article', 'paper mp');
  paper.lang = 'ar'; paper.dir = 'rtl';
  paper.setAttribute('aria-label', `Mushaf page ${p}`);
  const onPage = [...new Set(layout.lines.filter((l) => l.t === 'a').flatMap((l) => l.w.map((w) => w[0])))];
  const head = el('div', 'mp-head');
  head.append(el('span', null, onPage.map((s) => suras.get(s).ar).join(' · ')), el('span', null, `الجزء ${arNum(layout.juz)}`));
  const box = el('div', 'mp-lines');

  for (const l of qpcLines(layout.lines, Q)) {
    if (l.t === 's') { box.append(el('div', 'mp-line mp-banner', `سورة ${suras.get(l.s).ar}`)); continue; }
    if (l.t === 'b') {
      const line = el('div', 'mp-line mp-bism c');
      const bItem = items.get(`${l.s}:0`);
      if (bItem && wordSpan) bItem.words.forEach((w, i) => { if (i) line.append(' '); line.append(wordSpan(w)); });
      else line.append(el('span', items.size && !items.has(`${l.s}:1`) ? 'out' : '', qpc(suras.get(l.s).bismillah ?? '')));
      box.append(line);
      continue;
    }
    const line = el('div', 'mp-line' + (l.c ? ' c' : ''));
    l.w.forEach(([s, a, wi, g], k) => {
      if (k) line.append(' ');
      const it = items.get(`${s}:${a}`);
      if (wi === -1) {
        const mk = it && markerSpan ? markerSpan(it, a) : el('span', 'mk' + (items.size ? ' out' : ''), `﴿${arNum(a)}﴾`);
        mk.dataset.k = `${s}:${a}`;
        qpcSpan(mk, Q, g);
        line.append(mk);
      }
      else if (it && wordSpan) line.append(paint(wordSpan(it.words[wi]), s, a, wi, g));
      else line.append(paint(el('span', items.size ? 'out' : '', outWords(s, a)[wi].display), s, a, wi, g));
    });
    box.append(line);
  }
  paper.append(head, box, el('div', 'mp-folio', arNum(p)));
  return qpcPaper(paper, Q);
}

async function buildFlowPaper(p, layout, suras, { getJson, pad, items = new Map(), wordSpan, markerSpan, riwayah = 'hafs', Q = null }) {
  const lays = new Map([[p, layout]]);
  if (Q?.pages[1]) lays.set(p + 1, await getJson(`layout/${pad(p + 1)}.json`));
  const glyph = (span, s, a, wi) => { if (!Q) return span; const gx = qpcGlyph(Q, lays, s, a, wi); return gx ? qpcSpan(span, Q, gx.g, gx.x) : span; };
  const rw = new Map();
  let fatiha;
  if (riwayah === 'hafs') {        // the Hafs text is already loaded with the surahs
    for (const [s, sura] of suras) rw.set(s, Object.fromEntries(sura.ayahs.map((x) => [x.a, x.ar])));
    fatiha = { 1: [...suras.values()][0]?.bismillah ?? 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ' };
  } else {
    await Promise.all([...suras.keys()].map(async (s) => rw.set(s, await getJson(`riwayah/${riwayah}/${pad(s)}.json`))));
    fatiha = await getJson(`riwayah/${riwayah}/001.json`);
  }
  const paper = el('article', 'paper mp mp-flowpage');
  paper.lang = 'ar'; paper.dir = 'rtl';
  paper.setAttribute('aria-label', `Mushaf page ${p}`);
  const onPage = [...new Set(layout.lines.filter((l) => l.t === 'a').flatMap((l) => l.w.map((w) => w[0])))];
  const head = el('div', 'mp-head');
  head.append(el('span', null, onPage.map((s) => suras.get(s).ar).join(' · ')), el('span', null, `الجزء ${arNum(layout.juz)}`));
  const box = el('div', 'mp-lines');
  let flow = null;
  const seen = new Set();
  for (const l of layout.lines) {
    if (l.t === 's') { const b = el('div', 'mp-line mp-banner', `سورة ${suras.get(l.s).ar}`); b.dataset.s = l.s; box.append(b); flow = null; continue; }
    if (l.t === 'b') {
      const line = el('div', 'mp-line mp-bism c rw');
      line.dataset.s = l.s;
      const bItem = items.get(`${l.s}:0`);
      if (bItem && wordSpan) bItem.words.forEach((w, i) => { if (i) line.append(' '); line.append(wordSpan(w)); });
      else line.append(el('span', items.size && !items.has(`${l.s}:1`) ? 'out' : '', fatiha['1'] ?? ''));
      box.append(line);
      flow = null;
      continue;
    }
    for (const [s, a, wi] of l.w) {
      if (wi !== 0 || seen.has(`${s}:${a}`)) continue;   // each ayah is drawn on the page where it starts
      seen.add(`${s}:${a}`);
      if (!flow) { flow = el('div', 'mp-flow rw'); box.append(flow); }
      const group = flow;
      flow = el('span', 'mp-ay' + (items.size && !items.has(`${s}:${a}`) ? ' out-ay' : ''));
      flow.dataset.k = `${s}:${a}`;
      group.append(flow);
      const it = items.get(`${s}:${a}`);
      if (it && wordSpan) it.words.forEach((w, wi) => { const sp = glyph(wordSpan(w), s, a, wi); sp.dataset.k = `${s}:${a}`; flow.append(sp, ' '); });
      else tokenize(rw.get(s)?.[a] ?? '', `${s}:${a}`, { raw: true }).forEach((w, wi) => { const sp = glyph(el('span', items.size ? 'out' : '', w.display), s, a, wi); sp.dataset.k = `${s}:${a}`; flow.append(sp, ' '); });
      const mk = it && markerSpan ? markerSpan(it, a) : el('span', 'mk' + (items.size ? ' out' : ''), `﴿${arNum(a)}﴾`);
      mk.dataset.k = `${s}:${a}`;
      glyph(mk, s, a, -1);
      flow.append(mk, ' ');
      flow = group;
    }
  }
  paper.append(head, box, el('div', 'mp-folio', arNum(p)));
  return qpcPaper(paper, Q);
}

// Madani Classic: a font that finishes loading after the fit (the ayah markers' glyphs) can widen a line past the
// frame, most of all on a phone, where the page is as wide as the screen. Look again once the fonts are in, and
// shortly after, and fit once more if any word sits outside the page. (A right-to-left flex line overflows to the
// left, which scrollWidth does not count, so the words themselves are measured.)
const lineOut = (box) => {
  const br = box.getBoundingClientRect();
  for (const l of box.querySelectorAll('.mp-line')) {
    for (const c of l.children) { const r = c.getBoundingClientRect(); if (r.width && (r.left < br.left - 1 || r.right > br.right + 1)) return true; }
  }
  return false;
};
function refitLate(paper, box) {
  const again = () => { if (paper.isConnected && lineOut(box)) classicFit(paper, box, { natural: flexLineWidth }); };
  document.fonts?.ready.then(again, () => {});
  setTimeout(again, 400);
  setTimeout(again, 1500);
}

// Choose the largest text size at which no line of the page overflows its width.
// Focus (Levels 1–2, and any reader who chooses it): the flowing page shows only the ayah being read, in large
// script. It follows the reader by itself: the ayah with the current word, else the first not yet read.
function focusPaper(paper) {
  if (paper.__focus) return;
  paper.__focus = true;
  paper.classList.add('mp-focus');
  const ayahs = [...paper.querySelectorAll('.mp-ay:not(.out-ay)')];
  if (!ayahs.length) return;
  let raf = 0;
  const pick = () => {
    raf = 0;
    const on = ayahs.find((x) => x.querySelector('.w.current'))
      ?? ayahs.find((x) => x.querySelector('.w.hidden, .w.todo'))
      ?? ayahs[ayahs.length - 1];
    for (const x of ayahs) x.classList.toggle('on', x === on);
    const [s, a] = on.dataset.k.split(':');
    // the surah's name and Bismillah before its first ayah
    paper.querySelectorAll('.mp-banner, .mp-bism').forEach((b) => b.classList.toggle('on', a === '1' && b.dataset.s === s));
  };
  pick();
  new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(pick); }).observe(paper, { subtree: true, attributes: true, attributeFilter: ['class'] });
}

export async function fitPaper(paper) {
  if (!paper?.isConnected) return;
  qpcPalette(paper);
  if (paper.dataset.size === 'focus') focusPaper(paper);
  try { await document.fonts.load('24px "KFGQPC Hafs"'); } catch {}
  const box = paper.querySelector('.mp-lines');
  if (!box) return;
  if (paper.classList.contains('mp-flowpage')) {
    // large text for young readers: about 14 (large) or 10 (extra large) words of width per line
    const size = paper.dataset.size, w = box.clientWidth;
    const fs = size === 'focus' ? Math.min(88, Math.max(34, w / 7.5)) : size === 'xl' ? Math.min(72, Math.max(30, w / 10)) : size === 'large' ? Math.min(54, Math.max(24, w / 14)) : Math.min(32, Math.max(18, w / 18));
    paper.style.setProperty('--mfs', `${fs}px`);
    return;
  }
  // the standard page in sessions (Recite, Hifz, Learn with the Sheikh): Madani Classic, the whole page on the screen
  if (paper.classList.contains('mp-fixed')) { classicFit(paper, box, { natural: flexLineWidth }); refitLate(paper, box); return; }
  const lines = [...box.querySelectorAll('.mp-line:not(.mp-banner)')];
  // each of the 15 lines has its own row of the page: the text must fit its row's height too
  const rowH = paper.classList.contains('mp-fixed') ? box.clientHeight / 15 : Infinity;
  let fs = Math.min(52, Math.max(14, box.clientWidth / 16), rowH / 1.7);
  paper.style.setProperty('--mfs', `${fs}px`);
  // On the fixed pages the words are laid out by flexbox, and a right-to-left line overflows to the left,
  // which scrollWidth does not count: measure the words themselves.
  const fixed = paper.classList.contains('mp-fixed');
  const tooWide = (l) => {
    if (!fixed) return l.scrollWidth > l.clientWidth + Math.max(2, fs * 0.2);
    const kids = [...l.children];
    const gap = parseFloat(getComputedStyle(l).columnGap) || 0;
    return kids.reduce((a, c) => a + c.getBoundingClientRect().width, 0) + gap * Math.max(0, kids.length - 1) > l.clientWidth;
  };
  for (let k = 0; k < 40; k++) {
    // allow for the small padding around each word on the Recite and Hifz pages
    if (!lines.some(tooWide)) break;
    fs *= 0.965;
    paper.style.setProperty('--mfs', `${fs}px`);
  }
}
