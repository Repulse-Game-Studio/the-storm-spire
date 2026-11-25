// The two bits of @dcl/sdk/math the HUD uses.
export type Color4 = { r: number; g: number; b: number; a: number }
export const Color4 = {
  create: (r: number, g: number, b: number, a: number): Color4 => ({ r, g, b, a }),
  White: (): Color4 => ({ r: 1, g: 1, b: 1, a: 1 }),
  Gray: (): Color4 => ({ r: 0.5, g: 0.5, b: 0.5, a: 1 })
}
