// Forked bolts (ported from stormglass-sentinel/src/fight.ts: estimateVelocity, beginVolley, arm, release,
// drawBeam). The eye charges a red disc where your velocity will carry you (filling to white-hot), with an
// aim beam from the eye; forks land across your path, the trailing bolt where you stand now. Stand on a
// mirror when the AIMED bolt lands and it reflects into the eye. The eye holds still from arm to release.
import { EasingFunction, Entity, Transform, Tween } from '@dcl/sdk/ecs'
import { glintBurst, floatText, NUM, shardBurst } from './fx'
import { MIRRORS } from './layout'
import { after, box, clamp, cylinder, hide, lookAt, paint, playerFeet, rgb, v3, V3 } from './lib'
import { ABYSS_Y, leadPoint } from './rules'
import { mirrorUnderPlayer, shatterMirror, surfaceAt } from './level'
import { eyePos } from './sentinel'
import { run, setWarning } from './state'
import { sfx } from './sfx'
import { boltFx, hold, LOCAL, phase, stormHooks } from './stormkit'
import { boltCharge, forkPoints } from './stormrules'
import { T } from './tuning'

const DISC = {
  outer: rgb(1, 0.2, 0.1, 0.3),
  hot: rgb(1, 0.95, 0.85, 0.6),
  inner: rgb(1, 0.9, 0.2, 0.6),
  ring: rgb(1, 1, 0.7, 0.7),
  beam: rgb(1, 0.3, 0.2, 0.5)
}

type Slot = {
  outer: Entity
  inner: Entity
  ring: Entity
  ringGen: number
  active: boolean
  primary: boolean // the aimed strike: the only one a mirror reflects
  t: number
  len: number
  target: V3
  hot: boolean
}
const slots: Slot[] = [] // 0 = aimed, 1-2 = forks, 3 = trailing
let beam: Entity

let lastMirrorAt = -999
let lastMirror = -1
let clockNow = 0
const samples: { t: number; x: number; z: number }[] = []

export function setupBolts() {
  for (let i = 0; i < 4; i++) {
    slots.push({
      outer: cylinder(v3(0, -20, 0), v3(0, 0, 0), DISC.outer),
      inner: cylinder(v3(0, -20, 0), v3(0, 0, 0), DISC.inner, { glow: true }),
      ring: cylinder(v3(0, -20, 0), v3(0, 0, 0), DISC.ring, { glow: true, intensity: 3 }),
      ringGen: 0,
      active: false,
      primary: false,
      t: 0,
      len: 1,
      target: v3(0, 0, 0),
      hot: false
    })
  }
  beam = box(v3(0, -20, 0), v3(0, 0, 0), DISC.beam, { glow: true })
}

export const boltsBusy = () => slots.some((s) => s.active)

export function resetBolts() {
  for (const s of slots) {
    s.active = false
    s.ringGen++
    hide(s.outer)
    hide(s.inner)
    Tween.deleteFrom(s.ring)
    hide(s.ring)
  }
  if (beam) hide(beam)
  lastMirror = -1
  lastMirrorAt = -999
  samples.length = 0
  hold('bolts', false)
}

// ---------------- Velocity estimate ----------------

function estimateVelocity(): V3 {
  if (samples.length < 2) return v3(0, 0, 0)
  const a = samples[0]
  const b = samples[samples.length - 1]
  const span = b.t - a.t
  if (span <= 0) return v3(0, 0, 0)
  return v3((b.x - a.x) / span, 0, (b.z - a.z) / span) // leadPoint caps the speed
}

// ---------------- Volley ----------------

const SCENE_MARGIN = 1 // keep strike discs inside the 64 x 64 m scene (out-of-bounds entities are culled)

function arm(slot: Slot, px: number, pz: number, fromY: number, len: number, primary: boolean) {
  const x = clamp(px, SCENE_MARGIN, 64 - SCENE_MARGIN)
  const z = clamp(pz, SCENE_MARGIN, 64 - SCENE_MARGIN)
  let y = surfaceAt(x, z, fromY)
  if (y <= ABYSS_Y) y = fromY - 1 // over a gap: strike at your feet height instead of the void
  slot.target = v3(x, y, z)
  slot.active = true
  slot.primary = primary
  slot.t = 0
  slot.len = len
  slot.hot = false
  const D = T.STRIKE_RADIUS * 2
  paint(slot.outer, DISC.outer)
  const o = Transform.getMutable(slot.outer)
  o.position = v3(x, y + 0.04, z)
  o.scale = v3(D, 0.04, D)
  const i = Transform.getMutable(slot.inner)
  i.position = v3(x, y + 0.07, z)
  i.scale = v3(0, 0, 0)
}

export function startBolts() {
  if (boltsBusy()) return
  const P = phase()
  const progress = 1 - run.timeLeft / T.FIGHT_SECONDS
  const chargeLen = boltCharge(progress, T.CHARGE_START, T.CHARGE_END, P.chargeMul, T.CHARGE_MIN, T.TELEGRAPH_MIN)
  const feet = playerFeet()
  const vel = estimateVelocity()
  const lead = leadPoint(feet, vel, chargeLen * T.LEAD_FACTOR, T.MAX_LEAD_SPEED)
  const fromY = feet.y + 1
  lastMirrorAt = -999
  lastMirror = -1

  // 1. The aimed strike: where your velocity will carry you.
  arm(slots[0], lead.x, lead.z, fromY, chargeLen, true)
  let n = 1
  // 2. Side forks across your path.
  forkPoints(lead.x, lead.z, vel, P.forks, T.FORK_SPREAD, Math.random).forEach((p, k) => {
    arm(slots[1 + k], p.x, p.z, fromY, chargeLen + T.FORK_STAGGER * (k + 1), false)
    n++
  })
  // 3. Trailing strike where you stand now (punishes doubling back), only with room to stop between.
  if (P.trailing && Math.hypot(feet.x - lead.x, feet.z - lead.z) >= T.TRAIL_MIN_GAP) {
    arm(slots[3], feet.x, feet.z, fromY, chargeLen + T.TRAIL_DELAY, false)
    n++
  }

  hold('bolts', true)
  sfx('charge')
  setWarning(n > 1 ? `LIGHTNING x${n}` : 'LIGHTNING', 'Change direction or jump. Stand on a mirror to reflect it!', chargeLen)
}

export function updateBolts(dt: number, clock: number) {
  clockNow = clock
  const feet = playerFeet()
  samples.push({ t: clock, x: feet.x, z: feet.z })
  while (samples.length > 2 && clock - samples[0].t > LOCAL.VELOCITY_WINDOW) samples.shift()
  if (!boltsBusy()) return

  const m = mirrorUnderPlayer()
  if (m >= 0) {
    lastMirrorAt = clock
    lastMirror = m
  }

  const D = T.STRIKE_RADIUS * 2
  for (const s of slots) {
    if (!s.active) continue
    s.t += dt
    const k = Math.min(1, s.t / s.len)
    Transform.getMutable(s.inner).scale = v3(D * k, 0.06, D * k)
    if (!s.hot && s.len - s.t <= T.TELEGRAPH_FLASH) {
      s.hot = true
      paint(s.outer, DISC.hot, true, 2)
    }
    if (s.primary) drawBeam(eyePos(), s.target, k)
    if (s.t >= s.len) release(s)
  }
  if (!boltsBusy()) hold('bolts', false)
}

function drawBeam(from: V3, to: V3, k: number) {
  const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)
  const th = 0.05 + 0.2 * k
  const t = Transform.getMutable(beam)
  t.position = v3((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2)
  t.rotation = lookAt(from, to)
  t.scale = v3(th, th, len)
}

function shockRing(s: Slot) {
  const D = T.STRIKE_RADIUS * 2
  const r = Transform.getMutable(s.ring)
  r.position = v3(s.target.x, s.target.y + 0.1, s.target.z)
  Tween.setScale(s.ring, v3(0.2, 0.05, 0.2), v3(D * 1.4, 0.05, D * 1.4), 300, EasingFunction.EF_EASEOUTQUAD)
  const gen = ++s.ringGen
  after(0.35, () => {
    if (s.ringGen !== gen) return
    Tween.deleteFrom(s.ring)
    hide(s.ring)
  })
}

function release(s: Slot) {
  s.active = false
  hide(s.outer)
  hide(s.inner)
  const from = eyePos()
  if (s.primary) hide(beam)

  if (s.primary && lastMirror >= 0 && clockNow - lastMirrorAt <= T.MIRROR_GRACE) {
    // Reflect: eye → mirror → eye. The mirror shatters (each works once).
    const mr = MIRRORS[lastMirror]
    const p = v3(mr.x, mr.y + 0.1, mr.z)
    boltFx(from, p, 0.4, 0.45, 3, false)
    boltFx(p, from, 0.4, 0.45, 3, true)
    glintBurst(p, 8, 3)
    shardBurst(from, 8, 3)
    floatText(v3(p.x, p.y + 2.4, p.z), 'REFLECTED!', NUM.parry, 5)
    shatterMirror(lastMirror)
    lastMirror = -1
    sfx('parry')
    stormHooks.reflect(from)
    return
  }

  boltFx(from, s.target, 0.3)
  shockRing(s)
  glintBurst(v3(s.target.x, s.target.y + 0.2, s.target.z), 5)
  sfx('slam')
  const f = playerFeet()
  const horiz = Math.hypot(f.x - s.target.x, f.z - s.target.z)
  const above = f.y - s.target.y
  if (horiz <= T.STRIKE_RADIUS && above <= T.DODGE_HEIGHT && above >= -1.5) {
    stormHooks.hurt(T.BOLT_DAMAGE, s.target, LOCAL.BOLT_KNOCK, 'The lightning found you.')
  }
}
