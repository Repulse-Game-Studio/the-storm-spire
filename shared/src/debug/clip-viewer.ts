import { Assets } from '../assets'
import { HarbingerClips, type HarbingerClipName } from '../generated/harbinger'
import { quatFromEulerDeg, vec3 } from '../math'
import type { Platform } from '../platform'
import type { HudModel } from '../types'

/**
 * Debug: the Harbinger at native scale, playing its idle loop. Click it to play the next clip;
 * the HUD shows which one. Checks Platform.playAnimation and the boss GLB on both builds (T1.4).
 * Turn off with world.json → debug.clipViewer = false.
 */
export function startClipViewer(p: Platform, hud: HudModel) {
  const names = Object.keys(HarbingerClips) as HarbingerClipName[]
  const line = hud.lines.length
  // South-west of the centre markers, turned to face the spawn point (south).
  const boss = p.spawnModel(Assets.models.harbinger, { position: vec3(4.5, 0, 9), rotation: quatFromEulerDeg(0, 180, 0) })
  let index = 0

  const show = () => {
    const clip = HarbingerClips[names[index]]
    p.playAnimation(boss, clip.name, { loop: clip.loop })
    hud.lines[line] = `Harbinger: ${clip.name} (${clip.duration.toFixed(1)} s${clip.loop ? ', loop' : ''}) · click it for the next clip`
  }

  p.onClick(boss, { hoverText: 'Next clip', maxDistance: 20 }, () => {
    index = (index + 1) % names.length
    show()
  })
  show()
}
