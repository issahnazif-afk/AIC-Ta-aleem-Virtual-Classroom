// The Qāf listening worker: everything heavy happens here, off the page's thread, so the page never stutters.
//
// Microphone audio arrives (from an AudioWorklet, straight through a MessagePort) → every ~0.12–0.4 s the Qāf model
// looks at the last 1.6 s → the new letter-probability frames go to the tracker (tracker.mjs) → the tracker says
// where the reader is (the live cursor, several times a second) and which words are now done.
//
// Messages in:   { type: 'load', model, features, vocab, ort }      once
//                { type: 'mic', port, rate }                         the audio port (or { type: 'audio', data, rate })
//                { type: 'start', words, harakat?, gen, listener: 'base' | 'sheikh' } | { type: 'extend', words, harakat? } | { type: 'advance', k } | { type: 'stop' }
// Harakat (optional): { type: 'harakat', model, vocab } loads a second model that hears letters and their short
// vowels. The letters model still does all the following; the harakat model, run on the same features (the same
// frames), gives its output for each frame to the tracker, which aligns each finished word's letters and marks to it,
// only for the Sheikh listener with the words' written marks (harakat: recite.mjs harakatOf), so the tracker can hear
// a haraka said wrongly.
// If it cannot be loaded, the tracker works as before.
// Messages out:  { type: 'ready' } | { type: 'error', message }
//                { type: 'track', pos, word, frac, events, ms, voice }      after every look (voice: the reader's voice
//                was heard in the new audio, whether or not the words could be followed: a pause is not this)
import { makeFeaturizer } from './features.mjs';
import { createTracker } from './tracker.mjs';

const SR = 16000, FRAME = 640, WINDOW = SR * 1.6, RIGHT = 2, LEFT = 15;   // frames: 40 ms each
let ort = null, sess = null, featurize = null, vocab = null, C = 0, tracker = null, running = false;
let hsess = null, hvocab = null, judge = false;   // the harakat model (optional), and whether this session uses it
let buf = new Float32Array(SR * 4), bufLen = 0, bufStart = 0, total = 0, lastRun = 0, emitted = -1, hop = SR * 0.12, busy = false;
let rate = SR, carry = 0, prevLast = 0, gen = 0, floor = 0.004;   // floor: the room's own loudness (learnt)

async function load({ model, features, vocab: vurl, ort: ortUrl }) {
  try {
    ort = await import(/* @vite-ignore */ ortUrl + 'ort.wasm.min.mjs');
    ort.env.wasm.wasmPaths = ortUrl;
    ort.env.wasm.numThreads = 1;
    const [s, f, v] = await Promise.all([
      ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }),
      fetch(features).then((r) => r.json()),
      fetch(vurl).then((r) => r.json()),
    ]);
    sess = s; featurize = makeFeaturizer(f); vocab = v; C = v.letters.length + 1;
    // one short warm-up look, so the first real one is fast
    const { data, frames } = featurize(new Float32Array(SR));
    await sess.run({ features: new ort.Tensor('float32', data, [1, 80, frames]), length: new ort.Tensor('int64', BigInt64Array.from([BigInt(frames)]), [1]) });
    postMessage({ type: 'ready' });
  } catch (e) { postMessage({ type: 'error', message: String(e?.message ?? e) }); }
}
// the harakat model, when the reader chooses the Sheikh listener + harakat: { type: 'harakat', ok } when done
let hloading = null;
function loadHarakat({ model, vocab: vurl }) {
  hloading ??= (async () => {
    try {
      const [s, v] = await Promise.all([
        ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }),
        fetch(vurl).then((r) => r.json()),
      ]);
      if (v.letters?.length === vocab.letters.length && v.marks?.length >= 3 && v.blank === v.letters.length + v.marks.length) { hsess = s; hvocab = v; }
    } catch {}   // (the letters model alone, as before)
    return !!hsess;
  })();
  hloading.then((ok) => postMessage({ type: 'harakat', ok }));
}
// the harakat model on the same features: each frame's log-probabilities (its letters, marks and blank)
async function vowels(data, frames, steps) {
  const out = await hsess.run({ features: new ort.Tensor('float32', data, [1, 80, frames]), length: new ort.Tensor('int64', BigInt64Array.from([BigInt(frames)]), [1]) });
  const CH = hvocab.blank + 1, lp = out.logprobs.data;
  const n = Math.min(steps, out.logprobs.dims[1], Number(out.out_length.data[0])), m = new Float32Array(steps * CH).fill(-30);
  m.set(lp.subarray(0, n * CH));
  return m;
}

// audio at any rate → 16 kHz, kept as the last 4 s
let tape = null;     // diagnostics: everything heard, at 16 kHz ({ type: 'tape' } turns it on, { type: 'dump' } sends it)
// Before a higher rate is brought down to 16 kHz, the sounds above 7 kHz are filtered out (a low-pass biquad, its
// state carried from chunk to chunk); without it they fold back into the voice as noise (an iPhone or iPad records at
// 48 kHz). In place, on a copy.
let lp = null;
function lowpass(x, r) {
  if (!lp || lp.r !== r) {
    const w = 2 * Math.PI * 7000 / r, c = Math.cos(w), al = Math.sin(w) / (2 * Math.SQRT1_2), a0 = 1 + al;
    lp = { r, b0: (1 - c) / 2 / a0, b1: (1 - c) / a0, b2: (1 - c) / 2 / a0, a1: -2 * c / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
  }
  const y = new Float32Array(x.length), f = lp;
  for (let i = 0; i < x.length; i++) {
    const v = f.b0 * x[i] + f.b1 * f.x1 + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2;
    f.x2 = f.x1; f.x1 = x[i]; f.y2 = f.y1; f.y1 = v; y[i] = v;
  }
  return y;
}
function take(x, r) {
  let y = x;
  if (r > SR * 1.2) x = lowpass(x, r);
  if (r !== SR) {
    // carry: where the next output sample falls, measured from the start of this chunk (it can be just before it,
    // between the previous chunk's last sample and this chunk's first: prevLast fills that gap)
    const step = r / SR, n = Math.max(0, Math.floor((x.length - 1 - carry) / step) + 1);
    y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = carry + i * step, k = Math.floor(p), a = p - k;
      const x0 = k < 0 ? prevLast : x[k], x1 = k + 1 < x.length ? x[k + 1] : x[k];
      y[i] = x0 * (1 - a) + x1 * a;
    }
    carry = carry + n * step - x.length;
    prevLast = x[x.length - 1];
  }
  if (bufLen + y.length > buf.length) { const drop = bufLen + y.length - buf.length; buf.copyWithin(0, drop, bufLen); bufLen -= drop; bufStart += drop; }
  buf.set(y, bufLen); bufLen += y.length; total += y.length;
  if (tape) tape.push(y.slice());
  if (running) look();
}

async function look() {
  if (busy || !sess || !tracker || total - lastRun < hop) return;
  busy = true;
  const t0 = performance.now();
  try {
    let start = Math.max(bufStart, total - WINDOW);
    start = Math.ceil(start / FRAME) * FRAME;
    const audio = buf.slice(start - bufStart, bufLen);
    const prevRun = lastRun; lastRun = total;
    const { data, frames } = featurize(audio);
    const out = await sess.run({
      features: new ort.Tensor('float32', data, [1, 80, frames]),
      length: new ort.Tensor('int64', BigInt64Array.from([BigInt(frames)]), [1]),
    });
    const lp = out.logprobs.data, steps = Math.min(out.logprobs.dims[1], Number(out.out_length.data[0]));
    const marks = judge && hsess ? await vowels(data, frames, steps) : null;
    const first = start / FRAME;
    // every frame with enough audio before it in this window is (re)written: a later look, having heard more after
    // a letter, judges it better, and the tracker re-aligns its whole recent history anyway
    const a = first === 0 ? 0 : first + LEFT, b = first + steps - 1 - RIGHT;
    // Is the reader speaking? The model hears letters in the new frames (two or more), or the new audio is clearly
    // louder than the room. The page uses it to tell a reader who is reciting (even where the words cannot be
    // followed: a young voice, a noisy room) from one who has stopped, so the Sheikh does not step in while they recite.
    let voice = false, level = -1;
    { let lett = 0; for (let k = Math.max(a, emitted + 1); k <= b; k++) if (lp[(k - first) * C + vocab.blank] < -0.7) lett++;
      const tail = audio.subarray(Math.max(0, audio.length - (total - prevRun))); let e = 0; for (let i = 0; i < tail.length; i++) e += tail[i] * tail[i];
      const rms = tail.length ? Math.sqrt(e / tail.length) : 0, loud = rms > Math.max(0.012, floor * 3);
      if (!loud) floor = 0.9 * floor + 0.1 * rms;
      voice = lett >= 2 || loud; level = tail.length ? rms : -1; }
    if (b >= a && running) { tracker.write(a, lp.subarray((a - first) * C, (b - first + 1) * C), b - a + 1, marks?.subarray((a - first) * (hvocab.blank + 1), (b - first + 1) * (hvocab.blank + 1))); emitted = Math.max(emitted, b); }
    const ms = performance.now() - t0;
    hop = Math.min(SR * 0.4, Math.max(SR * 0.12, ms * 1.3 * 16));     // keep up on slower devices
    if (running) { const u = tracker.update(); postMessage({ type: 'track', gen, pos: u.pos, word: u.word, frac: u.frac, events: u.events, filler: !!u.inFiller, back: !!u.back, wrong: !!u.wrong, ms, voice, rms: level }); }
  } catch (e) {
    postMessage({ type: 'error', message: String(e?.message ?? e) });
  } finally { busy = false; }
  if (running && total - lastRun >= hop) look();
}

onmessage = (e) => {
  const m = e.data;
  if (m.type === 'load') load(m);
  else if (m.type === 'harakat') loadHarakat(m);
  else if (m.type === 'mic') { rate = m.rate || SR; carry = 0; prevLast = 0; lp = null; m.port.onmessage = (ev) => take(ev.data, rate); }
  else if (m.type === 'audio') take(m.data, m.rate || SR);
  else if (m.type === 'start') {
    judge = !!(hsess && m.listener === 'sheikh' && m.harakat);
    tracker = createTracker({ letters: vocab.letters, blank: vocab.blank, words: m.words, harakat: judge ? m.harakat : null, hvocab: judge ? hvocab : null, opts: { listener: m.listener === 'sheikh' ? 'sheikh' : 'base' } });
    gen = m.gen ?? 0; running = true;
    bufLen = 0; bufStart = 0; total = 0; lastRun = 0; emitted = -1; hop = SR * 0.12;
  }
  else if (m.type === 'extend') tracker?.extend(m.words, judge ? m.harakat : null);
  else if (m.type === 'advance') tracker?.advance(m.k);
  else if (m.type === 'stop') running = false;
  else if (m.type === 'tape') tape = [];
  else if (m.type === 'dump') { const n = (tape ?? []).reduce((a, c) => a + c.length, 0), out = new Float32Array(n); let o = 0; for (const c of tape ?? []) { out.set(c, o); o += c.length; } postMessage({ type: 'dump', audio: out }, [out.buffer]); }
};
