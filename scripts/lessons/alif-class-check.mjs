// Checks for the Sheikh's Alif Ba class (src/lib/alif-class/). Always: the pages, the written forms, the assessment
// and the plan. With the tajweed model and ffmpeg (a developer machine), also how well the checker hears: the Sheikh's
// own clips are joined into rows and words, some with one syllable changed, and the checker must find the change
// and pass the rest.
//   node scripts/lessons/alif-class-check.mjs [path/to/tajweed-v2.onnx path/to/ffmpeg]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CLASS_LESSONS, page, wordAr, tokenClips, allWords } from '../../src/lib/alif-class/content.mjs';
import { check, phon, confusable } from '../../src/lib/alif-class/score.mjs';

let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log('FAIL', msg); } };
const extra = [];
export const also = (fn) => extra.push(fn);

// ── the pages ──
const voice = new Set(JSON.parse(fs.readFileSync(new URL('../../public/audio/voice/index.json', import.meta.url))));
const letters = new Set(JSON.parse(fs.readFileSync(new URL('../../public/audio/letters/recordings.json', import.meta.url))));
for (const [n, C] of Object.entries(CLASS_LESSONS)) for (const part of C.parts) for (const seed of [1, 2, 3]) {
  const pg = page(+n, part, { seed });
  ok(pg.length > 0, `lesson ${n} ${part}: a page`);
  for (const it of pg) {
    ok(it.toks.length && it.ar, `lesson ${n} ${part}: ${it.id} has tokens and writing`);
    for (const c of it.clips) ok(voice.has(c) || letters.has(c), `lesson ${n} ${part}: the Sheikh has the clip ${c}`);
    ok(phon(it.toks).length > 0, `${it.id}: has sounds`);
  }
}
ok(page(4, 'sounds', { seed: 5 }).map((x) => x.id).join() === page(4, 'sounds', { seed: 5 }).map((x) => x.id).join(), 'the same seed gives the same page');
{
  let hits = 0;
  for (let s = 1; s <= 20; s++) hits += page(4, 'sounds', { seed: s, weights: { ba: 1, ta: 1 } }).filter((x) => x.letters[0] === 'ba' || x.letters[0] === 'ta').length;
  let base = 0;
  for (let s = 1; s <= 20; s++) base += page(4, 'sounds', { seed: s }).filter((x) => x.letters[0] === 'ba' || x.letters[0] === 'ta').length;
  ok(hits > base, `weak letters come up more often (${hits} vs ${base})`);
}
const W = { 'كَتَبَ': 'kaf:a ta:a ba:a', 'يَكْتُبُ': 'ya:a kaf: ta:u ba:u', 'رَبَّ': 'ra:a ba:*a', 'إِنَّ': 'alif:i nun:*a', 'أَسَدًا': 'alif:a sin:a dal:an', 'كِتَابٌ': 'kaf:i ta:aa ba:un', 'فِيهِ': 'fa:ii ha:i', 'نُورٌ': 'nun:uu ra:un' };
const spec = (s) => s.split(' ').map((x) => { const [k, v = ''] = x.split(':'); return { k, v: v.replace('*', ''), d: v.includes('*') }; });
for (const [ar, s] of Object.entries(W)) ok(wordAr(spec(s)) === ar, `written ${s} → ${wordAr(spec(s))} (want ${ar})`);
ok(tokenClips({ k: 'ba', v: 'a', d: true }).join() === 'f-ba,s-ba-a', 'a shadda is said as the sound, then the syllable');
ok(confusable('ba').includes('ta') && confusable('tha').includes('sin'), 'look-alike and sound-alike letters');
for (const n of [4, 5, 7]) ok(allWords(n).length >= 12, `lesson ${n} has words`);
for (const fn of extra) await fn(ok);
try { const t = await import('./alif-class-assess-check.mjs'); await t.run(ok); } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; }
console.log(fails ? `${fails} failed` : 'pages, writing, assessment and plan: all pass');

// ── hearing (needs the model and ffmpeg) ──
const [model, ff] = process.argv.slice(2);
if (model && ff) {
  const ort = await import('onnxruntime-web');
  ort.env.wasm.numThreads = 1;
  const { modelInput } = await import('../../src/lib/tajweed-ear/mel.mjs');
  const sess = await ort.InferenceSession.create(fs.readFileSync(model));
  const fsPath = (u) => decodeURIComponent(new URL(u, import.meta.url).pathname).replace(/^\/(\w:)/, '$1');
  const DIR = fsPath('../../public/audio/voice/'), LDIR = fsPath('../../public/audio/letters/');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'alifclass-'));
  const SR = 16000, LEAD = Math.round(SR * 0.4);
  async function hear(clips, gap) {
    const list = clips.map((c) => "file '" + (letters.has(c) ? LDIR : DIR) + c + ".mp3'").join('\n');
    fs.writeFileSync(path.join(tmp, 'l.txt'), list);
    const wav = path.join(tmp, 'x.wav');
    execFileSync(ff, ['-v', 'quiet', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'l.txt'), ...(gap ? ['-af', `apad=pad_dur=${gap}`] : []), '-ar', '16000', '-ac', '1', wav]);
    const raw = execFileSync(ff, ['-v', 'quiet', '-i', wav, '-f', 'f32le', '-']);
    const a = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
    const x = new Float32Array(a.length + 2 * LEAD); x.set(a, LEAD);
    const { data, frames } = modelInput(x);
    const out = await sess.run({ mel: new ort.Tensor('float32', data, [1, 80, frames]), riwaya: new ort.Tensor('int64', BigInt64Array.from([0n]), [1]) });
    const lp = out[sess.outputNames[0]];
    return { T: lp.dims[1], C: lp.dims[2], d: lp.data };
  }
  let seed = 11; const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed % n; };
  // change one token the way a student might: another haraka, a short madd, a look-alike letter
  function mistake(it) {
    const i = rnd(it.toks.length), t = it.toks[i];
    if (t.name) { const ks = confusable(t.name); return { i, kind: 'name', toks: it.toks.map((x, j) => (j === i ? { name: ks[rnd(ks.length)] } : x)) }; }
    const r = rnd(2);
    if (r === 0 && ['a', 'i', 'u'].includes(t.v)) { const v = 'aiu'.replace(t.v, '')[rnd(2)]; return { i, kind: 'haraka', toks: it.toks.map((x, j) => (j === i ? { ...x, v } : x)) }; }
    if (r === 0 && ['aa', 'ii', 'uu'].includes(t.v)) return { i, kind: 'madd', toks: it.toks.map((x, j) => (j === i ? { ...x, v: t.v[0] } : x)) };
    if (r === 0 && ['an', 'in', 'un'].includes(t.v)) { const v = ['an', 'in', 'un'].filter((w) => w !== t.v)[rnd(2)]; return { i, kind: 'haraka', toks: it.toks.map((x, j) => (j === i ? { ...x, v } : x)) }; }
    const ks = confusable(t.k); const k = ks[rnd(ks.length)];
    return { i, kind: 'letter', toks: it.toks.map((x, j) => (j === i ? { ...x, k } : x)) };
  }
  const T = {};
  for (const [n, C] of Object.entries(CLASS_LESSONS)) for (const part of C.parts) {
    const key = `L${n} ${part}`; T[key] = { right: 0, rightOk: 0, wrong: 0, found: 0, placed: 0, byKind: {} };
    for (const seed0 of [1, 2, 3, 4]) for (const it of page(+n, part, { seed: seed0, size: part === 'words' ? 4 : 3 })) {
      const gap = part === 'rows' ? 0.15 : 0;
      const r = check(await hear(it.clips, gap), it);
      T[key].right++; if (r.marks.every((m) => m.ok)) T[key].rightOk++;
      const m = mistake(it);
      const clips = m.toks.flatMap((t) => tokenClips(t));
      if (clips.some((c) => !voice.has(c) && !letters.has(c))) continue;
      const r2 = check(await hear(clips, gap), it);
      const bk = (T[key].byKind[m.kind] ??= [0, 0, 0]); bk[0]++;
      T[key].wrong++;
      if (r2.marks.some((x) => !x.ok)) { T[key].found++; bk[1]++; }
      if (r2.marks[m.i] && !r2.marks[m.i].ok) { T[key].placed++; bk[2]++; }
    }
  }
  for (const [k, t] of Object.entries(T)) console.log(k.padEnd(12), `right read passed ${t.rightOk}/${t.right}   mistakes found ${t.found}/${t.wrong} (on the right letter ${t.placed})`, JSON.stringify(t.byKind));
  fs.rmSync(tmp, { recursive: true, force: true });
}
process.exit(fails ? 1 : 0);
