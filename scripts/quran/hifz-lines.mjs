// Makes src/lib/hifz/ayah-lines.mjs: how many mushaf lines each ayah takes in the Madani 15-line mushaf, in quarter
// lines, from the QUL layout (public/data/layout, made by build-data.mjs). The Hifz Halqa plan (src/lib/hifz/plan.mjs)
// sizes the daily new lesson in lines with it. Surah headers and basmala lines are not counted.
// Run after `npm run data`: node scripts/quran/hifz-lines.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { idx } from '../../src/lib/reading.mjs';
import { TOTAL_AYAHS } from '../../src/lib/quran-index.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const lines = new Float64Array(TOTAL_AYAHS);
for (let p = 1; p <= 604; p++) {
  const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/layout', `${String(p).padStart(3, '0')}.json`), 'utf8'));
  for (const l of j.lines) {
    if (l.t !== 'a' || !l.w?.length) continue;
    for (const [s, a] of l.w) lines[idx(s, a)] += 1 / l.w.length;
  }
}
const q = Array.from(lines, (x) => Math.max(1, Math.round(x * 4)));
const total = q.reduce((a, b) => a + b, 0);
const out = `// Made by scripts/quran/hifz-lines.mjs from the QUL layout: do not edit by hand.
// QUARTERS[g] = the mushaf lines ayah g takes (Madani 15-line mushaf, mushaf order), in quarter lines (at least 1).
export const QUARTERS = [${q.join(',')}];
`;
fs.writeFileSync(path.join(ROOT, 'src/lib/hifz/ayah-lines.mjs'), out);
console.log(`✓ Hifz lines: ${q.length} ayahs, ${(total / 4).toFixed(0)} lines`);
