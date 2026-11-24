// Thunderclap (Bellroot ring shockwaves on Tallow's slam rings): the eye dives to 4 m above a pillar of light,
// then rings of light expand across the fight tier from that spot. Cyan = jump it, violet (tall) = double
// jump it. Patterns: single, double (two rings CLAP_GAP apart), cascade (CLAP_CASCADE spots 0.6 s apart),
// tall. Hits only count on the fight tier (padUnderPlayer()?.tier === fightTier). After a clap, runes appear.
import { Entity, Transform } from '@dcl/sdk/ecs'
import { floatText, glintBurst, NUM } from './fx'
import { CENTER, PADS, TIER_Y, tierOuterR } from './layout'
import { box, cylinder, hide, paint, playerFeet, rgb, v3, yaw } from './lib'
import { randomPointOnTier, ringPass } from './rules'
import { padUnderPlayer, spawnRunes } from './level'
import { diveEye } from './sentinel'
import { run, setWarning } from './state'
import { sfx } from './sfx'
import { sweepBusy, skyfallBusy } from './beams'
import { fightTier, phase, stormHooks, teleT } from './stormkit'
import { clapCentre } from './stormrules'
import { ClapPattern, T } from './tuning'

const COL = {
  low: rgb(0.45, 0.95, 1),
  tall: rgb(0.7, 0.4, 1),
  pillarLow: rgb(0.45, 0.95, 1, 0.45),
  pillarTall: rgb(0.7, 0.4, 1, 0.45)
}
const POOL = Math.min(4, Math.max(2, T.CLAP_CASCADE))

type Ring = {
  segs: Entity[]
  tall: boolean | null // colour currently painted (null = never)
  active: boolean
  fired: boolean
  r: number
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
    for (let k = 0; k < T.RING_SEGMENTS; k++) segs.push(box(v3(0, -20, 0), v3(0, 0, 0), COL.low, { glow: true, intensity: 2.5 }))
    rings.push({ segs, tall: false, active: false, fired: false, r: 0, maxR: 0, delay: 0, passed: false, cx: 0, cz: 0, clear: T.CLAP_CLEAR, pillar: 0 })
    pillars.push(cylinder(v3(0, -20, 0), v3(0, 0, 0), COL.pillarLow, { glow: true, intensity: 2 }))
  }
}

export const ringsBusy = () => clap.state !== 'off'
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
  diveEye(null)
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
    r.maxR = Math.min(T.CLAP_MAX_R, Math.hypot(s.x - CENTER.x, s.z - CENTER.z) + tierOuterR(tier))
    if (r.tall !== tall) {
      r.tall = tall
      for (const seg of r.segs) paint(seg, tall ? COL.tall : COL.low, true, 2.5)
    }
    clap.pillarsUsed = Math.max(clap.pillarsUsed, s.pillar + 1)
    const pl = Transform.getMutable(pillars[s.pillar])
    pl.position = v3(s.x, y + T.CLAP_DIVE_ABOVE, s.z)
    pl.scale = v3(0.8, T.CLAP_DIVE_ABOVE * 2, 0.8)
  })
  for (let i = 0; i < clap.pillarsUsed; i++) paint(pillars[i], tall ? COL.pillarTall : COL.pillarLow, true, 2)
  // No dive while a beam is out: moving the eye mid-sweep (or mid-Skyfall) would break the shelter you picked.
  if (!sweepBusy() && !skyfallBusy()) diveEye(v3(spots[0].x, y + T.CLAP_DIVE_ABOVE, spots[0].z))

  sfx('hiss')
  const sub =
    kind === 'tall' ? 'VIOLET ring: DOUBLE jump it as it reaches you'
    : kind === 'double' ? 'Two rings: jump each one as it reaches you'
    : kind === 'cascade' ? `${spots.length} rings from the pillars: jump each one`
    : 'Jump the ring as it reaches you'
  setWarning(tall ? 'TALL THUNDERCLAP' : 'THUNDERCLAP', sub, clap.len, tall ? 'gold' : 'cyan')
}

function placeRing(r: Ring) {
  const N = r.segs.length
  const h = r.clear * 0.75
  const y = TIER_Y[clap.tier] + h / 2
  const segLen = ((2 * Math.PI * r.r) / N) * 1.05
  for (let k = 0; k < N; k++) {
    const deg = (k / N) * 360
    const a = (deg * Math.PI) / 180
    const t = Transform.getMutable(r.segs[k])
    t.position = v3(r.cx + Math.cos(a) * r.r, y, r.cz + Math.sin(a) * r.r)
    t.rotation = yaw(-deg) // local +Z tangent
    t.scale = v3(0.35, h, segLen)
  }
}

function fire(r: Ring) {
  r.fired = true
  r.active = true
  r.r = T.CLAP_START_R
  hide(pillars[r.pillar])
  // A shared pillar (double) is shown again until its last ring fires.
  if (rings.some((o) => !o.fired && o.pillar === r.pillar)) {
    const pl = Transform.getMutable(pillars[r.pillar])
    pl.position = v3(r.cx, TIER_Y[clap.tier] + T.CLAP_DIVE_ABOVE, r.cz)
    pl.scale = v3(0.5, T.CLAP_DIVE_ABOVE * 2, 0.5)
  }
  glintBurst(v3(r.cx, TIER_Y[clap.tier] + 0.3, r.cz), 10, 4)
  sfx('slam')
  if (rings.every((o) => o.fired)) diveEye(null)
}

export function updateRings(dt: number, clock: number) {
  if (clap.state === 'off') return
  clap.t += dt
  if (clap.state === 'warn') {
    const s = 0.8 + 0.25 * Math.sin(clock * 10)
    for (let i = 0; i < clap.pillarsUsed; i++) {
      const t = Transform.getMutable(pillars[i])
      t.scale = v3(s, T.CLAP_DIVE_ABOVE * 2, s)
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
    r.r += T.CLAP_SPEED * dt
    if (r.r >= r.maxR) {
      hideRing(r)
      continue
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
      floatText(v3(f.x, f.y + 2.4, f.z), 'JUMPED!', NUM.heal, 3.5)
    }
  }
  if (!any) {
    clap.state = 'off'
    diveEye(null)
    if (run.flow === 'fight') spawnRunes(ft, T.CLAP_RUNES, T.RUNE_SECONDS)
  }
}
