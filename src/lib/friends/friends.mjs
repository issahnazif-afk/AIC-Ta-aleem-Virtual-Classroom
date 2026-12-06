// Friends on the Classroom home: who is online (classmates in a real class and friends both families approved), and
// set messages the children tap: never typed, so nothing unkind or private can be sent. The hub is
// cloudflare/friends-hub.js on the Ta'aleem rooms Worker; it checks the child's own sign-in with the class log.
// "Race me in Noor Trail!" opens a race room (src/lib/runner/race.mjs) and sends its code; the friend taps
// "Join the race". Young readers (Levels 1 and 2) hear every message read aloud by the device's own voice.
//   mountFriends({ token, level, onRace(code, host), onCircle(code, key) }) → { visible(on), stop() }
// "Read with me in Guardians of Light!" opens a reading circle (src/lib/circle/circle.mjs) the same way.
import { apiBase } from '../pairs/online.mjs';
import { openRace } from '../runner/race-room.mjs';

export const PHRASES = {
  salam: { text: 'Assalamu alaikum!', ar: 'السَّلَامُ عَلَيْكُمْ', icon: 'wave' },
  wasalam: { text: 'Wa alaikum assalam!', ar: 'وَعَلَيْكُمُ السَّلَامُ', icon: 'wave' },
  mashaallah: { text: 'MashaAllah!', ar: 'مَا شَاءَ ٱللَّٰهُ', icon: 'spark' },
  jazak: { text: 'JazakAllahu khayran!', ar: 'جَزَاكَ ٱللَّٰهُ خَيْرًا', icon: 'heart' },
  race: { text: 'Race me in Noor Trail!', icon: 'flag' },
  circle: { text: 'Read with me in Guardians of Light!', icon: 'book' },
  learn: { text: "Let's learn together!", icon: 'book' },
  star: { text: 'You are a star!', icon: 'star' },
  miss: { text: 'I miss you!', icon: 'heart' },
  bye: { text: 'See you soon, in sha Allah!', icon: 'moon' },
  yes: { text: 'Yes!', icon: 'check' },
  later: { text: 'Not now, maybe later.', icon: 'clock' },
};
// what to tap after a message arrives
const REPLIES = { circle: ['later'], salam: ['wasalam'], wasalam: ['mashaallah', 'learn'], mashaallah: ['jazak'], jazak: ['star'], star: ['jazak'], learn: ['yes', 'later'], miss: ['miss', 'race'], bye: ['bye'], race: ['later'], yes: ['star'], later: ['bye'] };
const ICONS = {
  wave: '<path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5V4.5a1.5 1.5 0 0 1 3 0V11m0-5a1.5 1.5 0 0 1 3 0v6m0-3a1.5 1.5 0 0 1 3 0v4.5a7 7 0 0 1-7 7h-.6a6 6 0 0 1-4.6-2.2L4.6 15a1.6 1.6 0 0 1 2.4-2.1L8 14"/>',
  spark: '<path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  flag: '<path d="M5 21V4m0 0h11l-2 4 2 4H5"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zm0 15A2.5 2.5 0 0 0 6.5 23H20v-5"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19.5a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 14.2A5 5 0 0 1 21 19"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const svg = (k, cls = 'fr-ic') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const HUES = ['#2F7D5B', '#B7791F', '#3D6FA8', '#A0522D', '#6B5BA8', '#2C8C8C'];
const hue = (id) => HUES[parseInt(String(id).slice(0, 2), 16) % HUES.length];

const CSS = `
.fr-btn { position: fixed; left: max(14px, env(safe-area-inset-left)); bottom: max(14px, env(safe-area-inset-bottom)); z-index: 60; display: inline-flex; align-items: center; gap: 8px; border: 0; border-radius: 999px; padding: 10px 16px 10px 12px; background: var(--forest, #173D32); color: #fff; font: 700 15px var(--font-ui, system-ui); box-shadow: 0 6px 18px rgba(15,42,34,.28); cursor: pointer; }
.fr-btn .fr-ic { width: 24px; height: 24px; }
.fr-btn b { min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; background: var(--gold, #B99A5B); color: #fff; font-size: 13px; display: grid; place-items: center; }
.fr-btn[data-n="0"] b { background: rgba(255,255,255,.25); }
.fr-young .fr-btn { font-size: 17px; padding: 12px 18px 12px 14px; }
.fr-sheet { position: fixed; inset: 0; z-index: 70; display: grid; place-items: end center; background: rgba(15,42,34,.35); }
.fr-card { width: min(520px, 100%); max-height: min(86vh, 720px); overflow: auto; background: var(--surface, #fff); color: var(--ink, #292D29); border-radius: var(--r-large, 18px) var(--r-large, 18px) 0 0; padding: 18px 18px max(18px, env(safe-area-inset-bottom)); box-shadow: 0 -8px 30px rgba(15,42,34,.25); font-family: var(--font-ui, system-ui); }
@media (min-width: 700px) { .fr-sheet { place-items: center; } .fr-card { border-radius: var(--r-large, 18px); } }
.fr-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.fr-head h2 { margin: 0; flex: 1; font: 700 22px var(--font-display, Georgia); }
.fr-x { border: 0; background: var(--accent-soft, #E9EEE4); border-radius: 50%; width: 38px; height: 38px; display: grid; place-items: center; cursor: pointer; color: inherit; }
.fr-x .fr-ic { width: 20px; height: 20px; }
.fr-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.fr-person { width: 100%; display: flex; align-items: center; gap: 12px; border: 1px solid var(--line, #E3DDCD); background: var(--bg, #F7F4EA); border-radius: var(--r-surface, 14px); padding: 10px 12px; font: inherit; text-align: left; cursor: pointer; color: inherit; }
.fr-person:hover { border-color: var(--forest, #173D32); }
.fr-av { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; color: #fff; font-weight: 800; font-size: 19px; flex: none; position: relative; }
.fr-av::after { content: ''; position: absolute; right: 0; bottom: 0; width: 12px; height: 12px; border-radius: 50%; background: #3BB273; border: 2px solid #fff; }
.fr-person b { display: block; font-size: 17px; }
.fr-person div span { font-size: 13px; color: var(--muted, #5C625B); }
.fr-empty, .fr-note { color: var(--muted, #5C625B); font-size: 14.5px; line-height: 1.5; margin: 8px 0; }
.fr-code { margin-top: 14px; padding: 12px 14px; border-radius: var(--r-surface, 14px); background: var(--gold-soft, #F1EAD8); font-size: 14px; line-height: 1.5; }
.fr-code b { font-size: 18px; letter-spacing: 2px; color: var(--gold-text, #7A6232); }
.fr-phr { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
.fr-p { display: flex; flex-direction: column; align-items: center; gap: 6px; border: 1px solid var(--line, #E3DDCD); background: var(--surface, #fff); border-radius: var(--r-surface, 14px); padding: 12px 8px; font: 700 14.5px var(--font-ui, system-ui); color: inherit; cursor: pointer; text-align: center; }
.fr-p .fr-ic { width: 30px; height: 30px; color: var(--forest, #173D32); }
.fr-p small { font: 400 16px var(--font-ar-ui, serif); color: var(--muted, #5C625B); direction: rtl; }
.fr-p.fr-race, .fr-p.fr-circle { grid-column: 1 / -1; flex-direction: row; justify-content: center; background: var(--forest, #173D32); color: #fff; }
.fr-p.fr-race .fr-ic, .fr-p.fr-circle .fr-ic { color: #fff; }
.fr-p.fr-circle { background: var(--gold-text, #7A6232); }
.fr-p:disabled { opacity: .5; cursor: default; }
.fr-young .fr-p { font-size: 16px; padding: 14px 8px; }
.fr-sent { min-height: 1.4em; margin: 10px 0 0; font-weight: 700; color: var(--forest, #173D32); }
.fr-toasts { position: fixed; top: max(12px, env(safe-area-inset-top)); right: 12px; left: 12px; z-index: 80; display: grid; justify-items: end; gap: 8px; pointer-events: none; }
.fr-toast { pointer-events: auto; width: min(380px, 100%); background: var(--surface, #fff); color: var(--ink, #292D29); border: 1px solid var(--line, #E3DDCD); border-left: 5px solid var(--gold, #B99A5B); border-radius: var(--r-surface, 14px); padding: 12px 14px; box-shadow: 0 10px 30px rgba(15,42,34,.25); font-family: var(--font-ui, system-ui); animation: fr-in .25s var(--ease, ease); }
@keyframes fr-in { from { transform: translateY(-10px); opacity: 0; } }
.fr-toast .fr-who { display: flex; gap: 10px; align-items: center; }
.fr-toast .fr-av { width: 38px; height: 38px; font-size: 16px; }
.fr-toast .fr-av::after { display: none; }
.fr-toast p { margin: 0; font-size: 16px; line-height: 1.35; }
.fr-toast .fr-acts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.fr-toast .fr-acts button { border: 1px solid var(--line, #E3DDCD); background: var(--bg, #F7F4EA); border-radius: 999px; padding: 7px 12px; font: 700 14px var(--font-ui, system-ui); cursor: pointer; color: inherit; }
.fr-toast .fr-acts .fr-go { background: var(--forest, #173D32); color: #fff; border-color: transparent; }
`;

export function mountFriends({ token, level = 1, onRace, onCircle }) {
  const young = level <= 2;
  if (!document.getElementById('fr-css')) { const st = el('style'); st.id = 'fr-css'; st.textContent = CSS; document.head.append(st); }
  const wrap = el('div', young ? 'fr-young' : ''); document.body.append(wrap);
  const btn = el('button', 'fr-btn'); btn.type = 'button'; btn.dataset.n = '0'; btn.hidden = true;
  btn.innerHTML = `${svg('people')}<span>Friends</span><b>0</b>`;
  const toasts = el('div', 'fr-toasts'); toasts.setAttribute('aria-live', 'polite');
  wrap.append(btn, toasts);
  let ws = null, closed = false, tries = 0, me = null, online = [], sheet = null, view = null, sentNote = null;

  const say = (text) => { if (!young || !('speechSynthesis' in window)) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; speechSynthesis.speak(u); } catch {} };
  let ac = null;
  const chime = () => { try { ac ??= new AudioContext(); [784, 1046].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.12; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.45); }); } catch {} };

  function connect() {
    if (closed || !token) return;
    ws = new WebSocket(`${apiBase().replace(/^http/, 'ws')}/api/friends/ws`);
    ws.onopen = () => { tries = 0; ws.send(JSON.stringify({ t: 'hello', token, doing: 'home' })); };
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'me') { me = m; btn.hidden = false; render(); }
      else if (m.t === 'online') { online = m.list; btn.dataset.n = String(online.length); btn.querySelector('b').textContent = String(online.length); btn.setAttribute('aria-label', `Friends: ${online.length} online`); render(); }
      else if (m.t === 'msg') incoming(m);
      else if (m.t === 'sent' && sentNote) sentNote.textContent = m.ok ? `Sent: ${PHRASES[m.m]?.text ?? ''}` : 'Your friend has just gone away.';
      else if (m.t === 'off' || m.t === 'error') { closed = true; btn.hidden = true; }
    };
    ws.onclose = (e) => { if (closed || e.code >= 4000) return; btn.hidden = !me; if (tries++ < 8) setTimeout(connect, Math.min(30000, 1500 * tries)); };
  }
  const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
  // the hub takes one message every 2 seconds, and one every 3 seconds to the same friend: a quick reply waits its
  // turn here instead of being lost
  let lastSay = 0; const lastTo = {};
  function sayTo(to, m, room) {
    const now = Date.now(), at = Math.max(now, lastSay + 2100, (lastTo[to] ?? 0) + 3100);
    lastSay = at; lastTo[to] = at;
    setTimeout(() => send({ t: 'say', to, m, room }), at - now);
  }

  function open(v = { kind: 'list' }) {
    view = v;
    if (!sheet) {
      sheet = el('div', 'fr-sheet'); sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true');
      sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });
      document.addEventListener('keydown', onKey);
      wrap.append(sheet);
    }
    render();
  }
  function close() { sheet?.remove(); sheet = null; view = null; document.removeEventListener('keydown', onKey); btn.focus(); }
  function onKey(e) { if (e.key === 'Escape') close(); }
  const avatar = (p) => { const a = el('span', 'fr-av', (p.name || '?').charAt(0).toUpperCase()); a.style.background = hue(p.id); return a; };

  function render() {
    if (!sheet || !me) return;
    const card = el('div', 'fr-card'), head = el('div', 'fr-head');
    const x = el('button', 'fr-x'); x.type = 'button'; x.innerHTML = svg('close'); x.setAttribute('aria-label', 'Close'); x.onclick = close;
    if (view.kind === 'list') {
      head.append(el('h2', null, 'Friends online'), x); card.append(head);
      if (!online.length) card.append(el('p', 'fr-empty', 'No friends are online right now. When a classmate or a friend opens Ta’aleem, you will see them here.'));
      else {
        const ul = el('ul', 'fr-list');
        for (const p of online) {
          const li = el('li'), b = el('button', 'fr-person'); b.type = 'button';
          const t = el('div'); t.append(el('b', null, p.name), el('span', null, p.friend ? 'Friend' : 'Classmate'));
          b.append(avatar(p), t);
          b.onclick = () => { say(p.name); open({ kind: 'to', p }); };
          li.append(b); ul.append(li);
        }
        card.append(ul);
      }
      const code = el('p', 'fr-code');
      code.append('Your friend code is ', el('b', null, me.code), '. To add a friend, give it to your mum or dad: they add friends on Ta’aleem’s Family page.');
      card.append(code);
    } else {
      const p = online.find((o) => o.id === view.p.id) ?? view.p;
      const back = el('button', 'fr-x'); back.type = 'button'; back.setAttribute('aria-label', 'Back'); back.innerHTML = '<svg class="fr-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
      back.onclick = () => open({ kind: 'list' });
      head.append(back, avatar(p), el('h2', null, p.name), x); card.append(head);
      const here = online.some((o) => o.id === p.id);
      card.append(el('p', 'fr-note', here ? `Tap a message to send it to ${p.name}.` : `${p.name} has gone away for now.`));
      const grid = el('div', 'fr-phr');
      // the race first (a full row), then the rest in pairs
      for (const id of [...(onCircle && level >= 2 ? ['circle'] : []), 'race', 'salam', 'mashaallah', 'jazak', 'learn', 'star', 'miss', 'bye']) {
        const ph = PHRASES[id];
        const b = el('button', 'fr-p' + (id === 'race' ? ' fr-race' : id === 'circle' ? ' fr-circle' : '')); b.type = 'button'; b.disabled = !here;
        b.innerHTML = svg(ph.icon); b.append(el('span', null, ph.text)); if (ph.ar) b.append(el('small', null, ph.ar));
        b.onmouseenter = () => say(ph.text);
        b.onclick = () => sendTo(p, id);
        grid.append(b);
      }
      card.append(grid);
      sentNote = el('p', 'fr-sent'); sentNote.setAttribute('role', 'status'); card.append(sentNote);
    }
    sheet.replaceChildren(card);
  }

  async function sendTo(p, id) {
    if (id === 'circle') {
      if (sentNote) sentNote.textContent = 'Opening a reading circle…';
      try {
        const { openCircle } = await import('../circle/circle.mjs');
        const r = await openCircle();
        sayTo(p.id, 'circle', r.code);
        close();
        setTimeout(() => onCircle?.(r.code, r.hostKey), Math.max(300, lastSay - Date.now() + 300));
      } catch { if (sentNote) sentNote.textContent = 'The circle could not be opened. Please try again.'; }
      return;
    }
    if (id === 'race') {
      if (sentNote) sentNote.textContent = 'Opening a race…';
      try {
        const r = await openRace();
        try { sessionStorage.setItem('trail-race', JSON.stringify({ code: r.code, key: r.hostKey, autoHost: true })); } catch {}
        sayTo(p.id, 'race', r.code);
        setTimeout(() => onRace?.(r.code, true), Math.max(400, lastSay - Date.now() + 400));
      } catch { if (sentNote) sentNote.textContent = 'The race could not be opened. Please try again.'; }
      return;
    }
    sayTo(p.id, id);
    say(PHRASES[id].text);
  }

  function incoming(m) {
    const ph = PHRASES[m.m]; if (!ph) return;
    chime();
    const t = el('div', 'fr-toast'), who = el('div', 'fr-who'), txt = el('p');
    txt.append(el('b', null, m.name), ` says: ${ph.text}`);
    who.append(avatar({ id: m.from, name: m.name }), txt);
    t.append(who);
    const acts = el('div', 'fr-acts');
    const gone = () => t.remove();
    if (m.m === 'race' && m.room) {
      const go = el('button', 'fr-go', 'Join the race'); go.type = 'button'; go.onclick = () => { gone(); onRace?.(m.room, false); };
      acts.append(go);
    }
    if (m.m === 'circle' && m.room) {
      const go = el('button', 'fr-go', 'Join the circle'); go.type = 'button'; go.onclick = () => { gone(); onCircle?.(m.room, null); };
      acts.append(go);
    }
    for (const r of REPLIES[m.m] ?? []) {
      const b = el('button', null, PHRASES[r].text); b.type = 'button';
      b.onclick = () => { sayTo(m.from, r); say(PHRASES[r].text); gone(); };
      acts.append(b);
    }
    const x = el('button', null, 'Close'); x.type = 'button'; x.onclick = gone; acts.append(x);
    t.append(acts);
    toasts.prepend(t);
    while (toasts.children.length > 3) toasts.lastChild.remove();
    setTimeout(gone, m.m === 'race' ? 60000 : 20000);
    say(`${m.name} says: ${ph.text}`);
  }

  btn.onclick = () => open({ kind: 'list' });
  connect();
  return {
    visible(on) { wrap.hidden = !on; if (!on && sheet) close(); },
    stop() { closed = true; try { ws?.close(); } catch {} wrap.remove(); document.removeEventListener('keydown', onKey); },
  };
}
