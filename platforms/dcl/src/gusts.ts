// Storm gusts (ported from stormglass-sentinel/src/hazards.ts): every phase.gustEvery seconds (± jitter) a
// telegraphed sideways wind: a HUD line with the bearing it comes from, wind streaks (vfx.ts gustFx), then
// Physics.applyForceToPlayerForDuration × tuning.push. Can push you off a narrow bridge, or carry a glide.
// Gusts are a timer, not a bag move, so attackBusy() ignores them. None during an Overload or a Skyfall, and none
// start before you reach the fight tier.
import { engine, Entity, Physics } from '@dcl/sdk/ecs'
import { place, playerFeet, rand, tuning, v3 } from './lib'
import { gustFollow, gustFx } from './vfx'
import { eye } from './sentinel'
import { run, say, warnFor, warning } from './state'
import { sfx } from './sfx'
import { casting, phase } from './stormkit'
import { gustBearing } from '@shared/spire/stormrules'
import { T } from '@shared/spire/tuning'

const gust = {
  state: 'idle' as 'idle' | 'warn' | 'blow',
  t: 0,
  dir: { x: 1, z: 0 },
  from: 'W',
  clock: -1, // seconds until the next gust warning (-1 = not scheduled for this phase yet)
  stage: -1
}
let src: Entity

export function setupGusts() {
  src = engine.addEntity()
  place(src, v3(0, -20, 0), v3(1, 1, 1))
}

export const gustName = () => (gust.state === 'idle' ? '' : `gust:${gust.state}(${gust.from})`)

export function resetGusts() {
  if (src) Physics.removeForceFromPlayer(src)
  gust.state = 'idle'
  gust.t = 0
  gust.clock = -1
  gust.stage = -1
  gustFx(null)
}

/** Debug: start a gust now (if none is running). */
export function forceGust() {
  if (gust.state === 'idle') startGust()
}

function startGust() {
  const b = gustBearing(Math.floor(Math.random() * 8))
  gust.state = 'warn'
  gust.t = 0
  gust.dir = { x: b.x, z: b.z }
  gust.from = b.from
  gustFx(gust.dir, false)
  sfx('gust')
  const text = `GUST from the ${b.from}`
  // Don't stomp on the cast bar or another countdown line: fall back to the status line.
  if (warning.t > 0 || casting()) say(`${text} in ${T.GUST_WARN.toFixed(0)}: brace or move inward`, T.GUST_WARN)
  else warnFor('gust', text, 'Brace: move inward, away from the edge', T.GUST_WARN, 'orange')
}

const jitter = (s: number) => s * rand(1 - T.GUST_JITTER, 1 + T.GUST_JITTER)

/** Fight time. `skyfall` = a Skyfall is charging, `ready` = you reached the fight tier (no gust starts otherwise). */
export function updateGusts(dt: number, skyfall: boolean, ready: boolean) {
  const every = phase().gustEvery
  if (gust.stage !== run.stage) {
    gust.stage = run.stage
    gust.clock = -1 // a new phase: first gust half a period after it starts
  }
  if (every > 0 && gust.state === 'idle' && ready && run.flow === 'fight' && !eye.overload && !eye.dead) {
    if (gust.clock < 0) gust.clock = every * 0.5
    gust.clock -= dt
    if (gust.clock <= 0) {
      if (skyfall) gust.clock = 1
      else {
        gust.clock = jitter(every)
        startGust()
      }
    }
  }
  if (gust.state === 'idle') return

  gust.t += dt
  // Streaks show the direction around you: sparse while warning, dense while blowing.
  gustFollow(playerFeet(), gust.dir)
  if (gust.state === 'warn' && gust.t >= T.GUST_WARN) {
    gust.state = 'blow'
    gust.t = 0
    gustFx(gust.dir, true)
    Physics.applyForceToPlayerForDuration(src, T.GUST_SECONDS, v3(gust.dir.x, 0, gust.dir.z), T.GUST_FORCE * tuning.push)
  } else if (gust.state === 'blow' && gust.t >= T.GUST_SECONDS) {
    gust.state = 'idle'
    Physics.removeForceFromPlayer(src)
    gustFx(null)
  }
}
