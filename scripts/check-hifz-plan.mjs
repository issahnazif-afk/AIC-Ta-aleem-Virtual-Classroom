// Checks the Hifz Halqa plan (src/lib/hifz/plan.mjs) and map (src/lib/hifz/map.mjs) offline.
// Run: node scripts/check-hifz-plan.mjs. The pass rule used here is made up (the real one is a server setting).
import assert from 'node:assert/strict';
import * as P from '../src/lib/hifz/plan.mjs';
import { readMap, writeMap, juzStrip, juzSummary, memorisedOf } from '../src/lib/hifz/map.mjs';
import { AYAHS } from '../src/lib/quran-index.mjs';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`ok  ${name}`); };
const surah = (s) => ({ from: P.idx(s, 1), to: P.idx(s, AYAHS[s - 1]) });
const bits = () => new Uint8Array(Math.ceil(6236 / 8));
const RULE = { maxHifzErrorsPer5Lines: 2, fathAllowed: false };   // made up for the test

ok('line table covers every ayah and sums to the mushaf (604 pages less headers)', () => {
  const total = P.lineCount(0, 6235);
  assert.ok(total > 8700 && total < 9060, String(total));
  assert.equal(P.lineCount(P.idx(1, 1), P.idx(1, 7)), 7);   // Al-Fatihah: 7 lines on page 1
});
ok('juz30 order: Al-Fatihah first, then An-Nas, An-Falaq … back to An-Naba, then Juz 29 and 28, then Al-Baqarah', () => {
  const segs = P.segments(P.normalisePlan({ start: 'juz30' }));
  assert.deepEqual(segs[0], [0, 6]);
  assert.deepEqual(segs[1], [surah(114).from, surah(114).to]);
  assert.equal(segs.find((s) => s[0] === surah(78).from) !== undefined, true);
  assert.deepEqual(segs.at(-1), [P.idx(2, 1), surah(57).to]);
  const covered = new Set(); for (const [a, b] of segs) for (let g = a; g <= b; g++) { assert.ok(!covered.has(g)); covered.add(g); }
  assert.equal(covered.size, 6236);
});
ok('sabaq is sized by the band in lines, stays inside one surah, and halves under the brake', () => {
  const m = bits();
  P.setBits(m, surah(1));
  for (let s = 114; s >= 103; s--) P.setBits(m, surah(s));
  const plan = P.normalisePlan({ band: 'b5' });
  const s = P.nextSabaq(m, plan);
  assert.equal(P.toKeys(s).s1, 102); assert.equal(P.toKeys(s).a1, 1);
  assert.ok(s.lines <= 5 && s.lines >= 1);
  assert.equal(P.toKeys(s).s2, 102);
  const h = P.nextSabaq(m, plan, { halve: true });
  assert.ok(h.lines <= 2.5 && h.to <= s.to);
  const big = P.nextSabaq(bits(), P.normalisePlan({ band: 'b15', start: 'baqarah' }));
  assert.ok(big.lines <= 15 && big.lines > 10);
  // an ayah longer than the band is still one lesson
  const m2 = bits(); P.setBits(m2, { from: 0, to: P.idx(2, 281) });
  const long = P.nextSabaq(m2, P.normalisePlan({ band: 'b3', start: 'baqarah' }));
  assert.equal(long.from, long.to); assert.equal(P.toKeys(long).a1, 282);
});
ok('sabqi joins the last two lessons when they touch', () => {
  const plan = P.normalisePlan({});
  assert.deepEqual(P.sabqiRange([surah(103), surah(104)], plan), { from: surah(103).from, to: surah(104).to });
  assert.deepEqual(P.sabqiRange([surah(103), surah(110)], plan), surah(103));
  assert.equal(P.sabqiRange([], plan), null);
});
ok('manzil cycles all memorised work within the cycle, over the days actually studied', () => {
  const m = bits(); P.setBits(m, P.juzRange(30)); P.setBits(m, P.juzRange(29));
  for (const dpw of [2, 5, 7]) {
    const plan = P.normalisePlan({ daysPerWeek: dpw, cycleDays: 30 });
    const sessions = Math.round((30 * dpw) / 7);
    let after = -1, k = 0; const seen = new Set();
    while (k < 200) {
      const sl = P.manzilSlice(m, plan, { after });
      for (let g = sl.from; g <= sl.to; g++) seen.add(g);
      after = sl.to; k++;
      if (seen.size === P.countBits(m)) break;
    }
    assert.equal(seen.size, P.countBits(m));
    assert.ok(k <= sessions + 2, `${dpw} days/week: ${k} sessions for the full cycle (planned ${sessions})`);
  }
  assert.equal(P.manzilSlice(bits(), P.normalisePlan({})), null);
  // the sabqi window is not in the manzil
  const sl = P.manzilSlice(m, P.normalisePlan({ cycleDays: 7, daysPerWeek: 7 }), { exclude: [P.juzRange(29)] });
  assert.ok(sl.from >= P.juzRange(30).from);
});
ok('brakes: weak sabqi halves the next sabaq; two weak manzil in 7 days is dohr until released; overrides', () => {
  const plan = P.normalisePlan({});
  const L = (day, part, verdict, t = '10:00') => ({ day, part, verdict, created: `${day} ${t}:00`, from: 0, to: 6 });
  assert.equal(P.brakes([L('2026-12-09', 'sabqi', 'repeat')], plan, '2026-12-10').halve, true);
  assert.equal(P.brakes([L('2026-12-09', 'sabqi', 'repeat'), L('2026-12-10', 'sabaq', 'pass')], plan, '2026-12-11').halve, false);
  assert.equal(P.brakes([L('2026-12-09', 'sabqi', 'repeat')], P.normalisePlan({ brakes: { sabqi: false } }), '2026-12-10').halve, false);
  const two = [L('2026-12-05', 'manzil', 'repeat'), L('2026-12-09', 'manzil', 'repeat')];
  assert.equal(P.brakes(two, plan, '2026-12-10').dohr, true);
  assert.equal(P.brakes(two, plan, '2026-12-13').dohr, false);   // the first is more than 7 days back
  assert.equal(P.brakes(two, P.normalisePlan({ brakes: { manzil: false } }), '2026-12-10').dohr, false);
  assert.equal(P.brakes(two, P.normalisePlan({ released: '2026-12-09T12:00:00.000Z' }), '2026-12-10').dohr, false);
});
ok('today: the three parts, dohr stops the sabaq, today\'s own lesson stays today\'s', () => {
  const m = bits(); P.setBits(m, surah(1)); for (let s = 114; s >= 100; s--) P.setBits(m, surah(s));
  const L = (day, part, verdict, r) => ({ day, part, verdict, created: `${day} 10:00:00`, ...r });
  const lessons = [L('2026-12-08', 'sabaq', 'pass', surah(101)), L('2026-12-09', 'sabaq', 'pass', surah(100))];
  const t = P.todayPlan({ plan: { band: 'b5' }, memorised: m, lessons, today: '2026-12-10' });
  assert.equal(P.toKeys(t.sabaq).s1, 99);
  assert.deepEqual({ from: t.sabqi.from, to: t.sabqi.to }, { from: surah(100).from, to: surah(101).to });
  assert.ok(t.manzil && !(t.manzil.from >= surah(100).from && t.manzil.from <= surah(101).to));
  const d = P.todayPlan({ plan: {}, memorised: m, lessons: [...lessons, L('2026-12-07', 'manzil', 'repeat', surah(1)), L('2026-12-09', 'manzil', 'repeat', surah(1))], today: '2026-12-10' });
  assert.equal(d.sabaq, null); assert.equal(d.brakes.dohr, true);
  const done = P.todayPlan({ plan: {}, memorised: m, lessons: [...lessons, L('2026-12-10', 'sabaq', 'repeat', { from: P.idx(99, 1), to: P.idx(99, 3) })], today: '2026-12-10' });
  assert.equal(done.sabaq.done, false); assert.equal(done.sabaq.verdict, 'repeat'); assert.equal(P.toKeys(done.sabaq).a2, 3);
});
ok('verdictOf follows the rule it is given; childMark gives stars and words, no numbers', () => {
  assert.equal(P.verdictOf({ words: 40, first: 38, wrong: 2 }, 5, RULE), 'pass');
  assert.equal(P.verdictOf({ words: 40, first: 37, wrong: 3 }, 5, RULE), 'repeat');
  assert.equal(P.verdictOf({ words: 40, first: 39, prompt: 1 }, 5, RULE), 'repeat');
  assert.equal(P.verdictOf({ words: 40, first: 39, prompt: 1 }, 5, { ...RULE, fathAllowed: true }), 'pass');
  assert.equal(P.verdictOf({ words: 0 }, 5, RULE), 'repeat');
  assert.throws(() => P.verdictOf({ words: 1 }, 5, null));
  assert.deepEqual(P.childMark('pass', { words: 20, first: 20 }), { stars: 3, word: 'Ready' });
  assert.equal(P.childMark('repeat', { words: 20, first: 17 }).word, 'Nearly');
  assert.equal(P.childMark('repeat', { words: 20, first: 5 }).word, 'Not yet');
});
ok('exam questions: drawn inside the juz, spread, about half a page, never overlapping', () => {
  let seed = 1; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const j of [1, 29, 30]) for (let k = 0; k < 20; k++) {
    const qs = P.drawQuestions(j, 3, rand);
    const r = P.juzRange(j);
    assert.equal(qs.length, 3);
    qs.forEach((q, i) => { assert.ok(q.from >= r.from && q.to <= r.to); assert.ok(q.lines <= 7.5 || q.from === q.to); if (i) assert.ok(q.from > qs[i - 1].to); });
  }
  const m = bits(); assert.equal(P.juzReady(m, 30), false); P.setBits(m, P.juzRange(30)); assert.equal(P.juzReady(m, 30), true);
});
ok('the map: round trip, juz strip and summary, memorised = heard ∪ confirmed', () => {
  const m = readMap(null);
  P.setBits(m.heard, surah(114)); P.setBits(m.confirmed, surah(113));
  const back = readMap(writeMap(m));
  assert.equal(P.countBits(memorisedOf(back)), AYAHS[113] + AYAHS[112]);
  const strip = juzStrip(back, 30);
  assert.equal(strip.length, 23); assert.equal(strip.at(-1).page, 604);
  assert.equal(juzSummary(back)[29].memorised, AYAHS[113] + AYAHS[112]);
});

console.log(`\n${n} checks passed`);
