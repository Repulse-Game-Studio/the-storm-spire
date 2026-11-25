// What the HUD reads from platforms/dcl/src/companion.ts: the wisp's colours for its path (the badge ring), with
// Prism's colour cycle on the wall clock. The real file builds the wisps in the ECS.
import { cycleTint, Rgb, WISP_COLOURS, wispPath } from '../../../shared/src/spire/wisplook'
import { run } from '../../../platforms/dcl/src/state'
const mixRgb = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
export function wispHues(): { core: Rgb; halo: Rgb; bolt: Rgb } {
  const c = WISP_COLOURS[wispPath(run.talents)]
  if (!c.cycle) return c
  const t = cycleTint(c.cycle, performance.now() / 1000)
  return { core: mixRgb(c.core, t, 0.45), halo: t, bolt: c.bolt }
}
