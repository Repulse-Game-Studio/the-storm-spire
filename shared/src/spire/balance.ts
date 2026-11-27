// Pure balance model for The Storm Spire: the wisp's stats from level + talent ranks (the game uses these same
// functions, so the HUD, the wisp and the balance test can't drift apart), the talent offer, and a coarse
// fight simulation for test/balance.test.ts. No runtime imports: `node --test` loads it directly, and every number
// comes in as a parameter (the game and the tests pass `T` from tuning.ts).
import type { StormPhase, TalentId, TalentTag } from './tuning'

export type Ranks = Partial<Record<TalentId, number>>
const rk = (r: Ranks, id: TalentId) => r[id] ?? 0

/** The tuning keys the wisp formulas read (a structural subset of T). */
export type WispParams = {
  WISP_DAMAGE: number
  WISP_INTERVAL: number
  WISP_MIN_INTERVAL: number
  WISP_DMG_PER_LEVEL: number
  WISP_INTERVAL_PER_LEVEL: number
  WISP_EDGE_DMG: number
  WISP_HASTE: number
  SPLIT_DAMAGE: number
  TWIN_WISP_DAMAGE: number
  CRIT_BASE: number
  KEEN_CRIT: number
  CRIT_MUL: number
  // the path, evolutions and risky cards
  SUNFIRE_STACKS: number
  SUNFIRE_BURN: number
  KINDLE_STACKS: number
  KINDLE_BURN: number
  PRISM_SPLITS: number
  PRISM_SPLIT_DMG: number
  SWARM_MOTES: number
  SWARM_MOTE_DMG: number
  CHAIN_DMG: number
  CONSTELLATION_DAMAGE: number
  GLASS_DMG: number
  STORMBOUND_DMG: number
  STORMBOUND_MAX: number
}

/** Stormbound's damage multiplier with `stacks` stacks (1 without the talent). */
export const stormboundMul = (r: Ranks, P: Pick<WispParams, 'STORMBOUND_DMG' | 'STORMBOUND_MAX'>, stacks: number) =>
  rk(r, 'stormbound') > 0 ? 1 + P.STORMBOUND_DMG * Math.max(0, Math.min(P.STORMBOUND_MAX, stacks)) : 1

/**
 * Damage of one main wisp bolt: base × (1 + per-level growth) × (1 + Wisp Edge) × Glass Wisp × Stormbound (`stacks`).
 * The generic spell multiplier doesn't apply. Swarm motes deal SWARM_MOTE_DMG of this, Forkspark bolts SPLIT_DAMAGE.
 */
export function wispDamage(level: number, r: Ranks, P: WispParams, stacks = 0): number {
  return (
    P.WISP_DAMAGE *
    (1 + P.WISP_DMG_PER_LEVEL * (level - 1)) *
    (1 + P.WISP_EDGE_DMG * rk(r, 'wispedge')) *
    (1 + P.GLASS_DMG * rk(r, 'glasswisp')) *
    stormboundMul(r, P, stacks)
  )
}

/** Swarm: motes per volley (0 without Swarm: the volley has one main bolt). */
export const swarmMotes = (r: Ranks, P: Pick<WispParams, 'SWARM_MOTES'>) => (rk(r, 'swarm') > 0 ? P.SWARM_MOTES + rk(r, 'hive') : 0)
/** Prism: shards split off every wisp hit on the eye (0 without Prism). */
export const prismSplits = (r: Ranks, P: Pick<WispParams, 'PRISM_SPLITS'>) => (rk(r, 'prism') > 0 ? P.PRISM_SPLITS + rk(r, 'refract') : 0)
/** Sunfire: the most burn stacks on the eye (0 without Sunfire). */
export const sunfireStacks = (r: Ranks, P: Pick<WispParams, 'SUNFIRE_STACKS' | 'KINDLE_STACKS'>) => (rk(r, 'sunfire') > 0 ? P.SUNFIRE_STACKS + P.KINDLE_STACKS * rk(r, 'kindle') : 0)
/** Sunfire: one stack's burn per second, as a fraction of a main bolt's damage. */
export const sunfireBurn = (r: Ranks, P: Pick<WispParams, 'SUNFIRE_BURN' | 'KINDLE_BURN'>) => P.SUNFIRE_BURN * (1 + P.KINDLE_BURN * rk(r, 'kindle'))

/** Seconds between wisp shots: base × (1 − per-level)^(level − 1) × (1 − Wisp Haste × ranks), never below the minimum. */
export function wispInterval(level: number, r: Ranks, P: WispParams): number {
  const k = Math.pow(1 - P.WISP_INTERVAL_PER_LEVEL, level - 1) * Math.max(0, 1 - P.WISP_HASTE * rk(r, 'wisphaste'))
  return Math.max(P.WISP_MIN_INTERVAL, P.WISP_INTERVAL * k)
}

export const critChanceOf = (r: Ranks, P: Pick<WispParams, 'CRIT_BASE' | 'KEEN_CRIT'>) => Math.min(0.9, P.CRIT_BASE + P.KEEN_CRIT * rk(r, 'keen'))

/**
 * Bolt-damage multiplier of one volley: the main bolt (or Swarm's motes) plus Forkspark side bolts (they home onto the
 * same target).
 */
export const volleyMul = (r: Ranks, P: Pick<WispParams, 'SPLIT_DAMAGE' | 'SWARM_MOTES' | 'SWARM_MOTE_DMG'>) => {
  const motes = swarmMotes(r, P)
  return (motes > 0 ? motes * P.SWARM_MOTE_DMG : 1) + P.SPLIT_DAMAGE * Math.min(2, rk(r, 'splitspark'))
}

/** Number of wisps firing and their summed damage weight (Twin Wisp and Constellation add one each at 50 %). */
export const wispsMul = (r: Ranks, P: Pick<WispParams, 'TWIN_WISP_DAMAGE' | 'CONSTELLATION_DAMAGE'>) =>
  1 + (rk(r, 'twinwisp') > 0 ? P.TWIN_WISP_DAMAGE : 0) + (rk(r, 'constellation') > 0 ? P.CONSTELLATION_DAMAGE : 0)
export const wispCountOf = (r: Ranks) => 1 + (rk(r, 'twinwisp') > 0 ? 1 : 0) + (rk(r, 'constellation') > 0 ? 1 : 0)

/**
 * Expected wisp damage per second against the eye while it has a clear line: damage × volley × wisps × crits / interval,
 * × Prism's shards, + Chain Spark's arcs, + Sunfire's burn at full stacks (it keeps the stacks topped up as long as it
 * hits every few seconds). `weakShare` is the fraction of eye hits that land on the exposed pupil (they always crit);
 * 0 = base crit chance only. `stacks` = Stormbound stacks.
 */
export function wispDps(level: number, r: Ranks, P: WispParams, weakShare = 0, stacks = 0): number {
  const c = critChanceOf(r, P)
  const critFrac = c + (1 - c) * Math.max(0, Math.min(1, weakShare))
  const critMul = 1 + critFrac * (P.CRIT_MUL - 1)
  const d = wispDamage(level, r, P, stacks)
  const perHit = critMul * (1 + P.PRISM_SPLIT_DMG * prismSplits(r, P)) + (rk(r, 'chainspark') > 0 ? critFrac * P.CRIT_MUL * P.CHAIN_DMG : 0)
  const bolts = (d * volleyMul(r, P) * wispsMul(r, P) * perHit) / wispInterval(level, r, P)
  return bolts + sunfireStacks(r, P) * sunfireBurn(r, P) * d
}

/** Seconds for the wisp (on its own, every shot landing, no crits) to shatter `count` Shardlings of `hp` each. */
export function waveSeconds(level: number, r: Ranks, P: WispParams, count: number, hp: number): number {
  const perVolley = wispDamage(level, r, P) * volleyMul(r, P)
  const shotsEach = Math.ceil(hp / perVolley)
  const shotsPerSecond = wispCountOf(r) / wispInterval(level, r, P)
  return (count * shotsEach) / shotsPerSecond
}

// ---------------- The Beacon Lance (its form and upgrades; the game and the simulation use these) ----------------

/** The tuning keys the Lance formulas read (a structural subset of T). */
export type LanceParams = {
  LANCE_SHARD_DMG: number
  STORMPIERCER_DMG: number
  STORMPIERCER_WIDTH: number
  OVERCHARGE_DMG: number
  FORK_COUNT: number
  FORK_DMG: number
  BRANCH_DMG: number
  QUICKDRAW_CHARGE: number
  QUICKDRAW_CD: number
  QUICKDRAW_DMG: number
  REKINDLE_REFUND: number
  FOCUS_DMG: number
  SWIFT_CD: number
  SWIFT_CHARGE: number
}

/** The Lance's damage multiplier from its form and upgrades (the spell multiplier and crits come on top). */
export const lanceDamageMul = (r: Ranks, P: LanceParams) =>
  (1 + P.STORMPIERCER_DMG * Math.min(1, rk(r, 'stormpiercer')) + (rk(r, 'stormpiercer') > 0 ? P.OVERCHARGE_DMG * rk(r, 'overcharge') : 0) + P.FOCUS_DMG * rk(r, 'lancefocus')) *
  (rk(r, 'quickdraw') > 0 ? 1 - P.QUICKDRAW_DMG : 1)
/** The Lance's own cooldown multiplier (the generic one, levels and Quickflash, comes on top). */
export const lanceCdMul = (r: Ranks, P: LanceParams) => (rk(r, 'quickdraw') > 0 ? 1 - P.QUICKDRAW_CD : 1) * Math.max(0, 1 - P.SWIFT_CD * rk(r, 'lancehaste'))
/** How fast the Lance charges (× real time). */
export const lanceChargeRate = (r: Ranks, P: LanceParams) => (rk(r, 'quickdraw') > 0 ? P.QUICKDRAW_CHARGE : 1) * (1 + P.SWIFT_CHARGE * rk(r, 'lancehaste'))
/** Fork Lance: extra beams on release (0 without it), and the fraction of the Lance each deals. */
export const lanceForks = (r: Ranks, P: LanceParams) => (rk(r, 'forklance') > 0 ? P.FORK_COUNT + rk(r, 'branching') : 0)
export const forkDmg = (r: Ranks, P: LanceParams) => P.FORK_DMG + P.BRANCH_DMG * (rk(r, 'forklance') > 0 ? rk(r, 'branching') : 0)
/** The fraction Shardlings on the beam take. */
export const lanceShardMul = (r: Ranks, P: LanceParams) => (rk(r, 'stormpiercer') > 0 ? 1 : P.LANCE_SHARD_DMG)
/** The beam's width multiplier (hit and glow). */
export const lanceWidthMul = (r: Ranks, P: LanceParams) => (rk(r, 'stormpiercer') > 0 ? P.STORMPIERCER_WIDTH : 1)
/** Overcharge: the beam passes through cover. */
export const lancePiercesCover = (r: Ranks) => rk(r, 'stormpiercer') > 0 && rk(r, 'overcharge') > 0
/** Rekindle: the fraction of the cooldown given back when the Lance hits the eye. */
export const lanceRefund = (r: Ranks, P: LanceParams) => (rk(r, 'quickdraw') > 0 ? Math.min(0.9, P.REKINDLE_REFUND * rk(r, 'rekindle')) : 0)

/**
 * Expected Lance damage per second on the eye with a clear line, before the spell multiplier: one release at
 * `charge` (0..1 of the charge range) every cooldown (`cd` = the base cooldown × the generic multiplier), forks
 * reaching the eye `forkEyeShare` of the time, Rekindle shortening the next cooldown after every hit.
 */
export function lanceDps(r: Ranks, P: LanceParams & { LANCE_DAMAGE: [number, number] }, cd: number, charge: number, forkEyeShare: number): number {
  const [lo, hi] = P.LANCE_DAMAGE
  const hit = (lo + (hi - lo) * charge) * lanceDamageMul(r, P) * (1 + lanceForks(r, P) * forkDmg(r, P) * forkEyeShare)
  return hit / (cd * lanceCdMul(r, P) * (1 - lanceRefund(r, P)))
}

// ---------------- XP curve ----------------

/**
 * One run's XP curve: each step of `base` × a random factor in [1 − jitter, 1 + jitter], rounded (at least 1), so a
 * run doesn't level up on the same second as the last. `rnd` returns [0, 1).
 */
export function rollXpCurve(base: readonly number[], jitter: number, rnd: () => number): number[] {
  return base.map((n) => Math.max(1, Math.round(n * (1 + (rnd() * 2 - 1) * jitter))))
}

// ---------------- Talent offer ----------------

/**
 * The 1-of-n talent offer: a shuffle of the open (not maxed) talents, and if none of the n is a wisp talent while one
 * is still open, the last card is swapped for a random open wisp talent. `rnd` returns [0, 1).
 */
export function offerTalents(open: TalentId[], isWisp: (id: TalentId) => boolean, rnd: () => number, n = 3): TalentId[] {
  const a = open.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  const offer = a.slice(0, n)
  if (offer.length > 0 && !offer.some(isWisp)) {
    const rest = a.slice(n).filter(isWisp)
    if (rest.length) offer[offer.length - 1] = rest[Math.floor(rnd() * rest.length)]
  }
  // A wisp talent goes first: card 1 is highlighted on open, so holding E straight away is a safe pick.
  const w = offer.findIndex(isWisp)
  if (w > 0) offer.unshift(offer.splice(w, 1)[0])
  return offer
}

/** The talent fields the offer reads (a structural subset of T.TALENTS). */
export type TalentRules = Record<TalentId, { max: number; wisp: boolean; tag?: TalentTag; needs?: Partial<Record<TalentId, number>> }>

const ids = (defs: TalentRules) => Object.keys(defs) as TalentId[]
const needsMet = (r: Ranks, defs: TalentRules, id: TalentId) => Object.entries(defs[id].needs ?? {}).every(([k, n]) => rk(r, k as TalentId) >= (n ?? 0))
/** The aspect taken ('' = none yet). */
export const aspectOf = (r: Ranks, defs: TalentRules): TalentId | '' => ids(defs).find((id) => defs[id].tag === 'aspect' && rk(r, id) > 0) ?? ''

/** The Lance form taken ('' = none yet). */
export const formOf = (r: Ranks, defs: TalentRules): TalentId | '' => ids(defs).find((id) => defs[id].tag === 'form' && rk(r, id) > 0) ?? ''

/**
 * Talents that may be offered now: not maxed, their needs met, no aspect once one is taken and no form once one is
 * taken (each excludes the others of its kind).
 */
export function openTalents(r: Ranks, defs: TalentRules): TalentId[] {
  const aspect = aspectOf(r, defs) !== ''
  const form = formOf(r, defs) !== ''
  return ids(defs).filter((id) => rk(r, id) < defs[id].max && needsMet(r, defs, id) && !(aspect && defs[id].tag === 'aspect') && !(form && defs[id].tag === 'form'))
}

/**
 * The level-up offer. Until an aspect is taken, it's the aspects (the wisp's path: the first level-up). Then, until a
 * form is taken, the Lance's forms (the second level-up). After that, an evolution whose needs are met is card 1 and
 * the rest is offerTalents (a wisp talent first while one is open). `rnd` returns [0, 1).
 */
export function talentOffer(r: Ranks, defs: TalentRules, rnd: () => number, n = 3): TalentId[] {
  const open = openTalents(r, defs)
  const aspects = open.filter((id) => defs[id].tag === 'aspect')
  if (aspects.length) return aspects.slice(0, n)
  const forms = open.filter((id) => defs[id].tag === 'form')
  if (forms.length) return forms.slice(0, n)
  const isWisp = (id: TalentId) => defs[id].wisp
  const evo = open.find((id) => defs[id].tag === 'evolution')
  if (!evo) return offerTalents(open, isWisp, rnd, n)
  return [evo, ...offerTalents(open.filter((id) => id !== evo), isWisp, rnd, n - 1)]
}

// ---------------- Fight simulation (coarse; for the balance test) ----------------

/** The tuning keys the simulation reads (a structural subset of T). */
export type SimParams = WispParams & LanceParams & {
  FIGHT_SECONDS: number
  BOSS_HP: number
  STORM_PHASES: StormPhase[]
  OVERLOAD_SECONDS: number
  OVERLOAD_DAMAGE_MUL: number
  OVERLOAD_XP: number
  XP_TO_NEXT: number[]
  XP_PER_DAMAGE: number
  DMG_PER_LEVEL: number
  CD_PER_LEVEL: number
  QUICKWICK_CD: number
  LANCE_DAMAGE: [number, number]
  ABILITIES: Record<string, { cd: number }>
  PARRY_DAMAGE: number
  DODGE_XP: number
  PARRY_XP: number
  PERFECTWARD_DMG: number
  PRISMHEART_DMG: number
  RUNE_DAMAGE: number
  RUNE_XP: number
  THUNDERSTEP_DMG: number
  SHARD_XP: number
  TALENTS: TalentRules
  FORK_EYE_SHARE: number
}

/** How a simulated player plays (see test/balance.test.ts for the "typical run" numbers and why). */
export type RunPlan = {
  uptime: number // fraction of fight time the wisp (and the Lance) has a clear line to the eye
  weakShare: number // fraction of wisp hits on the eye that land on the exposed pupil
  parryAt: number[] // fight seconds of each parry (the ward is there from the start)
  lanceCharge: number // 0..1 of the Lance's charge range, released on cooldown from the start
  stompsPerOverload: number
  dodgesPerMinute: number // moves the player comes through without being hit (DODGE_XP each)
  shardKillShare: number // share of each Shardling wave the player burns (XP), the wisp paying their HP
  shardWaveEvery: number // seconds between Shardling waves in phases that have them
  pick: (offer: TalentId[], ranks: Ranks, level: number) => TalentId | null // null = take nothing
  rnd: () => number // seeded, for the talent offers
  stormStacks?: number // Stormbound stacks held on average (default 4)
}

export type SimResult = {
  killAt: number | null // fight seconds when the eye shattered, null = still alive at 0:00
  levelAt: number[] // levelAt[L] = fight seconds when level L was reached (NaN = never; [1] = 0)
  samples: { t: number; level: number; bossHp: number; dps: number }[] // at every whole minute
  bossHp: number // at the end
  picks: TalentId[]
  /** overloadAt[i] = fight seconds when phase i's HP ran out and its Overload began (phase i + 1 follows). */
  overloadAt: number[]
}

/**
 * Coarse fight model, 0.1 s steps. Wisp damage (× uptime) first pays off Shardling HP, the rest hits the eye
 * (Piercing Light lets half of the Shardling damage carry on into the eye). Overloads start at each phase's HP
 * threshold with the same phase floors as fight.ts; during one only the stomps hurt it (× OVERLOAD_DAMAGE_MUL). The Beacon Lance fires on
 * cooldown from the start. XP from eye damage, dodged moves, parries, stomps, overloads and Shardlings levels you
 * up through XP_TO_NEXT; each level-up shows an offer and `plan.pick` chooses.
 */
export function simulateRun(P: SimParams, plan: RunPlan): SimResult {
  const dt = 0.1
  const phases = P.STORM_PHASES
  const maxLevel = P.XP_TO_NEXT.length + 1
  const ranks: Ranks = {}
  const picks: TalentId[] = []
  const levelAt: number[] = [NaN, 0]
  for (let l = 2; l <= maxLevel; l++) levelAt.push(NaN)
  let level = 1, xp = 0, hp = P.BOSS_HP, stage = 0, overload = 0, nextStage = -1, minHp = 0
  let shardDebt = 0, shardDebtXp = 0, waveT = 0
  let parryI = 0
  let lanceT = 0
  let killAt: number | null = null
  const overloadAt: number[] = []
  const samples: SimResult['samples'] = []
  const threshold = (i: number) => (phases[i] ? phases[i].hpFrom * P.BOSS_HP : 0)
  const dmgMul = () => 1 + P.DMG_PER_LEVEL * (level - 1)
  const cdMul = () => Math.max(0.35, (1 - P.CD_PER_LEVEL * (level - 1)) * (1 - P.QUICKWICK_CD * rk(ranks, 'quickwick')))

  const gainXp = (n: number) => {
    if (level >= maxLevel) return
    xp += n
    while (level < maxLevel && xp >= P.XP_TO_NEXT[level - 1]) {
      xp -= P.XP_TO_NEXT[level - 1]
      level++
      levelAt[level] = t
      const id = plan.pick(talentOffer(ranks, P.TALENTS, plan.rnd), ranks, level)
      if (id) {
        ranks[id] = rk(ranks, id) + 1
        picks.push(id)
      }
    }
  }
  const floorHp = () => (overload > 0 ? minHp : phases[stage + 1] ? Math.max(1, threshold(stage + 2) + 1) : 0)
  // During an Overload only stomps hurt it (× OVERLOAD_DAMAGE_MUL); the wisp, the Lance and parries do nothing.
  const hitEye = (amount: number, stomp = false) => {
    if (killAt !== null) return
    if (overload > 0 && !stomp) return
    const d = amount * (overload > 0 ? P.OVERLOAD_DAMAGE_MUL : 1)
    const before = hp
    hp = Math.max(floorHp(), hp - d)
    gainXp((before - hp) * P.XP_PER_DAMAGE)
    if (hp <= 0) {
      killAt = t
      return
    }
    const next = stage + 1
    if (overload <= 0 && phases[next] && hp / P.BOSS_HP <= phases[next].hpFrom) {
      nextStage = next
      overloadAt[stage] = t
      overload = P.OVERLOAD_SECONDS
      minHp = Math.max(1, threshold(next + 1) + 1)
      shardDebt = 0 // an Overload clears the Shardlings
      shardDebtXp = 0
      gainXp(P.OVERLOAD_XP)
      for (let i = 0; i < plan.stompsPerOverload; i++) {
        hitEye(P.RUNE_DAMAGE * dmgMul() * (1 + P.THUNDERSTEP_DMG * rk(ranks, 'thunderstep')), true)
        gainXp(P.RUNE_XP)
      }
    }
  }

  let t = 0
  for (let step = 0; t < P.FIGHT_SECONDS && killAt === null; step++) {
    t = step * dt
    // Overload countdown → the next phase.
    if (overload > 0) {
      overload -= dt
      if (overload <= 0) {
        overload = 0
        minHp = 0
        if (nextStage >= 0) stage = nextStage
        nextStage = -1
        waveT = 0
      }
    }
    // Shardling waves.
    const ph = phases[stage]
    if (overload <= 0 && ph.shards > 0) {
      waveT += dt
      if (waveT >= plan.shardWaveEvery) {
        waveT = 0
        const n = ph.shards * plan.shardKillShare
        shardDebt += n * ph.shardHp
        shardDebtXp += n * P.SHARD_XP
      }
    }
    // The wisp.
    const stacks = plan.stormStacks ?? 4
    let out = wispDps(level, ranks, P, plan.weakShare, stacks) * plan.uptime * dt
    if (shardDebt > 0) {
      const pay = Math.min(shardDebt, out)
      const xpShare = shardDebtXp * (pay / shardDebt)
      shardDebt -= pay
      shardDebtXp -= xpShare
      gainXp(xpShare)
      out -= pay * (rk(ranks, 'piercing') > 0 ? 0.5 : 1)
    }
    if (out > 0) hitEye(out)
    // The Lance on cooldown.
    lanceT -= dt
    if (lanceT <= 0) {
      // One release; a Rekindle refund (the eye hit uptime of the time) shortens the next cooldown.
      const refund = lanceRefund(ranks, P) * plan.uptime
      lanceT = P.ABILITIES.lance.cd * cdMul() * lanceCdMul(ranks, P) * (1 - refund)
      const [lo, hi] = P.LANCE_DAMAGE
      const forks = 1 + lanceForks(ranks, P) * forkDmg(ranks, P) * P.FORK_EYE_SHARE
      hitEye((lo + (hi - lo) * plan.lanceCharge) * lanceDamageMul(ranks, P) * forks * dmgMul() * plan.uptime)
    }
    // Dodged moves (spread evenly) and parries.
    if (overload <= 0) gainXp((P.DODGE_XP * plan.dodgesPerMinute * dt) / 60)
    const prism = 1 + P.PRISMHEART_DMG * rk(ranks, 'prismheart')
    while (parryI < plan.parryAt.length && plan.parryAt[parryI] <= t) {
      parryI++
      hitEye(P.PARRY_DAMAGE * (1 + P.PERFECTWARD_DMG * rk(ranks, 'perfectward')) * dmgMul() * prism)
      gainXp(P.PARRY_XP)
    }
    if (step > 0 && step % Math.round(60 / dt) === 0) samples.push({ t, level, bossHp: Math.max(0, hp), dps: wispDps(level, ranks, P, plan.weakShare) })
  }
  if (killAt !== null) for (let m = samples.length + 1; m * 60 <= P.FIGHT_SECONDS; m++) samples.push({ t: m * 60, level, bossHp: 0, dps: wispDps(level, ranks, P, plan.weakShare) })
  return { killAt, levelAt, samples, bossHp: Math.max(0, hp), picks, overloadAt }
}
