// Climbing: the fight rises one tier per Overload and the storm follows. The tier just left crackles for
// CHARGE_DELAY, then burns; every lower tier stays charged. Falling below WASH_Y washes you back to the fight tier.
// fight.ts wires climbHooks and calls advanceTo / updateClimb / readyForAttacks.
import { movePlayerTo } from '~system/RestrictedActions'
import { ENTRIES, TIER_NAMES, TIER_Y } from '@shared/spire/layout'
import { padUnderPlayer, setTierLook, setVentsTo } from './level'
import { playerFeet, v3, V3 } from './lib'
import { tierCharge } from '@shared/spire/rules'
import type { TierCharge } from '@shared/spire/rules'
import { riseToTier } from './sentinel'
import { run, say, warnFor, warning } from './state'
import { BANNERS } from '@shared/spire/onboarding'
import { applyLocomotion } from './progression'
import { sfx } from './sfx'
import { T } from '@shared/spire/tuning'

export const climb = {
  fightTier: 0,
  sinceAdvance: 0,
  arrived: true,
  arriveT: 0,
  dotT: 0,
  charges: [] as TierCharge[]
}
for (let i = 0; i < TIER_Y.length; i++) climb.charges.push('safe')

export const climbHooks = {
  hurt: (_n: number, _from: V3 | null, _knock: number, _reason: string, _dot?: boolean): void => undefined,
  washBack: (): void => undefined
}

let washCd = 0
let dotCarry = 0 // charged-stone damage not dealt yet (under one HP)
let approachT = 0 // seconds stood on the approach (tier -1) during the fight
let lastCrackle = -1
let clock = 0

function applyLooks(force: boolean) {
  const flick = Math.floor(clock * 6) % 2 === 0
  for (let t = 0; t < TIER_Y.length; t++) {
    const c = tierCharge(t, climb.fightTier, climb.sinceAdvance, T.CHARGE_DELAY)
    if (force || c !== climb.charges[t] || c === 'crackle' || c === 'charged') {
      climb.charges[t] = c
      setTierLook(t, c, flick) // cached inside, so repeated identical calls are free
    }
  }
}

export function resetClimb() {
  climb.fightTier = 0
  climb.sinceAdvance = 0
  climb.arrived = true
  climb.arriveT = 0
  climb.dotT = 0
  washCd = 0
  lastCrackle = -1
  clock = 0
  run.onCharged = false
  applyLocomotion()
  applyLooks(true)
}

export function advanceTo(tier: number) {
  climb.fightTier = tier
  climb.sinceAdvance = 0
  climb.arrived = false
  climb.arriveT = 0
  climb.dotT = 0
  setVentsTo(tier, true)
  riseToTier(tier)
  say(BANNERS.climb(TIER_NAMES[tier]), T.ARRIVE_LIMIT)
}

/** No wash-back for WASH_COOLDOWN seconds: the start teleport (from the ground at the base camp) is async. */
export function armWashGrace() {
  washCd = T.WASH_COOLDOWN
}

export const readyForAttacks = () => climb.arrived || climb.arriveT >= T.ARRIVE_LIMIT

/** Debug (P1-P4): lower tiers charged at once, vents on, eye there, player teleported to the tier. */
export function setTierImmediate(tier: number) {
  climb.fightTier = tier
  climb.sinceAdvance = T.CHARGE_DELAY
  climb.arrived = true
  climb.arriveT = 0
  climb.dotT = 0
  washCd = T.WASH_COOLDOWN
  setVentsTo(tier, true)
  riseToTier(tier)
  applyLooks(true)
  const p = ENTRIES[tier][0]
  void movePlayerTo({ newRelativePosition: v3(p.x, p.y, p.z) })
}

export function nearestEntry(tier: number, p: V3): V3 {
  let best = ENTRIES[tier][0]
  let bd = Infinity
  for (const e of ENTRIES[tier]) {
    const d = Math.hypot(e.x - p.x, e.z - p.z)
    if (d < bd) { bd = d; best = e }
  }
  return v3(best.x, best.y, best.z)
}

/** fdt = fight time (0 while the talent tray pauses the fight). */
export function updateClimb(fdt: number) {
  clock += fdt
  washCd = Math.max(0, washCd - fdt)
  if (fdt > 0) climb.sinceAdvance += fdt
  applyLooks(false)

  const live = run.flow === 'fight'
  let crackling = -1
  for (let t = 0; t < climb.charges.length; t++) if (climb.charges[t] === 'crackle') crackling = t
  if (crackling >= 0 && crackling !== lastCrackle && live) sfx('crackle')
  lastCrackle = crackling
  if (live && crackling >= 0) {
    // Never overwrite an attack's countdown: the charging line only takes an empty (or its own) warning slot.
    const text = `${TIER_NAMES[crackling].toUpperCase()} CHARGING`
    const left = Math.max(0, T.CHARGE_DELAY - climb.sinceAdvance)
    if (warning.text === text && warning.t > 0) warning.t = left
    else if (warning.t <= 0) warnFor('charging', text, 'Ride an updraft up', left, 'orange')
  }

  const feet = playerFeet()
  const pad = padUnderPlayer()
  if (!climb.arrived) {
    if (pad && pad.tier === climb.fightTier) climb.arrived = true
    else if (live) climb.arriveT += fdt
  }

  // Charged stone burns and slows while you stand on it
  const grounded = !!pad && feet.y - pad.y <= T.GROUND_EPS
  const onCharged = live && grounded && !!pad && climb.charges[pad.tier] === 'charged'
  if (run.onCharged !== onCharged) {
    run.onCharged = onCharged
    applyLocomotion()
  }
  if (onCharged) {
    climb.dotT += fdt
    if (climb.dotT >= T.CHARGE_TICK) {
      climb.dotT -= T.CHARGE_TICK
      // Carry the fraction, as hurtPlayer rounds: Grounded's 2.5 per tick deals 2, 3, 2, 3 …
      const due = T.CHARGE_TICK_DAMAGE * (run.talents.grounded > 0 ? T.GROUNDED_BURN : 1) + dotCarry
      const whole = Math.floor(due)
      dotCarry = due - whole
      if (whole > 0) climbHooks.hurt(whole, null, 0, 'Charged stone', true)
    }
  } else climb.dotT = 0

  // The approach (tier -1) is never charged, so standing on its steps during the fight washes you back too (after a
  // moment, so stepping back off the Terrace edge by the gate isn't punished at once).
  approachT = live && grounded && pad?.tier === -1 ? approachT + fdt : 0
  if (live && (feet.y < T.WASH_Y || approachT >= T.APPROACH_GRACE) && washCd <= 0) {
    approachT = 0
    washCd = T.WASH_COOLDOWN
    climbHooks.washBack()
  }
}
