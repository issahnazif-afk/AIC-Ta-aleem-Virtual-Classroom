// The printed Madani calligraphy for the mushaf pages: the King Fahd Complex page fonts (QPC V2; QPC V4 with the
// tajweed colours drawn by the font), one font per page, and the glyph that draws each word with it
// (scripts/quran/qpc.mjs makes public/data/qpc/). Used by src/lib/mushaf.mjs (the classroom) and
// src/quran/lib/mushaf.mjs (the adults' Quran Library).
//
// Every word stays its own span with the same data as before, so the Sheikh still follows, colours and hides word
// by word; only the letters change. If the fonts cannot be loaded the page is drawn in KFGQPC Hafs as before.
//
//   const Q = await qpcFor(p, { tajweed })        → null, or { p, tajweed, fam, pages }
//   qpcLines(layout.lines, Q)                     → the lines with each word's glyph ([s, a, wi, glyph]), regrouped
//                                                   where the font breaks a line differently
//   qpcGlyph(Q, layouts, s, a, wi)                → { g, x } for flowing pages (their words are not in line order)
//   qpcSpan(span, Q, g, x)                        → the span shows the word's glyph
//   qpcPaper(paper, Q)                            → marks the page (classes and font variables)
//   qpcPalette(paper)                             → tajweed colours for a light or a dark page (after it is shown)
import { u } from './url.mjs';

const pad = (n) => String(n).padStart(3, '0');
let meta = null;
const parts = new Map();   // part number → Promise<{ p: { g, n } }>
const faces = new Map();   // family → Promise<boolean>
const off = () => { try { return localStorage.getItem('qc-qpc') === 'off'; } catch { return false; } };

const getJson = (p) => fetch(u('data/qpc/' + p)).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
async function pageData(p) {
  const c = Math.ceil(p / 20);
  if (!parts.has(c)) { const pr = getJson(`g${c}.json`); pr.catch(() => parts.delete(c)); parts.set(c, pr); }
  return (await parts.get(c))[p];
}

// the font for page p (v: 2 or 4): loaded once, with the tajweed font's palettes (light, dark, and a clear one for
// hidden words; the font's own palettes 0 and 1 are its light and dark tajweed colours)
function face(p, v) {
  const fam = `QPC${v} p${p}`;
  if (!faces.has(fam)) {
    const ff = new FontFace(fam, `url("${u(`data/qpc/v${v}/p${p}.woff2`)}") format("woff2")`, { display: 'block' });
    const pr = Promise.race([ff.load(), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 12000))]).then(() => {
      document.fonts.add(ff);
      if (v === 4) {
        const st = document.createElement('style');
        const clear = Array.from({ length: 16 }, (_, i) => `${i} transparent`).join(', ');
        st.textContent = `@font-palette-values --qpl${p}{font-family:"${fam}";base-palette:0}` +
          `@font-palette-values --qpd${p}{font-family:"${fam}";base-palette:1}` +
          `@font-palette-values --qpx${p}{font-family:"${fam}";override-colors:${clear}}`;
        document.head.append(st);
      }
      return true;
    }, () => { faces.delete(fam); return false; });
    faces.set(fam, pr);
  }
  return faces.get(fam).then((ok) => (ok ? fam : null));
}

// p: the page; next: also the page after it (a flowing page draws a whole ayah where it starts, so its last words
// may be printed on the next page, in that page's font)
export async function qpcFor(p, { tajweed = false, riwayah = 'hafs', next = false } = {}) {
  if (riwayah !== 'hafs' || off() || typeof FontFace === 'undefined') return null;
  try {
    meta ??= getJson('meta.json').catch(() => ({ fonts: false }));
    if (!(await meta).fonts) return null;
    const v = tajweed ? 4 : 2;
    const pages = next && p < 604 ? [p, p + 1] : [p];
    const got = await Promise.all(pages.map(async (x) => ({ x, d: await pageData(x), fam: await face(x, v) })));
    if (got.some((x) => !x.d || !x.fam)) return null;
    return { p, tajweed, fam: got[0].fam, pages: got, map: null };
  } catch { return null; }
}

// the layout's words of every line, each with its glyph; where the font breaks lines differently (5 pages), its breaks
export function qpcLines(lines, Q) {
  if (!Q) return lines;
  const d = Q.pages[0].d;
  let k = 0;
  const words = [];
  const out = lines.map((l) => {
    if (l.t !== 'a') return l;
    const w = l.w.map((x) => { const y = [...x]; y[3] = d.g[k++] ?? ''; words.push(y); return y; });
    return { ...l, w };
  });
  if (!d.n) return out;
  let i = 0, j = 0;
  return out.map((l) => (l.t !== 'a' ? l : { ...l, w: words.slice(i, (i += d.n[j++])) }));
}

// glyph of a word anywhere on the pages loaded (flowing pages): s, a, wi → { g, x: its page }; wi -1 is the ayah-end marker
export function qpcGlyph(Q, layoutsByPage, s, a, wi) {
  if (!Q.map) {
    Q.map = new Map();
    for (const { x, d, fam } of Q.pages) {
      const lay = layoutsByPage.get(x);
      if (!lay) continue;
      let k = 0;
      for (const l of lay.lines) if (l.t === 'a') for (const [ss, aa, ww] of l.w) Q.map.set(`${ss}:${aa}:${ww}`, { g: d.g[k++] ?? '', x });
    }
  }
  return Q.map.get(`${s}:${a}:${wi}`) ?? null;
}

// g: the glyph; x: its page, when the span sits on another page's paper (flowing pages)
export function qpcSpan(span, Q, g, x = Q?.p) {
  if (!Q || g == null) return span;
  span.textContent = g;
  span.classList.add('qg');
  if (g === '') span.classList.add('qg-join');   // "ما" of بعدما: drawn by the word before it
  if (x !== Q.p) {
    span.style.setProperty('--qf', `"QPC${Q.tajweed ? 4 : 2} p${x}"`);
    if (Q.tajweed) { span.style.setProperty('--qpal', `--qpl${x}`); span.style.setProperty('--qclear', `--qpx${x}`); }
  }
  return span;
}

export function qpcPaper(paper, Q) {
  if (!Q) return paper;
  paper.classList.add('qpc');
  paper.style.setProperty('--qf', `"${Q.fam}"`);
  if (Q.tajweed) {
    paper.classList.add('qpc4');
    paper.dataset.qp = Q.p;
    paper.style.setProperty('--qclear', `--qpx${Q.p}`);
    paper.style.setProperty('--qpal', `--qpl${Q.p}`);
  }
  return paper;
}

// the tajweed font's dark palette on a dark page (the page's own ink colour tells which)
export function qpcPalette(paper) {
  if (!paper?.classList?.contains('qpc4')) return;
  const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(getComputedStyle(paper).color);
  const light = m ? (0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]) > 140 : false;   // light ink: a dark page
  paper.style.setProperty('--qpal', `--qp${light ? 'd' : 'l'}${paper.dataset.qp}`);
}
