// Ta'aleem on Cloudflare (Workers static assets). The site itself is plain files from dist/; this Worker runs only
// for /models/* and /api/*.
// /models/*: Cloudflare serves each file up to 25 MiB, so a larger model (the Qāf speech model is ~59 MB) is
//   published in parts by scripts/split-large.mjs and joined here into one download, with its full length.
// /api/pairs/*: Twin Doors online rooms (cloudflare/pairs-room.js, a Durable Object per room).
// /api/*: the Plans page's requests (waitlist for Plus, Family and Masjid plans, free access, sponsors), kept in
//   D1 (taaleem-plans, cloudflare/schema.sql). Staff read them with the STAFF_KEY secret.
import { PairsRoom, pairsApi } from './pairs-room.js';
export { PairsRoom };

const ORIGINS = ['https://taaleem.ca', 'https://www.taaleem.ca', 'https://taaleem.issahnazif.workers.dev', 'http://localhost:4321', 'http://localhost:4417'];
const KINDS = ['waitlist', 'free', 'sponsor', 'masjid'];
const PLANS = ['plus', 'family', 'halaqah', 'madrasah', 'institution', ''];

// the site's own addresses, and a developer's own computer (local testing)
export const allowed = (o) => ORIGINS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o || '');
function cors(request) {
  const o = request.headers.get('origin');
  return allowed(o) ? { 'access-control-allow-origin': o, 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, x-staff-key', vary: 'origin' } : {};
}
const json = (request, body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors(request) } });
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

async function api(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(request) });
  if (url.pathname.startsWith('/api/pairs/')) return pairsApi(request, env, url, json, allowed);
  if (url.pathname === '/api/request' && request.method === 'POST') {
    let b;
    try { b = await request.json(); } catch { return json(request, { error: 'Send the form as JSON.' }, 400); }
    if (b.website) return json(request, { ok: true });   // honeypot: a person never fills this in
    const kind = clean(b.kind, 20), plan = clean(b.plan, 20), name = clean(b.name, 120), email = clean(b.email, 200);
    if (!KINDS.includes(kind) || !PLANS.includes(plan)) return json(request, { error: 'Unknown request.' }, 400);
    if (!name) return json(request, { error: 'Please write your name.' }, 400);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(request, { error: 'Please write a valid email address.' }, 400);
    // at most 8 requests an hour from one address
    const ip = request.headers.get('cf-connecting-ip') || 'unknown', now = Date.now();
    const ipKey = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${ip}|taaleem`)))).slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join('');
    await env.DB.prepare('DELETE FROM hits WHERE at < ?').bind(now - 3600e3).run();
    const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM hits WHERE ip = ?').bind(ipKey).first();
    if (n >= 8) return json(request, { error: 'Too many requests from this connection. Please try again in an hour.' }, 429);
    await env.DB.prepare('INSERT INTO hits (ip, at) VALUES (?, ?)').bind(ipKey, now).run();
    const size = Math.max(0, Math.min(100000, parseInt(b.size, 10) || 0)) || null;
    await env.DB.prepare('INSERT INTO requests (kind, plan, billing, name, email, org, size, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(kind, plan || null, clean(b.billing, 10) || null, name, email, clean(b.org, 160) || null, size, clean(b.note, 1500) || null).run();
    return json(request, { ok: true });
  }
  if (url.pathname === '/api/staff/requests' && request.method === 'GET') {
    if (!env.STAFF_KEY || request.headers.get('x-staff-key') !== env.STAFF_KEY) return json(request, { error: 'Not allowed.' }, 401);
    const { results } = await env.DB.prepare('SELECT * FROM requests ORDER BY id DESC LIMIT 500').all();
    return json(request, { requests: results });
  }
  return json(request, { error: 'Not found.' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(request, env, url); } catch (e) { return json(request, { error: 'Something went wrong. Please try again.' }, 500); }
    }
    const res = await env.ASSETS.fetch(request);
    if (res.status !== 404 || !url.pathname.startsWith('/models/')) return res;
    const man = await env.ASSETS.fetch(new URL(`${url.pathname}.parts.json`, url));
    if (!man.ok) return res;
    const { parts, size, type } = await man.json();
    const headers = { 'content-type': type || 'application/octet-stream', 'content-length': String(size), 'cache-control': 'public, max-age=604800', 'access-control-allow-origin': '*' };
    if (request.method === 'HEAD') return new Response(null, { headers });
    const { readable, writable } = new FixedLengthStream(size);
    (async () => {
      for (const p of parts) {
        const r = await env.ASSETS.fetch(new URL(`/models/${p}`, url));
        if (!r.ok || !r.body) { await writable.abort(new Error(`missing part ${p}`)); return; }
        await r.body.pipeTo(writable, { preventClose: true });
      }
      await writable.close();
    })();
    return new Response(readable, { headers });
  },
};
