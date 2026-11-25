// World guidance and the objective tracker's live state. Pure rules and every string live in onboarding.ts; this
// module only gathers state and moves pooled entities. No text in the world: the cues are flat image markers
// (docs/GAME.md, "World cues"):
//  - lobby: a soft gold beam over the GATE with the gate marker bobbing inside it;
//  - fight: a mint light pillar + an updraft marker over each live updraft out of the tier you stand on while you're
//    below the fight tier; a stomp marker over active runes until you've stomped one; a shelter marker over every
//    shelter of the fight tier while a Skyfall is on the cast bar.
// Everything is created at setup (after setupLevel: the runes and vents must exist).
import { Entity, Transform } from '@dcl/sdk/ecs'
import { climb } from './climb'
import { GATE_BEAM, SHELTERS, TIER_NAMES, TIER_Y } from '@shared/spire/layout'
import { shelterParts } from '@shared/spire/arena'
import { padUnderPlayer, runes, ventStates } from './level'
import { cylinder, hide, marker, markerTexture, v3 } from './lib'
import { objective, Objective } from '@shared/spire/onboarding'
import { alpha, HUE } from './palette'
import { run } from './state'
import { cast } from './stormkit'
import { ui } from './hud/art'
import { T } from '@shared/spire/tuning'

// palette.ts: gold = your path (gate, runes), mint = updrafts, white = Skyfall shelter.
const GOLD_SOFT = alpha(HUE.you, 0.14)
const MINT = HUE.updraft
const UPDRAFT_POOL = 4 // the most vents out of any one tier

type Marker = { e: Entity; size: number }
let gateBeam: Entity
let gateMark: Marker
const pillars: Entity[] = []
const updraftMarks: Marker[] = []
const stompMarks: Marker[] = []
/** Per tier: the shelter tops (x, roof top y, z). */
const shelterTops: { x: number; y: number; z: number }[][] = []
const shelterMarks: Marker[] = []
let textured = false
let shownUpdrafts = '' // key of the vents currently marked (only moved on change)
let clock = 0

function show(e: Entity, pos: { x: number; y: number; z: number }, size: number) {
  const t = Transform.getMutable(e)
  t.position = v3(pos.x, pos.y, pos.z)
  t.scale = v3(size, size, size)
}
/** A marker shows only once its art is in the scene (until then the beam and pillars carry the cue alone). */
const showMark = (m: Marker, pos: { x: number; y: number; z: number }) => (textured ? show(m.e, pos, m.size) : hide(m.e))

export function setupGuide() {
  const g = GATE_BEAM
  gateBeam = cylinder(v3(g.x, g.y + g.h / 2, g.z), v3(g.r * 2, g.h, g.r * 2), GOLD_SOFT, { glow: true, intensity: 1.5 })
  gateMark = marker(1.6)
  for (let i = 0; i < UPDRAFT_POOL; i++) {
    pillars.push(cylinder(v3(0, -20, 0), v3(0, 0, 0), MINT, { glow: true, intensity: 3 }))
    updraftMarks.push(marker(1.4))
  }
  runes.forEach(() => stompMarks.push(marker(1.2)))
  TIER_Y.forEach((_y, t) => {
    shelterTops[t] = SHELTERS.filter((s) => s.tier === t).map((s) => {
      const parts = shelterParts(s, TIER_Y)
      const roof = parts.filter((p) => p.part === 'roof')
      const top = (roof.length ? roof : parts).reduce((a, p) => (p.y + p.h / 2 > a.y + a.h / 2 ? p : a))
      return { x: top.x, y: top.y + top.h / 2, z: top.z }
    })
  })
  const most = Math.max(0, ...shelterTops.map((l) => l.length))
  for (let i = 0; i < most; i++) shelterMarks.push(marker(1.6))
  resetGuide()
}

export function resetGuide() {
  shownUpdrafts = ''
  for (const e of pillars) hide(e)
  for (const m of [...updraftMarks, ...stompMarks, ...shelterMarks]) hide(m.e)
}

/** Give the markers their textures once the scene's content list says the art is there. */
function applyTextures() {
  if (textured) return
  const tex = { gate: ui('mark_gate'), updraft: ui('mark_updraft'), stomp: ui('mark_stomp'), shelter: ui('mark_shelter') }
  if (!tex.gate || !tex.updraft || !tex.stomp || !tex.shelter) return
  markerTexture(gateMark.e, tex.gate)
  for (const m of updraftMarks) markerTexture(m.e, tex.updraft)
  for (const m of stompMarks) markerTexture(m.e, tex.stomp)
  for (const m of shelterMarks) markerTexture(m.e, tex.shelter)
  textured = true
  shownUpdrafts = '' // re-place the updraft markers with their art
}

/** The tier you're standing on (null in the air or over the abyss). */
const myTier = () => padUnderPlayer()?.tier ?? null

/** Per frame (real time). */
export function updateGuide(dt: number) {
  if (!gateBeam) return
  clock += dt
  applyTextures()
  const g = GATE_BEAM
  if (run.flow === 'lobby') {
    show(gateBeam, v3(g.x, g.y + g.h / 2, g.z), 1)
    Transform.getMutable(gateBeam).scale = v3(g.r * 2 * (1 + 0.06 * Math.sin(clock * 2)), g.h, g.r * 2)
    showMark(gateMark, v3(g.x, g.y + 5.5 + 0.15 * Math.sin(clock * 1.5), g.z))
  } else {
    hide(gateBeam)
    hide(gateMark.e)
  }
  updateUpdrafts()
  // Stomp markers over active runes until you've stomped one this run.
  runes.forEach((r, i) => {
    const m = stompMarks[i]
    if (!r.active || run.stats.stomps > 0 || run.flow !== 'fight') return hide(m.e)
    showMark(m, v3(r.x, r.y + 2.4 + 0.1 * Math.sin(clock * 8), r.z))
  })
  // Shelter markers while a Skyfall is on the cast bar, pulsing at 2 Hz.
  const sky = run.flow === 'fight' && cast.state !== 'off' && cast.kinds.includes('skyfall')
  const tops = sky ? shelterTops[climb.fightTier] ?? [] : []
  const k = 1 + 0.12 * Math.sin(clock * Math.PI * 4)
  shelterMarks.forEach((m, i) => {
    const p = tops[i]
    if (!p || !textured) return hide(m.e)
    show(m.e, v3(p.x, p.y + 1.2, p.z), m.size * k)
  })
}

/** Mint pillars + updraft markers over the live updrafts out of the tier you stand on, while you're below the fight tier. */
function updateUpdrafts() {
  const tier = myTier()
  if (tier === null && run.flow === 'fight') return // mid-air (riding a column): keep what's shown
  const want =
    run.flow === 'fight' && tier !== null && tier >= 0 && (tier < climb.fightTier || !climb.arrived)
      ? ventStates().filter((v) => v.active && v.tier === tier && v.to > tier && v.to <= climb.fightTier)
      : []
  const key = want.map((v) => `${v.x.toFixed(1)},${v.z.toFixed(1)}`).join('|')
  if (key === shownUpdrafts) {
    // The marker rises 0.5 m and loops every second.
    want.forEach((v, i) => showMark(updraftMarks[i], v3(v.x, v.y + 3.2 + ((clock % 1) * 0.5), v.z)))
    return
  }
  shownUpdrafts = key
  for (let i = 0; i < UPDRAFT_POOL; i++) {
    const v = want[i]
    if (!v) {
      hide(pillars[i])
      hide(updraftMarks[i].e)
      continue
    }
    const h = v.h + 4
    show(pillars[i], v3(v.x, v.y + h / 2, v.z), 1)
    Transform.getMutable(pillars[i]).scale = v3(0.3, h, 0.3)
    showMark(updraftMarks[i], v3(v.x, v.y + 3.2, v.z))
  }
}

/** The urgent line for the HUD's cast slot right now (onboarding.objective with live state), or null. */
export function currentObjective(): Objective {
  const pad = padUnderPlayer()
  const crackling = pad && pad.tier >= 0 && climb.charges[pad.tier] === 'crackle'
  return objective({
    flow: run.flow,
    onCharged: run.onCharged,
    belowFightTier: !climb.arrived || (!!pad && pad.tier < climb.fightTier),
    fightTierName: TIER_NAMES[climb.fightTier],
    crackleLeft: crackling ? Math.max(0, T.CHARGE_DELAY - climb.sinceAdvance) : 0,
    overload: run.overload > 0
  })
}
