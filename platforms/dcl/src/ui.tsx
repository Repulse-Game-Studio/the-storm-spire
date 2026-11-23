import { Color4 } from '@dcl/sdk/math'
import ReactEcs, { Button, Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { formatClock, hud, hudActions } from '@shared'

// Decentraland view of the shared HUD model. The web version is
// platforms/web/src/ui.ts. Keep both showing the same data from `hud`.
// PLACEHOLDER look: the final UI is designed separately; this only has to
// show every field clearly.

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(Hud)
}

const PANEL = Color4.create(0, 0, 0, 0.55)
const WHITE = Color4.White()
const YELLOW = Color4.create(1, 0.85, 0.3, 1)
const RED = Color4.create(1, 0.3, 0.23, 1)

const pct = (value: number, max: number) => `${Math.max(0, Math.min(100, (value / max) * 100))}%` as const

const Bar = (props: { value: number; max: number; width: number; color: Color4 }) => (
  <UiEntity uiTransform={{ width: props.width, height: 12 }} uiBackground={{ color: Color4.create(1, 1, 1, 0.15) }}>
    <UiEntity uiTransform={{ width: pct(props.value, props.max), height: '100%' }} uiBackground={{ color: props.color }} />
  </UiEntity>
)

const Hud = () => (
  <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute' }}>
    <DebugPanel />
    {hud.boss && (
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { top: 16, left: '50%' }, margin: { left: -260 }, width: 520, flexDirection: 'column', alignItems: 'center' }}
      >
        <Label value={hud.boss.name} fontSize={16} color={WHITE} uiTransform={{ height: 24 }} />
        <Bar value={hud.boss.hp} max={hud.boss.maxHp} width={520} color={Color4.create(0.78, 0.16, 0.16, 1)} />
        {hud.clock && (
          <Label value={formatClock(hud.clock.seconds)} fontSize={26} color={hud.clock.warning ? RED : WHITE} uiTransform={{ height: 40 }} />
        )}
      </UiEntity>
    )}
    {hud.player && (
      <UiEntity
        uiTransform={{ positionType: 'absolute', position: { bottom: 16, left: 16 }, width: 280, flexDirection: 'column', padding: 10 }}
        uiBackground={{ color: PANEL }}
      >
        <Label value={`HP ${Math.ceil(hud.player.hp)}`} fontSize={13} textAlign="middle-left" uiTransform={{ height: 20 }} />
        <Bar value={hud.player.hp} max={hud.player.maxHp} width={260} color={Color4.create(0.26, 0.63, 0.28, 1)} />
        <Label value="Stamina" fontSize={13} textAlign="middle-left" uiTransform={{ height: 20 }} />
        <Bar value={hud.player.stamina} max={hud.player.maxStamina} width={260} color={Color4.create(0.98, 0.66, 0.15, 1)} />
        {hud.player.status && <Label value={hud.player.status} fontSize={13} color={YELLOW} textAlign="middle-left" uiTransform={{ height: 24 }} />}
      </UiEntity>
    )}
    {hud.banner && (
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: '30%', left: 0 }, width: '100%', justifyContent: 'center' }}>
        <Label value={hud.banner} fontSize={44} color={WHITE} uiTransform={{ height: 60 }} />
      </UiEntity>
    )}
    {hud.hint && (
      <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 16, left: 0 }, width: '100%', justifyContent: 'center' }}>
        <UiEntity uiTransform={{ padding: { left: 10, right: 10 } }} uiBackground={{ color: PANEL }}>
          <Label value={hud.hint} fontSize={13} uiTransform={{ height: 24 }} />
        </UiEntity>
      </UiEntity>
    )}
    {hud.results && (
      <UiEntity uiTransform={{ positionType: 'absolute', width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center' }}>
        <UiEntity
          uiTransform={{ width: 300, flexDirection: 'column', alignItems: 'center', padding: 24 }}
          uiBackground={{ color: Color4.create(0, 0, 0, 0.8) }}
        >
          <Label value={hud.results.title} fontSize={26} uiTransform={{ height: 40 }} />
          {hud.results.lines.map((line, i) => (
            <Label key={i} value={line} fontSize={15} uiTransform={{ height: 24 }} />
          ))}
          <Button value="Retry" fontSize={16} variant="primary" uiTransform={{ width: 140, height: 36, margin: { top: 16 } }} onMouseDown={() => hudActions.retry()} />
        </UiEntity>
      </UiEntity>
    )}
  </UiEntity>
)

const DebugPanel = () => (
  <UiEntity
    uiTransform={{ positionType: 'absolute', position: { top: 16, right: 16 }, width: 280, flexDirection: 'column', padding: 10 }}
    uiBackground={{ color: PANEL }}
  >
    <Label value={hud.title} fontSize={18} color={YELLOW} uiTransform={{ height: 28 }} />
    {hud.lines.map((line, i) => (
      <Label key={i} value={line} fontSize={14} uiTransform={{ height: 22 }} />
    ))}
  </UiEntity>
)
