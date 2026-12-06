// Ta'aleem friends: who is online, and safe set messages between children. One Durable Object (SQLite-backed, on the
// Workers Free plan) keeps everyone who has the classroom open; nothing about them is stored.
// A child connects from their home screen and sends their own sign-in token once; the hub asks the class log
// (apps-script/Code.gs, "friends-me") who they are: their first name, their class, and the friends their parents
// approved. A child sees, and can message, only:
//   - classmates in a real class (never the shared "Home · Level n" classes, whose children do not know each other),
//   - friends both families approved on the Family page.
// Messages are only the set phrases below, tapped, never typed; an invitation can carry a Noor Trail race or a reading circle room code.
// Nothing is kept: a message that finds nobody online is simply dropped. At most one message every 2 seconds from a
// child, and the same friend at most every 3 seconds, so no one can be flooded. A parent can turn all of it off.
const PHRASES = ['salam', 'wasalam', 'mashaallah', 'jazak', 'race', 'circle', 'learn', 'star', 'miss', 'bye', 'yes', 'later'];
const DOING = ['home', 'quran', 'alifba', 'trail', 'pairs', 'garden', 'lanterns', 'guardians', 'seerah', 'stories', 'games'];
const enc = new TextEncoder();
const hex = (buf) => Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('');

export class FriendsHub {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }

  async fetch(request) {
    if (request.headers.get('upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    const pair = new WebSocketPair(), [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ ready: false, t: Date.now() });
    return new Response(null, { status: 101, webSocket: client });
  }

  people() {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a?.ready) out.push({ ws, a }); }
    return out;
  }
  // can a see b? classmates in a real class, or approved friends (both ways)
  sees(a, b) {
    if (a.user === b.user) return false;
    if (!a.home && !b.home && a.cls && a.cls === b.cls) return true;
    return a.friends.includes(b.user) && b.friends.includes(a.user);
  }
  listFor(a, all) {
    const seen = new Map();
    for (const { a: b } of all) if (this.sees(a, b) && !seen.has(b.pid)) seen.set(b.pid, { id: b.pid, name: b.name, friend: a.friends.includes(b.user), doing: b.doing, level: b.level });
    return [...seen.values()].sort((x, y) => x.name.localeCompare(y.name));
  }
  // everyone's online list again (fine for a few hundred children at once; one hub per class later if it grows)
  announce() {
    const all = this.people();
    for (const { ws, a } of all) { try { ws.send(JSON.stringify({ t: 'online', list: this.listFor(a, all) })); } catch {} }
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 4000) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    const a = ws.deserializeAttachment() ?? {};
    if (!a.ready) {
      if (m.t !== 'hello' || a.asked) return;
      a.asked = true; ws.serializeAttachment(a);
      const who = await this.whoIs(String(m.token || '').slice(0, 600));
      if (!who?.ok) { ws.send(JSON.stringify({ t: 'error', error: who?.error === 'signed-out' ? 'signed-out' : 'unavailable' })); ws.close(4000, 'refused'); return; }
      if (who.off) { ws.send(JSON.stringify({ t: 'off' })); ws.close(4003, 'off'); return; }
      const pid = hex(await crypto.subtle.digest('SHA-256', enc.encode('ta-friend|' + who.username))).slice(0, 16);
      Object.assign(a, { ready: true, user: who.username, pid, name: String(who.name).slice(0, 20), cls: who.cls, home: !!who.home, level: who.level | 0,
        friends: (who.friends ?? []).slice(0, 60), doing: DOING.includes(m.doing) ? m.doing : 'home', last: 0, pair: {} });
      ws.serializeAttachment(a);
      ws.send(JSON.stringify({ t: 'me', id: pid, name: a.name, code: who.code, phrases: PHRASES }));
      this.announce();
      return;
    }
    const now = Date.now();
    if (m.t === 'doing') {
      if (!DOING.includes(m.a) || m.a === a.doing || now - (a.dt ?? 0) < 2000) return;
      a.doing = m.a; a.dt = now; ws.serializeAttachment(a); this.announce(); return;
    }
    if (m.t === 'say') {
      if (!PHRASES.includes(m.m) || now - a.last < 2000) return;
      if (now - (a.pair[m.to] ?? 0) < 3000) return;
      const invite = m.m === 'race' || m.m === 'circle';
      const room = invite && /^[A-Z]{4}-\d{2}$/.test(String(m.room || '')) ? m.room : null;
      if (invite && !room) return;
      let sent = false;
      const out = JSON.stringify({ t: 'msg', from: a.pid, name: a.name, m: m.m, room, at: now });
      for (const { ws: w, a: b } of this.people()) {
        if (b.pid !== m.to || !this.sees(a, b)) continue;
        try { w.send(out); sent = true; } catch {}
      }
      a.last = now; a.pair[m.to] = now;
      for (const k of Object.keys(a.pair)) if (now - a.pair[k] > 60000) delete a.pair[k];
      ws.serializeAttachment(a);
      ws.send(JSON.stringify({ t: 'sent', to: m.to, m: m.m, ok: sent }));
    }
  }
  async whoIs(token) {
    if (!token || !this.env.CLASSLOG_URL) return null;
    try {
      const r = await fetch(this.env.CLASSLOG_URL, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'friends-me', token }), redirect: 'follow' });
      return await r.json();
    } catch { return null; }
  }
  async webSocketClose(ws) { try { ws.serializeAttachment({ ready: false }); } catch {} try { ws.close(); } catch {} this.announce(); }
  async webSocketError(ws) { return this.webSocketClose(ws); }
}

// /api/friends/ws, called from cloudflare/rooms.js
export async function friendsApi(request, env, url, json, allowed) {
  if (!env.FRIENDS) return json(request, { error: 'Friends are not set up here yet.' }, 503);
  if (url.pathname === '/api/friends/ws' && request.headers.get('upgrade') === 'websocket') {
    const o = request.headers.get('origin');
    if (!o || !allowed(o)) return new Response('Not allowed', { status: 403 });
    return env.FRIENDS.get(env.FRIENDS.idFromName('hub')).fetch(request);
  }
  return json(request, { error: 'Not found.' }, 404);
}
