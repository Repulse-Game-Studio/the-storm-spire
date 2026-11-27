// Debug panel (world.json debug.hud only): starts as a small button at top 16 / left 360, clear of the client's
// minimap card.
import ReactEcs, { Button, Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { climb } from '../climb'
import { TIER_NAMES } from '@shared/spire/layout'
import { anyVentOn, padUnderPlayer, setAllVents } from '../level'
import { setWindStyle, toggleSleeveMaterial, WIND_STYLES, windState } from '../updraft'
import { hudLayout, nextHudLayout } from './player'
import {
  debugAttack,
  debugBossHit,
  debugCinematic,
  debugClapPattern,
  debugGustNow,
  debugKill,
  debugLevel,
  debugOverload,
  debugRunes,
  debugStage,
  debugXp,
  fightDebug,
  toggleCalm,
  restart,
  skipTimer,
  startFight,
  toggleGod
} from '../fight'
import { playerChest, playerFeet, polar, tuning } from '../lib'
import { airState, debugStomp, getAim, heal } from '../player'
import { companionTarget } from '../companion'
import { grantTalent } from '../progression'
import { hurtFeed, run } from '../state'
import { sfxState } from '../sfx'
import { musicState } from '../music'
import { eyeSeesPlayer } from '../stormkit'
import { T, TalentId } from '@shared/spire/tuning'
import { FX } from '@shared/spire/fx'
import { DEBUG_HUD, fmt } from './theme'

let showDebug = false
const TALENT_IDS = Object.keys(T.TALENTS) as TalentId[]
let giveI = 0 // the talent the Give button grants (any rank, needs and aspects ignored: it's for testing)
const giveId = () => TALENT_IDS[giveI]

// ---------------- Debug panel ----------------

function Btn(props: { key?: string | number; value: string; onClick: () => void; width?: number; primary?: boolean }) {
  return (
    <Button
      value={props.value}
      variant={props.primary ? 'primary' : 'secondary'}
      fontSize={12}
      uiTransform={{ width: props.width ?? 58, height: 24, margin: 2 }}
      onMouseDown={props.onClick}
    />
  )
}

function Knob(props: { label: string; dec: () => void; inc: () => void }) {
  return (
    <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', height: 28 }}>
      <Label value={props.label} fontSize={13} uiTransform={{ width: 150, height: 24 }} textAlign="middle-left" />
      <Btn value="-" width={38} onClick={props.dec} />
      <Btn value="+" width={38} onClick={props.inc} />
    </UiEntity>
  )
}

const ATTACKS: { label: string; run: () => void }[] = [
  { label: 'Bolts', run: () => debugAttack('bolts') },
  { label: 'Orb', run: () => debugAttack('orb') },
  { label: 'Clap', run: () => debugClapPattern('single') },
  { label: 'Tall clap', run: () => debugClapPattern('tall') },
  { label: 'Sweep', run: () => debugAttack('sweep') },
  { label: 'Shardlings', run: () => debugAttack('shards') },
  { label: 'Gust', run: debugGustNow },
  { label: 'Skyfall', run: () => debugAttack('skyfall') }
]

export function Debug() {
  if (!DEBUG_HUD) return null
  if (!showDebug) {
    return (
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 16, left: 360 } }}>
        <Btn value="Debug" width={70} onClick={() => (showDebug = true)} />
      </UiEntity>
    )
  }
  const f = playerFeet()
  const c = playerChest()
  const p = polar(f)
  const aim = getAim()
  const pad = padUnderPlayer()
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 16, left: 360 }, width: 310, flexDirection: 'column', padding: 8 }}
      uiBackground={{ color: Color4.create(0, 0, 0, 0.5) }}
    >
      <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', height: 24 }}>
        <Label value="DEBUG" fontSize={13} color={Color4.Gray()} uiTransform={{ width: 130, height: 20 }} textAlign="middle-left" />
        <Btn value={run.god ? 'God: ON' : 'God: off'} width={70} primary={run.god} onClick={toggleGod} />
        <Btn value="Hide" width={46} onClick={() => (showDebug = false)} />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Btn value="Start" primary onClick={startFight} />
        <Btn value="Restart" onClick={restart} />
        <Btn value={`To ${fmt(T.DEBUG_SKIP_TO)}`} onClick={skipTimer} />
        <Btn value="Die" width={40} onClick={debugKill} />
        <Btn value="Intro" width={50} onClick={() => debugCinematic('intro')} />
        <Btn value="Outro" width={50} onClick={() => debugCinematic('outro')} />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
        <Label value="Phase" fontSize={12} uiTransform={{ width: 42, height: 24 }} />
        {T.STORM_PHASES.map((_P, i) => (
          <Btn key={i} value={`P${i + 1}`} width={40} primary={run.stage === i && run.flow === 'fight'} onClick={() => debugStage(i)} />
        ))}
        <Btn value="Overload" width={66} onClick={debugOverload} />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {ATTACKS.map((a) => (
          <Btn key={a.label} value={a.label} width={a.label.length > 7 ? 74 : 58} onClick={a.run} />
        ))}
        <Btn value="Runes" width={58} onClick={debugRunes} />
        <Btn value="Stomp" width={58} onClick={debugStomp} />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Btn value="Boss -10%" width={76} onClick={debugBossHit} />
        <Btn value="+50 XP" width={60} onClick={() => debugXp(50)} />
        <Btn value="Level up" width={70} onClick={debugLevel} />
        <Btn value="<" width={26} onClick={() => (giveI = (giveI + TALENT_IDS.length - 1) % TALENT_IDS.length)} />
        <Btn value={`Give ${T.TALENTS[giveId()].name} (${run.talents[giveId()]})`} width={170} onClick={() => grantTalent(giveId())} />
        <Btn value=">" width={26} onClick={() => (giveI = (giveI + 1) % TALENT_IDS.length)} />
        <Btn value={run.noCooldowns ? 'No CD: ON' : 'No CD: off'} width={84} primary={run.noCooldowns} onClick={() => (run.noCooldowns = !run.noCooldowns)} />
        <Btn value={run.wisp ? 'Wisp: on' : 'Wisp: off'} width={74} primary={!run.wisp} onClick={() => (run.wisp = !run.wisp)} />
        <Btn
          value={sfxState.muted ? 'Sound: off' : 'Sound: on'}
          width={84}
          onClick={() => (sfxState.muted = !sfxState.muted)}
        />
        <Btn
          value={musicState.muted ? 'Music: off' : 'Music: on'}
          width={84}
          onClick={() => (musicState.muted = !musicState.muted)}
        />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Btn value={run.calm ? 'Calm: ON' : 'Calm: off'} width={74} primary={run.calm} onClick={toggleCalm} />
        <Btn value={anyVentOn() ? 'Vents: on' : 'Vents: off'} width={78} primary={anyVentOn()} onClick={() => setAllVents(!anyVentOn())} />
        <Btn
          value={`Wind: ${windState.style}`}
          width={132}
          onClick={() => setWindStyle(WIND_STYLES[(WIND_STYLES.indexOf(windState.style) + 1) % WIND_STYLES.length])}
        />
        <Btn value={`Sleeve: ${windState.material}`} width={96} onClick={toggleSleeveMaterial} />
        <Btn value={`HP: ${hudLayout.at}`} width={120} onClick={nextHudLayout} />
        <Btn value="HP -10" width={60} onClick={() => { hurtFeed(run.hp, 10); run.hp = Math.max(1, run.hp - 10) }} />
        <Btn value="HP +10" width={60} onClick={() => heal(10, true)} />
        <Btn value="HP -3" width={54} onClick={() => { hurtFeed(run.hp, 3); run.hp = Math.max(1, run.hp - 3) }} />
        <Btn value={run.bossIdle ? 'AI: off' : 'AI: on'} width={58} primary={run.bossIdle} onClick={() => (run.bossIdle = !run.bossIdle)} />
        <Btn
          value={`From: ${run.aimSource}`}
          width={104}
          onClick={() => (run.aimSource = run.aimSource === 'camera' ? 'avatar' : 'camera')}
        />
      </UiEntity>
      <Label
        value={`Vent smoke: opacity ${FX.ventDust.alpha} · ${FX.ventDust.rate}/s · ${FX.ventDust.tex}`}
        fontSize={12}
        textAlign="middle-left"
        uiTransform={{ height: 20 }}
      />
      <Knob label={`Push x${tuning.push.toFixed(2)}`} dec={() => (tuning.push = Math.max(0.1, tuning.push / 1.5))} inc={() => (tuning.push *= 1.5)} />
      <Knob
        label={`Feet offset ${tuning.feet.toFixed(2)} ${tuning.feetManual ? '(manual)' : tuning.feetMeasured ? '(measured)' : '(guess)'}`}
        dec={() => {
          tuning.feetManual = true
          tuning.feet = Math.round((tuning.feet - 0.05) * 100) / 100
        }}
        inc={() => {
          tuning.feetManual = true
          tuning.feet = Math.round((tuning.feet + 0.05) * 100) / 100
        }}
      />
      <Label
        value={`feet y ${f.y.toFixed(2)}  ground ${airState.groundY.toFixed(2)}  ${airState.grounded ? 'GROUND' : 'AIR'}  peak ${airState.peak.toFixed(2)}`}
        fontSize={12}
        textAlign="middle-left"
        textWrap="wrap" uiTransform={{ minHeight: 16, width: 294 }}
      />
      <Label
        value={`chest y ${c.y.toFixed(2)}  r ${p.r.toFixed(1)}  ang ${p.deg.toFixed(0)}  xz ${f.x.toFixed(1)},${f.z.toFixed(1)}`}
        fontSize={12}
        textAlign="middle-left"
        textWrap="wrap" uiTransform={{ minHeight: 16, width: 294 }}
      />
      <Label
        value={`aim ${aim.dir.x.toFixed(2)},${aim.dir.y.toFixed(2)},${aim.dir.z.toFixed(2)}  flow ${run.flow}`}
        fontSize={12}
        textAlign="middle-left"
        textWrap="wrap" uiTransform={{ minHeight: 16, width: 294 }}
      />
      <Label
        value={`boss ${Math.ceil(run.bossHp)} min ${run.bossMinHp}  next ${Math.max(0, fightDebug.nextIn()).toFixed(1)}s  last ${fightDebug.lastMove()}`}
        fontSize={12}
        textAlign="middle-left"
        textWrap="wrap" uiTransform={{ minHeight: 16, width: 294 }}
      />
      <Label
        value={`tier under you ${pad ? TIER_NAMES[pad.tier] : '-'}  fight tier ${TIER_NAMES[climb.fightTier]}`}
        fontSize={12}
        textAlign="middle-left"
        textWrap="wrap" uiTransform={{ minHeight: 16, width: 294 }}
      />
      <Label
        value={`charge ${climb.charges.map((c, i) => `${i}:${c}`).join(' ')}`}
        fontSize={12}
        textAlign="middle-left"
        textWrap="wrap" uiTransform={{ minHeight: 16, width: 294 }}
      />
      <Label
        value={`boss sees you: ${eyeSeesPlayer() ? 'yes' : 'no'}  wisp: ${companionTarget()}`}
        fontSize={12}
        textAlign="middle-left"
        textWrap="wrap" uiTransform={{ minHeight: 16, width: 294 }}
      />
      <Label
        value={`now ${fightDebug.attack()}  shardlings ${fightDebug.shards()}  iframes ${run.iframes.toFixed(1)}`}
        fontSize={12}
        textAlign="middle-left"
        textWrap="wrap" uiTransform={{ minHeight: 16, width: 294 }}
      />
    </UiEntity>
  )
}

