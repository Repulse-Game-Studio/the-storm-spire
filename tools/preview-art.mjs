// Writes tools/.cache/preview.html: a quick three.js stand-in for the scene (pads, shelters, vents, the Sentinel and
// every decoration from shared/src/spire/decor.ts) so the art can be checked without the Decentraland client.
// Run: npm run preview:art (or node tools/preview-art.mjs), then open the file with Chrome's --allow-file-access-from-files, or screenshot it:
//   google-chrome --headless=new --allow-file-access-from-files --window-size=1280,720 \
//     --screenshot=out.png "file://$PWD/tools/.cache/preview.html#view=0"
// Views (#view=N): 0 overview, 1 base camp, 2 Terrace looking at the eye, 3 Gallery, 4 Crown, 5 the Sentinel close up.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as L from '../shared/src/spire/layout.ts'
import { buildDecor, SLAB } from '../shared/src/spire/decor.ts'

const here = dirname(fileURLToPath(import.meta.url))
const models = join(here, '..', 'assets', 'models')
const { decor, clouds } = buildDecor(L)
const ARC_STEP = 12
const rad = (d) => (d * Math.PI) / 180

// Pads as boxes, the same cut as level.ts buildPad.
const boxes = []
for (const p of L.PADS) {
  if (p.kind === 'box') {
    boxes.push({ x: p.x, y: p.y - SLAB / 2, z: p.z, w: p.w, h: SLAB, d: p.d, yaw: p.yawDeg, c: 'stone' })
    continue
  }
  const span = Math.min(360, p.a1 - p.a0)
  const n = Math.max(1, Math.ceil(span / ARC_STEP))
  const step = span / n
  const rm = (p.rIn + p.rOut) / 2
  for (let i = 0; i < n; i++) {
    const a = p.a0 + step * (i + 0.5)
    boxes.push({ x: L.CENTER.x + rm * Math.cos(rad(a)), y: p.y - SLAB / 2, z: L.CENTER.z + rm * Math.sin(rad(a)), w: 2 * p.rOut * Math.sin(rad(step) / 2) + 0.06, h: SLAB, d: p.rOut - p.rIn, yaw: a + 90, c: 'stone' })
  }
}
// Shelter roofs (the only shelter primitive that stays visible) and their steel trim.
for (const s of L.SHELTERS) {
  const k = s.shape
  if (k.kind !== 'box') continue
  if (s.look === 'arch' || s.look === 'slab') boxes.push({ x: k.x, y: (k.y0 + k.y1) / 2, z: k.z, w: k.w, h: k.y1 - k.y0, d: k.d, yaw: k.yawDeg, c: 'stone' })
  boxes.push({ x: k.x, y: k.y1 + 0.03, z: k.z, w: k.w, h: 0.06, d: k.d, yaw: k.yawDeg, c: 'trim' })
}
const vents = L.VENTS.map((v) => ({ x: v.x, y: v.y, z: v.z, r: v.r, on: v.tier < 0 }))
const runes = L.RUNE_SPOTS.filter((s) => s.tier === 0).slice(0, 3).map((s) => ({ x: s.x, y: L.TIER_Y[0], z: s.z }))
const eye = { x: L.CENTER.x, y: L.TIER_Y[0] + 10, z: L.CENTER.z, d: 4 }
// Keep in step with sentinel.ts BODY_SIZE and CLUSTER.
const BODY = 1.45
const CLUSTER = [[0, -0.42, -0.05, 0.45, Math.PI], [0.28, -0.3, -0.1, 0.32, Math.PI * 0.8], [-0.28, -0.3, -0.1, 0.32, -Math.PI * 0.8]]

const data = { boxes, vents, runes, decor, clouds, eye, center: L.CENTER, tierY: L.TIER_Y, spawn: L.SPAWN, gate: L.GATE, models: `file://${models}/` }

const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#000;overflow:hidden}</style></head><body>
<script type="importmap">{"imports":{"three":"https://unpkg.com/three@0.160.0/build/three.module.js","three/addons/":"https://unpkg.com/three@0.160.0/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
const D = ${JSON.stringify(data)}
const BODY = ${BODY}, CLUSTER = ${JSON.stringify(CLUSTER)}
const view = Number((location.hash.match(/view=(\\d+)/) || [0, 0])[1])
const W = innerWidth, H = innerHeight
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
r.setSize(W, H); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15
document.body.appendChild(r.domElement)
const sc = new THREE.Scene()
sc.background = new THREE.Color(0x0b0f1a)
sc.fog = new THREE.FogExp2(0x1f2638, 0.008)
sc.add(new THREE.HemisphereLight(0x8090b8, 0x202430, 1.1))
const moon = new THREE.DirectionalLight(0xaab8e0, 1.3); moon.position.set(-40, 80, 30); sc.add(moon)
const C = { stone: 0x45526a, trim: 0x5a7399 }
const yawQ = (deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -deg * Math.PI / 180)
// Ground (level.ts lays a dark stone plane over the parcels)
const g = new THREE.Mesh(new THREE.BoxGeometry(96, 0.1, 96), new THREE.MeshStandardMaterial({ color: 0x1a1f29, roughness: 1 }))
g.position.set(48, -0.03, 48); sc.add(g)
for (const b of D.boxes) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), new THREE.MeshStandardMaterial({ color: C[b.c], roughness: 0.8, emissive: b.c === 'trim' ? C.trim : 0, emissiveIntensity: 0.5 }))
  m.position.set(b.x, b.y, b.z); m.quaternion.copy(yawQ(b.yaw)); sc.add(m)
}
for (const v of D.vents) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(v.r, v.r, 0.1, 24), new THREE.MeshStandardMaterial({ color: v.on ? 0x33ffb3 : 0x334252, emissive: v.on ? 0x33ffb3 : 0, emissiveIntensity: 1 }))
  m.position.set(v.x, v.y + 0.05, v.z); sc.add(m)
}
for (const u of D.runes) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.1, 24), new THREE.MeshStandardMaterial({ color: 0xffd159, emissive: 0xffd159, emissiveIntensity: 1.2 }))
  m.position.set(u.x, u.y + 0.06, u.z); sc.add(m)
}
const loader = new GLTFLoader()
const cache = {}
const load = (name) => cache[name] ??= new Promise((res) => loader.load(D.models + name + '.glb', (g) => res(g.scene), undefined, (e) => { console.log('ERR', name, e.message); res(new THREE.Group()) }))
async function put(d, parent = sc, off = { x: 0, y: 0, z: 0 }) {
  const m = (await load(d.m)).clone()
  m.position.set(d.x + off.x, d.y + off.y, d.z + off.z); m.scale.set(d.sx, d.sy, d.sz); m.quaternion.copy(yawQ(d.yaw)); parent.add(m)
}
await Promise.all(D.decor.map((d) => put(d)))
await Promise.all(D.clouds.map((d) => put(d, sc, { x: D.center.x, y: 0, z: D.center.z })))
// The Sentinel (sentinel.ts): crystal body 1.15 x diameter, iris + pupil in front, six crown prisms at 0.75 x diameter.
const eyeRoot = new THREE.Group(); eyeRoot.position.set(D.eye.x, D.eye.y, D.eye.z); sc.add(eyeRoot)
const d = D.eye.d
const body = (await load('sentinel_s0')).clone(); body.scale.setScalar(d * BODY); eyeRoot.add(body)
for (const [x, y, z, k, rz] of CLUSTER) {
  const c = (await load('sentinel_cluster_s0')).clone(); c.scale.setScalar(d * k); c.position.set(x * d, y * d, z * d); c.rotation.z = rz; eyeRoot.add(c)
}
const iris = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), new THREE.MeshStandardMaterial({ color: 0x1a2666 }))
iris.scale.set(d * 0.45, d * 0.45, d * 0.2); iris.position.z = d * 0.5; eyeRoot.add(iris)
const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), new THREE.MeshStandardMaterial({ color: 0x050514 }))
pupil.scale.set(0.84, 0.84, d * 0.1); pupil.position.z = d * 0.58; eyeRoot.add(pupil)
for (let i = 0; i < 6; i++) {
  const a = (i / 6) * Math.PI * 2
  const c = (await load('crown_s0')).clone(); c.scale.setScalar(1.6)
  c.position.set(Math.cos(a) * d * 0.75, Math.sin(a) * d * 0.75, -d * 0.1); c.rotation.z = a - Math.PI / 2; eyeRoot.add(c)
}
for (let i = 0; i < 3; i++) {
  const s = (await load(i === 1 ? 'shardling_fuse' : 'shardling')).clone(); s.scale.setScalar(1.2)
  const a = 300 + i * 6; s.position.set(D.center.x + 26 * Math.cos(a * Math.PI / 180), D.tierY[0], D.center.z + 26 * Math.sin(a * Math.PI / 180)); sc.add(s)
}
const tonic = (await load('tonic')).clone(); tonic.scale.setScalar(0.6)
tonic.position.set(D.center.x + 24 * Math.cos(5.6), D.tierY[0] + 0.7, D.center.z + 24 * Math.sin(5.6)); sc.add(tonic)
const P = (r, deg, y) => new THREE.Vector3(D.center.x + r * Math.cos(deg * Math.PI / 180), y, D.center.z + r * Math.sin(deg * Math.PI / 180))
const eyeV = new THREE.Vector3(D.eye.x, D.eye.y, D.eye.z)
const views = [
  [new THREE.Vector3(110, 75, -25), new THREE.Vector3(48, 18, 48), 50],
  [new THREE.Vector3(D.spawn.x + 1, 2.5, D.spawn.z - 6), new THREE.Vector3(48, 8, 40), 60],
  [P(31, 330, 6.5), eyeV, 65],
  [P(22, 200, 18), new THREE.Vector3(48, 22, 48), 70],
  [P(9.5, 300, 41.8), new THREE.Vector3(48, 46, 48), 75],
  [P(14, 280, 15), eyeV, 40]
]
const [pos, at, fov] = views[view] ?? views[0]
eyeRoot.lookAt(pos)
const cam = new THREE.PerspectiveCamera(fov, W / H, 0.1, 600); cam.position.copy(pos); cam.lookAt(at)
r.render(sc, cam)
console.log('rendered view', view)
</script></body></html>`

const cache = join(here, '.cache')
mkdirSync(cache, { recursive: true })
writeFileSync(join(cache, 'preview.html'), html)
console.log(`${join(cache, 'preview.html')}  (${decor.length} decorations, ${clouds.length} clouds)`)
