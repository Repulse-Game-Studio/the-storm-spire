// The kit card: on the right of the screen from the camp to the gate (the whole lobby walk), what you have and what
// each key does (onboarding.ts KIT_CARD). It goes as the fight starts. The forest path (layout.ts CAMP_ROUTE) is long
// enough to read it on the way; the practice crystals at the foot of the trail show the wisp at work.
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { KIT_CARD } from '@shared/spire/onboarding'
import { run } from '../state'
import { Glyph, KeyCap, StrokeBox, textW, Txt } from './parts'
import { C } from './theme'

const W = 560
const PAD = 26
const ICON = 50
const ROW = 74
const TITLE_H = 56
const TIP_H = 30

export function KitCard() {
  if (run.flow !== 'lobby') return null
  const rowsH = KIT_CARD.rows.length * ROW
  const h = TITLE_H + 26 + rowsH + 14 + KIT_CARD.tips.length * TIP_H + 12 + TIP_H + PAD
  const titleW = Math.ceil(textW(KIT_CARD.title, 30, 'anton') + 110)
  const textX = PAD + ICON + 18
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 230, right: 70 }, width: W, height: h }}
      uiBackground={{ color: Color4.create(C.violet.r, C.violet.g, C.violet.b, 0.9) }}
    >
      <StrokeBox w={titleW} h={TITLE_H} tint={C.yel} abs={{ top: -TITLE_H / 2, left: PAD - 10 }}>
        <Txt v={KIT_CARD.title} size={30} w={titleW - 70} h={TITLE_H} face="anton" color={C.ink} />
      </StrokeBox>
      {KIT_CARD.rows.map((r, i) => {
        const top = TITLE_H / 2 + 22 + i * ROW
        return (
          <UiEntity key={r.name} uiTransform={{ positionType: 'absolute', position: { top, left: 0 }, width: W, height: ROW }}>
            <Glyph id={r.glyph} size={ICON} color={C.white} abs={{ top: (ROW - ICON) / 2 - 6, left: PAD }} />
            <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 4, left: textX }, height: 34, flexDirection: 'row', alignItems: 'center' }}>
              {r.key ? <KeyCap k={r.key} size={20} /> : null}
              <Txt v={r.name} size={22} w={Math.ceil(textW(r.name, 22, 'archivo') + 16)} h={34} face="archivo" color={C.yel} align="middle-left" shadow={2} />
            </UiEntity>
            <Txt v={r.line} size={19} w={W - textX - PAD} h={28} color={C.white} align="middle-left" abs={{ top: 40, left: textX + 4 }} />
          </UiEntity>
        )
      })}
      {KIT_CARD.tips.map((t, i) => (
        <Txt key={t} v={t} size={18} w={W - PAD * 2} h={TIP_H} color={C.white} align="middle-left" abs={{ top: TITLE_H / 2 + 22 + rowsH + 10 + i * TIP_H, left: PAD + 4 }} />
      ))}
      <Txt
        v={KIT_CARD.crystals}
        size={18}
        w={W - PAD * 2}
        h={TIP_H}
        color={C.cyan}
        align="middle-left"
        abs={{ top: TITLE_H / 2 + 22 + rowsH + 22 + KIT_CARD.tips.length * TIP_H, left: PAD + 4 }}
      />
    </UiEntity>
  )
}
