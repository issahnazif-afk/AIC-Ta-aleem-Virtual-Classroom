// Twin Doors (src/pages/play/pairs/): a memory game of pairs behind numbered doors, in three ways to play.
//   Alone        climb your level's stages; fewer turns, more stars (progress.twinDoors, the stars and missions)
//   Together     2–8 players or teams take turns on this screen (the classroom board): a pair keeps the turn
//   Online       an adult opens a room from a stage, players join with the code on their own devices and take turns
//                on one shared board (cloudflare/pairs-room.js)
// In every group game the leaderboard sits beside the board and moves as the game goes, and the winner is shown at
// the end. Opened from the classroom, the student's sign-in comes over for this tab (sessionStorage 'pairs-me').
import { GAME, LEVELS, LEVEL_INFO, stagesOf, stageById, pairsOf } from './content.mjs';
import { deal, newGame, flip, settle, standings, soloStars, COLOURS, MAX_PLAYERS } from './rules.mjs';
import { openRoom, Room } from './online.mjs';
import { configure, getProgress, saveProgress, boardAdd } from '../classlog.mjs';
import { record } from '../rewards.mjs';
import { say, sayLetter, stopSound } from '../voice.mjs';
import { byLetter } from '../alifba.mjs';
import { playAyah } from '../games.mjs';
import { u } from '../url.mjs';

const RECITER = 'Husary_128kbps';
const LOCAL = 'twin-doors';
const loadLocal = () => { try { return JSON.parse(localStorage.getItem(LOCAL)) ?? {}; } catch { return {}; } };
const saveLocal = (v) => { try { localStorage.setItem(LOCAL, JSON.stringify({ ...loadLocal(), ...v })); } catch {} };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// h('div.cls', { attrs }, ...children)
function h(sel, attrs, ...kids) {
  const [tag, ...cls] = sel.split('.');
  const e = document.createElement(tag || 'div');
  if (cls.length) e.className = cls.join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) e.style.setProperty(p.startsWith('--') ? p : p.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), x);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}
const ar = (text, cls = '') => h('span.tw-ar' + (cls ? '.' + cls : ''), { lang: 'ar', dir: 'rtl' }, text);
const button = (cls, label, onclick, attrs = {}) => h('button.' + cls, { type: 'button', onclick, ...attrs }, label);
const STAR = '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><path fill="currentColor" d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/></svg>';
const stars = (n, of = 3) => { const s = h('span.tw-stars', { 'aria-label': `${n} of ${of} stars` }); for (let k = 0; k < of; k++) { const i = h('span' + (k < n ? '.on' : '')); i.innerHTML = STAR; s.append(i); } return s; };

// the sound behind a door: a letter's name, a syllable, a Qur'an example
function hear(f) {
  const x = f?.hear; if (!x) return;
  if (x.letter) { const L = byLetter(x.letter); if (L) sayLetter(L); }
  else if (x.id) say(x.id, x.ar || '');
  else if (x.ref) playAyah(x.ref, RECITER).catch(() => {});
}

// ── the board ───────────────────────────────────────────────────
// view: { cards: [{ gone, face, by? }], open: [i, j?], miss?: bool, canTap: bool, colourOf: (pid) => colour }
function makeBoard(host, count, onTap) {
  const grid = h('div.tw-grid');
  const doors = [];
  for (let i = 0; i < count; i++) {
    const face = h('span.tw-face');
    const d = h('button.tw-door', { type: 'button', 'aria-label': `Door ${i + 1}`, onclick: () => onTap(i) },
      h('span.tw-back', h('span.tw-num', String(i + 1)), h('span.tw-knob')), face);
    d._face = face; doors.push(d); grid.append(d);
  }
  host.replaceChildren(grid);
  const fit = () => {
    const w = host.clientWidth, ht = host.clientHeight, gap = Math.max(6, Math.min(14, w / 80));
    let best = { s: 0, cols: 4 };
    for (let cols = 2; cols <= 12; cols++) {
      const rows = Math.ceil(count / cols);
      const s = Math.min((w - gap * (cols - 1)) / cols, ((ht - gap * (rows - 1)) / rows) * 0.8);
      if (s > best.s) best = { s, cols };
    }
    grid.style.setProperty('--cols', best.cols);
    grid.style.setProperty('--tw', `${Math.floor(best.s)}px`);
    grid.style.setProperty('--gap', `${gap}px`);
  };
  const ro = new ResizeObserver(fit); ro.observe(host); fit();
  function update(v) {
    v.cards.forEach((c, i) => {
      const d = doors[i], up = v.open.includes(i);
      const shown = (up || c.gone) && c.face;
      d.classList.toggle('up', !!(up && c.face));
      d.classList.toggle('gone', !!c.gone);
      d.classList.toggle('miss', !!(v.miss && up));
      d.disabled = !v.canTap || c.gone || up;
      if (c.gone && c.by && v.colourOf) d.style.setProperty('--by', v.colourOf(c.by)); else d.style.removeProperty('--by');
      const key = shown ? JSON.stringify(c.face) : '';
      if (d._key !== key) {
        d._key = key;
        d._face.replaceChildren();
        d._face.className = 'tw-face';
        if (shown) {
          const f = c.face;
          if (f.ar) d._face.classList.add('ar'); if (f.small) d._face.classList.add('small'); if (f.latin) d._face.classList.add('latin');
          // size by the letters only (harakat and Qur'an marks take no width of their own)
          const n = f.show.replace(/[ً-ٰٟۖ-ۭـ\s]/g, '').length;
          if (f.ar) d._face.classList.add(n <= 2 ? 'letter' : n <= 7 ? 'word' : 'phrase');
          d._face.append(f.ar ? ar(f.show, 'main') : h('span.main', f.show));
          if (f.sub) d._face.append(h('span.sub', f.sub));
          d.setAttribute('aria-label', `Door ${i + 1}: ${f.show}${f.sub ? ', ' + f.sub : ''}`);
        } else d.setAttribute('aria-label', `Door ${i + 1}, closed`);
      }
    });
  }
  return { update, stop: () => ro.disconnect() };
}

// ── the leaderboard beside the board ────────────────────────────
// rows: [{ id, name, pairs, misses, place, on? }], turn: id
function makeLeaders(host, title = 'Leaderboard') {
  const list = h('ol.tw-leaders');
  host.replaceChildren(h('h2.tw-side-h', title), list);
  const rows = new Map();
  return function update(rs, turn, colourOf, total) {
    const ROW = 58;
    list.style.height = `${rs.length * ROW}px`;
    const max = Math.max(1, total || Math.max(...rs.map((r) => r.pairs), 1));
    for (const [id, el] of rows) if (!rs.some((r) => r.id === id)) { el.remove(); rows.delete(id); }
    rs.forEach((r, k) => {
      let el = rows.get(r.id);
      if (!el) {
        el = h('li.tw-row', h('b.tw-place'), h('span.tw-dot'), h('span.tw-name'), h('b.tw-pairs'), h('span.tw-meter', h('i')));
        rows.set(r.id, el); list.append(el);
      }
      el.style.transform = `translateY(${k * ROW}px)`; el.style.order = String(k);
      el.style.setProperty('--c', colourOf(r.id));
      el.classList.toggle('turn', r.id === turn);
      el.classList.toggle('off', r.on === false);
      el.classList.toggle('first', r.place === 1 && r.pairs > 0);
      el.querySelector('.tw-place').textContent = r.pairs > 0 ? String(r.place) : '–';
      el.querySelector('.tw-name').textContent = r.name + (r.on === false ? ' (away)' : '');
      const p = el.querySelector('.tw-pairs');
      if (p.textContent !== String(r.pairs)) { p.textContent = String(r.pairs); p.classList.remove('pop'); void p.offsetWidth; p.classList.add('pop'); }
      el.querySelector('.tw-meter i').style.width = `${(r.pairs / max) * 100}%`;
    });
  };
}

// ── the page ────────────────────────────────────────────────────
export async function start(root) {
  let me = null;
  try { me = JSON.parse(sessionStorage.getItem('pairs-me') || 'null'); } catch {}
  if (me?.url) configure(me.url);
  let progress = me?.token ? await getProgress({ token: me.token, username: me.username }).catch(() => ({})) : (loadLocal().guestProgress ?? {});
  const td = () => (progress.twinDoors ??= { stars: {}, plays: 0 });
  const persist = () => (me?.token ? saveProgress({ token: me.token, username: me.username, progress }) : Promise.resolve(saveLocal({ guestProgress: progress })));
  let level = Number(loadLocal().level) || me?.level || 1;
  if (!LEVELS.includes(level)) level = 1;
  const home = me ? u('') : null;
  let leave = () => {};
  const screen = (...kids) => { leave(); leave = () => {}; stopSound(); root.replaceChildren(...kids); window.scrollTo(0, 0); };

  // a link with ?join=CODE goes straight to joining
  const joinCode = new URLSearchParams(location.search).get('join');

  function topbar(backTo, title) {
    return h('header.tw-bar',
      backTo ? button('tw-round', '‹', backTo, { 'aria-label': 'Back' }) : home ? h('a.tw-round', { href: home, 'aria-label': 'Back to the classroom' }, '‹') : null,
      h('div.tw-title', h('b', title ?? GAME.name), ar(GAME.ar, 'title')));
  }
  function levelChips(onPick) {
    return h('div.tw-levels', { role: 'radiogroup', 'aria-label': 'Your level' }, LEVELS.map((n) => button('tw-chip' + (n === level ? '.on' : ''), [h('b', LEVEL_INFO[n].label), h('small', LEVEL_INFO[n].ages)],
      () => { level = n; saveLocal({ level }); onPick(); }, { role: 'radio', 'aria-checked': String(n === level) })));
  }

  // ── menu
  function menu() {
    const code = h('input.tw-input', { placeholder: 'ABCD-12', maxlength: 8, 'aria-label': 'Room code', autocomplete: 'off', autocapitalize: 'characters' });
    screen(h('div.tw-page',
      topbar(null),
      h('section.tw-hero', h('h1', GAME.name), ar(GAME.ar, 'big'), h('p', GAME.line)),
      levelChips(menu),
      h('div.tw-modes',
        button('tw-mode', [h('b', 'Play alone'), h('span', `Climb the ${stagesOf(level).length} stages of ${LEVEL_INFO[level].label}. Fewer turns, more stars.`)], () => pickStage('solo')),
        button('tw-mode', [h('b', 'Play together here'), h('span', '2 to 8 players or teams take turns on this screen. Great on the classroom board.')], () => pickStage('group')),
        button('tw-mode', [h('b', 'Open an online room'), h('span', 'For a teacher or parent: open a room, and everyone joins with the code on their own device.')], () => pickStage('host'))),
      h('form.tw-join', { onsubmit: (e) => { e.preventDefault(); if (code.value.trim()) joinScreen(code.value); } },
        h('label', { for: 'tw-code' }, h('b', 'Have a room code?'), ' Join an online game.'), code, button('tw-btn.go', 'Join', null, { type: 'submit' }))));
    code.id = 'tw-code';
  }

  // ── stages of the level
  function pickStage(mode) {
    const list = stagesOf(level), best = td().stars;
    const open = (k) => mode !== 'solo' || k === 0 || (best[list[k - 1].id] ?? 0) > 0;
    const heads = { solo: 'Play alone', group: 'Play together here', host: 'Open an online room' };
    screen(h('div.tw-page',
      topbar(menu, heads[mode]),
      levelChips(() => pickStage(mode)),
      h('ol.tw-stages', list.map((s, k) => h('li', button('tw-stage' + (open(k) ? '' : '.locked'), [
        h('span.tw-stage-n', String(s.n)),
        h('span.tw-stage-t', h('b', s.title), h('small', `${s.pairs} pairs · ${s.pairs * 2} doors`), h('small.line', s.line)),
        mode === 'solo' ? (open(k) ? stars(best[s.id] ?? 0) : h('span.tw-lock', 'Finish stage ' + k + ' first')) : null,
      ], () => { if (!open(k)) return; if (mode === 'solo') playLocal(s, null); else if (mode === 'group') groupSetup(s); else hostRoom(s); }, open(k) ? {} : { 'aria-disabled': 'true' })))),
    ));
  }

  // ── names for playing together on one screen
  function groupSetup(stage) {
    const saved = loadLocal().names ?? [];
    let n = Math.max(2, Math.min(MAX_PLAYERS, saved.length || 2));
    const inputs = h('div.tw-names');
    const draw = () => {
      const old = [...inputs.querySelectorAll('input')].map((x) => x.value);
      inputs.replaceChildren(...Array.from({ length: n }, (_, k) => h('label.tw-name-in', { style: { '--c': COLOURS[k] } }, h('span.tw-dot'),
        h('input.tw-input', { value: old[k] ?? saved[k] ?? `Team ${k + 1}`, maxlength: 16, 'aria-label': `Player or team ${k + 1}` }))));
      count.textContent = String(n);
    };
    const count = h('b.tw-count');
    screen(h('div.tw-page',
      topbar(() => pickStage('group'), 'Play together here'),
      h('section.tw-card',
        h('h2', stage.title), h('p', 'Take turns opening two doors. Find a pair and you go again. Miss, and it is the next player’s turn. The most pairs wins.'),
        h('div.tw-stepper', h('span', 'Players or teams'), button('tw-round', '−', () => { if (n > 2) { n--; draw(); } }, { 'aria-label': 'Fewer' }), count, button('tw-round', '+', () => { if (n < MAX_PLAYERS) { n++; draw(); } }, { 'aria-label': 'More' })),
        inputs,
        button('tw-btn.go', 'Start', () => {
          const names = [...inputs.querySelectorAll('input')].map((x, k) => x.value.trim().slice(0, 16) || `Team ${k + 1}`);
          saveLocal({ names }); playLocal(stage, names);
        }))));
    draw();
  }

  // ── a game on this screen (alone, or taking turns)
  function playLocal(stage, names) {
    const solo = !names;
    const players = (names ?? [me?.name || 'You']).map((name, k) => ({ id: 'p' + k, name }));
    const colourOf = (id) => COLOURS[+id.slice(1) % COLOURS.length];
    const g = newGame(deal(pairsOf(stage), stage.pairs), players);
    const total = g.cards.length / 2;
    let busy = false, miss = false, t0 = Date.now(), tick = 0;
    const boardHost = h('div.tw-board'), side = h('aside.tw-side'), banner = h('div.tw-banner', { 'aria-live': 'polite' });
    screen(h('div.tw-game' + (solo ? '.solo' : ''), topbar(() => (solo ? pickStage('solo') : groupSetup(stage)), stage.title), banner, h('main.tw-main', boardHost, side)));
    const board = makeBoard(boardHost, g.cards.length, tap);
    // with ?test=1 in the address, each door carries its pair for the automated checks
    if (/[?&]test=1(&|$)/.test(location.search)) boardHost.querySelectorAll('.tw-door').forEach((d, i) => (d.dataset.pair = g.cards[i].pair));
    let leaders = null, soloStats = null;
    if (solo) {
      soloStats = { found: h('b'), moves: h('b'), time: h('b') };
      side.replaceChildren(h('h2.tw-side-h', 'Your game'),
        h('dl.tw-stats', h('dt', 'Pairs found'), h('dd', soloStats.found), h('dt', 'Turns'), h('dd', soloStats.moves), h('dt', 'Time'), h('dd', soloStats.time)),
        h('p.tw-tip', `Three stars: find all ${total} pairs in ${Math.floor(total * 1.7)} turns or fewer.`));
      tick = setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); soloStats.time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 500);
    } else leaders = makeLeaders(side);
    leave = () => { clearInterval(tick); board.stop(); };
    const say1 = (text, c) => { banner.textContent = text; banner.style.setProperty('--c', c ?? 'transparent'); };
    function draw() {
      board.update({ cards: g.cards, open: g.open, miss, canTap: !busy && !g.over, colourOf });
      if (solo) { soloStats.found.textContent = `${total - g.cards.filter((c) => !c.gone).length / 2} of ${total}`; soloStats.moves.textContent = String(g.moves); }
      else leaders(standings(g), g.over ? null : g.players[g.turn].id, colourOf, total);
    }
    const turnLine = () => { const p = g.players[g.turn]; say1(`${p.name}’s turn`, colourOf(p.id)); };
    if (solo) say1(stage.line); else turnLine();
    draw();
    async function tap(i) {
      if (busy || g.over) return;
      const who = g.players[g.turn];
      const r = flip(g, i);
      if (!r.ok) return;
      hear(g.cards[i].face);
      if (r.kind === 'match') {
        g.cards[r.i].by = g.cards[r.j].by = who.id;
        say1(solo ? 'A pair! Masha’Allah.' : `${who.name} found a pair and goes again!`, colourOf(who.id));
        draw();
        if (g.over) { busy = true; draw(); await wait(900); return finish(); }
      } else if (r.kind === 'miss') {
        busy = true; miss = true;
        say1(solo ? 'Not a pair. Remember where they are!' : `Not a pair. Remember where they are!`, solo ? null : colourOf(who.id));
        draw();
        await wait(solo ? 1200 : 1700);
        settle(g); busy = false; miss = false;
        if (!solo) turnLine();
        draw();
      } else draw();
    }
    function finish() {
      clearInterval(tick);
      if (solo) {
        const n = soloStars(g.moves, total), best = td().stars, first = best[stage.id] == null;
        td().plays++;
        if ((best[stage.id] ?? 0) < n) best[stage.id] = n;
        record(progress, { kind: 'match', key: `twin-doors:${stage.id}`, score: n, good: n >= 2 });
        persist();
        if (me?.token) boardAdd({ token: me.token, act: 'games', good: n >= 2 }).catch(() => {});
        const list = stagesOf(stage.level), next = list[stage.n];
        const secs = Math.round((Date.now() - t0) / 1000);
        overlay(h('div.tw-end',
          h('b.tw-end-h', n === 3 ? 'Mumtaz! Excellent!' : n === 2 ? 'Masha’Allah, well done!' : 'You found them all!'),
          stars(n), h('p', `${total} pairs in ${g.moves} turns · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`),
          n < 3 ? h('p.tw-tip', `For three stars: ${Math.floor(total * 1.7)} turns or fewer.`) : first && next ? h('p.tw-tip', `Stage ${next.n} is open.`) : null,
          h('div.tw-end-row', button('tw-btn', 'Play again', () => playLocal(stage, null)), next ? button('tw-btn.go', `Next: ${next.title}`, () => playLocal(next, null)) : button('tw-btn.go', 'All stages', () => pickStage('solo')))));
      } else {
        const rs = standings(g), top = rs.filter((r) => r.place === 1);
        overlay(winnerCard(rs, top, colourOf, [button('tw-btn', 'Play again', () => playLocal(stage, names)), button('tw-btn.go', 'Another stage', () => pickStage('group'))]));
      }
    }
  }

  function winnerCard(rs, top, colourOf, actions) {
    return h('div.tw-end',
      h('small.tw-end-k', top.length > 1 ? 'A draw!' : 'The winner'),
      h('div.tw-winners', top.map((r) => h('b.tw-win', { style: { '--c': colourOf(r.id) } }, r.name))),
      h('p', top.length > 1 ? `${top.map((r) => r.name).join(' and ')} found ${top[0].pairs} pairs each.` : `${top[0].pairs} ${top[0].pairs === 1 ? 'pair' : 'pairs'} found. Masha’Allah!`),
      h('ol.tw-final', rs.map((r) => h('li', { style: { '--c': colourOf(r.id) } }, h('b', String(r.place)), h('span.tw-dot'), h('span', r.name), h('b', `${r.pairs} ${r.pairs === 1 ? 'pair' : 'pairs'}`)))),
      h('div.tw-end-row', actions));
  }
  function overlay(card) {
    const o = h('div.tw-overlay', card);
    root.querySelector('.tw-game')?.append(o);
    o.querySelector('button')?.focus();
  }

  // ── online: the host's room
  async function hostRoom(stage) {
    screen(h('div.tw-page', topbar(() => pickStage('host'), 'Opening a room…'), h('p.tw-wait', 'Opening a room…')));
    const deck = () => deal(pairsOf(stage), stage.pairs).map((c) => ({ pair: c.pair, face: c.face }));
    let opened;
    try { opened = await openRoom({ stage: { id: stage.id, title: stage.title, line: stage.line, level: stage.level }, cards: deck() }); }
    catch (e) { screen(h('div.tw-page', topbar(() => pickStage('host')), h('section.tw-card', h('h2', 'The room could not be opened'), h('p', e.message), button('tw-btn.go', 'Try again', () => hostRoom(stage))))); return; }
    saveLocal({ hosting: { code: opened.code, key: opened.hostKey, at: Date.now() } });
    online({ code: opened.code, key: opened.hostKey, host: true, stage, deck });
  }

  // ── online: joining with a code
  function joinScreen(codeIn = '') {
    const code = h('input.tw-input', { value: String(codeIn).toUpperCase(), placeholder: 'ABCD-12', maxlength: 8, 'aria-label': 'Room code', autocapitalize: 'characters', autocomplete: 'off' });
    const name = h('input.tw-input', { value: loadLocal().myName || me?.name || '', placeholder: 'Your first name', maxlength: 16, 'aria-label': 'Your first name' });
    const err = h('p.tw-err', { role: 'alert' });
    screen(h('div.tw-page', topbar(menu, 'Join a game'),
      h('form.tw-card', { onsubmit: (e) => {
        e.preventDefault();
        const c = code.value.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^([A-Z]{4})(\d{2})$/, '$1-$2'), n = name.value.trim();
        if (!/^[A-Z]{4}-\d{2}$/.test(c)) { err.textContent = 'The code looks like ABCD-12. Please check it with your teacher.'; return; }
        if (!n) { err.textContent = 'Please write your first name.'; return; }
        saveLocal({ myName: n });
        online({ code: c, name: n, host: false });
      } },
        h('h2', 'Join an online game'), h('p', 'Write the code your teacher shows, and your first name only.'),
        h('label.tw-field', h('span', 'Room code'), code), h('label.tw-field', h('span', 'First name'), name), err,
        button('tw-btn.go', 'Join', null, { type: 'submit' }))));
    (codeIn ? name : code).focus();
  }

  // ── online: lobby, game and end, for the host and for players
  function online({ code, key = '', name = '', host, stage, deck }) {
    // the room stays open while its own screens change (lobby, game, winner); leaving the room closes it
    screen(h('div.tw-page', topbar(menu, 'Connecting…'), h('p.tw-wait', 'Connecting to the room…')));
    const show = (...kids) => { stopSound(); root.replaceChildren(...kids); };
    let st = null, you = { pid: null }, reactions = [], offset = 0, board = null, leaders = null, lastOpen = [], ended = false, timerT = 0;
    const saved = JSON.parse(sessionStorage.getItem('tw-room') || 'null');
    const pk = !host && saved?.code === code ? saved.pk : '';
    const colourOf = (id) => { const k = st?.players.findIndex((p) => p.id === id) ?? 0; return COLOURS[(k < 0 ? 0 : k) % COLOURS.length]; };
    const status = h('span.tw-net');
    const room = new Room({ code, key, name, pk, onMessage, onStatus: (s, c) => {
      status.textContent = s === 'retry' ? 'Reconnecting…' : s === 'off' ? 'Disconnected' : '';
      if (s === 'off' && !ended && c !== 4000 && c !== 4001) status.textContent = 'Disconnected. Check the internet and join again.';
    } });
    leave = () => { room.close(); clearInterval(timerT); board?.stop(); };
    let mode = '';
    function onMessage(m) {
      if (m.t === 'you') { you = m; reactions = m.reactions ?? []; if (!host && m.pk) sessionStorage.setItem('tw-room', JSON.stringify({ code, pk: m.pk })); return; }
      if (m.t === 'error') { ended = true; screen(h('div.tw-page', topbar(menu), h('section.tw-card', h('h2', 'Could not join'), h('p', m.msg), button('tw-btn.go', 'Back', menu)))); return; }
      if (m.t === 'react') { toast(`${m.name}: ${m.r}`); return; }
      if (m.t !== 'state') return;
      offset = m.now - Date.now();
      const prev = st; st = m;
      if (st.phase === 'lobby') { if (mode !== 'lobby') lobby(); else drawLobby(); return; }
      if (mode !== 'play' || prev?.round !== st.round) { playScreen(); lastOpen = []; }
      // a door just opened: its sound on the screen of the player who opened it, and on the host's screen
      const opened = st.open.filter((i) => !lastOpen.includes(i));
      const gone = prev ? st.cards.findIndex((c, i) => c.gone && !prev.cards[i]?.gone) : -1;
      if ((host || prev?.turn === you.pid) && (opened.length || gone >= 0)) { const i = opened[0] ?? gone; const f = st.cards[i]?.face; if (f) hear(f); }
      lastOpen = st.open;
      drawPlay(prev);
      if (st.phase === 'over' && prev?.phase !== 'over') showWinner();
    }
    // the lobby: the code, who has joined, and (for the host) start
    let lobbyList = null, startB = null;
    function lobby() {
      mode = 'lobby';
      const link = `${location.origin}${location.pathname}?join=${code}`;
      lobbyList = h('ul.tw-lobby');
      const meIn = h('input', { type: 'checkbox' });
      startB = button('tw-btn.go', 'Start the game', () => room.send({ t: 'start' }));
      show(h('div.tw-page', topbar(menu, host ? 'Your room' : 'Waiting to start'),
        h('section.tw-card.tw-room',
          h('small', host ? 'Players join at taaleem.ca → Twin Doors → Join, with this code' : 'Room'),
          h('b.tw-code', code),
          host ? h('p.tw-tip', 'Or share this link: ', h('a', { href: link, target: '_blank', rel: 'noopener' }, link.replace(/^https?:\/\//, ''))) : null,
          h('p', h('b', st.stage?.title ?? ''), st.stage?.line ? ' · ' + st.stage.line : ''),
          h('h3', 'Players'), lobbyList,
          host ? h('label.tw-check', meIn, ' I will play too') : h('p.tw-tip', 'Your teacher will start the game when everyone is here.'),
          host ? startB : null, status)));
      meIn.onchange = () => room.send({ t: 'hostplay', on: meIn.checked, name: me?.name || 'Teacher' });
      drawLobby();
    }
    function drawLobby() {
      const ps = st.players;
      lobbyList.replaceChildren(...(ps.length ? ps.map((p, k) => h('li', { style: { '--c': COLOURS[k % COLOURS.length] } }, h('span.tw-dot'), h('span', p.name + (p.id === you.pid ? ' (you)' : '') + (p.on ? '' : ' (away)')),
        host && !p.host ? button('tw-x', 'Remove', () => room.send({ t: 'kick', id: p.id }), { 'aria-label': `Remove ${p.name}` }) : null)) : [h('li.tw-tip', 'Nobody yet. Share the code!')]));
      if (startB) startB.disabled = !ps.some((p) => p.on);
    }
    // the game
    let banner = null, clock = null, boardHost = null, side = null;
    function playScreen() {
      mode = 'play'; ended = false;
      boardHost = h('div.tw-board'); side = h('aside.tw-side'); banner = h('div.tw-banner', { 'aria-live': 'polite' }); clock = h('span.tw-clock');
      const reacts = !host || st.hostPlays ? h('div.tw-reacts', reactions.map((r) => button('tw-react', r, () => room.send({ t: 'react', r })))) : null;
      const hostRow = host ? h('div.tw-host-row', h('span', 'Room ', h('b', code)), button('tw-btn.small', 'End the game', () => room.send({ t: 'end' }))) : h('div.tw-host-row', h('span', 'Room ', h('b', code)));
      show(h('div.tw-game', topbar(menu, st.stage?.title), h('div.tw-banner-row', banner, clock), h('main.tw-main', boardHost, h('div.tw-side-wrap', side, reacts, hostRow, status))));
      board = makeBoard(boardHost, st.cards.length, (i) => room.send({ t: 'flip', i }));
      leaders = makeLeaders(side);
      clearInterval(timerT);
      timerT = setInterval(() => { if (!st?.turnAt || st.phase !== 'play') { clock.textContent = ''; return; } const s = Math.max(0, Math.ceil((st.turnAt - (Date.now() + offset)) / 1000)); clock.textContent = `${s}s`; clock.classList.toggle('low', s <= 8); }, 250);
      leave = () => { room.close(); clearInterval(timerT); board?.stop(); };
    }
    function drawPlay(prev) {
      const myTurn = st.turn && st.turn === you.pid;
      const miss = st.open.length === 2;
      board.update({ cards: st.cards, open: st.open, miss: miss && st.cards[st.open[0]]?.face && !st.cards[st.open[0]].gone, canTap: st.phase === 'play' && myTurn && !miss, colourOf });
      const rows = st.standings.map((r) => ({ ...r, on: st.players.find((p) => p.id === r.id)?.on }));
      leaders(rows, st.phase === 'play' ? st.turn : null, colourOf, st.cards.length / 2);
      const tp = st.players.find((p) => p.id === st.turn);
      const justFound = prev && st.standings.find((r) => r.pairs > (prev.standings.find((x) => x.id === r.id)?.pairs ?? 0));
      if (st.phase === 'over') banner.textContent = 'Game over';
      else if (justFound) banner.textContent = justFound.id === you.pid ? 'A pair! You go again.' : `${justFound.name} found a pair and goes again!`;
      else if (miss) banner.textContent = 'Not a pair. Remember where they are!';
      else banner.textContent = myTurn ? 'Your turn! Open two doors.' : tp ? `${tp.name}’s turn` : '';
      banner.style.setProperty('--c', tp ? colourOf(tp.id) : 'transparent');
      banner.classList.toggle('mine', !!myTurn);
    }
    function showWinner() {
      const rs = st.standings, top = rs.filter((r) => r.place === 1);
      if (!top.length) return;
      const acts = host ? [button('tw-btn.go', 'Play again (new doors)', () => room.send({ t: 'start', cards: deck(), stage: st.stage })), button('tw-btn', 'Finish', menu)]
        : [h('p.tw-tip', 'Your teacher can start another game.')];
      overlay(winnerCard(rs, top, colourOf, acts));
    }
    function toast(text) {
      const t = h('div.tw-toast', text); document.body.append(t);
      setTimeout(() => t.classList.add('out'), 1800); setTimeout(() => t.remove(), 2400);
    }
    root.querySelector('.tw-page')?.append(status);
  }

  if (joinCode) joinScreen(joinCode); else menu();
}

export { stageById };
