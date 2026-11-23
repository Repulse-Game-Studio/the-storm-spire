// HUD: clock, HP, seeds, carry state, toll/hit flashes, death and win screens, debug panel.
import ReactEcs, { Button, Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { fight, fmtTime, inRush, isCarrying, restart, skipTimer, slamInterval, startFight, waveSpeed, wavesPerSlam } from './fight'
import { playerPos } from './lib'
import { giveSeed } from './seeds'
import { TUNING as T, tuning } from './tuning'
import { activeWaves } from './waves'

const dim = Color4.create(0, 0, 0, 0.6)
const gold = Color4.create(1, 0.8, 0.3, 1)
const red = Color4.create(1, 0.3, 0.25, 1)
const green = Color4.create(0.6, 1, 0.35, 1)

function Hud() {
  const lowTime = fight.phase === 'fight' && inRush()
  const blink = lowTime && Math.floor(fight.remaining * 2) % 2 === 0
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 16, left: 16 }, width: 300, flexDirection: 'column', padding: 12 }}
      uiBackground={{ color: dim }}
    >
      <Label value="THE BELLROOT" fontSize={18} color={gold} uiTransform={{ height: 24 }} textAlign="middle-left" />
      <Label
        value={fight.phase === 'idle' ? `${fmtTime(T.FIGHT_SECONDS)}  (enter the ring)` : fmtTime(fight.remaining)}
        fontSize={40}
        color={lowTime ? (blink ? red : Color4.White()) : Color4.White()}
        uiTransform={{ height: 52 }}
        textAlign="middle-left"
      />
      <UiEntity uiTransform={{ flexDirection: 'row', height: 26, alignItems: 'center' }}>
        <Label value="HP" fontSize={16} uiTransform={{ width: 34 }} textAlign="middle-left" />
        {[...Array(T.MAX_HP).keys()].map((i) => (
          <UiEntity
            key={i}
            uiTransform={{ width: 22, height: 18, margin: { right: 6 } }}
            uiBackground={{ color: i < fight.hp ? red : Color4.create(0.3, 0.3, 0.3, 1) }}
          />
        ))}
      </UiEntity>
      <Label value={`Seeds in the bell  ${fight.seeds} / ${T.SEEDS_TO_WIN}`} fontSize={16} uiTransform={{ height: 24 }} textAlign="middle-left" />
      <Label
        value={isCarrying() ? 'CARRYING A SEED: climb, then glide into the bell' : 'No seed: grab a falling pod'}
        fontSize={14}
        color={isCarrying() ? green : Color4.Gray()}
        uiTransform={{ height: 22 }}
        textAlign="middle-left"
      />
      {lowTime ? <Label value="FINAL TOLL: the floor is never safe" fontSize={14} color={red} uiTransform={{ height: 22 }} textAlign="middle-left" /> : null}
    </UiEntity>
  )
}

function Flash() {
  if (fight.flash.t <= 0 || fight.phase === 'dead' || fight.phase === 'won') return null
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 90 }, width: '100%', justifyContent: 'center' }}>
      <UiEntity
        uiTransform={{ padding: { left: 24, right: 24, top: 10, bottom: 10 } }}
        uiBackground={{ color: fight.flash.toll ? Color4.create(0.6, 0.35, 0.05, 0.85) : dim }}
      >
        <Label value={fight.flash.text} fontSize={fight.flash.toll ? 34 : 24} color={fight.flash.toll ? Color4.White() : gold} />
      </UiEntity>
    </UiEntity>
  )
}

function EndScreen() {
  if (fight.phase !== 'dead' && fight.phase !== 'won') return null
  const won = fight.phase === 'won'
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: won ? Color4.create(0.1, 0.2, 0.05, 0.8) : Color4.create(0.2, 0, 0, 0.8) }}
    >
      <Label value={won ? 'THE BELLROOT IS SILENCED' : 'YOU DIED'} fontSize={56} color={won ? gold : red} uiTransform={{ height: 80 }} />
      <Label
        value={won ? `Five seeds rang the bell with ${fmtTime(fight.remaining)} left (${fight.hits} hits taken).` : fight.deathReason}
        fontSize={22}
        uiTransform={{ height: 40 }}
      />
      <Label value={`Seeds delivered: ${fight.seeds} / ${T.SEEDS_TO_WIN}`} fontSize={18} uiTransform={{ height: 32 }} />
      <Button value={won ? 'Play again' : 'Restart'} variant="primary" fontSize={22} uiTransform={{ width: 220, height: 52, margin: { top: 16 } }} onMouseDown={restart} />
    </UiEntity>
  )
}

function Debug() {
  const btn = (value: string, onMouseDown: () => void, width = 90) => (
    <Button value={value} variant="secondary" fontSize={13} uiTransform={{ width, height: 28, margin: 2 }} onMouseDown={onMouseDown} />
  )
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { bottom: 16, left: 16 }, width: 540, flexDirection: 'column', padding: 8 }}
      uiBackground={{ color: dim }}
    >
      <Label
        value={`DEBUG  ${fight.phase}  feet y ${(playerPos().y - T.PLAYER_FEET_OFFSET).toFixed(2)} (wave ${T.WAVE_HEIGHT})  waves ${activeWaves()}  v ${waveSpeed().toFixed(1)}  every ${slamInterval().toFixed(1)}s ×${wavesPerSlam()}`}
        fontSize={12}
        uiTransform={{ height: 20 }}
        textAlign="middle-left"
      />
      <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
        {btn('Start', startFight, 60)}
        {btn(`Skip to ${fmtTime(T.DEBUG_SKIP_TO_SECONDS)}`, skipTimer, 100)}
        {btn('Give seed', () => fight.phase === 'fight' && giveSeed())}
        {btn('Restart', restart, 70)}
        <Label value={`push ×${tuning.push.toFixed(2)}`} fontSize={12} uiTransform={{ width: 70 }} />
        {btn('−', () => (tuning.push = Math.max(0.1, tuning.push / 1.5)), 30)}
        {btn('+', () => (tuning.push = tuning.push * 1.5), 30)}
      </UiEntity>
    </UiEntity>
  )
}

function Root() {
  return (
    <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute' }}>
      <Hud />
      <Flash />
      <Debug />
      <EndScreen />
    </UiEntity>
  )
}

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(Root)
}
