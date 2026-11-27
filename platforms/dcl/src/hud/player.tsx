// Bottom of the screen: the player block (bottom left: the level on a yellow ink splat, the big HP number,
// brush-stroke HP and XP bars) and the kit (bottom right: the wisp's ink medallion, then one inked square per
// ability with its key on a tab and its cooldown inside). On a touch screen the squares are the buttons: they stand
// in a column on the right, above the client's own buttons, and the blade and the wisp sit at the bottom centre,
// between the client's stick and buttons.
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { CHIPS } from '@shared/spire/onboarding'
import { AbilityId, T } from '@shared/spire/tuning'
import { cdTotal, wispDpsNow } from '../progression'
import { wispHues } from '../companion'
import { wispPath } from '@shared/spire/wisplook'
import { hud, maxLevel, run, xpToNext } from '../state'
import { ui } from './art'
import { BrushBar, Glyph, Img, SlabBox, slabBoxW, textW, Txt } from './parts'
import { BRUSH, INKTILE, SLABS, STAGE_COL } from './shapes'
import { anim, C, clamp01, easeOut, hex, mix, num, wave, withA } from './theme'
import { view } from './view'
import { touchDown, touchUp } from '../touch'

const H = T.HUD

/** Wisp shots seen, and the seconds since the last one (the badge's ring). */
const wispView = { shots: 0, since: 9 }

export function tickPlayerHud(dt: number) {
  wispView.since += dt
  if (run.stats.wispShots !== wispView.shots) {
    if (run.stats.wispShots > wispView.shots) wispView.since = 0
    wispView.shots = run.stats.wispShots
  }
}

/**
 * Bottom left, brush style: the level inked into a yellow splat (one texture per level, splat_<n>), the HP number
 * right-aligned over a brush-stroke HP bar (white, ink outline, hard shadow; the max in white too, never yellow,
 * which is XP's colour), and a thinner brush-stroke XP bar with its numbers right of it. Both fills lean.
 */
function Vitals() {
  const f = run.maxHp > 0 ? clamp01(run.hp / run.maxHp) : 0
  const low = f < H.lowHp
  const fill = low ? mix(C.magenta, C.white, wave() * 0.35) : C.green
  const lostTo = run.maxHp > 0 ? Math.max(f, clamp01(hud.hpTrail.hp / run.maxHp)) : f
  const heal = hud.healFlash
  const healFrom = run.maxHp > 0 ? clamp01(heal.from / run.maxHp) : f
  const max = run.level >= maxLevel()
  const xpF = max ? 1 : run.xp / Math.max(1, xpToNext())
  const hpBig = `${Math.ceil(run.hp)}`
  const hpSmall = `/ ${run.maxHp}`
  const bigW = Math.ceil(textW(hpBig, 56, 'archivo') + 12)
  const smallW = Math.ceil(textW(hpSmall, 26, 'archivo') + 12)
  const pop = hud.levelPop > 0 ? 1 + 0.25 * (hud.levelPop / 0.6) : 1
  const xpLabel = max ? CHIPS.xpMax : CHIPS.xp(Math.floor(run.xp), xpToNext())
  const fills = [
    ...(lostTo > f ? [{ to: lostTo, color: C.hurt }] : []),
    { to: f, color: fill },
    ...(heal.t > 0 && healFrom < f ? [{ from: healFrom, to: f, color: withA(C.white, 0.8) }] : [])
  ]
  const S = BRUSH.splat
  if (hudLayout.at === 'blade') return <Blade fills={fills} xpF={xpF} xpLabel={xpLabel} pop={pop} low={low} />
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 40, bottom: 40 }, flexDirection: 'row', alignItems: 'flex-end' }}>
      <UiEntity uiTransform={{ width: S, height: S, flexShrink: 0 }}>
        {ui(`splat_${run.level}`) ? (
          <Img name={`splat_${run.level}`} w={Math.round(S * pop)} h={Math.round(S * pop)} abs={{ top: Math.round((S - S * pop) / 2), left: Math.round((S - S * pop) / 2) }} />
        ) : (
          <Txt v={`${run.level}`} size={Math.round(72 * pop)} w={S - 10} h={S - 14} face="archivo" color={C.ink} abs={{ top: 2, left: 0 }} />
        )}
      </UiEntity>
      <UiEntity uiTransform={{ width: 10, height: 1 }} />
      <UiEntity uiTransform={{ flexDirection: 'column', margin: { bottom: 14 } }}>
        <UiEntity uiTransform={{ width: slabBoxW(BRUSH.hp.slab, BRUSH.hp.body), height: 62, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'flex-end' }}>
          {run.god ? <Txt v={CHIPS.god} size={20} w={60} h={30} face="archivo" color={C.green} shadow={2} /> : null}
          <Txt v={hpBig} size={56} w={bigW} h={62} face="archivo" align="middle-right" outline={3} shadow={5} color={low ? mix(C.white, C.magenta, wave()) : C.white} />
          <UiEntity uiTransform={{ width: smallW, height: 62 }}>
            <Txt v={hpSmall} size={26} w={smallW} h={30} face="archivo" align="middle-left" outline={2} shadow={3} color={C.white} abs={{ bottom: 8, left: 6 }} />
          </UiEntity>
        </UiEntity>
        <UiEntity uiTransform={{ width: 1, height: 8 }} />
        <BrushBar bar="hp" fills={fills} />
        <UiEntity uiTransform={{ width: 1, height: 12 }} />
        <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center' }}>
          <BrushBar bar="xp" fills={[{ to: xpF, color: C.yel }]} />
          <UiEntity uiTransform={{ width: 14, height: 1 }} />
          <Txt v={xpLabel} size={17} w={Math.ceil(textW(xpLabel, 17, 'archivo') + 10)} h={22} face="archivo" color={C.yel} align="middle-left" outline={1} shadow={2} />
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}

/** The player block: 'blade' (the ink blade, shipped) or 'classic' (the old corner block, kept for comparison; the
 * debug panel's HP button switches). */
export const HUD_LAYOUTS = ['blade', 'classic'] as const
export const hudLayout = { at: 'blade' as (typeof HUD_LAYOUTS)[number] }
export const nextHudLayout = () => (hudLayout.at = HUD_LAYOUTS[(HUD_LAYOUTS.indexOf(hudLayout.at) + 1) % HUD_LAYOUTS.length])

/**
 * The ink blade frame (art by Codex, assets/ui/blade_clean.png, 1086 x 362, drawn FW wide). Its slots are
 * parallelograms leaning right: at the bottom-left corner (x, bottom), `w` wide at the bottom, `h` tall, the top edge
 * shifted `s` px right. Measured from the 2172 x 724 original, scaled to FW.
 */
const FW = 400
/** The touch layout's bottom row: the blade, a gap, the wisp badge (about 130 wide), centred. */
const TOUCH_ROW = FW + 24 + 130
/** The blade's left edge: just right of the client's chat bar, or centred in the touch layout's bottom row (its
 * level splat hangs 25 px out on the left). */
const bladeLeft = () => (view.touch ? Math.round((view.w - TOUCH_ROW) / 2) + 25 : 540)
const PHASE_RED = hex(STAGE_COL[3]) // the last phase's colour, for low HP
const FK = FW / 2172
const fr = (x: number, top: number, bottom: number, w: number, s: number) => ({ x: x * FK, top: top * FK, h: (bottom - top) * FK, w: w * FK, s: s * FK })
const FRAME = { img: 'blade_clean', hp: fr(228, 325, 452, 1534, 81), xp: fr(235, 530, 578, 1470, 32), num: { right: 1925 * FK, top: 180 * FK, bottom: 312 * FK } }
type Slot = ReturnType<typeof fr>

/** A leaning parallelogram over part of a slot, from fraction a to b (a left triangle, a box, a right triangle). */
function Lean(props: { key?: string | number; slot: Slot; a: number; b: number; color: Color4; inset?: number }) {
  const { slot, color } = props
  const i = props.inset ?? 0
  const x0 = slot.x + props.a * slot.w + i
  const x1 = slot.x + props.b * slot.w - i
  if (x1 - x0 <= 1) return null
  const h = slot.h - 2 * i
  const s = slot.s * (h / slot.h)
  const top = slot.top + i
  if (x1 - x0 < s) return <UiEntity key={props.key} uiTransform={{ positionType: 'absolute', position: { left: Math.round(x0 + s / 2), top: Math.round(top) }, width: Math.round(x1 - x0), height: Math.round(h) }} uiBackground={{ color }} />
  return (
    <UiEntity key={props.key} uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width: FW, height: 1 }}>
      {/* the triangle images carry a solid strip (a quarter of their width) on the box's side, tucked under it, so
          the texture's soft edge never shows as a straight line beside the lean */}
      <Img name="blade_cap_l" w={Math.round(s * 1.25)} h={Math.round(h)} color={color} abs={{ left: Math.round(x0), top: Math.round(top) }} />
      <UiEntity uiTransform={{ positionType: 'absolute', position: { left: Math.round(x0 + s), top: Math.round(top) }, width: Math.max(0, Math.round(x1 - x0 - s)), height: Math.round(h) }} uiBackground={{ color }} />
      <Img name="blade_cap_r" w={Math.round(s * 1.25)} h={Math.round(h)} color={color} abs={{ left: Math.round(x1 - s * 0.25), top: Math.round(top) }} />
    </UiEntity>
  )
}

/**
 * The ink blade (Hi-Fi Rush style), just right of the client's chat bar: Codex's frame, the HP in its slot as 10
 * cells, "HP / max" on the raised plateau, XP in the band under it with its numbers at the band's right end, the level
 * splat over the hilt.
 */
function Blade(props: { fills: { from?: number; to: number; color: Color4 }[]; xpF: number; xpLabel: string; pop: number; low: boolean }) {
  const F = FRAME
  const FH = Math.round(362 * (FW / 1086))
  const S = 70 // the level splat, over the blade's hilt
  const parts: ReactEcs.JSX.Element[] = []
  // Paint over the art's own slots with ours (one colour, one slant), so only our geometry shows.
  const SLOT = Color4.create(0.11, 0.06, 0.27, 1)
  parts.push(<Lean key="hpSlot" slot={F.hp} a={0} b={1} color={SLOT} inset={-2} />)
  parts.push(<Lean key="xpSlot" slot={F.xp} a={0} b={1} color={SLOT} inset={-1} />)
  // 10 whole cells: lit up to the HP, the part-filled one dimmer, the ones just lost in the trail colour, the empty
  // ones violet, darkening towards the tip
  const hp = props.fills.find((f) => f.color !== C.hurt && f.from === undefined)
  const trail = props.fills.find((f) => f.color === C.hurt)
  // low HP: the last phase's red, pulsing (the trail turns white, or it would match)
  const lit = props.low ? mix(PHASE_RED, C.white, wave() * 0.35) : hp?.color ?? C.green
  const lostCol = props.low ? withA(C.white, 0.85) : C.hurt
  const f = (hp?.to ?? 0) * 10
  const lost = (trail?.to ?? 0) * 10
  for (let c = 0; c < 10; c++) {
    const empty = mix(Color4.create(0.27, 0.19, 0.58, 1), Color4.create(0.19, 0.12, 0.42, 1), c / 9)
    let color = empty
    if (c + 1 <= f + 1e-6) color = lit
    else if (c < f) color = mix(empty, lit, 0.45) // the cell you're partway into: solid, halfway to lit
    else if (c < lost) color = lostCol
    parts.push(<Lean key={`c${c}`} slot={F.hp} a={c / 10} b={(c + 1) / 10} color={color} inset={1.5} />)
    // ... and its lit part grows across it, once it's wide enough to draw with its slanted ends
    if (c < f && c + 1 > f + 1e-6 && (f - c) * (F.hp.w / 10) >= F.hp.s + 4)
      parts.push(<Lean key={`p${c}`} slot={F.hp} a={c / 10} b={f / 10} color={lit} inset={1.5} />)
  }
  // XP fills the left part of its slot; its numbers sit over the right part, as in the concept
  const XP_SPAN = 0.66
  parts.push(<Lean key="xp" slot={F.xp} a={0} b={props.xpF * XP_SPAN} color={C.yel} inset={1} />)
  const hpText = `${Math.ceil(run.hp)} / ${run.maxHp}`
  const hpW = Math.ceil(textW(hpText, 28, 'archivo') + 10)
  const xpW = Math.ceil(textW(props.xpLabel, 12, 'archivo') + 8)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: bladeLeft(), bottom: view.touch ? 16 : 26 }, width: FW, height: FH }}>
      <Img name={F.img} w={FW} h={FH} abs={{ top: 0, left: 0 }} fallback={C.ink} />
      {parts}
      <Txt v={hpText} size={28} w={hpW} h={Math.round(F.num.bottom - F.num.top)} face="archivo" align="middle-right" outline={2} shadow={3} color={props.low ? mix(C.white, PHASE_RED, wave()) : C.white} abs={{ top: Math.round(F.num.top), left: Math.round(F.num.right - hpW) }} />
      <Txt v={props.xpLabel} size={12} w={xpW} h={Math.round(F.xp.h + 4)} face="archivo" color={C.yel} align="middle-right" outline={1} shadow={1} abs={{ left: Math.round(F.xp.x + F.xp.w + F.xp.s - xpW), top: Math.round(F.xp.top - 2) }} />
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: Math.round(F.hp.top + F.hp.h / 2 - S / 2), left: -Math.round(S * 0.35) }, width: S, height: S }}>
        <Img name={`splat_${run.level}`} w={Math.round(S * props.pop)} h={Math.round(S * props.pop)} abs={{ top: Math.round((S - S * props.pop) / 2), left: Math.round((S - S * props.pop) / 2) }} />
      </UiEntity>
    </UiEntity>
  )
}

const { sq: SQ, inset: TI, shadow: TS } = INKTILE
const TILE = SQ + TI * 2 + TS
const ICON = 72
const WISP = 104
const WISP_ICON = 70
/** Room above each square for its key tab. */
const TAB = 10

/**
 * The wisp: an ink medallion centred on the ability squares' middle, its damage per second on a yellow chip laid
 * across the medallion's bottom edge (so the circle lines up with the squares). The ring takes the wisp's path colour
 * (yellow before the level-2 pick); Sunfire / Lightning Rod / Stormbound stacks show on a line over it.
 */
function WispBadge() {
  const off = !run.wisp
  const k = clamp01(wispView.since / H.wispRing)
  const rs = Math.round((WISP - 12) * (1 + 0.35 * easeOut(k)))
  const label = off ? CHIPS.wispOff : CHIPS.wisp(num(wispDpsNow()))
  const lw = slabBoxW('chip', Math.ceil(textW(label, 18, 'archivo') + 18))
  const w = Math.max(WISP, lw)
  const top = TAB + TI + SQ / 2 - WISP / 2
  const left = (w - WISP) / 2
  const state = CHIPS.wispState({ burn: run.burnStacks, rod: run.rodCharges, storm: run.stormStacks, stormOn: run.talents.stormbound > 0 })
  const sw = Math.ceil(textW(state, 16, 'archivo') + 12)
  const hc = wispHues().core
  const path = wispPath(run.talents) === 'base' ? C.yel : Color4.create(hc[0], hc[1], hc[2], 1)
  return (
    <UiEntity uiTransform={{ width: w, height: TAB + TILE, margin: { right: 10 }, flexShrink: 0 }}>
      {state ? <Txt v={state} size={16} w={sw} h={24} face="archivo" color={C.yel} outline={1} shadow={2} abs={{ top: top - 30, left: (w - sw) / 2 }} /> : null}
      <Img name="medal" w={WISP} h={WISP} abs={{ top, left }} fallback={C.violet} />
      <Img name="medal_ring" w={WISP} h={WISP} color={off ? withA(path, 0.35) : path} abs={{ top, left }} />
      <Glyph id="wisp" size={WISP_ICON} color={off ? withA(C.white, 0.35) : C.white} abs={{ top: top + (WISP - WISP_ICON) / 2 - 8, left: left + (WISP - WISP_ICON) / 2 }} />
      {!off && k < 1 ? <Img name="ring" w={rs} h={rs} color={withA(C.yel, 0.9 * (1 - k))} abs={{ top: top + WISP / 2 - rs / 2, left: left + WISP / 2 - rs / 2 }} /> : null}
      <SlabBox name="chip" w={lw} tint={off ? withA(C.yel, 0.5) : C.yel} abs={{ top: top + WISP - 22, left: (w - lw) / 2 }}>
        <Txt v={label} size={18} w={lw - 16} h={SLABS.chip.h} face="archivo" color={C.ink} />
      </SlabBox>
    </UiEntity>
  )
}

/**
 * One ability: an inked square (violet face; white while active), the icon big in it, the key on a tab over the top
 * left corner. Ready: yellow rim and tab. Cooling: a dim rim, a dark ink fill over the icon that sinks as it recharges,
 * the seconds on top. (The lance's charge shows in the middle of the screen: banner.tsx LanceBar.)
 */
function Slot(props: { key?: string; id: AbilityId }) {
  const id = props.id
  const A = T.ABILITIES[id]
  const cd = run.cooldowns[id]
  const total = cdTotal(id)
  const cooling = cd > 0
  const active = (id === 'lance' && run.lanceCharge >= 0) || (id === 'ward' && run.wardLeft > 0)
  const flash = (hud.slotFlash[id] ?? 0) > 0
  const face = active || flash ? C.white : C.violet
  const rim = flash || active ? C.white : C.yel
  const left = total > 0 ? clamp01(cd / total) : 0
  const secs = cd >= 1 ? `${Math.ceil(cd)}` : cd.toFixed(1)
  const tabW = slabBoxW('chip', Math.max(24, Math.ceil(textW(A.key, 18, 'archivo') + 14)))
  const inner = SQ - 10
  // On a touch screen the square is the button (down / up, so the Lance can be held) and has no key tab.
  const touch = view.touch
  const listen = touch ? { onMouseDown: () => touchDown(id), onMouseUp: () => touchUp(id), onMouseLeave: () => touchUp(id) } : {}
  return (
    <UiEntity uiTransform={{ width: TILE, height: TILE + TAB, flexShrink: 0, margin: touch ? { top: 10 } : { left: 10 } }} {...listen}>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: TAB, left: 0 }, width: TILE, height: TILE }}>
        <Img name="inktile" w={TILE} h={TILE} color={face} abs={{ top: 0, left: 0 }} fallback={face} />
        <Img name="inktile_rim" w={TILE} h={TILE} color={cooling ? C.slotOff : rim} abs={{ top: 0, left: 0 }} />
        <Glyph id={id} size={ICON} color={cooling ? withA(C.white, 0.55) : C.white} abs={{ top: TI + (SQ - ICON) / 2, left: TI + (SQ - ICON) / 2 }} />
        {cooling ? (
          <UiEntity
            uiTransform={{ positionType: 'absolute', position: { left: TI + 5, top: TI + 5 + Math.round(inner * (1 - left)) }, width: inner, height: Math.round(inner * left) }}
            uiBackground={{ color: withA(C.ink, 0.62) }}
          />
        ) : null}
        {cooling ? <Txt v={secs} size={32} w={SQ} h={SQ} face="archivo" outline={2} shadow={3} abs={{ top: TI, left: TI }} /> : null}
      </UiEntity>
      {touch ? null : (
        <SlabBox name="chip" w={tabW} tint={cooling ? C.slotOff : C.yel} abs={{ top: 0, left: -6 }}>
          <Txt v={A.key} size={18} w={tabW - 12} h={SLABS.chip.h} face="archivo" color={cooling ? C.cyan : C.ink} />
        </SlabBox>
      )}
    </UiEntity>
  )
}

function Kit() {
  const ids = T.ABILITY_ORDER
  if (view.touch) {
    // The squares in a column on the right, centred down the screen but under the clock; the wisp beside the blade.
    const colH = ids.length * (TILE + TAB + 10)
    const top = Math.max(220, Math.round(view.h / 2 - colH / 2))
    return (
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }}>
        <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 48, top }, flexDirection: 'column', alignItems: 'flex-end' }}>
          {ids.map((id) => (
            <Slot key={id} id={id} />
          ))}
        </UiEntity>
        <UiEntity uiTransform={{ positionType: 'absolute', position: { left: bladeLeft() + FW + 24, bottom: 16 }, flexDirection: 'row', alignItems: 'flex-end' }}>
          <WispBadge />
        </UiEntity>
      </UiEntity>
    )
  }
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { right: 56, bottom: 40 }, flexDirection: 'row', alignItems: 'flex-end' }}>
      <WispBadge />
      {ids.map((id) => (
        <Slot key={id} id={id} />
      ))}
    </UiEntity>
  )
}

/** Player block + kit: during the fight. Hidden in the lobby (the title has the screen) and behind the end screen. */
export function BottomHud() {
  if ((run.flow === 'dead' || run.flow === 'won') && run.endDelay <= 0) return null
  if (run.flow === 'lobby') return null
  const enter = clamp01(anim.fightT / 0.2)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%', opacity: enter }}>
      <Vitals />
      <Kit />
    </UiEntity>
  )
}
