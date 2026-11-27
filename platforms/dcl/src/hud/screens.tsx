// The lobby title (left: the inked logo struck by the bolt, alone; the rest of the lobby is on the kit card) and the end screen (win or death): a violet slab with the rim and the hard shadow, heavy italic, yellow accents.
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { END, LOBBY, TOUCH } from '@shared/spire/onboarding'
import { hitsShare, RANKS, rankIndex, SCORE, ScoreRow } from '@shared/spire/score'
import { T } from '@shared/spire/tuning'
import { restart, retry, runStyle } from '../fight'
import { run, screen } from '../state'
import { ui } from './art'
import { barX, BrushBar, fitSize, Glyph, Img, StrokeBox, textW, Txt } from './parts'
import { BRUSH, LOGO, SLABS, STAGE_COL } from './shapes'
import { C, clamp01, fmt, hex, withA } from './theme'
import { view, vy } from './view'

/** The room the kit card takes on the right of the lobby (kitcard.tsx: 640 wide, 90 from the edge), and a gap. */
const KIT_ROOM = 640 + 90 + 40

export function Lobby() {
  if (run.flow !== 'lobby' || screen.titleT <= 0) return null
  const a = clamp01(screen.titleT / 0.6)
  // Smaller when the canvas is too narrow for the logo beside the kit card.
  const k = Math.max(0.5, Math.min(1, (view.w - 100 - KIT_ROOM) / LOGO.w))
  const w = Math.round(LOGO.w * k)
  const h = Math.round(LOGO.h * k)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: vy(270), left: 100 }, width: w, height: h, opacity: a }}>
      {ui('logo') ? (
        <Img name="logo" w={w} h={h} abs={{ top: 0, left: 0 }} />
      ) : (
        <Txt v={LOBBY.title.join(' ')} size={Math.round(110 * k)} w={w} h={h} face="anton" align="middle-left" shadow={8} abs={{ top: 0, left: Math.round(LOGO.inkLeft * k) }} />
      )}
    </UiEntity>
  )
}

function deathTip(): string {
  const s = run.stats
  if (run.timeLeft <= 0) return END.tips.time
  if (s.washBacks >= 2) return END.tips.wash
  if (s.parries === 0 && run.level >= 2) return view.touch ? TOUCH.parryTip : END.tips.parry
  if (s.skyfallsDodged === 0 && run.stage >= 2) return END.tips.skyfall
  if (s.sweepsJumped === 0 && run.stage >= 1) return END.tips.sweep
  if (s.potions === 0) return END.tips.potion
  return END.tips.move
}

const BTN_GAP = 30
/** A button's label: the key, then the words; just the words on a touch screen. */
const btnLabel = (v: string, k: string) => (view.touch ? v : `${k}   ${v}`)
const btnW = (v: string, k: string) => Math.ceil(textW(btnLabel(v, k), 28, 'archivo') + 110)

/** A button on a brush stroke: the key, then the label. Clickable (tapped on a touch screen). */
function Btn(props: { key?: string; v: string; k: string; yellow?: boolean; x: number; top: number; onClick: () => void }) {
  const label = btnLabel(props.v, props.k)
  const w = btnW(props.v, props.k)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: props.top, left: props.x }, width: w, height: 60 }} onMouseDown={props.onClick}>
      <StrokeBox w={w} h={60} tint={props.yellow ? C.yel : LILAC} drop={0.02} abs={{ top: 0, left: 0 }}>
        <Txt v={label} size={28} w={w - 60} h={60} face="archivo" color={C.ink} />
      </StrokeBox>
    </UiEntity>
  )
}

const LILAC = hex('#cfc8ea')
const STAGE_TINT = STAGE_COL.map((h) => hex(h))
const MUTED = hex('#b9b2d6')
// Two columns across the screen inside 120 px margins: the breakdown takes ~57 %, the rank ~40 % (centred in it).
// On a narrower canvas the breakdown gives up width first (60 % of what's left), never more than 950.
const LEFT = 120
const cols = () => {
  const colW = Math.min(950, Math.round((view.w - 2 * LEFT - 60) * 0.6))
  const rankL = LEFT + colW + 60
  const rankW = view.w - LEFT - rankL
  return { colW, rankL, rankW, rankX: rankL + rankW / 2 }
}
const ROW_H = 48
const MUL_W = 230
const PTS_W = 200
/** "12,345" */
const n = (v: number) => Math.round(v).toLocaleString('en-US')
const signed = (v: number) => `${v < 0 ? '\u2212' : '+'}${n(Math.abs(v))}`
/**
 * What a row's middle column says: "14 x 150", "0:54 x 100/s", "5 hits = \u221241%" (the hits' real share: they compound,
 * so 5 hits aren't 50 %).
 */
function rowMul(r: ScoreRow): string {
  const each = n(Math.abs(SCORE[r.id].each))
  if (r.id === 'time') return `${fmt(r.count)} \u00d7 ${each}/s`
  if (r.id === 'hurt') return r.count === 0 ? '0 hits' : `${n(r.count)} hit${r.count === 1 ? '' : 's'} = \u2212${Math.round(hitsShare(r.count) * 100)}%`
  return `${n(r.count)} \u00d7 ${each}`
}

/** The boss bar as it stood when you fell, the phase bolts on it (spent ones grey) and a marker: YOU FELL HERE. */
function FellBar(props: { top: number; w: number }) {
  const S = END.style
  const f = Math.max(0, run.bossHp / T.BOSS_HP)
  const bw = props.w
  const w = props.w
  const pct = `${Math.round(f * 100)}%`
  const pctW = Math.ceil(textW(pct, 44, 'archivo') + 10)
  const label = S.hpLeft
  const phase = S.phase(run.stats.phaseReached + 1, T.STORM_PHASES.length)
  const phaseW = Math.ceil(textW(phase, 20, 'archivo') + 80)
  const thresholds = T.STORM_PHASES.map((p, i) => ({ at: p.hpFrom, phase: i })).filter((t) => t.at < 1)
  const mx = Math.round(barX(BRUSH.boss.slab, bw, f))
  const B = 74
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: props.top, left: LEFT }, width: w, height: 130 }}>
      {/* Left: the boss HP left, big and red, with its label; right, over the bar's end: the phase on a stroke. */}
      <Txt v={pct} size={44} w={pctW} h={52} face="archivo" align="middle-left" color={C.hurt} outline={3} shadow={4} abs={{ top: -6, left: 2 }} />
      <Txt v={label} size={20} w={400} h={30} face="archivo" align="middle-left" color={LILAC} outline={1} abs={{ top: 12, left: pctW + 6 }} />
      <StrokeBox w={phaseW} h={40} tint={STAGE_TINT[Math.min(run.stats.phaseReached, STAGE_TINT.length - 1)]} abs={{ top: 2, left: w - phaseW - 6 }}>
        <Txt v={phase} size={20} w={phaseW - 50} h={40} face="archivo" color={C.ink} />
      </StrokeBox>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 58, left: 0 }, width: bw, height: SLABS.bossInk.h }}>
        <BrushBar bar="boss" w={bw} fills={[{ to: f, color: C.hurt }]} />
        {thresholds.map((t) => (
          <Img key={t.phase} name={run.stage >= t.phase ? 'bolt_spent' : 'bolt'} w={B} h={B} abs={{ top: SLABS.bossInk.h / 2 - B / 2, left: Math.round(barX(BRUSH.boss.slab, bw, t.at)) - B / 2 }} />
        ))}
      </UiEntity>
      <Img name="notch_up" w={26} h={26} abs={{ top: 58 + SLABS.bossInk.h + 6, left: mx - 13 }} />
      <Txt v={S.fell} size={17} w={200} h={26} face="archivo" align="middle-left" outline={1} abs={{ top: 58 + SLABS.bossInk.h + 6, left: mx + 22 }} />
    </UiEntity>
  )
}

/**
 * The end screen (win or death), Devil May Cry style. Left: the title on a dark stroke; on a death, the boss bar as
 * it stood with YOU FELL HERE; then the style score row by row (count x points, penalties in red) and the total.
 * Right (40 % of the width, everything centred in it): the rank's own lettering, its name, the D..SSS ladder with
 * yours lit, your best this session, and on a death a tip. Retry / back to start centred at the bottom.
 */
export function EndScreen() {
  if ((run.flow !== 'dead' && run.flow !== 'won') || run.endDelay > 0) return null
  const won = run.flow === 'won'
  const { colW: COL_W, rankL: RANK_L, rankW: RANK_W, rankX: RANK_X } = cols()
  // A canvas shorter than the design's 1080 squeezes the column's spacing (never the text).
  const sy = Math.min(1, (view.h - 40) / 1040)
  const at = (y: number) => Math.round(y * sy)
  const rowH = at(ROW_H)
  const btnTop = view.h - at(120)
  const S = END.style
  const { rows, total, rank: ri } = runStyle(won)
  const rank = RANKS[ri]
  const accent = won ? C.yel : C.hurt
  const title = won ? END.won : END.lost
  const titleSize = fitSize(title, 64, 900, 'archivo')
  const titleW = Math.ceil(textW(title, titleSize, 'archivo') + 160)
  const rowsTop = at(won ? 260 : 370)
  const totalTop = rowsTop + rows.length * rowH + 8
  const best = run.bestScore >= 0 ? `${RANKS[rankIndex(run.bestScore)].letter} \u00b7 ${n(run.bestScore)}` : ''
  const SPL = Math.min(460, RANK_W + 20, view.h - 440)
  const nameW = Math.ceil(textW(rank.name, 34, 'archivo') + 120)
  // Each rank's own lettering (assets/ui-src/ranks); the plain letter in the outcome's colour if the art is missing.
  const art = `rank_${rank.letter.toLowerCase()}`
  const tip = won ? '' : deathTip()
  // Both buttons side by side, centred on the screen.
  const btnX = Math.round((view.w - btnW(END.retry, 'E') - BTN_GAP - btnW(END.back, 'F')) / 2)
  // The rank column (art, name, ladder, best, tip) is centred top to bottom on the screen, clear of the buttons.
  const colH = SPL + (tip ? 276 : 154)
  const y0 = Math.max(8, Math.round(Math.min((view.h - colH) / 2, btnTop - 16 - colH)))
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }} uiBackground={{ color: withA(C.ink, 0.84) }}>
      <StrokeBox w={titleW} h={110} tint={C.violet} drop={0.02} abs={{ top: at(60), left: LEFT - 10 }}>
        <Txt v={title} size={titleSize} w={titleW - 120} h={110} face="archivo" color={accent} />
      </StrokeBox>
      {won ? (
        <Txt v={S.wonLine(fmt(run.timeLeft))} size={24} w={COL_W} h={34} face="archivo" align="middle-left" color={LILAC} outline={1} abs={{ top: at(196), left: LEFT + 4 }} />
      ) : (
        <FellBar top={at(200)} w={COL_W} />
      )}
      {rows.map((r, i) => (
        <UiEntity key={r.id} uiTransform={{ positionType: 'absolute', position: { top: rowsTop + i * rowH, left: LEFT }, width: COL_W, height: 44, flexDirection: 'row', alignItems: 'center' }}>
          <Glyph id={SCORE[r.id].icon} size={40} color={C.white} />
          <UiEntity uiTransform={{ width: 16, height: 1 }} />
          <Txt v={S.rows[r.id]} size={24} w={COL_W - 40 - 16 - MUL_W - PTS_W} h={44} face="archivo" align="middle-left" outline={1} />
          <Txt v={rowMul(r)} size={21} w={MUL_W} h={44} face="archivo" align="middle-right" color={MUTED} />
          <Txt v={signed(r.points)} size={28} w={PTS_W} h={44} face="archivo" align="middle-right" color={r.points < 0 ? C.hurt : C.yel} outline={2} shadow={3} />
        </UiEntity>
      ))}
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: totalTop, left: LEFT }, width: COL_W, height: 6 }} uiBackground={{ color: C.ink }}>
        <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 6, left: 0 }, width: COL_W, height: 2 }} uiBackground={{ color: C.rim }} />
      </UiEntity>
      <Txt v={S.total} size={34} w={300} h={60} face="archivo" align="middle-left" outline={2} shadow={4} abs={{ top: totalTop + 18, left: LEFT }} />
      <Txt v={n(total)} size={72} w={500} h={86} face="archivo" align="middle-right" color={accent} outline={3} shadow={5} abs={{ top: totalTop + 8, left: LEFT + COL_W - 500 }} />

      {ui(art) ? (
        <Img name={art} w={SPL} h={SPL} abs={{ top: y0, left: RANK_X - SPL / 2 }} />
      ) : (
        <Txt v={rank.letter} size={fitSize(rank.letter, 280, SPL * 0.8, 'archivo')} w={SPL} h={SPL} face="archivo" color={accent} outline={4} shadow={6} abs={{ top: y0, left: RANK_X - SPL / 2 }} />
      )}
      <StrokeBox w={nameW} h={64} tint={C.white} drop={0.02} abs={{ top: y0 + SPL - 25, left: RANK_X - nameW / 2 }}>
        <Txt v={rank.name} size={34} w={nameW - 80} h={64} face="archivo" color={C.ink} />
      </StrokeBox>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: y0 + SPL + 65, left: RANK_L }, width: RANK_W, height: 56, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' }}>
        {RANKS.map((r, i) => {
          const on = i === ri
          const size = on ? 42 : 26
          return <Txt key={r.letter} v={r.letter} size={size} w={Math.ceil(textW(r.letter, size, 'archivo') + 14)} h={Math.round(size * 1.3)} face="archivo" color={on ? C.white : hex('#4a3d80')} outline={on ? 2 : 0} shadow={on ? 3 : 0} />
        })}
      </UiEntity>
      {best ? (
        <Txt v={`${S.best}   ${best}`} size={18} w={RANK_W} h={26} face="archivo" color={MUTED} abs={{ top: y0 + SPL + 128, left: RANK_L }} />
      ) : null}
      {tip ? (
        <StrokeBox w={RANK_W + 40} h={96} tint={C.white} drop={0.02} abs={{ top: y0 + SPL + 180, left: RANK_L - 20 }}>
          <Txt v={tip} size={17} w={RANK_W - 50} h={96} face="archivo" color={C.ink} wrap />
        </StrokeBox>
      ) : null}
      <Btn v={END.retry} k="E" yellow x={btnX} top={btnTop} onClick={retry} />
      <Btn v={END.back} k="F" x={btnX + btnW(END.retry, 'E') + BTN_GAP} top={btnTop} onClick={restart} />
    </UiEntity>
  )
}
