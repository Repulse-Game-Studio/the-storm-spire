// Skyfall: a lightning storm. Red circles rain across the fight tier, a few right around you (the first under your
// feet); each fills, turns white-hot, and lightning strikes it from the sky. They land in a quick ripple outward
// from you (SKYFALL_CHARGE for the first, SKYFALL_RIPPLE more for the last). Step out of every circle; there's
// always ground between them (rules.skyfallPoints keeps them SKYFALL_GAP apart). No shelter needed or helped.
// The 0:00 finale is a different thing: beams.ts finalSkyfall (the white sky, unblockable).
import { Entity, Transform } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { hideRune, runeFor, showRune, strikeFx } from './vfx'
import { PADS } from '@shared/spire/layout'
import { skyfallPoints } from '@shared/spire/rules'
import { T } from '@shared/spire/tuning'
import { cylinder, hide, paint, playerFeet, rgb, v3, V3 } from './lib'
import { padUnderPlayer } from './level'
import { alpha, HUE } from './palette'
import { sfx } from './sfx'
import { flash, run } from './state'
import { boltFx, fightTier, hold, stormHooks, teleT } from './stormkit'

// Red = lightning (palette.ts), the same discs as the aimed bolts.
const DISC = { outer: alpha(HUE.lightning, 0.3), inner: rgb(1, 0.3, 0.2, 0.65), hot: rgb(1, 0.95, 0.85, 0.6) }
const BOLT_FROM = 30 // the strike comes down from this far above the circle
const THUNDER_EVERY = 3 // play the thunder clip on every Nth strike (they land close together)

type Circle = { outer: Entity; inner: Entity; rune: Entity; active: boolean; t: number; len: number; hot: boolean; at: V3 }
const circles: Circle[] = []
let hitThisStorm = false
let struck = 0

export function setupSkyfall() {
  for (let i = 0; i < T.SKYFALL_STRIKES; i++) {
    circles.push({
      outer: cylinder(v3(0, -20, 0), v3(0, 0, 0), DISC.outer),
      inner: cylinder(v3(0, -20, 0), v3(0, 0, 0), DISC.inner, { glow: true }),
      rune: runeFor(),
      active: false,
      t: 0,
      len: 1,
      hot: false,
      at: v3(0, 0, 0)
    })
  }
}

export const skyfallBusy = () => circles.some((c) => c.active)

/** The first circle's charge (the cast plan times the bar to it): SKYFALL_CHARGE × the phase's chargeMul. */
export const skyfallCharge = () => teleT(T.SKYFALL_CHARGE)

export function resetSkyfall() {
  for (const c of circles) {
    c.active = false
    hide(c.outer)
    hide(c.inner)
    hideRune(c.rune)
  }
  hold('skyfall', false)
}

export function startSkyfall(chargeLen = skyfallCharge()) {
  if (skyfallBusy()) return
  const tier = fightTier()
  const f = playerFeet()
  // Only aim at your feet if you're actually standing on the fight tier.
  const onTier = padUnderPlayer()?.tier === tier
  const pts = skyfallPoints(PADS, tier, onTier ? f : null, Math.random, {
    count: T.SKYFALL_STRIKES,
    near: T.SKYFALL_NEAR,
    nearR: T.SKYFALL_NEAR_R,
    gap: T.SKYFALL_GAP
  })
  const D = T.STRIKE_RADIUS * 2
  pts.forEach((p, i) => {
    const c = circles[i]
    if (!c) return
    c.active = true
    c.t = 0
    c.len = chargeLen + (pts.length > 1 ? (T.SKYFALL_RIPPLE * i) / (pts.length - 1) : 0)
    c.hot = false
    c.at = v3(p.x, p.y, p.z)
    paint(c.outer, DISC.outer)
    const o = Transform.getMutable(c.outer)
    o.position = v3(p.x, p.y + 0.04, p.z)
    o.scale = v3(D, 0.04, D)
    const n = Transform.getMutable(c.inner)
    n.position = v3(p.x, p.y + 0.07, p.z)
    n.scale = v3(0, 0, 0)
    showRune(c.rune, v3(p.x, p.y + 0.08, p.z), c.len, D)
  })
  hitThisStorm = false
  struck = 0
  hold('skyfall', true)
  sfx('warn')
}

export function updateSkyfall(dt: number) {
  if (!skyfallBusy()) return
  const D = T.STRIKE_RADIUS * 2
  for (const c of circles) {
    if (!c.active) continue
    c.t += dt
    const k = Math.min(1, c.t / c.len)
    Transform.getMutable(c.inner).scale = v3(D * k, 0.06, D * k)
    if (!c.hot && c.len - c.t <= T.TELEGRAPH_FLASH) {
      c.hot = true
      paint(c.outer, DISC.hot, true, 2)
    }
    if (c.t >= c.len) strike(c)
  }
  if (!skyfallBusy()) {
    hold('skyfall', false)
    if (!hitThisStorm) run.stats.skyfallsDodged++
  }
}

function strike(c: Circle) {
  c.active = false
  hide(c.outer)
  hide(c.inner)
  hideRune(c.rune)
  boltFx(v3(c.at.x, c.at.y + BOLT_FROM, c.at.z), c.at, 0.35, 0.4, 4)
  strikeFx(c.at, true)
  if (struck++ % THUNDER_EVERY === 0) {
    sfx('thunder')
    flash(Color4.create(1, 1, 1, 0.18))
  }
  const f = playerFeet()
  const above = f.y - c.at.y
  if (Math.hypot(f.x - c.at.x, f.z - c.at.z) <= T.STRIKE_RADIUS && above <= T.DODGE_HEIGHT && above >= -1.5 && !stormHooks.ground(c.at)) {
    hitThisStorm = true
    stormHooks.hurt(T.SKYFALL_DAMAGE, c.at, T.SKYFALL_KNOCK, 'Skyfall: a red circle struck you.')
  }
}
