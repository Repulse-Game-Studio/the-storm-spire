// HUD (timer, orbit speed, shields, messages), debug panel, and the death / win screens.
import ReactEcs, { Button, Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { fight, lockAll, lockedCount, restart, skipTimer, startFight } from './orrery'
import { DEBUG_SKIP_TO, PLANETS } from './tuning'

const clockText = (s: number) => {
  const t = Math.ceil(s)
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

function Hud() {
  const total = PLANETS.length
  const left = total - lockedCount()
  const urgent = fight.timeLeft <= 30 && fight.phase === 'fight'
  const status =
    fight.phase === 'ready'
      ? 'Step on START at the foot of the ramp'
      : fight.onFloor && fight.phase === 'fight'
        ? 'You fell! Walk back to the ramp (south-west)'
        : fight.riding >= 0
          ? `Riding ${fight.riding + 1} ${PLANETS[fight.riding].name}${fight.locked[fight.riding] ? ' (locked)' : ''}`
          : ''
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 12, left: '35%' }, width: '30%', flexDirection: 'column', alignItems: 'center' }}
    >
      <Label value={clockText(fight.timeLeft)} fontSize={44} color={urgent ? Color4.Red() : Color4.White()} uiTransform={{ height: 52 }} />
      <Label
        value={`Orbits x${fight.speedMult.toFixed(2)}    Shield ${'■'.repeat(left)}${'□'.repeat(total - left)} ${left}/${total}`}
        fontSize={16}
        color={Color4.Yellow()}
        uiTransform={{ height: 24 }}
      />
      {status ? <Label value={status} fontSize={15} uiTransform={{ height: 22 }} /> : null}
      {fight.messageT > 0 && fight.phase !== 'dead' && fight.phase !== 'won' ? (
        <Label value={fight.message} fontSize={18} color={Color4.create(1, 0.85, 0.4, 1)} uiTransform={{ height: 26 }} />
      ) : null}
    </UiEntity>
  )
}

function Debug() {
  const btn = { height: 26, margin: 2 }
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 16, left: 16 }, width: 230, flexDirection: 'column', padding: 8 }}
      uiBackground={{ color: Color4.create(0, 0, 0, 0.55) }}
    >
      <Label value="DEBUG" fontSize={13} color={Color4.Gray()} uiTransform={{ height: 18 }} textAlign="middle-left" />
      <Button value="Start" variant="primary" uiTransform={btn} onMouseDown={() => startFight()} />
      <Button value={`Skip timer to 0:${String(DEBUG_SKIP_TO).padStart(2, '0')}`} variant="secondary" uiTransform={btn} onMouseDown={() => skipTimer()} />
      <Button value="Lock all cores" variant="secondary" uiTransform={btn} onMouseDown={() => lockAll()} />
      <Button
        value={`Carry assist: ${fight.carryAssist ? 'ON' : 'off'}`}
        variant="secondary"
        uiTransform={btn}
        onMouseDown={() => (fight.carryAssist = !fight.carryAssist)}
      />
      <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', height: 30 }}>
        <Label value={`Push x${fight.push.toFixed(2)}`} fontSize={13} uiTransform={{ width: 110 }} textAlign="middle-left" />
        <Button value="-" variant="secondary" uiTransform={{ width: 40, height: 26, margin: 2 }} onMouseDown={() => (fight.push = Math.max(0.1, fight.push / 1.25))} />
        <Button value="+" variant="secondary" uiTransform={{ width: 40, height: 26, margin: 2 }} onMouseDown={() => (fight.push = fight.push * 1.25)} />
      </UiEntity>
      <Button value="Restart" variant="secondary" uiTransform={btn} onMouseDown={() => restart()} />
    </UiEntity>
  )
}

function Screen(props: { title: string; lines: string[]; color: Color4 }) {
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' }}
      uiBackground={{ color: Color4.create(0, 0, 0, 0.7) }}
    >
      <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', width: 520, padding: 24 }}>
        <Label value={props.title} fontSize={52} color={props.color} uiTransform={{ height: 70 }} />
        {props.lines.map((l, i) => (
          <Label key={i} value={l} fontSize={18} uiTransform={{ height: 28 }} />
        ))}
        <Button value="Restart" variant="primary" fontSize={20} uiTransform={{ width: 200, height: 44, margin: { top: 16 } }} onMouseDown={() => restart()} />
      </UiEntity>
    </UiEntity>
  )
}

function Root() {
  return (
    <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute' }}>
      {fight.flash > 0 ? (
        <UiEntity
          uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }}
          uiBackground={{ color: Color4.create(1, 0.97, 0.85, Math.min(1, fight.flash) * 0.85) }}
        />
      ) : null}
      <Hud />
      <Debug />
      {fight.phase === 'dead' ? (
        <Screen title="ECLIPSED" color={Color4.Red()} lines={[`The planets aligned. ${lockedCount()}/${PLANETS.length} cores locked.`, 'Restart sends you back to the start.']} />
      ) : null}
      {fight.phase === 'won' ? (
        <Screen
          title="KING DETHRONED"
          color={Color4.Yellow()}
          lines={[`You beat the Orrery King in ${clockText(fight.winTime)}.`, `Time left on the clock: ${clockText(fight.timeLeft)}`]}
        />
      ) : null}
    </UiEntity>
  )
}

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(Root)
}
