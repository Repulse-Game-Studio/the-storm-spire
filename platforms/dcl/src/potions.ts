// Potions: one green potion lies at a random spot on each tier. They're placed when the run resets (so they're
// there from the start of the fight, and Retry re-rolls them), and each can be drunk once per run: walk over it to
// heal T.POTION_HEAL of your max HP. At full HP it stays where it is. There's no potion inventory.
// Where they may lie is a shared rule (rules.potionSpot / potionKeepOut, tested in shared/test/potions.test.ts).
import { Entity, Transform } from '@dcl/sdk/ecs'
import { Quaternion } from '@dcl/sdk/math'
import * as Layout from '@shared/spire/layout'
import { PADS, TIER_Y } from '@shared/spire/layout'
import { potionKeepOut, potionSpot } from '@shared/spire/rules'
import { T } from '@shared/spire/tuning'
import { climb } from './climb'
import { floatText, NUM, rise } from './fx'
import { box, dist2d, hide, model, playerFeet, v3 } from './lib'
import { alpha, HUE } from './palette'
import { heal } from './player'
import { run } from './state'
import { sfx } from './sfx'

const SIZE = 0.75 // the bottle model is 1 m tall
const BEACON = { h: 6, w: 0.18 } // a thin green light above it, so you can spot it across the tier
const FULL_SAY_SECONDS = 2 // "full HP" floats again at most this often

type Potion = { tier: number; e: Entity; beacon: Entity; active: boolean; x: number; y: number; z: number; sayCd: number }
const potions: Potion[] = []

export function setupPotions() {
  for (let tier = 0; tier < TIER_Y.length; tier++) {
    potions.push({
      tier,
      e: model('tonic', v3(0, -20, 0), v3(0, 0, 0)),
      beacon: box(v3(0, -20, 0), v3(0, 0, 0), alpha(HUE.heal, 0.25), { glow: true, intensity: 1 }),
      active: false,
      x: 0,
      y: 0,
      z: 0,
      sayCd: 0
    })
  }
  resetPotions()
}

/** Put one potion back on every tier, each at a new random spot. */
export function resetPotions() {
  for (const p of potions) {
    const s = potionSpot(PADS, p.tier, Math.random, potionKeepOut(Layout, p.tier), T.POTION_MARGIN)
    Object.assign(p, { active: true, x: s.x, y: s.y, z: s.z, sayCd: 0 })
    const b = Transform.getMutable(p.beacon)
    b.position = v3(s.x, s.y + 1.2 + BEACON.h / 2, s.z)
    b.scale = v3(BEACON.w, BEACON.h, BEACON.w)
    place(p, 0)
  }
}

/** Is the potion on the tier the fight is on still lying there? (the low-HP hint points at it) */
export const potionOnFightTier = () => potions.some((p) => p.active && p.tier === climb.fightTier)

function place(p: Potion, clock: number) {
  const t = Transform.getMutable(p.e)
  t.position = v3(p.x, p.y + 0.55 + Math.sin(clock * 2.5 + p.tier) * 0.12, p.z)
  t.scale = v3(SIZE, SIZE, SIZE)
  t.rotation = Quaternion.fromEulerDegrees(0, (clock * 60 + p.tier * 90) % 360, 0)
}

function drink(p: Potion) {
  p.active = false
  hide(p.e)
  hide(p.beacon)
  const f = playerFeet()
  const amount = Math.round(run.maxHp * T.POTION_HEAL)
  heal(amount, true)
  run.stats.potions++
  sfx('tonic')
  rise(v3(f.x, f.y + 0.5, f.z), 'heal', 6, 2)
  floatText(v3(f.x, f.y + 2.4, f.z), 'POTION', NUM.heal, 3.5)
}

/** Per frame (fight time): bob and spin, and drink one when you walk over it during the fight. */
export function updatePotions(dt: number, clock: number) {
  const f = playerFeet()
  for (const p of potions) {
    if (!p.active) continue
    place(p, clock)
    if (p.sayCd > 0) p.sayCd -= dt
    if (run.flow !== 'fight') continue
    const dy = f.y - p.y
    if (dist2d(f, v3(p.x, 0, p.z)) > T.POTION_PICKUP_RADIUS || dy > 1.6 || dy < -0.5) continue
    if (run.hp >= run.maxHp) {
      if (p.sayCd <= 0) {
        floatText(v3(p.x, p.y + 1.6, p.z), 'FULL HP', NUM.heal, 2.6)
        p.sayCd = FULL_SAY_SECONDS
      }
      continue
    }
    drink(p)
  }
}
