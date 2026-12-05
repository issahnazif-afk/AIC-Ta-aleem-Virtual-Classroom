// Twin Doors (src/pages/play/pairs/): a memory game of pairs behind numbered doors, in three ways to play.
//   Alone        climb your level's stages; fewer turns, more stars (progress.twinDoors, the stars and missions)
//   Together     2–8 players or teams take turns on this screen (the classroom board): a pair keeps the turn
//   Online       an adult opens a room from a stage, players join with the code on their own devices and take turns
//                on one shared board (cloudflare/pairs-room.js)
// In every group game the leaderboard sits beside the board and moves as the game goes, and the winner is shown at
// the end. Opened from the classroom, the student's sign-in comes over for this tab (sessionStorage 'pairs-me').
import { GAME, LEVELS, LEVEL_INFO, stagesOf, packsOf, stageById, pairsOf } from './content.mjs';
import { deal, newGame, flip, settle, standings, soloStars, COLOURS, MAX_PLAYERS } from './rules.mjs';
import { openRoom, Room } from './online.mjs';
import { play, wake, soundOn, setSound } from './sounds.mjs';
import { Voice, voiceSupported } from './voice.mjs';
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
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}
const ar = (text, cls = '') => h('span.tw-ar' + (cls ? '.' + cls : ''), { lang: 'ar', dir: 'rtl' }, text);
const button = (cls, label, onclick, attrs = {}) => h('button.' + cls, { type: 'button', onclick, ...attrs }, label);
const STAR = '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><path fill="currentColor" d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/></svg>';
const SPEAKER_ON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const SPEAKER_OFF = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const stars = (n, of = 3) => { const s = h('span.tw-stars', { 'aria-label': `${n} of ${of} stars` }); for (let k = 0; k < of; k++) { const i = h('span' + (k < n ? '.on' : '')); i.innerHTML = STAR; s.append(i); } return s; };

// a pair found: the bells, then the Sheikh says "MashaAllah" (his own recording, the browser voice only if it is missing)
const praise = () => setTimeout(() => say('p-mashaallah', 'مَا شَاءَ ٱللَّٰهُ'), 420);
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
          if (f.ar) d._face.classList.add(n <= 2 ? 'letter' : n <= 7 ? 'word' : n <= 14 ? 'phrase' : 'long');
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
        el.dataset.id = r.id;
        rows.set(r.id, el); list.append(el);
      }
      el.style.transform = `translateY(${k * ROW}px)`; el.style.setProperty("--row-y", `translateY(${k * ROW}px)`); el.style.order = String(k);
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
  root.addEventListener('pointerdown', () => wake(), { passive: true });

  function topbar(backTo, title) {
    const snd = button('tw-round.tw-snd', '', () => { setSound(!soundOn()); paint(); if (soundOn()) play('turn'); });
    const paint = () => { snd.innerHTML = soundOn() ? SPEAKER_ON : SPEAKER_OFF; snd.setAttribute('aria-label', soundOn() ? 'Sound on (tap to turn off)' : 'Sound off (tap to turn on)'); snd.setAttribute('aria-pressed', String(soundOn())); };
    paint();
    return h('header.tw-bar',
      backTo ? button('tw-round', '‹', backTo, { 'aria-label': 'Back' }) : home ? h('a.tw-round', { href: home, 'aria-label': 'Back to the classroom' }, '‹') : null,
      h('div.tw-title', h('b', title ?? GAME.name), ar(GAME.ar, 'title')), snd);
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
    const go = (s) => { if (mode === 'solo') playLocal(s, null); else if (mode === 'group') groupSetup(s); else hostRoom(s); };
    // the extra boards (the Qur'an, the Seerah) are open from the start, in any order
    const packs = packsOf(level);
    // each theme's letter: ق the Qur'an, د du'as, ن the Prophets (anbiyaʾ), س the Seerah
    const packMark = (title) => (/Du/.test(title) ? 'د' : /Prophets/.test(title) ? 'ن' : /Qur/.test(title) ? 'ق' : 'س');
    screen(h('div.tw-page',
      topbar(menu, heads[mode]),
      levelChips(() => pickStage(mode)),
      h('h2.tw-sec', `${LEVEL_INFO[level].label}: the stages`),
      h('ol.tw-stages', list.map((s, k) => h('li', button('tw-stage' + (open(k) ? '' : '.locked'), [
        h('span.tw-stage-n', String(s.n)),
        h('span.tw-stage-t', h('b', s.title), h('small', `${s.pairs} pairs · ${s.pairs * 2} doors`), h('small.line', s.line)),
        mode === 'solo' ? (open(k) ? stars(best[s.id] ?? 0) : h('span.tw-lock', 'Finish stage ' + k + ' first')) : null,
      ], () => { if (open(k)) go(s); }, open(k) ? {} : { 'aria-disabled': 'true' })))),
      packs.map((p, t) => [
        h('h2.tw-sec', p.title),
        h('ol.tw-stages.tw-pack', { 'data-theme': String(t) }, p.stages.map((s) => h('li', button('tw-stage', [
          h('span.tw-stage-n.pack', { 'data-k': packMark(p.title) }, packMark(p.title)),
          h('span.tw-stage-t', h('b', s.title), h('small', `${s.pairs} pairs · ${s.pairs * 2} doors`), h('small.line', s.line)),
          mode === 'solo' ? stars(best[s.id] ?? 0) : null,
        ], () => go(s))))),
      ]),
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
  async function playLocal(stage, names) {
    const solo = !names;
    const players = (names ?? [me?.name || 'You']).map((name, k) => ({ id: 'p' + k, name }));
    const colourOf = (id) => COLOURS[+id.slice(1) % COLOURS.length];
    let pairs;
    try { pairs = await pairsOf(stage); } catch { pairs = []; }
    if (pairs.length < 2) { screen(h('div.tw-page', topbar(() => pickStage(solo ? 'solo' : 'group')), h('section.tw-card', h('h2', 'This board could not be opened'), h('p', 'Please check the internet connection and try again.'), button('tw-btn.go', 'Try again', () => playLocal(stage, names))))); return; }
    const g = newGame(deal(pairs, stage.pairs), players);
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
      if (r.kind !== 'match') hear(g.cards[i].face);
      if (r.kind === 'match') {
        play('match'); praise();
        g.cards[r.i].by = g.cards[r.j].by = who.id;
        say1(solo ? 'A pair! Masha’Allah.' : `${who.name} found a pair and goes again!`, colourOf(who.id));
        draw();
        if (g.over) { busy = true; draw(); await wait(900); return finish(); }
      } else if (r.kind === 'miss') {
        busy = true; miss = true;
        setTimeout(() => play('miss'), 250);
        say1(solo ? 'Not a pair. Remember where they are!' : `Not a pair. Remember where they are!`, solo ? null : colourOf(who.id));
        draw();
        await wait(solo ? 1200 : 1700);
        settle(g); busy = false; miss = false;
        if (!solo) turnLine();
        draw();
      } else { play('open'); draw(); }
    }
    function finish() {
      clearInterval(tick);
      play('win');
      if (solo) {
        const n = soloStars(g.moves, total), best = td().stars, first = best[stage.id] == null;
        td().plays++;
        if ((best[stage.id] ?? 0) < n) best[stage.id] = n;
        record(progress, { kind: 'match', key: `twin-doors:${stage.id}`, score: n, good: n >= 2 });
        persist();
        if (me?.token) boardAdd({ token: me.token, act: 'games', good: n >= 2 }).catch(() => {});
        const list = stage.extra ? packsOf(stage.level).find((p) => p.stages.some((x) => x.id === stage.id))?.stages ?? [] : stagesOf(stage.level), next = list[stage.n];
        const secs = Math.round((Date.now() - t0) / 1000);
        overlay(h('div.tw-end',
          h('b.tw-end-h', n === 3 ? 'Mumtaz! Excellent!' : n === 2 ? 'Masha’Allah, well done!' : 'You found them all!'),
          stars(n), h('p', `${total} pairs in ${g.moves} turns · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`),
          n < 3 ? h('p.tw-tip', `For three stars: ${Math.floor(total * 1.7)} turns or fewer.`) : first && next && !stage.extra ? h('p.tw-tip', `Stage ${next.n} is open.`) : null,
          h('div.tw-end-row', button('tw-btn', 'Play again', () => playLocal(stage, null)), next ? button('tw-btn.go', `Next: ${next.title}`, () => playLocal(next, null)) : button('tw-btn.go', 'All stages', () => pickStage('solo')))));
      } else {
        const rs = standings(g), top = rs.filter((r) => r.place === 1);
        overlay(winnerCard(rs, top, colourOf, [button('tw-btn', 'Play again', () => playLocal(stage, names)), button('tw-btn.go', 'Another stage', () => pickStage('group'))]));
      }
    }
  }

  function winnerCard(rs, top, colourOf, actions, heading = null) {
    return h('div.tw-end',
      h('small.tw-end-k', heading ?? (top.length > 1 ? 'A draw!' : 'The winner')),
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
    let pairs = [];
    try { pairs = await pairsOf(stage); } catch {}
    const deck = () => deal(pairs, stage.pairs).map((c) => ({ pair: c.pair, face: c.face }));
    let opened;
    try { if (pairs.length < 2) throw new Error('This board could not be loaded. Please check the internet connection.'); opened = await openRoom({ stage: { id: stage.id, title: stage.title, line: stage.line, level: stage.level }, cards: deck() }); }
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
  // Three ways to play (the host picks in the lobby): take turns on one board, a team race on copies of the same
  // board, or the whole class together on one board against the clock.
  const MODE_INFO = {
    turns: ['Take turns', 'One board for everyone. Find a pair and you go again; miss, and it is the next player’s turn. The most pairs wins.'],
    race: ['Team race', 'Every team gets the same doors. Team members take turns on their team’s board. The first team to find every pair wins!'],
    class: ['Whole class', 'Everyone together on one board, against the clock. Anyone can open a door, and whoever opens the first door opens the second. Beat your class’s best time!'],
  };
  // sound reactions: tapped by a player, played on every screen. The Sheikh's own clips for praise (only the words that
  // suit anyone), bells for the rest. Nothing a player says or types is sent.
  const REACT_INFO = {
    mashaallah: { label: 'MashaAllah!', clip: 'p-mashaallah', ar: 'مَا شَاءَ ٱللَّٰهُ' },
    jayyid: { label: 'Very good!', clip: 'p-jayyid-jiddan', ar: 'جَيِّدٌ جِدًّا' },
    yay: { label: 'Yay!', snd: 'cheer' },
    goodtry: { label: 'Good try!', snd: 'goodtry' },
    hurry: { label: 'Hurry up!', snd: 'hurry' },
    yourturn: { label: 'Your turn!', snd: 'turn' },
  };
  const clockText = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  function online({ code, key = '', name = '', host, stage, deck }) {
    // the room stays open while its own screens change (lobby, game, winner); leaving the room closes it
    screen(h('div.tw-page', topbar(menu, 'Connecting…'), h('p.tw-wait', 'Connecting to the room…')));
    const show = (...kids) => { stopSound(); root.replaceChildren(...kids); };
    let st = null, you = { pid: null }, reactions = [], offset = 0, board = null, leaders = null, ended = false, timerT = 0;
    const saved = JSON.parse(sessionStorage.getItem('tw-room') || 'null');
    const pk = !host && saved?.code === code ? saved.pk : '';
    // colours: teams by their number; players by their place in the room (in a race, by their team)
    const colourOf = (id) => {
      if (!st) return COLOURS[0];
      if (String(id).startsWith('t')) return COLOURS[+String(id).slice(1) % COLOURS.length];
      const p = st.players.find((x) => x.id === id);
      if (st.mode === 'race' && p?.team != null) return COLOURS[p.team % COLOURS.length];
      const k = st.players.findIndex((x) => x.id === id); return COLOURS[(k < 0 ? 0 : k) % COLOURS.length];
    };
    const nameOf = (id) => st?.players.find((p) => p.id === id)?.name ?? '';
    const teamName = (k) => st?.teams.find((t) => t.k === k)?.name ?? '';
    const status = h('span.tw-net');
    const room = new Room({ code, key, name, pk, onMessage, onStatus: (s, c) => {
      status.textContent = s === 'retry' ? 'Reconnecting…' : s === 'off' ? 'Disconnected' : '';
      if (s === 'off' && !ended && c !== 4000 && c !== 4001) status.textContent = 'Disconnected. Check the internet and join again.';
    } });
    leave = () => { voice?.leave(); room.close(); clearInterval(timerT); board?.stop(); };
    let screenMode = '', reactBar = null, switchB = null, coolUntil = 0;
    function reactButtons() {
      const bar = h('div.tw-reacts', { role: 'group', 'aria-label': 'Sound reactions' }, (reactions.length ? reactions : Object.keys(REACT_INFO)).filter((r) => REACT_INFO[r]).map((r) =>
        button('tw-react', [h('span.tw-react-i', { 'aria-hidden': 'true' }, '♪'), REACT_INFO[r].label], () => {
          if (Date.now() < coolUntil) return;
          wake(); room.send({ t: 'react', r });
          // a short rest between reactions, so nobody can flood the room
          coolUntil = Date.now() + 1600; bar.classList.add('cool'); setTimeout(() => bar.classList.remove('cool'), 1600);
        })));
      return bar;
    }
    function reactSwitch() {
      switchB = button('tw-btn.small', '', () => room.send({ t: 'reacts', on: !(st?.reactOn !== false) }));
      paintSwitch();
      return switchB;
    }
    function paintSwitch() {
      const on = st?.reactOn !== false;
      if (switchB) { switchB.textContent = on ? 'Sound reactions: on' : 'Sound reactions: off'; switchB.setAttribute('aria-pressed', String(on)); }
      if (reactBar && !host) reactBar.hidden = !on;
    }
    // ── voice chat: the host turns it on and picks open talk or hold to talk; players join with one tap
    let voice = null, voiceBox = null, holdB = null;
    const MIC = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    const iconBtn = (cls, label, onclick, attrs = {}) => { const b = button(cls, '', onclick, attrs); b.innerHTML = MIC; b.append(document.createTextNode(' ' + label)); return b; };
    function makeVoiceBox() { voiceBox = h('div.tw-voice', { 'aria-live': 'polite' }); drawVoice(); return voiceBox; }
    async function joinVoice() {
      if (!voiceSupported()) { toast('Voice chat does not work in this browser.'); return; }
      voice ??= new Voice({ send: (m) => room.send(m), onChange: () => { drawVoice(); paintTalking(); } });
      // with ?test=1 in the address, the automated checks can read the voice connections
      if (/[?&]test=1(&|$)/.test(location.search)) window.__voice = voice;
      try { await voice.join(); if (st) voice.update(st); }
      catch { toast('The microphone was not allowed. You can still listen to the game and play.'); voice = null; drawVoice(); }
    }
    function leaveVoice() { voice?.leave(); voice = null; drawVoice(); paintTalking(); }
    function drawVoice() {
      if (!voiceBox || !st) return;
      const v = st.voice ?? { on: false, mode: 'open', peers: [], muted: [] };
      const kids = [];
      if (host) {
        kids.push(h('div.tw-voice-row', h('b', 'Voice chat'),
          button('tw-chip2' + (v.on ? '.on' : ''), v.on ? 'On' : 'Off', () => room.send({ t: 'voice', on: !v.on }), { 'aria-pressed': String(v.on) }),
          v.on ? button('tw-chip2' + (v.mode === 'open' ? '.on' : ''), 'Open talk', () => room.send({ t: 'voice', mode: 'open' }), { 'aria-pressed': String(v.mode === 'open') }) : null,
          v.on ? button('tw-chip2' + (v.mode === 'hold' ? '.on' : ''), 'Hold to talk', () => room.send({ t: 'voice', mode: 'hold' }), { 'aria-pressed': String(v.mode === 'hold') }) : null));
        if (v.on && !v.ready) kids.push(h('p.tw-tip', 'Voice chat needs its relay set up on the Ta’aleem rooms server first.'));
      }
      if (!v.on) { if (!host) { voiceBox.hidden = true; return; } voiceBox.hidden = false; voiceBox.replaceChildren(...kids); return; }
      voiceBox.hidden = false;
      const joined = !!voice?.joined, mutedByHost = v.muted.includes(v.me);
      if (!joined) {
        kids.push(iconBtn('tw-btn.go.tw-join-voice', host ? 'Join voice chat (listen and talk)' : 'Join voice chat', joinVoice));
        if (!host) kids.push(h('p.tw-tip', 'Talk with your friends while you play. Be kind: your teacher can hear everyone and can mute anyone.'));
      } else {
        const talkers = voice.connected().length;
        kids.push(h('p.tw-voice-status', talkers ? `In voice chat with ${talkers} ${talkers === 1 ? 'other' : 'others'}` : 'In voice chat. Waiting for others to join…'));
        if (mutedByHost) kids.push(h('p.tw-voice-muted', 'Your teacher has muted your microphone.'));
        else if (v.mode === 'hold') {
          if (!holdB) {
            holdB = iconBtn('tw-hold', 'Hold to talk', null);
            const on = (e) => { e.preventDefault(); holdB.setPointerCapture?.(e.pointerId); voice?.hold(true); holdB.classList.add('down'); };
            const off = () => { voice?.hold(false); holdB.classList.remove('down'); };
            holdB.addEventListener('pointerdown', on); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => holdB.addEventListener(ev, off));
            holdB.addEventListener('keydown', (e) => { if (e.key === ' ' && !e.repeat) { e.preventDefault(); voice?.hold(true); holdB.classList.add('down'); } });
            holdB.addEventListener('keyup', (e) => { if (e.key === ' ') off(); });
          }
          kids.push(holdB);
        } else kids.push(iconBtn('tw-btn.small' + (voice.selfMute ? '.tw-off' : ''), voice.selfMute ? 'Unmute me' : 'Mute me', () => voice.setSelfMute(!voice.selfMute), { 'aria-pressed': String(voice.selfMute) }));
        kids.push(button('tw-x', 'Leave voice chat', leaveVoice));
      }
      // the host: everyone in voice, who is talking, and a mute for each (and for everyone)
      if (host) {
        const inVoice = v.peers.filter((p) => !p.host);
        if (inVoice.length) {
          const talking = voice?.talking() ?? new Set();
          kids.push(h('div.tw-voice-row', h('b', `${inVoice.length} in voice`),
            button('tw-chip2', 'Mute everyone', () => room.send({ t: 'vmute', all: true, on: true })),
            v.muted.length ? button('tw-chip2', 'Unmute everyone', () => room.send({ t: 'vmute', all: true, on: false })) : null));
          kids.push(h('ul.tw-voice-list', inVoice.map((p) => { const m = v.muted.includes(p.id); return h('li' + (talking.has(p.id) ? '.talking' : '') + (m ? '.muted' : ''), { style: { '--c': colourOf(p.id) } },
            h('span.tw-dot'), h('span', nameOf(p.id) || 'Player'), button('tw-x', m ? 'Unmute' : 'Mute', () => room.send({ t: 'vmute', id: p.id, on: !m }), { 'aria-label': `${m ? 'Unmute' : 'Mute'} ${nameOf(p.id)}` })); })));
        }
      }
      voiceBox.replaceChildren(...kids);
    }
    // a speaking child's leaderboard row (and lobby chip) shows a little microphone
    function paintTalking() {
      const talking = voice?.talking() ?? new Set();
      root.querySelectorAll('.tw-row').forEach((r) => r.classList.toggle('talking', talking.has(r.dataset.id) || (String(r.dataset.id).startsWith('t') && [...talking].some((id) => st?.players.find((p) => p.id === id)?.team === +String(r.dataset.id).slice(1)))));
    }
    function onReact(m) {
      const info = REACT_INFO[m.r]; if (!info) return;
      if (soundOn()) { if (info.clip) say(info.clip, info.ar); else play(info.snd); }
      toast(`${m.from && m.from === you.pid ? 'You' : m.name}: ${info.label}`);
      // the sender's row on the leaderboard bounces
      const row = [...root.querySelectorAll('.tw-row')].find((r) => r.dataset.id === m.from);
      if (row) { row.classList.remove('said'); void row.offsetWidth; row.classList.add('said'); }
    }
    function onMessage(m) {
      if (m.t === 'you') { you = m; reactions = m.reactions ?? []; if (!host && m.pk) sessionStorage.setItem('tw-room', JSON.stringify({ code, pk: m.pk })); return; }
      if (m.t === 'error') { ended = true; screen(h('div.tw-page', topbar(menu), h('section.tw-card', h('h2', 'Could not join'), h('p', m.msg), button('tw-btn.go', 'Back', menu)))); return; }
      if (m.t === 'error-soft') { toast(m.msg); return; }
      if (m.t === 'react') { onReact(m); return; }
      if (m.t === 'rtc') { voice?.signal(m.from, m.data); return; }
      if (m.t === 'ice') { if (!m.servers) { toast('Voice chat is not ready yet. Please ask your teacher.'); leaveVoice(); } else voice?.setIce(m.servers, m.relay !== false); return; }
      if (m.t !== 'state') return;
      offset = m.now - Date.now();
      let prev = st; st = m;
      paintSwitch();
      voice?.update(st);
      if (st.phase === 'lobby') { if (screenMode !== 'lobby') lobby(); else drawLobby(); drawVoice(); return; }
      if (screenMode !== 'play' || prev?.round !== st.round) { playScreen(); prev = null; }
      sounds(prev);
      drawPlay(prev);
      drawVoice(); paintTalking();
      if (st.phase === 'over' && prev?.phase !== 'over') showEnd();
    }
    const overview = () => st.mode === 'race' && st.myTeam == null;   // the host watching a race
    const isPlayer = () => !!you.pid && st.players.some((p) => p.id === you.pid);

    // the sounds of a change: a door opening, a pair, a miss, your turn, the end
    function sounds(prev) {
      if (!prev || prev.round !== st.round) return;
      if (st.phase === 'over') { if (prev.phase !== 'over') play('win'); return; }
      if (overview()) { if (st.teams.some((t) => t.pairs > (prev.teams.find((x) => x.k === t.k)?.pairs ?? 0))) play('match'); return; }
      const opened = st.open.filter((i) => !prev.open.includes(i));
      const found = st.cards.some((c, i) => c.gone && !prev.cards[i]?.gone);
      const opener = st.mode === 'class' ? (prev.holder ?? st.holder) : prev.turn;
      if (found) {
        play('match'); praise();
      } else if (opened.length) {
        play('open');
        if (host || opener === you.pid) hear(st.cards[opened[0]]?.face);
      }
      if (st.miss && !prev.miss) setTimeout(() => play('miss'), 250);
      if (st.mode !== 'class' && st.turn === you.pid && prev.turn !== you.pid && st.phase === 'play') setTimeout(() => play('turn'), st.miss ? 900 : 300);
    }

    // the lobby: the code, how to play, who has joined, and (for the host) start
    let lobbyList = null, startB = null, modeBox = null;
    function lobby() {
      screenMode = 'lobby';
      const link = `${location.origin}${location.pathname}?join=${code}`;
      lobbyList = h('div.tw-lobby-wrap');
      modeBox = h('div.tw-modebox');
      const meIn = h('input', { type: 'checkbox' });
      startB = button('tw-btn.go', 'Start the game', () => { wake(); room.send({ t: 'start' }); });
      show(h('div.tw-page', topbar(menu, host ? 'Your room' : 'Waiting to start'),
        h('section.tw-card.tw-room',
          h('small', host ? 'Players join at taaleem.ca → Twin Doors → Join, with this code' : 'Room'),
          h('b.tw-code', code),
          host ? h('p.tw-tip', 'Or share this link: ', h('a', { href: link, target: '_blank', rel: 'noopener' }, link.replace(/^https?:\/\//, ''))) : null,
          h('p', h('b', st.stage?.title ?? ''), st.stage?.line ? ' · ' + st.stage.line : ''),
          modeBox,
          h('h3', 'Players'), lobbyList,
          host ? h('label.tw-check', meIn, ' I will play too') : h('p.tw-tip', 'Your teacher will start the game when everyone is here.'),
          makeVoiceBox(),
          h('div.tw-react-wrap.center', (reactBar = reactButtons()), host ? reactSwitch() : null),
          host ? startB : null, status)));
      paintSwitch();
      meIn.onchange = () => room.send({ t: 'hostplay', on: meIn.checked, name: me?.name || 'Teacher' });
      drawLobby();
    }
    function drawLobby() {
      const [title, line] = MODE_INFO[st.mode];
      if (host) {
        modeBox.replaceChildren(
          h('div.tw-pick3', { role: 'radiogroup', 'aria-label': 'How to play' }, Object.entries(MODE_INFO).map(([k, [t, l]]) => button('tw-pick' + (k === st.mode ? '.on' : ''), [h('b', t), h('span', l)],
            () => room.send({ t: 'mode', mode: k, teams: st.teamsN }), { role: 'radio', 'aria-checked': String(k === st.mode) }))),
          st.mode === 'race' ? h('div.tw-teams-n', h('span', 'Teams:'), [[2, '2 teams'], [3, '3 teams'], [4, '4 teams'], [0, 'Everyone alone']].map(([n, t]) =>
            button('tw-chip2' + (n === st.teamsN ? '.on' : ''), t, () => room.send({ t: 'mode', mode: 'race', teams: n }), { 'aria-pressed': String(n === st.teamsN) }))) : null);
      } else {
        const mine = st.players.find((p) => p.id === you.pid);
        modeBox.replaceChildren(h('div.tw-modeinfo', h('b', title), h('span', line),
          st.mode === 'race' && mine?.team != null ? h('b.tw-myteam', { style: { '--c': COLOURS[mine.team % COLOURS.length] } }, `You are in ${teamName(mine.team) || 'a team'}`) : null));
      }
      const ps = st.players;
      const chip = (p) => h('li', { style: { '--c': colourOf(p.id) } }, h('span.tw-dot'), h('span', p.name + (p.id === you.pid ? ' (you)' : '') + (p.on ? '' : ' (away)')),
        host && !p.host ? button('tw-x', 'Remove', () => room.send({ t: 'kick', id: p.id }), { 'aria-label': `Remove ${p.name}` }) : null);
      if (!ps.length) lobbyList.replaceChildren(h('p.tw-tip', 'Nobody yet. Share the code!'));
      else if (st.mode === 'race' && st.teams.length) {
        const off = ps.filter((p) => p.team == null);
        lobbyList.replaceChildren(...st.teams.map((t) => h('div.tw-teamcol', { style: { '--c': COLOURS[t.k % COLOURS.length] } }, h('b.tw-teamname', t.name), h('ul.tw-lobby', t.members.map((id) => ps.find((p) => p.id === id)).filter(Boolean).map(chip)))),
          ...(off.length ? [h('ul.tw-lobby', off.map(chip))] : []));
      } else lobbyList.replaceChildren(h('ul.tw-lobby', ps.map(chip)));
      if (startB) startB.disabled = !ps.some((p) => p.on);
    }

    // the game
    let banner = null, clock = null, boardHost = null, side = null, classBox = null, raceHost = null;
    function playScreen() {
      screenMode = 'play'; ended = false;
      boardHost = h('div.tw-board'); side = h('aside.tw-side'); banner = h('div.tw-banner', { 'aria-live': 'polite' }); clock = h('span.tw-clock');
      classBox = st.mode === 'class' ? h('div.tw-side.tw-classbox') : null;
      reactBar = isPlayer() || host ? reactButtons() : null;
      const hostRow = h('div.tw-host-row', h('span', 'Room ', h('b', code), ' · ', MODE_INFO[st.mode][0]), host ? button('tw-btn.small', 'End the game', () => room.send({ t: 'end' })) : null);
      const reacts = h('div.tw-react-wrap', reactBar, host ? reactSwitch() : null);
      show(h('div.tw-game', topbar(menu, st.stage?.title), h('div.tw-banner-row', banner, clock), h('main.tw-main', boardHost, h('div.tw-side-wrap', makeVoiceBox(), classBox, side, reacts, hostRow, status))));
      board?.stop(); board = null; raceHost = null;
      if (overview()) { raceHost = h('div.tw-race'); boardHost.replaceChildren(raceHost); }
      else board = makeBoard(boardHost, st.cards.length, (i) => { wake(); room.send({ t: 'flip', i }); });
      leaders = makeLeaders(side, st.mode === 'race' ? 'Team race' : st.mode === 'class' ? 'Pairs found by' : 'Leaderboard');
      clearInterval(timerT);
      timerT = setInterval(tickClock, 250);
      leave = () => { voice?.leave(); room.close(); clearInterval(timerT); board?.stop(); };
    }
    function tickClock() {
      if (!st || !clock) return;
      const now = Date.now() + offset;
      if (st.mode === 'class') {
        // the class's clock: how long the board has taken so far
        clock.textContent = st.t0 ? clockText((st.doneAt || now) - st.t0) : '';
        clock.classList.remove('low');
        const el = classBox?.querySelector('[data-k=time]'); if (el) el.textContent = clock.textContent;
        return;
      }
      if (!st.turnAt || st.phase !== 'play') { clock.textContent = ''; return; }
      const s = Math.max(0, Math.ceil((st.turnAt - now) / 1000)); clock.textContent = `${s}s`; clock.classList.toggle('low', s <= 8);
    }
    function drawPlay(prev) {
      const playing = st.phase === 'play';
      const myTurn = st.mode !== 'class' && st.turn && st.turn === you.pid;
      const left = st.cards.filter((c) => !c.gone).length / 2;
      if (board) {
        const canTap = playing && !st.miss && (st.mode === 'class' ? (st.open.length === 0 ? isPlayer() : st.holder === you.pid) : myTurn);
        board.update({ cards: st.cards, open: st.open, miss: st.miss, canTap, colourOf });
      }
      if (raceHost) drawRace();
      const rows = st.standings.map((r) => ({ ...r, on: String(r.id).startsWith('t') ? true : st.players.find((p) => p.id === r.id)?.on }));
      const turnRow = st.mode === 'race' ? (st.myTeam != null ? 't' + st.myTeam : null) : st.mode === 'class' ? st.holder : st.turn;
      leaders(rows, playing ? turnRow : null, colourOf, st.total);
      if (classBox) {
        const found = st.total - left;
        classBox.replaceChildren(h('h2.tw-side-h', 'The whole class'),
          h('dl.tw-stats', h('dt', 'Pairs found'), h('dd', `${found} of ${st.total}`), h('dt', 'Time'), h('dd', { 'data-k': 'time' }, clock.textContent || '0:00'), h('dt', 'Turns'), h('dd', String(st.moves)),
            st.best ? [h('dt', 'Best time'), h('dd', clockText(st.best.ms))] : null),
          h('span.tw-meter.big', h('i', { style: { width: `${(found / st.total) * 100}%` } })));
      }
      // the banner
      const found = prev && st.cards.some((c, i) => c.gone && !prev.cards[i]?.gone);
      const finder = found ? st.cards.find((c, i) => c.gone && !prev.cards[i]?.gone)?.by : null;
      let text = '', c = 'transparent', mine = false;
      if (st.phase === 'over') text = 'Game over';
      else if (overview()) { const lead = st.standings[0]; text = lead && lead.pairs ? `${lead.name} ${st.standings[1] && st.standings[1].pairs === lead.pairs ? 'share the lead' : 'are in the lead'} · ${lead.pairs} of ${st.total} pairs` : 'Team race! The first team to find every pair wins.'; }
      else if (st.mode === 'class') {
        if (found) { text = `${finder === you.pid ? 'You' : nameOf(finder)} found a pair! ${left ? `${left} to go.` : ''}`; c = colourOf(finder); }
        else if (st.miss) text = 'Not a pair. Everyone remember where they are!';
        else if (st.holder) { mine = st.holder === you.pid; text = mine ? 'Now open a second door!' : `${nameOf(st.holder)} is choosing a second door…`; c = colourOf(st.holder); }
        else text = isPlayer() ? 'Anyone: open a door! Be quick, and remember.' : 'Anyone can open a door!';
      } else {
        const tp = st.players.find((p) => p.id === st.turn), team = st.mode === 'race' && st.myTeam != null ? `${teamName(st.myTeam)} · ` : '';
        if (found) text = finder === you.pid ? 'A pair! You go again.' : `${team}${nameOf(finder)} found a pair and goes again!`;
        else if (st.miss) text = 'Not a pair. Remember where they are!';
        else text = myTurn ? 'Your turn! Open two doors.' : tp ? `${team}${tp.name}’s turn` : '';
        c = tp ? colourOf(tp.id) : 'transparent'; mine = !!myTurn;
      }
      banner.textContent = text; banner.style.setProperty('--c', c); banner.classList.toggle('mine', mine);
    }
    // the host's view of a race: every team's board as dots, its progress and whose turn it is
    function drawRace() {
      raceHost.replaceChildren(...st.teams.map((t) => {
        const col = COLOURS[t.k % COLOURS.length];
        return h('section.tw-team' + (st.winner === t.k ? '.won' : ''), { style: { '--c': col } },
          h('header', h('b', t.name), h('span', `${t.pairs} of ${st.total}`)),
          h('span.tw-meter.big', h('i', { style: { width: `${(t.pairs / st.total) * 100}%` } })),
          h('div.tw-dots', { style: { '--n': Math.ceil(Math.sqrt(t.dots.length * 1.4)) } }, t.dots.map((d) => h('i' + (d === 2 ? '.gone' : d === 1 ? '.up' : '')))),
          h('ul.tw-members', t.members.map((id) => h('li' + (id === t.turn ? '.turn' : ''), nameOf(id)))));
      }));
    }
    function showEnd() {
      const acts = host ? [button('tw-btn.go', 'Play again (new doors)', () => room.send({ t: 'start', cards: deck(), stage: st.stage })), button('tw-btn', 'Finish', menu)]
        : [h('p.tw-tip', 'Your teacher can start another game.')];
      if (st.mode === 'class') {
        const left = st.cards.filter((c) => !c.gone).length / 2, ms = (st.doneAt || Date.now() + offset) - st.t0, done = left === 0;
        const record = done && st.best && Math.abs(st.best.ms - ms) < 1000;
        overlay(h('div.tw-end',
          h('small.tw-end-k', done ? 'The whole class did it!' : 'Well tried, everyone'),
          h('b.tw-end-h', done ? 'Masha’Allah!' : `${st.total - left} of ${st.total} pairs`),
          h('p', done ? `All ${st.total} pairs in ${clockText(ms)} and ${st.moves} turns.` : `${clockText(ms)} and ${st.moves} turns.`),
          record ? h('p.tw-record', 'A new class record!') : st.best ? h('p.tw-tip', `Class best: ${clockText(st.best.ms)}`) : null,
          st.standings.some((r) => r.pairs) ? h('ol.tw-final', st.standings.filter((r) => r.pairs).map((r) => h('li', { style: { '--c': colourOf(r.id) } }, h('b', '★'), h('span.tw-dot'), h('span', r.name), h('b', `${r.pairs} ${r.pairs === 1 ? 'pair' : 'pairs'}`)))) : null,
          h('div.tw-end-row', acts)));
        return;
      }
      const rs = st.standings;
      const top = st.mode === 'race' && st.winner != null ? rs.filter((r) => r.id === 't' + st.winner) : rs.filter((r) => r.place === 1);
      if (!top.length) return;
      overlay(winnerCard(rs, top, colourOf, acts, st.mode === 'race' && st.winner != null ? 'The winning team' : null));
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
