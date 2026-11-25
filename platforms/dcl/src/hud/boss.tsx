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
import { BarFill, barX, BrushBar, fitSize, Img, SlabBox, slabBoxW, slabH, StrokeBox, textW, Txt } from './parts'
import { BOLT, BRUSH, INKCLOCK, SLABS, SLANT, slabGeom, STAGE_COL, STROKE } from './shapes'
import { anim, C, clamp01, easeBack, fmt, hex, mix, wave, withA } from './theme'

const H = T.HUD
const TOP = 34
const W = 960
const NAME_H = 40
const BAR_TOP = TOP + NAME_H + 10
const BOLT_GAP = 22 // a bolt takes 30 px, overlapping each segment by 4

/** Phase thresholds as boss-HP fractions, ascending, with the phase each one starts: [{ at: 0.25, phase: 3 }, …]. */
const THRESHOLDS = T.STORM_PHASES.map((p, i) => ({ at: p.hpFrom, phase: i }))
  .filter((p) => p.at < 1)
  .sort((a, b) => a.at - b.at)
const EDGES = [0, ...THRESHOLDS.map((t) => t.at), 1]

/** The "just lost" end of the boss bar (fraction), or the current fraction when nothing was just lost. */
function chipFrac() {
  const f = bossFrac()
  const k = Math.min(1, hud.bossChip.t / H.chipDrain)
  return k > 0 ? f + (hud.bossChip.from / T.BOSS_HP - f) * k : f
}

/** The boss bar shows the boss's state itself: cyan fill normally; while it casts (the eye is a weak spot) the fill
 * pulses toward white with a cyan glow behind the bar; staggered = white fill, white glow; Overload = yellow fill,
 * yellow glow. A weak-spot hit flashes the fill white. */
function barLook(): { fill: Color4; glow: Color4 | null } {
  const pop = clamp01(hud.weakPop / 0.12)
  const fighting = run.flow === 'fight'
  if (run.overload > 0) return { fill: mix(C.yel, C.white, pop), glow: withA(C.yel, 0.7 + 0.3 * wave()) }
  if (fighting && run.stagger > 0) return { fill: mix(mix(C.cyan, C.white, 0.7), C.white, pop), glow: withA(C.white, 0.8) }
  if (fighting && cast.state === 'cast') return { fill: mix(C.cyan, C.white, Math.max(pop, 0.35 * wave())), glow: withA(C.cyan, 0.6 + 0.4 * wave()) }
  return { fill: mix(C.cyan, C.white, pop), glow: null }
}

/** The state under the right end of the bar, FF7R-style: STAGGERED, or WEAK SPOT with its multiplier while the eye
 * is open (a casting boss). Text on nothing, with the hard shadow; coloured like the bar's glow. */
function BarLabel() {
  if (run.flow !== 'fight' || run.overload > 0) return null
  const stag = run.stagger > 0
  if (!stag && cast.state !== 'cast') return null
  const v = stag ? BOSS.staggered : BOSS.weakSpot(T.CRIT_MUL)
  const w = Math.ceil(textW(v, 22, 'archivo') + 12)
  const g = slabGeom(SLABS.conn)
  return (
    <Txt
      v={v}
      size={22}
      w={w}
      h={28}
      face="archivo"
      color={stag ? C.white : mix(C.cyan, C.white, clamp01(hud.weakPop / 0.12))}
      align="middle-right"
      shadow={3}
      abs={{ top: CAST_TOP, left: Math.round(W - g.shadow - g.slant - w) }}
    />
  )
}

const CAST_TOP = BAR_TOP - 2 + slabH('conn') + 4 // the row under the boss bar: the cast (centre), the state label (right)
const CAST_W = 520

/** The boss's cast, WoW-style: one brush-stroke bar centred under the boss bar that fills as the cast runs, the attack name
 * inside it and the seconds left at its right end. Full and flickering while live. */
function BossCast() {
  if (run.flow !== 'fight' || cast.state === 'off') return null
  const live = cast.state === 'live'
  const k = live ? 1 : Math.min(1, cast.t / Math.max(0.01, cast.len))
  const flick = live && Math.floor(anim.t * 4) % 2 === 0
  const g = slabGeom(SLABS.castInk)
  const inner = CAST_W - g.slant
  const secs = live ? BOSS.now : Math.max(0, cast.len - cast.t).toFixed(1)
  const name = cast.name
  const size = fitSize(name, 20, inner - 120, 'archivo')
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: CAST_TOP + 38, left: Math.round((W - CAST_W) / 2) }, width: CAST_W, height: SLABS.castInk.h }}>
      <BrushBar bar="cast" fills={[{ to: k, color: flick ? mix(C.magenta, C.white, 0.5) : C.magenta }]} />
      <Txt v={name} size={size} w={inner} h={SLABS.castInk.h} face="archivo" outline={2} shadow={2} abs={{ top: 0, left: Math.round(g.slant / 2) }} />
      <Txt v={secs} size={16} w={60} h={SLABS.castInk.h} face="archivo" align="middle-right" outline={1} shadow={2} abs={{ top: 0, left: Math.round(g.slant / 2 + inner - 70) }} />
    </UiEntity>
  )
}

/** The soft glow behind the bar (barLook). */
function BarGlow() {
  const g = barLook().glow
  if (!g) return null
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: W, height: 160 }}>
      <Img name="glow" w={W + 200} h={150} color={g} abs={{ top: BAR_TOP + SLABS.conn.h / 2 - 75, left: -100 }} />
      <Img name="glow" w={W + 80} h={80} color={g} abs={{ top: BAR_TOP + SLABS.conn.h / 2 - 40, left: -40 }} />
    </UiEntity>
  )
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
  const look = barLook()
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
        <BarFill bar="seg" fill="fill20" w={boxW} to={chip} color={C.hurt} />
        <BarFill bar="seg" fill="fill20" w={boxW} to={fill} color={look.fill} />
      </UiEntity>
    )
  }
  THRESHOLDS.forEach((t, i) => {
    const cx = Math.round((i + 1) * segW + i * BOLT_GAP + BOLT_GAP / 2)
    kids.push(<Bolt key={`b${i}`} cx={cx} cy={SLABS.seg.h / 2} spent={run.stage >= t.phase} />)
  })
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { top: BAR_TOP, left: 0 }, width: W, height: slabH('seg') }}>{kids}</UiEntity>
}

/** One brush-stroke bar (like the player's HP bar) with the bolts sitting on it at the phase thresholds. The red
 * lost part runs from the bar's start under the fill, so both its ends keep the lean at any width. */
function ConnectedBar() {
  const f = bossFrac()
  const bw = slabBoxW(BRUSH.boss.slab, BRUSH.boss.body)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: BAR_TOP - 2, left: 0 }, width: W, height: SLABS.bossInk.h }}>
      <BrushBar bar="boss" fills={[{ to: chipFrac(), color: C.hurt }, { to: f, color: barLook().fill }]} />
      {THRESHOLDS.map((t, i) => (
        <Bolt key={i} cx={Math.round(barX('bossInk', bw, t.at))} cy={SLABS.bossInk.h / 2} spent={run.stage >= t.phase} />
      ))}
    </UiEntity>
  )
}

function BossRow() {
  const nameW = Math.ceil(textW(BOSS.name, 28, 'archivo') + 16)
  return <Txt v={BOSS.name} size={28} w={nameW} h={NAME_H} face="archivo" align="middle-left" shadow={3} abs={{ top: TOP + 4, left: 0 }} />
}

const { w: CW, h: CH, inset: CI, shadow: CS } = INKCLOCK
const CLOCK_W = CW + CI * 2 + CS
const CLOCK_H = CH + CI * 2 + CS
const CLOCK_RIGHT = 56
const STAGE = STAGE_COL.map((h) => hex(h))
const stageColor = () => STAGE[Math.min(run.stage, STAGE.length - 1)]

/** The clock: an inked box (violet face, rim in the phase's colour); the last 30 s turn it dark red with a red rim, the time pulsing. */
function Clock() {
  const v = fmt(run.timeLeft)
  const last = run.timeLeft <= 30
  const box = { top: TOP, left: 1920 - CLOCK_RIGHT - CLOCK_W }
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: box, width: CLOCK_W, height: CLOCK_H }}>
      <Img name="inkclock" w={CLOCK_W} h={CLOCK_H} color={last ? C.late : C.violet} abs={{ top: 0, left: 0 }} fallback={C.violet} />
      <Img name="inkclock_rim" w={CLOCK_W} h={CLOCK_H} color={last ? C.hurt : stageColor()} abs={{ top: 0, left: 0 }} />
      <Txt v={v} size={52} w={CW} h={CH} face="archivo" outline={3} shadow={4} color={last ? mix(C.white, C.hurt, wave() * 0.6) : C.white} abs={{ top: CI - 4, left: CI }} />
    </UiEntity>
  )
}

/** The current phase (in its STAGE_COL colour; red in the last 30 s), or the Overload countdown, in ink on a brush stroke under the
 * clock, overlapping its bottom edge and centred on it. The stroke stretches to the text. */
function PhaseChip() {
  const v = run.overload > 0 ? BOSS.overload(run.overload, T.OVERLOAD_DAMAGE_MUL) : T.STORM_PHASES[run.stage].name.toUpperCase()
  const last = run.timeLeft <= 30
  const color = run.overload > 0 ? mix(C.yel, C.white, wave() * 0.5) : last ? C.hurt : stageColor()
  const body = Math.max(CW - 20, Math.ceil(textW(v, 18, 'archivo') + 36))
  const k = body / STROKE.w
  const art = { w: Math.round((STROKE.w + STROKE.pad * 2 + STROKE.shadow) * k), h: STROKE.h + STROKE.pad * 2 + STROKE.shadow }
  const top = TOP + CI + CH - 12
  const mid = 1920 - CLOCK_RIGHT - CLOCK_W + CI + CW / 2
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top, left: Math.round(mid - body / 2) }, width: body, height: STROKE.h }}>
      <Img name="stroke" w={art.w} h={art.h} color={color} abs={{ top: -STROKE.pad, left: -Math.round(STROKE.pad * k) }} fallback={color} />
      <Txt v={v} size={18} w={body} h={STROKE.h} face="archivo" color={C.ink} abs={{ top: 0, left: 0 }} />
    </UiEntity>
  )
}

/** Boss block + clock. Hidden in the lobby; fades in as the fight starts. */
export function BossHud() {
  const on = run.flow === 'fight' || ((run.flow === 'dead' || run.flow === 'won') && run.endDelay > 0)
  if (!on) return null
  const enter = clamp01(anim.fightT / 0.2)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: 220, opacity: enter }}>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: -16 * (1 - enter), left: (1920 - W) / 2 }, width: W, height: 200 }}>
        <BarGlow />
        <BossRow />
        <BarLabel />
        <BossCast />
        {T.HUD.bossBar === 'connected' ? <ConnectedBar /> : <SplitBar />}
      </UiEntity>
      <Clock />
      <PhaseChip />
    </UiEntity>
  )
}

// ---------------- The cast slot ----------------

type SlotView = { name: string; nameTint: Color4; key: string; todo: string; todoColor: Color4 }

/** How-to tips for the boss's attacks: the first T.HUD.castTips casts of each attack (by what to do) show it in the
 * middle slot, then never again (kept across restarts). */
export const castTips = { seen: {} as Record<string, number>, show: false, prev: 'off' as typeof cast.state }

function trackCastTips() {
  if (castTips.prev === 'off' && cast.state !== 'off' && cast.todo) {
    const n = (castTips.seen[cast.todo] ?? 0) + 1
    castTips.seen[cast.todo] = n
    castTips.show = n <= H.castTips
  }
  if (cast.state === 'off') castTips.show = false
  castTips.prev = cast.state
}

/** What the slot shows now: a cast's how-to tip (its first few times), else a warning, else a status line, else
 * the urgent objective. The cast itself is under the boss bar (BossCast). */
function slotNow(): SlotView | null {
  if (run.flow !== 'fight') return null
  if (cast.state !== 'off' && castTips.show) return { name: '', nameTint: C.magenta, key: cast.key, todo: cast.todo, todoColor: C.white }
  if (warning.t > 0 && warning.text) {
    const tint = warning.color === 'gold' ? C.yel : warning.color === 'cyan' ? C.cyan : warning.color === 'orange' ? C.yel : C.magenta
    const name = warning.countdown ? `${warning.text.toUpperCase()} ${warning.t.toFixed(1)}` : warning.text.toUpperCase()
    return { name, nameTint: tint, key: '', todo: warning.sub, todoColor: C.white }
  }
  if (screen.statusT > 0 && screen.status) return { name: '', nameTint: C.magenta, key: '', todo: screen.status, todoColor: C.white }
  const o = currentObjective()
  if (o) return { name: o.text, nameTint: o.tone === 'red' ? C.magenta : C.yel, key: '', todo: o.sub, todoColor: C.white }
  return null
}

/** Cast slot memory: when its content changes the slabs slide in again; when it empties they fade. */
const slot = { view: null as SlotView | null, sig: '', since: 0, off: 9 }

export function tickCastSlot(dt: number) {
  trackCastTips()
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

const NAME_SIZE = 34
const DO_SIZE = 22
const MAX_DO = 760
const NAME_H_TIP = 66
const DO_H_TIP = 54

/** The middle slot: a warning's name on top (on a tinted brush stroke) and what to do under it (on a violet stroke,
 * the key in yellow), both centred and stacked. The name slides in from the left, the line under it from the right. */
export function CastSlot() {
  const v = slot.view
  // A banner (phase change, Overload, the win) owns the middle of the screen while its name is up.
  if (!v || (screen.banner && screen.bannerT > 0)) return null
  const fade = slot.off > 0 ? 1 - slot.off / 0.2 : 1
  const k1 = easeBack(slot.since / H.castSlide)
  const k2 = easeBack((slot.since - H.castDelay) / H.castSlide)
  const a1 = clamp01(slot.since / H.castSlide)
  const a2 = clamp01((slot.since - H.castDelay) / H.castSlide)
  const nameBody = v.name ? Math.ceil(textW(v.name, NAME_SIZE, 'archivo') + 100) : 0
  const nameW = nameBody
  const keyW = v.key ? textW(v.key, DO_SIZE, 'archivo') + 10 : 0
  let doSize = DO_SIZE
  let todoW = textW(v.todo, doSize, 'archivo')
  if (todoW + keyW + 90 > MAX_DO) {
    doSize = Math.max(14, Math.floor((DO_SIZE * (MAX_DO - 90 - keyW)) / todoW))
    todoW = textW(v.todo, doSize, 'archivo')
  }
  const doBody = v.todo ? Math.ceil(keyW + todoW + 90) : 0
  const doW = doBody
  const boxW = Math.max(nameW, doW)
  const doTop = v.name ? NAME_H_TIP + 8 : 0
  const pickOpen = run.picks.length > 0
  const top = pickOpen ? 206 : 330 // clear of the boss's cast bar
  const dist = H.castSlideDist
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top, left: Math.round((1920 - boxW) / 2) }, width: boxW, height: doTop + DO_H_TIP, opacity: fade }}>
      {v.name ? (
        <StrokeBox w={nameW} h={NAME_H_TIP} tint={v.nameTint} abs={{ top: 0, left: Math.round((boxW - nameW) / 2 - dist * (1 - k1)) }} opacity={a1}>
          <Txt v={v.name} size={NAME_SIZE} w={nameBody - 32} h={NAME_H_TIP} face="archivo" color={C.ink} />
        </StrokeBox>
      ) : null}
      {v.todo ? (
        <StrokeBox w={doW} h={DO_H_TIP} tint={C.violet} abs={{ top: doTop, left: Math.round((boxW - doW) / 2 + dist * (1 - k2)) }} opacity={a2}>
          {v.key ? <Txt v={v.key} size={doSize} w={Math.ceil(keyW)} h={DO_H_TIP} face="archivo" color={C.yel} align="middle-left" outline={1} /> : null}
          <Txt v={v.todo} size={doSize} w={Math.ceil(todoW + 8)} h={DO_H_TIP} face="archivo" color={v.todoColor} outline={1} />
        </StrokeBox>
      ) : null}
    </UiEntity>
  )
}
