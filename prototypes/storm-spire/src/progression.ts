// RPG progression inside one run: XP, level-ups (HP, damage, cooldowns, ability unlocks), the
// 1-of-3 talent picker (time freezes while it's open) and every stat derived from level + talents.
import { AvatarLocomotionSettings, engine } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { floatText, NUM, rise } from './fx'
import { playerChest, playerFeet, shuffle, v3 } from './lib'
import { banner, maxLevel, run, xpToNext } from './state'
import { sfx } from './sfx'
import { AbilityId, T, TalentId } from './tuning'

// ---------------- Derived stats ----------------

export const dmgMul = () => 1 + T.DMG_PER_LEVEL * (run.level - 1) + T.KINDLED_DMG * run.talents.kindled
export const cdMul = () => Math.max(0.35, (1 - T.CD_PER_LEVEL * (run.level - 1)) * (1 - T.QUICKWICK_CD * run.talents.quickwick))
export const critChance = () => Math.min(0.9, T.CRIT_BASE + T.KEEN_CRIT * run.talents.keen)
export const computeMaxHp = () => T.PLAYER_HP + T.HP_PER_LEVEL * (run.level - 1) + T.TALLOWSKIN_HP * run.talents.tallowskin
export const tonicCap = () => T.TONIC_MAX + run.talents.satchel
export const wardWindow = () => T.WARD_WINDOW + T.PERFECTWARD_WINDOW * run.talents.perfectward
export const parryMul = () => 1 + T.PERFECTWARD_DMG * run.talents.perfectward
export const novaRadius = () => T.NOVA_RADIUS * (1 + T.WILDFIRE_RADIUS * run.talents.wildfire)
export const novaDmg = () => T.NOVA_DAMAGE * (1 + T.WILDFIRE_DMG * run.talents.wildfire) * dmgMul()
export const stompMul = () => 1 + T.THUNDERSTEP_DMG * run.talents.thunderstep
/** Prismheart: reflections and parries deal more. */
export const prismMul = () => 1 + T.PRISMHEART_DMG * run.talents.prismheart
export const tonicDrop = () => T.TONIC_DROP_CHANCE + T.SATCHEL_DROP * run.talents.satchel

export const unlocked = (id: AbilityId) => run.level >= T.ABILITIES[id].unlock
export const cdTotal = (id: AbilityId) => T.ABILITIES[id].cd * (id === 'tonic' ? 1 : cdMul())

/** Roll a crit. */
export const rollCrit = () => Math.random() < critChance()

// ---------------- Locomotion (Featherlight + charged-stone slow) ----------------

let lastLoco = ''
export function applyLocomotion() {
  const L = T.LOCOMOTION
  const feather = run.talents.featherflame > 0
  const s: Parameters<typeof AvatarLocomotionSettings.createOrReplace>[1] = {
    jumpHeight: L.jumpHeight + (feather ? T.FEATHER_JUMP : 0),
    runJumpHeight: L.runJumpHeight + (feather ? T.FEATHER_JUMP : 0),
    doubleJumpHeight: L.doubleJumpHeight + (feather ? T.FEATHER_JUMP : 0),
    glidingSpeed: L.glidingSpeed,
    glidingFallingSpeed: L.glidingFallingSpeed * (feather ? T.FEATHER_GLIDE_FALL : 1)
  }
  if (run.onCharged) {
    s.walkSpeed = T.CHARGE_SLOW.walkSpeed
    s.jogSpeed = T.CHARGE_SLOW.jogSpeed
    s.runSpeed = T.CHARGE_SLOW.runSpeed
  }
  const key = JSON.stringify(s)
  if (key === lastLoco) return // only write the component when something changed
  lastLoco = key
  AvatarLocomotionSettings.createOrReplace(engine.PlayerEntity, s)
}

// ---------------- XP and levels ----------------

let xpFrac = 0

/** Add XP (fractions accumulate). Shows "+N XP" at `at` when given. */
export function grantXp(amount: number, at?: { x: number; y: number; z: number }) {
  if (amount <= 0) return
  xpFrac += amount
  const whole = Math.floor(xpFrac)
  if (whole <= 0) return
  xpFrac -= whole
  run.stats.xp += whole
  if (at) floatText(v3(at.x, at.y + 0.6, at.z), `+${whole} XP`, NUM.xp, 3)
  if (run.level >= maxLevel()) return
  run.xp += whole
  while (run.level < maxLevel() && run.xp >= xpToNext()) {
    run.xp -= xpToNext()
    levelUp()
  }
  if (run.level >= maxLevel()) run.xp = 0
}

function levelUp() {
  run.level++
  const before = run.maxHp
  run.maxHp = computeMaxHp()
  run.hp = Math.min(run.maxHp, run.hp + (run.maxHp - before) + Math.round(run.maxHp * T.LEVEL_HEAL))
  sfx('levelup')
  const f = playerFeet()
  rise(v3(f.x, f.y + 0.5, f.z), 'shard', 12, 3.5)
  floatText(v3(f.x, f.y + 2.4, f.z), `LEVEL ${run.level}`, NUM.crit, 5)
  const unlocks = T.ABILITY_ORDER.filter((id) => T.ABILITIES[id].unlock === run.level)
  const sub = unlocks.length
    ? `NEW: ${unlocks.map((id) => `${T.ABILITIES[id].name} [${T.ABILITIES[id].key}]`).join(', ')}`
    : `+${T.HP_PER_LEVEL} max HP · +${Math.round(T.DMG_PER_LEVEL * 100)} % damage · −${Math.round(T.CD_PER_LEVEL * 100)} % cooldowns`
  banner(`LEVEL ${run.level}!`, sub, Color4.create(1, 0.85, 0.3, 1), 3)
  run.pendingPicks++
  if (run.picks.length === 0) openPicker()
}

// ---------------- Talent picker ----------------

const ALL_TALENTS = Object.keys(T.TALENTS) as TalentId[]

function openPicker() {
  const open = ALL_TALENTS.filter((id) => run.talents[id] < T.TALENTS[id].max)
  if (open.length === 0) {
    // Everything maxed: a plain damage bump instead.
    run.pendingPicks = 0
    run.talents.kindled++
    return
  }
  run.picks = shuffle(open).slice(0, 3)
  run.pickLeft = T.PICK_SECONDS
  run.frozen = run.flow === 'fight'
}

/** Pick card `i` of the current offer (keys 1/2/3, a click, or the auto-pick). */
export function pickTalent(i: number) {
  const id = run.picks[i]
  if (!id) return
  run.talents[id]++
  run.talentOrder.push(id)
  run.pendingPicks = Math.max(0, run.pendingPicks - 1)
  sfx('pick')
  const c = playerChest()
  floatText(v3(c.x, c.y + 1.5, c.z), T.TALENTS[id].name, NUM.crit, 4)
  // Immediate effects.
  if (id === 'tallowskin') {
    run.maxHp = computeMaxHp()
    run.hp = run.maxHp
    rise(playerFeet(), 'heal', 10)
  }
  if (id === 'satchel') run.tonics = Math.min(tonicCap(), run.tonics + 1)
  if (id === 'featherflame') applyLocomotion()
  run.picks = []
  run.frozen = false
  if (run.pendingPicks > 0) openPicker()
}

/** Real-time tick for the picker countdown (auto-picks the first card). */
export function updatePicker(dt: number) {
  if (run.picks.length === 0) return
  run.pickLeft -= dt
  if (run.pickLeft <= 0) pickTalent(0)
}

export function closePicker() {
  run.picks = []
  run.pendingPicks = 0
  run.frozen = false
}

export function resetProgression() {
  xpFrac = 0
  lastLoco = ''
}

/** Roman numeral for talent stacks on the HUD. */
export const roman = (n: number) => ['', 'I', 'II', 'III', 'IV', 'V'][n] ?? `${n}`

/** Short talent list for the HUD / end screen. */
export function talentSummary(): string {
  const seen = ALL_TALENTS.filter((id) => run.talents[id] > 0)
  if (!seen.length) return 'none yet'
  return seen.map((id) => `${T.TALENTS[id].name}${run.talents[id] > 1 ? ' ' + roman(run.talents[id]) : ''}`).join(', ')
}
