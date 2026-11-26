// Balance curve for change set 3 (wisp-only damage). src/balance.ts is a coarse model, not the game; these tests
// keep the tuning in the intended shape while numbers change. Run alone with: node --test test/balance.test.ts
//
// "Typical run" assumptions (RunPlan below):
//  - the wisp (and the Lance) has a clear line to the eye 70 % of fight time (cover, climbing, dodging);
//  - 25 % of the wisp's hits on the eye land on the exposed pupil (charge and Overload windows) and always crit;
//  - 5 moves a minute dodged cleanly (DODGE_XP each; about 2 in 3 of the eye's moves) and 3 parries (1:10, 2:30,
//    3:50; the ward is there from the start);
//  - the Beacon Lance released at 75 % charge on cooldown from the start;
//  - 2 rune stomps per Overload (3 Overloads → 6 stomps), and the Overload XP;
//  - the player burns half of every Shardling wave (one wave per 35 s in phases with Shardlings), the wisp paying
//    their HP out of its eye damage (Piercing Light refunds half of it);
//  - every level-up shows a real offer (offerTalents, seeded) and the player takes the wisp talent that adds the
//    most wisp DPS (any wisp card beats any other card).
// "No-wisp-talent run": the same, but it never takes a wisp talent: it takes Quickflash, Prismheart, Thunderstep or
// Perfect Ground when offered (the ones that add damage), else any other non-wisp card, else nothing.
// Results are averaged over SEEDS offer seeds.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { T, type TalentId } from '../src/spire/tuning.ts'
import * as B from '../src/spire/balance.ts'

const SEEDS = 40
const WEAK = 0.25
const seeded = (s: number) => () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296)
const P = T as unknown as B.SimParams
const isWisp = (id: TalentId) => T.TALENTS[id].wisp

const bestWisp = (offer: TalentId[], r: B.Ranks, level: number): TalentId | null => {
  const w = offer.filter(isWisp)
  if (!w.length) return offer[0] ?? null
  let best = w[0], gain = -1
  for (const id of w) {
    const d = B.wispDps(level, { ...r, [id]: (r[id] ?? 0) + 1 }, T, WEAK)
    if (d > gain + 1e-9) { gain = d; best = id }
  }
  return best
}
const DAMAGE_PREF: TalentId[] = ['quickwick', 'prismheart', 'thunderstep', 'perfectward']
const rank = (id: TalentId) => (DAMAGE_PREF.indexOf(id) < 0 ? 9 : DAMAGE_PREF.indexOf(id))
const noWisp = (offer: TalentId[]): TalentId | null => offer.filter((id) => !isWisp(id)).sort((a, b) => rank(a) - rank(b))[0] ?? null

const plan = (pick: B.RunPlan['pick'], seed: number): B.RunPlan => ({
  uptime: 0.7,
  weakShare: WEAK,
  parryAt: [70, 150, 230],
  lanceCharge: 0.75,
  stompsPerOverload: 2,
  dodgesPerMinute: 8, // moves come every ~5 s; a typical player dodges about two in three
  shardKillShare: 0.5,
  shardWaveEvery: 35,
  pick,
  rnd: seeded(seed)
})
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
const runs = (pick: B.RunPlan['pick']) => [...Array(SEEDS)].map((_, i) => B.simulateRun(P, plan(pick, i + 1)))
const typical = runs(bestWisp)
const bare = runs(noWisp)
const levelAt = (rs: B.SimResult[], L: number) => avg(rs.map((r) => (Number.isNaN(r.levelAt[L]) ? T.FIGHT_SECONDS : r.levelAt[L])))

test('base wisp: about a third of the old manual Sunspark (9 dmg / 0.45 s = 20 dps), so it matters from the start', () => {
  const base = B.wispDps(1, {}, T, 0) // base crit only, no pupil hits
  assert.ok(base >= 6 && base <= 8, `base wisp ${base.toFixed(2)} dps`)
  assert.equal(B.wispDamage(1, {}, T), T.WISP_DAMAGE)
  assert.equal(B.wispInterval(1, {}, T), T.WISP_INTERVAL)
})

test('wisp formulas: growth per level, Wisp Edge, Wisp Haste, Forkspark, Twin Wisp, the interval floor', () => {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9
  assert.ok(near(B.wispDamage(3, {}, T), T.WISP_DAMAGE * (1 + 2 * T.WISP_DMG_PER_LEVEL)))
  assert.ok(near(B.wispDamage(1, { wispedge: 2 }, T), T.WISP_DAMAGE * (1 + 2 * T.WISP_EDGE_DMG)))
  assert.ok(near(B.wispInterval(3, {}, T), T.WISP_INTERVAL * (1 - T.WISP_INTERVAL_PER_LEVEL) ** 2))
  assert.ok(near(B.wispInterval(1, { wisphaste: 1 }, T), T.WISP_INTERVAL * (1 - T.WISP_HASTE)))
  assert.ok(B.wispInterval(8, { wisphaste: 3 }, T) >= T.WISP_MIN_INTERVAL)
  const base = B.wispDps(1, {}, T)
  assert.ok(near(B.wispDps(1, { splitspark: 2 }, T), base * (1 + 2 * T.SPLIT_DAMAGE)))
  assert.ok(near(B.wispDps(1, { twinwisp: 1 }, T), base * (1 + T.TWIN_WISP_DAMAGE)))
  // Every wisp talent that adds damage adds DPS; levels alone add DPS.
  for (const id of ['wisphaste', 'wispedge', 'splitspark', 'keen', 'twinwisp'] as TalentId[]) assert.ok(B.wispDps(3, { [id]: 1 }, T) > B.wispDps(3, {}, T), id)
  assert.ok(B.wispDps(5, {}, T) > B.wispDps(4, {}, T))
})

test('wisp formulas: the path, the evolutions and the risky cards', () => {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9
  const d = B.wispDamage(1, {}, T)
  assert.ok(near(B.volleyMul({ swarm: 1 }, T), T.SWARM_MOTES * T.SWARM_MOTE_DMG))
  assert.ok(near(B.volleyMul({ swarm: 1, hive: 2 }, T), (T.SWARM_MOTES + 2) * T.SWARM_MOTE_DMG))
  assert.equal(B.volleyMul({ hive: 2 }, T), 1, 'Hive does nothing without Swarm')
  assert.equal(B.prismSplits({ prism: 1, refract: 1 }, T), T.PRISM_SPLITS + 1)
  assert.equal(B.prismSplits({ refract: 2 }, T), 0)
  assert.equal(B.sunfireStacks({ sunfire: 1, kindle: 1 }, T), T.SUNFIRE_STACKS + T.KINDLE_STACKS)
  assert.ok(near(B.wispDamage(1, { glasswisp: 1 }, T), d * (1 + T.GLASS_DMG)))
  assert.ok(near(B.wispDamage(1, { stormbound: 1 }, T, 99), d * (1 + T.STORMBOUND_DMG * T.STORMBOUND_MAX)), 'Stormbound caps')
  assert.equal(B.wispDamage(1, {}, T, 5), d, 'stacks do nothing without Stormbound')
  assert.equal(B.wispCountOf({ twinwisp: 1, constellation: 1 }), 3)
  // Every aspect, path card, evolution and risky card adds DPS.
  const base: B.Ranks = { splitspark: 2, keen: 3, twinwisp: 1, wisphaste: 3 }
  for (const [id, r] of [['sunfire', {}], ['prism', {}], ['swarm', {}], ['kindle', { sunfire: 1 }], ['refract', { prism: 1 }], ['hive', { swarm: 1 }], ['chainspark', {}], ['constellation', {}], ['glasswisp', {}]] as [TalentId, B.Ranks][]) {
    const before = B.wispDps(4, { ...base, ...r }, T, WEAK)
    assert.ok(B.wispDps(4, { ...base, ...r, [id]: 1 }, T, WEAK) > before, id)
  }
})

test('the offer: the aspects first, then only the chosen one\'s path card; an evolution is card 1 once it is ready', () => {
  const D = T.TALENTS
  const aspects = ['sunfire', 'prism', 'swarm']
  assert.deepEqual(B.talentOffer({}, D, seeded(1)), aspects)
  // The second level-up: the Lance's three forms.
  assert.deepEqual(B.talentOffer({ prism: 1 }, D, seeded(1)), ['stormpiercer', 'forklance', 'quickdraw'])
  for (let s = 1; s <= 200; s++) {
    const rnd = seeded(s)
    const o = B.talentOffer({ prism: 1, forklance: 1 }, D, rnd)
    assert.equal(o.length, 3)
    assert.ok(!o.some((id) => D[id].tag === 'aspect'), 'no second aspect')
    assert.ok(!o.some((id) => D[id].tag === 'form'), 'no second form')
    assert.ok(!o.includes('kindle') && !o.includes('hive'), 'no other path card')
    assert.ok(!o.includes('overcharge') && !o.includes('rekindle'), 'no other form\'s card')
    assert.ok(o.some((id) => D[id].wisp), 'a wisp card')
    assert.ok(!o.includes('chainspark') && !o.includes('constellation'), 'no evolution before its talents are maxed')
    const e = B.talentOffer({ swarm: 1, quickdraw: 1, splitspark: 2, keen: 3 }, D, rnd)
    assert.equal(e[0], 'chainspark')
    assert.equal(new Set(e).size, 3)
  }
  assert.ok(B.openTalents({ prism: 1 }, D).includes('refract'))
  assert.ok(B.openTalents({ prism: 1, stormpiercer: 1 }, D).includes('overcharge'))
  assert.ok(!B.openTalents({ prism: 1, stormpiercer: 1 }, D).includes('branching'))
  assert.ok(!B.openTalents({}, D).includes('refract'))
  assert.ok(!B.openTalents({ sunfire: 1, chainspark: 1, splitspark: 2, keen: 3 }, D).includes('chainspark'), 'taken')
})

test('the three aspects are balanced: a typical run kills the eye at about the same time with each', () => {
  const means = ['sunfire', 'prism', 'swarm'].map((a) => {
    const pick: B.RunPlan['pick'] = (offer, r, level) => (offer.includes(a as TalentId) ? (a as TalentId) : bestWisp(offer, r, level))
    const k = runs(pick).map((r) => r.killAt).filter((x): x is number => x !== null)
    assert.ok(k.length >= SEEDS * 0.85, `${a}: only ${k.length}/${SEEDS} kill it`)
    return avg(k)
  })
  assert.ok(Math.max(...means) - Math.min(...means) <= 15, `mean kills ${means.map((m) => m.toFixed(0)).join(' / ')}`)
})

test('the Lance: forms and upgrades change it as their cards say, and the three forms are about even', () => {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9
  assert.equal(B.lanceDamageMul({}, T), 1)
  assert.ok(near(B.lanceDamageMul({ stormpiercer: 1, overcharge: 2 }, T), 1 + T.STORMPIERCER_DMG + 2 * T.OVERCHARGE_DMG))
  assert.equal(B.lanceDamageMul({ overcharge: 2 }, T), 1, 'Overcharge does nothing without Stormpiercer')
  assert.ok(near(B.lanceDamageMul({ quickdraw: 1, lancefocus: 1 }, T), (1 + T.FOCUS_DMG) * (1 - T.QUICKDRAW_DMG)))
  assert.ok(near(B.lanceCdMul({ quickdraw: 1, lancehaste: 2 }, T), (1 - T.QUICKDRAW_CD) * (1 - 2 * T.SWIFT_CD)))
  assert.equal(B.lanceChargeRate({ quickdraw: 1 }, T), T.QUICKDRAW_CHARGE)
  assert.equal(B.lanceForks({ forklance: 1, branching: 2 }, T), T.FORK_COUNT + 2)
  assert.equal(B.lanceForks({ branching: 2 }, T), 0)
  assert.equal(B.lanceShardMul({}, T), T.LANCE_SHARD_DMG)
  assert.equal(B.lanceShardMul({ stormpiercer: 1 }, T), 1)
  assert.ok(B.lancePiercesCover({ stormpiercer: 1, overcharge: 1 }) && !B.lancePiercesCover({ overcharge: 1 }))
  assert.equal(B.lanceRefund({ rekindle: 2 }, T), 0, 'Rekindle needs Quickdraw')
  const dps = (r: B.Ranks) => B.lanceDps(r, T, T.ABILITIES.lance.cd, 0.75, T.FORK_EYE_SHARE)
  const base = dps({})
  const forms = [dps({ stormpiercer: 1 }), dps({ forklance: 1 }), dps({ quickdraw: 1 })]
  for (const f of forms) assert.ok(f > base * 1.4 && f < base * 1.8, `a form gives ${(f / base).toFixed(2)}x`)
  assert.ok(Math.max(...forms) / Math.min(...forms) < 1.15, `forms ${forms.map((f) => f.toFixed(2)).join(' / ')} dps`)
  // Each path card adds more on top of its form.
  assert.ok(dps({ stormpiercer: 1, overcharge: 1 }) > forms[0])
  assert.ok(dps({ forklance: 1, branching: 1 }) > forms[1])
  assert.ok(dps({ quickdraw: 1, rekindle: 1 }) > forms[2])
})

test('the three Lance forms are balanced in a typical run', () => {
  const means = ['stormpiercer', 'forklance', 'quickdraw'].map((f) => {
    const pick: B.RunPlan['pick'] = (offer, r, level) => (offer.includes(f as TalentId) ? (f as TalentId) : bestWisp(offer, r, level))
    const rs = runs(pick)
    assert.ok(rs.every((r) => r.picks.includes(f as TalentId)), `${f} was offered and taken`)
    return avg(rs.map((r) => r.killAt ?? T.FIGHT_SECONDS))
  })
  assert.ok(Math.max(...means) - Math.min(...means) <= 10, `mean kills ${means.map((m) => m.toFixed(0)).join(' / ')}`)
})

test('the picker always offers a wisp talent while one is open', () => {
  const all = Object.keys(T.TALENTS) as TalentId[]
  const other = all.filter((id) => !isWisp(id))
  for (let s = 1; s <= 200; s++) {
    const rnd = seeded(s)
    assert.ok(B.offerTalents(all, isWisp, rnd).some(isWisp))
    const one = [...other, 'siphon' as TalentId] // only one wisp talent left
    const o = B.offerTalents(one, isWisp, rnd)
    assert.equal(o.length, 3)
    assert.ok(o.includes('siphon'))
    assert.equal(new Set(o).size, 3)
  }
  assert.deepEqual(B.offerTalents(other.slice(0, 2), isWisp, seeded(1)).length, 2) // no wisp talent left: no swap
})

test('offerTalents: a wisp talent is card 1 when one is offered (the default highlight and the timeout pick)', () => {
  const all = Object.keys(T.TALENTS) as TalentId[]
  for (let s = 1; s <= 200; s++) assert.ok(isWisp(B.offerTalents(all, isWisp, seeded(s))[0]), `seed ${s}`)
})

test('typical run: level 2 by ~0:40, level 4 by ~1:20, level 6 by ~3:30', () => {
  const l2 = levelAt(typical, 2), l4 = levelAt(typical, 4), l6 = levelAt(typical, 6)
  assert.ok(l2 <= 50, `level 2 at ${l2.toFixed(0)} s`)
  assert.ok(l4 >= 65 && l4 <= 110, `level 4 at ${l4.toFixed(0)} s`)
  assert.ok(l6 >= 190 && l6 <= 240, `level 6 at ${l6.toFixed(0)} s`)
})

test('typical run: phase 1 is short (its Overload by ~1:20), and no phase drags past 1:30', () => {
  const ends = [0, 1, 2].map((i) => avg(typical.map((r) => r.overloadAt[i] ?? T.FIGHT_SECONDS)))
  assert.ok(ends[0] >= 50 && ends[0] <= 80, `phase 1 ends at ${ends[0].toFixed(0)} s`)
  const lengths = [ends[0], ends[1] - ends[0], ends[2] - ends[1]]
  for (const [i, l] of lengths.entries()) assert.ok(l <= 90, `phase ${i + 1} lasts ${l.toFixed(0)} s`)
})

test('typical run: the eye dies around 4:00-4:45', () => {
  const kills = typical.map((r) => r.killAt)
  const killed = kills.filter((k): k is number => k !== null)
  assert.ok(killed.length >= SEEDS * 0.85, `only ${killed.length}/${SEEDS} typical runs kill it`)
  const mean = avg(killed)
  assert.ok(mean >= 235 && mean <= 285, `mean kill at ${mean.toFixed(0)} s`)
  assert.ok(Math.min(...killed) >= 180, `a typical run killed it at ${Math.min(...killed).toFixed(0)} s`)
})

test('a run that never takes a wisp talent can NOT kill it before 5:00 (it lands at 50-80 % of its HP)', () => {
  assert.ok(bare.every((r) => r.killAt === null), 'a no-wisp-talent run killed the eye')
  assert.ok(bare.every((r) => r.picks.every((id) => !isWisp(id))))
  const dealt = avg(bare.map((r) => 1 - r.bossHp / T.BOSS_HP))
  // 50 %, not 60 %: with no Dawnbreak, the non-wisp damage is the Lance, parries and stomps (about 60 % in the model).
  assert.ok(dealt >= 0.5 && dealt <= 0.8, `no-wisp-talent runs dealt ${(dealt * 100).toFixed(0)} %`)
})

test('the base wisp clears a phase\'s Shardling wave in reasonable time (≤ 15 s, no talents)', () => {
  // Phase 2 is fought at about level 3, phase 3 at 4, phase 4 at 5 (no-wisp-talent run, the slowest).
  const levels = [0, 3, 4, 5]
  T.STORM_PHASES.forEach((ph, i) => {
    if (ph.shards <= 0) return
    const s = B.waveSeconds(levels[i], {}, T, ph.shards, ph.shardHp)
    assert.ok(s <= 15, `phase ${i + 1}: ${ph.shards} × ${ph.shardHp} HP takes ${s.toFixed(1)} s`)
  })
})
