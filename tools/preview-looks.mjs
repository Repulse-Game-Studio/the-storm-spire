// Renders a level look (shared/src/spire/looks.ts) from the same data the game builds it from (pads, the look's
// textured parts, shelters, vents, decoration, clouds, the Titan at each tier's size) into one image: a grid of camera
// views. A quick way to see a look without the Decentraland client. Needs Google Chrome (headless).
//
//   node tools/preview-looks.mjs [look ...]     (default: every look) -> tools/.cache/looks/<look>.png
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as L from '../shared/src/spire/layout.ts'
import { padBoxes, shelterParts, ARC_STEP, SLAB } from '../shared/src/spire/arena.ts'
import { buildDecor } from '../shared/src/spire/decor.ts'
import { buildLookDecor } from '../shared/src/spire/lookdecor.ts'
import { FANTASY_GLB } from '../shared/src/spire/fantasyglb.ts'
import { buildLookParts, LOOK_KEYS, LOOKS, undersideDepth } from '../shared/src/spire/looks.ts'
import { TITAN, titanHover, titanScale } from '../shared/src/spire/look.ts'

const here = dirname(fileURLToPath(import.meta.url))
const assets = join(here, '..', 'assets')
const OUT = join(here, '.cache', 'looks')
mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME || 'google-chrome'
const keys = process.argv.slice(2).length ? process.argv.slice(2) : LOOK_KEYS

const hex = (c) => (Math.round(c[0] * 255) << 16) | (Math.round(c[1] * 255) << 8) | Math.round(c[2] * 255)

for (const key of keys) {
  const look = LOOKS[key]
  const boxes = []
  if (!look.top) for (const p of L.PADS) for (const b of padBoxes(p, L.CENTER)) boxes.push({ ...b, c: hex(look.body) })
  for (const s of L.SHELTERS) for (const b of shelterParts(s, L.TIER_Y)) {
    if (b.part === 'roof') boxes.push({ ...b, c: hex(look.roof.body) })
    if (b.part === 'trim') boxes.push({ ...b, c: hex(look.roof.trim), glow: 0.8 })
  }
  const parts = buildLookParts(L, look, SLAB, ARC_STEP).map((p) => ({ ...p, c: hex(p.s.color), tex: p.s.floor ?? null, glow: p.s.glow ?? 0 }))
  const { decor, clouds } = key === 'classic' ? buildDecor(L) : buildLookDecor(L, key, FANTASY_GLB, undersideDepth(look, SLAB), look)
  const vents = L.VENTS.map((v) => ({ x: v.x, y: v.y, z: v.z, r: v.r }))
  const P = (r, deg, y) => [L.CENTER.x + r * Math.cos((deg * Math.PI) / 180), y, L.CENTER.z + r * Math.sin((deg * Math.PI) / 180)]
  const eye = (t) => [L.CENTER.x, L.TIER_Y[t] + titanHover(titanScale(t)), L.CENTER.z]
  // [camera, target, fov, the tier the Titan hovers over]
  const views = [
    [[118, 78, -34], [48, 18, 48], 50, 2, 'overview'],
    [[48, 1.8, -7], [48, 14, 34], 62, 0, 'camp'],
    [P(11, 20, 5.8), eye(0), 68, 0, 'Terrace'],
    [P(23.5, 205, 17.8), eye(1), 70, 1, 'Gallery'],
    [P(41, 345, 41.8), eye(3), 70, 3, 'Crown'],
    [P(14, 200, 1.7), P(26, 215, 14), 80, 1, 'under the Gallery']
  ]
  const data = { boxes, parts, decor, clouds, vents, views, center: L.CENTER, models: pathToFileURL(join(assets, 'models')).href + '/', floors: pathToFileURL(join(assets, 'textures', 'fantasy')).href + '/', sky: look.sky, name: look.name, titan: TITAN.model, scales: [0, 1, 2, 3].map(titanScale), hovers: [0, 1, 2, 3].map((t) => L.TIER_Y[t] + titanHover(titanScale(t))) }
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#000;overflow:hidden}#t{position:absolute;left:8px;top:4px;color:#fff;font:bold 18px sans-serif;text-shadow:0 0 4px #000}.v{position:absolute;color:#ddd;font:12px sans-serif;text-shadow:0 0 3px #000}</style></head><body><div id=t></div>
<script type="importmap">{"imports":{"three":"https://unpkg.com/three@0.160.0/build/three.module.js","three/addons/":"https://unpkg.com/three@0.160.0/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
const D = ${JSON.stringify(data)}
const COLS = 3, ROWS = 2, VW = 640, VH = 360
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
r.setSize(VW * COLS, VH * ROWS); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.2
r.setScissorTest(true); document.body.appendChild(r.domElement)
document.getElementById('t').textContent = D.name
const fogC = new THREE.Color().setRGB(...D.sky.fog)
const sc = new THREE.Scene(); sc.background = fogC.clone().multiplyScalar(0.7); sc.fog = new THREE.FogExp2(fogC, D.sky.density)
sc.add(new THREE.HemisphereLight(0xb0bcdc, 0x3a3a44, 1.7))
const moon = new THREE.DirectionalLight(0xc8d2f0, 1.5); moon.position.set(-40, 80, 30); sc.add(moon)
const yawQ = (deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -deg * Math.PI / 180)
const rotX = (deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), deg * Math.PI / 180)
const g = new THREE.Mesh(new THREE.BoxGeometry(96, 0.1, 112), new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...D.sky.ground), roughness: 1 }))
g.position.set(48, -0.05, 40); sc.add(g)
const mat = (c, glow, tex, rough = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, map: tex ?? null, emissive: glow ? c : 0, emissiveIntensity: glow || 0, side: THREE.DoubleSide })
for (const b of D.boxes) { const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), mat(b.c, b.glow)); m.position.set(b.x, b.y, b.z); m.quaternion.copy(yawQ(b.yaw)); sc.add(m) }
const tl = new THREE.TextureLoader(), texs = {}
const tex = (k) => texs[k] ??= (() => { const t = tl.load(D.floors + k + '.jpg'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t })()
for (const p of D.parts) {
  let geo
  if (p.kind === 'box') geo = new THREE.BoxGeometry(p.w, p.h, p.d)
  else { geo = new THREE.PlaneGeometry(p.w, p.h); if (p.uv) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * p.uv[0], uv.getY(i) * p.uv[1]) } }
  const m = new THREE.Mesh(geo, mat(p.c, p.glow, p.tex ? tex(p.tex) : null, p.s.rough ?? 0.85))
  m.position.set(p.x, p.y, p.z); m.quaternion.copy(yawQ(p.yaw)); if (p.flat) m.quaternion.multiply(rotX(-90)); sc.add(m)
}
for (const v of D.vents) { const m = new THREE.Mesh(new THREE.CylinderGeometry(v.r, v.r, 0.1, 24), mat(0x334252)); m.position.set(v.x, v.y + 0.05, v.z); sc.add(m) }
const loader = new GLTFLoader(), cache = {}
const load = (name) => cache[name] ??= new Promise((res) => loader.load(D.models + name + '.glb', (g) => res(g), undefined, (e) => { console.log('ERR', name, e.message); res({ scene: new THREE.Group(), animations: [] }) }))
async function put(d, off = [0, 0, 0]) {
  const m = (await load(d.m)).scene.clone()
  m.position.set(d.x + off[0], d.y + off[1], d.z + off[2]); m.scale.set(d.sx, d.sy, d.sz); m.quaternion.copy(yawQ(d.yaw)); if (d.flip) m.quaternion.multiply(rotX(180)); sc.add(m)
}
await Promise.all(D.decor.map((d) => put(d)))
await Promise.all(D.clouds.map((d) => put(d, [D.center.x, 0, D.center.z])))
const tg = await load(D.titan)
const titan = tg.scene; sc.add(titan)
const idle = tg.animations.find((a) => a.name === 'idle'); if (idle) { const mx = new THREE.AnimationMixer(titan); mx.clipAction(idle).play(); mx.update(0) }
D.views.forEach(([pos, at, fov, tier, label], i) => {
  titan.position.set(D.center.x, D.hovers[tier], D.center.z); titan.scale.setScalar(D.scales[tier]); titan.lookAt(pos[0], titan.position.y, pos[2])
  const cam = new THREE.PerspectiveCamera(fov, VW / VH, 0.1, 700); cam.position.set(...pos); cam.lookAt(...at)
  const x = (i % COLS) * VW, y = (ROWS - 1 - Math.floor(i / COLS)) * VH
  r.setViewport(x, y, VW, VH); r.setScissor(x, y, VW, VH); r.render(sc, cam)
  const l = document.createElement('div'); l.className = 'v'; l.style.left = ((i % COLS) * VW + 8) + 'px'; l.style.top = (Math.floor(i / COLS) * VH + 26) + 'px'; l.textContent = label; document.body.appendChild(l)
})
document.title = 'done'
</script></body></html>`
  const file = join(OUT, `${key}.html`)
  writeFileSync(file, html)
  const png = join(OUT, `${key}.png`)
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${join(OUT, 'prof')}`, '--window-size=1920,720', '--virtual-time-budget=25000', `--screenshot=${png}`, pathToFileURL(file).href], { stdio: 'ignore' })
  console.log(`${key}: ${parts.length} parts, ${decor.length} decorations -> ${png}`)
}
