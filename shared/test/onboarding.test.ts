import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as O from '../src/spire/onboarding.ts'
import { T } from '../src/spire/tuning.ts'

const base: O.ObjectiveState = {
  flow: 'fight',
  picking: false,
  onCharged: false,
  belowFightTier: false,
  fightTierName: 'Gallery',
  crackleLeft: 0,
  overload: false,
  wispOn: true,
  hint: 'a hint'
}
const obj = (o: Partial<O.ObjectiveState>) => O.objective({ ...base, ...o })

test('objective: each branch, in priority order (first match wins)', () => {
  // 1. lobby beats everything
  assert.deepEqual(obj({ flow: 'lobby', picking: true, onCharged: true, overload: true })?.text, 'Climb the trail to the GATE')
  // 2. dead / won: nothing
  assert.equal(obj({ flow: 'dead', picking: true }), null)
  assert.equal(obj({ flow: 'won' }), null)
  // 3. the picker beats the danger lines
  assert.equal(obj({ picking: true, onCharged: true, belowFightTier: true, overload: true })?.text, 'Pick an upgrade (1 / 2 / 3)')
  // 4. charged stone
  const c = obj({ onCharged: true, belowFightTier: true, overload: true })
  assert.equal(c?.text, 'GET OFF THE CHARGED STONE — ride an updraft up')
  assert.equal(c?.tone, 'red')
  // 5. climbing, with and without a crackling tier underfoot
  assert.equal(obj({ belowFightTier: true, overload: true })?.text, 'Ride a glowing UPDRAFT up to the Gallery')
  assert.equal(obj({ belowFightTier: true, crackleLeft: 4.2 })?.sub, 'This tier charges in 5 s')
  assert.equal(obj({ belowFightTier: true })?.tone, 'orange')
  // 6. overload
  assert.equal(obj({ overload: true })?.text, 'OVERLOAD — stomp the glowing runes (jump and land on them)')
  // 7. fighting: the wisp line and the hint
  const f = obj({})
  assert.equal(f?.text, 'Survive — your wisp is firing')
  assert.equal(f?.sub, 'a hint')
  assert.equal(f?.tone, 'gold')
  assert.equal(obj({ wispOn: false })?.text, 'Survive (debug: wisp off)')
})

const hs = (o: Partial<O.HintState>): O.HintState => ({
  kinds: O.kindsUpTo(T.STORM_PHASES, 0),
  wardUnlocked: false,
  lanceUnlocked: false,
  sunflareUnlocked: false,
  wispBlockedFor: 0,
  hpFrac: 1,
  potionHere: true,
  ...o
})
const P = { rotateSeconds: T.HINT_ROTATE_SECONDS, blockedSeconds: T.WISP_BLOCKED_HINT, lowHp: T.LOW_HP_HINT }
const all = (s: O.HintState) => {
  const out = new Set<string>()
  for (let t = 0; t < 600; t += 1) out.add(O.fightHint(s, t, P))
  return [...out]
}

test('hints never offer something not in the fight yet', () => {
  // Phase 1, level 1: no Ward (sidestep instead of F), no Skyfall, no Sweep, no Shardlings, no Lance.
  const p1 = all(hs({}))
  assert.ok(p1.some((h) => h.includes('run sideways')))
  assert.ok(!p1.some((h) => h.includes('press F')))
  assert.ok(!p1.some((h) => /SKYFALL/i.test(h)))
  assert.ok(!p1.some((h) => /Sweep|Shardlings|Lance|Dawnbreak/.test(h)))
  // Ward unlocked: F, not sidestep.
  const w = all(hs({ wardUnlocked: true }))
  assert.ok(w.some((h) => h.includes('press F')) && !w.some((h) => h.includes('run sideways')))
  // Phase 2 adds the sweep and Shardlings but still no Skyfall; phase 3 adds Skyfall.
  const p2 = all(hs({ kinds: O.kindsUpTo(T.STORM_PHASES, 1) }))
  assert.ok(p2.some((h) => h.includes('Sweep')) && !p2.some((h) => /SKYFALL/i.test(h)))
  const p3 = all(hs({ kinds: O.kindsUpTo(T.STORM_PHASES, 2) }))
  assert.ok(p3.some((h) => /SKYFALL/i.test(h) && h.includes('red circle')))
  // No mirrors any more: the lightning hint is about the disc.
  assert.ok(p1.some((h) => h.includes('red disc')) && !p1.some((h) => /mirror/i.test(h)))
  // Unlocks.
  assert.ok(all(hs({ lanceUnlocked: true })).some((h) => h.includes('Lance')))
  assert.ok(all(hs({ sunflareUnlocked: true })).some((h) => h.includes('Dawnbreak')))
})

test('hints rotate every HINT_ROTATE_SECONDS; priority hints win', () => {
  const s = hs({ wardUnlocked: true })
  const list = O.fightHints(s)
  assert.ok(list.length >= 3)
  assert.equal(O.fightHint(s, 0, P), list[0])
  assert.equal(O.fightHint(s, P.rotateSeconds - 0.01, P), list[0])
  assert.equal(O.fightHint(s, P.rotateSeconds, P), list[1])
  assert.equal(O.fightHint(s, P.rotateSeconds * list.length, P), list[0]) // wraps
  assert.equal(O.fightHint(hs({ wispBlockedFor: P.blockedSeconds + 0.1 }), 0, P), "Out of sight? Your wisp can't fire through cover")
  assert.notEqual(O.fightHint(hs({ wispBlockedFor: P.blockedSeconds - 0.1 }), 0, P), "Out of sight? Your wisp can't fire through cover")
  assert.equal(O.fightHint(hs({ hpFrac: 0.2, potionHere: true }), 0, P), 'Low HP — grab the green potion on this tier')
  assert.notEqual(O.fightHint(hs({ hpFrac: 0.2, potionHere: false }), 0, P), 'Low HP — grab the green potion on this tier')
})

test('kindsUpTo: Skyfall first appears in phase 3, the sweep and Shardlings in phase 2', () => {
  assert.ok(!O.kindsUpTo(T.STORM_PHASES, 0).includes('skyfall'))
  assert.ok(!O.kindsUpTo(T.STORM_PHASES, 1).includes('skyfall'))
  assert.ok(O.kindsUpTo(T.STORM_PHASES, 2).includes('skyfall'))
  assert.ok(!O.kindsUpTo(T.STORM_PHASES, 0).includes('sweep') && O.kindsUpTo(T.STORM_PHASES, 1).includes('sweep'))
  assert.ok(O.kindsUpTo(T.STORM_PHASES, 0).includes('bolts') && O.kindsUpTo(T.STORM_PHASES, 0).includes('orb'))
})

test('first-time warning lines: long once per run, short after', () => {
  const seen = new Set<string>()
  const first = O.warnSub('gust', 'short', seen)
  assert.ok(first.startsWith('FIRST TIME'))
  seen.add('gust')
  assert.equal(O.warnSub('gust', 'short', seen), 'short')
  for (const [k, v] of Object.entries(O.FIRST_TIME)) {
    assert.ok(v.startsWith('FIRST TIME'), k)
    assert.ok(v.length <= 110, `${k}: ${v.length} chars`)
  }
  // Attacks are taught by their cast bar line, not a FIRST TIME line.
  assert.deepEqual(Object.keys(O.FIRST_TIME).sort(), ['charging', 'gust', 'overload'])
})

test('every unlockable ability has a toast; title card and signs are short', () => {
  for (const id of T.ABILITY_ORDER) if (T.ABILITIES[id].unlock > 1) assert.ok(O.UNLOCK_TOAST[id], id)
  assert.equal(O.UNLOCK_TOAST.ward, 'Grounding Ward unlocked — press F as an orb reaches you')
  assert.equal(O.TITLE_CARD.lines.length, 3)
  assert.equal(O.SIGN_TEXT.length, 3)
  for (const s of O.SIGN_TEXT) {
    const words = s.title.split(/\s+/).filter((w) => /[a-z]/i.test(w)).length
    assert.ok(words <= 6, `${s.title}: ${words} words`)
  }
})

test('castLine: every attack has a name and a few words on what to do', () => {
  const ctx = { ward: false, clap: 'single' as const, bolts: 1, orbs: 1, twinSweep: false }
  const kinds = ['bolts', 'orb', 'clap', 'sweep', 'shards', 'skyfall'] as const
  for (const k of kinds) {
    const l = O.castLine(k, ctx)
    assert.ok(l.name.length > 0 && l.todo.length > 0, k)
    assert.ok(l.todo.length <= 36, `${k}: "${l.todo}" is ${l.todo.length} chars`) // one short line on the HUD
  }
  assert.equal(O.castLine('bolts', ctx).todo, 'Step off the red disc')
  assert.equal(O.castLine('bolts', { ...ctx, bolts: 3 }).name, 'LIGHTNING x3')
  assert.ok(!O.castLine('orb', ctx).todo.includes('F'))
  assert.ok(O.castLine('orb', { ...ctx, ward: true }).todo.includes('Press F'))
  const tall = O.castLine('clap', { ...ctx, clap: 'tall' })
  assert.ok(tall.todo.includes('DOUBLE') && tall.todo.includes('violet'))
  assert.ok(O.castLine('clap', ctx).todo.includes('cyan'))
  assert.ok(O.castLine('skyfall', ctx).todo.includes('red circle'))
})
