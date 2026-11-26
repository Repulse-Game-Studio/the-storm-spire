// Bottom of the screen: the player block (bottom left: the level on a yellow ink splat, the big HP number,
// brush-stroke HP and XP bars) and the kit (bottom right: the wisp's ink medallion, then one inked square per
// ability with its key on a tab and its cooldown inside).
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
import { BRUSH, INKTILE, SLABS } from './shapes'
import { anim, C, clamp01, easeOut, mix, num, wave, withA } from './theme'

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
  return (
    <UiEntity uiTransform={{ width: TILE, height: TILE + TAB, flexShrink: 0, margin: { left: 10 } }}>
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
      <SlabBox name="chip" w={tabW} tint={cooling ? C.slotOff : C.yel} abs={{ top: 0, left: -6 }}>
        <Txt v={A.key} size={18} w={tabW - 12} h={SLABS.chip.h} face="archivo" color={cooling ? C.cyan : C.ink} />
      </SlabBox>
    </UiEntity>
  )
}

function Kit() {
  const ids = T.ABILITY_ORDER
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
