// HUD: timer, HP, Sentinel hits, status line, debug panel, and the death/win screens.
import ReactEcs, { Button, Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { fight, restart, skipTimer, startFight } from './fight'
import { tuning } from './lib'
import { T } from './tuning'

const fmt = (s: number) => {
  const t = Math.max(0, Math.ceil(s))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

function Pips(props: { label: string; filled: number; total: number; color: Color4 }) {
  const pips = []
  for (let i = 0; i < props.total; i++) {
    pips.push(
      <UiEntity
        key={i}
        uiTransform={{ width: 22, height: 14, margin: { left: 4 } }}
        uiBackground={{ color: i < props.filled ? props.color : Color4.create(1, 1, 1, 0.15) }}
      />
    )
  }
  return (
    <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', height: 22, margin: { left: 12, right: 12 } }}>
      <Label value={props.label} fontSize={14} uiTransform={{ width: 80 }} textAlign="middle-right" />
      {pips}
    </UiEntity>
  )
}

function status(): string {
  if (fight.flashLeft > 0) return fight.flash
  switch (fight.phase) {
    case 'lobby':
      return 'Walk north across the yellow line (or press Start) to begin.'
    case 'finale':
      return 'TIME! The storm is coming…'
    case 'fight':
      if (fight.charging && fight.onMirror) return 'ON A MIRROR — hold here until the bolt lands!'
      if (fight.charging) return `Charging (${fight.chargeTime.toFixed(1)} s) — change direction or jump!`
      return 'Ride a vent, glide to a mirror pillar, wait for the charge.'
    default:
      return ''
  }
}

function Hud() {
  const low = fight.timeLeft <= 30
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 12 }, width: '100%', flexDirection: 'column', alignItems: 'center' }}
    >
      <UiEntity
        uiTransform={{ flexDirection: 'column', alignItems: 'center', padding: 8 }}
        uiBackground={{ color: Color4.create(0, 0, 0, 0.55) }}
      >
        <Label
          value={fmt(fight.timeLeft)}
          fontSize={36}
          color={low ? Color4.Red() : Color4.White()}
          uiTransform={{ height: 44, width: 160 }}
        />
        <UiEntity uiTransform={{ flexDirection: 'row' }}>
          <Pips label="HP" filled={fight.hp} total={T.PLAYER_HP} color={Color4.create(1, 0.3, 0.3, 1)} />
          <Pips label="Sentinel" filled={T.EYE_HITS - fight.eyeHits} total={T.EYE_HITS} color={Color4.create(0.4, 0.8, 1, 1)} />
        </UiEntity>
        <Label value={status()} fontSize={15} color={Color4.Yellow()} uiTransform={{ height: 26, width: 560 }} />
      </UiEntity>
    </UiEntity>
  )
}

function Debug() {
  const btn = { width: 110, height: 28, margin: 2 }
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 16, left: 16 }, width: 250, flexDirection: 'column', padding: 8 }}
      uiBackground={{ color: Color4.create(0, 0, 0, 0.5) }}
    >
      <Label value="Debug" fontSize={14} color={Color4.Gray()} uiTransform={{ height: 20 }} textAlign="middle-left" />
      <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Button value="Start" variant="primary" uiTransform={btn} onMouseDown={startFight} />
        <Button value="Skip to 0:30" variant="secondary" uiTransform={btn} onMouseDown={skipTimer} />
        <Button value="Restart" variant="secondary" uiTransform={btn} onMouseDown={restart} />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', height: 32 }}>
        <Label value={`Push x${tuning.push.toFixed(2)}`} fontSize={14} uiTransform={{ width: 110 }} textAlign="middle-left" />
        <Button value="-" variant="secondary" uiTransform={{ width: 40, height: 28, margin: 2 }} onMouseDown={() => (tuning.push = Math.max(0.1, tuning.push / 1.5))} />
        <Button value="+" variant="secondary" uiTransform={{ width: 40, height: 28, margin: 2 }} onMouseDown={() => (tuning.push = tuning.push * 1.5)} />
      </UiEntity>
    </UiEntity>
  )
}

function EndScreen() {
  if (fight.phase !== 'dead' && fight.phase !== 'won') return null
  const won = fight.phase === 'won'
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: won ? Color4.create(0, 0.1, 0.2, 0.6) : Color4.create(0.25, 0, 0, 0.65) }}
    >
      <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', padding: 24 }} uiBackground={{ color: Color4.create(0, 0, 0, 0.7) }}>
        <Label value={won ? 'THE SENTINEL SHATTERS' : 'YOU DIED'} fontSize={44} color={won ? Color4.create(0.5, 0.9, 1, 1) : Color4.Red()} uiTransform={{ height: 60, width: 600 }} />
        <Label
          value={won ? `Victory with ${fmt(fight.timeLeft)} left and ${fight.hp} HP.` : fight.deathReason}
          fontSize={18}
          uiTransform={{ height: 30, width: 600 }}
        />
        <Button value="Restart" variant="primary" fontSize={18} uiTransform={{ width: 180, height: 44, margin: { top: 16 } }} onMouseDown={restart} />
      </UiEntity>
    </UiEntity>
  )
}

function Root() {
  return (
    <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute' }}>
      <Hud />
      <Debug />
      <EndScreen />
    </UiEntity>
  )
}

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(Root)
}
