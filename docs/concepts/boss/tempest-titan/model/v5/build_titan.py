# Builds the Tempest Titan boss (low-poly, rigid parts) and its idle loop in Blender.
# Run it inside Blender (Text editor > Run, or the blender-mcp add-on). It clears the current scene first.
# Blender axes: Z up, the Titan faces -Y (the glTF export turns that into +Z forward, Y up).
# Origin = the centre of the chest core (the game puts the boss and its weak spot there). Metres.
# See ../MODELING.md and the concept sheets next to it.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

R = random.Random(7)
FPS, LOOP = 30, 120  # a 4 s idle loop

# ---------------------------------------------------------------- scene reset
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.actions, bpy.data.lights, bpy.data.cameras):
    for d in list(coll):
        coll.remove(d)
scene = bpy.context.scene
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 0, LOOP
col = scene.collection

# ---------------------------------------------------------------- materials
def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def mat(name, hexc, emit=0.0):
    rgb = [lin(int(hexc[i:i + 2], 16) / 255) for i in (1, 3, 5)]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    m.diffuse_color = (*rgb, 1)
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = 0.85
    if emit:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = emit
    return m

M = {
    "stone_dark": mat("stone_dark", "#272E40"),    # the under-body and the recesses between plates
    "stone_light": mat("stone_light", "#3C4662"),  # every plate: one uniform dark slate
    "funnel": mat("funnel", "#586993"),
    "debris": mat("debris", "#414A60"),
    "core": mat("core", "#19C6DA", 0.45),           # dimmer than the seams on purpose: the light still shades its facets
    "seam": mat("seam", "#3FE0F5", 1.2),
    "eyes": mat("eyes", "#65FCFD", 3.0),
}

# ---------------------------------------------------------------- mesh helpers (world coordinates)
# Every stone is a convex hull of a few points, so it stays chunky: big flat facets, no dents.
def _xf(c, rot):
    return Matrix.Translation(Vector(c)) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()

def _spow(v, e):
    return math.copysign(abs(v) ** e, v)

def _hull(pts, mat_name, planar=2.0):
    def add(bm, mats):
        tb = bmesh.new()
        vs = [tb.verts.new(p) for p in pts]
        res = bmesh.ops.convex_hull(tb, input=vs)
        junk = [g for g in list(res["geom_interior"]) + list(res["geom_unused"]) if isinstance(g, bmesh.types.BMVert)]
        if junk:
            bmesh.ops.delete(tb, geom=junk, context="VERTS")
        bmesh.ops.dissolve_limit(tb, angle_limit=math.radians(planar), verts=tb.verts[:], edges=tb.edges[:])
        bmesh.ops.recalc_face_normals(tb, faces=tb.faces[:])
        mi = mats.index(mat_name)
        new = {v: bm.verts.new(v.co) for v in tb.verts}
        for f in tb.faces:
            bm.faces.new([new[v] for v in f.verts]).material_index = mi
        tb.free()
    return add, mat_name

RINGS_STD = ((60, 4), (16, 6), (-28, 6), (-64, 4))
RINGS_BIG = ((64, 5), (26, 7), (-16, 7), (-58, 5))
RINGS_SMALL = ((50, 4), (-5, 5), (-55, 3))
RINGS_PEBBLE = ((50, 3), (-5, 4), (-55, 2))  # the smallest orbiting rocks: a few pixels on screen
RINGS_BLOCK = ((46, 4), (0, 4), (-46, 4))   # a rough block with a bulging middle (fingers, jaw plates); use with align=True

def boulder(c, s, mat_name, rot=None, rings=RINGS_STD, sq=0.86, jit=0.09, align=False):
    """A faceted stone: rings of points on a squarish ellipsoid, hulled. sq < 1 is boxier.
    rot=None gives it a random tilt, so no two stones show the same facets."""
    if rot is None:
        rot = [R.uniform(-22, 22) for _ in range(3)]
    T = _xf(c, rot)
    pts = []
    for lat, n in rings:
        off = math.pi / 4 if align else R.uniform(0, math.tau)
        for i in range(n):
            a = off + (i + (0 if align else R.uniform(-0.18, 0.18))) * math.tau / n
            la = math.radians(lat + R.uniform(-5, 5))
            k = 1 + R.uniform(-jit, jit)
            cl = _spow(math.cos(la), sq)
            pts.append(T @ Vector((k * s[0] * cl * _spow(math.cos(a), sq),
                                   k * s[1] * cl * _spow(math.sin(a), sq),
                                   k * s[2] * _spow(math.sin(la), sq))))
    return _hull(pts, mat_name)

def chunk(c, s, mat_name, rot=(0, 0, 0), jit=0.08):
    """A rough block whose half-sizes are about s."""
    return boulder(c, (s[0] * 1.22, s[1] * 1.22, s[2] * 1.18), mat_name, rot, RINGS_BLOCK, sq=0.6, jit=jit, align=True)

def cbox(c, s, mat_name, rot=(0, 0, 0), bev=0.3, mode="full", taper=1.0, jit=0.04):
    """A slab with cut corners. mode: full (all corners cut), front (only the -Y ones), cheap (a plain block).
    taper scales the top (+Z) face."""
    T = _xf(c, rot)
    pts = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                k = taper if sz > 0 else 1.0
                p = Vector((sx * k, sy * k, sz)) + Vector([R.uniform(-jit, jit) for _ in range(3)])
                cut = mode == "full" or (mode == "front" and sy < 0)
                if not cut:
                    cand = [p]
                else:
                    cand = []
                    for ax in range(3):
                        q = p.copy()
                        q[ax] *= 1 - bev * R.uniform(0.65, 1.35)
                        cand.append(q)
                for q in cand:
                    pts.append(T @ Vector((q.x * s[0], q.y * s[1], q.z * s[2])))
    return _hull(pts, mat_name, planar=3.0)

def custom(fn, mat_name, closed=True):
    def add(bm, mats):
        mi = mats.index(mat_name)
        before = set(bm.faces)
        fn(bm)
        new = list(set(bm.faces) - before)
        if closed:
            bmesh.ops.recalc_face_normals(bm, faces=new)
        for f in new:
            f.material_index = mi
    return add, mat_name

def plate(c, outline, depth, mat_name, rot=(0, 0, 0), inset=0.72, bev=0.35, back=0.9, jit=0.03, s=1):
    """An angular slab: `outline` is its shape seen from the front, as (x, z) offsets from c (s = -1 mirrors it).
    The front (-Y) face is one big flat facet, smaller than the outline, with chamfers round it."""
    T = _xf(c, rot)
    n = len(outline)
    cx, cz = sum(p[0] for p in outline) / n, sum(p[1] for p in outline) / n
    pts = []
    for y, k in ((depth / 2, back), (-depth / 2 + bev * depth, 1.0), (-depth / 2, inset)):
        for x, z in outline:
            j = [R.uniform(-jit, jit) for _ in range(3)]
            pts.append(T @ Vector((s * (cx + (x - cx) * k) + j[0], y + j[1] * 0.5, cz + (z - cz) * k + j[2])))
    return _hull(pts, mat_name, planar=3.0)

def hull(pts, mat_name, s=1):
    return _hull([Vector((s * p[0], p[1], p[2])) for p in pts], mat_name, planar=3.0)

SEAM_TOL = globals().get("SEAM_TOL", 0.025)   # a seam station is dropped when it is this close (metres) to the straight line past it

def _straighten(pts, tol):
    """Douglas-Peucker: keep only the points where the line really bends (a facet is flat, so most don't)."""
    if len(pts) < 3 or tol <= 0:
        return pts
    a, b = pts[0], pts[-1]
    ab = b - a
    far, k = 0.0, 0
    for i in range(1, len(pts) - 1):
        t = max(0.0, min(1.0, (pts[i] - a).dot(ab) / max(ab.length_squared, 1e-12)))
        dist = (pts[i] - (a + ab * t)).length
        if dist > far:
            far, k = dist, i
    if far <= tol:
        return [a, b]
    return _straighten(pts[:k + 1], tol)[:-1] + _straighten(pts[k:], tol)

def seam(path, snap=(0, 1, 0), w=0.055, lift=0.02, step=0.3):
    """A thin glowing strip laid on the stones built so far in this part.
    Each path point is dropped onto the surface along `snap` (so only the two other coordinates matter).
    The strip rides over the narrow gaps between stones, so it stays one unbroken line."""
    def fn(bm):
        tree = BVHTree.FromBMesh(bm)
        d = Vector(snap).normalized()
        pts = []
        for a, b in zip(path, path[1:]):
            a, b = Vector(a), Vector(b)
            n = max(1, round((b - a).length / step))
            pts += [a.lerp(b, k / n) for k in range(n)]
        pts.append(Vector(path[-1]))
        ts = []
        for p in pts:
            hit = tree.ray_cast(p - d * 8, d)[0]
            ts.append(None if hit is None else (hit - p).dot(d))
        known = [i for i, t in enumerate(ts) if t is not None]
        if not known:
            return
        ts = [t if t is not None else ts[min(known, key=lambda k: abs(k - i))] for i, t in enumerate(ts)]
        on = [p + d * min(ts[max(i - 1, 0):i + 2]) for i, p in enumerate(pts)]
        on = _straighten(on, SEAM_TOL)
        st = []
        for i, q in enumerate(on):
            t = (on[min(i + 1, len(on) - 1)] - on[max(i - 1, 0)])
            side = t.cross(d)
            side = side.normalized() * (w / 2) if side.length > 1e-6 else Vector((w / 2, 0, 0))
            k = 0.3 if i in (0, len(on) - 1) else 1.0
            st.append([bm.verts.new(q - side * k + d * lift), bm.verts.new(q - d * (lift + w * 0.3 * k)),
                       bm.verts.new(q + side * k + d * lift)])
        for A, B in zip(st, st[1:]):
            for j in (0, 1):
                f = bm.faces.new((A[j], A[j + 1], B[j + 1], B[j]))
                f.normal_update()
                if f.normal.dot(d) > 0:
                    f.normal_flip()
    add, m = custom(fn, "seam", closed=False)
    add.overlay = True      # not a solid: part() lays it on after the stones are joined
    return add, m

# ---------------------------------------------------------------- retopology (per part, after its stones are built)
# The stones of a part overlap, so many of their points and faces sit inside other stones where nobody sees them.
# Every stone is a convex hull, so "the piece of this face that shows outside all the other stones" can be worked
# out exactly, by clipping the face against their planes. Two steps use that:
#   slim(): drops hull points one at a time while the part of the stone that shows stays within TOL of where it was
#           (mostly buried points, plus corners too small to see). The stone is still a hull: flat chunky facets.
#   skin(): deletes the faces that are completely inside other stones.
# finish() then triangulates each facet with fat triangles; every triangle keeps its facet's normal, so a flat
# facet still costs one set of vertices on the GPU however it is cut up.
# (A boolean union into one closed shell per part was tried first: its cut lines add more vertices than the hidden
# faces save, 5,175 triangles against 3,446. See MODELING.md.)
RETOPO = globals().get("RETOPO", True)
TOL = globals().get("TOL", 0.07)   # how far the visible surface may move (metres; the Titan is 10.7 m tall)
TOL_REL = globals().get("TOL_REL", 0.12)    # ... but never more than this share of a stone's thinnest side
FACET = globals().get("FACET", 8.0)       # facets closer than this (degrees) share one normal
SKIN_IN = 0.004        # "inside another stone" means at least this deep (metres)
SKIN_AREA = 0.0015     # a face is hidden when less than this much of it shows (m2, about 4 x 4 cm)
STATS = {"raw": 0, "points": 0, "hidden": 0}

def _tris(bm):
    return sum(len(f.verts) - 2 for f in bm.faces)

def _outside(poly, planes):
    """The pieces of a convex polygon that lie outside a convex solid (given as outward planes n.p = d)."""
    out, cur = [], poly
    for n, d in planes:
        dist = [n.dot(p) - d for p in cur]
        if all(x <= 0 for x in dist):
            continue                      # wholly behind this plane: still inside so far
        if all(x >= 0 for x in dist):
            return out + [cur]            # wholly in front of it: this piece is outside the solid
        front, back = [], []
        for i, p in enumerate(cur):
            q, dp, dq = cur[(i + 1) % len(cur)], dist[i], dist[(i + 1) % len(cur)]
            (front if dp >= 0 else back).append(p)
            if (dp >= 0) != (dq >= 0):
                x = p.lerp(q, dp / (dp - dq))
                front.append(x)
                back.append(x)
        if len(front) >= 3:
            out.append(front)
        cur = back
        if len(cur) < 3:
            return out
    return out                            # what is left of `cur` is inside every plane: hidden

def _area(poly):
    return sum(((poly[i] - poly[0]).cross(poly[i + 1] - poly[0])).length for i in range(1, len(poly) - 1)) / 2

def _solid(tb):
    """A stone as (outward planes pulled in by SKIN_IN, box min, box max)."""
    tb.normal_update()
    c = sum((v.co for v in tb.verts), Vector()) / len(tb.verts)
    planes = []
    for f in tb.faces:
        n = f.normal.copy()
        if n.dot(f.verts[0].co - c) < 0:
            n = -n
        planes.append((n, n.dot(f.verts[0].co) - SKIN_IN))
    lo = Vector([min(v.co[k] for v in tb.verts) for k in range(3)])
    hi = Vector([max(v.co[k] for v in tb.verts) for k in range(3)])
    return planes, lo, hi

def _showing(tb, i, solids):
    """Per face of stone i: the pieces of it that are outside all the other stones."""
    res = []
    for f in tb.faces:
        rem = [[v.co.copy() for v in f.verts]]
        flo = Vector([min(p[k] for p in rem[0]) for k in range(3)])
        fhi = Vector([max(p[k] for p in rem[0]) for k in range(3)])
        for j, so in enumerate(solids):
            if j == i or so is None or any(fhi[k] < so[1][k] or flo[k] > so[2][k] for k in range(3)):
                continue
            rem = [piece for poly in rem for piece in _outside(poly, so[0])]
            if not rem:
                break
        res.append((f, rem))
    return res

def _rehull(tb, pts, mi, planar=2.5):
    tb.clear()
    vs = [tb.verts.new(p) for p in pts]
    res = bmesh.ops.convex_hull(tb, input=vs)
    junk = [g for g in list(res["geom_interior"]) + list(res["geom_unused"]) if isinstance(g, bmesh.types.BMVert)]
    if junk:
        bmesh.ops.delete(tb, geom=junk, context="VERTS")
    bmesh.ops.dissolve_limit(tb, angle_limit=math.radians(planar), verts=tb.verts[:], edges=tb.edges[:])
    bmesh.ops.recalc_face_normals(tb, faces=tb.faces[:])
    for f in tb.faces:
        f.material_index = mi

def slim(stones, mats, tol):
    """Drop the hull points that the visible surface doesn't need (see the note above).
    Small stones get a smaller tolerance (TOL_REL of their thinnest side), so teeth and fingers keep their shape."""
    keep = {i for i, m in enumerate(mats) if m in ("eyes", "core")}
    solids = [_solid(tb) for tb in stones]
    for i, tb in enumerate(stones):
        mi = next(iter(tb.faces)).material_index
        if mi in keep or len(tb.verts) < 6:
            continue
        ref = [p for _, rem in _showing(tb, i, solids) for poly in rem for p in poly if _area(poly) > 1e-5]
        tol_i = min(tol, TOL_REL * min(solids[i][2] - solids[i][1]))
        pts = [v.co.copy() for v in tb.verts]
        n0 = len(pts)
        test = bmesh.new()
        while len(pts) > 5 and ref:
            best = None
            for k in range(len(pts)):
                test.clear()
                vs = [test.verts.new(p) for j, p in enumerate(pts) if j != k]
                bmesh.ops.convex_hull(test, input=vs)
                tree = BVHTree.FromBMesh(test)
                cost = 0.0
                for p in ref:
                    cost = max(cost, tree.find_nearest(p)[3])
                    if cost > tol_i or (best and cost >= best[0]):
                        break
                else:
                    best = (cost, k)
            if best is None:
                break
            pts.pop(best[1])
        test.free()
        if len(pts) < n0:
            STATS["points"] += n0 - len(pts)
            _rehull(tb, pts, mi)
            solids[i] = _solid(tb)

def skin(stones):
    """Delete the faces that lie inside the other stones."""
    solids = [_solid(tb) for tb in stones]
    for i, tb in enumerate(stones):
        dead = [f for f, rem in _showing(tb, i, solids) if sum(_area(p) for p in rem) < SKIN_AREA]
        STATS["hidden"] += sum(len(f.verts) - 2 for f in dead)
        if dead:
            bmesh.ops.delete(tb, geom=dead, context="FACES")

def finish(bm):
    """Triangulate every facet with the fattest triangles it allows (no slivers). Returns each triangle's facet normal."""
    bm.normal_update()
    lay = bm.faces.layers.float_vector.new("facet")
    for f in bm.faces:
        f[lay] = f.normal
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3], quad_method="BEAUTY", ngon_method="BEAUTY")
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=0.0005)
    bm.normal_update()
    for f in bm.faces:
        if Vector(f[lay]).length < 0.5 or Vector(f[lay]).dot(f.normal) < 0.5:
            f[lay] = f.normal
    # neighbouring facets that differ by less than FACET degrees are shaded as one (the geometry is not touched):
    # the eye can't tell them apart, and the GPU then shares their vertices
    cos, done = math.cos(math.radians(FACET)), set()
    for seed in sorted(bm.faces, key=lambda f: -f.calc_area()):
        if seed in done or FACET <= 0:
            continue
        n0, group, todo = Vector(seed[lay]), [seed], [seed]
        done.add(seed)
        while todo:
            f = todo.pop()
            for e in f.edges:
                for g in e.link_faces:
                    if g not in done and g.material_index == seed.material_index and Vector(g[lay]).dot(n0) >= cos:
                        done.add(g)
                        group.append(g)
                        todo.append(g)
        n = sum((Vector(g[lay]) * g.calc_area() for g in group), Vector()).normalized()
        for g in group:
            g[lay] = n
    return lay

def part(name, pivot, pieces, parent=None, scale=1.0, tol=None):
    """One rigid object made of pieces given in world space; its origin is `pivot`."""
    mats = []
    for _, m in pieces:
        if m not in mats:
            mats.append(m)
    stones = []
    for add, _ in pieces:
        if getattr(add, "overlay", False):
            continue
        tb = bmesh.new()
        add(tb, mats)
        STATS["raw"] += _tris(tb)
        stones.append(tb)
    if RETOPO and len(stones) > 1:
        slim(stones, mats, TOL if tol is None else tol)
        skin(stones)
    bm = bmesh.new()
    for tb in stones:
        new = {v: bm.verts.new(v.co) for v in tb.verts if v.link_faces}
        for f in tb.faces:
            bm.faces.new([new[v] for v in f.verts]).material_index = f.material_index
        tb.free()
    bm.normal_update()
    for add, _ in pieces:
        if getattr(add, "overlay", False):
            before = _tris(bm)
            add(bm, mats)                 # seams: dropped onto the stones
            STATS["raw"] += _tris(bm) - before
    lay = finish(bm)
    pv = Vector(pivot)
    for v in bm.verts:
        v.co = (v.co - pv) * scale   # scale about the pivot
    normals = [Vector(f[lay]).normalized() for f in bm.faces for _ in f.verts]
    bm.faces.layers.float_vector.remove(lay)
    for f in bm.faces:
        f.smooth = True               # "smooth" only so the facet normals below are used; the look is flat
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.normals_split_custom_set(normals)
    for m in mats:
        me.materials.append(M[m])
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    attach(o, pv, parent)
    return o

def empty(name, pivot, parent=None):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.4
    col.objects.link(o)
    attach(o, Vector(pivot), parent)
    return o

def attach(o, world_pivot, parent):
    o["pivot"] = list(world_pivot)
    if parent is None:
        o.location = world_pivot
    else:
        o.parent = parent
        o.location = world_pivot - Vector(parent["pivot"])

def mirror(fn):
    """Pieces for both sides: fn(s) with s = +1 (the Titan's left, +X) and -1."""
    return [p for s in (1, -1) for p in fn(s)]

# ---------------------------------------------------------------- layout numbers
# Proportions are measured from 1-turnaround.png: 53.2 px per metre, from the core's centre (FRONT view pixel 270, 310).
# Front view gives X and Z, side view gives Y (depth): the torso runs from Y 0.1 (pecs) to 3.2 (back plate).
AXIS_Y = 1.2           # the funnel axis sits this far behind the core
BODY = (0, AXIS_Y, 0.3)

root = empty("TempestTitan", (0, 0, 0))
body = empty("body", BODY, root)

# chest core: a cut crystal (pointed crown and pavilion round a six-sided girdle), origin at its centre (= the model origin)
def core_mesh(bm):
    def ring(z, rx, ry, off):
        return [bm.verts.new((rx * math.cos(off + i * math.pi / 3), ry * math.sin(off + i * math.pi / 3), z)) for i in range(6)]
    top, bot = bm.verts.new((0, 0, 0.87)), bm.verts.new((0, 0, -0.92))
    crown, girdle, pav = ring(0.5, 0.33, 0.24, math.pi / 6), ring(0.04, 0.67, 0.42, 0), ring(-0.4, 0.38, 0.27, math.pi / 6)
    for i in range(6):
        j = (i + 1) % 6
        bm.faces.new((crown[i], crown[j], top))
        bm.faces.new((girdle[j], crown[j], crown[i]))
        bm.faces.new((girdle[i], girdle[j], crown[i]))
        bm.faces.new((girdle[j], girdle[i], pav[i]))
        bm.faces.new((pav[i], pav[j], girdle[j]))
        bm.faces.new((pav[j], pav[i], bot))

# torso: a dark under-body carrying big angular plates; the seams are strips laid along the plate edges
PEC = [(-0.88, 0.36), (-0.17, 0.74), (0.55, 0.55), (0.95, -0.06), (0.76, -0.58), (-0.17, -0.83), (-0.7, -0.57)]
torso = [
    boulder((0, 1.75, 0.15), (1.62, 1.3, 1.4), "stone_dark", (0, 0, 0), sq=0.8, jit=0.03),      # under-body
    boulder((0, 1.5, -1.2), (1.34, 1.08, 0.5), "stone_dark", (0, 0, 0), sq=0.6),                # waist
    plate((0, 2.88, 0.28), [(-1.98, 0.3), (-1.3, 1.06), (1.3, 1.06), (1.98, 0.3), (1.38, -1.06), (-1.38, -1.06)], 0.75,
          "stone_light", (-4, 0, 180), inset=0.6),                                             # back plate
    plate((0, 2.72, -1.08), [(-1.25, 0.3), (1.25, 0.3), (1.0, -0.32), (-1.0, -0.32)], 0.7, "stone_light", (8, 0, 180)),  # lower back
    boulder((0, 2.15, 1.42), (1.3, 1.0, 0.45), "stone_light", (0, 0, 0), sq=0.75),              # trapezius hump
    boulder((0, 1.2, 1.35), (0.62, 0.6, 0.3), "stone_dark", (0, 0, 0)),                         # neck base
    plate((0, 0.86, -1.22), [(-0.3, 0.2), (0.3, 0.2), (0.42, -0.1), (0, -0.28), (-0.42, -0.1)], 0.5, "stone_light", (16, 0, 0)),  # belly keystone
    # the core's socket: a dark block between the pecs that the back of the crystal sits in (the pecs are further
    # back than in v4, so without it the crystal would hang in front of the chest)
    hull([(sx * 0.45, 0.24, sz * 0.5 + 0.05) for sx in (-1, 1) for sz in (-1, 1)]
         + [(sx * 0.62, 0.9, sz * 0.8 + 0.05) for sx in (-1, 1) for sz in (-1, 1)], "stone_dark"),
]
torso += mirror(lambda s: [
    plate((s * 1.1, 0.6, 0.5), PEC, 0.8, "stone_light", (-5, 0, s * 9), inset=0.7, s=s),         # pec: a hexagonal slab
    plate((s * 0.84, 0.68, -0.5), [(-0.52, 0.3), (0.3, 0.38), (0.62, 0.1), (0.5, -0.3), (-0.2, -0.38), (-0.56, -0.1)], 0.55,
          "stone_light", (10, 0, s * 8), s=s),                                                 # upper ab plate
    plate((s * 0.72, 0.84, -1.02), [(-0.36, 0.2), (0.4, 0.24), (0.52, -0.05), (0.22, -0.28), (-0.3, -0.22)], 0.5,
          "stone_light", (16, 0, s * 6), s=s),                                                 # lower ab plate
    plate((s * 1.6, 1.05, -0.48), [(-0.45, 0.42), (0.4, 0.46), (0.5, -0.1), (0.2, -0.52), (-0.4, -0.46)], 0.55,
          "stone_light", (0, 0, s * 52), s=s),                                                 # flank
    boulder((s * 1.55, 2.2, 0.25), (0.7, 0.95, 1.0), "stone_light", (0, 0, 0), sq=0.75),         # lat, under the shoulder
    boulder((s * 1.0, 1.55, 1.42), (0.7, 0.8, 0.36), "stone_light", (0, s * 14, 0)),             # neck to shoulder slope
])
torso += mirror(lambda s: [
    seam([(s * 1.98, 0, -0.02), (s * 1.48, 0, -0.2), (s * 1.56, 0, -0.72), (s * 1.34, 0, -0.98), (s * 1.4, 0, -1.3)]),   # under the pec, down the flank
    seam([(s * 1.56, 0, -0.72), (s * 1.85, 0, -0.82)]),                                                             # its side branch
    seam([(s * 1.75, 0, -0.5), (s * 1.5, 0, -0.84), (s * 1.12, 0, -0.92), (s * 0.95, 0, -1.4)], snap=(0, -1, 0)),   # lower back
    seam([(s * 0.5, 0, 1.42), (s * 1.3, 0, 1.44), (s * 1.75, 0, 0.9)], snap=(0, -1, 0)),                            # top of the back plate
])
part("torso", BODY, torso, body)
part("core", (0, 0, 0), [custom(core_mesh, "core")], body)

# head: wide and heavy, sunk between the shoulders. A crown rock on top, a thick V brow that juts out over sunken
# eyes, a squared jaw of upright plates.
NECK = (0, 1.4, 1.5)
HY = 0.3     # side view: the whole face sits this far back from where v4 had it (the turnaround's brow is at Y 0.45)
head = [
    boulder((0, 1.72, 2.3), (0.8, 0.88, 0.5), "stone_dark", (0, 0, 0), sq=0.7),                 # skull
    boulder((0, 1.55 + HY, 2.68), (0.46, 0.74, 0.3), "stone_light", (6, 0, 0), sq=0.75),        # crown
    boulder((0, 1.95, 2.2), (0.9, 0.62, 0.36), "stone_light", (0, 0, 0), sq=0.7),                # back of the skull
    boulder((0, 1.0 + HY, 1.8), (0.6, 0.55, 0.3), "stone_dark", (0, 0, 0), RINGS_SMALL),        # jaw mass
    cbox((0, 0.74 + HY, 2.18), (0.7, 0.22, 0.16), "stone_dark", mode="cheap", jit=0.0),              # eye recess
    chunk((0, 0.42 + HY, 1.74), (0.14, 0.17, 0.24), "stone_light", (5, 0, 0)),                       # jaw plates: the middle one
]
head += mirror(lambda s: [
    boulder((s * 0.5, 0.72 + HY, 2.5), (0.66, 0.54, 0.25), "stone_light", (-10, -s * 16, s * 8), sq=0.7),   # brow half
    cbox((s * 0.36, 0.5 + HY, 2.19), (0.2, 0.04, 0.065), "eyes", (0, -s * 12, 0), mode="cheap", jit=0.0),
    boulder((s * 0.82, 1.05 + HY, 2.12), (0.3, 0.52, 0.36), "stone_light"),                         # cheek
    boulder((s * 0.66, 0.9 + HY, 1.78), (0.24, 0.4, 0.28), "stone_dark", rings=RINGS_SMALL),        # jaw corner
    chunk((s * 0.3, 0.44 + HY, 1.75), (0.14, 0.17, 0.23), "stone_light", (5, 0, s * 8)),            # jaw plates
    chunk((s * 0.58, 0.54 + HY, 1.78), (0.13, 0.17, 0.21), "stone_light", (5, 0, s * 28)),
])
part("head", NECK, head, body)

# ---------------------------------------------------------------- fists
# One big closed fist per arm, after the FIST "Closed" panel of 3-details.png and the hero: a heavy knuckle plate on
# the back of the hand whose front lip overhangs the fingers, four fingers curled under it (each a big slab with a
# second one tucked below), a fat thumb wrapped across the front, a dark palm.
# The hand is modelled in its own frame: X across the knuckles (thumb side +), -Y the punching direction (the
# knuckles), +Z the back of the hand. fist_pose() then hangs it under the forearm.
FIST_SEED = 11
FIST_C = (3.62, 1.25, -2.7)    # centre of the left hand (the right one is mirrored). Side view: the knuckles reach Y 0
FIST_PITCH = 40                  # knuckles point this far below straight ahead
FIST_YAW = 10                    # turns the knuckles outwards
FIST_ROLL = 30                   # rolls the back of the hand from facing out to facing up
FIST_SIZE = 0.88

def moved(piece, mx):
    """The same piece, with its points sent through mx (may mirror)."""
    add, m = piece
    def add2(bm, mats):
        seen_v, seen_f = set(bm.verts), set(bm.faces)
        add(bm, mats)
        for v in bm.verts:
            if v not in seen_v:
                v.co = mx @ v.co
        if mx.determinant() < 0:
            bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f not in seen_f])
    return add2, m

def fist_pose(s):
    p = math.radians(FIST_PITCH)
    F = Vector((0, -math.cos(p), -math.sin(p)))      # punching direction
    N = Vector((1, 0, 0))                            # back of the hand: outwards
    A = F.cross(N)                                   # thumb side: forwards and up
    base = Matrix((A, -F, N)).transposed().to_4x4()
    spin = Matrix.Rotation(math.radians(FIST_YAW), 4, "Z") @ Matrix.Rotation(math.radians(FIST_ROLL), 4, F)
    mx = Matrix.Translation(Vector(FIST_C)) @ spin @ base @ Matrix.Scale(FIST_SIZE, 4)
    return Matrix.Scale(s, 4, (1, 0, 0)) @ mx if s < 0 else mx

def hand_pieces():
    j = lambda a: R.uniform(-a, a)
    lip = [(0, -0.2, 1.0), (0, 0.45, 0.94), (0, -0.8, 0.84), (0, -1.2, 0.5)]
    for sx in (-1, 1):
        lip += [(sx * 0.5, 0.75, 0.78), (sx * 0.8, 0.1, 0.84), (sx * 0.72, -0.66, 0.78),     # the domed top
                (sx * 0.98, -1.14, 0.44),                                                      # the lip's sharp front edge
                (sx * 0.98, -0.7, 0.2), (sx * 1.0, 0.6, 0.22), (sx * 0.6, 0.9, 0.3)]           # underside
    P = [
        boulder((0, 0.15, -0.08), (0.86, 0.76, 0.58), "stone_dark", (0, 0, 0), sq=0.6),       # palm
        hull(lip, "stone_light"),                                                             # knuckle plate
    ]
    #           x, half width, how far it sticks out, size
    for x, w, out, k in ((-0.75, 0.225, -0.05, 0.92), (-0.25, 0.24, 0.02, 1.0), (0.25, 0.24, 0.04, 1.03), (0.75, 0.235, 0.0, 0.98)):
        P += [
            cbox((x, -0.6 - out, -0.14), (w, 0.44 * k, 0.4 * k), "stone_light", (j(4), j(3), j(3)), bev=0.22, mode="front", jit=0.02),            # first joint: one big slab
            cbox((x, -0.3 - out, -0.72 * k), (w * 0.95, 0.44 * k, 0.26 * k), "stone_light", (28 + j(5), j(3), j(3)), bev=0.25, mode="front", jit=0.02),  # second: curled under
        ]
    P += [
        chunk((1.04, -0.12, -0.3), (0.35, 0.56, 0.42), "stone_light", (0, 0, 14)),      # thumb base
        chunk((0.6, -0.98, -0.58), (0.56, 0.31, 0.36), "stone_light", (0, 10, -28)),    # thumb tip, across the fingers
    ]
    return P

def build_fist(side, s, el, parent, elbow):
    global R
    main, R = R, random.Random(FIST_SEED)
    mx = fist_pose(s)
    pieces = [elbow, boulder((s * 3.36, 1.45, -1.12), (0.96, 1.02, 0.86), "stone_light", rings=RINGS_BIG, jit=0.08)]   # forearm
    pieces += [moved(p, mx) for p in hand_pieces()]
    pieces.append(boulder((s * 3.48, 1.45, -1.95), (0.55, 0.55, 0.05), "seam", (-30, s * 8, 0), RINGS_SMALL, jit=0.0))   # wrist glow, between the two
    o = part(f"fist_{side}", el, pieces, parent)
    R = main
    return o

# arms: shoulder > upper arm > forearm + fist. L is +X (the Titan faces -Y). They hang beside the torso (side view),
# the fists a little forward.
SH_SEAM = lambda s: [(s * 2.65, 0, 1.36), (s * 2.25, 0, 1.6), (s * 1.85, 0, 1.66), (s * 1.5, 0, 1.45), (s * 1.4, 0, 0.9)]
for side, s in (("L", 1), ("R", -1)):
    sh_p = (s * 1.8, 1.8, 0.9)
    sh = part(f"shoulder_{side}", sh_p, [
        boulder((s * 2.3, 1.9, 0.9), (1.15, 1.2, 0.76), "stone_light", (R.uniform(-5, 5), s * 13, s * R.uniform(-8, 8)), RINGS_BIG, sq=0.88, jit=0.08),  # cap
        boulder((s * 2.86, 1.85, 0.36), (0.5, 0.88, 0.46), "stone_light", (0, s * 20, 0)),      # outer deltoid
        boulder((s * 2.5, 1.8, 0.26), (0.62, 0.72, 0.05), "seam", (0, 0, 0), RINGS_SMALL, jit=0.0),   # joint glow (a thin slab)
        seam(SH_SEAM(s)),                                                                       # along the cap's inner edge
        seam(SH_SEAM(s), snap=(0, -1, 0)),
    ], body)
    ua_p = (s * 2.5, 1.8, 0.3)
    ARM_SEAM = [(s * 2.2, 0, 0.3), (s * 2.7, 0, 0.12), (s * 3.08, 0, -0.2), (s * 3.08, 0, -0.62)]
    upper = boulder((s * 2.6, 1.75, -0.22), (0.78, 0.86, 0.68), "stone_light")
    # the dark elbow ball sits on the fist's pivot, so it is part of the fist object (which has the dark palm
    # anyway): it looks the same when the forearm turns, and the upper arm needs one draw call fewer
    elbow = boulder((s * 2.85, 1.75, -0.74), (0.42, 0.5, 0.34), "stone_dark", rings=RINGS_SMALL)
    ua = part(f"upperarm_{side}", ua_p, [
        upper,
        seam(ARM_SEAM),                                                                         # down the arm
        seam(ARM_SEAM, snap=(0, -1, 0)),
    ], sh)
    el = (s * 2.9, 1.7, -0.72)
    build_fist(side, s, el, ua, elbow)

# funnel: six fat spiral ribbons round a dark inner cone, and a tip, all spinning on the axis under the body.
# Each ribbon is nearly one full turn of a corkscrew; at frame 0 each one starts where the one above ends.
funnel = empty("funnel", (0, AXIS_Y, -1.6), root)
ARC = 335

def ribbon(z0, z1, r0, r1, height, thick, n=13):
    def fn(bm):
        stations = []
        for k in range(n + 1):
            t = k / n
            a = -math.radians(ARC) * t                      # going down the turn
            e = max(0.15, min(1.0, t / 0.1, (1 - t) / 0.14))  # both ends taper to a wedge
            h, th = height * e, thick * (0.5 + 0.5 * e)
            r = r0 + (r1 - r0) * t
            z = z0 + (z1 - z0) * t
            fl = 0.1 * height                              # the band leans out: its top edge is wider
            ca, sa = math.cos(a), math.sin(a)
            ring = [(r - fl - th, z - h / 2), (r - fl, z - h / 2), (r + fl, z + h / 2), (r + fl - th, z + h / 2)]
            stations.append([bm.verts.new((q * ca, AXIS_Y + q * sa, zz)) for q, zz in ring])
        for k in range(n):
            A, B = stations[k], stations[k + 1]
            for j in range(4):
                bm.faces.new((A[j], B[j], B[(j + 1) % 4], A[(j + 1) % 4]))
        bm.faces.new(tuple(stations[0]))
        bm.faces.new(tuple(reversed(stations[-1])))
    return fn

#        z from, z to, radius from, to, height, thickness, segments (fewer on the small rings: same roundness on screen)
RING_SPEC = [
    (-1.35, -2.30, 1.68, 1.80, 0.62, 0.46, 13),
    (-2.35, -3.40, 1.80, 1.42, 0.62, 0.46, 13),
    (-3.45, -4.45, 1.38, 1.02, 0.56, 0.40, 12),
    (-4.50, -5.40, 1.00, 0.74, 0.50, 0.34, 10),
    (-5.45, -6.25, 0.72, 0.51, 0.42, 0.28, 9),
    (-6.30, -6.95, 0.50, 0.31, 0.34, 0.2, 8),
]
RINGS = []
for i, (z0, z1, r0, r1, h, th, seg) in enumerate(RING_SPEC):
    p = (0, AXIS_Y, (z0 + z1) / 2)
    o = part(f"ring_{i + 1}", p, [custom(ribbon(z0, z1, r0, r1, h, th, seg), "funnel")], funnel)
    o.rotation_euler.z = math.radians(200 - ARC * i)
    RINGS.append(o)

# the inner cone: the solid heart of the tornado, so nobody sees through the ribbons. Seven twisted sides.
# It is mostly hidden behind the ribbons, so five levels are enough (they follow the old eight-level profile to 2 cm).
#        z, radius, twist steps
CONE = [(-1.2, 1.15, 0), (-1.75, 1.15, 1), (-3.5, 0.66, 3), (-5.2, 0.35, 5), (-6.85, 0.13, 7)]
def twisted(levels, n, twist, apex=None, cap_top=True, cap_bottom=False):
    def fn(bm):
        vs = []
        for z, r, lvl in levels:
            tw = lvl * twist
            vs.append([bm.verts.new((r * math.cos(tw + i * math.tau / n), AXIS_Y + r * math.sin(tw + i * math.tau / n), z)) for i in range(n)])
        for a, b in zip(vs, vs[1:]):
            for i in range(n):
                bm.faces.new((a[i], b[i], b[(i + 1) % n]))
                bm.faces.new((a[i], b[(i + 1) % n], a[(i + 1) % n]))
        if apex is not None:
            top = bm.verts.new((0, AXIS_Y, apex))
            for i in range(n):
                bm.faces.new((vs[-1][i], top, vs[-1][(i + 1) % n]))
        elif cap_bottom:
            bm.faces.new(tuple(vs[-1]))
        if cap_top:
            bm.faces.new(tuple(reversed(vs[0])))
    return fn
cone = part("cone", (0, AXIS_Y, -1.6), [custom(twisted(CONE, 7, 0.35, cap_bottom=True), "stone_light")], funnel)

TIP_Z = (-6.8, -7.71)
tip = part("tip", (0, AXIS_Y, TIP_Z[0]), [custom(twisted([(TIP_Z[0], 0.26, 0), (-7.1, 0.17, 1), (-7.4, 0.08, 2)], 5, 0.6, apex=TIP_Z[1]), "funnel")], funnel)

# debris: eight rocks, each riding its own orbit empty on the funnel axis. Every orbit stays clear of the fists
# (which reach in to radius 2.6 down to z -3.8), the rings and the other rocks.
#             radius, z, size, turns per loop
ROCK_SPEC = [(2.2, -4.4, 0.4, 1), (2.0, -4.95, 0.34, 1), (1.5, -5.75, 0.25, 2), (1.2, -6.45, 0.2, 2),
             (2.1, -3.75, 0.2, 1), (2.25, -5.35, 0.28, 1), (0.9, -7.05, 0.15, 2), (1.95, -6.1, 0.22, 1)]
ROCKS = []
for i, (rad, z, size, turns) in enumerate(ROCK_SPEC):
    orbit = empty(f"orbit_{i + 1}", (0, AXIS_Y, z), root)
    a = i * 2.4 + 3.02         # the golden angle spreads them round the funnel; 3.02 starts the wide ones at the sides
    p = (rad * math.cos(a), AXIS_Y + rad * math.sin(a), z)
    rk = part(f"rock_{i + 1}", p, [boulder(p, (size, size * 0.75, size * 0.85), "debris", (R.uniform(0, 90), R.uniform(0, 90), 0),
                                           rings=RINGS_SMALL if size > 0.23 else RINGS_PEBBLE, jit=0.15)], orbit)
    ROCKS.append((orbit, rk, turns))

# ---------------------------------------------------------------- idle animation (rigid object keys, 4 s loop)
prefs = bpy.context.preferences.edit

def keys(o, path, frames_vals, index=None, interp="BEZIER"):
    prefs.keyframe_new_interpolation_type = interp
    for f, v in frames_vals:
        if index is None:
            setattr(o, path, v)
            o.keyframe_insert(path, frame=f)
        else:
            getattr(o, path)[index] = v
            o.keyframe_insert(path, index=index, frame=f)

def sway(o, path, index, amp, base=None, phase=0):
    """A smooth loop: extremes on the keys (flat tangents), so frame 0 and LOOP meet cleanly."""
    b = getattr(o, path)[index] if base is None else base
    half = LOOP // 2
    f0 = (phase % half)
    pts = [(f0, b + amp), (f0 + half, b - amp), (f0 + LOOP, b + amp)]
    if f0:
        pts = [(f0 - half, b - amp)] + pts
    keys(o, path, pts, index)

def spin(o, axis, turns):
    b = o.rotation_euler[axis]
    keys(o, "rotation_euler", [(0, b), (LOOP, b + turns * math.tau)], axis, "LINEAR")

d = math.radians
sway(body, "location", 2, 0.12)                       # breathing bob
sway(body, "rotation_euler", 0, d(1.2), phase=20)     # slight lean
head = bpy.data.objects["head"]
sway(head, "rotation_euler", 0, d(3), phase=10)       # nod
sway(head, "rotation_euler", 2, d(4), phase=30)       # look around
core = bpy.data.objects["core"]
for f, v in [(0, 1.0), (30, 1.08), (60, 1.0), (90, 1.08), (LOOP, 1.0)]:
    for ax in range(3):
        keys(core, "scale", [(f, v)], ax)
for side, s in (("L", 1), ("R", -1)):
    sh, ua, fi = (bpy.data.objects[f"{n}_{side}"] for n in ("shoulder", "upperarm", "fist"))
    sway(sh, "location", 2, 0.06, phase=8)
    sway(ua, "rotation_euler", 1, d(3) * s, phase=0 if s > 0 else 30)  # swing out/in
    sway(ua, "rotation_euler", 0, d(4), phase=15 if s > 0 else 45)    # forward/back
    sway(fi, "rotation_euler", 0, d(7), phase=25 if s > 0 else 55)    # curl
for i, o in enumerate(RINGS):
    spin(o, 2, -(1 + i // 2))                         # lower rings spin faster
spin(tip, 2, -4)
spin(cone, 2, -1)
for i, (orbit, rk, turns) in enumerate(ROCKS):
    spin(orbit, 2, -turns)
    spin(rk, i % 2, 1)                                # tumble
prefs.keyframe_new_interpolation_type = "BEZIER"
scene.frame_set(0)

tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
print("built", len([o for o in bpy.data.objects if o.type == "MESH"]), "meshes,", tris, "tris")
print("retopology:", STATS["raw"], "triangles as modelled;", STATS["points"], "hull points dropped,",
      STATS["hidden"], "hidden triangles removed")
