// Hand edits to the generated decoration, made by dragging models in the Decentraland Creator Hub.
// tools/hub.mjs export writes every decoration of a look into the Creator Hub scene; tools/hub.mjs import reads the
// edits back into handplaced.ts (GENERATED). Both builds call applyPlacements on the decor buildDecor/buildLookDecor
// return, so the code stays the source of truth and the hand edits are a layer on top of it.
//
// A decoration's id is `<role>.<model>.<n>`: the n-th decoration with that role and model, in generation order.
// It survives changes to other roles and models; an edit whose model no longer matches its id is dropped.
import type { Quat } from '../types'
import type { Deco } from './decor'

type V3 = [number, number, number]
/** One placed model: world position, world rotation (quaternion x, y, z, w) and scale. */
export type Placed = { m: string; p: V3; q: [number, number, number, number]; s: V3 }
/** A look's hand edits: generated decorations moved or deleted, and models added by hand. */
export type LookPlacements = { moved?: Record<string, Placed>; removed?: string[]; added?: Placed[] }
/** Hand edits per look key ('garden', 'classic', …). */
export type Placements = Partial<Record<string, LookPlacements>>

/** The id of every decoration in `decor`, in the same order. */
export function decoIds(decor: readonly Deco[]): string[] {
  const seen = new Map<string, number>()
  return decor.map((d) => {
    const key = `${d.role}.${d.m.split('/').pop()}`
    const n = seen.get(key) ?? 0
    seen.set(key, n + 1)
    return `${key}.${n}`
  })
}

const quat = (q: Placed['q']): Quat => ({ x: q[0], y: q[1], z: q[2], w: q[3] })

/** `decor` with `edits` applied: moved ones replaced, removed ones dropped, added ones appended (role `placed`). */
export function applyPlacements(decor: readonly Deco[], edits: LookPlacements | undefined): Deco[] {
  if (!edits) return [...decor]
  const removed = new Set(edits.removed ?? [])
  const moved = edits.moved ?? {}
  const ids = decoIds(decor)
  const out: Deco[] = []
  decor.forEach((d, i) => {
    const id = ids[i]
    if (removed.has(id)) return
    const e = moved[id]
    if (!e || e.m !== d.m) return void out.push(d)
    out.push({ ...d, x: e.p[0], y: e.p[1], z: e.p[2], sx: e.s[0], sy: e.s[1], sz: e.s[2], q: quat(e.q) })
  })
  for (const e of edits.added ?? []) {
    out.push({ m: e.m, role: 'placed', x: e.p[0], y: e.p[1], z: e.p[2], sx: e.s[0], sy: e.s[1], sz: e.s[2], yaw: 0, q: quat(e.q) })
  }
  return out
}
