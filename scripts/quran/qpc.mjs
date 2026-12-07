// The mushaf in the printed Madani calligraphy: the King Fahd Glorious Quran Printing Complex page fonts (QPC V2, and
// QPC V4 with the tajweed colours drawn in), one small font per page, and the glyph that draws each word with it.
// src/lib/qpc.mjs loads them and src/lib/mushaf.mjs / src/quran/lib/mushaf.mjs draw the page with them.
//
//   node scripts/quran/qpc.mjs --fetch   ask the Quran Foundation API for every word's glyph (code_v2), page by page,
//                                        line it up with our words and lines, and write sources/qurancom/qpc-v2-glyphs.json
//                                        (run once, then commit)
//   node scripts/quran/qpc.mjs           sources → public/data/qpc/g<1..31>.json (20 pages each), and the 2 × 604 fonts into
//                                        public/data/qpc/v2|v4/p<n>.woff2 (downloaded once into .cache/qpc/; the deploy
//                                        workflow keeps that folder between runs). If the fonts cannot be had, the pages
//                                        are drawn as before in KFGQPC Hafs.
//
// Each page in those files: { g: [glyph of each word and ayah-end marker, in the page's layout order (src/lib/mushaf.mjs)],
//                    n?: [words on each line] } — n only on the few pages where the font breaks a line differently
// from the QUL layout. The print joins "بعد ما" into one word in three ayahs (2:181, 8:6, 13:37): there "ما" gets ''.

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokenize } from '../../src/lib/recite.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = path.join(ROOT, 'sources', 'qurancom', 'qpc-v2-glyphs.json');
const OUT = path.join(ROOT, 'public', 'data', 'qpc');
const CACHE = path.join(ROOT, '.cache', 'qpc');
const FONTS = { v2: 'https://verses.quran.foundation/fonts/quran/hafs/v2/woff2/p', v4: 'https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/woff2/p' };
const pad = (n) => String(n).padStart(3, '0');
const UA = { 'user-agent': 'quran-reader-build/1.0' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, as = 'json') {
  for (let t = 0; t < 4; t++) {
    try { const r = await fetch(url, { headers: UA }); if (r.ok) return as === 'json' ? r.json() : Buffer.from(await r.arrayBuffer()); if (r.status === 404) return null; } catch {}
    await sleep(1500 * (t + 1));
  }
  return null;
}
async function pool(n, items, fn) { const q = [...items]; await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); })); }

if (process.argv.includes('--fetch')) {
  const layout = JSON.parse(await fs.readFile(path.join(ROOT, 'sources/qul/layout-qpc-v2-15.json'), 'utf8'));
  // every word: [glyph, line, type, verse key, page]
  const raw = [];
  await pool(4, Array.from({ length: 604 }, (_, i) => i + 1), async (p) => {
    const words = [];
    for (let pg = 1; pg; ) {
      const j = await get(`https://api.quran.com/api/v4/verses/by_page/${p}?words=true&per_page=50&page=${pg}&word_fields=code_v2,line_number,page_number&fields=verse_key`);
      if (!j) throw new Error(`page ${p} could not be fetched`);
      for (const v of j.verses) for (const w of v.words) words.push([w.code_v2, w.line_number, w.char_type_name, v.verse_key, w.page_number]);
      pg = j.pagination?.next_page || 0;
    }
    raw[p] = words;
  });
  const api = {};
  for (let p = 1; p <= 604; p++) for (const w of raw[p]) (api[w[3]] ??= []).push(w);
  const strip = (s) => s.replace(/[^ء-ي]/g, '');
  const tanzil = await fs.readFile(path.join(ROOT, 'sources/tanzil/quran-uthmani.xml'), 'utf8');
  // our words of every ayah, in order (as scripts/build-data.mjs counts them for the layout)
  const ref = [null];
  for (const m of tanzil.matchAll(/<sura index="(\d+)"[^>]*>([\s\S]*?)<\/sura>/g)) {
    const s = +m[1];
    for (const a of m[2].matchAll(/<aya index="(\d+)" text="([^"]*)"/g)) {
      const k = `${s}:${a[1]}`, t = tokenize(a[2], k), aw = api[k] ?? [];
      const words = aw.filter((w) => w[2] !== 'end'), end = aw.find((w) => w[2] === 'end');
      if (!end) throw new Error('no ayah-end marker for ' + k);
      const out = [];
      if (t.length === words.length) words.forEach((w) => out.push(w));
      else if (t.length === words.length + 1) {
        const at = t.findIndex((w, i) => strip(w.display) === 'بعد' && strip(t[i + 1]?.display ?? '') === 'ما');
        if (at < 0) throw new Error('words differ in ' + k);
        let j = 0;
        t.forEach((_, i) => { if (i === at + 1) out.push(['', words[j - 1][1], 'word', k, words[j - 1][4]]); else out.push(words[j++]); });
      } else throw new Error(`words differ in ${k}: ${t.length} and ${words.length}`);
      out.push(end);
      ref.push(...out);
    }
  }
  const pages = [];
  for (let p = 1; p <= 604; p++) {
    const lines = layout.lines.filter((l) => l[0] === p && l[2] === 'a');
    const words = lines.flatMap((l) => ref.slice(l[4], l[5] + 1));
    if (words.some((w) => w[4] !== p)) throw new Error(`page ${p}: a word the font puts on another page`);
    const n = lines.map((l) => words.filter((w) => w[1] === l[1]).length);
    if (n.reduce((a, b) => a + b, 0) !== words.length) throw new Error(`page ${p}: lines do not add up`);
    const same = lines.every((l, i) => n[i] === l[5] - l[4] + 1);
    pages.push(same ? { g: words.map((w) => w[0]) } : { g: words.map((w) => w[0]), n });
  }
  await fs.writeFile(SRC, JSON.stringify({
    source: 'Quran Foundation API v4 (api.quran.com), word_fields=code_v2: the QPC V2 page-font glyph of every word, King Fahd Glorious Quran Printing Complex. Made by scripts/quran/qpc.mjs --fetch.',
    note: 'pages[p-1].g: one glyph string per word and ayah-end marker, in the order of the page in sources/qul/layout-qpc-v2-15.json ("" where the print joins two words, as in بعدما). pages[p-1].n, when present: how many go on each line, where the font breaks lines differently from the layout.',
    pages,
  }));
  console.log(`✓ QPC glyphs: 604 pages → ${path.relative(ROOT, SRC)}`);
  process.exit(0);
}

const src = JSON.parse(await fs.readFile(SRC, 'utf8'));
await fs.mkdir(path.join(OUT, 'v2'), { recursive: true });
await fs.mkdir(path.join(OUT, 'v4'), { recursive: true });
// glyphs in 31 files of 20 pages each (few files: the Cloudflare upload counts them)
for (let c = 0; c * 20 < 604; c++) {
  const part = {};
  for (let p = c * 20 + 1; p <= Math.min(604, c * 20 + 20); p++) part[p] = src.pages[p - 1];
  await fs.writeFile(path.join(OUT, `g${c + 1}.json`), JSON.stringify(part));
}
// the fonts: from the cache, else downloaded once
let have = 0, missing = 0;
for (const v of ['v2', 'v4']) await fs.mkdir(path.join(CACHE, v), { recursive: true });
await pool(6, ['v2', 'v4'].flatMap((v) => Array.from({ length: 604 }, (_, i) => [v, i + 1])), async ([v, p]) => {
  const c = path.join(CACHE, v, `p${p}.woff2`);
  if (!existsSync(c)) { const b = await get(`${FONTS[v]}${p}.woff2`, 'buf'); if (b?.length > 1000) await fs.writeFile(c, b); }
  if (existsSync(c)) { await fs.copyFile(c, path.join(OUT, v, `p${p}.woff2`)); have++; } else missing++;
});
await fs.writeFile(path.join(OUT, 'meta.json'), JSON.stringify({ fonts: missing === 0 }));
console.log(missing ? `– QPC page fonts: ${missing} of 1208 missing; pages fall back to KFGQPC Hafs` : `✓ QPC page fonts: ${have} (V2 and V4 tajweed), glyphs for 604 pages`);
