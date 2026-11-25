// Top of the screen: the boss block (name, phase chip, the phase bar: split or connected, T.HUD.bossBar), the clock
// (top right), and the cast slot under the boss: a magenta attack-name slab + a violet "what to do" slab with its
// drain line. The cast slot also carries warnings, status lines and the urgent objective when nothing is casting.
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { BOSS } from '@shared/spire/onboarding'
import { T } from '@shared/spire/tuning'
import { currentObjective } from '../guide'
import { bossFrac, hud, run, screen, warning } from '../state'
import { cast } from '../stormkit'
import { BarFill, barX, Img, SlabBox, slabBoxW, slabH, textW, Txt } from './parts'
import { BOLT, SLABS, SLANT } from './shapes'
import { anim, C, clamp01, easeBack, fmt, mix, wave, withA } from './theme'

const H = T.HUD
const TOP = 34
const W = 960
const NAME_H = 40
const BAR_TOP = TOP + NAME_H + 10
const BOLT_GAP = 34 // a bolt takes 42 px, overlapping each segment by 4

/** Phase thresholds as boss-HP fractions, ascending, with the phase each one starts: [{ at: 0.25, phase: 3 }, …]. */
const THRESHOLDS = T.STORM_PHASES.map((p, i) => ({ at: p.hpFrom, phase: i }))
  .filter((p) => p.at < 1)
  .sort((a, b) => a.at - b.at)
const EDGES = [0, ...THRESHOLDS.map((t) => t.at), 1]

/** The "just lost" end of the boss bar (fraction), or the current fraction when nothing was just lost. */
function chipFrac() {
  const f = bossFrac()
  const k = hud.bossChip.t / T.CHIP_SECONDS
  return k > 0 ? f + (hud.bossChip.from / T.BOSS_HP - f) * k : f
}

function Bolt(props: { key?: string | number; cx: number; cy: number; spent: boolean }) {
  const s = BOLT.box
  return <Img name={props.spent ? 'bolt_spent' : 'bolt'} w={s} h={s} abs={{ top: props.cy - s / 2, left: props.cx - s / 2 }} fallback={props.spent ? C.spent : C.yel} />
}

/** Four slanted segments, one per phase (HP drains right to left), with a bolt between each. */
function SplitBar() {
  const n = EDGES.length - 1
  const segW = (W - BOLT_GAP * (n - 1)) / n
  const slant = SLABS.seg.h * SLANT
  const boxW = Math.round(segW + slant + 5)
  const f = bossFrac()
  const lost = chipFrac()
  const kids: ReactEcs.JSX.Element[] = []
  for (let i = 0; i < n; i++) {
    const lo = EDGES[i]
    const hi = EDGES[i + 1]
    const fill = clamp01((f - lo) / (hi - lo))
    const chip = clamp01((lost - lo) / (hi - lo))
    const x = Math.round(i * (segW + BOLT_GAP) - slant / 2)
    kids.push(
      <SlabBox key={`s${i}`} name={fill > 0 || chip > 0 ? 'seg' : 'segGone'} w={boxW} abs={{ top: 0, left: x }}>
        {null}
      </SlabBox>
    )
    kids.push(
      <UiEntity key={`f${i}`} uiTransform={{ positionType: 'absolute', position: { top: 0, left: x }, width: boxW, height: slabH('seg') }}>
        <BarFill bar="seg" fill="fill20" w={boxW} to={fill} color={run.overload > 0 ? C.yel : C.cyan} />
        <BarFill bar="seg" fill="fill20" w={boxW} from={fill} to={chip} color={withA(C.white, 0.55)} />
      </UiEntity>
    )
  }
  THRESHOLDS.forEach((t, i) => {
    const cx = Math.round((i + 1) * segW + i * BOLT_GAP + BOLT_GAP / 2)
    kids.push(<Bolt key={`b${i}`} cx={cx} cy={SLABS.seg.h / 2} spent={run.stage >= t.phase} />)
  })
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { top: BAR_TOP, left: 0 }, width: W, height: slabH('seg') }}>{kids}</UiEntity>
}

/** One slanted bar with the bolts sitting on it at the phase thresholds. */
function ConnectedBar() {
  const f = bossFrac()
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: BAR_TOP - 2, left: 0 }, width: W, height: slabH('conn') }}>
      <SlabBox name="conn" w={W} abs={{ top: 0, left: 0 }} />
      <BarFill bar="conn" fill="fill24" w={W} to={f} color={run.overload > 0 ? C.yel : C.cyan} />
      <BarFill bar="conn" fill="fill24" w={W} from={f} to={chipFrac()} color={withA(C.white, 0.55)} />
      {THRESHOLDS.map((t, i) => (
        <Bolt key={i} cx={Math.round(barX('conn', W, t.at))} cy={SLABS.conn.h / 2} spent={run.stage >= t.phase} />
      ))}
    </UiEntity>
  )
}

/** A yellow (phase) or cyan (boss state) chip with near-black text. */
function Chip(props: { key?: string; v: string; color: Color4; size?: number }) {
  const size = props.size ?? 20
  const body = Math.ceil(textW(props.v, size, 'archivo') + 28)
  return (
    <SlabBox name="chip" w={slabBoxW('chip', body)} tint={props.color} margin={{ left: 10 }}>
      <Txt v={props.v} size={size} w={body} h={SLABS.chip.h} face="archivo" color={C.ink} />
    </SlabBox>
  )
}

function BossRow() {
  const P = T.STORM_PHASES[run.stage]
  const overload = run.overload > 0
  const weak = run.flow === 'fight' && (cast.state === 'cast' || overload)
  const nameW = Math.ceil(textW(BOSS.name, 34, 'archivo') + 16)
  const chips: { v: string; color: Color4; size?: number }[] = []
  if (run.stagger > 0) chips.push({ v: BOSS.staggered, color: C.cyan })
  if (weak) chips.push({ v: BOSS.weakSpot, color: C.cyan, size: hud.weakPop > 0 ? 23 : 20 })
  chips.push(overload ? { v: BOSS.overload(run.overload, T.OVERLOAD_DAMAGE_MUL), color: mix(C.yel, C.white, wave() * 0.5) } : { v: P.name.toUpperCase(), color: C.yel })
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: TOP, left: 0 }, width: W, height: NAME_H, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
      <Txt v={BOSS.name} size={34} w={nameW} h={NAME_H} face="archivo" align="middle-left" shadow={4} />
      <UiEntity uiTransform={{ height: NAME_H, flexDirection: 'row', alignItems: 'flex-end' }}>
        {chips.map((c, i) => (
          <Chip key={`${i}`} v={c.v} color={c.color} size={c.size} />
        ))}
      </UiEntity>
    </UiEntity>
  )
}

function Clock() {
  const v = fmt(run.timeLeft)
  const last = run.timeLeft <= 30
  const body = Math.ceil(textW('0:00', 44, 'archivo') + 40)
  const w = slabBoxW('clock', body)
  return (
    <SlabBox name="clock" w={w} abs={{ top: TOP, right: 56 }}>
      <Txt v={v} size={44} w={body} h={SLABS.clock.h} face="archivo" color={last ? mix(C.yel, C.white, wave()) : C.white} />
    </SlabBox>
  )
}

/** Boss block + clock. Hidden in the lobby; fades in as the fight starts. */
export function BossHud() {
  const on = run.flow === 'fight' || ((run.flow === 'dead' || run.flow === 'won') && run.endDelay > 0)
  if (!on) return null
  const enter = clamp01(anim.fightT / 0.2)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: 200, opacity: enter }}>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: -16 * (1 - enter), left: (1920 - W) / 2 }, width: W, height: 160 }}>
        <BossRow />
        {T.HUD.bossBar === 'connected' ? <ConnectedBar /> : <SplitBar />}
      </UiEntity>
      <Clock />
    </UiEntity>
  )
}

// ---------------- The cast slot ----------------

type SlotView = { name: string; nameTint: Color4; key: string; todo: string; todoColor: Color4; drain: number; showDrain: boolean }

/** What the slot shows now: a cast, else a warning, else a status line, else the urgent objective. */
function slotNow(): SlotView | null {
  if (run.flow !== 'fight') return null
  if (cast.state !== 'off') {
    const live = cast.state === 'live'
    return {
      name: cast.name,
      nameTint: live && Math.floor(anim.t * 4) % 2 === 0 ? mix(C.magenta, C.white, 0.5) : C.magenta,
      key: cast.key,
      todo: cast.todo,
      todoColor: C.white,
      drain: live ? 0 : 1 - Math.min(1, cast.t / Math.max(0.01, cast.len)),
      showDrain: true
    }
  }
  if (warning.t > 0 && warning.text) {
    const tint = warning.color === 'gold' ? C.yel : warning.color === 'cyan' ? C.cyan : warning.color === 'orange' ? C.yel : C.magenta
    const name = warning.countdown ? `${warning.text.toUpperCase()} ${warning.t.toFixed(1)}` : warning.text.toUpperCase()
    return { name, nameTint: tint, key: '', todo: warning.sub, todoColor: C.white, drain: 0, showDrain: false }
  }
  if (screen.statusT > 0 && screen.status) return { name: '', nameTint: C.magenta, key: '', todo: screen.status, todoColor: C.white, drain: 0, showDrain: false }
  const o = currentObjective()
  if (o) return { name: o.text, nameTint: o.tone === 'red' ? C.magenta : C.yel, key: '', todo: o.sub, todoColor: C.white, drain: 0, showDrain: false }
  return null
}

/** Cast slot memory: when its content changes the slabs slide in again; when it empties they fade. */
const slot = { view: null as SlotView | null, sig: '', since: 0, off: 9 }

export function tickCastSlot(dt: number) {
  const v = slotNow()
  if (v) {
    const sig = `${v.name}|${v.todo}`
    // A countdown in the name changes every frame: only the words count.
    const words = sig.replace(/[0-9.]+/g, '')
    if (words !== slot.sig) {
      slot.sig = words
      slot.since = 0
    } else slot.since += dt
    slot.view = v
    slot.off = 0
  } else {
    slot.off += dt
    if (slot.off > 0.2) {
      slot.view = null
      slot.sig = ''
    }
  }
}

const NAME_SIZE = 48
const DO_SIZE = 28
const MAX_DO = 980

export function CastSlot() {
  const v = slot.view
  // The phase change owns the middle of the screen while its name is up.
  if (!v || (screen.bannerPhase && screen.bannerT > 0)) return null
  const fade = slot.off > 0 ? 1 - slot.off / 0.2 : 1
  const k1 = easeBack(slot.since / H.castSlide)
  const k2 = easeBack((slot.since - H.castDelay) / H.castSlide)
  const a1 = clamp01(slot.since / H.castSlide)
  const a2 = clamp01((slot.since - H.castDelay) / H.castSlide)
  const g = SLABS.castName.h * SLANT + 5 // a slab's lean + shadow: the next slab tucks in by this much
  const nameBody = v.name ? Math.ceil(textW(v.name, NAME_SIZE, 'archivo') + 56) : 0
  const nameW = v.name ? slabBoxW('castName', nameBody) : 0
  const keyW = v.key ? textW(v.key, DO_SIZE, 'archivo') + 10 : 0
  let doSize = DO_SIZE
  let todoW = textW(v.todo, doSize, 'archivo')
  if (todoW + keyW + 48 > MAX_DO) {
    doSize = Math.max(16, Math.floor((DO_SIZE * (MAX_DO - 48 - keyW)) / todoW))
    todoW = textW(v.todo, doSize, 'archivo')
  }
  const doBody = v.todo ? Math.ceil(keyW + todoW + 48) : 0
  const doW = v.todo ? slabBoxW('castDo', doBody) : 0
  const rowW = nameW + doW - (nameW && doW ? g : 0)
  const pickOpen = run.picks.length > 0
  const top = pickOpen ? 150 : 330
  const dist = H.castSlideDist
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top, left: Math.round((1920 - rowW) / 2) }, width: rowW, height: 100, opacity: fade }}>
      {v.name ? (
        <SlabBox name="castName" w={nameW} tint={v.nameTint} abs={{ top: 0, left: Math.round(-dist * (1 - k1)) }} opacity={a1}>
          <Txt v={v.name} size={NAME_SIZE} w={nameBody - 40} h={SLABS.castName.h} face="archivo" color={C.ink} />
        </SlabBox>
      ) : null}
      {v.todo ? (
        <SlabBox name="castDo" w={doW} abs={{ top: 0, left: Math.round((nameW ? nameW - g : 0) + dist * (1 - k2)) }} opacity={a2}>
          {v.key ? <Txt v={v.key} size={doSize} w={Math.ceil(keyW)} h={SLABS.castDo.h} face="archivo" color={C.yel} align="middle-left" /> : null}
          <Txt v={v.todo} size={doSize} w={Math.ceil(todoW + 8)} h={SLABS.castDo.h} face="archivo" color={v.todoColor} align="middle-left" />
        </SlabBox>
      ) : null}
      {v.showDrain ? (
        <UiEntity uiTransform={{ positionType: 'absolute', position: { top: slabH('castName') + 1, left: 0 }, width: rowW, height: slabH('thin') }}>
          <SlabBox name="thin" w={rowW} abs={{ top: 0, left: 0 }} />
          <BarFill bar="thin" fill="fill8" w={rowW} to={v.drain} color={C.white} />
        </UiEntity>
      ) : null}
    </UiEntity>
  )
}

