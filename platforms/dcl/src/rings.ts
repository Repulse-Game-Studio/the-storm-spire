// Thunderclap (Bellroot ring shockwaves on Tallow's slam rings): a pillar of light marks a spot on the fight tier
// (the eye stays at the centre), then rings of light expand across the tier from that spot, rest at their widest and
// come back to it: every ring crosses you twice, out and back. Cyan = jump it, violet (tall) = double jump it. Patterns: single, double (two rings CLAP_GAP apart), cascade (CLAP_CASCADE spots 0.6 s apart),
// tall. Hits only count on the fight tier (padUnderPlayer()?.tier === fightTier). After a clap, runes appear.
// The rings and pillars are glow planes with the beam texture (glow.ts): each ring segment is a ribbon along the
// ring that turns to face the camera, so it reads as a wall of light from the side and a band from above.
import { Entity, Transform } from '@dcl/sdk/ecs'
import { clapFx } from './vfx'
import { CENTER, PADS, TIER_Y, tierOuterR } from '@shared/spire/layout'
import { hide, playerFeet, v3 } from './lib'
import { cameraPos, glowPlane, ribbon, tint } from './glow'
import { randomPointOnTier, ringPass } from '@shared/spire/rules'
import { padUnderPlayer, spawnRunes } from './level'
import { popSkill, run } from './state'
import { sfx } from './sfx'
import { HUE } from './palette'
import { fightTier, phase, stormHooks, teleT } from './stormkit'
import { clapCentre, clapRing } from '@shared/spire/stormrules'
import { ClapPattern, T } from '@shared/spire/tuning'

// Cyan = jump, violet = double jump (palette.ts).
const COL = { low: HUE.clap, tall: HUE.tall }
const PILLAR_ALPHA = 0.6
const PILLAR_WIDTH = 2.4 // the pillar plane's width per metre of the old pillar's diameter
const POOL = Math.min(4, Math.max(2, T.CLAP_CASCADE))

type Ring = {
  segs: Entity[]
  tall: boolean | null // colour currently painted (null = never)
  active: boolean
  fired: boolean
  r: number
  age: number // seconds since it fired (stormrules.clapRing turns it into a radius and a leg)
  back: boolean // on its way back (a fresh crossing: `passed` was cleared at the turn)
  maxR: number
  delay: number
  passed: boolean
  cx: number
  cz: number
  clear: number
  pillar: number
}
const rings: Ring[] = []
const pillars: Entity[] = []
const clap = { state: 'off' as 'off' | 'warn' | 'on', t: 0, len: 0, tier: 0, tall: false, pulseT: 0, pillarsUsed: 0 }

export function setupRings() {
  for (let i = 0; i < POOL; i++) {
    const segs: Entity[] = []
    for (let k = 0; k < T.RING_SEGMENTS; k++) segs.push(glowPlane('beam', COL.low, { glow: 2.5 }))
    rings.push({ segs, tall: false, active: false, fired: false, r: 0, age: 0, back: false, maxR: 0, delay: 0, passed: false, cx: 0, cz: 0, clear: T.CLAP_CLEAR, pillar: 0 })
    pillars.push(glowPlane('beam', COL.low, { alpha: PILLAR_ALPHA, glow: 2, billboard: 'y' }))
  }
}

/** Rings are out (or about to be): no second clap until they're back. */
export const ringsBusy = () => clap.state !== 'off'
/** The clap is still telegraphing or has rings left to fire. Once every ring is out the boss moves on (they come back on their own). */
export const ringsPending = () => clap.state === 'warn' || (clap.state === 'on' && rings.some((r) => !r.fired))
export const clapName = () => (clap.state === 'off' ? '' : `clap${clap.tall ? '(tall)' : ''}:${clap.state}`)

function hideRing(r: Ring) {
  r.active = false
  for (const s of r.segs) hide(s)
}

export function resetRings() {
  clap.state = 'off'
  for (const r of rings) {
    hideRing(r)
    r.fired = false
  }
  for (const p of pillars) hide(p)
}

/** Start a clap; `pattern` defaults to a random one of this phase's patterns (debug: force 'tall'). */
export function startClap(pattern?: ClapPattern) {
  if (clap.state !== 'off') return
  const P = phase()
  const kind: ClapPattern = pattern ?? P.claps[Math.floor(Math.random() * P.claps.length)] ?? 'single'
  const tier = fightTier()
  const y = TIER_Y[tier]
  const feet = playerFeet()
  const tall = kind === 'tall'
  const clear = tall ? T.CLAP_TALL_CLEAR : T.CLAP_CLEAR

  // Centres and delays (after the telegraph) per pattern.
  const spots: { x: number; z: number; delay: number; pillar: number }[] = []
  if (kind === 'cascade') {
    const n = Math.min(POOL, T.CLAP_CASCADE)
    for (let i = 0; i < n; i++) {
      const p = randomPointOnTier(PADS, tier, Math.random)
      spots.push({ x: p.x, z: p.z, delay: i * T.CLAP_CASCADE_STEP, pillar: i })
    }
  } else {
    const c = clapCentre(feet, CENTER, T.CLAP_CENTRE_DIST)
    spots.push({ x: c.x, z: c.z, delay: 0, pillar: 0 })
    if (kind === 'double') spots.push({ x: c.x, z: c.z, delay: T.CLAP_GAP, pillar: 0 })
  }

  clap.state = 'warn'
  clap.t = 0
  clap.len = teleT(T.CLAP_WARN)
  clap.tier = tier
  clap.tall = tall
  clap.pulseT = 0
  clap.pillarsUsed = 0
  rings.forEach((r, i) => {
    hideRing(r)
    r.fired = true // unused rings count as already fired
    const s = spots[i]
    if (!s) return
    r.fired = false
    r.cx = s.x
    r.cz = s.z
    r.delay = s.delay
    r.clear = clear
    r.pillar = s.pillar
    r.passed = false
    r.r = T.CLAP_START_R
    r.age = 0
    r.back = false
    r.maxR = Math.min(T.CLAP_MAX_R, Math.hypot(s.x - CENTER.x, s.z - CENTER.z) + tierOuterR(tier))
    if (r.tall !== tall) {
      r.tall = tall
      for (const seg of r.segs) tint(seg, tall ? COL.tall : COL.low)
    }
    clap.pillarsUsed = Math.max(clap.pillarsUsed, s.pillar + 1)
    const pl = Transform.getMutable(pillars[s.pillar])
    pl.position = v3(s.x, y + T.CLAP_PILLAR_HEIGHT / 2, s.z)
    pl.scale = v3(0.8 * PILLAR_WIDTH, T.CLAP_PILLAR_HEIGHT, 1)
  })
  for (let i = 0; i < clap.pillarsUsed; i++) tint(pillars[i], tall ? COL.tall : COL.low)

  sfx('hiss') // the cast bar (storm.ts) carries the HUD line
}

function placeRing(r: Ring) {
  const N = r.segs.length
  const h = r.clear * 0.75 // the wall's height (the old boxes): the ribbon is CLAP_RIBBON_WIDTH times wider
  const y = TIER_Y[clap.tier] + h / 2
  const w = h * T.CLAP_RIBBON_WIDTH
  const eye = cameraPos()
  const over = 0.03 // each segment reaches a little past its neighbours' ends, so the ring has no seams
  const at = (k: number) => {
    const a = (k / N) * Math.PI * 2
    return v3(r.cx + Math.cos(a) * r.r, y, r.cz + Math.sin(a) * r.r)
  }
  for (let k = 0; k < N; k++) ribbon(r.segs[k], at(k - over), at(k + 1 + over), w, eye)
}

function fire(r: Ring) {
  r.fired = true
  r.active = true
  r.r = T.CLAP_START_R
  r.age = 0
  r.back = false
  hide(pillars[r.pillar])
  // A shared pillar (double) is shown again until its last ring fires.
  if (rings.some((o) => !o.fired && o.pillar === r.pillar)) {
    const pl = Transform.getMutable(pillars[r.pillar])
    pl.position = v3(r.cx, TIER_Y[clap.tier] + T.CLAP_PILLAR_HEIGHT / 2, r.cz)
    pl.scale = v3(0.5 * PILLAR_WIDTH, T.CLAP_PILLAR_HEIGHT, 1)
  }
  clapFx(v3(r.cx, TIER_Y[clap.tier], r.cz), r.tall === true)
  sfx('clap')
}

export function updateRings(dt: number, clock: number) {
  if (clap.state === 'off') return
  clap.t += dt
  if (clap.state === 'warn') {
    const s = 0.8 + 0.25 * Math.sin(clock * 10)
    for (let i = 0; i < clap.pillarsUsed; i++) {
      const t = Transform.getMutable(pillars[i])
      t.scale = v3(s * PILLAR_WIDTH, T.CLAP_PILLAR_HEIGHT, 1)
    }
    if (clap.t < clap.len) return
    clap.state = 'on'
    clap.t = 0
    for (const r of rings) if (!r.fired && r.delay <= 0) fire(r)
    return
  }

  const ft = clap.tier
  const f = playerFeet()
  let any = false
  for (const r of rings) {
    if (!r.fired) {
      any = true
      r.delay -= dt
      if (r.delay <= 0) fire(r)
      continue
    }
    if (!r.active) continue
    const r0 = r.r
    r.age += dt
    const s = clapRing(r.age, T.CLAP_START_R, r.maxR, T.CLAP_SPEED, T.CLAP_HOLD, T.CLAP_RETURN_SPEED)
    r.r = s.r
    if (s.leg === 'done') {
      hideRing(r)
      continue
    }
    if (s.leg === 'back' && !r.back) {
      r.back = true
      r.passed = false // the way back is a second crossing: jump it again
    }
    any = true
    placeRing(r)
    if (r.passed) continue
    const res = ringPass(r0, r.r, r.cx, r.cz, f, TIER_Y[ft], T.CLAP_HALF_WIDTH, r.clear)
    if (res === 'none' || padUnderPlayer()?.tier !== ft) continue
    r.passed = true
    if (res === 'hit') {
      stormHooks.hurt(T.CLAP_DAMAGE, v3(r.cx, TIER_Y[ft], r.cz), T.CLAP_KNOCK, r.tall ? 'The tall thunderclap needed a double jump.' : 'A thunderclap bowled you over.')
    } else {
      run.stats.ringsJumped++
      popSkill('jumped')
    }
  }
  if (!any) {
    clap.state = 'off'
    if (run.flow === 'fight') spawnRunes(ft, T.CLAP_RUNES, T.RUNE_SECONDS)
  }
}
