// Twin Doors online: talks to the room on the Ta'aleem Worker (cloudflare/pairs-room.js).
// The site may be served by GitHub Pages (taaleem.ca today) or by the Worker itself; rooms always live on the Worker.
// For local testing: ?api=http://localhost:8787 (npx wrangler dev).
const WORKER = import.meta.env.PUBLIC_PAIRS_API || 'https://taaleem.issahnazif.workers.dev';

export function apiBase() {
  const q = new URLSearchParams(location.search).get('api');
  if (q && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(q)) return q;
  if (location.hostname.endsWith('.workers.dev')) return location.origin;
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
  constructor({ code, key = '', name = '', pk = '', onMessage, onStatus }) {
    Object.assign(this, { code, key, name, pk, onMessage, onStatus, tries: 0, closed: false, ws: null });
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
    this.ws = ws;
    ws.onopen = () => { this.tries = 0; this.onStatus?.('on'); };
    ws.onmessage = (e) => {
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
  close() { this.closed = true; try { this.ws?.close(); } catch {} }
}
