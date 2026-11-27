// The phase change (a lightning bolt that grows along its own zigzag across the screen, then the name pops in on a
// dark ink brush stroke, in the phase's colour with a thick ink outline, the kicker and subtitle on strokes), the
// same treatment for the other banners (Overload, the win), the skill pop over the avatar, the lance charge meter,
// the edge vignette and the black fade.
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { BANNERS, LANCE, TOUCH } from '@shared/spire/onboarding'
import { T } from '@shared/spire/tuning'
import { hud, run, screen } from '../state'
import { cinema, cinemaDebug } from '../cinema'
import { World } from '@shared'
import { CINEMA_SKIP } from '@shared/spire/onboarding'
import { cast } from '../stormkit'
import { ui } from './art'
import { CenterRow, fitSize, Glyph, Img, StrokeBox, textW, Txt } from './parts'
import { LANCE_ART, SEAM, STAGE_COL } from './shapes'
import strike from './strike.generated.json'
import { anim, C, clamp01, easeOut, hex, mix, popScale, withA } from './theme'
import { view, vy } from './view'
import { touchDown } from '../touch'

const H = T.HUD
const STAGE = STAGE_COL.map((h) => hex(h))
const SEAM_TOP = 290 - (SEAM.halfH - SEAM.h) / 2

export function PhaseChange() {
  if (screen.bannerT <= 0 || !screen.banner) return null
  const total = screen.bannerLen
  const since = Math.max(0, total - screen.bannerT)
  const out = clamp01(screen.bannerT / H.bannerFade)
  const pk = (since - H.namePopAt) / H.namePop
  const textA = clamp01(pk / 0.6) * out
  const scale = pk > 0 ? popScale(pk) : 1.25
  const name = screen.banner
  const base = fitSize(name, 140, 1700, 'archivo', 60)
  const size = Math.round(base * scale)
  const nameW = Math.ceil(textW(name, size, 'archivo') + 40)
  // The first phase's subtitle names keys: a touch screen gets its own.
  const sub = view.touch && screen.bannerSub === BANNERS.phaseSub[0] ? TOUCH.phaseSub0 : screen.bannerSub
  const subBody = sub ? Math.ceil(textW(sub, 26, 'archivo') + 110) : 0
  const kicker = screen.bannerKicker
  const kickerW = kicker ? Math.ceil(textW(kicker, 22, 'archivo') + 90) : 0
  // The name sits on a dark ink brush stroke a little wider than it (sized for the settled name, not the pop).
  const plateW = Math.ceil(textW(name, base, 'archivo') + 220)
  // A phase change wears its storm phase's colour (STAGE_COL, as on the clock); Overload and the win are yellow.
  const accent = screen.bannerPhase ? STAGE[Math.min(run.stage, STAGE.length - 1)] : C.yel
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }}>
      <Strike since={since} out={out} tint={accent} />
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 290, left: 0 }, width: '100%', flexDirection: 'column', alignItems: 'center', opacity: textA }}>
        {kicker ? (
          <StrokeBox w={kickerW} h={40} tint={C.white}>
            <Txt v={kicker} size={22} w={kickerW - 40} h={40} face="archivo" color={C.ink} />
          </StrokeBox>
        ) : (
          <UiEntity uiTransform={{ height: 40 }} />
        )}
        <UiEntity uiTransform={{ width: plateW, height: 170, justifyContent: 'center', alignItems: 'center' }}>
          <StrokeBox w={plateW} h={150} tint={C.violet} abs={{ top: 10, left: 0 }} />
          <Txt v={name} size={size} w={nameW} h={170} face="archivo" color={accent} outline={5} shadow={7} abs={{ top: 0, left: (plateW - nameW) / 2 }} />
        </UiEntity>
        {sub ? (
          <StrokeBox w={subBody} h={54} tint={accent}>
            <Txt v={sub} size={26} w={subBody - 60} h={54} face="archivo" color={C.ink} />
          </StrokeBox>
        ) : null}
      </UiEntity>
    </UiEntity>
  )
}

/** Rows of the strike atlas, as React-ECS uvs (bottom-left, top-left, top-right, bottom-right; v up). */
function frameUvs(f: number): number[] {
  const t = 1 - f / strike.frames
  const b = 1 - (f + 1) / strike.frames
  return [0, b, 0, t, 1, t, 1, b]
}

/**
 * The painted strike growing along its own zigzag (frames from make-hud), a hot glow riding the tip, then the
 * full-resolution halves once it has crossed the screen.
 */
function Strike(props: { since: number; out: number; tint: Color4 }) {
  const p = props.since / H.seamWipe
  // Drawn for 1920 across, stretched to the canvas's width so it always crosses the whole screen.
  const sw = view.w
  const half = Math.ceil(sw / 2)
  const box = { positionType: 'absolute' as const, position: { top: SEAM_TOP, left: 0 }, width: sw, height: SEAM.halfH, opacity: props.out }
  if (p >= 1)
    return (
      <UiEntity uiTransform={box}>
        <Img name="seam_ink_l" w={half} h={SEAM.halfH} color={props.tint} abs={{ top: 0, left: 0 }} />
        <Img name="seam_ink_r" w={half} h={SEAM.halfH} color={props.tint} abs={{ top: 0, left: sw - half }} />
      </UiEntity>
    )
  const f = Math.min(strike.frames - 1, Math.floor(p * strike.frames))
  const [hx0, hy] = strike.heads.ink[f]
  const hx = (hx0 * sw) / SEAM.w
  const flick = 0.75 + 0.25 * Math.sin(props.since * 90)
  const G = 220
  return (
    <UiEntity uiTransform={box}>
      <Img name="strike_ink" w={sw} h={SEAM.halfH} uvs={frameUvs(f)} color={props.tint} abs={{ top: 0, left: 0 }} />
      <Img name="glow" w={G * 2} h={G} color={withA(props.tint, 0.55 * flick)} abs={{ top: hy - G / 2, left: hx - G }} />
      <Img name="glow" w={G} h={G / 2} color={withA(C.white, 0.9 * flick)} abs={{ top: hy - G / 4, left: hx - G / 2 }} />
    </UiEntity>
  )
}

/** One soft white flash as the phase-change bolt lands. */
export function Flash() {
  if (screen.bannerT <= 0 || !screen.bannerPhase) return null
  const since = screen.bannerLen - screen.bannerT - H.flashAt
  if (since < 0 || since > H.flashSeconds) return null
  const k = since / H.flashSeconds
  const a = k < 0.1 ? (k / 0.1) * H.flashPeak : H.flashPeak * (1 - (k - 0.1) / 0.9)
  return <UiEntity uiTransform={FULL} uiBackground={{ color: Color4.create(1, 1, 1, a) }} />
}

const POP_COLOR = { gold: C.yel, vital: C.green, steel: C.white }

export function SkillPop() {
  const p = hud.pop
  if (p.t <= 0) return null
  const since = T.POP_SECONDS - p.t
  const size = Math.round(40 * popScale(since / 0.2))
  const w = Math.ceil(textW(p.text, size, 'archivo') + 30)
  return (
    // Lifted over the lance charge meter while it's up, so the two never overlap.
    <CenterRow top={vy(run.lanceCharge >= 0 ? 340 : 440) - Math.round(24 * easeOut(since / T.POP_SECONDS))}>
      <Txt v={p.text} size={size} w={w} h={56} face="archivo" color={POP_COLOR[p.tone]} shadow={4} opacity={clamp01(p.t / 0.25)} />
    </CenterRow>
  )
}

/**
 * The Beacon Lance charge, in the middle of the screen above the avatar's head: a hand-inked lance that fills with
 * light from the butt to the tip as you hold, with a hot glow riding the front. Under the minimum (a release would
 * fizzle) the light is dim; two inked wedges pinch the shaft at the minimum (white, yellow once passed). Full: the whole lance flashes white, a glow swells
 * behind it and a star flares at the tip. The word under it says what to do.
 */
export function LanceBar() {
  if (run.lanceCharge < 0 || run.flow !== 'fight') return null
  const k = Math.min(1, run.lanceCharge / T.LANCE_MAX_CHARGE)
  const min = T.LANCE_MIN_CHARGE / T.LANCE_MAX_CHARGE
  const full = k >= 1
  const armed = k >= min
  const p = 0.5 + 0.5 * Math.sin(anim.t * 18)
  const { w, h } = LANCE_ART
  const light = full ? mix(C.yel, C.white, 0.4 + 0.6 * p) : armed ? C.yel : withA(C.yel, 0.5)
  const lit = Math.round(w * k)
  const word = full ? LANCE.full : armed ? LANCE.charging : LANCE.hold
  const size = full ? Math.round(30 * (1 + 0.08 * p)) : 24
  const wordW = Math.ceil(textW(word, size, 'archivo') + 16)
  const STAR = Math.round(110 + 24 * p)
  const NOTCH = 22
  const notch = armed ? C.yel : C.white
  return (
    <CenterRow top={vy(420)}>
      <UiEntity uiTransform={{ width: w, height: h + 44, flexDirection: 'column', alignItems: 'center' }}>
        {full ? <Img name="glow" w={w + 200} h={h + 90} color={withA(C.white, 0.35 + 0.3 * p)} abs={{ top: -45, left: -100 }} /> : null}
        <UiEntity uiTransform={{ width: w, height: h }}>
          <Img name="lance_art" w={w} h={h} color={C.rim} abs={{ top: 0, left: 0 }} fallback={C.rim} />
          <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: lit, height: h, overflow: 'hidden' }}>
            <Img name="lance_art" w={w} h={h} color={light} abs={{ top: 0, left: 0 }} />
          </UiEntity>
          {armed && !full ? <Img name="glow" w={90} h={60} color={withA(C.yel, 0.8)} abs={{ top: h / 2 - 30, left: lit - 45 }} /> : null}
          <Img name="notch_down" w={NOTCH} h={NOTCH} color={notch} abs={{ top: h / 2 - 8 - NOTCH, left: Math.round(w * min - NOTCH / 2) }} fallback={notch} />
          <Img name="notch_up" w={NOTCH} h={NOTCH} color={notch} abs={{ top: h / 2 + 8, left: Math.round(w * min - NOTCH / 2) }} fallback={notch} />
          {full ? <Glyph id="keen" size={STAR} color={C.white} abs={{ top: h / 2 - STAR / 2, left: w - STAR / 2 - 6 }} /> : null}
        </UiEntity>
        <Txt v={word} size={size} w={wordW} h={44} face="archivo" color={full ? C.white : armed ? C.yel : withA(C.white, 0.7)} outline={2} shadow={3} />
      </UiEntity>
    </CenterRow>
  )
}

const FULL = { positionType: 'absolute' as const, position: { top: 0, left: 0 }, width: '100%' as const, height: '100%' as const }

/** The tint the vignette shows now, or null: a hit / heal / level-up fade, white during a Skyfall cast, faint red under 30 % HP. */
function vignetteColor(): Color4 | null {
  if (hud.vignetteT > 0) {
    const v = hud.vignette
    return withA(v, Math.max(v.a, 0.6) * (hud.vignetteT / hud.vignetteLen))
  }
  if (run.flow === 'fight' && cast.state !== 'off' && cast.kinds.includes('skyfall')) {
    const f = cast.state === 'live' ? 1 : Math.min(1, cast.t / Math.max(0.01, cast.len))
    return withA(C.white, 0.15 + 0.5 * f)
  }
  if (run.flow === 'fight' && run.maxHp > 0 && run.hp / run.maxHp < H.lowHp) return withA(C.magenta, 0.22)
  return null
}

export function Vignette() {
  const c = vignetteColor()
  if (!c || !ui('vignette')) return null
  return <Img name="vignette" w="100%" h="100%" color={c} abs={{ top: 0, left: 0 }} />
}

export function Fade() {
  if (screen.fade <= 0) return null
  return <UiEntity uiTransform={FULL} uiBackground={{ color: Color4.create(0, 0, 0, screen.fade) }} />
}

/** A cinematic: the black it fades through, and the skip hint in the corner while the video is up. */
export function Cinema() {
  if (cinema.step === 'off') return null
  const hint = cinema.step === 'play' || cinema.step === 'load'
  return (
    <UiEntity uiTransform={FULL}>
      {cinema.black > 0 ? <UiEntity uiTransform={FULL} uiBackground={{ color: Color4.create(0, 0, 0, cinema.black) }} /> : null}
      {World.debug.hud ? <Txt v={cinemaDebug()} size={18} w={900} h={26} face="mono" color={C.yel} align="middle-left" shadow={2} abs={{ bottom: 48, left: 64 }} /> : null}
      {hint && !view.touch ? <Txt v={CINEMA_SKIP} size={22} w={200} h={30} face="archivo" color={C.yel} align="middle-right" shadow={2} abs={{ bottom: 48, right: 64 }} opacity={0.85} /> : null}
      {/* On a touch screen the whole screen is the skip button. */}
      {hint && view.touch ? (
        <UiEntity uiTransform={FULL} onMouseDown={() => touchDown('skip')}>
          <Txt v={TOUCH.cinemaSkip} size={26} w={300} h={36} face="archivo" color={C.yel} align="middle-right" shadow={2} abs={{ bottom: 48, right: 64 }} opacity={0.85} />
        </UiEntity>
      ) : null}
    </UiEntity>
  )
}
