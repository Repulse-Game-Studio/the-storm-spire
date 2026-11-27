// The level-up pick: centred, three inked cards that rise in. The fight is paused until you choose: tap E moves the
// highlight, hold E takes the highlighted card. With the mouse freed, a click highlights a card and a click on the
// highlighted card takes it. Each card: a tag (its kind: wisp path, Lance form, path card, evolution, risky; else WISP/PLAYER),
// the icon big in an ink medallion ringed in the wisp/player colour, the name, the description, rank pips and NEW! or
// the rank this pick reaches. The selected card is yellow with a white rim, near-black text, and sits higher.
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { TOUCH, TRAY } from '@shared/spire/onboarding'
import { T } from '@shared/spire/tuning'
import { clickPick } from '../progression'
import { hud, run, screen } from '../state'
import { fitSize, Glyph, Img, KeyCap, Pip, SlabBox, slabBoxW, textW, Txt } from './parts'
import { INKCARD } from './shapes'
import { C, easeOut, wave, withA } from './theme'
import { view } from './view'

const H = T.HUD
/** The tray's top on a full-height canvas, and its height (title, cards with their lift, the foot). */
const TOP = 230
const TRAY_H = 720
const { w: CW, h: CH, inset: O, medal: M, medalY: MY } = INKCARD
const ICON = 140
/** The card body inside the box: from O + 4 to O + 4 + (CW - 2 O - 16) across. */
const BODY_L = O + 4
const BODY_W = CW - O * 2 - 16
const MID = BODY_L + BODY_W / 2
const TEXT_W = BODY_W - 40
/** The description's size: a step smaller for the long ones (Sunfire, Prism) so four lines clear the pips. */
const descSize = (desc: string) => (desc.length > 85 ? 19 : 21)
const PIP = 24
/** The tag chip's colour for the special cards (white for an evolution: yellow would vanish on the selected card). */
const TAG_COL = { aspect: C.amber, form: C.cyan, path: C.amber, evolution: C.white, risky: C.magenta } as Record<string, typeof C.yel>

function Card(props: { key?: string; i: number }) {
  const id = run.picks[props.i]
  const D = T.TALENTS[id]
  const have = run.talents[id]
  const on = run.pickHighlight === props.i
  const hold = on && run.pickHold >= 0 ? Math.min(1, run.pickHold / T.PICK_HOLD_SECONDS) : 0
  const k = easeOut((hud.trayT - H.cardStagger * props.i) / H.cardRise)
  const lift = on ? H.cardLift : 0
  const kind = D.wisp ? C.amber : C.cyan
  const tag = D.tag ? TRAY.tag[D.tag] : D.wisp ? TRAY.wisp : TRAY.player
  const tagCol = D.tag ? TAG_COL[D.tag] : kind
  const tagW = slabBoxW('chip', Math.ceil(textW(tag, 16, 'archivo') + 20))
  const name = D.name.toUpperCase()
  const rank = have ? TRAY.rank(have + 1) : TRAY.isNew
  const rankW = Math.ceil(textW(rank, 18, 'archivo') + 8)
  const pipsW = D.max * PIP + (D.max - 1) * 6
  const rowW = pipsW + 12 + rankW
  // Ranks you have: the tag colour, or solid ink on the yellow highlighted card (amber and cyan vanish on it). The
  // rank this pick adds: white (on the yellow card, white on a pulsing ink diamond). The rest: faint.
  const ring = Math.round(PIP + 10 + 4 * wave())
  const pip = (r: number) =>
    on ? (r < have ? C.ink : r === have ? C.white : withA(C.ink, 0.15)) : r < have ? kind : r === have ? C.white : withA(C.white, 0.22)
  return (
    <UiEntity uiTransform={{ width: CW, height: CH + H.cardLift, margin: { left: props.i ? 4 : 0 }, flexShrink: 0 }}>
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { top: H.cardLift - lift + 40 * (1 - k), left: 0 }, width: CW, height: CH, opacity: k }}
        onMouseDown={() => clickPick(props.i)}
      >
        <Img name={on ? 'inkcard_on' : 'inkcard'} w={CW} h={CH} abs={{ top: 0, left: 0 }} fallback={on ? C.yel : C.violet} />
        <Img name="medal" w={M} h={M} abs={{ top: MY - M / 2, left: MID - 6 - M / 2 }} />
        <Img name="medal_ring" w={M} h={M} color={kind} abs={{ top: MY - M / 2, left: MID - 6 - M / 2 }} />
        <Glyph id={id} size={ICON} color={C.white} abs={{ top: MY - ICON / 2, left: MID - 6 - ICON / 2 }} />
        <SlabBox name="chip" w={tagW} tint={tagCol} abs={{ top: O + 14, left: O + 14 }}>
          <Txt v={tag} size={16} w={tagW - 16} h={24} face="archivo" color={C.ink} />
        </SlabBox>
        <Txt v={name} size={fitSize(name, 32, TEXT_W, 'archivo')} w={TEXT_W} h={40} face="archivo" color={on ? C.ink : C.yel} shadow={on ? 0 : 3} abs={{ top: O + 248, left: MID - TEXT_W / 2 }} />
        <Txt v={D.desc} size={descSize(D.desc)} w={TEXT_W} h={92} color={on ? C.ink : C.white} align="top-center" wrap abs={{ top: O + 300, left: MID - TEXT_W / 2 }} />
        <UiEntity uiTransform={{ positionType: 'absolute', position: { top: CH - O - 16 - 58, left: MID - rowW / 2 }, width: rowW, height: 30, flexDirection: 'row', alignItems: 'center' }}>
          {Array.from({ length: D.max }, (_x, r) => (
            <UiEntity key={r} uiTransform={{ width: PIP, height: PIP, margin: { left: r ? 6 : 0 } }}>
              {on && r === have ? (
                // The rank this pick adds, on the yellow card: a white diamond on a pulsing ink one.
                <UiEntity uiTransform={{ positionType: 'absolute', position: { top: -(ring - PIP) / 2, left: -(ring - PIP) / 2 }, width: ring, height: ring }}>
                  <Pip size={ring} color={C.ink} />
                </UiEntity>
              ) : null}
              <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: PIP, height: PIP }}>
                <Pip size={PIP} color={pip(r)} />
              </UiEntity>
            </UiEntity>
          ))}
          <UiEntity uiTransform={{ width: 12 }} />
          <Txt v={rank} size={18} w={rankW} h={30} face="archivo" color={on ? C.ink : have ? C.white : C.yel} />
        </UiEntity>
        {hold > 0 ? (
          <UiEntity uiTransform={{ positionType: 'absolute', position: { top: CH - O - 16 - 20, left: BODY_L + 20 }, width: BODY_W - 40, height: 6 }} uiBackground={{ color: withA(C.ink, 0.25) }}>
            <UiEntity uiTransform={{ width: `${Math.round(hold * 100)}%`, height: '100%' }} uiBackground={{ color: C.ink }} />
          </UiEntity>
        ) : null}
      </UiEntity>
    </UiEntity>
  )
}

function Foot() {
  if (view.touch) {
    const w = Math.ceil(textW(TOUCH.trayLine, 22, 'archivo') + 12)
    const w2 = Math.ceil(textW(TOUCH.trayPaused, 18, 'archivo') + 12)
    return (
      <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', margin: { top: 18 } }}>
        <Txt v={TOUCH.trayLine} size={22} w={w} h={50} face="archivo" shadow={2} />
        <Txt v={TOUCH.trayPaused} size={18} w={w2} h={30} face="archivo" color={C.yel} shadow={2} />
      </UiEntity>
    )
  }
  const next = TRAY.next
  const take = TRAY.take
  const w1 = Math.ceil(textW(next, 22, 'archivo') + 12)
  const w2 = Math.ceil(textW(take, 22, 'archivo') + 12)
  const w3 = Math.ceil(textW(TRAY.paused, 18, 'archivo') + 12)
  return (
    <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', margin: { top: 18 } }}>
      <UiEntity uiTransform={{ height: 50, flexDirection: 'row', alignItems: 'center' }}>
        <KeyCap k="E" />
        <UiEntity uiTransform={{ width: 10 }} />
        <Txt v={next} size={22} w={w1} h={40} face="archivo" shadow={2} />
        <UiEntity uiTransform={{ width: 10 }} />
        <KeyCap k="E" />
        <UiEntity uiTransform={{ width: 10 }} />
        <Txt v={take} size={22} w={w2} h={40} face="archivo" shadow={2} />
      </UiEntity>
      <Txt v={TRAY.paused} size={18} w={w3} h={30} face="archivo" color={C.yel} shadow={2} />
    </UiEntity>
  )
}

export function LevelUp() {
  if (!run.picks.length || run.flow === 'lobby') return null
  // A banner (phase change, Overload) owns the middle of the screen for a moment; the cards wait under it (the fight
  // is already paused).
  if (screen.bannerT > 0 && screen.banner) return null
  const tags = run.picks.map((id) => T.TALENTS[id].tag)
  const title = tags.every((t) => t === 'aspect') ? TRAY.aspectTitle : tags.every((t) => t === 'form') ? TRAY.formTitle : TRAY.title
  const tw = Math.ceil(textW(title, 64, 'archivo') + 30)
  const enter = easeOut(hud.trayT / H.cardRise)
  // Under the boss block when there's room; higher on a short canvas (the boss's cast hides meanwhile).
  const top = Math.min(TOP, Math.max(16, view.h - TRAY_H - 40))
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top, left: 0 }, width: '100%', flexDirection: 'column', alignItems: 'center' }}>
      <UiEntity uiTransform={{ height: 90, flexDirection: 'row', alignItems: 'center', opacity: enter }}>
        <Txt v={title} size={64} w={tw} h={90} face="archivo" color={C.yel} outline={3} shadow={5} />
      </UiEntity>
      <UiEntity uiTransform={{ height: 2 }} />
      <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        {run.picks.map((id, i) => (
          <Card key={id} i={i} />
        ))}
      </UiEntity>
      <Foot />
    </UiEntity>
  )
}
