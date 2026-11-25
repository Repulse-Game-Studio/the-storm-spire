// RPG progression inside one run: XP, level-ups (HP, the wisp, spell damage, cooldowns, ability unlocks), the
// 1-of-3 talent tray (the fight keeps running; card 1 is a wisp talent while one is open) and every stat
// derived from level + talents. The wisp's formulas live in balance.ts (shared with test/balance.test.ts).
import { AvatarLocomotionSettings, engine } from '@dcl/sdk/ecs'
import { rise } from './fx'
import { critChanceOf, offerTalents, volleyMul, wispDamage, wispDps, wispInterval } from '@shared/spire/balance'
import { playerFeet, v3 } from './lib'
import { UNLOCK_LINE } from '@shared/spire/onboarding'
import { flash, hud, maxLevel, run, say, screen, xpToNext } from './state'
import { sfx } from './sfx'
import { AbilityId, T, TalentId } from '@shared/spire/tuning'

// ---------------- Derived stats ----------------

/** Spell damage multiplier (Lance, Dawnbreak, parries, stomps). The wisp doesn't use it. */
export const dmgMul = () => 1 + T.DMG_PER_LEVEL * (run.level - 1)
export const cdMul = () => Math.max(0.35, (1 - T.CD_PER_LEVEL * (run.level - 1)) * (1 - T.QUICKWICK_CD * run.talents.quickwick))
export const critChance = () => critChanceOf(run.talents, T)
export const computeMaxHp = () => T.PLAYER_HP + T.HP_PER_LEVEL * (run.level - 1) + T.TALLOWSKIN_HP * run.talents.tallowskin
export const tonicCap = () => T.TONIC_MAX + run.talents.satchel
export const wardWindow = () => T.WARD_WINDOW + T.PERFECTWARD_WINDOW * run.talents.perfectward
export const parryMul = () => 1 + T.PERFECTWARD_DMG * run.talents.perfectward
export const stompMul = () => 1 + T.THUNDERSTEP_DMG * run.talents.thunderstep
/** Prismheart: parries deal more. */
export const prismMul = () => 1 + T.PRISMHEART_DMG * run.talents.prismheart
export const tonicDrop = () => T.TONIC_DROP_CHANCE + T.SATCHEL_DROP * run.talents.satchel

// The wisp (level growth + wisp talents only).
/** Damage of one main bolt from the main wisp. */
export const wispDmg = () => wispDamage(run.level, run.talents, T)
/** Seconds between shots (each wisp). */
export const wispGap = () => wispInterval(run.level, run.talents, T)
/** Bolt-damage weight of one volley (main bolt + Forkspark side bolts). */
export const wispVolley = () => volleyMul(run.talents, T)
export const wispCount = () => (run.talents.twinwisp > 0 ? 2 : 1)
/** Expected DPS on the eye with a clear line (base crits only; pupil hits add more). */
export const wispDpsNow = () => wispDps(run.level, run.talents, T, 0)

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

const LEVEL_GOLD = { r: 1, g: 0.82, b: 0.35, a: 0.8 } // the vignette on a level-up

let xpFrac = 0

/** Add XP (fractions accumulate). With `at` (a discrete reward, not damage) the HUD shows a "+N XP" counter. */
export function grantXp(amount: number, at?: { x: number; y: number; z: number }) {
  if (amount <= 0) return
  xpFrac += amount
  const whole = Math.floor(xpFrac)
  if (whole <= 0) return
  xpFrac -= whole
  run.stats.xp += whole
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
  hud.levelPop = 0.6
  flash(LEVEL_GOLD, 0.6)
  const unlocks = T.ABILITY_ORDER.filter((id) => T.ABILITIES[id].unlock === run.level)
  if (unlocks.length) {
    // The new slot pops in and the cast slot says how to use it.
    screen.newAbility = unlocks[0]
    screen.newT = T.NEW_ABILITY_SECONDS
    say(UNLOCK_LINE[unlocks[0]] ?? T.ABILITIES[unlocks[0]].name, T.UNLOCK_LINE_SECONDS)
  }
  run.pendingPicks++
  if (run.picks.length === 0) openPicker()
}

// ---------------- Talent tray ----------------

const ALL_TALENTS = Object.keys(T.TALENTS) as TalentId[]

function openPicker() {
  const open = ALL_TALENTS.filter((id) => run.talents[id] < T.TALENTS[id].max)
  if (open.length === 0) {
    // Everything maxed: one more (uncapped) rank of Wisp Edge instead.
    run.pendingPicks = 0
    run.talents.wispedge++
    return
  }
  // At least one wisp talent on every offer while any is still pickable, and it's card 1 (balance.offerTalents).
  run.picks = offerTalents(open, (id) => T.TALENTS[id].wisp, Math.random)
  run.pickLeft = T.PICK_SECONDS
  run.pickHighlight = 0
  run.pickHold = -1
  hud.trayT = 0 // slides in (levelUp already played the sound)
}

/** Take card `i` of the current offer (hold E, a click, or the timeout). */
export function pickTalent(i: number) {
  const id = run.picks[i]
  if (!id) return
  run.talents[id]++
  run.talentOrder.push(id)
  run.pendingPicks = Math.max(0, run.pendingPicks - 1)
  sfx('pick')
  say(`${T.TALENTS[id].name} ${roman(run.talents[id])}`, T.TALENT_LINE_SECONDS)
  // Immediate effects.
  if (id === 'tallowskin') {
    run.maxHp = computeMaxHp()
    run.hp = run.maxHp
    rise(playerFeet(), 'heal', 10)
  }
  if (id === 'satchel') run.tonics = Math.min(tonicCap(), run.tonics + 1)
  if (id === 'featherflame') applyLocomotion()
  run.picks = []
  run.pickHold = -1
  if (run.pendingPicks > 0) openPicker()
}

/** Tap E: move the highlight to the next card (wrapping). */
export function nextPick() {
  if (!run.picks.length) return
  run.pickHighlight = (run.pickHighlight + 1) % run.picks.length
  run.pickLeft = Math.max(run.pickLeft, 3) // a choice in progress isn't cut off by the timeout
}

/** Tray countdown (real time): the highlighted card is taken when it runs out. */
export function updatePicker(dt: number) {
  if (run.picks.length === 0) return
  run.pickLeft -= dt
  if (run.pickLeft <= 0) pickTalent(run.pickHighlight)
}

export function closePicker() {
  run.picks = []
  run.pendingPicks = 0
  run.pickHold = -1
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
