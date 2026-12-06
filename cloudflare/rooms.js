// Ta'aleem rooms: a small Worker of its own, so it can be deployed without the site's files:
//   the Twin Doors online rooms (cloudflare/pairs-room.js),
//   the Noor Trail race rooms (cloudflare/trail-room.js),
//   the Guardians of Light reading circles (cloudflare/circle-room.js),
//   who is online and set messages between children (cloudflare/friends-hub.js). Its secret CLASSLOG_URL is the class
//   log web app address: npx wrangler secret put CLASSLOG_URL -c cloudflare/rooms.wrangler.jsonc
// Deploy: npx wrangler deploy -c cloudflare/rooms.wrangler.jsonc
// Live at https://taaleem-rooms.issahnazif.workers.dev (src/lib/pairs/online.mjs points here).
import { PairsRoom, pairsApi } from './pairs-room.js';
import { TrailRoom, trailApi } from './trail-room.js';
import { FriendsHub, friendsApi } from './friends-hub.js';
import { CircleRoom, circleApi } from './circle-room.js';
export { PairsRoom, TrailRoom, FriendsHub, CircleRoom };

const ORIGINS = ['https://taaleem.ca', 'https://www.taaleem.ca', 'https://taaleem.issahnazif.workers.dev'];
// the site's own addresses, and a developer's own computer (local testing)
const allowed = (o) => ORIGINS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o || '');
const cors = (request) => {
  const o = request.headers.get('origin');
  return allowed(o) ? { 'access-control-allow-origin': o, 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' } : {};
};
const json = (request, body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors(request) } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(request) });
    if (url.pathname.startsWith('/api/pairs/')) {
      try { return await pairsApi(request, env, url, json, allowed); } catch { return json(request, { error: 'Something went wrong. Please try again.' }, 500); }
    }
    if (url.pathname.startsWith('/api/trail/')) {
      try { return await trailApi(request, env, url, json, allowed); } catch { return json(request, { error: 'Something went wrong. Please try again.' }, 500); }
    }
    if (url.pathname.startsWith('/api/circle/')) {
      try { return await circleApi(request, env, url, json, allowed); } catch { return json(request, { error: 'Something went wrong. Please try again.' }, 500); }
    }
    if (url.pathname.startsWith('/api/friends/')) {
      try { return await friendsApi(request, env, url, json, allowed); } catch { return json(request, { error: 'Something went wrong. Please try again.' }, 500); }
    }
    return json(request, { error: 'Not found.' }, 404);
  },
};
