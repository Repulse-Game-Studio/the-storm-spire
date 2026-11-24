// Storm gusts (ported from stormglass-sentinel/src/hazards.ts): every phase.gustEvery seconds (± jitter) a
// telegraphed sideways wind: a HUD line with the bearing it comes from, wind streaks, then
// Physics.applyForceToPlayerForDuration × tuning.push. Can push you off a narrow bridge, or carry a glide.
// Gusts are a timer, not a bag move, so attackBusy() ignores them. None during an Overload or a Skyfall, and none
// start before you reach the fight tier. The talent picker's freeze lifts the force and puts it back afterwards.
import { engine, Entity, Physics } from '@dcl/sdk/ecs'
import { place, playerFeet, rand, tuning, v3 } from './lib'
import { eye } from './sentinel'
import { run, say, warnFor, warning } from './state'
import { sfx } from './sfx'
import { casting, phase, streakFx } from './stormkit'
import { gustBearing } from '@shared/spire/stormrules'
import { T } from '@shared/spire/tuning'

const gust = {
  state: 'idle' as 'idle' | 'warn' | 'blow',
  t: 0,
  dir: { x: 1, z: 0 },
  from: 'W',
  clock: -1, // seconds until the next gust warning (-1 = not scheduled for this phase yet)
  stage: -1,
  streakT: 0
}
let src: Entity
let paused = false // the picker froze time mid-blow: the force is lifted until time runs again

export function setupGusts() {
  src = engine.addEntity()
  place(src, v3(0, -20, 0), v3(1, 1, 1))
}

export const gustName = () => (gust.state === 'idle' ? '' : `gust:${gust.state}(${gust.from})`)

export function resetGusts() {
  if (src) Physics.removeForceFromPlayer(src)
  paused = false
  gust.state = 'idle'
  gust.t = 0
  gust.clock = -1
  gust.stage = -1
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
  gust.streakT = 0
  sfx('gust')
  const text = `GUST from the ${b.from}`
  // Don't stomp on the cast bar or another countdown line: fall back to the status line.
  if (warning.t > 0 || casting()) say(`${text} in ${T.GUST_WARN.toFixed(0)}: brace or move inward`, T.GUST_WARN)
  else warnFor('gust', text, 'Brace: move inward, away from the edge', T.GUST_WARN, 'orange')
}

const jitter = (s: number) => s * rand(1 - T.GUST_JITTER, 1 + T.GUST_JITTER)

/** Time is frozen (talent picker): lift a blowing gust's force. updateGusts puts the rest of it back. */
export function pauseGusts() {
  if (gust.state !== 'blow' || paused) return
  paused = true
  Physics.removeForceFromPlayer(src)
}

/** Fight time. `skyfall` = a Skyfall is charging, `ready` = you reached the fight tier (no gust starts otherwise). */
export function updateGusts(dt: number, skyfall: boolean, ready: boolean) {
  if (paused) {
    paused = false
    const left = T.GUST_SECONDS - gust.t
    if (gust.state === 'blow' && left > 0) Physics.applyForceToPlayerForDuration(src, left, v3(gust.dir.x, 0, gust.dir.z), T.GUST_FORCE * tuning.push)
  }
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
  gust.streakT -= dt
  // Streaks show the direction: sparse while warning, dense while blowing; most of them around you.
  if (gust.streakT <= 0) {
    gust.streakT = gust.state === 'warn' ? 0.22 : 0.07
    const f = playerFeet()
    const near = Math.random() < 0.7
    const from = near
      ? v3(f.x - gust.dir.x * 6 + rand(-5, 5), f.y + rand(0, 4), f.z - gust.dir.z * 6 + rand(-5, 5))
      : v3(rand(4, 60), f.y + rand(-2, 8), rand(4, 60))
    streakFx(from, gust.dir, 10, 0.5)
  }
  if (gust.state === 'warn' && gust.t >= T.GUST_WARN) {
    gust.state = 'blow'
    gust.t = 0
    Physics.applyForceToPlayerForDuration(src, T.GUST_SECONDS, v3(gust.dir.x, 0, gust.dir.z), T.GUST_FORCE * tuning.push)
  } else if (gust.state === 'blow' && gust.t >= T.GUST_SECONDS) {
    gust.state = 'idle'
    Physics.removeForceFromPlayer(src)
  }
}
