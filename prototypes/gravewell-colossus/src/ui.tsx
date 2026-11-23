// HUD: fight timer, HP, pull, objective; debug panel (skip timer, pull −/+, force −/+);
// death and win screens.
import ReactEcs, { Button, Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { isChained, SIDES } from './colossus'
import { CFG, forceScale, live } from './config'
import { debugSkip, fight, minute, restart, startFight } from './fight'

const fmt = (s: number) => {
  const t = Math.max(0, Math.ceil(s))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

function objective(): string {
  switch (fight.phase) {
    case 'idle':
      return 'Step into the sinkhole (or press Start) to begin.'
    case 'collapse':
      return 'THE SINKHOLE IS COLLAPSING'
    case 'fight': {
      if (fight.coreOpen) return 'The core is exposed! Dive-glide from the rim into the chest.'
      const left = SIDES.filter((s) => !isChained(s)).map((s) => s.toUpperCase())
      return `Climb to the rim and hold the ${left.join(' and ')} anchor${left.length > 1 ? 's' : ''} for ${CFG.ANCHOR_HOLD_SECONDS} s.`
    }
    default:
      return ''
  }
}

function Hud() {
  const low = fight.remaining <= 60
  const holding = SIDES.filter((s) => fight.hold[s] > 0 && !isChained(s))
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 12, left: '30%' }, width: '40%', flexDirection: 'column', alignItems: 'center', padding: 8 }}
      uiBackground={{ color: Color4.create(0, 0, 0, 0.55) }}
    >
      <Label value={fmt(fight.remaining)} fontSize={40} color={low ? Color4.Red() : Color4.White()} uiTransform={{ height: 48 }} />
      <Label
        value={`HP ${fight.hp}/${CFG.MAX_HP}    Pull ${fight.pull.toFixed(1)} (minute ${minute() + 1})    Chains ${SIDES.filter(isChained).length}/2`}
        fontSize={16}
        uiTransform={{ height: 24 }}
      />
      <Label value={objective()} fontSize={15} color={Color4.Yellow()} uiTransform={{ height: 24 }} />
      {holding.map((s) => (
        <Label key={s} value={`${s.toUpperCase()} anchor ${fight.hold[s].toFixed(1)} / ${CFG.ANCHOR_HOLD_SECONDS} s`} fontSize={16} color={Color4.Green()} uiTransform={{ height: 22 }} />
      ))}
    </UiEntity>
  )
}

function Knob(props: { label: string; value: string; dec: () => void; inc: () => void }) {
  return (
    <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', height: 30 }}>
      <Label value={`${props.label} ${props.value}`} fontSize={13} uiTransform={{ width: 150 }} textAlign="middle-left" />
      <Button value="-" variant="secondary" uiTransform={{ width: 36, height: 26, margin: 2 }} onMouseDown={props.dec} />
      <Button value="+" variant="secondary" uiTransform={{ width: 36, height: 26, margin: 2 }} onMouseDown={props.inc} />
    </UiEntity>
  )
}

function Debug() {
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 160, left: 12 }, width: 260, flexDirection: 'column', padding: 8 }}
      uiBackground={{ color: Color4.create(0, 0, 0, 0.5) }}
    >
      <Label value="DEBUG" fontSize={14} color={Color4.Gray()} uiTransform={{ height: 20 }} textAlign="middle-left" />
      <Knob label="Pull x" value={live.pullMul.toFixed(2)} dec={() => (live.pullMul = Math.max(0.05, live.pullMul / 1.25))} inc={() => (live.pullMul *= 1.25)} />
      <Knob label="Force x" value={forceScale().toFixed(2)} dec={() => (live.forceMul = Math.max(0.05, live.forceMul / 1.25))} inc={() => (live.forceMul *= 1.25)} />
      <UiEntity uiTransform={{ flexDirection: 'row', height: 32, margin: { top: 4 } }}>
        <Button value="Start" variant="primary" uiTransform={{ width: 70, height: 26, margin: 2 }} onMouseDown={startFight} />
        <Button value={`Skip to ${fmt(CFG.DEBUG_SKIP_TO)}`} variant="secondary" uiTransform={{ width: 100, height: 26, margin: 2 }} onMouseDown={debugSkip} />
        <Button value="Reset" variant="secondary" uiTransform={{ width: 64, height: 26, margin: 2 }} onMouseDown={restart} />
      </UiEntity>
    </UiEntity>
  )
}

function Overlay(props: { title: string; lines: string[]; color: Color4 }) {
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}
      uiBackground={{ color: Color4.create(0, 0, 0, 0.7) }}
    >
      <Label value={props.title} fontSize={64} color={props.color} uiTransform={{ height: 80 }} />
      {props.lines.map((l, i) => (
        <Label key={i} value={l} fontSize={20} uiTransform={{ height: 30 }} />
      ))}
      <Button value="Restart" variant="primary" fontSize={20} uiTransform={{ width: 180, height: 44, margin: { top: 16 } }} onMouseDown={restart} />
    </UiEntity>
  )
}

function Root() {
  return (
    <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute' }}>
      <Hud />
      <Debug />
      {fight.phase === 'dead' && (
        <Overlay
          title="YOU DIED"
          color={Color4.Red()}
          lines={[fight.deathReason, `Restarting in ${Math.max(0, Math.ceil(CFG.DEATH_SCREEN_SECONDS - fight.phaseT))} s`]}
        />
      )}
      {fight.phase === 'won' && (
        <Overlay
          title="COLOSSUS FELLED"
          color={Color4.Green()}
          lines={[`You struck the core with ${fmt(fight.wonWith)} left.`, `Debris hits taken: ${fight.hits}`]}
        />
      )}
    </UiEntity>
  )
}

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(Root)
}
