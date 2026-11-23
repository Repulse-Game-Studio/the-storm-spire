// The sinkhole: concentric tiers of box segments, sliding floor panels, the pit,
// the start platform. Also the 0:00 collapse (tiers tween down toward the centre) and its reset.
import { EasingFunction, Entity, Transform, Tween, TweenLoop, TweenSequence } from '@dcl/sdk/ecs'
import { Color4, Quaternion } from '@dcl/sdk/math'
import { CENTER, CFG, PANEL_TIERS, PIT_R, RIM, SEGMENTS, START_POS, TIERS } from './config'
import { box, cylinder, label, rgb, V3, v3 } from './lib'

type Piece = { e: Entity; home: V3; slide?: { a: V3; b: V3 } }
const pieces: Piece[] = []

const TIER_COLORS = [rgb(0.32, 0.27, 0.24), rgb(0.4, 0.34, 0.28), rgb(0.48, 0.41, 0.33), rgb(0.56, 0.5, 0.42)]
const PANEL_COLOR = rgb(0.95, 0.55, 0.15)

function slideTween(p: Piece) {
  if (!p.slide) return
  Transform.getMutable(p.e).position = { ...p.slide.a }
  Tween.setMove(p.e, p.slide.a, p.slide.b, CFG.PANEL_SLIDE_SECONDS * 1000, EasingFunction.EF_EASESINE)
  TweenSequence.createOrReplace(p.e, { sequence: [], loop: TweenLoop.TL_YOYO })
}

export function buildArena() {
  // Ground under everything (outside the bowl you only reach it by falling off).
  box(v3(24, -0.05, 24), v3(48, 0.1, 48), rgb(0.12, 0.1, 0.1))
  // Pit floor: glowing red disc (no collider; the ground box is the floor).
  cylinder(v3(CENTER.x, 0.03, CENTER.z), v3(PIT_R * 2, 0.05, PIT_R * 2), rgb(0.9, 0.15, 0.05), { glow: true })

  TIERS.forEach((t, ti) => {
    const mid = (t.inner + t.outer) / 2
    const depth = t.outer - t.inner
    const arc = ((2 * Math.PI * t.outer) / SEGMENTS) * 1.04
    const panels = PANEL_TIERS.find((p) => p.tier === ti)
    for (let i = 0; i < SEGMENTS; i++) {
      const a = (i / SEGMENTS) * Math.PI * 2
      const dir = { x: Math.sin(a), z: Math.cos(a) }
      const tan = { x: Math.cos(a), z: -Math.sin(a) }
      const rot = Quaternion.fromEulerDegrees(0, (a * 180) / Math.PI, 0)
      const isGap = !!panels && (i + panels.offset) % panels.every === 0
      const top = isGap ? TIERS[ti - 1].top : t.top
      const home = v3(CENTER.x + dir.x * mid, top / 2, CENTER.z + dir.z * mid)
      const seg = box(home, v3(arc, top, depth), TIER_COLORS[ti])
      Transform.getMutable(seg).rotation = rot
      pieces.push({ e: seg, home })
      if (isGap) {
        // Sliding floor panel at the tier's height, moving tangentially across the gap.
        const off = arc * 0.28
        const c = v3(CENTER.x + dir.x * mid, t.top - 0.2, CENTER.z + dir.z * mid)
        const a1 = v3(c.x - tan.x * off, c.y, c.z - tan.z * off)
        const b1 = v3(c.x + tan.x * off, c.y, c.z + tan.z * off)
        const panel = box(a1, v3(arc * 0.45, 0.4, depth * 0.9), PANEL_COLOR, { glow: true })
        Transform.getMutable(panel).rotation = rot
        const p: Piece = { e: panel, home: a1, slide: { a: a1, b: b1 } }
        pieces.push(p)
        slideTween(p)
      }
    }
  })

  // Start platform in the south-west corner, overlapping the rim.
  box(v3(5, RIM.top - 0.2, 5), v3(8, 0.4, 8), rgb(0.25, 0.45, 0.7))
  label('THE GRAVEWELL COLOSSUS\nstep into the sinkhole to start', v3(START_POS.x + 1, RIM.top + 3.5, START_POS.z + 1), 2.2, Color4.Yellow())
}

/** 0:00: every tier slides toward the centre and sinks. */
export function collapseArena() {
  for (const p of pieces) {
    const cur = Transform.get(p.e).position
    TweenSequence.deleteFrom(p.e)
    const to = v3(
      cur.x + (CENTER.x - cur.x) * CFG.COLLAPSE_INWARD,
      cur.y - CFG.COLLAPSE_SINK,
      cur.z + (CENTER.z - cur.z) * CFG.COLLAPSE_INWARD
    )
    Tween.setMove(p.e, { ...cur }, to, CFG.COLLAPSE_SECONDS * 1000, EasingFunction.EF_EASEINQUAD)
  }
}

export function resetArena() {
  for (const p of pieces) {
    Tween.deleteFrom(p.e)
    TweenSequence.deleteFrom(p.e)
    Transform.getMutable(p.e).position = { ...p.home }
    slideTween(p)
  }
}
