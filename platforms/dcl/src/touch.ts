// On-screen buttons (the HUD's ability squares, the cinematic's skip): the HUD calls touchDown / touchUp from their
// pointer callbacks, the game reads a press once with takeTouch (like a key's PET_DOWN) and a hold with touchHeld.
// A press nobody reads within PRESS_WINDOW seconds is dropped, so a tap during a pause doesn't fire later.

export type TouchKey = 'ward' | 'dash' | 'lance' | 'skip'

const PRESS_WINDOW = 0.3

const downAt: Partial<Record<TouchKey, number>> = {}
const held: Partial<Record<TouchKey, boolean>> = {}
let now = 0

/** Real time, from the UI tick. */
export function tickTouch(dt: number) {
  now += dt
}

export function touchDown(k: TouchKey) {
  downAt[k] = now
  held[k] = true
}

export function touchUp(k: TouchKey) {
  held[k] = false
}

/** True once per press, if it's recent. */
export function takeTouch(k: TouchKey): boolean {
  const t = downAt[k]
  if (t === undefined) return false
  delete downAt[k]
  return now - t <= PRESS_WINDOW
}

export const touchHeld = (k: TouchKey) => !!held[k]
