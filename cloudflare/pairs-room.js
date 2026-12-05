// Twin Doors online rooms: one Durable Object per room code (SQLite-backed, on the Workers Free plan).
// The room holds the boards, so a card's face is only sent to a player once it is turned over. An adult (the host:
// a teacher, a parent) opens the room from a stage, the players join with the code and their first name, and the host
// chooses how to play:
//   turns   one shared board, everyone takes turns: a pair keeps the turn, a miss passes it on
//   race    teams (or everyone alone) race on their own copy of the same board; inside a team its members take
//           turns; the first team to find every pair wins
//   class   the whole class on one board against the clock: anyone may open a door, and whoever opens the first door
//           opens the second; the class tries to beat its best time
// Every change goes to everyone, so the live leaderboard moves on every screen as the game goes.
// Voice chat (live talk), only when the host turns it on: the room introduces the devices to each other (WebRTC
// offers, answers and network candidates pass through here, nothing else), and the audio itself goes device to
// device through Cloudflare's TURN relay only (the room hands out short-lived relay credentials, so no child's
// device ever learns another's internet address). Nothing is recorded or stored. The host picks open talk or hold to
// talk, can mute anyone or everyone (every listener's device obeys, so a mute cannot be undone by the child), and
// hears every team; in a team race the children hear only their own team while playing.
// Safety for children: no text chat (a few set words only), first names only, the host can remove a player, a room is
// closed and forgotten 3 hours after its last move. WebSockets use the hibernation API, so a quiet room costs nothing.
import { newGame, flip, settle, passTurn, standings, MAX_PLAYERS } from '../src/lib/pairs/rules.mjs';

const TURN_MS = 30000, HOLD_MS = 10000, MISS_MS = 1800, LIFE_MS = 3 * 3600e3;
// sound reactions: a player taps one and it plays on every screen (the Sheikh's own clips, or bells); nothing a player
// says or types is ever sent. At most one every 1.5 s from a screen; the host can turn them off for the room.
export const REACTIONS = ['mashaallah', 'jayyid', 'yay', 'goodtry', 'hurry', 'yourturn'];
export const MODES = ['turns', 'race', 'class'];
export const TEAM_NAMES = ['Palms', 'Lanterns', 'Stars', 'Crescents'];
const cleanName = (v) => String(v ?? '').normalize('NFC').replace(/[^\p{L}\p{N} '\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
const rid = (n = 16) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => x.toString(16).padStart(2, '0')).join('');

export class PairsRoom {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.s = null; }

  async load() { if (!this.s) this.s = (await this.ctx.storage.get('s')) ?? null; return this.s; }
  async save() { await this.ctx.storage.put('s', this.s); await this.schedule(); }
  async schedule() {
    const s = this.s; if (!s) return;
    const due = [s.expireAt, ...(s.games ?? []).flatMap((G) => [G.missAt, G.turnAt, G.holdAt])].filter(Boolean);
    if (due.length) await this.ctx.storage.setAlarm(Math.min(...due));
  }

  async fetch(request) {
    const url = new URL(request.url);
    await this.load();
    if (url.pathname === '/init') {
      if (this.s && this.s.expireAt > Date.now()) return Response.json({ ok: false, taken: true });
      const b = await request.json();
      this.s = { code: b.code, hostKey: b.hostKey, stage: b.stage, cards: b.cards, phase: 'lobby', players: [], games: [], mode: 'turns', teams: 2,
        hostPlays: false, reactOn: true, voice: { on: false, mode: 'open' }, vmuted: [], expireAt: Date.now() + LIFE_MS, round: 0, winner: null, best: null };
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
        const why = !name ? 'Please write your first name.' : s.phase !== 'lobby' ? 'This game has already started. Ask your teacher to start a new one.'
          : s.players.filter((x) => !x.out).length >= MAX_PLAYERS * 4 ? 'This room is full.' : '';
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
    const taken = new Set(this.s.players.filter((p) => !p.out).map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let k = 2; ; k++) if (!taken.has(`${name} ${k}`.toLowerCase())) return `${name} ${k}`;
  }
  online() { const on = new Set(); for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a?.pid) on.add(a.pid); } return on; }
  present() { const on = this.online(); return (gp) => on.has(gp.id) && !this.s.players.find((p) => p.id === gp.id)?.out; }
  active() { const on = this.online(); return this.s.players.filter((p) => !p.out && on.has(p.id)); }
  // teams for a race: in join order, dealt round the teams (teams 0 = everyone alone)
  teamsFor(list) {
    const s = this.s, n = s.teams === 0 ? list.length : Math.max(1, Math.min(s.teams, list.length));
    const out = Array.from({ length: n }, (_, k) => ({ k, name: s.teams === 0 ? list[k].name : `Team ${TEAM_NAMES[k] ?? k + 1}`, members: [] }));
    list.forEach((p, j) => out[j % n].members.push(p));
    return out;
  }
  // voice: a screen's voice id (its player id, or 'host' for a host who is not playing), and its group: the host
  // hears everyone; in a race that is being played, a child talks with their own team; otherwise with everyone
  vid(a) { return a.pid ?? (a.host ? 'host' : null); }
  vgroup(a) {
    if (a.host) return '*';
    const s = this.s;
    if (s.mode === 'race' && s.phase === 'play') { const G = this.gameOf(a.pid); return G ? 't' + G.k : 'none'; }
    return 'all';
  }
  together(a, b) { const x = this.vgroup(a), y = this.vgroup(b); return x === '*' || y === '*' || (x === y && x !== 'none'); }
  voicePeers() {
    const out = new Map();
    for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); const id = a && this.vid(a); if (a?.vj && id && !out.has(id)) out.set(id, { id, host: !!a.host, group: this.vgroup(a) }); }
    return [...out.values()];
  }
  turnReady() { return !!(this.env.TURN_KEY_ID && this.env.TURN_KEY_TOKEN); }
  // local testing only (npx wrangler dev --var VOICE_DIRECT:1): no relay, devices on this computer connect directly.
  // Never set on the live Worker, where voice works only through the relay.
  direct() { return !this.turnReady() && this.env.VOICE_DIRECT === '1'; }
  // short-lived relay credentials from Cloudflare TURN (the key and its token are secrets of this Worker)
  async iceServers() {
    if (!this.turnReady()) return this.direct() ? [] : null;
    if (this.ice && this.ice.until > Date.now()) return this.ice.servers;
    const call = (path) => fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${this.env.TURN_KEY_ID}/credentials/${path}`, { method: 'POST', headers: { authorization: `Bearer ${this.env.TURN_KEY_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify({ ttl: 7200 }) });
    let r = await call('generate-ice-servers'); if (!r.ok) r = await call('generate');
    if (!r.ok) return null;
    const b = await r.json();
    const servers = [b.iceServers].flat().filter(Boolean).map((x) => ({ urls: x.urls, username: x.username, credential: x.credential }));
    this.ice = { servers, until: Date.now() + 3600e3 };
    return servers;
  }
  gameOf(pid) { return this.s.games.find((G) => G.g.players.some((p) => p.id === pid)) ?? null; }

  // what one screen sees: its own team's board (faces only once turned), and everyone's progress
  view(a = {}) {
    const s = this.s, on = this.online();
    const mine = a.pid ? this.gameOf(a.pid) : null;
    const G = mine ?? (s.mode !== 'race' ? s.games[0] : null);
    const teamOf = new Map(); s.games.forEach((x) => x.g.players.forEach((p) => teamOf.set(p.id, x.k)));
    const preview = s.phase === 'lobby' && s.mode === 'race' ? this.teamsFor(this.active()) : null;
    if (preview) preview.forEach((t) => t.members.forEach((p) => teamOf.set(p.id, t.k)));
    const players = s.players.filter((p) => !p.out).map((p) => {
      const gp = this.gameOf(p.id)?.g.players.find((x) => x.id === p.id);
      return { id: p.id, name: p.name, host: p.host, on: on.has(p.id), pairs: gp?.pairs ?? 0, misses: gp?.misses ?? 0, team: teamOf.get(p.id) ?? null };
    });
    const g = G?.g;
    const total = s.cards.length / 2;
    const teams = (s.phase === 'lobby' ? preview ?? [] : s.mode === 'race' ? s.games : []).map((x) => {
      const gg = x.g;
      return { k: x.k, name: x.name, members: (gg ? gg.players : x.members).map((p) => p.id),
        pairs: gg ? gg.players.reduce((n, p) => n + p.pairs, 0) : 0, misses: gg ? gg.players.reduce((n, p) => n + p.misses, 0) : 0,
        turn: gg && !x.doneAt ? gg.players[gg.turn]?.id ?? null : null, doneAt: x.doneAt ?? 0,
        dots: gg ? gg.cards.map((c, i) => (c.gone ? 2 : gg.open.includes(i) ? 1 : 0)) : [] };
    });
    let rows;
    if (s.mode === 'race') rows = [...teams].sort((x, y) => y.pairs - x.pairs || (x.doneAt || 9e15) - (y.doneAt || 9e15) || x.misses - y.misses || x.k - y.k)
      .map((t, n, arr) => ({ id: 't' + t.k, name: t.name, pairs: t.pairs, misses: t.misses, place: n && t.pairs === arr[n - 1].pairs && !t.doneAt && !arr[n - 1].doneAt ? null : n + 1 }));
    else rows = g ? standings(g).map((r) => ({ id: r.id, name: r.name, pairs: r.pairs, misses: r.misses, place: r.place })) : [];
    if (s.mode === 'race') { let last = 0; rows.forEach((r) => { r.place = r.place ?? last; last = r.place; }); }
    const holder = s.mode === 'class' && g && g.open.length === 1 ? g.players[g.turn]?.id ?? null : null;
    return {
      t: 'state', phase: s.phase, code: s.code, stage: s.stage, round: s.round, mode: s.mode, teamsN: s.teams, hostPlays: s.hostPlays, reactOn: s.reactOn !== false, players, total,
      myTeam: mine ? mine.k : null, teams, winner: s.winner,
      cards: g ? g.cards.map((c, i) => ({ gone: c.gone, by: c.by ?? null, face: g.open.includes(i) || c.gone ? c.face : null })) : s.cards.map(() => ({ gone: false, face: null })),
      open: g?.open ?? [], miss: !!G?.missAt,
      turn: g && s.mode !== 'class' && !G.doneAt ? g.players[g.turn]?.id ?? null : null, holder,
      turnAt: (s.mode === 'class' ? G?.holdAt : G?.turnAt) || 0, moves: g?.moves ?? 0,
      t0: G?.t0 ?? 0, doneAt: G?.doneAt ?? 0, best: s.best, now: Date.now(),
      standings: rows,
      voice: { on: !!s.voice?.on, mode: s.voice?.mode ?? 'open', ready: this.turnReady() || this.direct(), peers: this.voicePeers(), muted: s.vmuted ?? [], me: this.vid(a) },
    };
  }
  broadcast(extra) {
    const msg = extra ? JSON.stringify(extra) : null;
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg ?? JSON.stringify(this.view(ws.deserializeAttachment() ?? {}))); } catch {} }
  }

  async webSocketMessage(ws, raw) {
    await this.load(); const s = this.s; if (!s) return;
    const a = ws.deserializeAttachment() ?? {};
    // at most 5 messages a second from one screen
    const now = Date.now();
    let m; try { m = JSON.parse(String(raw).slice(0, 20000)); } catch { return; }
    // voice: offers, answers and network candidates go only to a screen in the same voice group (at most 60 a second)
    if (m.t === 'rtc') {
      if (now - (a.rt0 ?? 0) > 1000) { a.rt0 = now; a.rn = 0; } if (++a.rn > 60) return; ws.serializeAttachment(a);
      if (!s.voice?.on || !a.vj || typeof m.to !== 'string' || !m.data || JSON.stringify(m.data).length > 16000) return;
      const from = this.vid(a);
      for (const w of this.ctx.getWebSockets()) { const b = w.deserializeAttachment(); if (b?.vj && this.vid(b) === m.to && this.together(a, b)) { try { w.send(JSON.stringify({ t: 'rtc', from, data: m.data })); } catch {} } }
      return;
    }
    if (now - a.t0 > 1000) { a.t0 = now; a.n = 0; } if (++a.n > 5) return; ws.serializeAttachment(a);
    if (m.t === 'voice-join') {
      if (!s.voice?.on || !this.vid(a)) return;
      const servers = await this.iceServers();
      if (!servers) { ws.send(JSON.stringify({ t: 'ice', servers: null })); return; }
      a.vj = true; ws.serializeAttachment(a);
      ws.send(JSON.stringify({ t: 'ice', servers, relay: !this.direct() }));
      this.broadcast(); return;
    }
    if (m.t === 'voice-leave') { a.vj = false; ws.serializeAttachment(a); this.broadcast(); return; }
    s.expireAt = now + LIFE_MS;
    if (m.t === 'flip') return this.onFlip(a, m.i | 0);
    if (m.t === 'react') {
      if (!REACTIONS.includes(m.r) || (s.reactOn === false && !a.host) || now - (a.lastReact ?? 0) < 1500) return;
      a.lastReact = now; ws.serializeAttachment(a);
      const p = s.players.find((x) => x.id === a.pid);
      this.broadcast({ t: 'react', name: p?.name ?? 'Teacher', from: a.pid ?? null, r: m.r });
      return;
    }
    if (!a.host) return;
    // the host's buttons
    if (m.t === 'hostplay' && s.phase !== 'play') {
      s.hostPlays = !!m.on;
      if (s.hostPlays && !s.players.some((p) => p.host && !p.out)) { const p = { id: rid(4), pk: rid(), name: this.unique(cleanName(m.name) || 'Teacher'), host: true, out: false }; s.players.unshift(p); a.pid = p.id; }
      if (!s.hostPlays) { s.players = s.players.filter((p) => !p.host); a.pid = null; }
      ws.serializeAttachment(a);
      ws.send(JSON.stringify({ t: 'you', host: true, pid: a.pid, pk: null, code: s.code, reactions: REACTIONS }));
    } else if (m.t === 'reacts') {
      s.reactOn = !!m.on;
    } else if (m.t === 'voice') {
      s.voice = { on: m.on != null ? !!m.on : !!s.voice?.on, mode: ['open', 'hold'].includes(m.mode) ? m.mode : s.voice?.mode ?? 'open' };
      // voice turned off: everyone leaves it
      if (!s.voice.on) for (const w of this.ctx.getWebSockets()) { const b = w.deserializeAttachment(); if (b?.vj) { b.vj = false; w.serializeAttachment(b); } }
    } else if (m.t === 'vmute') {
      const set = new Set(s.vmuted ?? []);
      if (m.all) { if (m.on) this.s.players.filter((p) => !p.host).forEach((p) => set.add(p.id)); else set.clear(); }
      else if (typeof m.id === 'string') { if (m.on) set.add(m.id); else set.delete(m.id); }
      s.vmuted = [...set];
    } else if (m.t === 'mode' && s.phase !== 'play') {
      if (MODES.includes(m.mode)) s.mode = m.mode;
      if ([0, 2, 3, 4].includes(m.teams)) s.teams = m.teams;
    } else if (m.t === 'kick') {
      const p = s.players.find((x) => x.id === m.id && !x.host); if (!p) return;
      p.out = true;
      for (const w of this.ctx.getWebSockets()) if (w.deserializeAttachment()?.pid === p.id) { try { w.send(JSON.stringify({ t: 'error', msg: 'Your teacher has taken you out of this game.' })); w.close(4001, 'removed'); } catch {} }
      const G = this.gameOf(p.id);
      if (G && s.phase === 'play' && G.g.players[G.g.turn]?.id === p.id && !G.missAt) { G.g.open = []; this.nextTurn(G); }
    } else if (m.t === 'start' && s.phase !== 'play') {
      if (Array.isArray(m.cards) && m.cards.length >= 4 && m.cards.length <= 40) { s.cards = m.cards; if (m.stage) s.stage = m.stage; }
      const who = this.active();
      if (!who.length) { ws.send(JSON.stringify({ t: 'error-soft', msg: 'Wait for at least one player to join.' })); return; }
      // the doors are placed by the room, not by the host's screen; in a race every team gets the same layout
      const cards = shuffleCards(s.cards);
      const groups = s.mode === 'race' ? this.teamsFor(who) : [{ k: 0, name: '', members: who }];
      s.games = groups.map((t) => ({ k: t.k, name: t.name, g: newGame(cards, t.members), missAt: 0, holdAt: 0, turnAt: s.mode === 'class' ? 0 : now + TURN_MS, t0: now, doneAt: 0 }));
      s.phase = 'play'; s.round++; s.winner = null;
    } else if (m.t === 'end' && s.phase === 'play') { this.finish(null); }
    await this.save(); this.broadcast();
  }

  finish(winnerK) {
    const s = this.s, now = Date.now();
    s.phase = 'over';
    for (const G of s.games) { G.missAt = G.turnAt = G.holdAt = 0; if (!G.doneAt && s.mode !== 'race') G.doneAt = now; }
    if (s.mode === 'race') s.winner = winnerK;
    // the whole class's best time in this room (a cleared board only)
    const G = s.games[0];
    if (s.mode === 'class' && G?.g.over) { const ms = G.doneAt - G.t0; if (!s.best || ms < s.best.ms) s.best = { ms, moves: G.g.moves }; }
  }

  async onFlip(a, i) {
    const s = this.s, G = this.gameOf(a.pid), now = Date.now();
    if (s.phase !== 'play' || !G || G.missAt || G.doneAt) return;
    const g = G.g, me = g.players.findIndex((p) => p.id === a.pid);
    if (me < 0) return;
    if (s.mode === 'class') {
      // anyone may open the first door; the one who did opens the second
      if (g.open.length === 0) { if (g.cards[i]?.gone) return; g.turn = me; G.holdAt = now + HOLD_MS; }
      else if (g.turn !== me) return;
    } else if (g.turn !== me) return;
    const r = flip(g, i);
    if (!r.ok) return;
    if (r.kind === 'match') { g.cards[r.i].by = g.cards[r.j].by = a.pid; if (s.mode === 'class') G.holdAt = 0; else G.turnAt = now + TURN_MS; }
    if (r.kind === 'miss') { G.missAt = now + MISS_MS; G.turnAt = 0; G.holdAt = 0; }
    if (g.over) { G.doneAt = now; this.finish(s.mode === 'race' ? G.k : null); }
    await this.save(); this.broadcast();
  }
  nextTurn(G) {
    if (this.s.mode === 'class') { G.g.open = []; G.missAt = 0; G.holdAt = 0; return; }
    settle(G.g, this.present()); G.missAt = 0; G.turnAt = Date.now() + TURN_MS;
  }

  async alarm() {
    await this.load(); const s = this.s; if (!s) return;
    const now = Date.now() + 50;
    if (s.expireAt <= now) { for (const ws of this.ctx.getWebSockets()) { try { ws.close(4002, 'room closed'); } catch {} } await this.ctx.storage.deleteAll(); this.s = null; return; }
    if (s.phase === 'play') for (const G of s.games) {
      if (G.doneAt) continue;
      if (G.missAt && G.missAt <= now) this.nextTurn(G);
      // out of time: a door left open closes, and the next player goes (in class play, the door is free again)
      else if (G.turnAt && G.turnAt <= now) { G.g.open = []; passTurn(G.g, this.present()); G.turnAt = Date.now() + TURN_MS; }
      else if (G.holdAt && G.holdAt <= now) { G.g.open = []; G.holdAt = 0; }
    }
    await this.save(); this.broadcast();
  }

  async webSocketClose(ws) {
    await this.load(); const s = this.s; if (!s) return;
    const a = ws.deserializeAttachment() ?? {};
    try { ws.close(); } catch {}
    // the player whose turn it was has gone: pass the turn on (they keep their place and pairs if they come back)
    const G = a.pid && this.gameOf(a.pid);
    if (G && s.phase === 'play' && !G.missAt && !G.doneAt && G.g.players[G.g.turn]?.id === a.pid && !this.online().has(a.pid)) {
      G.g.open = [];
      if (s.mode === 'class') G.holdAt = 0; else { passTurn(G.g, this.present()); G.turnAt = Date.now() + TURN_MS; }
    }
    await this.save(); this.broadcast();
  }
  async webSocketError(ws) { return this.webSocketClose(ws); }
}

function shuffleCards(cards) {
  const a = cards.map((c) => ({ pair: c.pair, face: c.face }));
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a.map((c, i) => ({ id: i, ...c }));
}

// /api/pairs/new and /api/pairs/ws/<code>, called from cloudflare/rooms.js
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
  // up to 200 characters, so a whole du'a or ayah from the Qur'an is never cut
  return { show: t(f.show, 200), sub: f.sub ? t(f.sub, 60) : undefined, ar: !!f.ar, latin: !!f.latin, small: !!f.small, hear: h };
}
