// The phase change (a lightning bolt drawn across the screen left to right, then the name pops in with a thick
// outline, a hard shadow and a violet glow; no band), the same treatment for the other banners (Overload, the win),
// the skill pop over the avatar, the lance charge line, the edge vignette and the black fade.
import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { T } from '@shared/spire/tuning'
import { hud, run, screen } from '../state'
import { cast } from '../stormkit'
import { ui } from './art'
import { BarFill, CenterRow, fitSize, Img, SlabBox, slabBoxW, slabH, textW, Txt } from './parts'
import { SEAM, SLABS } from './shapes'
import { C, clamp01, easeInOut, easeOut, popScale, withA } from './theme'

const H = T.HUD
const SEAM_TOP = 290 - (SEAM.halfH - SEAM.h) / 2

export function PhaseChange() {
  if (screen.bannerT <= 0 || !screen.banner) return null
  const total = screen.bannerLen
  const since = Math.max(0, total - screen.bannerT)
  const out = clamp01(screen.bannerT / H.bannerFade)
  const wipe = easeInOut(since / H.seamWipe)
  const pk = (since - H.namePopAt) / H.namePop
  const textA = clamp01(pk / 0.6) * out
  const scale = pk > 0 ? popScale(pk) : 1.25
  const name = screen.banner
  const base = fitSize(name, 140, 1700, 'archivo', 60)
  const size = Math.round(base * scale)
  const nameW = Math.ceil(textW(name, size, 'archivo') + 40)
  const sub = screen.bannerSub
  const subBody = sub ? Math.ceil(textW(sub, 26, 'archivo') + 48) : 0
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }}>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: SEAM_TOP, left: 0 }, width: Math.round(SEAM.w * wipe), height: SEAM.halfH, overflow: 'hidden', opacity: out }}>
        <Img name="seam_l" w={SEAM.halfW} h={SEAM.halfH} abs={{ top: 0, left: 0 }} />
        <Img name="seam_r" w={SEAM.halfW} h={SEAM.halfH} abs={{ top: 0, left: SEAM.halfW }} />
      </UiEntity>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 300 + 32, left: 0 }, width: '100%', flexDirection: 'row', justifyContent: 'center', opacity: textA }}>
        <Img name="glow" w={nameW + 240} h={300} color={withA(C.rim, 0.8)} abs={{ top: -70, left: (1920 - nameW - 240) / 2 }} />
      </UiEntity>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 300, left: 0 }, width: '100%', flexDirection: 'column', alignItems: 'center', opacity: textA }}>
        {screen.bannerKicker ? <Txt v={screen.bannerKicker} size={24} w={700} h={32} face="archivo" color={C.yel} shadow={2} /> : <UiEntity uiTransform={{ height: 32 }} />}
        <UiEntity uiTransform={{ width: nameW, height: 160, justifyContent: 'center', alignItems: 'center' }}>
          <Txt v={name} size={size} w={nameW} h={160} face="archivo" outline={3} shadow={6} abs={{ top: 0, left: 0 }} />
        </UiEntity>
        {sub ? (
          <SlabBox name="sub" w={slabBoxW('sub', subBody)} margin={{ top: 10 }}>
            <Txt v={sub} size={26} w={subBody - 20} h={SLABS.sub.h} face="archivo" color={C.ink} />
          </SlabBox>
        ) : null}
      </UiEntity>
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
    <CenterRow top={Math.round(440 - 24 * easeOut(since / T.POP_SECONDS))}>
      <Txt v={p.text} size={size} w={w} h={56} face="archivo" color={POP_COLOR[p.tone]} shadow={4} opacity={clamp01(p.t / 0.25)} />
    </CenterRow>
  )
}

export function LanceBar() {
  if (run.lanceCharge < 0 || run.flow !== 'fight') return null
  const k = Math.min(1, run.lanceCharge / T.LANCE_MAX_CHARGE)
  const w = slabBoxW('thin', 220)
  return (
    <CenterRow top={520}>
      <UiEntity uiTransform={{ width: w, height: slabH('thin') }}>
        <SlabBox name="thin" w={w} abs={{ top: 0, left: 0 }} />
        <BarFill bar="thin" fill="fill8" w={w} to={k} color={k >= 1 ? C.white : C.yel} />
        <UiEntity
          uiTransform={{ positionType: 'absolute', position: { top: -3, left: Math.round((220 * T.LANCE_MIN_CHARGE) / T.LANCE_MAX_CHARGE) }, width: 3, height: 14 }}
          uiBackground={{ color: C.white }}
        />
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
