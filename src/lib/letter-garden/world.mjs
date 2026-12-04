// The Letter Garden's world: a 3D garden with a winding path that runs right to left, like Arabic. Each game is a
// little house beside the path with a signpost (its character and name); the stops still to come are closed. Fox
// walks the path: tap a house, or the arrows, and she runs there; tap Play (or the house again) and she goes in.
import { THREE, V, Stage, Actor, make, dress, hitZone, wait, thumbnail } from './engine.mjs';
import { STOPS, OPEN, say as S } from './rules.mjs';
import { speak, isMuted, setMuted } from './voice.mjs';
import { h, ICON } from './ui.mjs';

// the path from the entrance (right) to the gate (left)
const PATH = [[-12, 7], [-9, 5.5], [-7.5, 2], [-9, -1.5], [-6.5, -4.5], [-2.5, -4], [-0.5, -1], [2, 1.5], [5.5, 1], [7.5, -2], [6, -5.5], [9.5, -7.5], [13, -6]].map(([x, z]) => [-x * 1.45, z * 1.45]);
const HOUSE = { alpaca: 'house1', stones: 'windmill', puppies: 'house2', kitty: 'house3' };
const SOON_MODEL = ['gazebo', 'well', 'house3', 'gazebo', 'well', 'house1', 'gazebo'];
const FACE = { alpaca: 'alpaca', stones: 'fox', puppies: 'pug', kitty: 'cat' };

export function startWorld(host, { at = 0, lanterns = {}, onEnter, home }) {
  const st = Stage(host, { fill: true, flat: 24, cam: [12, 5, 13], look: [10, 0, 6], fov: 45 });
  const curve = new THREE.CatmullRomCurve3(PATH.map(([x, z]) => V(x, 0, z)), false, 'centripetal');
  {
    const N = 260, w = 0.85, pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, p = curve.getPointAt(t), d = curve.getTangentAt(t), n = V(-d.z, 0, d.x).normalize();
      pos.push(p.x + n.x * w, 0.03, p.z + n.z * w, p.x - n.x * w, 0.03, p.z - n.z * w);
      if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#D9BE8A', roughness: 1, side: THREE.DoubleSide })); m.receiveShadow = true; st.scene.add(m);
  }
  const T = (i) => 0.06 + (i / (STOPS.length - 1)) * 0.88;
  const spot = (i, off) => { const t = T(i), p = curve.getPointAt(t), d = curve.getTangentAt(t), n = V(-d.z, 0, d.x).normalize().multiplyScalar(i % 2 ? -off : off); return { p, side: p.clone().add(n), face: Math.atan2(-n.x, -n.z) }; };
  const houses = [], signs = [], boxes = [];
  let cur = Math.max(0, Math.min(STOPS.length - 1, at));
  const markCur = () => boxes.forEach((b, i) => b.classList.toggle('cur', i === cur));
  const loading = (async () => {
    await dress(st, [['flowergroup', 0.7, 6.52, 4.35], ['flowergroup', 0.6, -5.08, -5.08], ['bush', 0.8, 15.95, 1.45], ['bush', 0.7, -15.22, -4.35], ['rock', 0.6, -1.45, 6.52], ['rock', 0.5, 5.08, -10.88],
      ['flowers', 0.4, 1, 2.6, 0, 'Flower_3_Clump'], ['flowers', 0.4, -4, 3.4, 0, 'Flower_1_Clump'], ['flowers', 0.4, 8, -6.5, 0, 'Flower_3_Clump'], ['grass', 0.3, -2.5, -2.5], ['grass', 0.3, 6, 0.5], ['grass', 0.3, -8.5, 2.5], ['stump', 0.5, 0, -6.5], ['mushroom', 0.3, 2, 5.5]]);
    const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshStandardMaterial({ color: '#4FA6DA', roughness: 0.12, metalness: 0.1 }));
    pond.rotation.x = -Math.PI / 2; pond.scale.set(3.4, 2, 1); st.add(pond, -4.6, 0.02, 7.6);
    (await Promise.all([0, 1, 2].map(() => make('lilypad', 0.8, { by: 'max', rot: Math.random() * 6 })))).forEach((p, i) => st.add(p, -3.4 - i * 1.2, 0.03, 7.2 + (i % 2) * 0.7));
    for (const [x, z, r] of [[15.2, 12.3, -0.6], [17, 12.9, -0.6], [-16.7, -13, -1.2], [-18.3, -12, -1.2]]) st.add(await make('fence', 1.1, { by: 'max' }), x, 0, z, r);
    for (let i = 0; i < STOPS.length; i++) {
      const s = STOPS[i], open = OPEN.has(s.id), { side, face } = spot(i, 3.1);
      const model = open ? HOUSE[s.id] : SOON_MODEL[i % SOON_MODEL.length];
      const hs = await make(model, open ? (model === 'windmill' ? 3.2 : 2.3) : 1.7, { by: 'h' });
      st.add(hs, side.x, 0, side.z, face); hitZone(hs, 1.3); houses.push(hs);
      st.onTap(hs, () => go(i, true));
      const sign = await make('signpost', 0.9, { by: 'h' }); const sp = spot(i, 1.35).side; st.add(sign, sp.x, 0, sp.z, face + Math.PI / 2); signs.push(sign);
    }
  })();
  let bun = null, pos = T(cur), walking = false;
  const camAt = V(), camLook = V();
  const place = () => { const p = curve.getPointAt(pos); bun.wrap.position.set(p.x, 0.03, p.z); };
  st.onFrame(() => {
    if (!bun) return;
    const p = bun.wrap.position;
    camAt.lerp(V(p.x, 4.4, p.z + 7.6), 0.06); camLook.lerp(V(p.x, 0.7, p.z - 1.2), 0.08);
    st.camera.position.copy(camAt); st.camera.lookAt(camLook);
  });
  const card = h('div', { class: 'gw-card' });
  const showCard = () => {
    markCur();
    const s = STOPS[cur], open = OPEN.has(s.id), n = lanterns[s.id] ?? 0;
    // right to left: the arrow on the left walks on, the one on the right walks back
    card.replaceChildren(
      h('button', { type: 'button', class: 'g3-round', 'aria-label': 'Walk on', title: 'Walk on', disabled: cur === STOPS.length - 1, onclick: () => go(cur + 1), html: ICON.back }),
      h('div', { class: 'gw-card-b' }, h('small', {}, s.corner), h('b', {}, `${s.n}. ${s.name}`),
        h('span', {}, open ? (n ? `${s.does} · ${n} lantern${n > 1 ? 's' : ''}` : s.does) : 'Coming soon, in sha Allah.')),
      open ? h('button', { type: 'button', class: 'g3-btn go', onclick: () => enter() }, 'Play') : h('span', { class: 'gw-lock', html: ICON.lock + 'Soon' }),
      h('button', { type: 'button', class: 'g3-round', 'aria-label': 'Walk back', title: 'Walk back', disabled: cur === 0, onclick: () => go(cur - 1), html: ICON.next }));
  };
  async function go(i, fromTap = false) {
    if (!bun || walking || i < 0 || i >= STOPS.length) return;
    if (i === cur) { if (fromTap) OPEN.has(STOPS[i].id) ? enter() : speak(S.soon()); return; }
    walking = true; cur = i; showCard();
    const from = pos, to = T(i), dist = Math.abs(to - from) * curve.getLength();
    bun.play('Run', { speed: 1.1 });
    await st.tween(Math.max(0.6, dist / 3.6), (k) => {
      pos = from + (to - from) * k; place();
      const d = curve.getTangentAt(Math.min(0.999, Math.max(0.001, pos))).multiplyScalar(to > from ? 1 : -1);
      bun.wrap.rotation.y = Math.atan2(d.x, d.z);
    });
    bun.play('Idle'); bun.wrap.rotation.y = spot(i, 1).face + Math.PI;
    if (OPEN.has(STOPS[i].id)) bun.play('Wave', { once: true });
    walking = false;
  }
  async function enter() {
    const s = STOPS[cur]; if (!OPEN.has(s.id) || walking) return;
    walking = true;
    const hs = houses[cur];
    if (hs) { bun.face(hs.position.x, hs.position.z); bun.play('Run'); const from = bun.wrap.position.clone(), to = from.clone().lerp(hs.position, 0.55); await st.tween(0.7, (k) => { bun.wrap.position.lerpVectors(from, to, k); bun.wrap.scale.setScalar(1 - k * 0.6); }); }
    onEnter(s.id, cur);
  }
  const soundBtn = h('button', { type: 'button', class: 'g3-round', title: 'Sound on or off', 'aria-label': 'Sound on or off', onclick: () => { setMuted(!isMuted()); soundBtn.innerHTML = ICON[isMuted() ? 'mute' : 'sound']; }, html: ICON[isMuted() ? 'mute' : 'sound'] });
  host.append(
    h('div', { class: 'g3-top' }, h('a', { class: 'g3-round', href: home, title: 'Back to the classroom', 'aria-label': 'Back to the classroom', html: ICON.home }),
      h('div', { class: 'g3-title' }, h('b', {}, 'Letter Garden'), h('span', { class: 'lg-ar title', lang: 'ar' }, 'بُسْتَانُ ٱلْحُرُوف'), h('span', { class: 'gw-hint' }, 'Tap a house, or walk with the arrows')),
      h('button', { type: 'button', class: 'g3-round', title: 'Hear it again', 'aria-label': 'Hear it again', onclick: () => speak(S.welcome()), html: ICON.again }), soundBtn),
    h('div', { class: 'g3-bottom' }, card));
  showCard();
  (async () => {
    const w = await make('fox', 0.8); if (!st.alive) return;
    st.scene.add(w); bun = new Actor(st, w); place();
    const p = bun.wrap.position; camAt.set(p.x, 4.4, p.z + 7.6); camLook.set(p.x, 0.7, p.z - 1.2);
    await loading; if (!st.alive) return;
    bun.wrap.rotation.y = spot(cur, 1).face + Math.PI;
    st.ready();
    for (let i = 0; i < STOPS.length; i++) {
      const s = STOPS[i], open = OPEN.has(s.id), box = h('span', { class: 'gw-sign' + (open ? ' open' : '') });
      if (open) { const img = h('img', { alt: '' }); thumbnail(FACE[s.id], { portrait: true }).then((x) => { img.src = x; }).catch(() => {}); box.append(img); } else box.insertAdjacentHTML('beforeend', ICON.lock);
      box.append(h('b', {}, open ? s.name : String(s.n)));
      if (open && lanterns[s.id]) box.append(h('em', {}, `${lanterns[s.id]} ✦`));
      st.label(signs[i], box, 1.05, 'gw-lbl'); boxes.push(box);
    }
    markCur();
    await wait(300); if (st.alive) speak(S.welcome());
  })().catch((e) => { console.error(e); host.replaceChildren(h('p', { class: 'lg-notice' }, 'The garden needs 3D graphics (WebGL), which this browser could not start. Try Chrome, Edge or Safari.')); });
  return { stop: () => st.dispose(), at: () => cur };
}
