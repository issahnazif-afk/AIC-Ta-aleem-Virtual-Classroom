// Noor Trail race rooms: opening one, and the live connection to it (cloudflare/trail-room.js on the Ta'aleem rooms
// Worker). Small and without three.js, so the Classroom home's friends (src/lib/friends/friends.mjs) can open a race.
import { apiBase } from '../pairs/online.mjs';

export async function openRace() {
  const r = await fetch(`${apiBase()}/api/trail/new`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || !b.code) throw new Error(b.error || 'Could not open a race room. Please check the internet connection.');
  return b;
}
export const cleanCode = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^([A-Z]{4})(\d{2})$/, '$1-$2');

// a live connection to a race room; reconnects by itself a few times if the connection drops
export class RaceRoom {
  constructor({ code, key = '', name = '', pk = '', look = {}, onMessage, onStatus }) {
    Object.assign(this, { code, key, name, pk, look, onMessage, onStatus, tries: 0, closed: false, refused: false, ws: null, skew: 0 });
    this.connect();
  }
  url() {
    const u = new URL(`${apiBase().replace(/^http/, 'ws')}/api/trail/ws/${encodeURIComponent(this.code)}`);
    if (this.key) u.searchParams.set('key', this.key);
    if (this.pk) u.searchParams.set('pk', this.pk);
    else if (this.name) u.searchParams.set('name', this.name);
    u.searchParams.set('look', JSON.stringify(this.look));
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
      // the room's clock, so the countdown starts at the same moment on every screen
      if (m.t === 'state' && m.now) this.skew = m.now - Date.now();
      this.onMessage?.(m);
    };
    ws.onclose = (e) => {
      if (this.closed || this.refused || e.code >= 4000) { this.onStatus?.('off', e.code); return; }
      if (this.tries++ < 6) { this.onStatus?.('retry'); setTimeout(() => !this.closed && this.connect(), 800 * this.tries); }
      else this.onStatus?.('off');
    };
  }
  now() { return Date.now() + this.skew; }
  send(m) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 32000) this.ws.send(JSON.stringify(m)); }
  close() { this.closed = true; try { this.ws?.close(); } catch {} }
}
