// Retargets glTF skeletal clips between humanoid skeletons whose bones share names
// (e.g. Quaternius UAL's UE5-style mannequin → the Harbinger's UE4 skeleton). Plain math, no engine.
//
// Method (world-space delta, the usual "retarget pose" approach):
//   1. Put the target skeleton into the source's rest pose: walking parent → child, each mapped
//      bone is turned so it points the same way as the source bone (T-pose vs A-pose, etc.).
//   2. Per frame: targetWorld = sourceWorld(t) × sourceRestWorld⁻¹ × alignedTargetRestWorld,
//      then converted back to local rotations. Unmapped target bones (twist bones) follow their parent.
//   3. Pelvis translation is the source pelvis's movement from rest, scaled by pelvis height.
// Quaternions are [x, y, z, w] like glTF.

// ---------- Quaternion / vector maths ----------

export const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
]
export const qInv = (q) => [-q[0], -q[1], -q[2], q[3]]
const qNorm = (q) => {
  const l = Math.hypot(...q) || 1
  return q.map((v) => v / l)
}
export const qRotate = (q, v) => {
  const p = qMul(qMul(q, [v[0], v[1], v[2], 0]), qInv(q))
  return [p[0], p[1], p[2]]
}
const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const vScale = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const vNorm = (a) => vScale(a, 1 / (Math.hypot(...a) || 1))
const vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const vCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** Shortest rotation taking unit vector u onto unit vector v. */
function qFromUnitVectors(u, v) {
  const d = vDot(u, v)
  if (d < -0.999999) {
    let axis = vCross([1, 0, 0], u)
    if (Math.hypot(...axis) < 1e-6) axis = vCross([0, 1, 0], u)
    axis = vNorm(axis)
    return [axis[0], axis[1], axis[2], 0]
  }
  const c = vCross(u, v)
  return qNorm([c[0], c[1], c[2], 1 + d])
}

function qSlerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  const bb = d < 0 ? b.map((v) => -v) : b
  d = Math.abs(d)
  if (d > 0.9995) return qNorm(a.map((v, i) => v + (bb[i] - v) * t))
  const th = Math.acos(d)
  const s = Math.sin(th)
  const wa = Math.sin((1 - t) * th) / s
  const wb = Math.sin(t * th) / s
  return a.map((v, i) => v * wa + bb[i] * wb)
}

/** Rotation part of a column-major 4×4 matrix (assumes no shear). */
function qFromMatrix(m) {
  const sx = Math.hypot(m[0], m[1], m[2])
  const sy = Math.hypot(m[4], m[5], m[6])
  const sz = Math.hypot(m[8], m[9], m[10])
  const r = [m[0] / sx, m[1] / sx, m[2] / sx, m[4] / sy, m[5] / sy, m[6] / sy, m[8] / sz, m[9] / sz, m[10] / sz]
  const [m00, m10, m20, m01, m11, m21, m02, m12, m22] = r
  const tr = m00 + m11 + m22
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1)
    return qNorm([(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s])
  }
  if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22)
    return qNorm([0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s])
  }
  if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22)
    return qNorm([(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s])
  }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11)
  return qNorm([(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s])
}

// ---------- Skeletons ----------

/**
 * Read a skin's joints (rest = the nodes' current TRS) in parent-before-child order.
 * `base` is the world transform of whatever node holds the top joint (armature / mesh node).
 */
export function readSkeleton(skin) {
  const joints = skin.listJoints()
  const set = new Set(joints)
  const bones = []
  const index = new Map()
  const visit = (node, parent) => {
    const i = bones.length
    index.set(node, i)
    bones.push({ node, name: node.getName(), key: node.getName().toLowerCase(), parent, t: node.getTranslation(), r: node.getRotation() })
    for (const c of node.listChildren()) if (set.has(c)) visit(c, i)
  }
  for (const j of joints) {
    const p = j.getParentNode()
    if (!p || !set.has(p)) {
      const m = p ? p.getWorldMatrix() : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
      const start = bones.length
      visit(j, -1)
      // Armatures may carry a uniform scale (Blender exports Decentraland's rig at 0.01, in cm).
      bones[start].base = { r: qFromMatrix(m), p: [m[12], m[13], m[14]], s: Math.hypot(m[0], m[1], m[2]) }
    }
  }
  bones.forEach((b, i) => {
    b.children = bones.map((c, k) => (c.parent === i ? k : -1)).filter((k) => k >= 0)
    b.s = b.parent < 0 ? b.base.s : bones[b.parent].s
  })
  return { bones, byKey: new Map(bones.map((b, i) => [b.key, i])) }
}

/** Forward kinematics: local rotations/translations → world rotations/positions. */
function fk(sk, localR, localT) {
  const wr = []
  const wp = []
  sk.bones.forEach((b, i) => {
    const pr = b.parent < 0 ? b.base.r : wr[b.parent]
    const pp = b.parent < 0 ? b.base.p : wp[b.parent]
    wr[i] = qMul(pr, localR[i])
    wp[i] = vAdd(pp, vScale(qRotate(pr, localT[i]), b.s))
  })
  return { wr, wp }
}

/** The child a bone should point at when aligning: the spine/neck/middle finger, else the only child. */
function aimChild(sk, i, mapped, sourceKey) {
  const kids = sk.bones[i].children.filter((c) => mapped(c))
  if (kids.length === 1) return kids[0]
  for (const pref of ['spine_01', 'neck_01', 'middle_01']) {
    const k = kids.find((c) => sourceKey(c).startsWith(pref))
    if (k !== undefined) return k
  }
  return undefined
}

// ---------- Tracks ----------

/** Linear/slerp sampler over a glTF channel (STEP and CUBICSPLINE are treated as LINEAR). */
function makeSampler(times, values, isRotation) {
  return (t) => {
    if (t <= times[0]) return values[0]
    const n = times.length - 1
    if (t >= times[n]) return values[n]
    let lo = 0
    let hi = n
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (times[mid] <= t) lo = mid
      else hi = mid
    }
    const k = (t - times[lo]) / (times[hi] - times[lo])
    return isRotation ? qSlerp(values[lo], values[hi], k) : values[lo].map((v, i) => v + (values[hi][i] - v) * k)
  }
}

function readTracks(sk, anim) {
  const rot = new Map()
  const tr = new Map()
  let duration = 0
  for (const ch of anim.listChannels()) {
    const node = ch.getTargetNode()
    const i = sk.bones.findIndex((b) => b.node === node)
    if (i < 0) continue
    const path = ch.getTargetPath()
    if (path !== 'rotation' && path !== 'translation') continue
    const s = ch.getSampler()
    const times = Array.from(s.getInput().getArray())
    const out = s.getOutput()
    const values = []
    for (let k = 0; k < out.getCount(); k++) values.push(out.getElement(k, new Array(out.getElementSize())))
    duration = Math.max(duration, times[times.length - 1])
    ;(path === 'rotation' ? rot : tr).set(i, makeSampler(times, values, path === 'rotation'))
  }
  return { rot, tr, duration }
}

// ---------- Retarget ----------

/**
 * Retarget one clip. Returns { duration, times, rotations: Map<targetBoneName, quat[]>,
 * translations: Map<targetBoneName, vec3[]>, mappedBones }.
 *
 * @param source  { skin, animation } from the source document
 * @param target  { skin } from the target document (its nodes' TRS must be the rest pose)
 * @param opts    { fps = 30, skip = ['root'], translateBones = ['pelvis'] (source names),
 *                  nameMap: { targetBoneName: sourceBoneName } (default: same name, any case),
 *                  inPlace: remove the pelvis's net horizontal travel (keeps the sway inside the clip) }
 */
export function retargetClip(source, target, opts = {}) {
  const fps = opts.fps ?? 30
  const skip = new Set(opts.skip ?? ['root'])
  const translateBones = new Set((opts.translateBones ?? ['pelvis']).map((n) => n.toLowerCase()))
  const nameMap = new Map(Object.entries(opts.nameMap ?? {}).map(([t, s]) => [t.toLowerCase(), s.toLowerCase()]))
  const S = readSkeleton(source.skin)
  const T = readSkeleton(target.skin)

  // Target bone → source bone, by case-insensitive name.
  const map = T.bones.map((b) => {
    const key = opts.nameMap ? nameMap.get(b.key) : b.key
    return !key || skip.has(key) ? -1 : (S.byKey.get(key) ?? -1)
  })
  const mapped = (ti) => map[ti] >= 0
  const sourceKey = (ti) => S.bones[map[ti]].key

  // Rest poses in world space.
  const sRest = fk(S, S.bones.map((b) => b.r), S.bones.map((b) => b.t))
  const tRest = fk(T, T.bones.map((b) => b.r), T.bones.map((b) => b.t))

  // Facing correction: turn the source so it faces the same way as the target (yaw only).
  // Feet and toes are found by their SOURCE names (UE mannequin), through the bone map on the target.
  const forward = (indexOf, rest) => {
    const f = (n) => {
      const i = indexOf(S.byKey.get(n))
      if (i === undefined || i < 0) throw new Error(`retarget: no bone for ${n} (needed to find which way the skeleton faces)`)
      return rest.wp[i]
    }
    const d = vSub(vAdd(f('ball_l'), f('ball_r')), vAdd(f('foot_l'), f('foot_r')))
    return vNorm([d[0], 0, d[2]])
  }
  const Q = qFromUnitVectors(forward((si) => si, sRest), forward((si) => map.indexOf(si), tRest))
  const sRestR = sRest.wr.map((r) => qMul(Q, r))
  const sRestP = sRest.wp.map((p) => qRotate(Q, p))

  // 1. Aligned target rest: each mapped bone points like its source bone.
  const alignedR = []
  const alignedP = []
  T.bones.forEach((b, i) => {
    const pr = b.parent < 0 ? b.base.r : alignedR[b.parent]
    const pp = b.parent < 0 ? b.base.p : alignedP[b.parent]
    let wr = qMul(pr, b.r)
    alignedP[i] = vAdd(pp, vScale(qRotate(pr, b.t), b.s))
    if (mapped(i)) {
      const c = aimChild(T, i, mapped, sourceKey)
      if (c !== undefined) {
        const dT = vNorm(qRotate(wr, T.bones[c].t))
        const dS = vNorm(vSub(sRestP[map[c]], sRestP[map[i]]))
        wr = qMul(qFromUnitVectors(dT, dS), wr)
      }
    }
    alignedR[i] = wr
  })

  // Pelvis translation scale: target pelvis height / source pelvis height.
  const pelvisS = S.byKey.get('pelvis')
  const pelvisT = map.indexOf(pelvisS)
  const scale = tRest.wp[pelvisT][1] / sRest.wp[pelvisS][1]

  // 2. Sample.
  const tracks = readTracks(S, source.animation)
  const frames = Math.max(1, Math.round(tracks.duration * fps))
  const times = []
  const rotations = new Map(T.bones.filter((_, i) => mapped(i)).map((b) => [b.name, []]))
  const translations = new Map(T.bones.filter((b, i) => mapped(i) && translateBones.has(sourceKey(i))).map((b) => [b.name, []]))
  // Net horizontal travel of the source pelvis over the clip (for inPlace).
  // Also the pelvis's horizontal offset from rest on the first frame: combo clips often start
  // where the previous swing ended (UAL holds it on the skipped root bone). It is always removed,
  // so every clip starts over the character's origin.
  const pelvisAt = (t) => {
    const lr = S.bones.map((b, i) => tracks.rot.get(i)?.(t) ?? b.r)
    const lt = S.bones.map((b, i) => tracks.tr.get(i)?.(t) ?? b.t)
    return qRotate(Q, fk(S, lr, lt).wp[pelvisS])
  }
  const p0 = pelvisAt(0)
  const startOffset = vScale([p0[0] - sRestP[pelvisS][0], 0, p0[2] - sRestP[pelvisS][2]], scale)
  const travel = (() => {
    const d = vSub(pelvisAt(tracks.duration), p0)
    return vScale([d[0], 0, d[2]], scale)
  })()

  for (let f = 0; f <= frames; f++) {
    const t = Math.min(tracks.duration, f / fps)
    times.push(t)
    const lr = S.bones.map((b, i) => tracks.rot.get(i)?.(t) ?? b.r)
    const lt = S.bones.map((b, i) => tracks.tr.get(i)?.(t) ?? b.t)
    const src = fk(S, lr, lt)
    const tw = []
    const tp = []
    T.bones.forEach((b, i) => {
      const pr = b.parent < 0 ? b.base.r : tw[b.parent]
      const pp = b.parent < 0 ? b.base.p : tp[b.parent]
      let local = b.r
      let lt2 = b.t
      if (mapped(i)) {
        const s = map[i]
        const sw = qMul(Q, src.wr[s])
        const w = qMul(qMul(sw, qInv(sRestR[s])), alignedR[i])
        local = qNorm(qMul(qInv(pr), w))
        rotations.get(b.name).push(local)
        if (translations.has(b.name)) {
          let delta = vScale(vSub(qRotate(Q, src.wp[s]), sRestP[s]), scale)
          delta = vSub(delta, startOffset)
          if (opts.inPlace) delta = vSub(delta, vScale(travel, t / (tracks.duration || 1)))
          const wantP = vAdd(alignedP[i], delta)
          lt2 = vScale(qRotate(qInv(pr), vSub(wantP, pp)), 1 / b.s)
          translations.get(b.name).push(lt2)
        }
      }
      tw[i] = qMul(pr, local)
      tp[i] = vAdd(pp, vScale(qRotate(pr, lt2), b.s))
    })
  }

  return {
    duration: tracks.duration,
    times,
    rotations,
    translations,
    /** Net horizontal pelvis travel in the target's world frame (metres), removed when inPlace. */
    travel,
    mappedBones: T.bones.filter((_, i) => mapped(i)).map((b) => b.name),
    unmappedBones: T.bones.filter((b, i) => !mapped(i) && !skip.has(b.key)).map((b) => b.name)
  }
}
