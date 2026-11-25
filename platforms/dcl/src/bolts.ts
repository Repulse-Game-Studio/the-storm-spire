// Forked bolts (ported from stormglass-sentinel/src/fight.ts: estimateVelocity, beginVolley, arm, release,
// drawBeam). The eye charges a red disc where your velocity will carry you (filling to white-hot), with an
// aim beam from the eye; forks land across your path, the trailing bolt where you stand now. Step off the disc
// or jump. The eye holds still from arm to release.
import { Entity, Transform } from '@dcl/sdk/ecs'
import { hideRune, runeFor, showRune, strikeFx } from './vfx'
import { SCENE_SIZE } from '@shared/spire/layout'
import { clamp, cylinder, hide, paint, playerFeet, rgb, v3, V3 } from './lib'
import { glowPlane, ribbon, tint } from './glow'
import { ABYSS_Y, leadPoint } from '@shared/spire/rules'
import { surfaceAt } from './level'
import { eyePos } from './sentinel'
import { run } from './state'
import { sfx } from './sfx'
import { alpha, HUE } from './palette'
import { boltFx, hold, phase, stormHooks } from './stormkit'
import { boltCharge, forkPoints } from '@shared/spire/stormrules'
import { T } from '@shared/spire/tuning'

// Red = lightning (palette.ts): the disc, its fill and the aim beam. It turns white-hot just before it lands.
const DISC = {
  outer: alpha(HUE.lightning, 0.3),
  hot: rgb(1, 0.95, 0.85, 0.6),
  inner: rgb(1, 0.3, 0.2, 0.65),
  beam: HUE.lightning // the aim beam: a glow ribbon (glow.ts), fading in as the disc fills
}

type Slot = {
  outer: Entity
  inner: Entity
  rune: Entity // the spinning rune circle over the disc (vfx.ts)
  active: boolean
  primary: boolean // the aimed strike (it carries the aim beam)
  t: number
  len: number
  target: V3
  hot: boolean
}
const slots: Slot[] = [] // 0 = aimed, 1-2 = forks, 3 = trailing
let beam: Entity

const samples: { t: number; x: number; z: number }[] = []

export function setupBolts() {
  for (let i = 0; i < 4; i++) {
    slots.push({
      outer: cylinder(v3(0, -20, 0), v3(0, 0, 0), DISC.outer),
      inner: cylinder(v3(0, -20, 0), v3(0, 0, 0), DISC.inner, { glow: true }),
      rune: runeFor(),
      active: false,
      primary: false,
      t: 0,
      len: 1,
      target: v3(0, 0, 0),
      hot: false
    })
  }
  beam = glowPlane('beam', DISC.beam, { alpha: 0.4, glow: 3 })
}

export const boltsBusy = () => slots.some((s) => s.active)

export function resetBolts() {
  for (const s of slots) {
    s.active = false
    hide(s.outer)
    hide(s.inner)
    hideRune(s.rune)
  }
  if (beam) hide(beam)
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

function arm(slot: Slot, px: number, pz: number, fromY: number, len: number, primary: boolean) {
  const m = T.STRIKE_SCENE_MARGIN // keep strike discs inside the scene (out-of-bounds entities are culled)
  const x = clamp(px, m, SCENE_SIZE - m)
  const z = clamp(pz, m, SCENE_SIZE - m)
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
  showRune(slot.rune, v3(x, y + 0.08, z), len, D)
}

/** How long the aimed disc charges if a volley started now (CHARGE_START → CHARGE_END over the fight). */
export function boltChargeLen() {
  const progress = 1 - run.timeLeft / T.FIGHT_SECONDS
  return boltCharge(progress, T.CHARGE_START, T.CHARGE_END, phase().chargeMul, T.CHARGE_MIN, T.TELEGRAPH_MIN)
}

/** Start a volley. `chargeLen` = the charge the cast planned for (so it lands exactly as the cast bar fills). */
export function startBolts(chargeLen = boltChargeLen()) {
  if (boltsBusy()) return
  const P = phase()
  const feet = playerFeet()
  const vel = estimateVelocity()
  const lead = leadPoint(feet, vel, chargeLen * T.LEAD_FACTOR, T.MAX_LEAD_SPEED)
  const fromY = feet.y + 1

  // 1. The aimed strike: where your velocity will carry you.
  arm(slots[0], lead.x, lead.z, fromY, chargeLen, true)
  // 2. Side forks across your path.
  forkPoints(lead.x, lead.z, vel, P.forks, T.FORK_SPREAD, Math.random).forEach((p, k) => {
    arm(slots[1 + k], p.x, p.z, fromY, chargeLen + T.FORK_STAGGER * (k + 1), false)
  })
  // 3. Trailing strike where you stand now (punishes doubling back), only with room to stop between.
  if (P.trailing && Math.hypot(feet.x - lead.x, feet.z - lead.z) >= T.TRAIL_MIN_GAP) {
    arm(slots[3], feet.x, feet.z, fromY, chargeLen + T.TRAIL_DELAY, false)
  }

  hold('bolts', true)
  sfx('charge')
  // The cast bar (storm.ts) carries the HUD line.
}

export function updateBolts(dt: number, clock: number) {
  const feet = playerFeet()
  samples.push({ t: clock, x: feet.x, z: feet.z })
  while (samples.length > 2 && clock - samples[0].t > T.VELOCITY_WINDOW) samples.shift()
  if (!boltsBusy()) return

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
  const [w0, w1] = T.AIM_BEAM_WIDTH
  tint(beam, DISC.beam, Math.round((0.4 + 0.5 * k) * 10) / 10) // a few alpha steps, not a material per frame
  ribbon(beam, from, to, w0 + (w1 - w0) * k)
}

function release(s: Slot) {
  s.active = false
  hide(s.outer)
  hide(s.inner)
  hideRune(s.rune)
  const from = eyePos()
  if (s.primary) hide(beam)

  boltFx(from, s.target, 0.3)
  strikeFx(s.target)
  sfx('thunder')
  const f = playerFeet()
  const horiz = Math.hypot(f.x - s.target.x, f.z - s.target.z)
  const above = f.y - s.target.y
  if (horiz <= T.STRIKE_RADIUS && above <= T.DODGE_HEIGHT && above >= -1.5 && !stormHooks.ground(s.target)) {
    stormHooks.hurt(T.BOLT_DAMAGE, s.target, T.BOLT_KNOCK, 'The lightning found you.')
  }
}
