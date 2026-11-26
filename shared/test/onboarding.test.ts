import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as O from '../src/spire/onboarding.ts'
import { T, type TalentId } from '../src/spire/tuning.ts'
import { ATLAS, ICON_CELL, cellUvs } from '../src/spire/uiatlas.ts'

const base: O.ObjectiveState = {
  flow: 'fight',
  onCharged: false,
  belowFightTier: false,
  fightTierName: 'Gallery',
  crackleLeft: 0,
  overload: false
}
const obj = (o: Partial<O.ObjectiveState>) => O.objective({ ...base, ...o })

test('objective: each branch, in priority order (first match wins)', () => {
  // 1. outside the fight: nothing (the lobby has its title)
  assert.equal(obj({ flow: 'lobby', onCharged: true, overload: true }), null)
  assert.equal(obj({ flow: 'dead' }), null)
  assert.equal(obj({ flow: 'won' }), null)
  // 2. charged stone
  const c = obj({ onCharged: true, belowFightTier: true, overload: true })
  assert.equal(c?.text, 'GET OFF THE CHARGED STONE')
  assert.equal(c?.sub, 'Ride an updraft up to the Gallery')
  assert.equal(c?.tone, 'red')
  // 3. climbing, with and without a crackling tier underfoot
  assert.equal(obj({ belowFightTier: true, overload: true })?.text, 'UP TO THE GALLERY')
  assert.equal(obj({ belowFightTier: true, crackleLeft: 4.2 })?.sub, 'This tier charges in 5 s')
  assert.equal(obj({ belowFightTier: true })?.sub, 'Look for the mint columns')
  assert.equal(obj({ belowFightTier: true })?.tone, 'orange')
  // 4. overload
  assert.equal(obj({ overload: true })?.text, 'STOMP THE RUNES')
  // 5. plain fighting: nothing (the cast slab carries the fight)
  assert.equal(obj({}), null)
})

test('HUD strings: no dashes, no decorative Unicode (the middle dot is allowed), short status lines', () => {
  const check = (v: string, where: string) => assert.ok(/^[\x20-\x7E\u00b7]*$/.test(v), `${where}: "${v}" has a character the HUD fonts may lack`)
  const walk = (o: unknown, where: string) => {
    if (typeof o === 'string') check(o, where)
    else if (typeof o === 'function') {
      const r = (o as (...a: unknown[]) => unknown)(1, 'x', 'y')
      if (typeof r === 'string') check(r, where)
    } else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, `${where}.${k}`)
  }
  for (const k of ['LOBBY', 'FIRST_TIME', 'POTION', 'POP', 'BOSS', 'CHIPS', 'TRAY', 'BANNERS', 'END'] as const)
    walk((O as Record<string, unknown>)[k], k)
  for (const st of [{ onCharged: true }, { belowFightTier: true, crackleLeft: 9 }, { overload: true }]) {
    const o = obj(st)!
    check(o.text, 'objective')
    assert.ok(o.text.length <= 30, `objective "${o.text}" is ${o.text.length} chars`)
    assert.ok(o.sub.length <= 60, `sub "${o.sub}" is ${o.sub.length} chars`)
  }
  assert.equal(O.BANNERS.phaseSub.length, T.STORM_PHASES.length)
})

test('first-time warning lines: long once per run, short after', () => {
  const seen = new Set<string>()
  const first = O.warnSub('gust', 'short', seen)
  assert.equal(first, O.FIRST_TIME.gust)
  seen.add('gust')
  assert.equal(O.warnSub('gust', 'short', seen), 'short')
  // The warning's second line: a few words, not a sentence.
  for (const [k, v] of Object.entries(O.FIRST_TIME)) assert.ok(v.length <= 45, `${k}: ${v.length} chars`)
  assert.deepEqual(Object.keys(O.FIRST_TIME).sort(), ['cast', 'charging', 'gust', 'overload', 'skyfall'])
})

test('the lobby title has two lines', () => {
  assert.equal(O.LOBBY.title.length, 2)
})

test('the glyph atlas has a cell for every ability and talent; pops all have text', () => {
  for (const id of ['wisp', ...T.ABILITY_ORDER]) assert.ok(ICON_CELL[id], id)
  for (const id of Object.keys(T.TALENTS) as TalentId[]) assert.ok(ICON_CELL[id], id)
  const cells = Object.values(ICON_CELL).map(([c, r]) => `${c},${r}`)
  assert.equal(new Set(cells).size, cells.length, 'no two ids share a cell')
  for (const [c, r] of Object.values(ICON_CELL)) assert.ok(c >= 0 && c < ATLAS.cols && r >= 0 && r < ATLAS.rows)
  for (const k of ['dodged', 'jumped', 'parry', 'stomp', 'sheltered'] as const) assert.ok(O.POP[k])
  // UVs: bottom-left, top-left, top-right, bottom-right, inset inside the cell (the atlas is 1024 x 768).
  const uv = cellUvs('wisp')!
  assert.deepEqual(
    uv.map((x, i) => Math.round(x * (i % 2 ? ATLAS.h : ATLAS.w))),
    [2, 768 - 126, 2, 766, 126, 766, 126, 768 - 126]
  )
  assert.equal(cellUvs('nope'), null)
})

test('castLine: every attack has a name and a few words on what to do', () => {
  const ctx = { clap: 'single' as const, bolts: 1, orbs: 1, twinSweep: false }
  const kinds = ['bolts', 'orb', 'clap', 'sweep', 'shards', 'skyfall'] as const
  for (const k of kinds) {
    const l = O.castLine(k, ctx)
    assert.ok(l.name.length > 0 && l.todo.length > 0, k)
    assert.ok(l.todo.length <= 28, `${k}: "${l.todo}" is ${l.todo.length} chars`) // one short line on the slab
    assert.equal(l.todo, l.todo.toUpperCase(), k)
  }
  assert.equal(O.castLine('bolts', ctx).todo, 'STEP OFF THE RED DISC')
  assert.equal(O.castLine('bolts', { ...ctx, bolts: 3 }).name, 'LIGHTNING x3')
  assert.equal(O.castLine('orb', ctx).key, 'F') // the ward is there from the start
  const tall = O.castLine('clap', { ...ctx, clap: 'tall' })
  assert.ok(tall.todo.includes('DOUBLE') && tall.todo.includes('VIOLET'))
  assert.ok(O.castLine('clap', ctx).todo.includes('CYAN'))
  assert.ok(O.castLine('skyfall', ctx).todo.includes('RED CIRCLE'))
})

test('HP trail: a hit holds, then the trail slides down to the real HP', () => {
  const k = T.HUD.trail
  const tr: O.Trail = { hp: 0, hold: 0, idle: 99 }
  O.trailStep(tr, 100, 100, 0.016, k) // lifts to full
  assert.equal(tr.hp, 100)
  O.trailHit(tr, 100, k)
  O.trailStep(tr, 90, 100, k.hold / 2, k)
  assert.equal(tr.hp, 100, 'holds')
  for (let i = 0; i < 400; i++) O.trailStep(tr, 90, 100, 0.016, k)
  assert.equal(tr.hp, 90, 'catches up')
})

test('HP trail: a big hit, then wisp shots every 0.25 s: the shots never restart it and it settles into a thin strip', () => {
  const k = T.HUD.trail
  const tr: O.Trail = { hp: 5000, hold: 0, idle: 99 }
  let hp = 5000
  const hit = (dmg: number) => {
    O.trailHit(tr, hp, k)
    hp -= dmg
  }
  hit(250) // a Lance: 5 % of the bar
  assert.equal(tr.hold, k.hold)
  let caughtUp = -1
  for (let i = 0; i < 40; i++) {
    hit(12)
    for (let f = 0; f < 15; f++) O.trailStep(tr, hp, 5000, 0.25 / 15, k)
    assert.ok(tr.hold <= k.hold - 0.25 * (i + 1) + 1e-9 || tr.hold === 0, `shot ${i} didn't restart the hold`)
    assert.ok(tr.hp >= hp)
    if (caughtUp < 0 && tr.hp - hp < 1.25 * (12 / 0.25) / k.ease) caughtUp = i // the steady strip: dps / ease
  }
  assert.ok(caughtUp >= 0 && caughtUp <= 12, `the Lance chunk drained to the steady strip within ~3 s (shot ${caughtUp})`)
})

test('HP trail: a heal lifts it to the new HP', () => {
  const tr: O.Trail = { hp: 50, hold: 0.2, idle: 0 }
  O.trailStep(tr, 70, 100, 0.016, T.HUD.trail)
  assert.equal(tr.hp, 70)
  assert.equal(tr.hold, 0)
})
