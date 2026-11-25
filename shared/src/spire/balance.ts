// Pure balance model for The Storm Spire: the wisp's stats from level + talent ranks (the game uses these same
// functions, so the HUD, the wisp and the balance test can't drift apart), the talent offer, and a coarse
// fight simulation for test/balance.test.ts. No runtime imports: `node --test` loads it directly, and every number
// comes in as a parameter (the game and the tests pass `T` from tuning.ts).
import type { StormPhase, TalentId } from './tuning'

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
}

/** Damage of one main wisp bolt: base × (1 + per-level growth) × (1 + Wisp Edge). The generic spell multiplier doesn't apply. */
export function wispDamage(level: number, r: Ranks, P: WispParams): number {
  return P.WISP_DAMAGE * (1 + P.WISP_DMG_PER_LEVEL * (level - 1)) * (1 + P.WISP_EDGE_DMG * rk(r, 'wispedge'))
}

/** Seconds between wisp shots: base × (1 − per-level)^(level − 1) × (1 − Wisp Haste × ranks), never below the minimum. */
export function wispInterval(level: number, r: Ranks, P: WispParams): number {
  const k = Math.pow(1 - P.WISP_INTERVAL_PER_LEVEL, level - 1) * Math.max(0, 1 - P.WISP_HASTE * rk(r, 'wisphaste'))
  return Math.max(P.WISP_MIN_INTERVAL, P.WISP_INTERVAL * k)
}

export const critChanceOf = (r: Ranks, P: Pick<WispParams, 'CRIT_BASE' | 'KEEN_CRIT'>) => Math.min(0.9, P.CRIT_BASE + P.KEEN_CRIT * rk(r, 'keen'))

/** Bolt-damage multiplier of one volley: the main bolt plus Forkspark side bolts (they home onto the same target). */
export const volleyMul = (r: Ranks, P: Pick<WispParams, 'SPLIT_DAMAGE'>) => 1 + P.SPLIT_DAMAGE * Math.min(2, rk(r, 'splitspark'))

/** Number of wisps firing and their summed damage weight (Twin Wisp adds one at TWIN_WISP_DAMAGE). */
export const wispsMul = (r: Ranks, P: Pick<WispParams, 'TWIN_WISP_DAMAGE'>) => 1 + (rk(r, 'twinwisp') > 0 ? P.TWIN_WISP_DAMAGE : 0)

/**
 * Expected wisp damage per second against the eye while it has a clear line: damage × volley × wisps × crits / interval.
 * `weakShare` is the fraction of eye hits that land on the exposed pupil (they always crit); 0 = base crit chance only.
 */
export function wispDps(level: number, r: Ranks, P: WispParams, weakShare = 0): number {
  const c = critChanceOf(r, P)
  const critFrac = c + (1 - c) * Math.max(0, Math.min(1, weakShare))
  const critMul = 1 + critFrac * (P.CRIT_MUL - 1)
  return (wispDamage(level, r, P) * volleyMul(r, P) * wispsMul(r, P) * critMul) / wispInterval(level, r, P)
}

/** Seconds for the wisp (on its own, every shot landing, no crits) to shatter `count` Shardlings of `hp` each. */
export function waveSeconds(level: number, r: Ranks, P: WispParams, count: number, hp: number): number {
  const perVolley = wispDamage(level, r, P) * volleyMul(r, P)
  const shotsEach = Math.ceil(hp / perVolley)
  const shotsPerSecond = (1 + (rk(r, 'twinwisp') > 0 ? 1 : 0)) / wispInterval(level, r, P)
  return (count * shotsEach) / shotsPerSecond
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
  // A wisp talent goes first: card 1 is highlighted on open, and the tray takes it if the player doesn't choose.
  const w = offer.findIndex(isWisp)
  if (w > 0) offer.unshift(offer.splice(w, 1)[0])
  return offer
}

// ---------------- Fight simulation (coarse; for the balance test) ----------------

/** The tuning keys the simulation reads (a structural subset of T). */
export type SimParams = WispParams & {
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
  PARRY_DAMAGE: number
  DODGE_XP: number
  PARRY_XP: number
  PERFECTWARD_DMG: number
  PRISMHEART_DMG: number
  RUNE_DAMAGE: number
  RUNE_XP: number
  THUNDERSTEP_DMG: number
  SHARD_XP: number
  LANCE_DAMAGE: [number, number]
  SUNFLARE_DAMAGE: number
  ABILITIES: Record<string, { unlock: number; cd: number }>
  TALENTS: Record<TalentId, { max: number; wisp: boolean }>
}

/** How a simulated player plays (see test/balance.test.ts for the "typical run" numbers and why). */
export type RunPlan = {
  uptime: number // fraction of fight time the wisp (and the Lance) has a clear line to the eye
  weakShare: number // fraction of wisp hits on the eye that land on the exposed pupil
  parryAt: number[] // fight seconds of each parry (skipped before the ward unlocks)
  stompsPerOverload: number
  dodgesPerMinute: number // moves the player comes through without being hit (DODGE_XP each)
  shardKillShare: number // share of each Shardling wave the player burns (XP), the wisp paying their HP
  shardWaveEvery: number // seconds between Shardling waves in phases that have them
  lanceCharge: number // 0..1 of the Lance's charge range, released on cooldown from its unlock
  pick: (offer: TalentId[], ranks: Ranks, level: number) => TalentId | null // null = take nothing
  rnd: () => number // seeded, for the talent offers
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
 * threshold with the same phase floors as fight.ts, multiply damage and bring stomps. Lance and Dawnbreak fire on
 * cooldown from their unlock. XP from eye damage, dodged moves, parries, stomps, overloads and Shardlings levels you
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
  let lanceT = 0, sunT = 0
  let parryI = 0
  let killAt: number | null = null
  const overloadAt: number[] = []
  const samples: SimResult['samples'] = []
  const threshold = (i: number) => (phases[i] ? phases[i].hpFrom * P.BOSS_HP : 0)
  const dmgMul = () => 1 + P.DMG_PER_LEVEL * (level - 1)
  const cdMul = () => Math.max(0.35, (1 - P.CD_PER_LEVEL * (level - 1)) * (1 - P.QUICKWICK_CD * rk(ranks, 'quickwick')))
  const cd = (id: string) => P.ABILITIES[id].cd * cdMul()
  const unlocked = (id: string) => level >= P.ABILITIES[id].unlock

  const gainXp = (n: number) => {
    if (level >= maxLevel) return
    xp += n
    while (level < maxLevel && xp >= P.XP_TO_NEXT[level - 1]) {
      xp -= P.XP_TO_NEXT[level - 1]
      level++
      levelAt[level] = t
      const open = (Object.keys(P.TALENTS) as TalentId[]).filter((id) => rk(ranks, id) < P.TALENTS[id].max)
      const id = plan.pick(offerTalents(open, (k) => P.TALENTS[k].wisp, plan.rnd), ranks, level)
      if (id) {
        ranks[id] = rk(ranks, id) + 1
        picks.push(id)
      }
    }
  }
  const floorHp = () => (overload > 0 ? minHp : phases[stage + 1] ? Math.max(1, threshold(stage + 2) + 1) : 0)
  const hitEye = (amount: number) => {
    if (killAt !== null) return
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
        hitEye(P.RUNE_DAMAGE * dmgMul() * (1 + P.THUNDERSTEP_DMG * rk(ranks, 'thunderstep')))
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
    let out = wispDps(level, ranks, P, plan.weakShare) * plan.uptime * dt
    if (shardDebt > 0) {
      const pay = Math.min(shardDebt, out)
      const xpShare = shardDebtXp * (pay / shardDebt)
      shardDebt -= pay
      shardDebtXp -= xpShare
      gainXp(xpShare)
      out -= pay * (rk(ranks, 'piercing') > 0 ? 0.5 : 1)
    }
    if (out > 0) hitEye(out)
    // Lance and Dawnbreak on cooldown.
    if (unlocked('lance')) {
      lanceT -= dt
      if (lanceT <= 0) {
        lanceT = cd('lance')
        const [lo, hi] = P.LANCE_DAMAGE
        hitEye((lo + (hi - lo) * plan.lanceCharge) * dmgMul() * plan.uptime)
      }
    }
    if (unlocked('sunflare')) {
      sunT -= dt
      if (sunT <= 0) {
        sunT = cd('sunflare')
        hitEye(P.SUNFLARE_DAMAGE * dmgMul())
      }
    }
    // Dodged moves (spread evenly) and parries.
    if (overload <= 0) gainXp((P.DODGE_XP * plan.dodgesPerMinute * dt) / 60)
    const prism = 1 + P.PRISMHEART_DMG * rk(ranks, 'prismheart')
    while (parryI < plan.parryAt.length && plan.parryAt[parryI] <= t) {
      parryI++
      if (!unlocked('ward')) continue
      hitEye(P.PARRY_DAMAGE * (1 + P.PERFECTWARD_DMG * rk(ranks, 'perfectward')) * dmgMul() * prism)
      gainXp(P.PARRY_XP)
    }
    if (step > 0 && step % Math.round(60 / dt) === 0) samples.push({ t, level, bossHp: Math.max(0, hp), dps: wispDps(level, ranks, P, plan.weakShare) })
  }
  if (killAt !== null) for (let m = samples.length + 1; m * 60 <= P.FIGHT_SECONDS; m++) samples.push({ t: m * 60, level, bossHp: 0, dps: wispDps(level, ranks, P, plan.weakShare) })
  return { killAt, levelAt, samples, bossHp: Math.max(0, hp), picks, overloadAt }
}
