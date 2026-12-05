// Twin Doors online rooms: one Durable Object per room code (SQLite-backed, on the Workers Free plan).
// The room holds the board, so a card's face is only sent to the players once it is turned over. An adult (the host:
// a teacher, a parent) opens the room from a stage, the players join with the code and their first name, and take
// turns on one shared board: a pair found keeps the turn, a miss passes it on. Every change is sent to everyone, so
// the live leaderboard moves on every screen as the game goes.
// Safety for children: no chat (a few set words only), first names only, the host can remove a player, a room is
// closed and forgotten 3 hours after its last move. WebSockets use the hibernation API, so a quiet room costs nothing.
import { newGame, flip, settle, passTurn, standings, MAX_PLAYERS } from '../src/lib/pairs/rules.mjs';

const TURN_MS = 30000, MISS_MS = 1800, LIFE_MS = 3 * 3600e3;
export const REACTIONS = ['MashaAllah!', 'Well done!', 'Good try!', 'Your turn!', 'Bismillah'];
const cleanName = (v) => String(v ?? '').normalize('NFC').replace(/[^\p{L}\p{N} '\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
const rid = (n = 16) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => x.toString(16).padStart(2, '0')).join('');

export class PairsRoom {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.s = null; }

  async load() { if (!this.s) this.s = (await this.ctx.storage.get('s')) ?? null; return this.s; }
  async save() { await this.ctx.storage.put('s', this.s); await this.schedule(); }
  async schedule() {
    const s = this.s; if (!s) return;
    const due = [s.expireAt, s.missAt, s.turnAt].filter(Boolean);
    if (due.length) await this.ctx.storage.setAlarm(Math.min(...due));
  }

  async fetch(request) {
    const url = new URL(request.url);
    await this.load();
    if (url.pathname === '/init') {
      if (this.s && this.s.expireAt > Date.now()) return Response.json({ ok: false, taken: true });
      const b = await request.json();
      this.s = { code: b.code, hostKey: b.hostKey, stage: b.stage, cards: b.cards, phase: 'lobby', players: [], game: null, hostPlays: false, expireAt: Date.now() + LIFE_MS, missAt: 0, turnAt: 0, round: 0 };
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
      let p = pk && s.players.find((x) => x.pk === pk && !x.host);
      if (!p) {
        const name = cleanName(url.searchParams.get('name'));
        const why = !name ? 'Please write your first name.' : s.phase !== 'lobby' ? 'This game has already started. Ask your teacher to start a new one.'
          : s.players.length >= MAX_PLAYERS ? 'This room is full.' : '';
        if (why) { this.ctx.acceptWebSocket(server); server.send(JSON.stringify({ t: 'error', msg: why })); server.close(4000, 'refused'); return new Response(null, { status: 101, webSocket: client }); }
        p = { id: rid(4), pk: rid(), name: this.unique(name), host: false, out: false };
        s.players.push(p);
      }
      me = { host: false, pid: p.id };
    }
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ ...me, n: 0, t0: Date.now() });
    const p = s.players.find((x) => x.id === me.pid);
    server.send(JSON.stringify({ t: 'you', host: me.host, pid: me.pid, pk: p?.pk ?? null, code: s.code, reactions: REACTIONS }));
    s.expireAt = Date.now() + LIFE_MS;
    await this.save();
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  unique(name) {
    const taken = new Set(this.s.players.map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let k = 2; ; k++) if (!taken.has(`${name} ${k}`.toLowerCase())) return `${name} ${k}`;
  }
  online() { const on = new Set(); for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a?.pid) on.add(a.pid); } return on; }
  present() { const on = this.online(); return (gp) => on.has(gp.id) && !this.s.players.find((p) => p.id === gp.id)?.out; }

  view() {
    const s = this.s, g = s.game, on = this.online();
    const players = s.players.filter((p) => !p.out).map((p) => {
      const gp = g?.players.find((x) => x.id === p.id);
      return { id: p.id, name: p.name, host: p.host, on: on.has(p.id), pairs: gp?.pairs ?? 0, misses: gp?.misses ?? 0, inGame: !!gp };
    });
    return {
      t: 'state', phase: s.phase, code: s.code, stage: s.stage, round: s.round, hostPlays: s.hostPlays, players,
      cards: g ? g.cards.map((c, i) => ({ gone: c.gone, by: c.by ?? null, face: g.open.includes(i) || c.gone ? c.face : null })) : s.cards.map(() => ({ gone: false, face: null })),
      open: g?.open ?? [], turn: g ? g.players[g.turn]?.id ?? null : null, moves: g?.moves ?? 0,
      turnAt: s.turnAt || 0, now: Date.now(),
      standings: g ? standings(g).map((r) => ({ id: r.id, name: r.name, pairs: r.pairs, misses: r.misses, place: r.place })) : [],
    };
  }
  broadcast(extra) {
    const msg = JSON.stringify(extra ?? this.view());
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg); } catch {} }
  }

  async webSocketMessage(ws, raw) {
    await this.load(); const s = this.s; if (!s) return;
    const a = ws.deserializeAttachment() ?? {};
    // at most 4 messages a second from one screen
    const now = Date.now(); if (now - a.t0 > 1000) { a.t0 = now; a.n = 0; } if (++a.n > 4) return; ws.serializeAttachment(a);
    let m; try { m = JSON.parse(String(raw).slice(0, 20000)); } catch { return; }
    s.expireAt = now + LIFE_MS;
    if (m.t === 'flip') return this.onFlip(a, m.i | 0);
    if (m.t === 'react') { if (REACTIONS.includes(m.r)) { const p = s.players.find((x) => x.id === a.pid); this.broadcast({ t: 'react', name: p?.name ?? 'Teacher', r: m.r }); } return; }
    if (!a.host) return;
    // the host's buttons
    if (m.t === 'hostplay' && s.phase === 'lobby') {
      s.hostPlays = !!m.on;
      if (s.hostPlays && !s.players.some((p) => p.host)) { const p = { id: rid(4), pk: rid(), name: this.unique(cleanName(m.name) || 'Teacher'), host: true, out: false }; s.players.unshift(p); a.pid = p.id; }
      if (!s.hostPlays) { s.players = s.players.filter((p) => !p.host); a.pid = null; }
      ws.serializeAttachment(a);
      ws.send(JSON.stringify({ t: 'you', host: true, pid: a.pid, pk: null, code: s.code, reactions: REACTIONS }));
    } else if (m.t === 'kick') {
      const p = s.players.find((x) => x.id === m.id && !x.host); if (!p) return;
      p.out = true;
      for (const w of this.ctx.getWebSockets()) if (w.deserializeAttachment()?.pid === p.id) { try { w.send(JSON.stringify({ t: 'error', msg: 'Your teacher has taken you out of this game.' })); w.close(4001, 'removed'); } catch {} }
      if (s.game && s.game.players[s.game.turn]?.id === p.id) this.nextTurn();
    } else if (m.t === 'start' && s.phase !== 'play') {
      if (Array.isArray(m.cards) && m.cards.length >= 4 && m.cards.length <= 40) { s.cards = m.cards; if (m.stage) s.stage = m.stage; }
      const on = this.online(), who = s.players.filter((p) => !p.out && on.has(p.id));
      if (who.length < 1) { ws.send(JSON.stringify({ t: 'error', msg: 'Wait for at least one player to join.' })); return; }
      // the doors are placed by the room, not by the host's screen
      const cards = shuffleCards(s.cards);
      s.game = newGame(cards, who); s.phase = 'play'; s.round++; s.missAt = 0; s.turnAt = now + TURN_MS;
    } else if (m.t === 'end') { s.phase = 'over'; s.turnAt = 0; s.missAt = 0; }
    await this.save(); this.broadcast();
  }

  async onFlip(a, i) {
    const s = this.s, g = s.game;
    if (s.phase !== 'play' || !g || s.missAt) return;
    if (g.players[g.turn]?.id !== a.pid) return;
    const r = flip(g, i);
    if (!r.ok) return;
    if (r.kind === 'match') { g.cards[r.i].by = g.cards[r.j].by = a.pid; s.turnAt = Date.now() + TURN_MS; }
    if (r.kind === 'miss') { s.missAt = Date.now() + MISS_MS; s.turnAt = 0; }
    if (g.over) { s.phase = 'over'; s.turnAt = 0; }
    await this.save(); this.broadcast();
  }
  nextTurn() { const s = this.s; settle(s.game, this.present()); s.missAt = 0; s.turnAt = Date.now() + TURN_MS; }

  async alarm() {
    await this.load(); const s = this.s; if (!s) return;
    const now = Date.now();
    if (s.expireAt <= now) { for (const ws of this.ctx.getWebSockets()) { try { ws.close(4002, 'room closed'); } catch {} } await this.ctx.storage.deleteAll(); this.s = null; return; }
    if (s.phase === 'play' && s.missAt && s.missAt <= now + 50) this.nextTurn();
    else if (s.phase === 'play' && s.turnAt && s.turnAt <= now + 50) {
      // out of time: a card left open is turned down, and the next player goes
      s.game.open = []; passTurn(s.game, this.present()); s.turnAt = now + TURN_MS;
    }
    await this.save(); this.broadcast();
  }

  async webSocketClose(ws) {
    await this.load(); const s = this.s; if (!s) return;
    const a = ws.deserializeAttachment() ?? {};
    try { ws.close(); } catch {}
    // the player whose turn it was has gone: pass the turn on (they keep their place and pairs if they come back)
    if (s.phase === 'play' && s.game && s.game.players[s.game.turn]?.id === a.pid && !this.online().has(a.pid)) { if (!s.missAt) { s.game.open = []; passTurn(s.game, this.present()); s.turnAt = Date.now() + TURN_MS; } }
    await this.save(); this.broadcast();
  }
  async webSocketError(ws) { return this.webSocketClose(ws); }
}

function shuffleCards(cards) {
  const a = cards.map((c) => ({ pair: c.pair, face: c.face }));
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a.map((c, i) => ({ id: i, ...c }));
}

// /api/pairs/new and /api/pairs/ws/<code>, called from cloudflare/worker.js
const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const newCode = () => { const r = crypto.getRandomValues(new Uint8Array(6)); return Array.from(r.slice(0, 4), (x) => CODE_ABC[x % CODE_ABC.length]).join('') + '-' + String(10 + (r[4] * 256 + r[5]) % 90); };
export const cleanCode = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^([A-Z]{4})(\d{2})$/, '$1-$2');

export async function pairsApi(request, env, url, json, allowed) {
  if (!env.PAIRS) return json(request, { error: 'Online rooms are not set up here yet.' }, 503);
  if (url.pathname === '/api/pairs/new' && request.method === 'POST') {
    let b; try { b = await request.json(); } catch { return json(request, { error: 'Send the room as JSON.' }, 400); }
    const cards = Array.isArray(b.cards) ? b.cards.slice(0, 40).map((c) => ({ pair: c.pair | 0, face: cleanFace(c.face) })) : [];
    if (cards.length < 4) return json(request, { error: 'A room needs at least two pairs.' }, 400);
    const stage = { id: String(b.stage?.id ?? '').slice(0, 8), title: String(b.stage?.title ?? '').slice(0, 60), line: String(b.stage?.line ?? '').slice(0, 160), level: b.stage?.level | 0 };
    for (let k = 0; k < 6; k++) {
      const code = newCode(), hostKey = rid();
      const r = await env.PAIRS.get(env.PAIRS.idFromName(code)).fetch('https://room/init', { method: 'POST', body: JSON.stringify({ code, hostKey, stage, cards }) }).then((x) => x.json());
      if (r.ok) return json(request, { code, hostKey });
    }
    return json(request, { error: 'Could not open a room. Please try again.' }, 503);
  }
  const m = /^\/api\/pairs\/ws\/([A-Za-z0-9-]{6,8})$/.exec(url.pathname);
  if (m && request.headers.get('upgrade') === 'websocket') {
    const o = request.headers.get('origin');
    if (o && !allowed(o)) return new Response('Not allowed', { status: 403 });
    const code = cleanCode(m[1]);
    return env.PAIRS.get(env.PAIRS.idFromName(code)).fetch(request);
  }
  return json(request, { error: 'Not found.' }, 404);
}
function cleanFace(f = {}) {
  const t = (v, n) => String(v ?? '').slice(0, n);
  const h = f.hear && typeof f.hear === 'object' ? (f.hear.letter ? { letter: t(f.hear.letter, 2) } : f.hear.id ? { id: t(f.hear.id, 40), ar: t(f.hear.ar, 40) } : f.hear.ref ? { ref: t(f.hear.ref, 12) } : null) : null;
  return { show: t(f.show, 80), sub: f.sub ? t(f.sub, 60) : undefined, ar: !!f.ar, latin: !!f.latin, small: !!f.small, hear: h };
}
