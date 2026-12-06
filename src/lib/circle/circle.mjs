// Guardians of Light: the reading circle (a halaqah with friends). Friends join a circle with its code (or from an
// invitation on the Classroom home, src/lib/friends/friends.mjs); the host picks a surah and a run of its ayahs, and
// the readers take turns, one ayah each. On a child's turn their own device's Sheikh listens (src/lib/engine.mjs, the
// gentle free reading); the others follow the ayah on their screen with their microphones off, and, if the host lets
// them, hear the reader through the room (src/lib/pairs/voice.mjs). Each ayah read lights a lantern on the path to the
// beacon, on every screen. Never a race and never a penalty: an unclear reading is read once more, and a child who is
// stuck can pass the ayah to the next friend. The room is cloudflare/circle-room.js.
//   mountCircle(root, { name, level, gender, reciter, localAsr, code, key, autoHost, onFinished({ read, good }), onExit }) → { stop() }
import { apiBase } from '../pairs/online.mjs';
import { Voice, voiceSupported } from '../pairs/voice.mjs';
import { getJson, pad } from '../client.mjs';
import { createEngine } from '../engine.mjs';
import { getSpeechRecognition } from '../speech.mjs';
import { sheikhAvatar } from '../sheikh-avatar.mjs';
import { stopVoice } from '../phrases.mjs';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (cls, text, on) => { const b = el('button', cls, text); b.type = 'button'; if (on) b.onclick = on; return b; };
const cleanCode = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^([A-Z]{4})(\d{2})$/, '$1-$2');
const SS = 'circle-room';
const ssGet = () => { try { return JSON.parse(sessionStorage.getItem(SS) || 'null'); } catch { return null; } };
const ssSet = (v) => { try { if (v) sessionStorage.setItem(SS, JSON.stringify(v)); else sessionStorage.removeItem(SS); } catch {} };
const AR = '٠١٢٣٤٥٦٧٨٩', arNum = (n) => String(n).replace(/\d/g, (d) => AR[d]);

export async function openCircle() {
  const r = await fetch(`${apiBase()}/api/circle/new`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || !b.code) throw new Error(b.error || 'Could not open a reading circle. Please check the internet connection.');
  return b;
}

class Conn {
  constructor({ code, key = '', name = '', pk = '', onMessage, onBinary, onStatus }) {
    Object.assign(this, { code, key, name, pk, onMessage, onBinary, onStatus, tries: 0, closed: false, refused: false, ws: null });
    this.connect();
  }
  connect() {
    const u = new URL(`${apiBase().replace(/^http/, 'ws')}/api/circle/ws/${encodeURIComponent(this.code)}`);
    if (this.key) u.searchParams.set('key', this.key);
    if (this.pk) u.searchParams.set('pk', this.pk); else if (this.name) u.searchParams.set('name', this.name);
    const ws = new WebSocket(u); ws.binaryType = 'arraybuffer'; this.ws = ws;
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
      if (this.tries++ < 6) { this.onStatus?.('retry'); setTimeout(() => !this.closed && this.connect(), 800 * this.tries); } else this.onStatus?.('off');
    };
  }
  send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  sendBinary(b) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 64000) this.ws.send(b); }
  close() { this.closed = true; try { this.ws?.close(); } catch {} }
}

const CSS = `
.cc { max-width: 980px; margin: 0 auto; padding: 8px 0 40px; font-family: var(--font-ui, Manrope, system-ui, sans-serif); color: var(--ink); }
.cc-card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-large); padding: 20px 22px; margin-top: 14px; }
.cc h1 { font: 700 30px var(--font-display, Lora, Georgia, serif); margin: 0; }
.cc h2 { font: 700 21px var(--font-display, Lora, Georgia, serif); margin: 0 0 8px; }
.cc-ar { font-family: var(--font-ar-ui, Amiri, serif); font-size: 22px; color: var(--gold-text); margin: 4px 0 0; }
.cc-lede { color: var(--muted); line-height: 1.55; margin: 8px 0 0; max-width: 640px; }
.cc-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 12px; }
.cc-in { font: inherit; font-size: 17px; padding: 10px 12px; border: 1.5px solid var(--field); border-radius: var(--r-control); background: var(--surface); min-width: 0; }
.cc-in.code { width: 9em; letter-spacing: 2px; text-transform: uppercase; }
.cc-in.n { width: 5.5em; }
.cc-go { font: 700 16px var(--font-ui, Manrope, system-ui, sans-serif); border: 0; border-radius: var(--r-control); padding: 12px 18px; background: var(--forest); color: #fff; cursor: pointer; }
.cc-go:disabled { opacity: .5; cursor: default; }
.cc-b { font: 700 15px var(--font-ui, Manrope, system-ui, sans-serif); border: 1px solid var(--line); border-radius: var(--r-control); padding: 11px 16px; background: var(--surface); color: inherit; cursor: pointer; }
.cc-err { color: var(--terracotta-text); font-weight: 700; min-height: 1.2em; margin: 8px 0 0; }
.cc-code { font: 800 40px var(--font-ui, Manrope, system-ui, sans-serif); letter-spacing: 5px; color: var(--forest); margin: 4px 0; }
.cc-tick { display: flex; gap: 8px; align-items: center; font-weight: 600; margin-top: 10px; }
.cc-tick input { width: 20px; height: 20px; }
.cc-people { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 6px; }
.cc-people li { display: flex; align-items: center; gap: 10px; border: 1px solid var(--line); border-radius: var(--r-surface); padding: 8px 12px; background: var(--bg); }
.cc-people li.now { border-color: var(--gold); background: var(--gold-soft); }
.cc-people .x { margin-left: auto; border: 0; background: none; cursor: pointer; color: var(--muted); font-size: 15px; }
.cc-people small { color: var(--muted); }
.cc-dot { width: 10px; height: 10px; border-radius: 50%; background: #3BB273; flex: none; }
.cc-dot.off { background: var(--rule-strong); }
.cc-path { width: 100%; height: auto; display: block; border-radius: var(--r-surface); }
.cc-turn { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: center; justify-content: space-between; margin-top: 12px; }
.cc-turn p { margin: 0; font-size: 19px; font-weight: 700; }
.cc-turn p span { color: var(--gold-text); }
.cc-ayah { font-family: 'KFGQPC Hafs', 'Amiri', serif; font-size: clamp(26px, 4vw, 36px); line-height: 2; direction: rtl; text-align: center; margin: 14px 0 4px; color: var(--ink); }
.cc-note { color: var(--muted); font-size: 14.5px; line-height: 1.5; margin: 6px 0 0; }
.cc-me .hq-main { margin-top: 12px; }
.cc-sum { display: flex; flex-wrap: wrap; gap: 10px; margin: 12px 0; }
.cc-sum div { border: 1px solid var(--line); border-radius: var(--r-surface); padding: 10px 14px; min-width: 120px; }
.cc-sum b { display: block; font: 700 26px var(--font-display, Lora, Georgia, serif); }
.cc-sum span { font-size: 13px; color: var(--muted); }
`;

export function mountCircle(root, opts = {}) {
  const { name: myName = '', level = 3, gender = '', reciter, localAsr = false, onFinished, onExit } = opts;
  const young = level <= 2;
  if (!document.getElementById('cc-css')) { const st = el('style'); st.id = 'cc-css'; st.textContent = CSS; document.head.append(st); }
  root.replaceChildren(); root.classList.add('cc');
  let conn = null, st = null, me = null, host = false, meta = null, surah = null, voice = null, autoHost = !!opts.autoHost;
  let engine = null, myTurn = 0, reported = false, firstEngine = true, ended = false;
  const view = el('div'); root.append(view);
  const first = String(myName).trim().split(/\s+/)[0] || '';

  getJson('meta.json').then((m) => { meta = m; if (st) render(); }).catch(() => {});
  async function surahOf(s) { if (surah?.n !== s) { const j = await getJson(`surah/${pad(s)}.json`); surah = { n: s, ...j }; } return surah; }

  // ── menu ──
  function menu(msg = '') {
    leave(false);
    const code = el('input', 'cc-in code'); code.placeholder = 'ABCD-12'; code.maxLength = 8; code.autocomplete = 'off'; code.setAttribute('aria-label', 'Circle code');
    const nm = el('input', 'cc-in'); nm.placeholder = 'Your first name'; nm.maxLength = 16; nm.value = first; nm.setAttribute('aria-label', 'Your first name');
    const err = el('p', 'cc-err', msg); err.setAttribute('role', 'alert');
    const join = () => {
      const c = cleanCode(code.value), n = nm.value.trim();
      if (!/^[A-Z]{4}-\d{2}$/.test(c)) { err.textContent = 'Type the circle code, like ABCD-12.'; return; }
      if (!n) { err.textContent = 'Please write your first name.'; return; }
      connect({ code: c, name: n });
    };
    const head = el('div');
    const ar = el('p', 'cc-ar', 'حَلْقَةُ ٱلنُّور'); ar.lang = 'ar'; ar.dir = 'rtl';
    head.append(ar, el('h1', null, 'Reading circle'), el('p', 'cc-lede', 'Read the Qur’an together with your friends, one ayah each, like a halaqah. Your Sheikh listens on your turn, and every ayah read lights a lantern on the way to the beacon.'));
    const j = el('div', 'cc-card'); j.append(el('h2', null, 'Join a circle'));
    const r1 = el('div', 'cc-row'); r1.append(code, nm, btn('cc-go', 'Join', join)); j.append(r1, err);
    const o = el('div', 'cc-card'); o.append(el('h2', null, 'Open a circle'), el('p', 'cc-note', 'For a teacher or parent, or to read with your friends: open a circle, then everyone joins with its code.'));
    const r2 = el('div', 'cc-row'); r2.append(btn('cc-go', 'Open a circle', hostNew), btn('cc-b', 'Back', () => { leave(); onExit?.(); })); o.append(r2);
    view.replaceChildren(head, j, o);
  }
  async function hostNew() {
    view.replaceChildren(el('p', 'cc-note', 'Opening a circle…'));
    try { const r = await openCircle(); ssSet({ code: r.code, key: r.hostKey }); autoHost = false; connect({ code: r.code, key: r.hostKey }); }
    catch (e) { menu(e.message); }
  }
  function connect({ code, key = '', name = '' }) {
    const saved = ssGet();
    view.replaceChildren(el('p', 'cc-note', 'Joining the circle…'));
    const c = new Conn({ code, key: key || (saved?.code === code ? saved.key ?? '' : ''), name, pk: !key && saved?.code === code ? saved.pk ?? '' : '',
      onMessage: (m) => { if (conn === c) onMsg(m); },
      onBinary: (b) => voice?.receive(b),
      onStatus: (s) => { if (conn === c && s === 'off' && !c.refused) menu('The connection to the circle was lost. Join again with the code.'); } });
    conn = c;
  }
  function leave(clear = true) {
    stopEngine(); voice?.leave(); voice = null;
    conn?.close(); conn = null; st = null;
    if (clear) ssSet(null);
  }
  function onMsg(m) {
    if (m.t === 'you') {
      me = m.pid; host = m.host;
      if (!m.host && m.pk) ssSet({ code: conn.code, pk: m.pk });
      if (m.host && autoHost && !m.pid) { autoHost = false; conn.send({ t: 'hostread', on: true, name: first || 'Me' }); }
      return;
    }
    if (m.t === 'error') { const msg = m.msg; leave(); menu(msg); return; }
    if (m.t === 'error-soft') { const p = view.querySelector('.cc-err'); if (p) p.textContent = m.msg; return; }
    if (m.t !== 'state') return;
    const prev = st; st = m;
    voice?.update(m);
    if (m.phase === 'play' && (!prev || prev.turnId !== m.turnId || prev.phase !== 'play')) turnChanged();
    if (m.phase !== 'play') stopEngine();
    if (m.phase === 'over' && prev?.phase === 'play' && !ended) { ended = true; const mine = m.players.find((p) => p.id === me); onFinished?.({ read: mine?.read ?? 0, good: mine?.good ?? 0 }); }
    if (m.phase === 'lobby') ended = false;
    render();
  }

  // ── my turn: the Sheikh listens to this one ayah ──
  const panel = buildPanel();
  function buildPanel() {
    const box = el('div', 'cc-me');
    const sheikhBox = el('div', 'hq-sheikh'); sheikhBox.dataset.state = 'idle';
    const avatar = sheikhAvatar(), tag = el('span', 'hq-s-tag', 'Sheikh'), face = el('div', 'hq-face'); face.append(avatar, tag);
    const sAr = el('p', 'hq-s-ar'); sAr.lang = 'ar'; sAr.dir = 'rtl';
    const sEn = el('p', 'hq-s-en'), bubble = el('div', 'hq-bubble'); bubble.setAttribute('aria-live', 'polite'); bubble.append(sAr, sEn);
    sheikhBox.append(face, bubble);
    const statusP = el('p', 'hq-status'); statusP.setAttribute('aria-live', 'polite');
    const mic = btn('hq-mic', 'Microphone', () => engine?.toggleMic());
    const hear = btn('hq-tool', 'Hear this ayah', () => engine?.listen());
    const pass = btn('hq-tool', 'Pass to the next friend', () => { stopEngine(); conn?.send({ t: 'pass', turnId: st?.turnId }); });
    const tools = el('div', 'hq-tools'); tools.append(mic, hear, pass);
    const side = el('aside', 'hq-side'); side.append(sheikhBox, statusP, tools);
    const stage = el('div', 'stage hq-stage');
    const main = el('div', 'hq-main'); main.append(side, stage);
    box.append(main);
    const ui = {
      sheikh(state, ar, en) { sheikhBox.dataset.state = state; avatar.dataset.state = state; tag.textContent = { speaking: 'Reciting', listening: 'Listening', prompt: 'Giving the word', stop: 'Stop' }[state] ?? 'Sheikh'; sAr.textContent = ar ?? ''; sEn.textContent = en ?? ''; },
      status(text, kind = '') { statusP.textContent = text; statusP.dataset.kind = kind; },
      where() {}, progress() {},
      mic(on) { mic.setAttribute('aria-pressed', String(!!on)); mic.textContent = on ? '● Listening' : 'Microphone paused'; },
      textSize: () => 'large',
      finished: (res) => {
        if (reported || myTurn !== st?.turnId) return;
        reported = true;
        conn?.send({ t: 'result', turnId: myTurn, words: res.tally?.words ?? 0, first: res.tally?.first ?? 0 });
      },
    };
    return { box, stage, ui };
  }
  // stopping a turn (passed, or the turn moved on): nothing is reported for it
  function stopEngine() { if (!engine) return; const e = engine; engine = null; reported = true; try { e.end(); } catch { try { e.pause(); } catch {} } try { stopVoice(); } catch {} }
  async function turnChanged() {
    stopEngine();
    if (st.phase !== 'play' || st.reader !== me || !me) return;
    myTurn = st.turnId; reported = false;
    const { SR } = getSpeechRecognition({ localAsr, track: true });
    if (!SR) { panel.ui.status('Listening needs Chrome or Edge with a microphone. Read your ayah aloud, then pass to the next friend.', 'warn'); return; }
    const turn = myTurn;
    await new Promise((r) => setTimeout(r, 50));   // the panel is on the page first
    if (turn !== st?.turnId) return;
    engine = createEngine({ stage: panel.stage, SR, level: young ? 'beginner' : 'intermediate', reciter, gender, ui: panel.ui, young, listen: 'free', speakInstructions: firstEngine, listener: 'none' });
    firstEngine = false;
    conn?.send({ t: 'reading', turnId: turn });
    try { await engine.startReading({ s1: st.s, a1: st.ayah, s2: st.s, a2: st.ayah }); }
    catch (e) { panel.ui.status(e.message || 'The ayah could not be opened.', 'warn'); }
  }

  // ── the path of lanterns to the beacon (one per ayah) ──
  function pathSvg() {
    const n = st.a2 - st.a1 + 1, W = 900, H = 170;
    const lit = new Map(st.lit.map((x) => [x.a, x]));
    const pts = Array.from({ length: n }, (_, i) => { const t = n === 1 ? 0.5 : i / (n - 1); return [60 + t * (W - 190), 120 - Math.sin(t * Math.PI * 1.2) * 34 - t * 30]; });
    const glow = st.lit.length / n;
    let s = `<svg class="cc-path" viewBox="0 0 ${W} ${H}" role="img" aria-label="${st.lit.length} of ${n} lanterns lit"><rect width="${W}" height="${H}" fill="#0F2A22"/>`;
    s += `<path d="M0 ${H} L0 140 Q 200 110 420 130 T ${W} 120 L${W} ${H}z" fill="#173D32"/>`;
    s += `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#3E5F52" stroke-width="5" stroke-dasharray="2 9" stroke-linecap="round"/>`;
    const bx = W - 70, by = 58;
    s += `<circle cx="${bx}" cy="${by}" r="${18 + glow * 26}" fill="#F2C76A" opacity="${(0.12 + glow * 0.4).toFixed(2)}"/><path d="M${bx - 9} ${by + 34}h18l-4-30h-10z" fill="#B99A5B"/><circle cx="${bx}" cy="${by}" r="9" fill="${glow >= 1 ? '#FFE7A0' : '#6B5E3E'}"/>`;
    pts.forEach(([x, y], i) => {
      const a = st.a1 + i, l = lit.get(a), now = a === st.ayah && st.phase === 'play';
      const fill = l ? (l.good ? '#F2C76A' : '#E8D9A8') : now ? '#8C7A4C' : '#3E4A44';
      if (l || now) s += `<circle cx="${x}" cy="${y - 12}" r="${now ? 17 : 14}" fill="${fill}" opacity="${now ? 0.35 : 0.3}"/>`;
      s += `<path d="M${x} ${y + 14}v-10" stroke="#5C625B" stroke-width="2"/><rect x="${x - 7}" y="${y - 20}" width="14" height="18" rx="4" fill="${fill}"/><text x="${x}" y="${y + 30}" text-anchor="middle" font-size="13" fill="#CFE0D6" font-family="Manrope, sans-serif">${a}</text>`;
    });
    return s + '</svg>';
  }

  // ── what each screen shows ──
  function render() {
    if (!st) return;
    const name = meta?.surahs?.[st.s - 1]?.en ?? `Surah ${st.s}`;
    const kids = [];
    const head = el('div'); head.append(el('h1', null, 'Reading circle'), el('p', 'cc-lede', `${name}, ayahs ${st.a1} to ${st.a2} · circle ${st.code}`));
    kids.push(head);
    const readers = st.players.filter((p) => !p.host || st.hostReads);
    if (st.phase === 'lobby') {
      const c = el('div', 'cc-card');
      c.append(el('h2', null, 'Circle code'), el('p', 'cc-code', st.code), el('p', 'cc-note', 'Friends open Guardians of Light, tap “Reading circle”, then type this code and their first name.'));
      if (host) {
        const sel = el('select', 'cc-in'); sel.setAttribute('aria-label', 'Surah');
        (meta?.surahs ?? []).forEach((x) => sel.append(new Option(`${x.n}. ${x.en}`, x.n)));
        sel.value = String(st.s);
        const max = () => meta?.surahs?.[Number(sel.value) - 1]?.ayahs ?? 286;
        const a1 = el('input', 'cc-in n'); a1.type = 'number'; a1.min = 1; a1.value = st.a1; a1.setAttribute('aria-label', 'From ayah');
        const a2 = el('input', 'cc-in n'); a2.type = 'number'; a2.min = 1; a2.value = st.a2; a2.setAttribute('aria-label', 'To ayah');
        const sendSetup = () => {
          const m = max(), x = Math.min(m, Math.max(1, Number(a1.value) || 1)), y = Math.min(m, x + 39, Math.max(x, Number(a2.value) || x));
          conn.send({ t: 'setup', s: Number(sel.value), a1: x, a2: y });
        };
        sel.onchange = () => { a1.value = 1; a2.value = Math.min(max(), 7); sendSetup(); };
        a1.onchange = sendSetup; a2.onchange = sendSetup;
        const r = el('div', 'cc-row'); r.append(el('b', null, 'Read'), sel, el('span', null, 'from ayah'), a1, el('span', null, 'to'), a2);
        const hearT = el('label', 'cc-tick'); const hi = el('input'); hi.type = 'checkbox'; hi.checked = st.hear; hi.onchange = () => conn.send({ t: 'hear', on: hi.checked });
        hearT.append(hi, 'Friends hear the reader (only the child whose turn it is; nothing is recorded)');
        const meT = el('label', 'cc-tick'); const mi = el('input'); mi.type = 'checkbox'; mi.checked = st.hostReads; mi.onchange = () => conn.send({ t: 'hostread', on: mi.checked, name: first || 'Teacher' });
        meT.append(mi, 'I will read too');
        c.append(el('h2', null, 'What will you read?'), r, hearT, meT);
      } else c.append(el('p', null, 'Waiting for the host to start the circle…'));
      c.append(el('h2', null, `Readers (${readers.length})`), people(readers));
      const row = el('div', 'cc-row');
      if (host) row.append(btn('cc-go', 'Start the circle', () => conn.send({ t: 'start' })));
      row.append(btn('cc-b', 'Leave', () => { leave(); onExit?.(); }));
      c.append(row, el('p', 'cc-err'));
      kids.push(c);
    } else if (st.phase === 'play') {
      const c = el('div', 'cc-card');
      c.insertAdjacentHTML('beforeend', pathSvg());
      const readerP = st.players.find((p) => p.id === st.reader);
      const mine = st.reader === me;
      const turn = el('div', 'cc-turn'), tp = el('p');
      if (mine) { tp.append('Your turn: ', el('span', null, `ayah ${st.ayah}`)); if (st.tries) tp.append(' · read it once more, slowly'); }
      else tp.append(`${readerP?.name ?? 'A friend'} is ${st.reading ? 'reading' : 'getting ready for'} `, el('span', null, `ayah ${st.ayah}`));
      turn.append(tp);
      // hearing the reader needs a tap (browsers start sound only after one)
      if (st.hear && voiceSupported() && !voice?.joined) turn.append(btn('cc-b', mine ? 'Let my friends hear me' : 'Hear my friends read', joinVoice));
      if (host && !mine) turn.append(btn('cc-b', 'Pass this turn', () => conn.send({ t: 'pass', turnId: st.turnId })), btn('cc-b', 'End the circle', () => conn.send({ t: 'end' })));
      c.append(turn);
      if (mine) c.append(panel.box);
      else {
        const ay = el('p', 'cc-ayah'); ay.lang = 'ar';
        surahOf(st.s).then((S) => { const a = S.ayahs?.find((x) => x.a === st.ayah); ay.textContent = a ? `${a.ar} ${arNum(st.ayah)}` : ''; }).catch(() => {});
        c.append(ay, el('p', 'cc-note', 'Follow the ayah while your friend reads. Your microphone stays off until your turn.'));
      }
      c.append(people(readers, st.reader));
      kids.push(c);
    } else {
      const c = el('div', 'cc-card'), n = st.a2 - st.a1 + 1, good = st.lit.filter((x) => x.good).length;
      c.insertAdjacentHTML('beforeend', pathSvg());
      c.append(el('h2', null, st.lit.length >= n ? 'MashaAllah! The beacon is lit' : 'The circle is over'),
        el('p', null, `Together you read ${name}, ${st.lit.length} of ${n} ayahs.${good ? ` The Sheikh found ${good} of them well read.` : ''}`));
      const sum = el('div', 'cc-sum');
      for (const p of readers) { const d = el('div'); d.append(el('b', null, String(p.read)), el('span', null, `${p.name}${p.id === me ? ' (you)' : ''}: ayah${p.read === 1 ? '' : 's'} read`)); sum.append(d); }
      c.append(sum);
      const row = el('div', 'cc-row');
      if (host) row.append(btn('cc-go', 'Read again', () => conn.send({ t: 'again' })));
      else row.append(el('span', 'cc-note', 'The host can start another circle.'));
      row.append(btn('cc-b', 'Leave', () => { leave(); onExit?.(); }));
      c.append(row);
      kids.push(c);
    }
    view.replaceChildren(...kids);
  }
  function people(list, now = null) {
    const ul = el('ul', 'cc-people');
    for (const p of list) {
      const li = el('li', p.id === now ? 'now' : '');
      li.append(el('span', 'cc-dot' + (p.on ? '' : ' off')), el('b', null, p.name + (p.id === me ? ' (you)' : '')));
      if (st.phase !== 'lobby') li.append(el('small', null, `${p.read} read`));
      if (host && !p.host) { const x = btn('x', '✕', () => conn.send({ t: 'kick', id: p.id })); x.title = `Take ${p.name} out`; x.setAttribute('aria-label', `Take ${p.name} out of the circle`); li.append(x); }
      ul.append(li);
    }
    return ul;
  }
  async function joinVoice() {
    if (voice?.joined) return;
    voice = new Voice({ send: (m) => conn?.send(m), sendBinary: (b) => conn?.sendBinary(b), onChange: () => {} });
    try { await voice.join(); voice.update(st); render(); } catch { voice = null; }
  }

  // start: straight into a circle (an invitation, or a code in the address), or the menu
  if (opts.code && opts.key) connect({ code: opts.code, key: opts.key });
  else if (opts.code && first) connect({ code: opts.code, name: first });
  else menu();
  return { stop() { leave(); root.classList.remove('cc'); } };
}
