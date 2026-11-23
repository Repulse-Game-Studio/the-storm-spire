// HUD: 5:00 clock, burn meter, brazier progress, toasts, start/death/win screens and a debug panel.
import ReactEcs, { Button, Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import {
  brazierCounts,
  debugLightRing,
  debugSkipTimer,
  debugWarp,
  restart,
  startFight,
  state
} from './fight'
import { T } from './tuning'

const clock = (s: number) => {
  const t = Math.ceil(s)
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}
const pct = (k: number) => `${Math.round(Math.max(0, Math.min(1, k)) * 100)}%` as `${number}%`

function Bar(props: { value: number; color: Color4; width: number }) {
  return (
    <UiEntity uiTransform={{ width: props.width, height: 14, margin: { top: 4 } }} uiBackground={{ color: Color4.create(0, 0, 0, 0.6) }}>
      <UiEntity uiTransform={{ width: pct(props.value), height: '100%' }} uiBackground={{ color: props.color }} />
    </UiEntity>
  )
}

function Top() {
  const low = state.timeLeft <= T.TIDE_AT_SECONDS_LEFT
  const burnColor = state.burn > 0.66 ? Color4.Red() : Color4.create(1, 0.7, 0.2, 1)
  const counts = brazierCounts()
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 12, left: '35%' }, width: '30%', flexDirection: 'column', alignItems: 'center' }}>
      <Label value={clock(state.timeLeft)} fontSize={40} color={low ? Color4.Red() : Color4.White()} uiTransform={{ height: 48 }} />
      {low && state.phase === 'fight' ? <Label value="THE TIDE IS RISING. Get off ring 1!" fontSize={14} color={Color4.create(0.5, 0.8, 1, 1)} uiTransform={{ height: 20 }} /> : null}
      <Label value={`BURN ${Math.round(state.burn * 100)}%${state.inBeam ? (state.sheltered ? '  (shaded)' : '  IN THE BEAM') : ''}`} fontSize={14} color={burnColor} uiTransform={{ height: 18, margin: { top: 4 } }} />
      <Bar value={state.burn} color={burnColor} width={280} />
      <Label
        value={counts.map((c, i) => `Ring ${i + 1}: ${c.lit}/${c.total}`).join('    ')}
        fontSize={14}
        uiTransform={{ height: 20, margin: { top: 6 } }}
      />
      {state.staggerLeft > 0 && state.phase === 'fight' ? (
        <Label value={`WARDEN STAGGERED, beam out ${Math.ceil(state.staggerLeft)} s`} fontSize={16} color={Color4.Green()} uiTransform={{ height: 22 }} />
      ) : null}
      {state.lighting ? (
        <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', margin: { top: 6 } }}>
          <Label value="Lighting brazier... hold still" fontSize={14} color={Color4.create(1, 0.8, 0.3, 1)} uiTransform={{ height: 18 }} />
          <Bar value={state.lighting.progress} color={Color4.create(1, 0.55, 0.1, 1)} width={200} />
        </UiEntity>
      ) : null}
      {state.toastTimer > 0 ? <Label value={state.toast} fontSize={16} color={Color4.Yellow()} uiTransform={{ height: 24, margin: { top: 6 } }} /> : null}
    </UiEntity>
  )
}

function Screen(props: { title: string; lines: string[]; color: Color4; button?: { text: string; onClick: () => void } }) {
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: '30%', left: '30%' }, width: '40%', flexDirection: 'column', alignItems: 'center', padding: 20 }}
      uiBackground={{ color: Color4.create(0, 0, 0, 0.75) }}
    >
      <Label value={props.title} fontSize={36} color={props.color} uiTransform={{ height: 48 }} />
      {props.lines.map((l, i) => (
        <Label key={i} value={l} fontSize={16} uiTransform={{ height: 24 }} />
      ))}
      {props.button ? (
        <Button value={props.button.text} variant="primary" fontSize={16} uiTransform={{ width: 180, height: 36, margin: { top: 12 } }} onMouseDown={props.button.onClick} />
      ) : null}
    </UiEntity>
  )
}

function Overlay() {
  if (state.phase === 'dead')
    return <Screen title="YOU DIED" color={Color4.Red()} lines={[state.deathReason, `Back to the dock in ${Math.ceil(state.deathTimer)}...`]} button={{ text: 'Restart now', onClick: restart }} />
  if (state.phase === 'won')
    return (
      <Screen
        title="THE WARDEN FALLS"
        color={Color4.create(1, 0.85, 0.3, 1)}
        lines={['Every brazier burns. The lighthouse is yours.', `Time left: ${clock(state.wonWithSeconds)}`]}
        button={{ text: 'Play again', onClick: restart }}
      />
    )
  if (state.phase === 'ready')
    return (
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { bottom: 90, left: '30%' }, width: '40%', flexDirection: 'column', alignItems: 'center', padding: 10 }}
        uiBackground={{ color: Color4.create(0, 0, 0, 0.6) }}
      >
        <Label value="Walk off the dock onto the rocks, or press Start." fontSize={16} uiTransform={{ height: 24 }} />
        <Label value="Stand on braziers 2 s to light them. Hide under canopies. Double-jump + glide across the gaps." fontSize={13} uiTransform={{ height: 20 }} />
        <Button value="Start fight" variant="primary" fontSize={16} uiTransform={{ width: 160, height: 34, margin: { top: 6 } }} onMouseDown={startFight} />
      </UiEntity>
    )
  return null
}

function Debug() {
  const btn = (text: string, onClick: () => void, width = 90) => (
    <Button value={text} variant="secondary" fontSize={12} uiTransform={{ width, height: 26, margin: 2 }} onMouseDown={onClick} />
  )
  if (!state.showDebug)
    return (
      <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 16, left: 16 } }}>{btn('Debug', () => (state.showDebug = true), 70)}</UiEntity>
    )
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { bottom: 16, left: 16 }, width: 300, flexDirection: 'column', padding: 8 }}
      uiBackground={{ color: Color4.create(0, 0, 0, 0.55) }}
    >
      <Label value={`DEBUG  phase ${state.phase}  water y ${state.waterLevel.toFixed(1)}`} fontSize={12} uiTransform={{ height: 18 }} textAlign="middle-left" />
      <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {btn(`Skip to ${clock(T.DEBUG_SKIP_TO_SECONDS)}`, debugSkipTimer, 100)}
        {btn('Light ring', debugLightRing)}
        {btn('Restart', restart, 70)}
        {btn('Warp R1', () => debugWarp(0), 70)}
        {btn('Warp R2', () => debugWarp(1), 70)}
        {btn('Warp R3', () => debugWarp(2), 70)}
        {btn('Hide', () => (state.showDebug = false), 60)}
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', height: 30 }}>
        <Label value={`Impulse/force x${state.impulseScale.toFixed(2)}`} fontSize={12} uiTransform={{ width: 150 }} textAlign="middle-left" />
        {btn('-', () => (state.impulseScale = Math.max(0.1, state.impulseScale / 1.5)), 36)}
        {btn('+', () => (state.impulseScale *= 1.5), 36)}
      </UiEntity>
    </UiEntity>
  )
}

function Hud() {
  return (
    <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute' }}>
      <Top />
      <Overlay />
      <Debug />
    </UiEntity>
  )
}

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(Hud)
}
