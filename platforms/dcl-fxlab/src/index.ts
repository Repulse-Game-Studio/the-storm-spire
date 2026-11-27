// The Storm Spire FX lab: every boss-fight effect from shared/src/spire/fx.ts, built twice side by side so the two
// texture sets can be compared in the real client. LEFT row = `gen` (tools/make-fx.mjs draws them), RIGHT row =
// `kenney` (Kenney's CC0 packs, imported by the same tool). Walk up the aisle; every station loops on its own.
//
// Run: npm run fxlab -- --no-client --port 8001, then DCL_PORT=8001 npm run dcl:proton
// This scene never ships. The emitter/decal code it uses (platforms/dcl/src/particles.ts) is the game's.
import { Billboard, BillboardMode, EasingFunction, engine, Entity, MeshCollider, SkyboxTime, TextShape, Transform, Tween } from '@dcl/sdk/ecs'
import { Color3, Color4 } from '@dcl/sdk/math'
import { FX, FxName, FxSet, peakParticles } from '@shared/spire/fx'
import { box, cylinder, paint, place, rgb, sphere, v3, V3 } from '../../dcl/src/lib'
import { HUE } from '../../dcl/src/palette'
import { decal, emitter, fire, FX_HUE, playDecal, setHue, setPlaying } from '../../dcl/src/particles'

/** true: only the campfire station, in the lobby's afternoon light (no other emitters eating the particle budget). */
const HEARTH_ONLY = false

const COLUMNS: { set: FxSet; x: number; title: string }[] = [
  { set: 'gen', x: 20, title: 'make-fx (generated)' },
  { set: 'kenney', x: 44, title: 'Kenney CC0' }
]
const AISLE = 32
const ROW = (i: number) => 10 + i * 13

/** A floating billboard label (the lab only: the game has no text in the world). */
function label(text: string, pos: V3, size = 3, color = Color4.White()) {
  const e = engine.addEntity()
  place(e, pos, v3(1, 1, 1))
  TextShape.create(e, { text, fontSize: size, textColor: color, outlineWidth: 0.15, outlineColor: Color3.Black() })
  Billboard.create(e, { billboardMode: BillboardMode.BM_Y })
  return e
}

// ---- A tiny looping scheduler: each station is a list of (time, action) steps repeated every `period` seconds.
type Step = [number, () => void]
const loops: { period: number; steps: Step[]; t: number }[] = []
function every(period: number, steps: Step[]) {
  loops.push({ period, steps, t: -0.001 })
}
engine.addSystem((dt) => {
  for (const l of loops) {
    let before = l.t
    l.t += dt
    for (;;) {
      for (const [at, run] of l.steps) if (before < at && l.t >= at) run()
      if (l.t < l.period) break
      l.t -= l.period // wrapped: steps from 0 up to the leftover time run again
      before = -0.001
    }
  }
})

// ---- The room --------------------------------------------------------------------------------------------------
function room() {
  SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: HEARTH_ONLY ? 57600 : 79200 }) // the lobby's afternoon / the game's night
  const floor = box(v3(32, -0.05, 48), v3(64, 0.1, 96), rgb(0.09, 0.1, 0.14))
  MeshCollider.setBox(floor)
  box(v3(AISLE, 0.01, 48), v3(1.2, 0.02, 96), rgb(0.2, 0.24, 0.32)) // the aisle you walk up
  for (const c of COLUMNS) label(c.title, v3(c.x, 2.4, 3), 4, Color4.create(1, 0.9, 0.5, 1))
  label('Storm Spire FX lab · walk up the aisle', v3(AISLE, 3.6, 3), 3)
}

function station(i: number, title: string, note: string) {
  const z = ROW(i)
  label(`${i + 1} · ${title}`, v3(AISLE, 4.2, z), 3.2, Color4.create(1, 0.9, 0.5, 1))
  label(note, v3(AISLE, 3.2, z), 1.8, Color4.create(0.8, 0.85, 1, 1))
  for (const c of COLUMNS) {
    cylinder(v3(c.x, 0.02, z), v3(12, 0.04, 12), rgb(0.13, 0.15, 0.2))
    label(c.set, v3(c.x, 0.6, z - 6.5), 2, Color4.create(0.7, 0.75, 0.85, 1))
  }
  return z
}

const at = (x: number, y: number, z: number): V3 => v3(x, y, z)
const glowBall = (p: V3, size: number, c: Color4) => sphere(p, v3(size, size, size), c, { glow: true, intensity: 3 })

// ---- 1. Lightning strike: telegraph rune fills, then the bolt flash, starburst, sparks, dust and a ring -------------
function lightning(i: number) {
  const z = station(i, 'LIGHTNING STRIKE', 'bolts · forks · Skyfall: rune telegraph, bolt sheet, flare, sparks, dust, ring')
  for (const c of COLUMNS) {
    const p = at(c.x, 0, z)
    const rune = decal('strikeRune', c.set, p)
    const ring = decal('strikeRing', c.set, p)
    const bolt = emitter('strikeBolt', c.set, at(c.x, 4.5, z))
    const flare = emitter('strikeFlare', c.set, at(c.x, 0.6, z))
    const sparks = emitter('strikeSparks', c.set, at(c.x, 0.1, z))
    const dust = emitter('strikeDust', c.set, at(c.x, 0.4, z))
    every(3, [
      [0, () => playDecal(rune)],
      [1.2, () => [bolt, flare, sparks, dust].forEach((e) => fire(e))],
      [1.2, () => playDecal(ring)]
    ])
  }
}

// ---- 2. Core charge: motes pulled in + crackle in the attack's colour, then a flash. Cycles through the attacks. ----
function charge(i: number) {
  const z = station(i, 'CORE CHARGE (every cast)', 'motes pulled in (negative speed) + crackle sheet, then flash + sparks; colour cycles per attack')
  const hues = [HUE.lightning, HUE.orb, HUE.clap, HUE.sweep, HUE.shard, FX_HUE.white]
  let k = 0
  const cores: Entity[] = []
  const all: { inhale: Entity; crackle: Entity; flash: Entity; burst: Entity }[] = []
  for (const c of COLUMNS) {
    const p = at(c.x, 3, z)
    cores.push(glowBall(p, 0.9, hues[0]))
    all.push({
      inhale: emitter('chargeInhale', c.set, p, { playing: false }),
      crackle: emitter('chargeCrackle', c.set, p, { playing: false }),
      flash: emitter('chargeFlash', c.set, p),
      burst: emitter('chargeBurst', c.set, p)
    })
  }
  every(3.6, [
    [
      0,
      () => {
        const h = hues[k++ % hues.length]
        cores.forEach((e) => paint(e, h, true, 3))
        for (const a of all) {
          Object.values(a).forEach((e) => setHue(e, h))
          setPlaying(a.inhale, true)
          setPlaying(a.crackle, true)
        }
      }
    ],
    [
      1.8,
      () => {
        for (const a of all) {
          setPlaying(a.inhale, false)
          setPlaying(a.crackle, false)
          fire(a.flash)
          fire(a.burst)
        }
      }
    ]
  ])
}

// ---- 3. Storm aura: always on around a Titan stand-in ------------------------------------------------------------
function aura(i: number) {
  const z = station(i, 'STORM AURA (always on)', 'motes rising in world space, a slow twirl, the odd arc (crackle sheet)')
  for (const c of COLUMNS) {
    cylinder(at(c.x, 2.5, z), v3(1.6, 5, 1.6), rgb(0.18, 0.2, 0.28))
    glowBall(at(c.x, 3.4, z), 1, FX_HUE.storm)
    emitter('auraMotes', c.set, at(c.x, 0.2, z))
    emitter('auraTwirl', c.set, at(c.x, 3.4, z))
    emitter('auraArcs', c.set, at(c.x, 3.4, z))
  }
}

// ---- 4. Thunderclap: the cyan ring you jump, sparks and dust off the origin ---------------------------------------
function clap(i: number) {
  const z = station(i, 'THUNDERCLAP', 'ring decal grows to 18 m, sparks + dust kicked out from the origin')
  for (const c of COLUMNS) {
    const p = at(c.x, 0, z)
    const ring = decal('clapRing', c.set, p)
    const sparks = emitter('clapSparks', c.set, at(c.x, 0.2, z))
    const dust = emitter('clapDust', c.set, at(c.x, 0.3, z))
    every(2.6, [[0, () => (playDecal(ring), fire(sparks), fire(dust))]])
  }
}

// ---- 5. Storm Orb: a magenta orb with a comet trail, a gold parry pop at each end ---------------------------------
function orb(i: number) {
  const z = station(i, 'STORM ORB + PARRY', 'world-space trail behind a moving orb; gold flare + sparks when parried')
  for (const c of COLUMNS) {
    const a = at(c.x, 2, z - 4.5)
    const b = at(c.x, 2, z + 4.5)
    const ball = glowBall(a, 0.7, HUE.orb)
    emitter('orbTrail', c.set, at(0, 0, 0), { parent: ball })
    emitter('orbSparks', c.set, at(0, 0, 0), { parent: ball })
    const flare = emitter('parryFlare', c.set, a)
    const sparks = emitter('parrySparks', c.set, a)
    const go = (from: V3, to: V3) => () => Tween.setMove(ball, from, to, 1500, EasingFunction.EF_EASEINQUAD)
    every(3.6, [
      [0, go(a, b)],
      [1.5, () => (fire(flare, b), fire(sparks, b))],
      [1.8, go(b, a)],
      [3.3, () => (fire(flare, a), fire(sparks, a))]
    ])
  }
}

// ---- 6. Overload: the boss staggers, glass breaks ----------------------------------------------------------------
function overload(i: number) {
  const z = station(i, 'OVERLOAD', 'huge flare, glass shards raining (gravity), smoke, floor ring')
  for (const c of COLUMNS) {
    const p = at(c.x, 3, z)
    const core = glowBall(p, 1.2, HUE.shard)
    const fx = (['overloadFlare', 'overloadShards', 'overloadSmoke'] as FxName[]).map((n) => emitter(n, c.set, p))
    const ring = decal('overloadRing', c.set, at(c.x, 0, z))
    every(4, [
      [0, () => (fx.forEach((e) => fire(e)), playDecal(ring), (Transform.getMutable(core).scale = v3(0.5, 0.5, 0.5)))],
      [2.5, () => (Transform.getMutable(core).scale = v3(1.2, 1.2, 1.2))]
    ])
  }
}

// ---- 7. Death: crackle all over, a growing white core, then the blast ---------------------------------------------
function death(i: number) {
  const z = station(i, 'DEATH (multi-stage)', 'crackle all over → growing white core → flare, blast puffs, sparks, ring')
  for (const c of COLUMNS) {
    const p = at(c.x, 3, z)
    const core = glowBall(p, 1.4, FX_HUE.storm)
    const crackle = emitter('deathCrackle', c.set, p, { playing: false })
    const grow = emitter('deathCore', c.set, p)
    const boom = (['deathFlare', 'deathBlast', 'deathSparks'] as FxName[]).map((n) => emitter(n, c.set, p))
    const ring = decal('deathRing', c.set, at(c.x, 0, z))
    every(6, [
      [0, () => ((Transform.getMutable(core).scale = v3(1.4, 1.4, 1.4)), setPlaying(crackle, true))],
      [1.6, () => fire(grow)],
      [
        2.8,
        () => {
          setPlaying(crackle, false)
          Transform.getMutable(core).scale = v3(0, 0, 0)
          boom.forEach((e) => fire(e))
          playDecal(ring)
        }
      ]
    ])
  }
}

// ---- 8. The Hearth Ring campfire (base camp, lobby only): embers and smoke over a fire-pit stand-in -------------
// The game's flames are a model (campfire_flame), not particles: see fx.ts.
function hearth(i: number) {
  const z = station(i, 'HEARTH CAMPFIRE', 'embers + smoke (the flames are a model in the game)')
  for (const c of COLUMNS) {
    cylinder(at(c.x, 0.15, z), v3(1.8, 0.3, 1.8), rgb(0.35, 0.33, 0.3))
    emitter('hearthEmbers', c.set, at(c.x, 0.5, z))
    emitter('hearthSmoke', c.set, at(c.x, 1.2, z))
    const flare = emitter('hearthFlare', c.set, at(c.x, 0.6, z))
    every(3, [[0, () => fire(flare)]])
  }
}

export function main() {
  room()
  if (HEARTH_ONLY) hearth(0)
  else [lightning, charge, aura, clap, orb, overload, death, hearth].forEach((f, i) => f(i))
  const peak = (Object.keys(FX) as FxName[]).reduce((s, n) => s + peakParticles(FX[n]), 0) * COLUMNS.length
  console.log(`[fxlab] ${COLUMNS.length} sets x ${Object.keys(FX).length} emitters; peak particles if everything fired at once: ${peak}`)
}
