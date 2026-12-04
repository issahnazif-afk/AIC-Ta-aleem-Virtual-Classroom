// The Letter Garden's four games as 3D scenes with animated characters (CC0 models in public/letter-garden/m). The
// Sheikh asks, the child plays, and a mistake shows why: the letter's name and its dots, each sound in turn, the
// letters read in order. Three right in a row at the first try lights a lantern. Rules and lines are in rules.mjs.
import { THREE, V, Stage, Actor, make, dress, BACK, hop, wait, hitZone, water, soil } from './engine.mjs';
import { say as S, byL, LANTERN_STREAK, PRAISE, alpacaRound, kittyRound, puppyRound, stoneRound } from './rules.mjs';
import { speak, show, clip, isMuted, setMuted } from './voice.mjs';
import { h, ICON, LAMP } from './ui.mjs';

const rnd = Math.random;

// the frame every game shares, full screen: the 3D stage; on top a bar (back to the garden, the name, the lanterns,
// hear again, sound) and at the bottom the Sheikh's line and the game's buttons
function frame(host, { title, back, onLantern, onAnswer }, stageOpts) {
  const st = Stage(host, { ...stageOpts, fill: true });
  let last = null;
  const round = (ic, label, fn) => h('button', { type: 'button', class: 'g3-round', title: label, 'aria-label': label, onclick: fn, html: ICON[ic] });
  const lamps = Array.from({ length: LANTERN_STREAK }, () => h('span', { class: 'lg-lamp', html: LAMP }));
  const soundBtn = round(isMuted() ? 'mute' : 'sound', 'Sound on or off', () => { setMuted(!isMuted()); soundBtn.innerHTML = ICON[isMuted() ? 'mute' : 'sound']; });
  host.append(h('div', { class: 'g3-top' },
    h('a', { class: 'g3-round', href: back, title: 'Back to the garden', 'aria-label': 'Back to the garden', html: ICON.back }),
    h('div', { class: 'g3-title' }, h('b', {}, title), h('span', { class: 'lg-lamps', 'aria-label': 'Three right in a row, first try, lights a lantern' }, ...lamps)),
    round('again', 'Hear it again', () => last && speak(last)), soundBtn));
  const bubble = h('p', { class: 'g3-bubble', 'aria-live': 'polite' });
  const controls = h('div', { class: 'g3-controls' });
  host.append(h('div', { class: 'g3-bottom' }, h('div', { class: 'g3-say' }, h('span', { class: 'g3-who' }, 'The Sheikh'), bubble), controls));
  let streak = 0, firstTry = true;
  const G = {
    st,
    talk: (parts) => { last = parts; show(parts, bubble); return st.alive ? speak(parts) : Promise.resolve(); },
    buttons: (list) => controls.replaceChildren(...list.map(([t, cls, fn]) => h('button', { type: 'button', class: 'g3-btn ' + (cls || ''), onclick: fn }, t))),
    mistake: () => { if (firstTry) { firstTry = false; onAnswer(false); } },
    async right(next) {
      if (firstTry) onAnswer(true);
      streak = firstTry ? streak + 1 : 0; firstTry = true;
      lamps.forEach((d, i) => d.classList.toggle('on', i < streak));
      if (!isMuted()) await clip(PRAISE[Math.floor(rnd() * PRAISE.length)]);
      if (!st.alive) return;
      if (streak >= LANTERN_STREAK) {
        await wait(500); if (!st.alive) return;
        onLantern();
        const box = h('div', { class: 'g3-done' }, h('div', {},
          h('span', { class: 'lg-lamp on big', html: LAMP }), h('b', {}, 'A lantern is lit!'), h('span', { class: 'lg-ar big', lang: 'ar' }, 'مَا شَاءَ ٱللَّه'), h('small', {}, 'Three in a row, first try.'),
          h('div', { class: 'g3-done-row' },
            h('button', { type: 'button', class: 'g3-btn go', onclick: () => { streak = 0; box.remove(); lamps.forEach((x) => x.classList.remove('on')); next(); } }, 'Play again'),
            h('a', { class: 'g3-btn', href: back }, 'Back to the garden'))));
        host.append(box);
        G.talk(S.lantern());
        return;
      }
      await wait(900); if (st.alive) next();
    },
  };
  return G;
}
const hear = (G, parts) => G.buttons([['Hear it again', '', () => G.talk(parts)]]);

// ========== 1. Feed the Alpaca: hear a letter's name, give Alpaca its carrot ==========
async function alpaca(G) {
  const { st } = G;
  const [rabbitW] = await Promise.all([make('alpaca', 1.5), dress(st, BACK), dress(st, [['bush', 0.42, 2.85, -0.3], ['flowers', 0.3, 2.8, 0.9, 0, 'Flower_3_Clump']])]);
  st.add(rabbitW, -1.55, 0, 0.55, 0.55);
  const rab = new Actor(st, rabbitW);
  soil(st, 2.9, 1.3, 1.2, 0.35);
  const carrots = await Promise.all([0, 1, 2, 3].map(() => make('carrot', 0.55, { by: 'max' })));
  carrots.forEach((c, i) => { c.rotation.set(0, 0.55, 1.4, 'YZX'); hitZone(c, 0.36); c.userData.home = V(0.15 + i * 0.7, 0.06, 0.35); st.onTap(c, () => pick(i)); });
  st.ready();
  let r, labels = [], busy = false;
  function round() {
    busy = false; st.clearLabels();
    r = alpacaRound(rnd);
    labels = carrots.map((c, i) => { const p = c.userData.home; c.scale.setScalar(1); st.add(c, p.x, p.y, p.z); return st.label(c, r.opts[i].letter, 0.45, 'lg-big'); });
    const ask = S.alpaca.ask(r.T);
    hear(G, ask); rab.play('Wave', { once: true });
    setTimeout(() => st.alive && G.talk(ask), 400);
  }
  async function pick(i) {
    if (busy) return; busy = true;
    const L = r.opts[i], c = carrots[i];
    if (L === r.T) {
      labels[i].classList.add('ok');
      const said = G.talk(S.alpaca.right(r.T));
      await hop(st, c, V(-1.0, 0.06, 1.0), { h: 0.8, dur: 0.5 });
      st.scene.remove(c); labels[i].remove();
      rab.play('Eat'); await Promise.all([wait(2000), said]);
      rab.play('Yes', { once: true });
      G.right(round); return;
    }
    G.mistake(); rab.play('No', { once: true });
    labels[i].classList.add('hi');
    const t = r.opts.indexOf(r.T);
    setTimeout(() => labels[t]?.classList.add('ok'), 2200);
    await G.talk(S.alpaca.wrong(L, r.T));
    labels[i].classList.remove('hi'); labels[t].classList.remove('ok'); busy = false;
  }
  round();
}

// ========== 2. Harakat Hop: hear ba, bi or bu, help Kitty onto that pad ==========
async function kitty(G) {
  const { st } = G;
  await Promise.all([dress(st, BACK), dress(st, [['rock', 0.35, 2.6, 0.9], ['rock', 0.3, -2.6, 0.9], ['grass', 0.2, -2.2, 0.4], ['grass', 0.2, 2.3, 0.3], ['flowers', 0.3, -2.7, -0.4, 0, 'Flower_1_Clump']])]);
  water(st, new THREE.CircleGeometry(1, 64), 0, -0.15, 2.6, 1.3);
  const pads = await Promise.all([0, 1, 2].map(() => make('lilypad', 0.95, { by: 'max', rot: rnd() * 6 })));
  pads.forEach((p, i) => { st.add(p, 1.4 - i * 1.4, 0.02, -0.2); hitZone(p, 0.5); st.onTap(p, () => pick(i)); });   // right to left
  const home = V(0, 0, 1.55);
  const frogW = await make('cat', 0.55); st.add(frogW, home.x, 0, home.z); const frog = new Actor(st, frogW);
  st.ready();
  let r, labels = [], busy = false;
  function round() {
    busy = false; st.clearLabels();
    r = kittyRound(rnd);
    labels = pads.map((p, i) => st.label(p, r.L.letter + { a: 'َ', i: 'ِ', u: 'ُ' }[r.order[i]], 0.32, 'lg-big'));
    frogW.position.copy(home); frogW.rotation.y = 0; frog.play('Idle');
    const ask = S.kitty.ask(r.L, r.target);
    hear(G, ask);
    setTimeout(() => st.alive && G.talk(ask), 400);
  }
  async function pick(i) {
    if (busy) return; busy = true;
    const v = r.order[i], p = pads[i], to = V(p.position.x, 0.06, p.position.z);
    frog.face(to.x, to.z); frog.play('Jump', { once: true });
    await hop(st, frogW, to, { h: 0.8, dur: 0.6 }); frogW.rotation.y = 0;
    if (v === r.target) {
      labels[i].classList.add('ok'); frog.play('Wave', { once: true });
      await G.talk(S.kitty.right(r.L, v));
      G.right(round); return;
    }
    G.mistake(); frog.play('No', { once: true });
    await G.talk(S.kitty.each());
    for (let k = 0; k < 3 && st.alive; k++) {
      labels[k].classList.add(r.order[k] === r.target ? 'ok' : 'hi');
      const y0 = pads[k].position.y;
      const lift = st.tween(0.7, (t) => { pads[k].position.y = y0 + Math.sin(Math.PI * t) * 0.15; });
      if (!isMuted()) await clip(`s-${r.L.file}-${r.order[k]}`); await lift; await wait(300);
      labels[k].classList.remove('hi');
    }
    const said = G.talk(S.kitty.wrong(r.L, r.target));
    frog.face(home.x, home.z); frog.play('Jump', { once: true });
    await hop(st, frogW, home.clone(), { h: 0.6, dur: 0.55 }); frogW.rotation.y = 0;
    await said; labels.forEach((x) => x.classList.remove('ok'));
    busy = false;
  }
  round();
}

// ========== 3. Dot Hunt: find every puppy carrying the letter ==========
async function puppies(G) {
  const { st } = G;
  await dress(st, BACK);
  const hens = (await Promise.all([...Array(7)].map(() => make('pug', 0.5)))).map((w) => { st.add(w); hitZone(w, 0.4); return new Actor(st, w); });
  hens.forEach((x, i) => st.onTap(x.wrap, () => pick(i)));
  st.ready();
  let r, labels = [], found, busy = false;
  const pecking = setInterval(() => { if (!st.alive) return clearInterval(pecking); if (!busy) hens[Math.floor(rnd() * hens.length)].play('Peck', { once: true }); }, 700);
  const spots = () => { const pts = []; for (let k = 0; pts.length < 7 && k < 5000; k++) { const p = V((rnd() - 0.5) * 4.6, 0, -0.9 + rnd() * 2.1); if (pts.every((q) => q.distanceTo(p) > 0.85)) pts.push(p); } while (pts.length < 7) pts.push(V(-2 + pts.length * 0.6, 0, 1.2)); return pts; };
  function round() {
    busy = false; st.clearLabels(); found = new Set();
    r = puppyRound(rnd);
    const pts = spots();
    hens.forEach((x, i) => { x.wrap.position.copy(pts[i]); x.wrap.rotation.y = (rnd() - 0.5) * 1.6; x.play('Idle'); });
    labels = hens.map((x, i) => st.label(x.wrap, r.letters[i], 0.7, 'lg-mid'));
    const ask = S.puppies.ask(r.T);
    hear(G, ask);
    setTimeout(() => st.alive && G.talk(ask), 400);
  }
  async function pick(i) {
    if (busy || found.has(i)) return;
    const l = r.letters[i], x = hens[i];
    if (l === r.T.letter) {
      found.add(i); labels[i].classList.add('ok'); x.play('Dance', { once: true });
      if (found.size === r.need) {
        busy = true; await G.talk(S.puppies.found(r.T, found.size));
        hens.forEach((y, k) => r.letters[k] === r.T.letter && y.play('Yes', { once: true }));
        G.right(round);
      } else G.talk(S.puppies.found(r.T, found.size));
      return;
    }
    busy = true; G.mistake();
    x.play('No', { once: true }); labels[i].classList.add('hi');
    await G.talk(S.puppies.wrong(byL(l), r.T));
    labels[i].classList.remove('hi'); busy = false;
  }
  round();
}

// ========== 4. Alif-Ba Stones: which letter comes next? (right to left) ==========
async function stones(G) {
  const { st } = G;
  await dress(st, BACK);
  water(st, new THREE.PlaneGeometry(9, 1.5), 0, 0.1);
  const bunW = await make('fox', 0.7); st.add(bunW); const bun = new Actor(st, bunW);
  const rocks = (await Promise.all([...Array(6)].map(() => make('rock', 0.66, { by: 'max', rot: rnd() * 6 })))).map((x, i) => st.add(x, 2.2 - i * 0.88, -0.02, 0.1 + (i % 2 ? 0.12 : -0.12)));
  const topOf = (x) => new THREE.Box3().setFromObject(x).max.y;
  const tops = rocks.map((x) => st.add(new THREE.Group(), x.position.x, topOf(x), x.position.z));
  st.ready();
  let r, labels = [], busy = false;
  const start = V(2.75, 0, 1.25), end = V(-2.75, 0, 1.25);
  function round() {
    busy = false; st.clearLabels();
    r = stoneRound(rnd);
    labels = r.seq.map((L, i) => st.label(tops[i], L.letter, 0.05, 'lg-mid'));
    labels.push(st.label(tops[5], '؟', 0.05, 'lg-mid hi'));
    bunW.position.copy(start); bunW.rotation.y = -0.6; bun.play('Idle');
    G.talk(S.stones.ask(r.seq[4]));
    G.buttons(r.opts.map((L) => [L.letter, 'lg-letter', () => choose(L)]));
  }
  async function choose(L) {
    if (busy) return; busy = true;
    const last = r.seq[4];
    if (L === r.next) {
      labels[5].textContent = r.next.letter; labels[5].classList.remove('hi'); labels[5].classList.add('ok');
      const said = G.talk(S.stones.right(last, r.next));
      for (const x of rocks) { if (!st.alive) return; bun.play('Jump', { once: true }); await hop(st, bunW, V(x.position.x, topOf(x) + 0.02, x.position.z), { h: 0.45, dur: 0.42 }); }
      bun.play('Jump', { once: true }); await hop(st, bunW, end.clone(), { h: 0.45, dur: 0.42 });
      bunW.rotation.y = 0; bun.play('Wave', { once: true });
      await said; G.right(round); return;
    }
    G.mistake(); bun.play('No', { once: true });
    await G.talk(S.stones.order());
    for (let i = 0; i < 5 && st.alive; i++) { labels[i].classList.add('ok'); if (!isMuted()) await clip(`n-${r.seq[i].file}`); else await wait(400); await wait(150); labels[i].classList.remove('ok'); }
    labels[5].textContent = r.next.letter; labels[5].classList.remove('hi'); labels[5].classList.add('ok');
    await G.talk(S.stones.wrong(last, r.next));
    labels[5].textContent = '؟'; labels[5].classList.remove('ok'); labels[5].classList.add('hi');
    busy = false;
  }
  round();
}

const SCENES = {
  alpaca: [alpaca, { cam: [0.2, 2.5, 4.6], look: [0.1, 0.45, 0.2] }],
  kitty: [kitty, { cam: [0, 3.2, 4.3], look: [0, 0, 0.2] }],
  puppies: [puppies, { cam: [0, 3.9, 3.9], look: [0, 0, 0.1], fov: 42 }],
  stones: [stones, { cam: [0, 3.1, 4.9], look: [0, 0.2, 0] }],
};
export const GAME_IDS = Object.keys(SCENES);

// start a game in `host`; returns a function that stops it
export function startGame(id, host, opts) {
  const [run, stageOpts] = SCENES[id];
  const G = frame(host, opts, stageOpts);
  run(G).catch((e) => {
    console.error(e);
    host.replaceChildren(h('p', { class: 'lg-notice' }, 'This game needs 3D graphics (WebGL), which this browser could not start. Try Chrome, Edge or Safari.'));
  });
  return () => G.st.dispose();
}
