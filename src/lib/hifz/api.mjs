// The pages' way to the Hifz Halqa API. taaleem.ca is static (GitHub Pages); the API runs only on the Cloudflare
// Worker, so every call goes cross-origin to HIFZ_API with the sign-in token in "Authorization: Bearer".
// No recording or audio is ever sent: only the Sheikh's tally (numbers), the range and the session id.
export const HIFZ_API = 'https://taaleem.issahnazif.workers.dev';

const OFFLINE = 'The Hifz Halqa could not be reached. Check the internet connection and try again.';
export async function hifzCall(path, { token, method = 'GET', body, timeout = 20000 } = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const r = await fetch(`${HIFZ_API}/api/hifz${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctl.signal });
    let out = {};
    try { out = await r.json(); } catch { out = {}; }
    if (!r.ok) return { ok: false, status: r.status, message: out.error || 'That did not work. Please try again.', ...out };
    return { ok: true, ...out };
  } catch {
    return { ok: false, offline: true, message: OFFLINE };
  } finally { clearTimeout(t); }
}

// the student's own day (the Worker accepts it within a day of UTC)
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
