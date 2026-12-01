// A word read joined: the Sheikh's syllable clips put together without the gaps, in WebAudio. Used by the class and the games.
import { u } from '../url.mjs';

// a word read joined: the Sheikh's syllable clips put together without the gaps (كَ تَ بَ → كَتَبَ)
let actx = null;
const buffers = new Map();
async function clipBuffer(id) {
  if (!buffers.has(id)) {
    buffers.set(id, (async () => {
      const idx = await (clipBuffer.idx ??= fetch(u('audio/voice/index.json')).then((r) => (r.ok ? r.json() : []), () => []).then((xs) => new Set(xs)));
      if (!idx.has(id)) return null;
      const ab = await fetch(u(`audio/voice/${id}.mp3`)).then((r) => r.arrayBuffer());
      actx ??= new (window.AudioContext || window.webkitAudioContext)();
      return await actx.decodeAudioData(ab);
    })().catch(() => null));
  }
  return buffers.get(id);
}
// the sounding part of a clip (the silence before and after trimmed)
function trimmed(b) {
  const x = b.getChannelData(0); let mx = 0; for (let i = 0; i < x.length; i++) mx = Math.max(mx, Math.abs(x[i]));
  const thr = mx * 0.06; let a = 0, z = x.length - 1;
  while (a < z && Math.abs(x[a]) < thr) a++;
  while (z > a && Math.abs(x[z]) < thr) z--;
  return x.subarray(Math.max(0, a - 200), Math.min(x.length, z + 400));
}
export async function playJoined(ids) {
  const bs = await Promise.all(ids.map(clipBuffer));
  if (bs.some((b) => !b)) return false;
  const rate = bs[0].sampleRate, fade = Math.round(rate * 0.025);
  const parts = bs.map(trimmed);
  const n = parts.reduce((a, p) => a + p.length - fade, fade);
  const out = actx.createBuffer(1, n, rate), o = out.getChannelData(0);
  let at = 0;
  parts.forEach((p, j) => {
    for (let i = 0; i < p.length; i++) {
      const g = j > 0 && i < fade ? i / fade : j < parts.length - 1 && i >= p.length - fade ? (p.length - i) / fade : 1;
      o[at + i] += p[i] * g;
    }
    at += p.length - fade;
  });
  await actx.resume?.();
  return new Promise((resolve) => {
    const s = actx.createBufferSource(); s.buffer = out; s.connect(actx.destination);
    s.onended = () => resolve(true); s.start();
    setTimeout(() => resolve(true), (n / rate) * 1000 + 800);
  });
}
