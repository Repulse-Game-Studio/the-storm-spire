// The eye's sweep (the attack the shelter rule applies to: "if the eye can't see you, its beam can't hit you"),
// and the 0:00 finale:
//  Prism Sweep (Tallow's flame sweep + Lighthouse's readable reversal): a ghost beam on the start angle with a
//    direction arrow, then a beam sweeps around the arena centre at ankle height across the fight tier, from the
//    tier's inner edge to its outer edge. Before a reversal it turns red, ticks and brakes to a stop, then runs back.
//    Jump it, or be out of the eye's sight.
//  finalSkyfall(): at 0:00 the sky goes white and the storm breaks on you, unblockable (fight.ts ends the run).
//    The Skyfall attack itself is a lightning storm of red circles: skyfall.ts.
import { Entity } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { moveSweepSparks, strikeFx, sweepSparks, sweepSparksOff } from './vfx'
import { flat, glowPlane, ribbon, tint } from './glow'
import { CENTER, PADS, TIER_Y, tierInnerR, tierOuterR } from '@shared/spire/layout'
import { after, clamp, hide, playerChest, playerFeet, rand, rgb, v3 } from './lib'
import { randomPointOnTier } from '@shared/spire/rules'
import { padUnderPlayer, surfaceAt } from './level'
import { eyePos } from './sentinel'
import { flash, popSkill, run, say } from './state'
import { sfx } from './sfx'
import { HUE } from './palette'
import { boltFx, eyeSeesPlayer, fightTier, phase, centrePoint, centrePolar, radialYaw, stormHooks, teleT } from './stormkit'
import { beamCrossed, reverseFactor } from '@shared/spire/stormrules'
import { T } from '@shared/spire/tuning'

// Orange = the Prism Sweep (palette.ts); it flashes white before it reverses. Every piece is a glow plane with the
// beam texture (glow.ts): the beam a ribbon that faces the camera, the ghost and the arrow flat on the floor.
const WHITE = rgb(1, 1, 1)
const LOOK = {
  ghost: { hue: HUE.sweep, a: 0.45, glow: 1.5 },
  beam: { hue: HUE.sweep, a: 1, glow: 3 },
  warn: { hue: WHITE, a: 1, glow: 3 },
  arrow: { hue: HUE.sweep, a: 0.8, glow: 2 }
}
const SKY = [0.12, 0.3, 0.5, 0.75] // the white sky's alpha steps
const look = (e: Entity, l: { hue: Color4; a: number; glow: number }) => tint(e, l.hue, l.a, l.glow)

// ---------------- Prism Sweep ----------------

type Beam = { e: Entity; arrow: Entity; deg: number }
const beams: Beam[] = []
const sweep = {
  state: 'off' as 'off' | 'warn' | 'on',
  t: 0,
  len: 0,
  dir: 1, // +1 = counter-clockwise seen from above (east → north)
  speed: 80,
  traveled: 0,
  count: 1,
  soundT: 0,
  tier: 0,
  rIn: 0,
  rOut: 20,
  nextReverse: 99,
  sinceReverse: 99,
  warned: false
}

// ---------------- The 0:00 finale's white sky ----------------

let sky: Entity
const skyfall = { skyKey: -1, skyGen: 0 }

export function setupBeams() {
  for (let i = 0; i < 2; i++) {
    beams.push({
      e: glowPlane('beam', LOOK.ghost.hue, { alpha: LOOK.ghost.a, glow: LOOK.ghost.glow }),
      arrow: glowPlane('beam', LOOK.arrow.hue, { alpha: LOOK.arrow.a, glow: LOOK.arrow.glow }),
      deg: 0
    })
  }
  sky = glowPlane('glow', WHITE, { alpha: SKY[0], glow: 3 })
}

export const sweepBusy = () => sweep.state !== 'off'
export const beamNames = () => (sweep.state !== 'off' ? `sweep:${sweep.state}${sweep.warned ? '(rev)' : ''}` : '')

export function resetBeams() {
  sweep.state = 'off'
  for (const b of beams) {
    hide(b.e)
    hide(b.arrow)
  }
  sweepSparksOff()
  skyfall.skyGen++
  if (sky) hide(sky)
  skyfall.skyKey = -1
}

// ---------------- Sweep ----------------

export function startSweep() {
  if (sweep.state !== 'off') return
  const P = phase()
  const tier = fightTier()
  sweep.state = 'warn'
  sweep.t = 0
  sweep.len = teleT(T.SWEEP_WARN)
  sweep.dir = Math.random() < 0.5 ? 1 : -1
  sweep.speed = P.sweepSpeed
  sweep.traveled = 0
  sweep.count = P.sweepBeams
  sweep.soundT = 0
  sweep.tier = tier
  sweep.rIn = tierInnerR(tier)
  sweep.rOut = tierOuterR(tier)
  sweep.nextReverse = rand(T.SWEEP_REVERSE_EVERY[0], T.SWEEP_REVERSE_EVERY[1])
  sweep.sinceReverse = 99
  sweep.warned = false
  // Start well behind you so you see it coming: ~SWEEP_LEAD_SECONDS of travel away.
  const p = centrePolar(playerFeet())
  const lead = clamp(sweep.speed * T.SWEEP_LEAD_SECONDS, T.SWEEP_LEAD_DEG[0], T.SWEEP_LEAD_DEG[1])
  for (let i = 0; i < 2; i++) {
    const b = beams[i]
    b.deg = p.deg - sweep.dir * lead + i * 180
    look(b.e, LOOK.ghost)
    if (i < sweep.count) placeBeam(b, true)
    else {
      hide(b.e)
      hide(b.arrow)
    }
  }
  sfx('warn')
  say(`The sweep comes ${sweep.dir > 0 ? 'counter-clockwise' : 'clockwise'}`, sweep.len + 1) // the cast bar carries the main line
}

/** Heading (0 = +Z, 90 = +X) of the radius at angle `deg` around the centre (0 = east, 90 = north). */
const radial = (deg: number) => 90 - deg

function placeBeam(b: Beam, warn: boolean) {
  const mid = (sweep.rIn + sweep.rOut) / 2
  const len = sweep.rOut - sweep.rIn
  const y = TIER_Y[sweep.tier]
  if (warn) {
    // The ghost lies on the floor where the beam will start; the arrow, a short bar ahead of it, blinks the way it
    // will travel.
    flat(b.e, centrePoint(b.deg, mid, y + 0.06), radial(b.deg), T.SWEEP_THICK * T.SWEEP_RIBBON_WIDTH, len)
    flat(b.arrow, centrePoint(b.deg + sweep.dir * 6, mid, y + 0.08), radial(b.deg + sweep.dir * 6), 1.2, len * 0.6)
  } else {
    const h = y + T.SWEEP_HEIGHT
    ribbon(b.e, centrePoint(b.deg, sweep.rIn, h), centrePoint(b.deg, sweep.rOut, h), T.SWEEP_THICK * T.SWEEP_RIBBON_WIDTH)
  }
}

function updateSweep(dt: number) {
  if (sweep.state === 'off') return
  sweep.t += dt
  if (sweep.state === 'warn') {
    const blink = Math.floor(sweep.t * 6) % 2 === 0
    const len = (sweep.rOut - sweep.rIn) * 0.6
    for (let i = 0; i < sweep.count; i++) {
      const b = beams[i]
      if (blink) flat(b.arrow, centrePoint(b.deg + sweep.dir * 6, (sweep.rIn + sweep.rOut) / 2, TIER_Y[sweep.tier] + 0.08), radial(b.deg + sweep.dir * 6), 1.2, len)
      else hide(b.arrow)
    }
    if (sweep.t >= sweep.len) {
      sweep.state = 'on'
      sweep.t = 0
      sweep.sinceReverse = 99
      const mid = (sweep.rIn + sweep.rOut) / 2
      for (let i = 0; i < sweep.count; i++) {
        const b = beams[i]
        look(b.e, LOOK.beam)
        hide(b.arrow)
        sweepSparks(i, centrePoint(b.deg, mid, TIER_Y[sweep.tier] + T.SWEEP_HEIGHT), radialYaw(b.deg), sweep.rOut - sweep.rIn)
      }
      sfx('sweep')
    }
    return
  }

  // Readable reversal (Lighthouse): red + tick + brake to a stop, flip, ramp back up.
  sweep.nextReverse -= dt
  sweep.sinceReverse += dt
  if (sweep.nextReverse <= T.SWEEP_REVERSE_WARN && !sweep.warned) {
    sweep.warned = true
    sfx('tick')
    for (let i = 0; i < sweep.count; i++) look(beams[i].e, LOOK.warn)
    say('The sweep is reversing!', 1.2)
  }
  const f0 = reverseFactor(sweep.nextReverse, sweep.sinceReverse, T.SWEEP_REVERSE_WARN, T.SWEEP_REVERSE_RAMP)
  if (sweep.nextReverse <= 0) {
    sweep.dir = -sweep.dir
    sweep.nextReverse = rand(T.SWEEP_REVERSE_EVERY[0], T.SWEEP_REVERSE_EVERY[1])
    sweep.sinceReverse = 0
    sweep.warned = false
    for (let i = 0; i < sweep.count; i++) look(beams[i].e, LOOK.beam)
  }

  sweep.soundT += dt
  if (sweep.soundT >= 2) {
    sweep.soundT = 0
    sfx('sweep')
  }
  const step = sweep.speed * dt * sweep.dir * f0
  const f = playerFeet()
  const p = centrePolar(f)
  const ty = TIER_Y[sweep.tier]
  const mid = (sweep.rIn + sweep.rOut) / 2
  for (let i = 0; i < sweep.count; i++) {
    const b = beams[i]
    const a0 = b.deg
    b.deg += step
    placeBeam(b, false)
    moveSweepSparks(i, centrePoint(b.deg, mid, ty + T.SWEEP_HEIGHT), radialYaw(b.deg))
    if (step === 0 || !beamCrossed(a0, b.deg, p.deg, sweep.dir)) continue
    if (p.r < sweep.rIn - T.SWEEP_RANGE_SLACK || p.r > sweep.rOut + T.SWEEP_RANGE_SLACK) continue
    // The beam runs on the fight tier: you must be over it (not on a lower tier, not falling through a gap).
    const ground = surfaceAt(f.x, f.z, f.y + 0.5)
    if (Math.abs(ground - ty) > T.SWEEP_TIER_EPS) continue
    const low = f.y - ground < T.SWEEP_CLEAR
    const seen = eyeSeesPlayer()
    if (low && seen) {
      stormHooks.hurt(T.SWEEP_DAMAGE, centrePoint(b.deg - sweep.dir * 8, p.r, ty), T.SWEEP_KNOCK, 'The prism sweep cut you down.')
    } else if (padUnderPlayer()?.tier === sweep.tier) {
      if (!low) run.stats.sweepsJumped++
      popSkill(low ? 'sheltered' : 'jumped')
    }
  }
  sweep.traveled += Math.abs(step)
  if (sweep.traveled >= T.SWEEP_ARC) {
    sweep.state = 'off'
    for (const b of beams) hide(b.e)
    sweepSparksOff()
  }
}

// ---------------- Skyfall ----------------

/** The white sky: a huge soft glow overhead, facing down (90 m: it must stay inside the 96 m scene or it's culled). */
function setSky(level: number) {
  const k = clamp(Math.floor(level), 0, SKY.length - 1)
  if (k === skyfall.skyKey) return
  skyfall.skyKey = k
  skyfall.skyGen++
  tint(sky, WHITE, SKY[k], 3)
  flat(sky, v3(CENTER.x, T.SKYFALL_SKY_Y, CENTER.z), 0, 90, 90, false)
}

function hideSkyLater(seconds: number) {
  const gen = ++skyfall.skyGen
  after(seconds, () => {
    if (skyfall.skyGen !== gen) return
    hide(sky)
    skyfall.skyKey = -1
  })
}

/** The finale's strike: the white sky, bolts across the tier and onto you (visuals only; fight.ts kills you). */
function finaleStrike() {
  const from = eyePos()
  setSky(SKY.length - 1)
  hideSkyLater(2)
  flash(Color4.create(1, 1, 1, 0.7))
  sfx('thunder')
  boltFx(v3(from.x, T.SKYFALL_SKY_Y, from.z), from, 0.8, 0.5, 4)
  const tier = fightTier()
  for (let i = 0; i < 4; i++) {
    const p = randomPointOnTier(PADS, tier, Math.random)
    boltFx(from, p, 0.35, 0.45, 3)
    strikeFx(p, true)
  }
  const chest = playerChest()
  boltFx(from, chest, 0.6, 1.2, 4, true)
  boltFx(v3(chest.x, T.SKYFALL_SKY_Y, chest.z), chest, 0.6, 1.2, 4, true)
}

/** 0:00 finale: an unblockable Skyfall (visuals only; the caller ends the run). Cancels any beam in flight. */
export function finalSkyfall() {
  resetBeams()
  finaleStrike()
}

export function updateBeams(dt: number) {
  updateSweep(dt)
}
