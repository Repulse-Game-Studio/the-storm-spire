#!/usr/bin/env node
// Writes tools/.cache/wind-preview.html: the updraft's painted-wind strokes (platforms/dcl/src/updraft.ts) in three.js,
// seen from the side, at 45° and from straight above, so they can be judged without the Decentraland client.
// It reads the real numbers (T.VENT_WIND.STROKES) and texture (assets/textures/fx/kenney/stroke.png) and ports the
// same maths: strokeAt (the path, curl, echo), brush (the width profile) and onWall (planes against the column's wall).
// Keep the port in step with updraft.ts when either changes.
//   node tools/preview-wind.mjs   (then open the file, or screenshot it)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { T } from '../shared/src/spire/tuning.ts'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const tex = readFileSync(join(REPO, 'assets/textures/fx/kenney/stroke.png')).toString('base64')
const out = join(REPO, 'tools/.cache/wind-preview.html')
mkdirSync(dirname(out), { recursive: true })

writeFileSync(
  out,
  `<!doctype html><html><head><meta charset="utf-8"><title>Wind preview</title>
<style>
  body { margin: 0; background: #0b101b; color: #dde4ee; font: 13px/1.4 system-ui, sans-serif; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; padding: 8px; }
  figure { margin: 0; } figcaption { padding: 4px 2px; color: #8794a8; }
  canvas { display: block; width: 360px; height: 320px; }
</style></head><body>
<div class="row" id="row"></div>
<script src="https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js"></script>
<script>
const S = ${JSON.stringify(T.VENT_WIND.STROKES)};
const R = 1.5, H = 14; // the vent's radius and column height (layout VENT_R, TIER gap + 2)
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rand = (a, b) => a + rnd() * (b - a);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#141c2b');
// the tier's floor, the vent and a faint outline of the column
const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshBasicMaterial({ color: '#232b3a' }));
floor.rotation.x = -Math.PI / 2; scene.add(floor);
const vent = new THREE.Mesh(new THREE.RingGeometry(R * 0.8, R * 1.2, 32), new THREE.MeshBasicMaterial({ color: '#4a566b', side: THREE.DoubleSide }));
vent.rotation.x = -Math.PI / 2; vent.position.y = 0.02; scene.add(vent);
const grate = new THREE.Mesh(new THREE.CircleGeometry(R * 0.8, 32), new THREE.MeshBasicMaterial({ color: '#1f5f4c' }));
grate.rotation.x = -Math.PI / 2; grate.position.y = 0.01; scene.add(grate);
const shaft = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#33ffb3', transparent: true, opacity: 0.04, side: THREE.DoubleSide, depthWrite: false }));
shaft.position.y = H / 2; scene.add(shaft);
// a 1.8 m avatar for scale
const fig = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.8, 0.3), new THREE.MeshBasicMaterial({ color: '#05080e' }));
fig.position.set(R + 1.6, 0.9, 0); scene.add(fig);

const img = new Image(); img.src = 'data:image/png;base64,${tex}';
const map = new THREE.Texture(img); img.onload = () => { map.needsUpdate = true; };
const mat = new THREE.MeshBasicMaterial({ map, color: new THREE.Color(0.93, 1, 0.97), transparent: true, opacity: S.ALPHA, side: THREE.DoubleSide, depthWrite: false });
const plane = () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); m.visible = false; scene.add(m); return m; };

// ---- the port of updraft.ts ----
const k = { x: 0, y: 0, z: 0, h: H, r: R };
const pool = Array.from({ length: 12 }, () => ({ segs: Array.from({ length: S.SEGMENTS }, plane), echo: Array.from({ length: S.ECHO_SEGMENTS }, plane), on: false }));
function spawn() {
  const s = pool.find((x) => !x.on); if (!s) return;
  s.on = true; s.t = 0; s.life = rand(S.LIFE[0], S.LIFE[1]); s.rise = rand(S.RISE[0], S.RISE[1]);
  s.y = k.y + rand(S.START[0], S.START[1]); s.a = rand(0, Math.PI * 2);
  s.spin = rand(S.SPIN[0], S.SPIN[1]) * Math.PI / 180; s.arc = rand(S.ARC[0], S.ARC[1]) * Math.PI / 180;
  if (rnd() < 0.5) { s.arc = -s.arc; s.spin = -s.spin; }
  s.r = k.r * rand(S.RADIUS[0], S.RADIUS[1]); s.curl = rnd() < S.CURL_CHANCE; s.hasEcho = rnd() < S.ECHO_CHANCE;
}
function strokeAt(s, u, lift = 0, dr = 0) {
  const c = s.curl ? Math.max(0, (u - (1 - S.CURL)) / S.CURL) ** 2 : 0;
  const a = s.a + u * s.arc + Math.sign(s.arc) * c * S.CURL_TURN * Math.PI / 180;
  const r = (s.r + dr) * (1 + u * 0.2) * (1 - S.CURL_TIGHTEN * c);
  return V(k.x + Math.cos(a) * r, s.y + u * S.CLIMB + c * S.CURL_LIFT + lift, k.z + Math.sin(a) * r);
}
const isFar = (p, cam) => (p.x - k.x) * (cam.x - k.x) + (p.z - k.z) * (cam.z - k.z) < 0;
function onWall(m, from, to, width, cam) {
  const ax = to.clone().sub(from), len = ax.length(); if (len < 1e-4) { m.visible = false; return; }
  const axis = ax.divideScalar(len), mid = from.clone().add(to).multiplyScalar(0.5);
  const n = V(mid.x - k.x, 0, mid.z - k.z); n.addScaledVector(axis, -n.dot(axis)).normalize();
  if (mid.clone().sub(cam).dot(n) < 0) n.negate();
  const x = new THREE.Vector3().crossVectors(axis, n).normalize();
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, axis, n));
  m.position.copy(mid); m.scale.set(width, len, 1); m.visible = true;
}
function brush(segs, s, tail, head, width, lift, dr, cam) {
  const n = segs.length, span = head - tail;
  if (span < 0.01) { segs.forEach((m) => (m.visible = false)); return; }
  for (let i = 0; i < n; i++) {
    const v0 = i / n, v1 = (i + 1) / n, vm = (v0 + v1) / 2, u0 = tail + span * v0, u1 = tail + span * v1;
    const profile = Math.sin(Math.PI * vm ** 0.75) ** 0.8;
    const mid = strokeAt(s, (u0 + u1) / 2, lift, dr);
    const w = width * (0.12 + 0.88 * profile) * (isFar(mid, cam) ? S.BACK : 1);
    onWall(segs[i], strokeAt(s, u0, lift, dr), strokeAt(s, Math.min(1, u1 + span * 0.04), lift, dr), w, cam);
  }
}
let acc = 0;
function step(dt) {
  acc += dt * S.PER_SECOND; while (acc >= 1) { acc -= 1; spawn(); }
  for (const s of pool) {
    if (!s.on) continue;
    s.t += dt; s.y += s.rise * dt; s.a += s.spin * dt;
    if (s.t / s.life >= 1 || s.y > k.y + k.h) { s.on = false; s.segs.concat(s.echo).forEach((m) => (m.visible = false)); }
  }
}
function layout(cam) {
  for (const s of pool) {
    if (!s.on) continue;
    const f = s.t / s.life, head = Math.min(1, f * 2.2), tail = Math.max(0, f * 2.2 - 1.1);
    brush(s.segs, s, tail, head, S.WIDTH, 0, 0, cam);
    if (s.hasEcho) brush(s.echo, s, Math.max(0, tail - 0.08), Math.max(0, head - 0.15), S.WIDTH * S.ECHO_WIDTH, S.ECHO_LIFT, 0.12, cam);
    else s.echo.forEach((m) => (m.visible = false));
  }
}

// ---- three views ----
const views = [
  { name: 'Side, eye height 8 m away', pos: V(8, 1.7, 0), look: V(0, 3.5, 0), fov: 55 },
  { name: '45° from 9 m', pos: V(6.4, 7, 6.4), look: V(0, 2.5, 0), fov: 55 },
  { name: 'Top down (from the tier above)', pos: V(0.6, 16, 0.4), look: V(0, 0, 0), fov: 50 }
].map((v) => {
  const fig = document.createElement('figure');
  const canvas = document.createElement('canvas');
  fig.append(canvas); const cap = document.createElement('figcaption'); cap.textContent = v.name; fig.append(cap);
  document.getElementById('row').append(fig);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(360, 320, false);
  const cam = new THREE.PerspectiveCamera(v.fov, 360 / 320, 0.1, 100); cam.position.copy(v.pos); cam.lookAt(v.look);
  return { renderer, cam };
});
function draw() { for (const v of views) { layout(v.cam.position); v.renderer.render(scene, v.cam); } }
for (let i = 0; i < 90; i++) step(1 / 30);
img.decode().then(() => { map.needsUpdate = true; draw(); });
let last = performance.now();
(function loop(now) { step(Math.min(0.05, (now - last) / 1000)); last = now; draw(); requestAnimationFrame(loop); })(last);
</script></body></html>`
)
console.log('[preview-wind] wrote ' + out)

// ---- The wind sleeve: the windlines texture scrolling up open cylinders round the column (a candidate to replace or
// join the strokes). In Decentraland: MeshRenderer.setCylinder, a Repeat-wrapped texture with tiling, and
// Tween.setTextureMoveContinuous; the ends fade through a static alpha texture. Here the fade is vertex alpha.
const lines = readFileSync(join(REPO, 'assets/textures/fx/gen/windlines.png')).toString('base64')
const SL = T.VENT_WIND.SLEEVE
const SLEEVES = SL.LAYERS.map((L) => ({ r: L.R, tiling: L.TILING, speed: L.SPEED, alpha: L.ALPHA }))
const out2 = join(REPO, 'tools/.cache/wind-sleeve-preview.html')
writeFileSync(
  out2,
  `<!doctype html><html><head><meta charset="utf-8"><title>Wind sleeve preview</title>
<style>body{margin:0;background:#0b101b;color:#dde4ee;font:13px/1.4 system-ui,sans-serif}.row{display:flex;flex-wrap:wrap;gap:8px;padding:8px}
figure{margin:0}figcaption{padding:4px 2px;color:#8794a8}canvas{display:block;width:360px;height:320px}</style></head><body>
<div class="row" id="row"></div>
<script src="https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js"></script>
<script>
const R = 1.5, H = 14 * ${SL.HEIGHT}, SLEEVES = ${JSON.stringify(SLEEVES)};
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#141c2b');
const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshBasicMaterial({ color: '#232b3a' })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
const vent = new THREE.Mesh(new THREE.RingGeometry(R * 0.8, R * 1.2, 32), new THREE.MeshBasicMaterial({ color: '#4a566b', side: THREE.DoubleSide })); vent.rotation.x = -Math.PI / 2; vent.position.y = 0.02; scene.add(vent);
const grate = new THREE.Mesh(new THREE.CircleGeometry(R * 0.8, 32), new THREE.MeshBasicMaterial({ color: '#1f5f4c' })); grate.rotation.x = -Math.PI / 2; grate.position.y = 0.01; scene.add(grate);
const fig = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.8, 0.3), new THREE.MeshBasicMaterial({ color: '#05080e' })); fig.position.set(R + 1.6, 0.9, 0); scene.add(fig);
const img = new Image(); img.src = 'data:image/png;base64,${lines}';
const maps = [];
for (const s of SLEEVES) {
  const geo = new THREE.CylinderGeometry(R * s.r[1], R * s.r[0], H, 40, 24, true);
  // fade both ends through vertex alpha (the client would use a static alpha texture)
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) { const f = pos.getY(i) / H + 0.5; const a = Math.min(1, f / 0.12, (1 - f) / 0.35); col.set([0.93, 1, 0.97, Math.max(0, a)], i * 4); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const map = new THREE.Texture(img); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(s.tiling[0], s.tiling[1]);
  maps.push({ map, s });
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, opacity: s.alpha, side: THREE.DoubleSide, depthWrite: false }));
  m.position.y = H / 2; scene.add(m);
}
const views = [
  { name: 'Side, eye height 8 m away', pos: V(8, 1.7, 0), look: V(0, 3.5, 0) },
  { name: '45° from 9 m', pos: V(6.4, 7, 6.4), look: V(0, 2.5, 0) },
  { name: 'Top down (from the tier above)', pos: V(0.6, 16, 0.4), look: V(0, 0, 0) },
  { name: 'Riding it (inside, looking up)', pos: V(0.4, 2, 0.3), look: V(0, 12, 0.2) }
].map((v) => {
  const f = document.createElement('figure'), canvas = document.createElement('canvas'), cap = document.createElement('figcaption');
  cap.textContent = v.name; f.append(canvas, cap); document.getElementById('row').append(f);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(360, 320, false);
  const cam = new THREE.PerspectiveCamera(55, 360 / 320, 0.1, 100); cam.position.copy(v.pos); cam.lookAt(v.look); return { renderer, cam };
});
let t = 1.3;
function draw() { for (const { map, s } of maps) { map.needsUpdate = true; map.offset.set(s.speed[0] * t, -s.speed[1] * t); } for (const v of views) v.renderer.render(scene, v.cam); }
img.decode().then(draw);
let last = performance.now();
(function loop(now) { t += Math.min(0.05, (now - last) / 1000); last = now; if (img.complete) draw(); requestAnimationFrame(loop); })(last);
</script></body></html>`
)
console.log('[preview-wind] wrote ' + out2)
