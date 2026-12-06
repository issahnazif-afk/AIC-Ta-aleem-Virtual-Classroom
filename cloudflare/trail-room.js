// Noor Trail race rooms: one Durable Object per room code (SQLite-backed, on the Workers Free plan), beside the Twin
// Doors rooms on the same Worker (cloudflare/rooms.js).
// An adult (the host: a teacher, a parent) opens a room and picks a land; the children join with the code and their
// first name, each on their own device. Everyone runs the same trail (the room hands out one seed, so the obstacles,
// stars and treasures are in the same places on every screen), and each child sees their friends' explorers running
// in the lanes beside them. The room only passes the runners' positions on (about five a second each); it keeps the
// finishing times, so the podium is the same on every screen. Nobody is knocked out: a runner who loses every heart
// gets up again and keeps running, and the podium also shows the stars the whole group found together.
// Safety for children, as in Twin Doors: no chat of any kind, first names only, the host can remove a player, and a
// room is closed and forgotten 3 hours after its last move. WebSockets use the hibernation API, so a quiet room costs
// nothing.
const LIFE_MS = 3 * 3600e3, COUNT_MS = 4000, MAX_RUNNERS = 12;
const LANDS = ['oasis', 'dunes', 'bazaar', 'caves', 'cliffs', 'light'];
const cleanName = (v) => String(v ?? '').normalize('NFC').replace(/[^\p{L}\p{N} '\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
const rid = (n = 16) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => x.toString(16).padStart(2, '0')).join('');
// a runner's look: boy or girl, and the outfit and skin swatches they picked (numbers only)
const cleanLook = (l = {}) => ({ girl: !!l.girl, outfit: Math.max(0, Math.min(5, l.outfit | 0)), skin: Math.max(0, Math.min(3, l.skin | 0)) });
const num = (v, lo, hi) => { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : 0; };

export class TrailRoom {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.s = null; this.pos = new Map(); }

  async load() { if (!this.s) this.s = (await this.ctx.storage.get('s')) ?? null; return this.s; }
  async save() {
    await this.ctx.storage.put('s', this.s);
    const s = this.s, due = [s.expireAt, s.phase === 'play' ? s.endAt : 0].filter(Boolean);
    await this.ctx.storage.setAlarm(Math.min(...due));
  }

  async fetch(request) {
    const url = new URL(request.url);
    await this.load();
    if (url.pathname === '/init') {
      if (this.s && this.s.expireAt > Date.now()) return Response.json({ ok: false, taken: true });
      const b = await request.json();
      this.s = { code: b.code, hostKey: b.hostKey, land: 'oasis', phase: 'lobby', players: [], racers: [], results: {}, seed: 0, metres: 0,
        t0: 0, endAt: 0, round: 0, hostPlays: false, expireAt: Date.now() + LIFE_MS };
      await this.save();
      return Response.json({ ok: true });
    }
    if (request.headers.get('upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    const s = this.s;
    if (!s || s.expireAt < Date.now()) return new Response('No such room', { status: 404 });
    const pair = new WebSocketPair(), [client, server] = Object.values(pair);
    const key = url.searchParams.get('key'), pk = url.searchParams.get('pk');
    let look = {}; try { look = JSON.parse(url.searchParams.get('look') || '{}'); } catch {}
    let me;
    if (key && key === s.hostKey) {
      me = { host: true, pid: s.players.find((p) => p.host)?.id ?? null };
      const hp = s.players.find((p) => p.host); if (hp) hp.look = cleanLook(look);
    } else {
      let p = pk && s.players.find((x) => x.pk === pk && !x.host && !x.out);
      if (!p) {
        const name = cleanName(url.searchParams.get('name'));
        const why = !name ? 'Please write your first name.' : s.phase !== 'lobby' ? 'This race has already started. Wait for the next race, then join again.'
          : s.players.filter((x) => !x.out).length >= MAX_RUNNERS ? 'This room is full.' : '';
        if (why) { this.ctx.acceptWebSocket(server); server.send(JSON.stringify({ t: 'error', msg: why })); server.close(4000, 'refused'); return new Response(null, { status: 101, webSocket: client }); }
        p = { id: rid(4), pk: rid(), name: this.unique(name), host: false, out: false, look: cleanLook(look) };
        s.players.push(p);
      } else p.look = cleanLook(look);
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
  active() { const on = this.online(); return this.s.players.filter((p) => !p.out && on.has(p.id)); }

  // the order: finished runners by time, then the rest by how far they have run
  standings() {
    const s = this.s;
    const rows = s.racers.map((id) => {
      const p = s.players.find((x) => x.id === id), r = s.results[id], q = this.pos.get(id);
      const done = !!r && !r.dnf;
      return { id, name: p?.name ?? '?', done, ms: done ? r.ms : 0, stars: r?.stars ?? q?.st ?? 0, tr: r?.tr ?? q?.tr ?? 0, dist: done ? s.metres : r?.dnf ? r.dist : Math.max(0, Math.round(-(q?.z ?? 0))) };
    });
    rows.sort((a, b) => (b.done - a.done) || (a.done ? a.ms - b.ms : b.dist - a.dist));
    rows.forEach((r, i) => (r.place = i + 1));
    return rows;
  }
  view(a = {}) {
    const s = this.s, on = this.online();
    return {
      t: 'state', phase: s.phase, code: s.code, land: s.land, seed: s.seed, metres: s.metres, t0: s.t0, endAt: s.endAt, now: Date.now(),
      round: s.round, hostPlays: s.hostPlays, me: a.pid ?? null,
      players: s.players.filter((p) => !p.out).map((p) => ({ id: p.id, name: p.name, host: p.host, on: on.has(p.id), look: p.look, racer: s.racers.includes(p.id) })),
      standings: s.phase === 'lobby' ? [] : this.standings(),
    };
  }
  broadcast(extra) {
    const msg = extra ? JSON.stringify(extra) : null;
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg ?? JSON.stringify(this.view(ws.deserializeAttachment() ?? {}))); } catch {} }
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string') return;
    await this.load(); const s = this.s; if (!s) return;
    const a = ws.deserializeAttachment() ?? {}, now = Date.now();
    let m; try { m = JSON.parse(String(raw).slice(0, 2000)); } catch { return; }
    // at most 10 messages a second from one screen (positions come about five times a second)
    if (now - a.t0 > 1000) { a.t0 = now; a.n = 0; } if (++a.n > 10) return; ws.serializeAttachment(a);

    // a runner's position: passed straight on to the others, never stored
    if (m.t === 'pos') {
      if (s.phase !== 'play' || !a.pid || !s.racers.includes(a.pid) || s.results[a.pid]) return;
      const q = { z: num(m.z, -100000, 10), x: num(m.x, -3, 3), y: num(m.y, 0, 5), sl: m.sl ? 1 : 0, st: num(m.st, 0, 100000) | 0, tr: num(m.tr, 0, 20) | 0, f: m.f ? 1 : 0 };
      this.pos.set(a.pid, q);
      const out = JSON.stringify({ t: 'p', id: a.pid, ...q });
      for (const w of this.ctx.getWebSockets()) if (w !== ws) { try { w.send(out); } catch {} }
      return;
    }
    s.expireAt = now + LIFE_MS;
    if (m.t === 'done') {
      if (s.phase !== 'play' || !a.pid || !s.racers.includes(a.pid) || s.results[a.pid]) return;
      const ms = now - s.t0;
      if (ms < (s.metres / 30) * 1000) return;   // faster than anyone can run: not counted
      s.results[a.pid] = { ms, stars: num(m.stars, 0, 100000) | 0, tr: num(m.tr, 0, 20) | 0, lost: num(m.lost, 0, 99) | 0 };
      const on = this.online();
      if (s.racers.every((id) => s.results[id] || !on.has(id))) this.finish();
      await this.save(); this.broadcast(); return;
    }
    if (!a.host) return;
    // the host's buttons
    if (m.t === 'hostplay' && s.phase === 'lobby') {
      s.hostPlays = !!m.on;
      if (s.hostPlays && !s.players.some((p) => p.host && !p.out)) { const p = { id: rid(4), pk: rid(), name: this.unique(cleanName(m.name) || 'Teacher'), host: true, out: false, look: cleanLook(m.look) }; s.players.unshift(p); a.pid = p.id; }
      if (!s.hostPlays) { s.players = s.players.filter((p) => !p.host); a.pid = null; }
      ws.serializeAttachment(a);
      ws.send(JSON.stringify({ t: 'you', host: true, pid: a.pid, pk: null, code: s.code }));
    } else if (m.t === 'land' && s.phase === 'lobby') {
      if (LANDS.includes(m.land)) s.land = m.land;
    } else if (m.t === 'kick') {
      const p = s.players.find((x) => x.id === m.id && !x.host); if (!p) return;
      p.out = true; s.racers = s.racers.filter((id) => id !== p.id);
      for (const w of this.ctx.getWebSockets()) if (w.deserializeAttachment()?.pid === p.id) { try { w.send(JSON.stringify({ t: 'error', msg: 'Your teacher has taken you out of this race.' })); w.close(4001, 'removed'); } catch {} }
    } else if (m.t === 'start' && s.phase === 'lobby') {
      const who = this.active();
      if (!who.length) { ws.send(JSON.stringify({ t: 'error-soft', msg: 'Wait for at least one runner to join.' })); return; }
      s.racers = who.map((p) => p.id); s.results = {}; this.pos.clear();
      s.metres = Math.round(num(m.metres, 300, 6000));
      s.seed = crypto.getRandomValues(new Uint32Array(1))[0] % 1e9;
      s.t0 = now + COUNT_MS;
      // the race ends by itself well after the slowest runner should be home
      s.endAt = s.t0 + Math.min(8 * 60e3, (s.metres / 6) * 1000 + 60e3);
      s.phase = 'play'; s.round++;
    } else if (m.t === 'end' && s.phase === 'play') {
      this.finish();
    } else if (m.t === 'again' && s.phase !== 'play') {
      s.phase = 'lobby'; s.racers = []; s.results = {}; s.t0 = s.endAt = 0; this.pos.clear();
    } else return;
    await this.save(); this.broadcast();
  }

  finish() {
    const s = this.s;
    // the order at the end goes into the results, so it stays after the room forgets the positions
    for (const r of this.standings()) if (!s.results[r.id]) s.results[r.id] = { ms: 0, stars: r.stars, tr: r.tr, dist: r.dist, lost: 0, dnf: true };
    s.phase = 'over'; s.endAt = 0;
  }

  async alarm() {
    await this.load(); const s = this.s; if (!s) return;
    const now = Date.now() + 50;
    if (s.expireAt <= now) { for (const ws of this.ctx.getWebSockets()) { try { ws.close(4002, 'room closed'); } catch {} } await this.ctx.storage.deleteAll(); this.s = null; return; }
    if (s.phase === 'play' && s.endAt && s.endAt <= now) { this.finish(); await this.save(); this.broadcast(); return; }
    await this.save();
  }

  async webSocketClose(ws) {
    await this.load(); const s = this.s; if (!s) return;
    try { ws.close(); } catch {}
    // everyone still here has finished: the race is over
    if (s.phase === 'play' && s.racers.length) {
      const on = this.online();
      if (s.racers.every((id) => s.results[id] || !on.has(id)) && Object.keys(s.results).length) this.finish();
    }
    await this.save(); this.broadcast();
  }
  async webSocketError(ws) { return this.webSocketClose(ws); }
}

// /api/trail/new and /api/trail/ws/<code>, called from cloudflare/rooms.js
const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const newCode = () => { const r = crypto.getRandomValues(new Uint8Array(6)); return Array.from(r.slice(0, 4), (x) => CODE_ABC[x % CODE_ABC.length]).join('') + '-' + String(10 + (r[4] * 256 + r[5]) % 90); };
const cleanCode = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^([A-Z]{4})(\d{2})$/, '$1-$2');

export async function trailApi(request, env, url, json, allowed) {
  if (!env.TRAIL) return json(request, { error: 'Race rooms are not set up here yet.' }, 503);
  if (url.pathname === '/api/trail/new' && request.method === 'POST') {
    for (let k = 0; k < 6; k++) {
      const code = newCode(), hostKey = rid();
      const r = await env.TRAIL.get(env.TRAIL.idFromName(code)).fetch('https://room/init', { method: 'POST', body: JSON.stringify({ code, hostKey }) }).then((x) => x.json());
      if (r.ok) return json(request, { code, hostKey });
    }
    return json(request, { error: 'Could not open a room. Please try again.' }, 503);
  }
  const m = /^\/api\/trail\/ws\/([A-Za-z0-9-]{6,8})$/.exec(url.pathname);
  if (m && request.headers.get('upgrade') === 'websocket') {
    const o = request.headers.get('origin');
    if (o && !allowed(o)) return new Response('Not allowed', { status: 403 });
    return env.TRAIL.get(env.TRAIL.idFromName(cleanCode(m[1]))).fetch(request);
  }
  return json(request, { error: 'Not found.' }, 404);
}
