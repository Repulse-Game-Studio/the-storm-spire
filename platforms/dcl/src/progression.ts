// RPG progression inside one run: XP, level-ups (HP, the wisp, spell damage, cooldowns), the
// 1-of-3 talent tray (it pauses the fight; card 1 is a wisp talent while one is open) and every stat
// derived from level + talents. The wisp's formulas live in balance.ts (shared with test/balance.test.ts).
import { AvatarLocomotionSettings, engine, PointerLock } from '@dcl/sdk/ecs'
import { rise } from './fx'
import {
  aspectOf,
  critChanceOf,
  forkDmg,
  lanceCdMul,
  lanceChargeRate,
  lanceDamageMul,
  lanceForks,
  lancePiercesCover,
  lanceRefund,
  lanceShardMul,
  lanceWidthMul,
  openTalents,
  sunfireBurn,
  sunfireStacks,
  talentOffer,
  volleyMul,
  wispCountOf,
  wispDamage,
  wispDps,
  wispInterval
} from '@shared/spire/balance'
import { playerFeet, v3 } from './lib'
import { flash, hud, maxLevel, run, say, screen, xpToNext } from './state'
import { sfx } from './sfx'
import { AbilityId, T, TalentId } from '@shared/spire/tuning'

// ---------------- Derived stats ----------------

/** Spell damage multiplier (parries, stomps). The wisp doesn't use it. */
export const dmgMul = () => 1 + T.DMG_PER_LEVEL * (run.level - 1)
export const cdMul = () => Math.max(0.35, (1 - T.CD_PER_LEVEL * (run.level - 1)) * (1 - T.QUICKWICK_CD * run.talents.quickwick))
export const critChance = () => critChanceOf(run.talents, T)
export const computeMaxHp = () =>
  Math.max(1, T.PLAYER_HP + T.HP_PER_LEVEL * (run.level - 1) + T.TALLOWSKIN_HP * run.talents.tallowskin - T.GLASS_HP * run.talents.glasswisp)
export const wardWindow = () => T.WARD_WINDOW + T.PERFECTWARD_WINDOW * run.talents.perfectward
export const parryMul = () => 1 + T.PERFECTWARD_DMG * run.talents.perfectward
export const stompMul = () => 1 + T.THUNDERSTEP_DMG * run.talents.thunderstep
/** Prismheart: parries deal more. */
export const prismMul = () => 1 + T.PRISMHEART_DMG * run.talents.prismheart

// The wisp (level growth + wisp talents only).
/** Damage of one main bolt from the main wisp (Glass Wisp and the Stormbound stacks included). */
export const wispDmg = () => wispDamage(run.level, run.talents, T, run.stormStacks)
/** Seconds between shots (each wisp). */
export const wispGap = () => wispInterval(run.level, run.talents, T)
/** Bolt-damage weight of one volley (main bolt + Forkspark side bolts). */
export const wispVolley = () => volleyMul(run.talents, T)
export const wispCount = () => wispCountOf(run.talents)
/** Expected DPS on the eye with a clear line (base crits only; pupil hits add more). */
export const wispDpsNow = () => wispDps(run.level, run.talents, T, 0, run.stormStacks)
/** Sunfire: the most burn stacks, and one stack's burn per second (in HP). */
export const burnMax = () => sunfireStacks(run.talents, T)
export const burnPerStack = () => sunfireBurn(run.talents, T) * wispDmg()
/** The aspect taken ('' = none yet: the next offer is the three aspects). */
export const aspect = () => aspectOf(run.talents, T.TALENTS)

export const cdTotal = (id: AbilityId) => T.ABILITIES[id].cd * cdMul() * (id === 'lance' ? lanceCdMul(run.talents, T) : 1)

// The Beacon Lance (its form and upgrades; formulas in balance.ts).
export const lance = {
  dmgMul: () => lanceDamageMul(run.talents, T),
  chargeRate: () => lanceChargeRate(run.talents, T),
  forks: () => lanceForks(run.talents, T),
  forkDmg: () => forkDmg(run.talents, T),
  shardMul: () => lanceShardMul(run.talents, T),
  widthMul: () => lanceWidthMul(run.talents, T),
  piercesCover: () => lancePiercesCover(run.talents),
  refund: () => lanceRefund(run.talents, T)
}

// ---------------- Stormbound (risky): dodged moves feed the wisp, hits drain it ----------------

/** A move came through without a hit (storm.ts). */
export function stormboundGain() {
  if (run.talents.stormbound <= 0 || run.stormStacks >= T.STORMBOUND_MAX) return
  run.stormStacks++
}

/** A hit landed on you (player.hurtPlayer). */
export function stormboundLose() {
  if (run.talents.stormbound <= 0 || run.stormStacks <= 0) return
  run.stormStacks = Math.max(0, run.stormStacks - T.STORMBOUND_LOSS)
  say(`Stormbound drained: ${run.stormStacks} / ${T.STORMBOUND_MAX}`, 1.4)
}

/** Roll a crit. */
export const rollCrit = () => Math.random() < critChance()

// ---------------- Locomotion (Featherlight + charged-stone slow) ----------------

let lastLoco = ''
export function applyLocomotion() {
  const L = T.LOCOMOTION
  const feather = run.talents.featherflame > 0
  const slowed = run.onCharged && run.talents.grounded <= 0 // Grounded: charged stone doesn't slow you
  const s: Parameters<typeof AvatarLocomotionSettings.createOrReplace>[1] = {
    jumpHeight: L.jumpHeight + (feather ? T.FEATHER_JUMP : 0),
    runJumpHeight: L.runJumpHeight + (feather ? T.FEATHER_JUMP : 0),
    doubleJumpHeight: L.doubleJumpHeight + (feather ? T.FEATHER_JUMP : 0),
    glidingSpeed: L.glidingSpeed,
    glidingFallingSpeed: L.glidingFallingSpeed * (feather ? T.FEATHER_GLIDE_FALL : 1)
  }
  if (slowed) {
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
  run.pendingPicks++
  if (run.picks.length === 0) openPicker()
}

// ---------------- Talent tray ----------------

const ALL_TALENTS = Object.keys(T.TALENTS) as TalentId[]

function openPicker() {
  if (openTalents(run.talents, T.TALENTS).length === 0) {
    // Everything maxed: one more (uncapped) rank of Wisp Edge instead.
    run.pendingPicks = 0
    run.talents.wispedge++
    return
  }
  // The first offer is the three aspects (the wisp's path), the second the Lance's three forms. After that an
  // evolution that's ready is card 1, and at least one wisp talent is on every offer while any is still pickable
  // (balance.talentOffer).
  run.picks = talentOffer(run.talents, T.TALENTS, Math.random)
  run.pickHighlight = 0
  run.pickHold = -1
  hud.trayT = 0 // slides in (levelUp already played the sound)
}

/** Take card `i` of the current offer (hold E, or a click on the highlighted card). */
export function pickTalent(i: number) {
  const id = run.picks[i]
  if (!id) return
  run.pendingPicks = Math.max(0, run.pendingPicks - 1)
  grantTalent(id)
  run.picks = []
  run.pickHold = -1
  if (run.pendingPicks > 0) openPicker()
}

/** One more rank of `id` and its immediate effects (a pick, or the debug panel's Give). */
export function grantTalent(id: TalentId) {
  run.talents[id]++
  run.talentOrder.push(id)
  sfx('pick')
  say(`${T.TALENTS[id].name} ${roman(run.talents[id])}`, T.TALENT_LINE_SECONDS)
  if (id === 'tallowskin') {
    run.maxHp = computeMaxHp()
    run.hp = run.maxHp
    rise(playerFeet(), 'heal', 10)
  }
  if (id === 'featherflame' || id === 'grounded') applyLocomotion()
  if (id === 'glasswisp') {
    run.maxHp = computeMaxHp()
    run.hp = Math.min(run.hp, run.maxHp)
  }
}

/** Tap E: move the highlight to the next card (wrapping). */
export function nextPick() {
  if (!run.picks.length) return
  run.pickHighlight = (run.pickHighlight + 1) % run.picks.length
}

/**
 * A click on card `i`: the first click highlights it, a click on the highlighted card takes it. So a stray click
 * (freeing the mouse, clicking to lock it again) never takes a card by itself. Clicks while the pointer is locked
 * to the camera are ignored: the crosshair sits over the cards.
 */
export function clickPick(i: number) {
  if (!run.picks[i]) return
  if (PointerLock.getOrNull(engine.CameraEntity)?.isPointerLocked) return
  if (run.pickHighlight !== i) {
    run.pickHighlight = i
    run.pickHold = -1
    return
  }
  pickTalent(i)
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
