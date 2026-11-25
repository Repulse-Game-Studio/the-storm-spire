// HUD theme: the mock's palette as Color4, the animation clock and small maths helpers.
import { Color4 } from '@dcl/sdk/math'
import { World } from '@shared'
import { COL } from './shapes'

export const hex = (h: string, a = 1) =>
  Color4.create(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255, a)

export const C = {
  violet: hex(COL.violet),
  rim: hex(COL.rim),
  ink: hex(COL.ink),
  yel: hex(COL.yel),
  cyan: hex(COL.cyan),
  magenta: hex(COL.magenta),
  green: hex(COL.green),
  hurt: hex(COL.hurt),
  amber: hex(COL.amber),
  late: hex(COL.late),
  slotOff: hex(COL.slotOff),
  spent: hex(COL.spent),
  white: Color4.White(),
  clear: Color4.create(0, 0, 0, 0)
}

/** The debug button and panel (world.json debug.hud). */
export const DEBUG_HUD = !!(World.debug as { hud?: boolean }).hud

/** Animation clock (real seconds), advanced by uiTick. */
export const anim = { t: 0, fightT: 0 }

/** `c` with alpha `a`. */
export const withA = (c: Color4, a: number) => Color4.create(c.r, c.g, c.b, a)
/** Mix two colours (k = 0 → a, 1 → b). */
export const mix = (a: Color4, b: Color4, k: number) =>
  Color4.create(a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k, a.a + (b.a - a.a) * k)
/** 0..1 at 2 Hz (never faster: no flashing above 3 per second). */
export const wave = () => 0.5 + 0.5 * Math.sin(anim.t * Math.PI * 4)
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
/** Ease-out cubic. */
export const easeOut = (k: number) => 1 - Math.pow(1 - clamp01(k), 3)
/** Ease-in-out cubic (the seam wipe). */
export const easeInOut = (k: number) => {
  const x = clamp01(k)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}
/** The mock's overshoot ease for slide-ins: cubic-bezier(.2,.9,.3,1.2), close enough. */
export const easeBack = (k: number) => {
  const x = clamp01(k)
  const c = 1.4
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2)
}
/** The mock's pop: scale 1.25 → 0.97 (60 %) → 1. */
export const popScale = (k: number) => {
  const x = clamp01(k)
  return x < 0.6 ? 1.25 - (0.28 * x) / 0.6 : 0.97 + (0.03 * (x - 0.6)) / 0.4
}
/** m:ss. */
export const fmt = (s: number) => {
  const t = Math.max(0, Math.ceil(s))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}
export const num = (n: number) => (n >= 10 || Number.isInteger(n) ? n.toFixed(0) : n.toFixed(1))
