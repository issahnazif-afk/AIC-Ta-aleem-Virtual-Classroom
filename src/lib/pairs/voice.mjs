// Twin Doors voice chat (live talk) in an online room, when the host turns it on.
// Audio goes device to device with WebRTC; the room (cloudflare/pairs-room.js) only passes the offers, answers and
// network candidates along, and hands out Cloudflare TURN relay credentials. Every connection is relay-only
// (iceTransportPolicy 'relay'), so a child's device never learns another child's internet address. Nothing is
// recorded. The host's mutes are obeyed by every listener: a muted child's voice is silenced on every other device,
// and their own microphone is switched off too.
//   const v = new Voice({ send, onChange }); await v.join(); v.setIce(...) on {t:'ice'}; v.update(state) on every
//   state; v.signal(from, data) on {t:'rtc'}; v.setSelfMute(bool); v.hold(bool) for hold to talk; v.leave().
export const voiceSupported = () => typeof RTCPeerConnection !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

export class Voice {
  constructor({ send, onChange }) {
    Object.assign(this, { send, onChange, mic: null, ice: null, relay: true, pcs: new Map(), me: null, state: null, selfMute: false, holding: false, levels: new Map(), joined: false });
    this.audioCtx = null; this.tick = 0;
  }
  // ask for the microphone (a tap must start this) and tell the room we are in
  async join() {
    this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
    this.joined = true;
    const AC = window.AudioContext || window.webkitAudioContext; if (AC && !this.audioCtx) this.audioCtx = new AC();
    await this.audioCtx?.resume?.().catch(() => {});
    this.watch('me', this.mic);
    this.applyMic();
    this.send({ t: 'voice-join' });
    this.tick = setInterval(() => this.measure(), 200);
    this.changed();
  }
  setIce(servers, relay = true) { this.ice = servers; this.relay = relay; if (this.state) this.update(this.state); }
  leave() {
    this.joined = false; clearInterval(this.tick);
    for (const id of [...this.pcs.keys()]) this.drop(id);
    this.mic?.getTracks().forEach((t) => t.stop()); this.mic = null;
    this.levels.clear();
    this.send({ t: 'voice-leave' });
    this.changed();
  }
  // the room's state: who is in voice and in my group, the mode, and the host's mutes
  update(st) {
    this.state = st;
    const v = st.voice; if (!v) return;
    this.me = v.me;
    if (this.joined && !v.on) { this.leave(); return; }
    if (!this.joined || !this.ice) { this.changed(); return; }
    const mine = v.peers.find((p) => p.id === this.me);
    const want = new Set(v.peers.filter((p) => p.id !== this.me && mine && (mine.group === '*' || p.group === '*' || (p.group === mine.group && p.group !== 'none'))).map((p) => p.id));
    for (const id of [...this.pcs.keys()]) if (!want.has(id)) this.drop(id);
    // the one with the smaller id makes the offer, so two devices never both call
    for (const id of want) if (!this.pcs.has(id) && this.me < id) this.call(id);
    for (const [id, c] of this.pcs) if (c.audio) c.audio.muted = v.muted.includes(id);
    this.applyMic();
    this.changed();
  }
  // my microphone is live only if: I have not muted myself, the host has not muted me, and in hold to talk, I am holding
  applyMic() {
    const v = this.state?.voice, track = this.mic?.getAudioTracks()[0];
    if (!track) return;
    const hostMuted = !!v?.muted.includes(this.me);
    track.enabled = !hostMuted && !this.selfMute && (v?.mode !== 'hold' || this.holding);
  }
  setSelfMute(on) { this.selfMute = !!on; this.applyMic(); this.changed(); }
  hold(on) { this.holding = !!on; this.applyMic(); this.changed(); }
  get micLive() { return !!this.mic?.getAudioTracks()[0]?.enabled; }

  pc(id) {
    let c = this.pcs.get(id);
    if (c) return c;
    const pc = new RTCPeerConnection({ iceServers: this.ice ?? [], iceTransportPolicy: this.relay ? 'relay' : 'all' });
    c = { pc, audio: null, queue: [], ready: false };
    this.pcs.set(id, c);
    this.mic?.getTracks().forEach((t) => pc.addTrack(t, this.mic));
    pc.onicecandidate = (e) => { if (e.candidate) this.send({ t: 'rtc', to: id, data: { ice: e.candidate.toJSON() } }); };
    pc.ontrack = (e) => {
      if (!c.audio) { c.audio = new Audio(); c.audio.autoplay = true; c.audio.playsInline = true; }
      c.audio.srcObject = e.streams[0];
      c.audio.muted = !!this.state?.voice?.muted.includes(id);
      c.audio.play().catch(() => {});
      this.watch(id, e.streams[0]);
    };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) { this.drop(id); if (this.state) setTimeout(() => this.state && this.update(this.state), 1500); } this.changed(); };
    return c;
  }
  async call(id) {
    const c = this.pc(id);
    const offer = await c.pc.createOffer({ offerToReceiveAudio: true });
    await c.pc.setLocalDescription(offer);
    this.send({ t: 'rtc', to: id, data: { sdp: c.pc.localDescription.toJSON() } });
  }
  // a message from another device, passed on by the room
  async signal(from, data) {
    if (!this.joined || !this.ice) return;
    const c = this.pc(from);
    try {
      if (data.sdp) {
        await c.pc.setRemoteDescription(data.sdp);
        c.ready = true;
        for (const x of c.queue.splice(0)) await c.pc.addIceCandidate(x).catch(() => {});
        if (data.sdp.type === 'offer') {
          await c.pc.setLocalDescription(await c.pc.createAnswer());
          this.send({ t: 'rtc', to: from, data: { sdp: c.pc.localDescription.toJSON() } });
        }
      } else if (data.ice) {
        if (c.ready) await c.pc.addIceCandidate(data.ice).catch(() => {}); else c.queue.push(data.ice);
      }
    } catch {}
  }
  drop(id) {
    const c = this.pcs.get(id); if (!c) return;
    try { c.pc.close(); } catch {}
    if (c.audio) { c.audio.srcObject = null; }
    this.pcs.delete(id); this.levels.delete(id);
  }
  // who is talking right now: a level meter on each voice (and mine)
  watch(id, stream) {
    if (!this.audioCtx) return;
    try {
      const src = this.audioCtx.createMediaStreamSource(stream), an = this.audioCtx.createAnalyser();
      an.fftSize = 512; src.connect(an);
      this.levels.set(id, { an, buf: new Uint8Array(an.fftSize), talking: false });
    } catch {}
  }
  measure() {
    let changed = false;
    for (const [id, L] of this.levels) {
      L.an.getByteTimeDomainData(L.buf);
      let sum = 0; for (const x of L.buf) { const d = (x - 128) / 128; sum += d * d; }
      const rms = Math.sqrt(sum / L.buf.length);
      const silenced = id === 'me' ? !this.micLive : !!this.state?.voice?.muted.includes(id);
      const talking = !silenced && rms > 0.02;
      if (talking !== L.talking) { L.talking = talking; changed = true; }
    }
    if (changed) this.changed();
  }
  talking() { const out = new Set(); for (const [id, L] of this.levels) if (L.talking) out.add(id === 'me' ? this.me : id); return out; }
  connected() { return [...this.pcs.entries()].filter(([, c]) => c.pc.connectionState === 'connected').map(([id]) => id); }
  changed() { this.onChange?.(this); }
}
