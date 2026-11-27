// HUD root, after the approved mock (flat violet slabs, yellow accents, heavy italic). The pieces live in hud/: the
// boss block, clock and cast slot (boss.tsx), the player block and kit (player.tsx), the level-up cards
// (levelup.tsx), the phase change, pops and overlays (banner.tsx), the lobby title and end screen (screens.tsx), the
// debug panel. Everything is laid out on a fixed 1920 x 1080 virtual canvas.
import ReactEcs, { ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { run } from './state'
import { BossHud, CastSlot, tickCastSlot } from './hud/boss'
import { Cinema, Fade, Flash, LanceBar, PhaseChange, SkillPop, Vignette } from './hud/banner'
import { cinema } from './cinema'
import { Debug } from './hud/debug'
import { KitCard } from './hud/kitcard'
import { LevelUp } from './hud/levelup'
import { BottomHud, tickPlayerHud } from './hud/player'
import { EndScreen, Lobby } from './hud/screens'
import { anim } from './hud/theme'

function Root() {
  // While a cinematic's video is up, only its overlay (and the debug panel) shows.
  if (cinema.step === 'load' || cinema.step === 'play')
    return (
      <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute' }}>
        <Cinema />
        <Debug />
      </UiEntity>
    )
  return (
    <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute' }}>
      <Vignette />
      <BossHud />
      <Lobby />
      <KitCard />
      <CastSlot />
      <SkillPop />
      <LanceBar />
      <BottomHud />
      <LevelUp />
      <PhaseChange />
      <EndScreen />
      <Flash />
      <Fade />
      <Cinema />
      <Debug />
    </UiEntity>
  )
}

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(Root, { virtualWidth: 1920, virtualHeight: 1080 })
}

/** Drives UI-only animation (real time). */
export function uiTick(dt: number) {
  anim.t += dt
  anim.fightT = run.flow === 'lobby' ? 0 : anim.fightT + dt
  tickCastSlot(dt)
  tickPlayerHud(dt)
}
