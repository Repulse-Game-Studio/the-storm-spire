// The level-up pick: centred, three cut-corner cards that rise in. The fight is paused until you choose: tap E moves
// the highlight, hold E takes the highlighted card. With the mouse freed, a click highlights a card and a click on the
// highlighted card takes it. The selected card is yellow with near-black text and sits higher.
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { TRAY } from '@shared/spire/onboarding'
import { T } from '@shared/spire/tuning'
import { clickPick } from '../progression'
import { hud, run, screen } from '../state'
import { ui } from './art'
import { fitSize, Glyph, KeyCap, Pip, textW, Txt } from './parts'
import { CARD } from './shapes'
import { C, easeOut, withA } from './theme'

const H = T.HUD
const TOP = 300
const CW = 300
const PAD = 20
const DESC = 19
const LINE = 25

/** Lines the description wraps to in the card (estimated: the built-in sans has no metrics). */
const descLines = (desc: string) => Math.max(1, Math.ceil((textW(desc, DESC, 'sans') * 1.08) / (CW - PAD * 2)))
/** One height for the three cards: the tallest description decides. */
const cardH = () => 22 + 64 + 10 + 32 + 8 + Math.max(...run.picks.map((id) => descLines(T.TALENTS[id].desc))) * LINE + 10 + 20 + 20
/** The aspects, path cards, evolutions and risky cards say so in a small line at the top of the card. */
const TAG_COL = { aspect: C.cyan, path: C.cyan, evolution: C.yel, risky: C.magenta } as Record<string, typeof C.yel>

function Card(props: { key?: string; i: number; h: number }) {
  const CH = props.h
  const id = run.picks[props.i]
  const D = T.TALENTS[id]
  const have = run.talents[id]
  const on = run.pickHighlight === props.i
  const hold = on && run.pickHold >= 0 ? Math.min(1, run.pickHold / T.PICK_HOLD_SECONDS) : 0
  const k = easeOut((hud.trayT - H.cardStagger * props.i) / H.cardRise)
  const lift = on ? H.cardLift : 0
  const ink = on ? C.ink : C.yel
  const name = D.name.toUpperCase()
  const tex = ui(on ? 'card_on' : 'card')
  const s = CARD.corner / CARD.tex
  const bg = tex
    ? { textureMode: 'nine-slices' as const, texture: { src: tex }, textureSlices: { top: s, bottom: s, left: s, right: s } }
    : { color: on ? C.yel : C.violet }
  return (
    <UiEntity uiTransform={{ width: CW, height: CH + H.cardLift, margin: { left: props.i ? 24 : 0 }, flexShrink: 0 }}>
      <UiEntity
        uiTransform={{
          positionType: 'absolute',
          position: { top: H.cardLift - lift + 40 * (1 - k), left: 0 },
          width: CW,
          height: CH,
          flexDirection: 'column',
          alignItems: 'center',
          padding: { top: 22, left: PAD, right: PAD, bottom: 20 },
          opacity: k
        }}
        uiBackground={bg}
        onMouseDown={() => clickPick(props.i)}
      >
        {D.tag ? (
          <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 2, left: 0 }, width: CW, height: 20, justifyContent: 'center' }}>
            <Txt v={TRAY.tag[D.tag]} size={15} w={CW - PAD * 2} h={20} face="archivo" color={on ? C.ink : TAG_COL[D.tag]} />
          </UiEntity>
        ) : null}
        <Glyph id={id} size={64} color={ink} />
        <UiEntity uiTransform={{ width: 1, height: 10 }} />
        <Txt v={name} size={fitSize(name, 28, CW - PAD * 2, 'archivo')} w={CW - PAD * 2} h={32} face="archivo" color={ink} />
        <UiEntity uiTransform={{ width: 1, height: 8 }} />
        <Txt v={D.desc} size={DESC} w={CW - PAD * 2} h={CH - 22 - 64 - 10 - 32 - 8 - 10 - 20 - 20} color={on ? C.ink : C.white} align="top-center" wrap />
        <UiEntity uiTransform={{ width: 1, height: 10 }} />
        <UiEntity uiTransform={{ height: 20, flexDirection: 'row', alignItems: 'center' }}>
          {Array.from({ length: D.max }, (_x, r) => (
            <UiEntity key={r} uiTransform={{ width: 20, height: 20, margin: { left: r ? 6 : 0 } }}>
              <Pip size={20} color={r < have ? ink : withA(on ? C.ink : C.white, 0.25)} />
            </UiEntity>
          ))}
        </UiEntity>
        {hold > 0 ? (
          <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 8, left: 14 }, width: CW - 60, height: 6 }} uiBackground={{ color: withA(C.ink, 0.25) }}>
            <UiEntity uiTransform={{ width: `${Math.round(hold * 100)}%`, height: '100%' }} uiBackground={{ color: C.ink }} />
          </UiEntity>
        ) : null}
      </UiEntity>
    </UiEntity>
  )
}

function Foot() {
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
  const title = run.picks.every((id) => T.TALENTS[id].tag === 'aspect') ? TRAY.aspectTitle : TRAY.title(run.level)
  const tw = Math.ceil(textW(title, 76, 'anton') + 20)
  const enter = easeOut(hud.trayT / H.cardRise)
  const h = cardH()
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: TOP, left: 0 }, width: '100%', flexDirection: 'column', alignItems: 'center' }}>
      <UiEntity uiTransform={{ height: 90, flexDirection: 'row', alignItems: 'center', opacity: enter }}>
        <Txt v={title} size={76} w={tw} h={90} face="anton" color={C.yel} shadow={5} />
        {run.pendingPicks > 1 ? <Txt v={TRAY.more(run.pendingPicks - 1)} size={30} w={60} h={40} face="archivo" color={C.yel} shadow={3} /> : null}
      </UiEntity>
      <UiEntity uiTransform={{ height: 2 }} />
      <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        {run.picks.map((id, i) => (
          <Card key={id} i={i} h={h} />
        ))}
      </UiEntity>
      <Foot />
    </UiEntity>
  )
}
