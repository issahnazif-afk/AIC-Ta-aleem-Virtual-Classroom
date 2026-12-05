// Twin Doors sounds, made live with the Web Audio API (no files, nothing to license or download):
//   open    a soft wooden knock as a door swings open
//   match   a rising glass-bell arpeggio over a warm bloom, a shimmering chord and a shower of sparkles
//   miss    a gentle two-note marimba "oh-oh" that slides down: kind, never a buzzer
//   turn    two bright bells: it's your turn
//   win     a bell fanfare, a held major chord and a long sparkle shower
// Bells are built from inharmonic partials (like real glass and bronze), sent through a soft stereo reverb, with a
// compressor on the output so nothing is ever harsh. The sound button (sound on/off) is remembered on the device.
const KEY = 'tw-sound';
let ctx = null, out = null, wet = null;
export const soundOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const setSound = (on) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch {} };

// browsers only start sound after a tap: call this from the first tap
export function wake() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.25;
    comp.connect(ctx.destination);
    out = ctx.createGain(); out.gain.value = 0.85; out.connect(comp);
    // a soft hall: stereo noise that fades away, a little darker at the end
    const len = Math.floor(ctx.sampleRate * 2.6), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch); let lp = 0;
      for (let i = 0; i < len; i++) { const t = i / len; lp += ((Math.random() * 2 - 1) - lp) * (0.9 - 0.75 * t); d[i] = lp * Math.pow(1 - t, 3.2); }
    }
    const verb = ctx.createConvolver(); verb.buffer = ir;
    wet = ctx.createGain(); wet.gain.value = 0.42;
    wet.connect(verb); verb.connect(out);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

// one voice: an oscillator through an envelope, panned, to the dry mix and the hall
function voice(t, { type = 'sine', f, f2 = null, glide = 0, a = 0.004, d, v, pan = 0, verb = 1, lp = 0 }) {
  const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + (glide || d * 0.6));
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  let node = o;
  if (lp) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; fl.Q.value = 0.4; node.connect(fl); node = fl; }
  node.connect(g);
  let last = g; if (p) { p.pan.value = pan; g.connect(p); last = p; }
  last.connect(out);
  if (verb) { const s = ctx.createGain(); s.gain.value = verb; last.connect(s); s.connect(wet); }
  o.start(t); o.stop(t + d + 0.05);
}
// a glass/bronze bell: inharmonic partials, the high ones dying first
const BELL = [[1, 1, 1], [2.01, 0.42, 0.62], [2.76, 0.26, 0.45], [4.07, 0.14, 0.3], [5.43, 0.08, 0.2], [8.1, 0.035, 0.12]];
function bell(t, f, v = 0.2, d = 1.8, pan = 0) {
  for (const [m, amp, life] of BELL) if (f * m < 16000) voice(t, { f: f * m, v: v * amp, d: d * life, a: 0.003, pan, verb: 0.9 });
}
// a tiny bright ping, for sparkles
function ping(t, f, v, pan) { voice(t, { f, v, d: 0.09 + Math.random() * 0.16, a: 0.002, pan, verb: 1.2 }); voice(t, { f: f * 2.01, v: v * 0.3, d: 0.06, a: 0.002, pan, verb: 1 }); }
const SPARK = [2093, 2349, 2637, 3136, 3520, 4186, 4699, 5274]; // a high pentatonic, so sparkles never clash
function sparkles(t, n, spread, v = 0.05) {
  for (let k = 0; k < n; k++) { const x = Math.random(); ping(t + Math.pow(x, 1.4) * spread, SPARK[(Math.random() * SPARK.length) | 0] * (Math.random() < 0.2 ? 2 : 1), v * (1 - x * 0.6), Math.random() * 1.6 - 0.8); }
}
// a warm low swell under the bells
function bloom(t, f, v, d) { voice(t, { f, v, d, a: 0.09, verb: 0.6 }); voice(t, { type: 'triangle', f: f * 2, v: v * 0.35, d: d * 0.8, a: 0.12, verb: 0.6, lp: 1200 }); }
// a soft marimba bar (wood): a round fundamental, a quick fourth harmonic
function marimba(t, f, v, d = 0.45, f2 = null) {
  voice(t, { f, f2, glide: d * 0.7, v, d, a: 0.003, verb: 0.35, lp: 2400 });
  voice(t, { f: f * 4, f2: f2 ? f2 * 4 : null, glide: d * 0.7, v: v * 0.22, d: d * 0.25, a: 0.002, verb: 0.2 });
  voice(t, { type: 'triangle', f: f * 0.5, v: v * 0.35, d: d * 0.6, a: 0.006, verb: 0.2, lp: 600 });
}

const SOUNDS = {
  open(t) {
    // a wooden knock and the faint sigh of the door
    voice(t, { f: 310, f2: 180, glide: 0.07, v: 0.22, d: 0.13, a: 0.002, verb: 0.25, lp: 1500 });
    voice(t, { type: 'triangle', f: 760, f2: 420, glide: 0.05, v: 0.06, d: 0.07, a: 0.001, verb: 0.2 });
    voice(t + 0.02, { f: 1240, v: 0.025, d: 0.35, a: 0.05, verb: 1.1, pan: 0.3 });
  },
  match(t) {
    bloom(t, 196, 0.16, 1.4);                                              // G3 swell
    [784, 988, 1175, 1568, 1976].forEach((f, k) => bell(t + k * 0.07, f, 0.17 - k * 0.012, 2.2, -0.5 + k * 0.25)); // G B D G B
    [1568, 1976, 2349].forEach((f) => voice(t + 0.38, { f, v: 0.045, d: 2.4, a: 0.25, verb: 1.3 }));           // shimmer chord
    [1574, 1970].forEach((f) => voice(t + 0.38, { f, v: 0.03, d: 2.2, a: 0.3, verb: 1.3, pan: 0.6 }));          // a slow beating halo
    sparkles(t + 0.12, 22, 1.1, 0.05);
  },
  miss(t) {
    marimba(t, 392, 0.24, 0.42);              // G4
    marimba(t + 0.17, 311, 0.22, 0.6, 277);   // E♭4 sliding to C♯4: "oh-oh"
  },
  turn(t) { bell(t, 1175, 0.12, 1.2, -0.2); bell(t + 0.11, 1568, 0.12, 1.4, 0.2); },
  // sound reactions (a player taps one; it plays on every screen)
  cheer(t) {
    [1047, 1319, 1568, 2093].forEach((f, k) => bell(t + k * 0.055, f, 0.13, 1.4, -0.45 + k * 0.3));   // C E G C, quick and bright
    bell(t + 0.26, 2637, 0.08, 1.6, 0.5);
    sparkles(t + 0.1, 16, 0.7, 0.045);
  },
  goodtry(t) {
    // two warm wooden notes going up, then a soft bell: "you'll get it!"
    marimba(t, 523, 0.18, 0.4);
    marimba(t + 0.15, 659, 0.18, 0.5);
    bell(t + 0.32, 1047, 0.07, 1.2, 0.2);
  },
  hurry(t) {
    // a friendly wooden tick-tock, a little faster each time
    [0, 0.17, 0.32, 0.45, 0.56].forEach((d, k) => {
      const f = k % 2 ? 640 : 900;
      voice(t + d, { f, f2: f * 0.8, glide: 0.03, v: 0.16, d: 0.07, a: 0.001, verb: 0.15, lp: 3500, pan: k % 2 ? 0.35 : -0.35 });
      voice(t + d, { type: 'triangle', f: f * 2.4, v: 0.04, d: 0.03, a: 0.001, verb: 0.1, pan: k % 2 ? 0.35 : -0.35 });
    });
    bell(t + 0.7, 1568, 0.08, 0.9);
  },
  win(t) {
    bloom(t, 131, 0.2, 2.8);                                                                       // C3
    [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, k) => bell(t + k * 0.075, f, 0.16, 2.6, -0.6 + k * 0.2));
    [523, 659, 784, 1047].forEach((f, k) => voice(t + 0.6, { type: 'triangle', f, v: 0.05, d: 2.8, a: 0.2, verb: 1.1, lp: 3000, pan: -0.3 + k * 0.2 }));
    [1047, 1319, 1568].forEach((f, k) => bell(t + 0.62 + k * 0.02, f, 0.1, 3, -0.3 + k * 0.3));
    sparkles(t + 0.3, 46, 2.1, 0.055);
  },
};

export function play(name) {
  if (!soundOn() || !SOUNDS[name]) return;
  const c = wake(); if (!c) return;
  try { SOUNDS[name](c.currentTime + 0.02); } catch {}
}
