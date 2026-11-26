// The boss fight's particle effects (native ParticleSystem, the FX_GAME_SET textures), built from the recipes in
// shared/src/spire/fx.ts and tried out in platforms/dcl-fxlab. Every emitter and decal is created once in
// setupVfx() and re-fired; attack files call the one-liners below. fx.ts keeps the small primitive bursts (the
// player's sparks, damage numbers) that these don't replace.
//
//   strikeFx(at, sky)          a lightning impact: starburst, sparks, dust, a ring on the floor (+ the bolt flash when
//                              it comes from the sky)
//   runeFor() / showRune()     a spinning rune circle on a strike telegraph disc
//   clapFx(at, tall)           sparks and dust off a Thunderclap origin
//   orbTrailFor(orb) / setOrbTrail()   the Storm Orb's comet trail
//   popFx(at, hue)             the gold parry pop (or a magenta orb burst)
//   followCore(pos)            keeps the charge and aura emitters on the Titan's chest core (sentinel.ts)
//   chargeFx(colour) / chargeFire() / chargeOff()   the core charge for every cast
//   auraHue(stage)             the storm aura's colour per phase
//   overloadFx(at, floorY)     the Overload flash, shard rain, smoke and floor ring
//   deathFx(at, floorY)        the multi-stage death, timed to the death clip
//   gustFx(dir, blowing) / gustFollow(at)   wind streaks around you while a gust warns or blows (null = off)
//   sweepSparks(i, mid, rot, len) / sweepSparksOff()   sparks shed along Prism Sweep beam i
// The shaped effects (bolts, beams, rings, the orb) are glow planes: glow.ts.
import { engine, Entity, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { FX_AURA_OFFSETS, FX_GAME_SET, FxName } from '@shared/spire/fx'
import { TITAN, TITAN_CLIPS } from '@shared/spire/look'
import { TITAN_GLB } from '@shared/spire/titanglb'
import { T } from '@shared/spire/tuning'
import { after, v3, V3 } from './lib'
import { HUE } from './palette'
import { decal, emitter, fire, FX_HUE, playDecal, setBox, setForce, setHue, setPlaying, setRate, stopDecal } from './particles'

const SET = FX_GAME_SET
const PARK = v3(0, -20, 0)
const s = TITAN.scale
/** The emitters on the core with an offset (model metres at TITAN.scale), moved as the Titan grows. */
const onCore: { e: Entity; y: number }[] = []
let lastGrow = 1

type Pool<X> = { list: X[]; next: number }
const pool = <X>(n: number, make: () => X): Pool<X> => ({ list: Array.from({ length: n }, make), next: 0 })
const take = <X>(p: Pool<X>): X => {
  const x = p.list[p.next]
  p.next = (p.next + 1) % p.list.length
  return x
}
const burstAll = (names: FxName[]) => names.map((n) => emitter(n, SET, PARK))

let strikes: Pool<{ fx: Entity[]; ring: Entity }>
let skyBolts: Pool<Entity>
let claps: Pool<Entity[]>
let pops: Pool<Entity[]>
let anchor: Entity
let charge: { inhale: Entity; crackle: Entity; flash: Entity; burst: Entity }
let aura: Entity[]
let overload: { fx: Entity[]; ring: Entity }
let death: { crackle: Entity; core: Entity; boom: Entity[]; ring: Entity }
let deathGen = 0
const runes: Entity[] = []
const trails: Entity[][] = []
let gust: Entity
const sweepFx: Entity[] = []

export function setupVfx() {
  strikes = pool(T.VFX_STRIKES, () => ({ fx: burstAll(['strikeFlare', 'strikeSparks', 'strikeDust']), ring: decal('strikeRing', SET, PARK) }))
  skyBolts = pool(T.VFX_SKY_BOLTS, () => emitter('strikeBolt', SET, PARK))
  claps = pool(2, () => burstAll(['clapSparks', 'clapDust']))
  pops = pool(3, () => burstAll(['parryFlare', 'parrySparks']))

  // Everything on the core rides one anchor that sentinel.ts moves (followCore); the model's scale isn't inherited.
  anchor = engine.addEntity()
  Transform.create(anchor, { position: Vector3.create(PARK.x, PARK.y, PARK.z), scale: Vector3.One(), rotation: Quaternion.Identity() })
  const on = (n: FxName, y = 0, playing?: boolean) => {
    const e = emitter(n, SET, v3(0, y * s, 0), { parent: anchor, playing })
    if (y !== 0) onCore.push({ e, y })
    return e
  }
  charge = { inhale: on('chargeInhale', 0, false), crackle: on('chargeCrackle', 0, false), flash: on('chargeFlash'), burst: on('chargeBurst') }
  aura = [on('auraMotes', FX_AURA_OFFSETS.motes), on('auraTwirl', FX_AURA_OFFSETS.twirl), on('auraArcs', FX_AURA_OFFSETS.arcs)]
  overload = { fx: burstAll(['overloadFlare', 'overloadShards', 'overloadSmoke']), ring: decal('overloadRing', SET, PARK) }
  death = {
    crackle: on('deathCrackle', 0, false),
    core: on('deathCore'),
    boom: burstAll(['deathFlare', 'deathBlast', 'deathSparks']),
    ring: decal('deathRing', SET, PARK)
  }
  gust = emitter('gustStreaks', SET, PARK, { playing: false })
  for (let i = 0; i < 2; i++) sweepFx.push(emitter('sweepSparks', SET, PARK, { playing: false }))
}

/** Back to a fresh fight: loops off, the aura on and calm, any death sequence cancelled. */
export function resetVfx() {
  if (!anchor) return
  deathGen++
  chargeOff()
  setPlaying(death.crackle, false)
  aura.forEach((e) => setPlaying(e, true))
  auraHue(0)
  for (const r of runes) stopDecal(r)
  for (const t of trails) t.forEach((e) => setPlaying(e, false))
  gustFx(null)
  sweepSparksOff()
}

// ---- Lightning ---------------------------------------------------------------------------------------------------

/** A lightning impact at `at` (the floor point). `sky`: it came straight down (Skyfall, the finale), so flash a bolt. */
export function strikeFx(at: V3, sky = false) {
  const slot = take(strikes)
  const [flare, sparks, dust] = slot.fx
  fire(flare, v3(at.x, at.y + 0.6, at.z))
  fire(sparks, v3(at.x, at.y + 0.1, at.z))
  fire(dust, v3(at.x, at.y + 0.4, at.z))
  playDecal(slot.ring, at)
  if (sky) fire(take(skyBolts), v3(at.x, at.y + 4.5, at.z))
}

/** A rune circle for one telegraph disc (call once per disc at setup). */
export function runeFor(): Entity {
  const r = decal('strikeRune', SET, PARK)
  runes.push(r)
  return r
}

/** Shows a rune circle over a strike disc for exactly `seconds` (the disc's charge), `size` metres across. */
export function showRune(r: Entity, at: V3, seconds: number, size: number, hue?: Color4) {
  playDecal(r, at, { seconds, size, hue })
}
export const hideRune = (r: Entity) => stopDecal(r)

// ---- Thunderclap, orb, parry ---------------------------------------------------------------------------------------

export function clapFx(at: V3, tall: boolean) {
  const [sparks, dust] = take(claps)
  setHue(sparks, tall ? HUE.tall : HUE.clap)
  fire(sparks, v3(at.x, at.y + 0.2, at.z))
  fire(dust, v3(at.x, at.y + 0.3, at.z))
}

/** The comet trail for one orb entity (call once per pooled orb). */
export function orbTrailFor(orb: Entity): Entity[] {
  const t = [emitter('orbTrail', SET, v3(0, 0, 0), { parent: orb, playing: false }), emitter('orbSparks', SET, v3(0, 0, 0), { parent: orb, playing: false })]
  trails.push(t)
  return t
}

/** Trail on (magenta, or gold once parried) or off. */
export function setOrbTrail(t: Entity[], on: boolean, hue: Color4 = HUE.orb) {
  for (const e of t) {
    if (on) setHue(e, hue)
    setPlaying(e, on)
  }
}

/** A flare and sparks: gold for a parry (default), magenta for an orb bursting. */
export function popFx(at: V3, hue: Color4 = HUE.you) {
  const p = take(pops)
  p.forEach((e) => (setHue(e, hue), fire(e, at)))
}

// ---- The core: charge and aura ------------------------------------------------------------------------------------

/**
 * Keep the core's emitters on the chest core at `pos`. `grow` is the Titan's size over TITAN.scale (it grows as it
 * climbs): the aura's offsets below the core grow with it, so the motes still rise from its funnel.
 */
export function followCore(pos: V3, grow = 1) {
  if (!anchor) return
  Transform.getMutable(anchor).position = Vector3.create(pos.x, pos.y, pos.z)
  if (grow === lastGrow) return
  lastGrow = grow
  for (const { e, y } of onCore) Transform.getMutable(e).position = Vector3.create(0, y * s * grow, 0)
}

/** A cast began: motes pulled into the core and crackle, in the attack's colour. */
export function chargeFx(color: Color4) {
  if (!anchor) return
  Object.values(charge).forEach((e) => setHue(e, color))
  setPlaying(charge.inhale, true)
  setPlaying(charge.crackle, true)
}

/** The cast fired: the pull stops and the core flashes. */
export function chargeFire() {
  if (!anchor) return
  chargeOff()
  fire(charge.flash)
  fire(charge.burst)
}

export function chargeOff() {
  if (!anchor) return
  setPlaying(charge.inhale, false)
  setPlaying(charge.crackle, false)
}

/** The aura follows the phase: pale storm blue, then the phase's seam colour, white-hot in the last. */
export function auraHue(stage: number) {
  if (!anchor) return
  const c = [FX_HUE.storm, HUE.shard, HUE.tall, FX_HUE.white][Math.min(3, stage)]
  aura.forEach((e) => setHue(e, c))
}

// ---- Overload and death -------------------------------------------------------------------------------------------

export function overloadFx(at: V3, floorY: number) {
  overload.fx.forEach((e) => fire(e, at))
  playDecal(overload.ring, v3(at.x, floorY, at.z))
}

/**
 * The death, timed to the death clip: crackle all over at once, the white core swells, and as the model shrinks
 * away (TITAN.deathShrinkSeconds before the clip ends) the blast goes off and the aura dies.
 */
export function deathFx(at: V3, floorY: number) {
  const gen = ++deathGen
  chargeOff()
  setPlaying(death.crackle, true)
  const blastAt = (TITAN_GLB.clips.death ?? TITAN_CLIPS.death.seconds) - TITAN.deathShrinkSeconds
  after(Math.max(0, blastAt - 1.2), () => gen === deathGen && fire(death.core))
  after(blastAt, () => {
    if (gen !== deathGen) return
    setPlaying(death.crackle, false)
    aura.forEach((e) => setPlaying(e, false))
    death.boom.forEach((e) => fire(e, at))
    playDecal(death.ring, v3(at.x, floorY, at.z))
  })
}

// ---- Gusts and the Prism Sweep -----------------------------------------------------------------------------------

/** Wind streaks blown along `dir` (unit, horizontal): sparse while the gust warns, dense while it blows. null = off. */
export function gustFx(dir: { x: number; z: number } | null, blowing = false) {
  if (!gust) return
  if (!dir) return setPlaying(gust, false)
  const F = T.GUST_STREAK_FORCE
  setForce(gust, v3(dir.x * F, 0, dir.z * F))
  setRate(gust, T.GUST_STREAK_RATE[blowing ? 1 : 0])
  setPlaying(gust, true)
}

/** Keeps the streak box on you, a little upwind so the streaks cross where you stand. */
export function gustFollow(at: V3, dir: { x: number; z: number }) {
  if (gust) Transform.getMutable(gust).position = Vector3.create(at.x - dir.x * 5, at.y + 2, at.z - dir.z * 5)
}

/** Sparks along sweep beam `i`: a box `len` long down the beam, at its middle, turned with it. */
export function sweepSparks(i: number, mid: V3, rotation: Quaternion, len: number) {
  const e = sweepFx[i]
  if (!e) return
  const t = Transform.getMutable(e)
  t.position = Vector3.create(mid.x, mid.y, mid.z)
  t.rotation = rotation
  setBox(e, v3(0.4, 0.4, len))
  setPlaying(e, true)
}

/** Moves the spark box with the beam (no shape rewrite). */
export function moveSweepSparks(i: number, mid: V3, rotation: Quaternion) {
  const e = sweepFx[i]
  if (!e) return
  const t = Transform.getMutable(e)
  t.position = Vector3.create(mid.x, mid.y, mid.z)
  t.rotation = rotation
}

export function sweepSparksOff() {
  for (const e of sweepFx) setPlaying(e, false)
}
