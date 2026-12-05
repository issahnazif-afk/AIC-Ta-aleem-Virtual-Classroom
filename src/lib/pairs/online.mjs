// Twin Doors online: talks to the room on the Ta'aleem rooms Worker (cloudflare/rooms.js, cloudflare/pairs-room.js),
// wherever the site itself is served from (GitHub Pages at taaleem.ca today, or the site's own Worker).
// For local testing: ?api=http://localhost:8787 (npx wrangler dev -c cloudflare/rooms.wrangler.jsonc).
const WORKER = import.meta.env.PUBLIC_PAIRS_API || 'https://taaleem-rooms.issahnazif.workers.dev';

export function apiBase() {
  const q = new URLSearchParams(location.search).get('api');
  if (q && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(q)) return q;
  return WORKER;
}

export async function openRoom({ stage, cards }) {
  const r = await fetch(`${apiBase()}/api/pairs/new`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stage, cards }) });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || !b.code) throw new Error(b.error || 'Could not open a room. Please check the internet connection.');
  return b;
}

// a live connection to a room; reconnects by itself a few times if the connection drops
export class Room {
  constructor({ code, key = '', name = '', pk = '', onMessage, onBinary, onStatus }) {
    Object.assign(this, { code, key, name, pk, onMessage, onBinary, onStatus, tries: 0, closed: false, ws: null });
    this.connect();
  }
  url() {
    const u = new URL(`${apiBase().replace(/^http/, 'ws')}/api/pairs/ws/${encodeURIComponent(this.code)}`);
    if (this.key) u.searchParams.set('key', this.key);
    if (this.pk) u.searchParams.set('pk', this.pk);
    else if (this.name) u.searchParams.set('name', this.name);
    return u;
  }
  connect() {
    const ws = new WebSocket(this.url());
    ws.binaryType = 'arraybuffer';   // voice chat pieces arrive as binary
    this.ws = ws;
    ws.onopen = () => { this.tries = 0; this.onStatus?.('on'); };
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') { this.onBinary?.(e.data); return; }
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'you' && m.pk) this.pk = m.pk;
      if (m.t === 'error') this.refused = true;
      this.onMessage?.(m);
    };
    ws.onclose = (e) => {
      if (this.closed || this.refused || e.code >= 4000) { this.onStatus?.('off', e.code); return; }
      if (this.tries++ < 6) { this.onStatus?.('retry'); setTimeout(() => !this.closed && this.connect(), 800 * this.tries); }
      else this.onStatus?.('off');
    };
  }
  send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  // a voice piece; skipped when the connection is already backed up, so voice never delays the game
  sendBinary(buf) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 64000) this.ws.send(buf); }
  close() { this.closed = true; try { this.ws?.close(); } catch {} }
}
