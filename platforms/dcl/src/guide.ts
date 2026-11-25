// World guidance and the objective line's live state (change set 4: onboarding). Pure rules and every string live
// in onboarding.ts; this module only gathers state and moves pooled entities:
//  - lobby: a soft gold beam over the GATE + "GATE · starts the fight", three signposts along the trail;
//  - fight: a gold light pillar + "UPDRAFT ^ <Tier>" over each live updraft out of the tier you stand on while you're
//    below the fight tier; "STOMP" over active runes until you've stomped one.
// Everything is created at setup (after setupLevel: the runes and vents must exist).
import { Entity, TextShape, Transform } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { climb } from './climb'
import { wispBlockedFor } from './companion'
import { GATE_BEAM, SIGNS, TIER_NAMES } from '@shared/spire/layout'
import { padUnderPlayer, runes, ventStates } from './level'
import { cylinder, hide, label, v3 } from './lib'
import {
  fightHint,
  GATE_LABEL,
  kindsUpTo,
  objective,
  Objective,
  SIGN_TEXT,
  STOMP_LABEL,
  updraftLabel
} from '@shared/spire/onboarding'
import { unlocked } from './progression'
import { alpha, HUE } from './palette'
import { potionOnFightTier } from './potions'
import { run } from './state'
import { T } from '@shared/spire/tuning'

// palette.ts: gold = your path (gate, signs, STOMP), mint = updrafts.
const GOLD = HUE.you
const GOLD_SOFT = alpha(HUE.you, 0.14)
const MINT = HUE.updraft
const TEXT_GOLD = Color4.create(1, 0.85, 0.35, 1)
const TEXT_MINT = Color4.create(0.4, 1, 0.75, 1)
const UPDRAFT_POOL = 4 // the most vents out of any one tier
const SIGN_POST_H = 1.6
const SIGN_FONT = 2.4

let gateBeam: Entity
let gateLabel: Entity
const pillars: Entity[] = []
const pillarLabels: Entity[] = []
const stompLabels: Entity[] = []
let shownUpdrafts = '' // key of the vents currently marked (so labels are only rewritten on change)
let clock = 0

function show(e: Entity, pos: { x: number; y: number; z: number }, scale: { x: number; y: number; z: number }) {
  const t = Transform.getMutable(e)
  t.position = v3(pos.x, pos.y, pos.z)
  t.scale = v3(scale.x, scale.y, scale.z)
}

export function setupGuide() {
  const g = GATE_BEAM
  gateBeam = cylinder(v3(g.x, g.y + g.h / 2, g.z), v3(g.r * 2, g.h, g.r * 2), GOLD_SOFT, { glow: true, intensity: 1.5 })
  gateLabel = label(GATE_LABEL, v3(g.x, g.y + 5.5, g.z), 4, TEXT_GOLD)
  SIGNS.forEach((p, i) => {
    cylinder(v3(p.x, p.y + SIGN_POST_H / 2, p.z), v3(0.12, SIGN_POST_H, 0.12), GOLD, { glow: true, intensity: 1.5 })
    const t = SIGN_TEXT[i]
    if (t) label(`${t.title}\n${t.line}`, v3(p.x, p.y + SIGN_POST_H + 0.55, p.z), SIGN_FONT, TEXT_GOLD)
  })
  for (let i = 0; i < UPDRAFT_POOL; i++) {
    pillars.push(cylinder(v3(0, -20, 0), v3(0, 0, 0), MINT, { glow: true, intensity: 3 }))
    const l = label('', v3(0, -20, 0), 4, TEXT_MINT)
    hide(l)
    pillarLabels.push(l)
  }
  runes.forEach(() => {
    const l = label(STOMP_LABEL, v3(0, -20, 0), 4, TEXT_GOLD)
    hide(l)
    stompLabels.push(l)
  })
  resetGuide()
}

export function resetGuide() {
  shownUpdrafts = ''
  for (const e of pillars) hide(e)
  for (const e of pillarLabels) hide(e)
}

/** The tier you're standing on (null in the air or over the abyss). */
const myTier = () => padUnderPlayer()?.tier ?? null

/** Per frame (real time). */
export function updateGuide(dt: number) {
  if (!gateBeam) return
  clock += dt
  // Lobby: the gate beam and its label.
  const g = GATE_BEAM
  if (run.flow === 'lobby') {
    show(gateBeam, v3(g.x, g.y + g.h / 2, g.z), v3(g.r * 2 * (1 + 0.06 * Math.sin(clock * 2)), g.h, g.r * 2))
    show(gateLabel, v3(g.x, g.y + 5.5 + 0.15 * Math.sin(clock * 1.5), g.z), v3(1, 1, 1))
  } else {
    hide(gateBeam)
    hide(gateLabel)
  }
  updateUpdrafts()
  // "STOMP" over active runes until you've stomped one this run.
  runes.forEach((r, i) => {
    const l = stompLabels[i]
    if (!r.active || run.stats.stomps > 0 || run.flow !== 'fight') return hide(l)
    show(l, v3(r.x, r.y + 2.4 + 0.1 * Math.sin(clock * 4), r.z), v3(1, 1, 1))
  })
}

/** Gold pillars + labels over the live updrafts out of the tier you stand on, while you're below the fight tier. */
function updateUpdrafts() {
  const tier = myTier()
  if (tier === null && run.flow === 'fight') return // mid-air (riding a column): keep what's shown
  const want =
    run.flow === 'fight' && tier !== null && tier >= 0 && (tier < climb.fightTier || !climb.arrived)
      ? ventStates().filter((v) => v.active && v.tier === tier && v.to > tier && v.to <= climb.fightTier)
      : []
  const key = want.map((v) => `${v.x.toFixed(1)},${v.z.toFixed(1)}`).join('|')
  if (key === shownUpdrafts) return
  shownUpdrafts = key
  for (let i = 0; i < UPDRAFT_POOL; i++) {
    const v = want[i]
    if (!v) {
      hide(pillars[i])
      hide(pillarLabels[i])
      continue
    }
    const h = v.h + 4
    show(pillars[i], v3(v.x, v.y + h / 2, v.z), v3(0.3, h, 0.3))
    TextShape.getMutable(pillarLabels[i]).text = updraftLabel(TIER_NAMES[v.to])
    show(pillarLabels[i], v3(v.x, v.y + 3.2, v.z), v3(1, 1, 1))
  }
}

/** The objective line for the HUD right now (onboarding.objective with live state), or null. */
export function currentObjective(): Objective {
  const pad = padUnderPlayer()
  const crackling = pad && pad.tier >= 0 && climb.charges[pad.tier] === 'crackle'
  const hint = fightHint(
    {
      kinds: kindsUpTo(T.STORM_PHASES, run.stage),
      wardUnlocked: unlocked('ward'),
      lanceUnlocked: unlocked('lance'),
      sunflareUnlocked: unlocked('sunflare'),
      wispBlockedFor: run.wisp ? wispBlockedFor() : 0,
      hpFrac: run.maxHp > 0 ? run.hp / run.maxHp : 1,
      potionHere: potionOnFightTier()
    },
    run.stats.elapsed,
    { rotateSeconds: T.HINT_ROTATE_SECONDS, blockedSeconds: T.WISP_BLOCKED_HINT, lowHp: T.LOW_HP_HINT }
  )
  return objective({
    flow: run.flow,
    picking: run.picks.length > 0,
    onCharged: run.onCharged,
    belowFightTier: !climb.arrived || (!!pad && pad.tier < climb.fightTier),
    fightTierName: TIER_NAMES[climb.fightTier],
    crackleLeft: crackling ? Math.max(0, T.CHARGE_DELAY - climb.sinceAdvance) : 0,
    overload: run.overload > 0,
    wispOn: run.wisp,
    hint
  })
}
