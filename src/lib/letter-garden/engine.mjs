// The Letter Garden's 3D stage (three.js): garden light and ground, models loaded once and cloned, animated characters,
// taps, letter labels over things, and small tweens for hops. The same engine as IlmXL's Number Garden.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { u } from '../url.mjs';

export { THREE };
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = (ms) => new Promise((r) => setTimeout(r, reduce() ? Math.min(ms, 200) : ms));
const div = (cls, parent, text) => { const e = document.createElement('div'); e.className = cls; if (text != null) e.textContent = text; parent?.append(e); return e; };

// ── models: loaded once, cloned for each use, scaled to a size (height, or longest side) ──
const BASE = u('letter-garden/m/');
const loader = new GLTFLoader();
const cache = {};
const load = (n) => (cache[n] ??= loader.loadAsync(`${BASE}${n}.glb`));
export const preload = (names) => Promise.all(names.map(load));
export async function make(name, size, { by = 'h', rot = 0, only } = {}) {
  const g = await load(name);
  const obj = g.animations.length ? SkeletonUtils.clone(g.scene) : g.scene.clone(true);
  // keep one part of a model that holds several (one flower clump out of a bed of them)
  if (only) { const keep = obj.getObjectByName(only); if (keep) { keep.parent.children.slice().forEach((c) => { if (c !== keep) c.parent.remove(c); }); keep.position.set(0, 0, 0); } }
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  obj.rotation.y = rot;
  obj.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(obj, true);
  const sz = box.getSize(V()), ref = by === 'h' ? sz.y : Math.max(sz.x, sz.y, sz.z);
  obj.scale.multiplyScalar(size / (ref || 1));
  obj.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(obj, true);
  const c = box.getCenter(V());
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y -= box.min.y;
  const wrap = new THREE.Group(); wrap.add(obj);
  wrap.userData.clips = g.animations; wrap.userData.model = name;
  return wrap;
}
// each animal's own name for a move the games ask for (Wave, Yes, No, Run, Jump, Eat, Peck, Dance)
const MOVES = {
  fox: { Run: 'Gallop', Wave: 'Jump_ToIdle', Yes: 'Jump_ToIdle', No: 'Idle_HitReact_Left', Jump: 'Gallop_Jump', Eat: 'Eating' },
  alpaca: { Run: 'Gallop', Wave: 'Idle_2', Yes: 'Jump_toIdle', No: 'Idle_HitReact_Left', Jump: 'Gallop_Jump', Eat: 'Eating' },
  pug: { Wave: 'Jump', Yes: 'Jump', Dance: 'Jump' },
  cat: { Wave: 'Yes', Peck: 'Bite_Front' },
};
const clipBy = (clips, n) => clips.find((c) => c.name === n || c.name.endsWith('|' + n)) ?? clips.find((c) => c.name.endsWith('_' + n));

// an animated character: a clip on a loop, or once and then back to idle
export class Actor {
  constructor(stage, wrap, idle = 'Idle') {
    this.wrap = wrap; this.idle = idle; this.clips = wrap.userData.clips; this.cur = null; this.moves = MOVES[wrap.userData.model] ?? {};
    this.mixer = new THREE.AnimationMixer(wrap); stage.mixers.push(this.mixer);
    this.play(idle); this.mixer.update(Math.random() * 2);   // not every character in step
  }
  play(name, { once = false, then, speed = 1, fade = 0.2 } = {}) {
    const c = clipBy(this.clips, this.moves[name] ?? name); if (!c) return Promise.resolve();
    const a = this.mixer.clipAction(c);
    a.reset(); a.setEffectiveTimeScale(speed); a.setEffectiveWeight(1);
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = once;
    if (this.cur && this.cur !== a) { this.cur.fadeOut(fade); a.fadeIn(fade); }
    a.play(); this.cur = a;
    if (!once) return Promise.resolve();
    return new Promise((res) => {
      const f = (e) => { if (e.action !== a) return; this.mixer.removeEventListener('finished', f); if (then !== null) this.play(then ?? this.idle); res(); };
      this.mixer.addEventListener('finished', f);
    });
  }
  face(x, z) { const p = this.wrap.position; this.wrap.rotation.y = Math.atan2(x - p.x, z - p.z); }
}

// ── the garden around every scene: a real sky (CC0 Poly Haven panorama, also the light), rolling hills that stay flat
// where the game is played, mountains far away and a ring of trees ──
let skyP = null;
const skyTexture = () => (skyP ??= new HDRLoader().loadAsync(u('letter-garden/sky.hdr')).then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; return t; }).catch(() => null));
function terrain(flat) {
  const geo = new THREE.PlaneGeometry(140, 140, 110, 110); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, colors = [], a = new THREE.Color('#6FB24F'), b = new THREE.Color('#4E8E37'), c = new THREE.Color('#8FC25E'), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), d = Math.hypot(x * 0.8, z), rise = Math.max(0, Math.min(1, (d - flat) / 14));
    pos.setY(i, rise * (1.6 + Math.sin(x * 0.16) * 1.3 + Math.cos(z * 0.13) * 1.2 + Math.sin((x + z) * 0.06) * 1.8));
    const n = Math.sin(x * 0.9) * Math.cos(z * 0.7) * 0.5 + 0.5, m = Math.sin(x * 0.21 + z * 0.17) * 0.5 + 0.5;
    tmp.copy(a).lerp(b, n * 0.55).lerp(c, m * 0.35); colors.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); mesh.receiveShadow = true;
  return mesh;
}
async function scenery(st, flat) {
  const ring = (n, r0, r1) => Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2 + Math.random() * 0.3, r = r0 + Math.random() * (r1 - r0); return [Math.cos(t) * r, Math.sin(t) * r]; });
  const far = ring(11, 46, 58), trees = ring(26, flat + 2, flat + 14).filter(([, z]) => z < 4 || Math.random() < 0.35);
  await Promise.all([
    ...far.map(([x, z]) => make('mountain', 14 + Math.random() * 12, { rot: Math.random() * 6 }).then((o) => st.alive && st.add(o, x, -1, z))),
    ...trees.map(([x, z], i) => make(i % 3 ? 'tree' : 'pine', 3 + Math.random() * 2.4, { rot: Math.random() * 6 }).then((o) => st.alive && st.add(o, x, 0, z))),
  ]);
}

// ── a stage ──
export function Stage(host, { cam = [0, 3, 5.5], look = [0, 0.3, 0], fov = 40, fill = false, flat = 9 } = {}) {
  const st = { mixers: [], tweens: [], taps: [], labels: [], frames: [], visible: true, alive: true };
  const wrap = div('g3-stage', host);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  wrap.append(renderer.domElement);
  const overlay = div('g3-overlay', wrap);
  const loading = div('g3-loading', wrap, 'Planting the garden…');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#BFE3F4'); scene.fog = new THREE.Fog('#CFE2EC', 26, 95);
  skyTexture().then((t) => { if (t && st.alive) { scene.background = t; scene.backgroundIntensity = 0.9; } });   // the sky only: as light it washed the colours out
  const camera = new THREE.PerspectiveCamera(fov, 1.6, 0.05, 60);
  camera.position.set(...cam); camera.lookAt(...look);
  scene.add(new THREE.HemisphereLight('#EAF6FF', '#6A8F45', 1.2));
  const sun = new THREE.DirectionalLight('#FFF1D0', 2.4);
  sun.position.set(3.5, 8, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 25 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(terrain(flat));
  scenery(st, flat);
  Object.assign(st, { scene, camera, renderer, overlay, wrap });

  // full screen fills the page; otherwise a 16:10 box. A narrow (upright phone) screen widens the view so the whole
  // scene still fits across it.
  const BASE = 1.6;
  const size = () => {
    const w = wrap.clientWidth || 400, h = fill ? wrap.clientHeight || innerHeight : Math.round(Math.min(w * 0.64, innerHeight * 0.62));
    renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = h + 'px';
    camera.aspect = w / h;
    camera.fov = camera.aspect >= BASE ? fov : (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (BASE / camera.aspect)) * 180) / Math.PI;
    // full screen: the bottom panel (the teacher's line and the buttons) covers the lower part, so the scene is drawn a
    // little higher to keep what matters above it
    if (fill) { const pad = Math.round(Math.min(170, h * 0.24) * 0.55); camera.setViewOffset(w, h + pad, 0, pad, w, h); } else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(size); ro.observe(wrap); size();
  const io = new IntersectionObserver(([e]) => { st.visible = e.isIntersecting; }, { rootMargin: '100px' }); io.observe(wrap);

  st.tween = (dur, fn) => new Promise((res) => st.tweens.push({ t: 0, dur: reduce() ? Math.min(dur, 0.15) : dur, fn, res }));
  st.onTap = (obj, cb) => st.taps.push({ obj, cb });
  st.offTap = (obj) => { st.taps = st.taps.filter((t) => t.obj !== obj); };
  st.label = (obj, text, dy = 0.5, cls = '') => { const d = div('g3-lbl ' + cls, overlay, typeof text === 'string' ? text : null); if (text instanceof Node) d.append(text); st.labels.push({ obj, d, dy }); return d; };
  st.onFrame = (fn) => st.frames.push(fn);
  st.clearLabels = () => { st.labels.forEach((l) => l.d.remove()); st.labels = []; };
  st.ready = () => loading.remove();
  st.add = (o, x = 0, y = 0, z = 0, ry) => { o.position.set(x, y, z); if (ry != null) o.rotation.y = ry; scene.add(o); return o; };

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  renderer.domElement.addEventListener('pointerdown', (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    for (const h of ray.intersectObjects(st.taps.map((t) => t.obj), true)) { let o = h.object; while (o) { const t = st.taps.find((x) => x.obj === o); if (t) { t.cb(); return; } o = o.parent; } }
  });

  const clock = new THREE.Clock(), tmp = V();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!st.visible) return;
    st.mixers.forEach((m) => m.update(dt));
    st.frames.forEach((fn) => fn(dt));
    for (const tw of [...st.tweens]) { tw.t += dt; const k = Math.min(1, tw.t / tw.dur); tw.fn(k); if (k >= 1) { st.tweens.splice(st.tweens.indexOf(tw), 1); tw.res(); } }
    renderer.render(scene, camera);
    const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
    for (const l of st.labels) { l.obj.getWorldPosition(tmp); tmp.y += l.dy; tmp.project(camera); l.d.style.visibility = tmp.z > 1 ? 'hidden' : ''; l.d.style.transform = `translate(${(tmp.x * 0.5 + 0.5) * w}px, ${(-tmp.y * 0.5 + 0.5) * h}px) translate(-50%, -100%)`; }
  });
  // leaving the page: stop drawing and give the graphics memory back
  st.dispose = () => {
    st.alive = false; renderer.setAnimationLoop(null); ro.disconnect(); io.disconnect();
    st.tweens.forEach((t) => t.res()); st.tweens = [];
    scene.traverse((o) => { if (o.isMesh) o.geometry?.dispose(); });
    renderer.dispose(); renderer.forceContextLoss?.();
  };
  return st;
}

const HIT = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
// a generous invisible target around something small, so little fingers do not miss
export const hitZone = (o, r = 0.32) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), HIT); m.position.y = r * 0.5; o.add(m); return o; };
export const hitPlane = (st, w, d, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), HIT); m.rotation.x = -Math.PI / 2; return st.add(m, x, 0.03, z); };
export const water = (st, geo, x, z, sx = 1, sz = 1) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#4FA6DA', roughness: 0.15, metalness: 0.1 })); m.rotation.x = -Math.PI / 2; m.scale.set(sx, sz, 1); m.receiveShadow = true; return st.add(m, x, 0.015, z); };
export const soil = (st, w, d, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: '#7A5233', roughness: 1 })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; return st.add(m, x, 0.012, z); };

const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
// move along an arc (a hop or a throw), or in a straight line
export const hop = (st, o, to, { h = 0.6, dur = 0.5 } = {}) => { const from = o.position.clone(); return st.tween(dur, (k) => { const e = ease(k); o.position.lerpVectors(from, to, e); o.position.y += Math.sin(Math.PI * e) * h; }); };
export const walk = (st, o, to, dur) => { const from = o.position.clone(); return st.tween(dur, (k) => o.position.lerpVectors(from, to, k)); };
export const popIn = (st, o, s = 1) => st.tween(0.3, (k) => o.scale.setScalar(s * (k < 0.7 ? (k / 0.7) * 1.15 : 1.15 - ((k - 0.7) / 0.3) * 0.15)));

// garden dressing, so every game sits in the same world
export const dress = (st, spots) => Promise.all(spots.map(([n, s, x, z, r, only]) => make(n, s, { rot: r ?? Math.random() * 6.28, only }).then((o) => st.add(o, x, 0, z))));
export const BACK = [['tree', 3.2, -4.2, -4.5], ['pine', 3.8, 3.9, -5.2], ['tree', 2.6, 1.2, -6.5], ['pine', 3, -1.8, -7], ['bush', 0.7, -3.4, -2.2], ['bush', 0.6, 3.6, -2.4], ['flowergroup', 0.55, -2.6, -2.6], ['flowergroup', 0.5, 2.5, -3.2], ['grass', 0.22, -1.2, -2.2], ['grass', 0.22, 0.6, -2.6], ['grass', 0.2, 2.9, 1.6], ['grass', 0.2, -3.0, 1.8], ['mushroom', 0.18, 3.3, 0.9], ['stump', 0.35, -3.6, 0.2]];

// a small picture of a model, for a button; { portrait: true } frames a character's head and shoulders
const thumbs = {};
export function thumbnail(name, { portrait = false } = {}) { return (thumbs[name + portrait] ??= drawThumb(name, portrait)); }
async function drawThumb(name, portrait) {
  const px = portrait ? 160 : 96;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(px, px); r.outputColorSpace = THREE.SRGBColorSpace;
  const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight('#ffffff', '#88aa66', 1.6)); const dl = new THREE.DirectionalLight('#fff', 1.6); dl.position.set(2, 3, 4); sc.add(dl);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
  if (portrait) { cam.position.set(0, 0.78, 1.7); cam.lookAt(0, 0.6, 0); sc.add(await make(name, 1, { rot: 0.25 })); }
  else { cam.position.set(0, 0.5, 1.4); cam.lookAt(0, 0.17, 0); sc.add(await make(name, 0.42, { by: 'max', rot: 0.4 })); }
  r.render(sc, cam);
  const url = r.domElement.toDataURL(); r.dispose(); r.forceContextLoss?.();
  return url;
}
