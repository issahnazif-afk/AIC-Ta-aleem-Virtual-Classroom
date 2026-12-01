// The Sheikh's ear in the Alif Ba class: the microphone, and the tajweed model in its worker. Audio never leaves the
// device. The model (23 MB) is fetched the first time the class listens, then kept by the browser.
//
//   const ear = createEar();
//   await ear.open()                         in a tap (an iPhone only starts audio from a tap); asks for the microphone
//   const r = await ear.listen({ onLevel, onPartial, waitMs, maxMs })   one reading: from the first sound to a pause
//        → { audio: Float32Array (16 kHz) } | { audio: null } (nothing was said)
//   const lp = await ear.logp(audio)        the model's output, for score.mjs
//   ear.ready() → Promise (the model loaded) · ear.stop() (ends a listen early) · ear.close()
import { MODEL_URL } from '../tajweed-ear/ear.mjs';

const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/';
const SR = 16000;

let worker = null, loading = null, nextId = 1;
function loadWorker() {
  loading ??= new Promise((res, rej) => {
    worker = new Worker(new URL('../tajweed-ear/worker.mjs', import.meta.url), { type: 'module' });
    const on = (e) => {
      if (e.data.type === 'ready') { worker.removeEventListener('message', on); res(worker); }
      if (e.data.type === 'error') { worker.removeEventListener('message', on); rej(new Error(e.data.message)); }
    };
    worker.addEventListener('message', on);
    worker.postMessage({ type: 'load', model: new URL(MODEL_URL, location.href).href, ort: ORT });
  });
  loading.catch(() => { loading = null; worker?.terminate(); worker = null; });
  return loading;
}
async function logp(audio) {
  const w = await loadWorker();
  const id = nextId++;
  return new Promise((res, rej) => {
    const on = (e) => {
      if (e.data.type !== 'logp' || e.data.id !== id) return;
      w.removeEventListener('message', on);
      e.data.error ? rej(new Error(e.data.error)) : res({ T: e.data.T, C: e.data.C, d: e.data.d });
    };
    w.addEventListener('message', on);
    const copy = Float32Array.from(audio);
    w.postMessage({ type: 'logp', id, audio: copy }, [copy.buffer]);
  });
}

// to 16 kHz (linear: good enough for speech the model hears, and quick enough to run while the student reads)
function to16k(chunks, rate) {
  let n = 0; for (const c of chunks) n += c.length;
  const all = new Float32Array(n); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  if (rate === SR) return all;
  const ratio = rate / SR, out = new Float32Array(Math.floor(n / ratio));
  for (let i = 0; i < out.length; i++) {
    const x = i * ratio, j = Math.floor(x), f = x - j;
    // a short average before taking the sample keeps the high hiss out
    let s = 0, k = 0; for (let q = Math.max(0, j - 1); q <= Math.min(n - 1, j + 1); q++) { s += all[q]; k++; }
    out[i] = (1 - f) * (s / k) + f * (all[Math.min(n - 1, j + 1)]);
  }
  return out;
}

export function createEar() {
  let ctx = null, stream = null, node = null, src = null, current = null;
  // the last moment of sound, kept between two listens: a student who reads on while the Sheikh is still checking
  // the last item is not cut off
  const ring = [];
  const keep = (x) => { ring.push(new Float32Array(x)); while (ring.length > 12) ring.shift(); };
  // the room's own sound level, learnt over the listens
  let floor = 0, nFloor = 0;
  const rmsOf = (c) => { let e = 0; for (let i = 0; i < c.length; i++) e += c[i] * c[i]; return Math.sqrt(e / c.length); };
  const ear = {
    ready: () => loadWorker(),
    logp,
    get isOpen() { return !!stream; },
    async open() {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx ??= new AC();
      ctx.resume?.();
      if (!stream) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
        src = ctx.createMediaStreamSource(stream);
        node = ctx.createScriptProcessor(2048, 1, 1);
        node.onaudioprocess = (e) => { const x = e.inputBuffer.getChannelData(0); if (current) current(x); else keep(x); };
        const mute = ctx.createGain(); mute.gain.value = 0;
        src.connect(node); node.connect(mute); mute.connect(ctx.destination);
      }
      loadWorker().catch(() => {});
    },
    // one reading: waits up to waitMs for the student to start, ends after a pause of endMs (or at maxMs)
    listen({ onLevel, onPartial, waitMs = 7000, maxMs = 15000, endMs = 1000 } = {}) {
      return new Promise((resolve) => {
        if (!stream || !ctx) { resolve({ audio: null }); return; }
        ctx.resume?.();
        const rate = ctx.sampleRate, chunks = [], pre = ring.splice(0);
        let started = false, quiet = 0, loud = 0, elapsed = 0, lastPartial = 0, done = false;
        // already reading? (the student began while the Sheikh was still checking the last item)
        if (nFloor >= 8) {
          const thr0 = Math.max(0.01, floor * 3);
          let run = 0; for (const c of pre) { run = rmsOf(c) > thr0 ? run + 1 : 0; if (run >= 2) { started = true; break; } }
          if (started) chunks.push(...pre);
        }
        const finish = (said) => {
          if (done) return; done = true; current = null;
          resolve({ audio: said && chunks.length ? to16k(chunks, rate) : null });
        };
        ear.stop = () => finish(started);
        current = (x) => {
          const c = new Float32Array(x);
          const rms = rmsOf(c), ms = (1000 * c.length) / rate;
          elapsed += ms;
          // the room's own sound, from the first moments and the quiet ones after
          if (!started && (nFloor < 8 || rms < floor * 1.5)) { floor = (floor * nFloor + rms) / (nFloor + 1); nFloor = Math.min(nFloor + 1, 40); }
          const thr = Math.max(0.01, floor * 3);
          onLevel?.(Math.min(1, rms / (thr * 4)), started);
          if (!started) {
            pre.push(c); if (pre.length > 14) pre.shift();         // keep half a second before the first sound
            loud = rms > thr ? loud + 1 : 0;
            if (loud >= 2) { started = true; chunks.push(...pre); elapsed = 0; }
            else if (elapsed > waitMs) finish(false);
            return;
          }
          chunks.push(c);
          quiet = rms < thr * 0.7 ? quiet + ms : 0;
          if (onPartial && elapsed - lastPartial > 900) { lastPartial = elapsed; onPartial(to16k(chunks, rate)); }
          if (quiet >= endMs || elapsed >= maxMs) finish(true);
        };
      });
    },
    stop() {},
    close() {
      current = null;
      try { node?.disconnect(); src?.disconnect(); } catch {}
      stream?.getTracks().forEach((t) => t.stop());
      stream = null; node = null; src = null;
      try { ctx?.close(); } catch {}
      ctx = null;
    },
  };
  return ear;
}
