// The eye's beams, the two attacks the shelter rule applies to ("if the eye can't see you, its beams can't
// hit you"):
//  Prism Sweep (Tallow's flame sweep + Lighthouse's readable reversal): a ghost beam on the start angle with a
//    direction arrow, then a beam sweeps around the spire at ankle height across the fight tier, from the spire
//    wall to the tier's outer edge. Before a reversal it turns red, ticks and brakes to a stop, then runs back.
//    Jump it, or be out of the eye's sight.
//  Skyfall (Lighthouse shelter): the eye holds still and charges, the sky goes white and a whine rises, then it
//    strikes everything it can see. Get behind a shelter or the spire. finalSkyfall() is the 0:00 finale.
import { Entity, Transform } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { floatText, glintBurst, NUM } from './fx'
import { CENTER, PADS, SPIRE, TIER_Y, tierOuterR } from './layout'
import { after, box, clamp, hide, paint, playerChest, playerFeet, rand, rgb, v3 } from './lib'
import { randomPointOnTier } from './rules'
import { padUnderPlayer, surfaceAt } from './level'
import { eyePos } from './sentinel'
import { flash, run, say, setWarning } from './state'
import { sfx } from './sfx'
import { boltFx, eyeSeesPlayer, fightTier, hold, phase, radialYaw, spirePoint, spirePolar, stormHooks, teleT } from './stormkit'
import { beamCrossed, reverseFactor } from './stormrules'
import { T } from './tuning'

const COL = {
  ghost: rgb(0.75, 0.6, 1, 0.35),
  beam: rgb(0.85, 0.75, 1),
  warn: rgb(1, 0.25, 0.3),
  arrow: rgb(0.75, 0.6, 1, 0.6),
  sky: [rgb(1, 1, 1, 0.12), rgb(1, 1, 1, 0.3), rgb(1, 1, 1, 0.5), rgb(1, 1, 1, 0.75)]
}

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
  rIn: SPIRE.r,
  rOut: 20,
  nextReverse: 99,
  sinceReverse: 99,
  warned: false
}

// ---------------- Skyfall ----------------

let sky: Entity
const skyfall = { state: 'off' as 'off' | 'warn', t: 0, len: 0, whined: false, tick: 0, flashT: 0, skyKey: -1, skyGen: 0 }

export function setupBeams() {
  for (let i = 0; i < 2; i++) {
    beams.push({
      e: box(v3(0, -20, 0), v3(0, 0, 0), COL.ghost, { glow: true }),
      arrow: box(v3(0, -20, 0), v3(0, 0, 0), COL.arrow, { glow: true }),
      deg: 0
    })
  }
  sky = box(v3(0, -20, 0), v3(0, 0, 0), COL.sky[0], { glow: true, intensity: 3 })
}

export const sweepBusy = () => sweep.state !== 'off'
export const skyfallBusy = () => skyfall.state !== 'off'
export const beamNames = () =>
  [sweep.state !== 'off' ? `sweep:${sweep.state}${sweep.warned ? '(rev)' : ''}` : '', skyfall.state !== 'off' ? 'skyfall' : '']
    .filter((s) => s)
    .join(' ')

export function resetBeams() {
  sweep.state = 'off'
  for (const b of beams) {
    hide(b.e)
    hide(b.arrow)
  }
  skyfall.state = 'off'
  skyfall.skyGen++
  if (sky) hide(sky)
  skyfall.skyKey = -1
  hold('skyfall', false)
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
  sweep.rIn = SPIRE.r
  sweep.rOut = tierOuterR(tier)
  sweep.nextReverse = rand(T.SWEEP_REVERSE_EVERY[0], T.SWEEP_REVERSE_EVERY[1])
  sweep.sinceReverse = 99
  sweep.warned = false
  // Start well behind you so you see it coming: ~SWEEP_LEAD_SECONDS of travel away.
  const p = spirePolar(playerFeet())
  const lead = clamp(sweep.speed * T.SWEEP_LEAD_SECONDS, T.SWEEP_LEAD_DEG[0], T.SWEEP_LEAD_DEG[1])
  for (let i = 0; i < 2; i++) {
    const b = beams[i]
    b.deg = p.deg - sweep.dir * lead + i * 180
    paint(b.e, COL.ghost, true, 1)
    if (i < sweep.count) placeBeam(b, true)
    else {
      hide(b.e)
      hide(b.arrow)
    }
  }
  sfx('warn')
  const way = sweep.dir > 0 ? 'counter-clockwise' : 'clockwise'
  setWarning(sweep.count > 1 ? 'TWIN PRISM SWEEP' : 'PRISM SWEEP', `Coming ${way}: JUMP it, or get out of the eye's sight. It can reverse!`, sweep.len, 'red')
}

function placeBeam(b: Beam, warn: boolean) {
  const mid = (sweep.rIn + sweep.rOut) / 2
  const len = sweep.rOut - sweep.rIn
  const y = TIER_Y[sweep.tier]
  const t = Transform.getMutable(b.e)
  t.rotation = radialYaw(b.deg) // local +Z along the radius
  if (warn) {
    t.position = spirePoint(b.deg, mid, y + 0.06)
    t.scale = v3(T.SWEEP_THICK * 1.4, 0.08, len)
    // Arrow: a short bar ahead of the beam in its travel direction.
    const a = Transform.getMutable(b.arrow)
    a.position = spirePoint(b.deg + sweep.dir * 6, mid, y + 0.08)
    a.rotation = radialYaw(b.deg + sweep.dir * 6)
    a.scale = v3(0.6, 0.06, len * 0.6)
  } else {
    t.position = spirePoint(b.deg, mid, y + T.SWEEP_HEIGHT)
    t.scale = v3(T.SWEEP_THICK, T.SWEEP_THICK, len)
  }
}

function updateSweep(dt: number) {
  if (sweep.state === 'off') return
  sweep.t += dt
  if (sweep.state === 'warn') {
    const blink = Math.floor(sweep.t * 6) % 2 === 0
    const len = (sweep.rOut - sweep.rIn) * 0.6
    for (let i = 0; i < sweep.count; i++) Transform.getMutable(beams[i].arrow).scale = blink ? v3(0.6, 0.06, len) : v3(0, 0, 0)
    if (sweep.t >= sweep.len) {
      sweep.state = 'on'
      sweep.t = 0
      sweep.sinceReverse = 99
      for (let i = 0; i < sweep.count; i++) {
        paint(beams[i].e, COL.beam, true, 3)
        hide(beams[i].arrow)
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
    for (let i = 0; i < sweep.count; i++) paint(beams[i].e, COL.warn, true, 3)
    say('The sweep is reversing!', 1.2)
  }
  const f0 = reverseFactor(sweep.nextReverse, sweep.sinceReverse, T.SWEEP_REVERSE_WARN, T.SWEEP_REVERSE_RAMP)
  if (sweep.nextReverse <= 0) {
    sweep.dir = -sweep.dir
    sweep.nextReverse = rand(T.SWEEP_REVERSE_EVERY[0], T.SWEEP_REVERSE_EVERY[1])
    sweep.sinceReverse = 0
    sweep.warned = false
    for (let i = 0; i < sweep.count; i++) paint(beams[i].e, COL.beam, true, 3)
  }

  sweep.soundT += dt
  if (sweep.soundT >= 2) {
    sweep.soundT = 0
    sfx('sweep')
  }
  const step = sweep.speed * dt * sweep.dir * f0
  const f = playerFeet()
  const p = spirePolar(f)
  const ty = TIER_Y[sweep.tier]
  for (let i = 0; i < sweep.count; i++) {
    const b = beams[i]
    const a0 = b.deg
    b.deg += step
    placeBeam(b, false)
    if (i % 2 === 0 && Math.random() < 0.5) glintBurst(spirePoint(b.deg, rand(sweep.rIn, sweep.rOut), ty + 0.5), 1, 1)
    if (step === 0 || !beamCrossed(a0, b.deg, p.deg, sweep.dir)) continue
    if (p.r < sweep.rIn - T.SWEEP_RANGE_SLACK || p.r > sweep.rOut + T.SWEEP_RANGE_SLACK) continue
    // The beam runs on the fight tier: you must be over it (not on a lower tier, not falling through a gap).
    const ground = surfaceAt(f.x, f.z, f.y + 0.5)
    if (Math.abs(ground - ty) > T.SWEEP_TIER_EPS) continue
    const low = f.y - ground < T.SWEEP_CLEAR
    const seen = eyeSeesPlayer()
    if (low && seen) {
      stormHooks.hurt(T.SWEEP_DAMAGE, spirePoint(b.deg - sweep.dir * 8, p.r, ty), T.SWEEP_KNOCK, 'The prism sweep cut you down.')
    } else if (padUnderPlayer()?.tier === sweep.tier) {
      if (!low) run.stats.sweepsJumped++
      floatText(v3(f.x, f.y + 2.4, f.z), low ? 'SHELTERED' : 'JUMPED!', low ? NUM.parry : NUM.heal, 3.5)
    }
  }
  sweep.traveled += Math.abs(step)
  if (sweep.traveled >= T.SWEEP_ARC) {
    sweep.state = 'off'
    for (const b of beams) hide(b.e)
  }
}

// ---------------- Skyfall ----------------

function setSky(level: number) {
  const k = clamp(Math.floor(level), 0, COL.sky.length - 1)
  if (k === skyfall.skyKey) return
  skyfall.skyKey = k
  skyfall.skyGen++
  paint(sky, COL.sky[k], true, 3)
  const t = Transform.getMutable(sky)
  t.position = v3(CENTER.x, T.SKYFALL_SKY_Y, CENTER.z)
  t.scale = v3(63, 0.2, 63)
}

function hideSkyLater(seconds: number) {
  const gen = ++skyfall.skyGen
  after(seconds, () => {
    if (skyfall.skyGen !== gen) return
    hide(sky)
    skyfall.skyKey = -1
  })
}

export function startSkyfall() {
  if (skyfall.state !== 'off') return
  skyfall.state = 'warn'
  skyfall.t = 0
  skyfall.len = teleT(T.SKYFALL_WARN)
  skyfall.whined = false
  skyfall.tick = Math.ceil(skyfall.len) - 1
  skyfall.flashT = 0
  skyfall.skyKey = -1
  setSky(0)
  hold('skyfall', true)
  sfx('warn')
  setWarning('SKYFALL', "TAKE COVER: get out of the eye's sight (a shelter or the spire)", skyfall.len, 'red')
}

function updateSkyfall(dt: number) {
  if (skyfall.state === 'off') return
  skyfall.t += dt
  const left = skyfall.len - skyfall.t
  const k = Math.min(1, skyfall.t / skyfall.len)
  setSky(k * COL.sky.length)
  // Screen-edge glow, faster and brighter as it nears.
  skyfall.flashT -= dt
  if (skyfall.flashT <= 0) {
    skyfall.flashT = 0.6 - 0.35 * k
    flash(Color4.create(1, 1, 1, 0.12 + 0.3 * k))
  }
  // Rising whine (closest existing clip until Task 9 adds 'skyfall') and a tick per second.
  if (!skyfall.whined && left <= 1.4) {
    skyfall.whined = true
    sfx('charge')
  }
  if (left <= skyfall.tick && skyfall.tick > 0) {
    skyfall.tick--
    sfx('tick')
  }
  if (left > 0) return
  skyfall.state = 'off'
  hold('skyfall', false)
  strike(false)
}

/** The strike itself. `final` (0:00 finale) ignores shelter and does no damage itself (fight.ts kills you). */
function strike(final: boolean) {
  const from = eyePos()
  setSky(COL.sky.length - 1)
  hideSkyLater(final ? 2 : 0.5)
  flash(Color4.create(1, 1, 1, 0.7))
  sfx('slam')
  boltFx(v3(from.x, T.SKYFALL_SKY_Y, from.z), from, 0.8, 0.5, 4)
  const tier = fightTier()
  for (let i = 0; i < 4; i++) {
    const p = randomPointOnTier(PADS, tier, Math.random)
    boltFx(from, p, 0.35, 0.45, 3)
  }
  const chest = playerChest()
  if (final) {
    boltFx(from, chest, 0.6, 1.2, 4, true)
    boltFx(v3(chest.x, T.SKYFALL_SKY_Y, chest.z), chest, 0.6, 1.2, 4, true)
    return
  }
  if (eyeSeesPlayer()) {
    boltFx(from, chest, 0.5, 0.6, 4)
    stormHooks.hurt(T.SKYFALL_DAMAGE, from, T.SKYFALL_KNOCK, 'Skyfall: the eye saw you in the open.')
  } else {
    run.stats.skyfallsSheltered++
    floatText(v3(chest.x, chest.y + 1.6, chest.z), 'SHELTERED', NUM.parry, 4.5)
    say('Sheltered from the Skyfall!', 2)
  }
}

/** 0:00 finale: an unblockable Skyfall (visuals only; the caller ends the run). Cancels any beam in flight. */
export function finalSkyfall() {
  resetBeams()
  strike(true)
}

export function updateBeams(dt: number) {
  updateSweep(dt)
  updateSkyfall(dt)
}
