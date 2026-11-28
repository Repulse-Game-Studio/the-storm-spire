// The kit card: on the right of the screen from the camp to the gate (the whole lobby walk), what you have and what
// each key does (onboarding.ts KIT_CARD), with the fight timer stuck on its bottom right corner and the gate call (a
// yellow stroke) centred under it, the whole column centred down the screen. It goes as the fight starts. The forest path (layout.ts
// CAMP_ROUTE) is long enough to read it on the way; the practice crystals at the foot of the trail show the wisp at work.
// A moment after it opens an X fades in on its corner: closing it (the gate call too) leaves a ? button in the same
// spot that opens it again, and every return to the lobby opens it afresh (tuning.ts KIT_UI).
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { KIT_CARD, LOBBY, TOUCH } from '@shared/spire/onboarding'
import { KIT_UI } from '@shared/spire/tuning'
import { run } from '../state'
import { Glyph, Img, SlabBox, slabBoxW, StrokeBox, textW, Txt } from './parts'
import { LOBBYCLOCK, SLABS } from './shapes'
import { C } from './theme'
import { view } from './view'

const W = 640
const PAD = 26
const KEY = 52 // the key column (the chip and its shadow)
const KEY_SHADOW = 4
const ICON = 50
const ICON_X = PAD + KEY + 18
const TEXT_X = ICON_X + ICON + 18
const ROW = 74
const TITLE_H = 56
const TIP_H = 30
const BODY = 17 // the body text size
const SPACE = 5 // the gap where a yellow word meets the rest of its line
const CLOCK_ROOM = 64 // the space under the text for the timer on the corner
const GOAL_H = 64 // the gate call's stroke
const GOAL_GAP = 62 // from the card's bottom edge to the gate call (the timer hangs into it)

/**
 * The tag where a key would be, for what runs by itself (the wisp): the key cap's slanted chip and shadow, but violet
 * inside a yellow edge with yellow words, so it doesn't read as a key to press. The inner chip is the 'chip' slab (8 px
 * shorter, same lean) laid 4 px into the 'key' one, so their slanted edges run parallel.
 */
function AutoTag(props: { top: number; left: number }) {
  const h = SLABS.key.h
  const body = Math.max(h, Math.ceil(textW(KIT_CARD.auto, 14, 'archivo') + 10))
  const w = slabBoxW('key', body)
  const inner = slabBoxW('chip', body - 6)
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { top: props.top, left: props.left },
        width: w + KEY_SHADOW,
        height: h + KEY_SHADOW
      }}
    >
      <SlabBox name="key" w={w} tint={C.ink} abs={{ top: KEY_SHADOW, left: KEY_SHADOW }} />
      <SlabBox name="key" w={w} tint={C.yel} abs={{ top: 0, left: 0 }} />
      <SlabBox name="chip" w={inner} tint={C.violet} abs={{ top: 4, left: 4 }}>
        <Txt v={KIT_CARD.auto} size={14} w={body - 6} h={SLABS.chip.h} face="archivo" color={C.yel} />
      </SlabBox>
    </UiEntity>
  )
}

/**
 * A key cap: the same slanted yellow chip as the ability slots' key tabs (player.tsx Slot), bigger, with the store
 * page's hard ink shadow under it. On a touch screen it says what to do with the square instead (TAP, HOLD), smaller.
 */
function KitKey(props: { k: string; top: number; left: number }) {
  const h = SLABS.key.h
  const word = props.k.length > 1
  const size = word ? 14 : 24
  const body = word ? Math.max(h, Math.ceil(textW(props.k, size, 'archivo') + 10)) : h
  const w = slabBoxW('key', body)
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { top: props.top, left: props.left },
        width: w + KEY_SHADOW,
        height: h + KEY_SHADOW
      }}
    >
      <SlabBox name="key" w={w} tint={C.ink} abs={{ top: KEY_SHADOW, left: KEY_SHADOW }} />
      <SlabBox name="key" w={w} tint={C.yel} abs={{ top: 0, left: 0 }}>
        <Txt v={props.k} size={size} w={body} h={h} face="archivo" color={C.ink} />
      </SlabBox>
    </UiEntity>
  )
}

/** The card's state: open on arrival and on every return to the lobby; `t` is how long it has been open (s). */
export const kit = { open: true, t: 0 }
let lastFlow = run.flow
/** From uiTick: reopens the card whenever the run comes back to the lobby, and counts how long it's been open. */
export function tickKit(dt: number) {
  if (run.flow === 'lobby' && lastFlow !== 'lobby') {
    kit.open = true
    kit.t = 0
  }
  lastFlow = run.flow
  if (kit.open) kit.t += dt
}
const closeKit = () => {
  kit.open = false
}
/** Opened by hand: the X is there at once. */
const openKit = () => {
  kit.open = true
  kit.t = KIT_UI.closeAfter + KIT_UI.fadeIn
}

const HIT = 60 // a corner button's tap area (its key cap is 40 px tall)
// The X and the ? share one spot: on the card's top right corner, straddling its top edge like the title tab on the left.
const BTN_TOP = -HIT / 2
const BTN_LEFT = W - HIT - 12
/**
 * A corner button: a key cap (yellow, the ink shadow) with one character, inside a HIT x HIT tap area so it's easy to
 * hit on a phone. Not drawn (so not clickable) at opacity 0.
 */
function CornerBtn(props: { v: string; top: number; left: number; opacity: number; onClick: () => void }) {
  if (props.opacity <= 0) return null
  const h = SLABS.key.h
  const w = slabBoxW('key', h)
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: props.top, left: props.left }, width: HIT, height: HIT, opacity: props.opacity }}
      onMouseDown={props.onClick}
    >
      <SlabBox name="key" w={w} tint={C.ink} abs={{ top: (HIT - h) / 2 + KEY_SHADOW, left: (HIT - w) / 2 + KEY_SHADOW }} />
      <SlabBox name="key" w={w} tint={C.yel} abs={{ top: (HIT - h) / 2, left: (HIT - w) / 2 }}>
        <Txt v={props.v} size={24} w={h} h={h} face="archivo" color={C.ink} />
      </SlabBox>
    </UiEntity>
  )
}

/** One line of body text; words between asterisks are drawn yellow. */
function Rich(props: { key?: string | number; v: string; color: Color4; top: number; left: number; h: number }) {
  // Split on the asterisks: the odd pieces were between a pair.
  const parts = props.v
    .split('*')
    .map((v, i) => ({ v, hot: i % 2 === 1 }))
    .filter((p) => p.v.length > 0)
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { top: props.top, left: props.left },
        height: props.h,
        flexDirection: 'row',
        alignItems: 'center'
      }}
    >
      {parts.map((p, i) => {
        // The client draws a piece's edge spaces wider than the font measures: draw it trimmed, with a narrow gap instead.
        const v = p.v.trim()
        const gapL = p.v.startsWith(' ') ? SPACE : 0
        const gapR = p.v.endsWith(' ') ? SPACE : 0
        return (
          <UiEntity key={i} uiTransform={{ height: props.h, margin: { left: gapL, right: gapR }, flexShrink: 0 }}>
            <Txt
              v={v}
              size={BODY}
              w={Math.ceil(textW(v, BODY, 'archivo'))}
              h={props.h}
              face="archivo"
              color={p.hot ? C.yel : props.color}
              align="middle-left"
              shadow={2}
            />
          </UiEntity>
        )
      })}
    </UiEntity>
  )
}

export function KitCard() {
  if (run.flow !== 'lobby') return null
  const rowsH = KIT_CARD.rows.length * ROW
  const tipsTop = TITLE_H / 2 + 22 + rowsH + 6
  const crystalsTop = tipsTop + KIT_CARD.tips.length * TIP_H + 10
  const h = crystalsTop + TIP_H + 16 + CLOCK_ROOM
  const titleW = Math.ceil(textW(KIT_CARD.title, 30, 'anton') + 110)
  const goalW = Math.ceil(textW(LOBBY.goal, 34, 'anton') + 130)
  // The gate call sits under the card (clear of the timer on its corner), centred on it; the whole column, from the
  // title tab's top to the gate call's bottom, is centred down the screen.
  const goalTop = h + GOAL_GAP
  const span = TITLE_H / 2 + goalTop + GOAL_H
  const top = Math.max(TITLE_H / 2 + 8, Math.round((view.h - span) / 2 + TITLE_H / 2))
  const gate = (
    <StrokeBox w={goalW} h={GOAL_H} tint={C.yel} drop={0.02} abs={{ top: goalTop, left: Math.round((W - goalW) / 2) }}>
      <Txt v={LOBBY.goal} size={34} w={goalW - 80} h={GOAL_H} face="anton" color={C.ink} />
    </StrokeBox>
  )
  // Closed: only the ? button, exactly where the X was (the gate call is part of the card and goes with it). The
  // holder has no listener or background, so the rest of its rect lets clicks through.
  if (!kit.open)
    return (
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top, right: 90 }, width: W, height: h }}>
        <CornerBtn v={KIT_CARD.help} top={BTN_TOP} left={BTN_LEFT} opacity={1} onClick={openKit} />
      </UiEntity>
    )
  const closeA = Math.max(0, Math.min(1, (kit.t - KIT_UI.closeAfter) / KIT_UI.fadeIn))
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top, right: 90 }, width: W, height: h }}
      uiBackground={{ color: Color4.create(C.violet.r, C.violet.g, C.violet.b, 0.9) }}
    >
      <StrokeBox w={titleW} h={TITLE_H} tint={C.yel} drop={0.02} abs={{ top: -TITLE_H / 2, left: PAD - 10 }}>
        <Txt v={KIT_CARD.title} size={30} w={titleW - 70} h={TITLE_H} face="anton" color={C.ink} />
      </StrokeBox>
      {KIT_CARD.rows.map((r, i) => {
        const top = TITLE_H / 2 + 18 + i * ROW
        return (
          <UiEntity
            key={r.name}
            uiTransform={{ positionType: 'absolute', position: { top, left: 0 }, width: W, height: ROW }}
          >
            {r.key ? (
              <KitKey k={view.touch ? (r.glyph === 'lance' ? TOUCH.kitHold : TOUCH.kitTap) : r.key} top={(ROW - SLABS.key.h) / 2 - 4} left={PAD} />
            ) : (
              <AutoTag top={(ROW - SLABS.key.h) / 2 - 4} left={PAD - 4} />
            )}
            <Glyph id={r.glyph} size={ICON} color={C.white} abs={{ top: (ROW - ICON) / 2 - 4, left: ICON_X }} />
            <Txt
              v={r.name}
              size={23}
              w={W - TEXT_X - PAD}
              h={34}
              face="archivo"
              color={C.yel}
              align="middle-left"
              shadow={3}
              abs={{ top: 4, left: TEXT_X }}
            />
            <Rich v={r.line} color={C.white} top={38} left={TEXT_X + 2} h={28} />
          </UiEntity>
        )
      })}
      {KIT_CARD.tips.map((t, i) => (
        <Rich key={t} v={t} color={C.white} top={tipsTop + i * TIP_H} left={PAD + 4} h={TIP_H} />
      ))}
      <Rich v={KIT_CARD.crystals} color={C.cyan} top={crystalsTop} left={PAD + 4} h={TIP_H} />
      {/* The fight timer, tilted, on the bottom right corner (its words are baked into the art). */}
      <Img name="lobbyclock" w={LOBBYCLOCK.w} h={LOBBYCLOCK.h} abs={{ top: h - 104, left: W - LOBBYCLOCK.w + 56 }} />
      {gate}
      <CornerBtn v={KIT_CARD.close} top={BTN_TOP} left={BTN_LEFT} opacity={closeA} onClick={closeKit} />
    </UiEntity>
  )
}
