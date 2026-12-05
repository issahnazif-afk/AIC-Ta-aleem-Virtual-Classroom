// Twin Doors voice chat (live talk) in an online room, when the host turns it on.
// The voices travel through the room itself (cloudflare/pairs-room.js) over the room's own connection: no outside
// service, no account, and no child's device ever learns another's internet address. The microphone is taken at
// about 12 kHz, packed as 8-bit μ-law (telephone quality, ~100 kbit/s while talking), sent in 100 ms pieces only
// while the child is actually speaking, and played on the other devices with a short buffer. The room passes a piece
// only to the speaker's voice group, and never for a child the host has muted. Nothing is recorded.
// Echo: without a headset, the voices coming out of the speaker would go back into the microphone, so in open talk
// a child's microphone waits while someone else is talking (like a walkie-talkie); in hold to talk it sends only
// while the button is held.
//   const v = new Voice({ send, sendBinary, onChange }); await v.join(); v.update(state) on every state;
//   v.receive(buffer) on a binary message; v.setSelfMute(bool); v.hold(bool); v.leave().
export const voiceSupported = () => !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== 'undefined';

const CHUNK_S = 0.1, BUFFER_S = 0.14, SPEAK = 0.018, HANGOVER_MS = 450, TALK_MS = 400;

// μ-law (G.711): 16-bit samples ↔ 8-bit codes
function muEncode(f32) {
  const out = new Uint8Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    let s = Math.max(-1, Math.min(1, f32[i])) * 32635, sign = s < 0 ? 0x80 : 0; if (sign) s = -s;
    s += 132; let exp = 7; for (let m = 0x4000; (s & m) === 0 && exp > 0; m >>= 1) exp--;
    out[i] = ~(sign | (exp << 4) | ((s >> (exp + 3)) & 0x0f)) & 0xff;
  }
  return out;
}
const MU = new Float32Array(256);
for (let c = 0; c < 256; c++) { const u = ~c & 0xff, sign = u & 0x80, exp = (u >> 4) & 7, man = u & 0x0f; let s = ((man << 3) + 132) << exp; s -= 132; MU[c] = (sign ? -s : s) / 32768; }

// the capture worklet: downsamples the microphone by a whole factor and posts 100 ms pieces with their loudness
const WORKLET = `class Cap extends AudioWorkletProcessor {
  constructor(o) { super(); this.k = o.processorOptions.k; this.n = o.processorOptions.n; this.buf = new Float32Array(this.n); this.i = 0; this.acc = 0; this.c = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0]; if (!ch) return true;
    for (let j = 0; j < ch.length; j++) { this.acc += ch[j]; if (++this.c === this.k) { this.buf[this.i++] = this.acc / this.k; this.acc = 0; this.c = 0;
      if (this.i === this.n) { let e = 0; for (const x of this.buf) e += x * x; this.port.postMessage({ pcm: this.buf.slice(), rms: Math.sqrt(e / this.n) }); this.i = 0; } } }
    return true;
  }
}
registerProcessor('tw-cap', Cap);`;

export class Voice {
  constructor({ send, sendBinary, onChange }) {
    Object.assign(this, { send, sendBinary, onChange, mic: null, ctx: null, node: null, src: null, state: null, me: null, selfMute: false, holding: false, joined: false });
    this.sent = 0; this.got = 0;   // pieces sent and received (for the checks)
    this.lastLoud = 0; this.seq = 0; this.peers = new Map(); this.playingUntil = 0; this.meTalkingAt = 0; this.tick = 0;
  }
  async join() {
    this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC({ latencyHint: 'interactive' });
    await this.ctx.resume().catch(() => {});
    const k = Math.max(1, Math.round(this.ctx.sampleRate / 12000));
    this.rate = this.ctx.sampleRate / k;
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
    await this.ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url);
    this.src = this.ctx.createMediaStreamSource(this.mic);
    this.node = new AudioWorkletNode(this.ctx, 'tw-cap', { processorOptions: { k, n: Math.round(this.rate * CHUNK_S) } });
    this.node.port.onmessage = (e) => this.captured(e.data);
    // the worklet must run, but nothing of the microphone is played back here
    const silent = this.ctx.createGain(); silent.gain.value = 0;
    this.src.connect(this.node); this.node.connect(silent); silent.connect(this.ctx.destination);
    this.out = this.ctx.createGain(); this.out.gain.value = 1; this.out.connect(this.ctx.destination);
    this.joined = true;
    this.send({ t: 'voice-join' });
    this.tick = setInterval(() => this.changed(), 300);
    this.changed();
  }
  leave() {
    if (!this.joined) return;
    this.joined = false; clearInterval(this.tick);
    try { this.src?.disconnect(); this.node?.disconnect(); } catch {}
    this.mic?.getTracks().forEach((t) => t.stop()); this.mic = null;
    this.ctx?.close().catch(() => {}); this.ctx = null;
    this.peers.clear();
    this.send({ t: 'voice-leave' });
    this.changed();
  }
  update(st) {
    this.state = st; const v = st.voice; if (!v) return;
    this.me = v.me;
    if (this.joined && !v.on) { this.leave(); return; }
    this.changed();
  }
  get hostMuted() { return !!this.state?.voice?.muted.includes(this.me); }
  get mode() { return this.state?.voice?.mode ?? 'open'; }
  // may my microphone send right now?
  allowed() {
    if (!this.joined || this.selfMute || this.hostMuted || !this.state?.voice?.on) return false;
    if (this.mode === 'hold') return this.holding;
    return this.ctx.currentTime > this.playingUntil + 0.15;   // open talk: wait while someone else is talking
  }
  captured({ pcm, rms }) {
    const now = performance.now();
    if (rms > SPEAK) this.lastLoud = now;
    const speaking = this.mode === 'hold' ? this.holding : now - this.lastLoud < HANGOVER_MS;
    if (!speaking || !this.allowed()) return;
    this.meTalkingAt = now;
    // [0xA1][rate/10, 2 bytes][seq, 2 bytes][μ-law samples]
    const body = muEncode(pcm), msg = new Uint8Array(5 + body.length), dv = new DataView(msg.buffer);
    msg[0] = 0xA1; dv.setUint16(1, Math.round(this.rate / 10)); dv.setUint16(3, this.seq++ & 0xffff); msg.set(body, 5);
    this.sendBinary(msg.buffer); this.sent++;
  }
  // a piece of someone's voice, passed on by the room: [0xA2][id length][id][0xA1 piece]
  receive(buf) {
    if (!this.joined || !this.ctx) return;
    const u8 = new Uint8Array(buf); if (u8[0] !== 0xA2) return;
    const n = u8[1], id = new TextDecoder().decode(u8.subarray(2, 2 + n)), p = u8.subarray(2 + n);
    if (p[0] !== 0xA1 || id === this.me) return;
    const rate = new DataView(p.buffer, p.byteOffset).getUint16(1) * 10, codes = p.subarray(5);
    if (!codes.length || rate < 3000) return;
    this.got++;
    const ab = this.ctx.createBuffer(1, codes.length, rate), ch = ab.getChannelData(0);
    let e = 0; for (let i = 0; i < codes.length; i++) { ch[i] = MU[codes[i]]; e += ch[i] * ch[i]; }
    const peer = this.peers.get(id) ?? { next: 0, heard: 0 };
    const t = this.ctx.currentTime;
    // a short buffer smooths the network; if we fell behind, start again just ahead of now
    if (peer.next < t + 0.02 || peer.next > t + 0.8) peer.next = t + BUFFER_S;
    const s = this.ctx.createBufferSource(); s.buffer = ab; s.connect(this.out); s.start(peer.next);
    peer.next += ab.duration;
    if (Math.sqrt(e / codes.length) > SPEAK * 0.7) peer.heard = performance.now();
    this.peers.set(id, peer);
    this.playingUntil = Math.max(this.playingUntil, peer.next);
  }
  setSelfMute(on) { this.selfMute = !!on; this.changed(); }
  hold(on) { this.holding = !!on; this.changed(); }
  // who is talking now (me included), for the lights on the leaderboard and the host's list
  talking() {
    const now = performance.now(), out = new Set();
    for (const [id, p] of this.peers) if (now - p.heard < TALK_MS) out.add(id);
    if (now - this.meTalkingAt < TALK_MS && this.me) out.add(this.me);
    return out;
  }
  // the others in my voice group
  connected() {
    const v = this.state?.voice; if (!v || !this.joined) return [];
    const mine = v.peers.find((p) => p.id === this.me);
    return v.peers.filter((p) => p.id !== this.me && mine && (mine.group === '*' || p.group === '*' || (p.group === mine.group && p.group !== 'none'))).map((p) => p.id);
  }
  get selfMuteOn() { return this.selfMute; }
  changed() { this.onChange?.(this); }
}
