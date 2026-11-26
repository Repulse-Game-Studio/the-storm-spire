// HUD states for the preview. Each scenario resets the game state, sets fake data with the real helpers and
// strings (banner, warnFor, say, castLine, BANNERS…), and may adjust things every frame (`hold`) to keep a moment
// on screen. The real hud/ code then draws it. `loop` (seconds) replays an animated moment.
import { Color4 } from './shim/math'
import { cast } from './shim/stormkit'
import { objectiveState } from './shim/guide'
import { castTips } from '../../platforms/dcl/src/hud/boss'
import { banner, bossHitFeed, hud, hurtFeed, popSkill, run, say, screen, seenWarnings, warnFor, warning } from '../../platforms/dcl/src/state'
import { BANNERS, castLine, CastCtx, CastKind } from '../../shared/src/spire/onboarding'
import { TIER_NAMES } from '../../shared/src/spire/layout'
import { AbilityId, T, TalentId } from '../../shared/src/spire/tuning'

export type Plate = 'fight' | 'fight2' | 'lobby'
export type Scenario = {
  id: string
  group: string
  title: string
  note?: string
  plate: Plate
  /** Seconds of one replay; absent = a held state that keeps running live (pulses, the wisp ring). */
  loop?: number
  /** Where the page starts the clock (past the HUD's fade-in for held states). */
  start?: number
  setup: () => void
  hold?: (t: number, dt: number) => void
}

const maxHpAt = (level: number, stormhide = 0) => T.PLAYER_HP + T.HP_PER_LEVEL * (level - 1) + T.TALLOWSKIN_HP * stormhide

/** A fight in progress: phase `stage`, boss at `boss` of its HP, the player at `level` with `hp` of max. */
function fight(o: { stage: number; boss: number; level: number; hp?: number; time?: number; xp?: number; talents?: Partial<Record<TalentId, number>> }) {
  run.flow = 'fight'
  run.stage = o.stage
  run.bossHp = T.BOSS_HP * o.boss
  run.level = o.level
  for (const [k, v] of Object.entries(o.talents ?? {})) run.talents[k as TalentId] = v
  run.maxHp = maxHpAt(o.level, run.talents.tallowskin)
  run.hp = run.maxHp * (o.hp ?? 0.8)
  run.timeLeft = o.time ?? 192
  run.xp = Math.round((T.XP_TO_NEXT[o.level - 1] ?? 0) * (o.xp ?? 0.4))
  run.stats.phaseReached = o.stage
  screen.titleT = 0
}

const CTX: CastCtx = { ward: true, clap: 'single', bolts: 1, orbs: 1, twinSweep: false }

/** Start a cast the way stormkit does (the cast slot reads `cast`). */
function startCast(kind: CastKind, len: number, ctx: Partial<CastCtx> = {}) {
  const line = castLine(kind, { ...CTX, ...ctx })
  cast.state = 'cast'
  cast.t = 0
  cast.len = len
  cast.kinds = [kind]
  cast.name = line.name
  cast.key = line.key ?? ''
  cast.todo = line.todo
}

/** Run a cast: telegraph for `len` s, live for `live` s, then off. */
function runCast(t: number, dt: number, len: number, live: number) {
  if (cast.state === 'off') return
  cast.t = Math.min(len, cast.t + dt)
  if (t >= len) cast.state = t < len + live ? 'live' : 'off'
}

const phaseBanner = (i: number) =>
  banner(T.STORM_PHASES[i].name.toUpperCase(), BANNERS.phaseSub[i] ?? '', Color4.create(0.75, 0.5, 1, 1), T.PHASE_BANNER_SECONDS, BANNERS.phase(i + 1), true)

const deadStats = () => {
  Object.assign(run.stats, {
    elapsed: 188,
    damageDealt: 3010,
    wispShots: 612,
    wispHits: 540,
    crits: 61,
    weakSpots: 38,
    parries: 3,
    stomps: 4,
    shardlings: 9,
    hitsTaken: 11,
    damageTaken: 214,
    potions: 1,
    lances: 5,
    lanceHits: 3,
    dashes: 7,
    sweepsJumped: 2,
    ringsJumped: 6,
    skyfallsDodged: 0,
    dodges: 14,
    washBacks: 1
  })
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'lobby',
    group: 'Lobby',
    title: 'Lobby title',
    plate: 'lobby',
    start: 1,
    setup: () => {
      run.flow = 'lobby'
      screen.titleT = T.TITLE_CARD_SECONDS
    },
    hold: () => (screen.titleT = T.TITLE_CARD_SECONDS)
  },
  {
    id: 'fight-connected',
    group: 'Fight',
    title: 'Fight HUD',
    note: 'Phase 2 (Squall), boss at 78 %, level 4, nothing casting.',
    plate: 'fight',
    start: 1,
    setup: () => fight({ stage: 1, boss: 0.78, level: 4, hp: 0.82 })
  },
  {
    id: 'boss-hit',
    group: 'Fight',
    title: 'Boss hit during a cast (weak spot)',
    note: 'A weak-spot hit every 2 s during a cast: the lost part shows red, holds, then slides down.',
    plate: 'fight2',
    loop: 2,
    start: 0,
    setup: () => {
      fight({ stage: 2, boss: 0.5, level: 5, hp: 0.7 })
      startCast('sweep', 99)
    },
    hold: (t) => {
      if (t < 0.02) {
        const before = run.bossHp
        run.bossHp -= T.BOSS_HP * 0.03
        bossHitFeed(before, true)
      }
    }
  },
  {
    id: 'boss-wisp-stream',
    group: 'Fight',
    title: 'Boss under steady wisp fire',
    note: 'A wisp hit every 0.25 s for 3 s, then a 2 s pause: the red part trails the fill as a steady strip and never restarts, then catches up.',
    plate: 'fight',
    loop: 5,
    start: 0,
    setup: () => fight({ stage: 1, boss: 0.7, level: 9, hp: 0.8 }),
    hold: (t, dt) => {
      if (t > 3) return
      const tick = Math.floor(t / 0.25) !== Math.floor((t - dt) / 0.25)
      if (tick || t < dt) {
        const before = run.bossHp
        run.bossHp -= T.BOSS_HP * 0.006
        bossHitFeed(before, false)
      }
    }
  },
  {
    id: 'boss-stagger',
    group: 'Fight',
    title: 'Boss staggered',
    plate: 'fight',
    start: 1,
    setup: () => fight({ stage: 2, boss: 0.5, level: 5, hp: 0.7 }),
    hold: () => (run.stagger = 2)
  },
  {
    id: 'cast-orb',
    group: 'Cast slot',
    title: 'Cast, first time (tip in the middle)',
    note: 'The cast bar under the boss bar fills over 2.2 s, then 0.5 s live (NOW, the name flickers). First cast of this attack, so its how-to tip shows in the middle.',
    plate: 'fight',
    loop: 3.4,
    setup: () => {
      fight({ stage: 2, boss: 0.55, level: 5, hp: 0.74 })
      startCast('orb', 2.2, { orbs: 2 })
    },
    hold: (t, dt) => runCast(t, dt, 2.2, 0.5)
  },
  {
    id: 'cast-orb-seen',
    group: 'Cast slot',
    title: 'Cast, tip already seen',
    note: 'Third cast of Storm Orbs: only the cast bar, no tip.',
    plate: 'fight',
    loop: 3.4,
    setup: () => {
      fight({ stage: 2, boss: 0.55, level: 5, hp: 0.74 })
      startCast('orb', 2.2, { orbs: 2 })
      castTips.seen[cast.todo] = T.HUD.castTips
    },
    hold: (t, dt) => runCast(t, dt, 2.2, 0.5)
  },
  {
    id: 'cast-clap',
    group: 'Cast slot',
    title: 'Cast, long line (Tall Thunderclap)',
    plate: 'fight2',
    loop: 3.4,
    setup: () => {
      fight({ stage: 3, boss: 0.28, level: 6, hp: 0.6 })
      startCast('clap', 2.2, { clap: 'tall' })
    },
    hold: (t, dt) => runCast(t, dt, 2.2, 0.5)
  },
  {
    id: 'warn-charging',
    group: 'Cast slot',
    title: 'Warning (tier charging, orange, countdown)',
    note: 'First showing, so the second line is the slightly longer first-time hint.',
    plate: 'fight',
    loop: 4,
    setup: () => {
      fight({ stage: 1, boss: 0.86, level: 3, hp: 0.9 })
      warnFor('charging', `${TIER_NAMES[0].toUpperCase()} CHARGING`, 'Ride an updraft up', 4, 'orange')
    },
    hold: (_t, dt) => (warning.t = Math.max(0, warning.t - dt))
  },
  {
    id: 'warn-gust',
    group: 'Cast slot',
    title: 'Warning (gust, seen before: short line)',
    plate: 'fight2',
    loop: T.GUST_WARN + 0.6,
    setup: () => {
      fight({ stage: 2, boss: 0.6, level: 5, hp: 0.7 })
      seenWarnings.add('gust')
      warnFor('gust', 'GUST from the north', 'Step inward', T.GUST_WARN, 'orange')
    },
    hold: (_t, dt) => (warning.t = Math.max(0, warning.t - dt))
  },
  {
    id: 'status',
    group: 'Cast slot',
    title: 'Status line',
    note: 'A status line under the cast slot (here a wash-back), fading out.',
    plate: 'fight',
    loop: 3.5,
    setup: () => {
      fight({ stage: 1, boss: 0.84, level: 3, hp: 0.95, xp: 0.05 })
      say(`Washed back to the ${TIER_NAMES[1]} (\u2212${T.WASH_DAMAGE} HP)`, 3)
    },
    hold: (_t, dt) => {
      screen.statusT -= dt
    }
  },
  {
    id: 'objective',
    group: 'Cast slot',
    title: 'Objective (on charged stone, red)',
    plate: 'fight2',
    start: 1,
    setup: () => {
      fight({ stage: 2, boss: 0.6, level: 5, hp: 0.55 })
      objectiveState.onCharged = true
      run.onCharged = true
    }
  },
  {
    id: 'low-hp',
    group: 'Player',
    title: 'Low HP (under 30 %)',
    note: 'Magenta pulsing bar and number, red edge vignette. A hit lands every 2.5 s (red lost part on the bar).',
    plate: 'fight',
    loop: 2.5,
    start: 0,
    setup: () => {
      fight({ stage: 3, boss: 0.22, level: 6, hp: 0.31, time: 64 })
    },
    hold: (t) => {
      if (t > 0.4 && run.hp / run.maxHp > 0.2) {
        hurtFeed(run.hp, 18)
        run.hp -= 18
      }
    }
  },
  {
    id: 'cooldowns',
    group: 'Player',
    title: 'Abilities on cooldown + wisp state',
    note: 'Level 6, Sunfire path with Lightning Rod: Ward 2.4 s, Dash 0.7 s, Lance 11 s (held still); the medallion ring in the Sunfire colour, BURN and ROD over it.',
    plate: 'fight2',
    start: 1,
    setup: () => {
      fight({ stage: 3, boss: 0.3, level: 6, hp: 0.7, time: 25, talents: { sunfire: 1, lightningrod: 1 } })
      run.burnStacks = 3
      run.rodCharges = 2
    },
    hold: () => {
      const cds: Record<AbilityId, number> = { ward: 2.4, dash: 0.7, lance: 11 }
      Object.assign(run.cooldowns, cds)
    }
  },
  {
    id: 'pop-lance',
    group: 'Player',
    title: 'Skill pop + lance charge',
    note: 'PARRY over the avatar, and the inked lance filling with light past its minimum notches, then flashing when full.',
    plate: 'fight',
    loop: 1.8,
    setup: () => {
      fight({ stage: 2, boss: 0.5, level: 5, hp: 0.8 })
      popSkill('parry')
      run.lanceCharge = 0
    },
    hold: (t) => {
      run.lanceCharge = Math.min(T.LANCE_MAX_CHARGE, t)
      hud.pop.t = Math.max(0, T.POP_SECONDS - t)
    }
  },
  {
    id: 'phase',
    group: 'Moments',
    title: 'Phase change (animated)',
    note: 'Phase 3, Tempest: the ink strike grows across, one white flash, the name pops in on its stroke.',
    plate: 'fight',
    loop: T.PHASE_BANNER_SECONDS + 0.8,
    setup: () => {
      fight({ stage: 2, boss: 0.64, level: 5, hp: 0.8 })
      phaseBanner(2)
    },
    hold: (_t, dt) => (screen.bannerT = Math.max(0, screen.bannerT - dt))
  },
  {
    id: 'overload',
    group: 'Moments',
    title: 'Overload (banner, then the gold warning)',
    plate: 'fight2',
    loop: 5,
    setup: () => {
      fight({ stage: 1, boss: 0.9, level: 4, hp: 0.8 })
      run.overload = T.OVERLOAD_SECONDS
      banner(BANNERS.overload, BANNERS.overloadSub(T.OVERLOAD_DAMAGE_MUL), Color4.create(0.6, 0.95, 1, 1), 3)
      warnFor('overload', 'OVERLOAD', 'Stomp the runes', T.OVERLOAD_SECONDS, 'gold')
    },
    hold: (_t, dt) => {
      screen.bannerT = Math.max(0, screen.bannerT - dt)
      warning.t = Math.max(0, warning.t - dt)
      run.overload = Math.max(0, run.overload - dt)
    }
  },
  {
    id: 'levelup',
    group: 'Moments',
    title: 'Level-up cards',
    note: 'Level 5, two picks pending, middle card highlighted. The cards rise in; from 2 s E is held on the middle card.',
    plate: 'fight',
    loop: 4,
    setup: () => {
      fight({ stage: 2, boss: 0.6, level: 5, hp: 0.8, xp: 0.1, talents: { wispedge: 1, keen: 2 } })
      run.picks = ['wispedge', 'keen', 'perfectward']
      run.pickHighlight = 1
      run.pendingPicks = 2
    },
    hold: (t) => {
      run.pickHold = t > 2 ? t - 2 : -1
    }
  },
  {
    id: 'levelup-aspect',
    group: 'Moments',
    title: 'Level-up: choose your wisp',
    note: 'The level-2 pick: the three wisp paths (WISP PATH tags) under CHOOSE YOUR WISP!',
    plate: 'fight',
    start: 1,
    setup: () => {
      fight({ stage: 0, boss: 0.95, level: 2, hp: 1, xp: 0.05 })
      run.picks = ['sunfire', 'prism', 'swarm']
      run.pickHighlight = 0
      run.pendingPicks = 1
    }
  },
  {
    id: 'levelup-tags',
    group: 'Moments',
    title: 'Level-up: tagged cards',
    note: 'An evolution, a path card and a risky card, each with its tag.',
    plate: 'fight2',
    start: 1,
    setup: () => {
      fight({ stage: 2, boss: 0.55, level: 6, hp: 0.8, xp: 0.1, talents: { sunfire: 1, splitspark: 3, keen: 3 } })
      run.picks = ['chainspark', 'kindle', 'glasswisp']
      run.pickHighlight = 1
      run.pendingPicks = 1
    }
  },
  {
    id: 'dead',
    group: 'End',
    title: 'Death screen',
    plate: 'fight2',
    start: 0.5,
    setup: () => {
      fight({ stage: 2, boss: 0.46, level: 5, hp: 0, time: 112, talents: { wispedge: 2, keen: 1, tallowskin: 1 } })
      deadStats()
      run.flow = 'dead'
      run.endDelay = 0
      run.deathReason = 'A storm orb blew you off your feet.'
      run.bestScore = 11240
    }
  },
  {
    id: 'won',
    group: 'End',
    title: 'Win screen',
    plate: 'fight',
    start: 0.5,
    setup: () => {
      fight({ stage: 3, boss: 0, level: 7, hp: 0.62, time: 54, talents: { wispedge: 3, keen: 2, splitspark: 1, prismheart: 1 } })
      deadStats()
      Object.assign(run.stats, { damageDealt: T.BOSS_HP, elapsed: 246, phaseReached: 3, parries: 6, hitsTaken: 7, damageTaken: 214, skyfallsDodged: 2, dodges: 14, weakSpots: 38, lanceHits: 3, stomps: 4, shardlings: 9, washBacks: 1 })
      run.flow = 'won'
      run.endDelay = 0
      run.bestWinLeft = 54
      run.bestScore = 17880
    }
  },
  {
    id: 'win-banner',
    group: 'End',
    title: 'Win banner (before the end screen)',
    plate: 'fight',
    loop: 3.6,
    setup: () => {
      fight({ stage: 3, boss: 0, level: 7, hp: 0.62, time: 54 })
      run.flow = 'won'
      run.endDelay = 3
      banner(BANNERS.win, BANNERS.winSub, Color4.create(0.6, 0.95, 1, 1), 3, BANNERS.winKicker)
    },
    hold: (_t, dt) => {
      screen.bannerT = Math.max(0, screen.bannerT - dt)
      run.endDelay = Math.max(0.01, run.endDelay - dt)
    }
  }
]
