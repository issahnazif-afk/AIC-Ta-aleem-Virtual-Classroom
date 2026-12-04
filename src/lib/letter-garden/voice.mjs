// The Letter Garden's voice: a line is a list of parts (rules.mjs). English sentences are said in the Sheikh's voice
// (src/lib/narration.mjs: his recording, or the browser's voice until it is recorded); letters and sounds play
// Ta'aleem's own Arabic clips. One line at a time: a new line stops the one before.
import { narrate, hush } from '../narration.mjs';
import { u } from '../url.mjs';

const KEY = 'letter-garden-sound';
let muted = (() => { try { return localStorage.getItem(KEY) === 'off'; } catch { return false; } })();
export const isMuted = () => muted;
export function setMuted(v) { muted = v; try { localStorage.setItem(KEY, v ? 'off' : 'on'); } catch {} if (v) stop(); }

let turn = 0, audio = null;
export function stop() { turn++; try { audio?.pause(); } catch {} audio = null; hush(); }
export function clip(name) {
  return new Promise((res) => {
    try { audio?.pause(); } catch {}
    const a = new Audio(u(`audio/voice/${name}.mp3`)); audio = a;
    const done = () => { a.onended = a.onerror = a.onpause = null; res(); };
    a.onended = done; a.onerror = done; a.onpause = done;
    a.play().catch(done);
  });
}
const english = (text) => new Promise((res) => {
  let over = false; const done = () => { if (!over) { over = true; res(); } };
  narrate(text, { voice: 'sheikh', onEnd: done }).catch(done);
  setTimeout(done, 1200 + text.length * 110);   // never wait for ever on a voice that does not answer
});
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// say a line; resolves when it has been said (or stopped)
export async function speak(parts) {
  stop(); const me = turn;
  if (muted) return pause(400);
  for (const p of parts) {
    if (me !== turn) return;
    if (typeof p === 'string') await english(p); else await clip(p.clip);
    if (me !== turn) return;
    await pause(120);
  }
}
// the line as shown: English text, letters in Arabic type
export function show(parts, host) {
  host.replaceChildren(...parts.flatMap((p, i) => {
    const sp = i ? [document.createTextNode(' ')] : [];
    if (typeof p === 'string') return [...sp, document.createTextNode(p)];
    const s = document.createElement('span'); s.className = 'lg-ar'; s.lang = 'ar'; s.dir = 'rtl'; s.textContent = p.ar;
    return [...sp, s];
  }));
}
