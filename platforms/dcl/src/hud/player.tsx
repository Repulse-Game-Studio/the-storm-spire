// Bottom of the screen: the player block (bottom left: yellow level block, the big HP number, the HP bar, the XP
// line) and the kit (bottom right: the wisp's round badge, then one violet square per ability with its key
// or cooldown under it).
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { CHIPS } from '@shared/spire/onboarding'
import { AbilityId, T } from '@shared/spire/tuning'
import { cdTotal, wispDpsNow } from '../progression'
import { wispHues } from '../companion'
import { wispPath } from '@shared/spire/wisplook'
import { hud, maxLevel, run, screen, xpToNext } from '../state'
import { BarFill, Box, Glyph, Img, KeyCap, SlabBox, slabBoxW, slabH, textW, Txt } from './parts'
import { BADGE, SLABS } from './shapes'
import { anim, C, clamp01, easeOut, mix, num, wave, withA } from './theme'

const H = T.HUD
const BAR = 380

/** Wisp shots seen, and the seconds since the last one (the badge's ring). */
const wispView = { shots: 0, since: 9 }

export function tickPlayerHud(dt: number) {
  wispView.since += dt
  if (run.stats.wispShots !== wispView.shots) {
    if (run.stats.wispShots > wispView.shots) wispView.since = 0
    wispView.shots = run.stats.wispShots
  }
}

function Vitals() {
  const f = run.maxHp > 0 ? clamp01(run.hp / run.maxHp) : 0
  const low = f < H.lowHp
  const fill = low ? mix(C.magenta, C.white, wave() * 0.35) : C.green
  const c = hud.hpChip
  const chipF = c.t > 0 && run.maxHp > 0 ? clamp01(c.from / run.maxHp) : f
  const lostTo = c.heal ? f : f + (chipF - f) * (c.t / T.CHIP_SECONDS)
  const max = run.level >= maxLevel()
  const xpF = max ? 1 : run.xp / Math.max(1, xpToNext())
  const hpBig = `${Math.ceil(run.hp)}`
  const hpSmall = ` / ${run.maxHp}`
  const bigW = Math.ceil(textW(hpBig, 60, 'archivo') + 8)
  const smallW = Math.ceil(textW(hpSmall, 27, 'archivo') + 8)
  const pop = hud.levelPop > 0 ? 1 + 0.25 * (hud.levelPop / 0.6) : 1
  const hpW = slabBoxW('hp', BAR)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 56, bottom: 48 }, flexDirection: 'row', alignItems: 'flex-end' }}>
      <SlabBox name="lvl" w={slabBoxW('lvl', 90)}>
        <Txt v={`${run.level}`} size={Math.round(52 * pop)} w={90} h={90} face="archivo" color={C.ink} />
      </SlabBox>
      <UiEntity uiTransform={{ width: 16, height: 1 }} />
      <UiEntity uiTransform={{ flexDirection: 'column' }}>
        <UiEntity uiTransform={{ height: 64, flexDirection: 'row', alignItems: 'flex-end' }}>
          <Txt v={hpBig} size={60} w={bigW} h={64} face="archivo" align="middle-left" shadow={4} color={low ? mix(C.white, C.magenta, wave()) : C.white} />
          <UiEntity uiTransform={{ width: smallW, height: 64 }}>
            <Txt v={hpSmall} size={27} w={smallW} h={30} face="archivo" align="middle-left" shadow={3} abs={{ bottom: 6, left: 0 }} />
          </UiEntity>
          {run.god ? <Txt v={CHIPS.god} size={20} w={60} h={30} face="archivo" color={C.green} shadow={2} /> : null}
        </UiEntity>
        <UiEntity uiTransform={{ width: 1, height: 6 }} />
        <UiEntity uiTransform={{ width: hpW, height: slabH('hp') }}>
          <SlabBox name="hp" w={hpW} abs={{ top: 0, left: 0 }} />
          <BarFill bar="hp" fill="fill18" w={hpW} to={f} color={fill} />
          {c.t > 0 ? (
            <BarFill bar="hp" fill="fill18" w={hpW} from={c.heal ? chipF : f} to={c.heal ? f : lostTo} color={withA(C.white, c.heal ? 0.8 : 0.55)} />
          ) : null}
        </UiEntity>
        <UiEntity uiTransform={{ width: 1, height: 6 }} />
        <UiEntity uiTransform={{ width: slabBoxW('thin', BAR), height: slabH('thin') }}>
          <SlabBox name="thin" w={slabBoxW('thin', BAR)} abs={{ top: 0, left: 0 }} />
          <BarFill bar="thin" fill="fill8" w={slabBoxW('thin', BAR)} to={xpF} color={C.yel} />
        </UiEntity>
      </UiEntity>
    </UiEntity>
  )
}

const SQ = 86

function WispBadge() {
  const off = !run.wisp
  const k = clamp01(wispView.since / H.wispRing)
  const ring = BADGE.d + 6
  const rs = Math.round(ring * (1 + 0.35 * easeOut(k)))
  const label = off ? CHIPS.wispOff : CHIPS.wisp(num(wispDpsNow()))
  const lw = Math.ceil(textW(label, 18, 'archivo') + 24)
  const state = CHIPS.wispState({ burn: run.burnStacks, rod: run.rodCharges, storm: run.stormStacks, stormOn: run.talents.stormbound > 0 })
  const sw = Math.ceil(textW(state, 16, 'archivo') + 12)
  // The badge's flame takes the wisp's path colour (gold before the level-2 pick).
  const hc = wispHues().core
  const flame = wispPath(run.talents) === 'base' ? C.yel : Color4.create(hc[0], hc[1], hc[2], 1)
  return (
    <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', margin: { right: 10 }, flexShrink: 0 }}>
      {state ? (
        <UiEntity uiTransform={{ positionType: 'absolute', position: { top: -28, left: Math.round((Math.max(BADGE.d + 5, lw) - sw) / 2) }, width: sw, height: 24 }}>
          <Txt v={state} size={16} w={sw} h={24} face="archivo" color={C.yel} shadow={2} />
        </UiEntity>
      ) : null}
      <UiEntity uiTransform={{ width: BADGE.d + 5, height: BADGE.d + 5 }}>
        <Img name="badge" w={BADGE.d + 5} h={BADGE.d + 5} abs={{ top: 0, left: 0 }} fallback={C.violet} />
        <Glyph id="wisp" size={46} color={off ? withA(flame, 0.35) : flame} abs={{ top: (BADGE.d - 46) / 2, left: (BADGE.d - 46) / 2 }} />
        {!off && k < 1 ? (
          <Img name="ring" w={rs} h={rs} color={withA(C.yel, 0.9 * (1 - k))} abs={{ top: BADGE.d / 2 - rs / 2, left: BADGE.d / 2 - rs / 2 }} />
        ) : null}
      </UiEntity>
      <UiEntity uiTransform={{ width: 1, height: 10 }} />
      <Box w={lw} h={32} fill={C.violet} rim={C.yel} rimW={2} shadow={false}>
        <Txt v={label} size={18} w={lw - 8} h={32} face="archivo" color={off ? withA(C.yel, 0.5) : C.yel} />
      </Box>
    </UiEntity>
  )
}

function Slot(props: { key?: string; id: AbilityId }) {
  const id = props.id
  const A = T.ABILITIES[id]
  const cd = run.cooldowns[id]
  const total = cdTotal(id)
  const cooling = cd > 0
  const active = id === 'ward' && run.wardLeft > 0
  const flash = (hud.slotFlash[id] ?? 0) > 0
  const ready = !cooling
  let glyph = C.white
  if (cooling) glyph = withA(C.white, 0.32)
  else if (active) glyph = C.white
  else if (ready) glyph = C.yel
  // The state stripe: yellow ready, cyan filling while cooling, grey otherwise.
  let stripe = { f: 1, color: C.slotOff }
  if (cooling) stripe = { f: total > 0 ? clamp01(1 - cd / total) : 1, color: C.cyan }
  else if (ready) stripe = { f: 1, color: active ? mix(C.yel, C.white, wave()) : C.yel }
  const key = cooling ? (cd >= 1 ? `${Math.ceil(cd)}` : cd.toFixed(1)) : A.key
  const inner = SQ - 6
  return (
    <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', flexShrink: 0, margin: { left: 14 } }}>
      <Box w={SQ} h={SQ} fill={C.violet} rim={flash ? C.white : C.rim}>
        <Glyph id={id} size={44} color={glyph} />
        <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 0, left: 0 }, width: inner, height: 8 }} uiBackground={{ color: C.slotOff }}>
          <UiEntity uiTransform={{ width: `${Math.round(stripe.f * 1000) / 10}%`, height: '100%' }} uiBackground={{ color: stripe.color }} />
        </UiEntity>
      </Box>
      <UiEntity uiTransform={{ width: 1, height: 5 }} />
      <KeyCap k={key} cd={cooling} />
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
