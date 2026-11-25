// Which HUD images and fonts are in the scene. tools/sync-dcl.mjs lists assets/ui and assets/fonts in
// art.generated.json (it runs before every start and build); until a file is there the HUD draws a plain colour
// instead of a missing texture. Asking the runtime (getSceneInformation) crashed the scene in the desktop client, so
// the list is baked in at build time.
import { Assets } from '@shared'
import { ASSET_ROOT } from '../paths'
import manifest from './art.generated.json'

const files = new Set<string>((manifest as { files: string[] }).files.map((f) => ASSET_ROOT + f))

/** True when `path` (a scene path) is in the scene. */
export const hasFile = (path: string) => files.has(path)

/** Scene path of a HUD image, or '' while the file isn't in the scene (draw the fallback colour). */
export function ui(name: string): string {
  const p = ASSET_ROOT + Assets.ui(name)
  return hasFile(p) ? p : ''
}

export type FontName = 'archivo' | 'anton'
const FONT_PATH: Record<FontName, string> = { archivo: ASSET_ROOT + Assets.fonts.archivo, anton: ASSET_ROOT + Assets.fonts.anton }
/** The scene path of a HUD font when it's in the scene, else undefined (the Label keeps its built-in face). */
export const fontSrc = (f: FontName): string | undefined => (hasFile(FONT_PATH[f]) ? FONT_PATH[f] : undefined)
