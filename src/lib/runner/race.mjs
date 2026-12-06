// Noor Trail race: the connection to a race room (cloudflare/trail-room.js on the Ta'aleem rooms Worker) and the
// friends' explorers running beside the student. Every screen builds the same trail from the room's seed
// (src/lib/runner/world.mjs), so only the runners' positions travel, about five times a second each.
import * as THREE from 'three';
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

// the friends' explorers: each drawn with their own look, a little see-through so they never hide the path, with
// their first name over their head. Positions arrive a few times a second; between them each runner keeps running
// at the speed it was last seen at, and eases onto the next position.
export function makeGhosts(scene, camera, layer, make) {
  const all = new Map();
  const v = new THREE.Vector3(), mv = new THREE.Vector3();
  function ensure(p) {
    let g = all.get(p.id);
    if (g && g.lookKey !== JSON.stringify(p.look)) { remove(p.id); g = null; }
    if (!g) {
      const r = make(p.look ?? {});
      scene.add(r.root);
      const tag = document.createElement('div'); tag.className = 'rtag'; tag.textContent = p.name; layer.append(tag);
      g = { id: p.id, r, tag, lookKey: JSON.stringify(p.look), z: 0, x: 0, y: 0, sl: 0, tz: 0, tx: 0, ty: 0, vz: 0, at: 0, seen: false, f: 0, name: p.name };
      all.set(p.id, g);
    }
    g.tag.textContent = p.name; g.name = p.name;
    return g;
  }
  function remove(id) { const g = all.get(id); if (!g) return; scene.remove(g.r.root); g.r.dispose(); g.tag.remove(); all.delete(id); }
  return {
    // the room's list of runners (everyone but me)
    sync(list) {
      const keep = new Set(list.map((p) => p.id));
      for (const id of [...all.keys()]) if (!keep.has(id)) remove(id);
      for (const p of list) ensure(p);
    },
    reset() { for (const g of all.values()) Object.assign(g, { z: 0, x: 0, y: 0, tz: 0, tx: 0, ty: 0, vz: 0, at: 0, seen: false, done: false }); },
    pos(m) {
      const g = all.get(m.id); if (!g) return;
      const now = performance.now();
      if (g.seen && now > g.at) { const dt = (now - g.at) / 1000; if (dt > 0.05) g.vz = Math.max(-40, Math.min(0, (m.z - g.tz) / dt)); }
      else { g.z = m.z; g.x = m.x; }
      Object.assign(g, { tz: m.z, tx: m.x, ty: m.y, sl: m.sl, f: m.f, at: now, seen: true });
    },
    finished(id) { const g = all.get(id); if (g) g.done = true; },
    update(dt, myZ, w, h, bendX, bendY) {
      const now = performance.now();
      camera.updateMatrixWorld();
      for (const g of all.values()) {
        if (!g.seen) { g.r.root.visible = false; g.tag.hidden = true; continue; }
        // run on at the last speed for up to half a second after the last position
        const ahead = g.done ? 0 : Math.min(0.5, (now - g.at) / 1000);
        const tz = g.tz + g.vz * ahead;
        const k = 1 - Math.exp(-dt * 10);
        g.z += (tz - g.z) * k; g.x += (g.tx - g.x) * k; g.y += (g.ty - g.y) * Math.min(1, k * 1.5);
        const near = Math.abs(g.z - myZ) < 140;
        g.r.root.visible = near;
        g.r.root.position.set(g.x, g.y, g.z);
        g.r.update(dt, g.f ? 'fall' : g.done ? 'idle' : g.y > 0.05 ? 'jump' : g.sl ? 'slide' : 'run', Math.abs(g.vz) || 12);
        // the name tag: the head's place on the screen, bent like the world (src/lib/runner/world.mjs bend)
        v.set(g.x, g.y + 2.25, g.z);
        mv.copy(v).applyMatrix4(camera.matrixWorldInverse);
        if (!near || mv.z > -0.5) { g.tag.hidden = true; continue; }
        mv.x += mv.z * mv.z * bendX; mv.y -= mv.z * mv.z * bendY;
        mv.applyMatrix4(camera.projectionMatrix);
        g.tag.hidden = false;
        g.tag.style.transform = `translate(${((mv.x + 1) / 2 * w).toFixed(1)}px, ${((1 - mv.y) / 2 * h).toFixed(1)}px) translate(-50%, -100%)`;
        g.tag.style.opacity = String(Math.max(0.35, Math.min(1, 1.4 - Math.abs(g.z - myZ) / 90)));
      }
    },
    list: () => [...all.values()],
    clear() { for (const id of [...all.keys()]) remove(id); },
  };
}
