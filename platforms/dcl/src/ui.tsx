import { Color4 } from '@dcl/sdk/math'
import ReactEcs, { Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { hud } from '@shared'

// Decentraland view of the shared HUD model. The web version is
// platforms/web/src/ui.ts. Keep both showing the same data from `hud`.

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(Hud)
}

const Hud = () => (
  <UiEntity
    uiTransform={{
      positionType: 'absolute',
      position: { top: 16, right: 16 },
      width: 280,
      flexDirection: 'column',
      padding: 10
    }}
    uiBackground={{ color: Color4.create(0, 0, 0, 0.55) }}
  >
    <Label value={hud.title} fontSize={18} color={Color4.create(1, 0.85, 0.3, 1)} uiTransform={{ height: 28 }} />
    {hud.lines.map((line, i) => (
      <Label key={i} value={line} fontSize={14} uiTransform={{ height: 22 }} />
    ))}
  </UiEntity>
)
