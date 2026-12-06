// Guardians of Light reading circles (a halaqah): one Durable Object per room code (SQLite-backed, on the Workers Free
// plan), beside the Twin Doors and Noor Trail rooms on the same Worker (cloudflare/rooms.js).
// The host (a teacher, a parent, or a child who invited friends) picks a surah and a run of its ayahs. The readers take
// turns, one ayah each, in the order they joined: on a child's turn their own device's Sheikh listens to them
// (src/lib/engine.mjs); everyone else follows the ayah on their screen with their microphone off. Each ayah read lights
// a lantern on the path to the beacon, on every screen. Never a race and never a penalty: a reading the Sheikh finds
// unclear can be read once more, and a child who is stuck can pass the ayah to the next friend.
// Hear each other (on unless the host turns it off): the reader's voice is passed to the others through this room
// (src/lib/pairs/voice.mjs), only from the child whose turn it is; nobody else's microphone is ever passed on, and
// nothing is recorded. No chat of any kind, first names only, the host can remove a player, and a room is forgotten
// 3 hours after its last move.
const LIFE_MS = 3 * 3600e3, MAX_PLAYERS = 12, MAX_AYAHS = 40, GOOD = 70, AGAIN_BELOW = 50;
const cleanName = (v) => String(v ?? '').normalize('NFC').replace(/[^\p{L}\p{N} '\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
const rid = (n = 16) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => x.toString(16).padStart(2, '0')).join('');

export class CircleRoom {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.s = null; }

  async load() { if (!this.s) this.s = (await this.ctx.storage.get('s')) ?? null; return this.s; }
  async save() { await this.ctx.storage.put('s', this.s); await this.ctx.storage.setAlarm(this.s.expireAt); }

  async fetch(request) {
    const url = new URL(request.url);
    await this.load();
    if (url.pathname === '/init') {
      if (this.s && this.s.expireAt > Date.now()) return Response.json({ ok: false, taken: true });
      const b = await request.json();
      this.s = { code: b.code, hostKey: b.hostKey, phase: 'lobby', players: [], order: [], s: 1, a1: 1, a2: 7, k: 0, turn: 0, tries: 0, lit: [], turnId: 0,
        reading: false, hear: true, hostReads: false, round: 0, expireAt: Date.now() + LIFE_MS };
      await this.save();
      return Response.json({ ok: true });
    }
    if (request.headers.get('upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    const s = this.s;
    if (!s || s.expireAt < Date.now()) return new Response('No such room', { status: 404 });
    const pair = new WebSocketPair(), [client, server] = Object.values(pair);
    const key = url.searchParams.get('key'), pk = url.searchParams.get('pk');
    let me;
    if (key && key === s.hostKey) me = { host: true, pid: s.players.find((p) => p.host)?.id ?? null };
    else {
      let p = pk && s.players.find((x) => x.pk === pk && !x.host && !x.out);
      if (!p) {
        const name = cleanName(url.searchParams.get('name'));
        const why = !name ? 'Please write your first name.' : s.phase !== 'lobby' ? 'This circle has already started. Ask for the next one.'
          : s.players.filter((x) => !x.out).length >= MAX_PLAYERS ? 'This circle is full.' : '';
        if (why) { this.ctx.acceptWebSocket(server); server.send(JSON.stringify({ t: 'error', msg: why })); server.close(4000, 'refused'); return new Response(null, { status: 101, webSocket: client }); }
        p = { id: rid(4), pk: rid(), name: this.unique(name), host: false, out: false, read: 0, good: 0 };
        s.players.push(p);
      }
      me = { host: false, pid: p.id };
    }
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ ...me, n: 0, t0: Date.now() });
    const p = s.players.find((x) => x.id === me.pid);
    server.send(JSON.stringify({ t: 'you', host: me.host, pid: me.pid, pk: p?.pk ?? null, code: s.code }));
    s.expireAt = Date.now() + LIFE_MS;
    await this.save();
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  unique(name) {
    const taken = new Set(this.s.players.filter((p) => !p.out).map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let k = 2; ; k++) if (!taken.has(`${name} ${k}`.toLowerCase())) return `${name} ${k}`;
  }
  online() { const on = new Set(); for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a?.pid) on.add(a.pid); } return on; }
  ayahs() { return this.s.a2 - this.s.a1 + 1; }
  reader() { const s = this.s; return s.phase === 'play' ? s.order[s.turn] ?? null : null; }
  // the next reader who is still here (a reader who left is passed over)
  nextTurn() {
    const s = this.s, on = this.online();
    for (let i = 1; i <= s.order.length; i++) { const t = (s.turn + i) % s.order.length; if (on.has(s.order[t])) { s.turn = t; break; } }
    s.tries = 0; s.reading = false; s.turnId++;
  }
  vid(a) { return a.pid ?? (a.host ? 'host' : null); }
  view(a = {}) {
    const s = this.s, on = this.online(), reader = this.reader();
    const peers = [];
    for (const ws of this.ctx.getWebSockets()) { const b = ws.deserializeAttachment(); const id = b && this.vid(b); if (b?.vj && id && !peers.some((x) => x.id === id)) peers.push({ id, host: !!b.host, group: 'all' }); }
    return {
      t: 'state', phase: s.phase, code: s.code, s: s.s, a1: s.a1, a2: s.a2, k: s.k, ayah: s.a1 + s.k, turnId: s.turnId, tries: s.tries, reading: s.reading,
      reader, lit: s.lit, hear: s.hear, hostReads: s.hostReads, round: s.round, me: a.pid ?? null,
      players: s.players.filter((p) => !p.out).map((p) => ({ id: p.id, name: p.name, host: p.host, on: on.has(p.id), read: p.read ?? 0, good: p.good ?? 0, reader: s.order.includes(p.id) })),
      // the voice chat state src/lib/pairs/voice.mjs expects: everyone is muted except the child whose turn it is
      voice: { on: s.hear && s.phase === 'play', mode: 'open', ready: true, peers, muted: s.players.filter((p) => p.id !== reader).map((p) => p.id).concat(reader === 'host' ? [] : ['host']), me: this.vid(a) },
    };
  }
  broadcast(extra) {
    const msg = extra ? JSON.stringify(extra) : null;
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg ?? JSON.stringify(this.view(ws.deserializeAttachment() ?? {}))); } catch {} }
  }

  async webSocketMessage(ws, raw) {
    await this.load(); const s = this.s; if (!s) return;
    const a = ws.deserializeAttachment() ?? {}, now = Date.now();
    // the reader's voice: only from the child whose turn it is, to everyone else in the circle who joined the sound
    if (typeof raw !== 'string') {
      if (now - (a.vt0 ?? 0) > 1000) { a.vt0 = now; a.vn = 0; } if (++a.vn > 15) return; ws.serializeAttachment(a);
      const from = this.vid(a), bytes = new Uint8Array(raw);
      if (!s.hear || s.phase !== 'play' || !a.vj || !from || from !== this.reader() || bytes.length > 4000 || bytes[0] !== 0xA1) return;
      const id = new TextEncoder().encode(from), out = new Uint8Array(2 + id.length + bytes.length);
      out[0] = 0xA2; out[1] = id.length; out.set(id, 2); out.set(bytes, 2 + id.length);
      for (const w of this.ctx.getWebSockets()) { if (w === ws) continue; const b = w.deserializeAttachment(); if (b?.vj) { try { w.send(out); } catch {} } }
      return;
    }
    let m; try { m = JSON.parse(String(raw).slice(0, 2000)); } catch { return; }
    if (now - a.t0 > 1000) { a.t0 = now; a.n = 0; } if (++a.n > 6) return; ws.serializeAttachment(a);
    if (m.t === 'voice-join') { if (!this.vid(a)) return; a.vj = true; ws.serializeAttachment(a); this.broadcast(); return; }
    if (m.t === 'voice-leave') { a.vj = false; ws.serializeAttachment(a); this.broadcast(); return; }
    s.expireAt = now + LIFE_MS;
    const mine = s.phase === 'play' && a.pid && a.pid === this.reader() && (m.turnId | 0) === s.turnId;
    if (m.t === 'reading') { if (!mine) return; s.reading = true; }
    else if (m.t === 'result') {
      if (!mine) return;
      const words = Math.max(0, Math.min(400, m.words | 0)), first = Math.max(0, Math.min(words, m.first | 0)), pct = words ? Math.round((first / words) * 100) : 0;
      // nothing heard, or hard to follow, the first time: one more try
      if ((!words || pct < AGAIN_BELOW) && s.tries === 0) { s.tries = 1; s.reading = false; s.turnId++; }
      // still nothing heard (a microphone that does not work?): the ayah passes to the next friend
      else if (!words) this.nextTurn();
      else this.light(a.pid, pct);
    } else if (m.t === 'pass') {
      if (!mine && !(a.host && s.phase === 'play')) return;
      this.nextTurn();   // the same ayah, for the next friend
    } else if (!a.host) return;
    else if (m.t === 'setup' && s.phase === 'lobby') {
      const su = Math.max(1, Math.min(114, m.s | 0)), a1 = Math.max(1, m.a1 | 0), a2 = Math.max(a1, Math.min(a1 + MAX_AYAHS - 1, Math.min(286, m.a2 | 0)));
      Object.assign(s, { s: su, a1, a2 });
    } else if (m.t === 'hear') { s.hear = !!m.on; if (!s.hear) for (const w of this.ctx.getWebSockets()) { const b = w.deserializeAttachment(); if (b?.vj) { b.vj = false; w.serializeAttachment(b); } } }
    else if (m.t === 'hostread' && s.phase === 'lobby') {
      s.hostReads = !!m.on;
      if (s.hostReads && !s.players.some((p) => p.host && !p.out)) { const p = { id: rid(4), pk: rid(), name: this.unique(cleanName(m.name) || 'Teacher'), host: true, out: false, read: 0, good: 0 }; s.players.unshift(p); a.pid = p.id; }
      if (!s.hostReads) { s.players = s.players.filter((p) => !p.host); a.pid = null; }
      ws.serializeAttachment(a);
      ws.send(JSON.stringify({ t: 'you', host: true, pid: a.pid, pk: null, code: s.code }));
    } else if (m.t === 'kick') {
      const p = s.players.find((x) => x.id === m.id && !x.host); if (!p) return;
      const wasReader = this.reader() === p.id;
      p.out = true; s.order = s.order.filter((id) => id !== p.id);
      for (const w of this.ctx.getWebSockets()) if (w.deserializeAttachment()?.pid === p.id) { try { w.send(JSON.stringify({ t: 'error', msg: 'Your teacher has taken you out of this circle.' })); w.close(4001, 'removed'); } catch {} }
      if (s.phase === 'play') { if (!s.order.length) s.phase = 'over'; else { s.turn = s.turn % s.order.length; if (wasReader) { s.turn = (s.turn + s.order.length - 1) % s.order.length; this.nextTurn(); } } }
    } else if (m.t === 'start' && s.phase === 'lobby') {
      const on = this.online(), who = s.players.filter((p) => !p.out && on.has(p.id));
      if (!who.length) { ws.send(JSON.stringify({ t: 'error-soft', msg: 'Wait for at least one reader to join.' })); return; }
      Object.assign(s, { order: who.map((p) => p.id), k: 0, turn: 0, tries: 0, lit: [], reading: false, phase: 'play', round: s.round + 1 });
      s.turnId++;
      for (const p of s.players) { p.read = 0; p.good = 0; }
    } else if (m.t === 'end' && s.phase === 'play') { s.phase = 'over'; s.reading = false; }
    else if (m.t === 'again' && s.phase === 'over') { s.phase = 'lobby'; s.order = []; s.lit = []; s.k = 0; }
    else return;
    await this.save(); this.broadcast();
  }
  // an ayah is read: its lantern lights (golden when the Sheikh found it well read), and the next friend reads the next one
  light(pid, pct) {
    const s = this.s, p = s.players.find((x) => x.id === pid);
    s.lit.push({ a: s.a1 + s.k, by: pid, name: p?.name ?? '', good: pct >= GOOD });
    if (p) { p.read = (p.read ?? 0) + 1; if (pct >= GOOD) p.good = (p.good ?? 0) + 1; }
    s.k++;
    if (s.k >= this.ayahs()) { s.phase = 'over'; s.reading = false; s.turnId++; return; }
    this.nextTurn();
  }

  async alarm() {
    await this.load(); const s = this.s; if (!s) return;
    if (s.expireAt <= Date.now() + 50) { for (const ws of this.ctx.getWebSockets()) { try { ws.close(4002, 'room closed'); } catch {} } await this.ctx.storage.deleteAll(); this.s = null; return; }
    await this.save();
  }
  async webSocketClose(ws) {
    await this.load(); const s = this.s; if (!s) return;
    const a = ws.deserializeAttachment() ?? {};
    try { ws.close(); } catch {}
    // the reader has gone: the same ayah passes to the next friend (they keep their place if they come back)
    if (s.phase === 'play' && a.pid && a.pid === this.reader() && !this.online().has(a.pid)) this.nextTurn();
    await this.save(); this.broadcast();
  }
  async webSocketError(ws) { return this.webSocketClose(ws); }
}

// /api/circle/new and /api/circle/ws/<code>, called from cloudflare/rooms.js
const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const newCode = () => { const r = crypto.getRandomValues(new Uint8Array(6)); return Array.from(r.slice(0, 4), (x) => CODE_ABC[x % CODE_ABC.length]).join('') + '-' + String(10 + (r[4] * 256 + r[5]) % 90); };
const cleanCode = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^([A-Z]{4})(\d{2})$/, '$1-$2');

export async function circleApi(request, env, url, json, allowed) {
  if (!env.CIRCLE) return json(request, { error: 'Reading circles are not set up here yet.' }, 503);
  if (url.pathname === '/api/circle/new' && request.method === 'POST') {
    for (let k = 0; k < 6; k++) {
      const code = newCode(), hostKey = rid();
      const r = await env.CIRCLE.get(env.CIRCLE.idFromName(code)).fetch('https://room/init', { method: 'POST', body: JSON.stringify({ code, hostKey }) }).then((x) => x.json());
      if (r.ok) return json(request, { code, hostKey });
    }
    return json(request, { error: 'Could not open a circle. Please try again.' }, 503);
  }
  const m = /^\/api\/circle\/ws\/([A-Za-z0-9-]{6,8})$/.exec(url.pathname);
  if (m && request.headers.get('upgrade') === 'websocket') {
    const o = request.headers.get('origin');
    if (o && !allowed(o)) return new Response('Not allowed', { status: 403 });
    return env.CIRCLE.get(env.CIRCLE.idFromName(cleanCode(m[1]))).fetch(request);
  }
  return json(request, { error: 'Not found.' }, 404);
}
