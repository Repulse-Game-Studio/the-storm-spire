# Builds the Shardling "Titan Pup" (low-poly, rigid parts) in Blender. anim_shardling.py (run it next) adds the clips.
#   blender -b --factory-startup --python build_shardling.py --python anim_shardling.py \
#           --python check_shardling.py --python export_shardling.py
# It clears the current scene first. Blender axes: Z up, the Shardling faces -Y (the glTF export turns that into
# +Z forward, Y up). Origin = the floor point under the funnel axis. Metres.
# The method and the helpers are the Tempest Titan's (docs/concepts/boss/tempest-titan/model/build_titan.py): every
# stone is a convex hull, a part is a few overlapping stones, and the slim / skin / finish retopology runs on every
# part. The tolerances are the Titan's times K (the Shardling is 1.2 m tall, the Titan 10.7 m).
# See ../MODELING.md, ../CONTRACT.md and the concept sheets next to them.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

R = random.Random(globals().get("SEED", 5))
FPS = 30
K = 0.11               # Shardling size / Titan size: scales the Titan's tolerances

# ---------------------------------------------------------------- scene reset
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.actions, bpy.data.lights, bpy.data.cameras):
    for d in list(coll):
        coll.remove(d)
scene = bpy.context.scene
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 0, 30
col = scene.collection

# ---------------------------------------------------------------- materials (the Titan's palette)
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
    m.use_backface_culling = True      # single-sided in the GLB (doubleSided: false)
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = 0.85
    if emit:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = emit
    return m

M = {
    "stone_dark": mat("stone_dark", "#272E40"),    # only the recesses: the under-body, the face and the core socket
    "stone_light": mat("stone_light", "#3C4662"),  # every plate
    "funnel": mat("funnel", "#586993"),
    "debris": mat("debris", "#414A60"),
    "core": mat("core", "#19C6DA", 0.45),           # low on purpose (as the Titan's): the light still shades its facets
    "glow": mat("glow", "#3FE0F5", 1.5),
}
GLOW = ("glow",)   # these faces go to a part's glow node (CONTRACT.md), never into the stone mesh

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
RINGS_PLATE = ((55, 3), (8, 5), (-50, 3))    # a body plate: 11 points
RINGS_SMALL = ((50, 4), (-5, 5), (-55, 3))
RINGS_PEBBLE = ((50, 3), (-5, 4), (-55, 2))
RINGS_BLOCK = ((46, 4), (0, 4), (-46, 4))    # a rough block with a bulging middle; use with align=True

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

def hull(pts, mat_name, s=1):
    return _hull([Vector((s * p[0], p[1], p[2])) for p in pts], mat_name, planar=3.0)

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
        if hasattr(add, "base"):
            add2.base = [mx @ p for p in add.base]
    return add2, m

def mirror(fn):
    """Pieces for both sides: fn(s) with s = +1 (the Shardling's left, +X) and -1."""
    return [p for s in (1, -1) for p in fn(s)]

SEAM_TOL = globals().get("SEAM_TOL", 0.012)   # a seam station is dropped when it is this close (metres) to the straight line past it

def _straighten(pts, tol):
    """Douglas-Peucker: keep only the points where the line really bends (a facet is flat, so most don't)."""
    if len(pts) < 3 or tol <= 0:
        return pts
    a, b = pts[0][0], pts[-1][0]
    ab = b - a
    far, k = 0.0, 0
    for i in range(1, len(pts) - 1):
        t = max(0.0, min(1.0, (pts[i][0] - a).dot(ab) / max(ab.length_squared, 1e-12)))
        dist = (pts[i][0] - (a + ab * t)).length
        if dist > far:
            far, k = dist, i
    if far <= tol:
        return [pts[0], pts[-1]]
    return _straighten(pts[:k + 1], tol)[:-1] + _straighten(pts[k:], tol)

def seam(path, snap=(0, 1, 0), w=0.03, lift=0.004, step=0.04):
    """A thin glowing strip laid on the stones built so far in this part: flat, two triangles per run.
    Each path point is dropped onto the surface along `snap` (so only the two other coordinates matter). The strip
    lies in the surface it crosses (its width follows the facet's normal) and rides over the narrow gaps between
    stones, so it stays one unbroken line. It is far wider for its size than the Titan's seams: it has to read
    from 15 m away."""
    def fn(bm):
        tree = BVHTree.FromBMesh(bm)
        d = Vector(snap).normalized()
        pts = []
        for a, b in zip(path, path[1:]):
            a, b = Vector(a), Vector(b)
            n = max(1, round((b - a).length / step))
            pts += [a.lerp(b, k / n) for k in range(n)]
        pts.append(Vector(path[-1]))
        hits = []
        for p in pts:
            loc, nor, _, _ = tree.ray_cast(p - d * 8, d)
            if loc is not None:
                hits.append((loc, nor if nor.dot(d) < 0 else -nor))
        on = _straighten(hits, SEAM_TOL)
        st = []
        for i, (q, nor) in enumerate(on):
            t = on[min(i + 1, len(on) - 1)][0] - on[max(i - 1, 0)][0]
            # the strip faces half the way between the facet and the viewer in front, so it shows from both
            face = (nor - d).normalized()
            side = t.cross(face)
            side = side.normalized() * (w / 2) if side.length > 1e-6 else Vector((w / 2, 0, 0))
            k = 0.35 if i in (0, len(on) - 1) else 1.0          # pointed ends
            st.append([bm.verts.new(q - side * k + nor * lift - d * lift), bm.verts.new(q + side * k + nor * lift - d * lift)])
        for A, B in zip(st, st[1:]):
            f = bm.faces.new((A[0], A[1], B[1], B[0]))
            f.normal_update()
            if f.normal.dot(d) > 0:
                f.normal_flip()
    add, m = custom(fn, "glow", closed=False)
    add.overlay = True      # not a solid: part() lays it on after the stones are joined
    return add, m

def decal(outline, y, mat_name="glow"):
    """A flat polygon facing forward (-Y) at depth y; outline = (x, z) points, anticlockwise seen from the front."""
    def fn(bm):
        f = bm.faces.new([bm.verts.new((x, y, z)) for x, z in outline])
        f.normal_update()
        if f.normal.y > 0:
            f.normal_flip()
    add, m = custom(fn, mat_name, closed=False)
    add.overlay = True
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
RETOPO = globals().get("RETOPO", True)
TOL = globals().get("TOL", 0.07 * K)        # how far the visible surface may move (metres)
TOL_REL = globals().get("TOL_REL", 0.12)    # ... but never more than this share of a stone's thinnest side
FACET = globals().get("FACET", 8.0)         # facets closer than this (degrees) share one normal
SKIN_IN = 0.004 * K        # "inside another stone" means at least this deep (metres)
SKIN_AREA = 0.0015 * K * K   # a face is hidden when less than this much of it shows (m2)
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
    Small stones get a smaller tolerance (TOL_REL of their thinnest side), so fingers keep their shape."""
    keep = {i for i, m in enumerate(mats) if m in ("glow", "core")}
    solids = [_solid(tb) for tb in stones]
    for i, tb in enumerate(stones):
        mi = next(iter(tb.faces)).material_index
        if mi in keep or len(tb.verts) < 6:
            continue
        ref = [p for _, rem in _showing(tb, i, solids) for poly in rem for p in poly if _area(poly) > 1e-5 * K * K]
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
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=0.0005 * K)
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

def _mesh_object(name, bm, faces, lay, mats, pv, parent):
    """An object from some faces of bm (triangles with their facet normals), using only the materials they need."""
    used = [m for i, m in enumerate(mats) if any(f.material_index == i for f in faces)]
    nb, vmap, normals = bmesh.new(), {}, []
    for f in faces:
        vs = []
        for v in f.verts:
            if v not in vmap:
                vmap[v] = nb.verts.new(v.co)
            vs.append(vmap[v])
        g = nb.faces.new(vs)
        g.material_index = used.index(mats[f.material_index])
        g.smooth = True               # "smooth" only so the facet normals below are used; the look is flat
        normals += [Vector(f[lay]).normalized()] * len(vs)
    me = bpy.data.meshes.new(name)
    nb.to_mesh(me)
    nb.free()
    me.normals_split_custom_set(normals)
    for m in used:
        me.materials.append(M[m])
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    attach(o, pv, parent)
    return o

def part(name, pivot, pieces, parent=None, tol=None, glow=None):
    """One rigid object made of pieces given in world space; its origin is `pivot`.
    Its glowing faces (eyes, seams, wrist band) become a child object called `glow`, with that one material."""
    mats = []
    for _, m in pieces:
        if m not in mats:
            mats.append(m)
    stones, bases = [], []
    for add, _ in pieces:
        if getattr(add, "overlay", False):
            continue
        tb = bmesh.new()
        add(tb, mats)
        STATS["raw"] += _tris(tb)
        stones.append(tb)
        bases.append(getattr(add, "base", None))
    if RETOPO and len(stones) > 1:
        slim(stones, mats, TOL if tol is None else tol)
        skin(stones)
    for tb, base in zip(stones, bases):
        # a slab's back face lies inside the stone the slab sits on (or faces it from a few millimetres): never seen
        dead = [f for f in tb.faces if base and all(any((v.co - b).length < 1e-6 for b in base) for v in f.verts)]
        STATS["hidden"] += sum(len(f.verts) - 2 for f in dead)
        if dead:
            bmesh.ops.delete(tb, geom=dead, context="FACES")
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
            add(bm, mats)                 # seams and eyes: laid onto the stones
            STATS["raw"] += _tris(bm) - before
    lay = finish(bm)
    pv = Vector(pivot)
    for v in bm.verts:
        v.co = v.co - pv
    lit = [f for f in bm.faces if mats[f.material_index] in GLOW]
    assert bool(lit) == bool(glow), f"{name}: glow faces need a glow node name (and only then)"
    o = _mesh_object(name, bm, [f for f in bm.faces if mats[f.material_index] not in GLOW], lay, mats, pv, parent)
    if lit:
        assert len({f.material_index for f in lit}) == 1, f"{name}: a glow node has exactly one material"
        _mesh_object(glow, bm, lit, lay, mats, pv, o)
    bm.free()
    return o

def empty(name, pivot, parent=None):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.1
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

# ================================================================ the Shardling
# Heights are measured from 1-turnaround.png (272 px per metre, the ground line = the funnel tip): body top 1.20,
# brow 0.93, eyes 0.86, core 0.67, fists 0.54, body bottom 0.46, ring 1 top 0.39, tip 0.03. Front view gives X and Z,
# side view gives Y: the body runs from Y -0.40 (brow) to +0.34 (back).
root = empty("Shardling", (0, 0, 0))
RIG_Z = 0.67                                 # the rig's pivot: on the funnel axis at the core's height. Leaning about it
rig = empty("rig", (0, 0, RIG_Z), root)      # keeps the body over the origin (the funnel trails behind), so the game's
                                             # hit centre stays on the core

CORE = (0, -0.35, 0.67)                      # the core's centre: also the body's pivot (CONTRACT.md)
FACE_Y = -0.325                              # the flat dark face the eyes sit on

# ---------------------------------------------------------------- body: head and torso in one chunk
# A dark egg (wide above, narrower below) carrying chunky plates, like the Titan's torso but in one piece. A plate
# is a slab with one big flat face and chamfered sides (flat facets with many corners are cheap on the GPU). The
# two brow lobes jut out over a flat dark face; the cheeks and jaw plates frame it and leave a socket for the core.
EGG_C, EGG_R, EGG_TAPER = Vector((0, -0.02, 0.81)), (0.385, 0.3, 0.35), 0.32

def egg(az, el, k=1.0):
    """A point on the under-body and the direction it faces. az: degrees from the front towards its left; el: up."""
    a, e = math.radians(az), math.radians(el)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    f = 1 - EGG_TAPER * max(0.0, -d.z)
    p = EGG_C + Vector((EGG_R[0] * d.x * f, EGG_R[1] * d.y * f, EGG_R[2] * d.z)) * k
    return p, Vector((d.x / EGG_R[0], d.y / EGG_R[1], d.z / EGG_R[2])).normalized()

def poly(n, ru, rv, jit=0.12, turn=None):
    """A rough n-sided outline."""
    off = R.uniform(0, math.tau) if turn is None else math.radians(turn)
    return [((1 + R.uniform(-jit, jit)) * ru * math.cos(off + (i + R.uniform(-0.15, 0.15)) * math.tau / n),
             (1 + R.uniform(-jit, jit)) * rv * math.sin(off + (i + R.uniform(-0.15, 0.15)) * math.tau / n)) for i in range(n)]

def slab(c, normal, outline, mat_name="stone_light", sink=0.05, stand=0.05, inset=0.66, tilt=6.0):
    """A plate: `outline` (across, up) seen along -normal, sunk `sink` into what it lies on, standing `stand` proud,
    its outer face `inset` times the outline. A small random tilt, so neighbours catch the light differently."""
    n = Vector(normal).normalized()
    n = (n + Vector([R.uniform(-1, 1) for _ in range(3)]) * math.tan(math.radians(tilt))).normalized()
    u = Vector((0, 0, 1)).cross(n)
    u = u.normalized() if u.length > 0.2 else Vector((1, 0, 0))
    v = n.cross(u)
    c = Vector(c)
    cx, cy = sum(p[0] for p in outline) / len(outline), sum(p[1] for p in outline) / len(outline)
    base = [c + u * x + v * y - n * sink for x, y in outline]
    pts = base + [c + u * (cx + (x - cx) * inset) + v * (cy + (y - cy) * inset) + n * stand for x, y in outline]
    add, m = _hull(pts, mat_name, planar=3.0)
    add.base = base
    return add, m

def plate(az, el, ru, rv, n=5, **kw):
    p, nor = egg(az, el)
    return slab(p, nor, poly(n, ru, rv), **kw)

body = [
    hull([egg(az + (45 if i % 2 else 0), el)[0] for i, (el, n) in enumerate(((60, 4), (14, 6), (-32, 6), (-75, 3)))
          for az in [k * 360 / n for k in range(n)]], "stone_dark"),                                  # under-body
    # the face and the core's socket: one dark block with a flat front
    hull([(sx * 0.255, FACE_Y, 0.94) for sx in (-1, 1)] + [(sx * 0.13, FACE_Y, 0.54) for sx in (-1, 1)]
         + [(sx * 0.2, -0.1, sz) for sx in (-1, 1) for sz in (0.54, 0.94)], "stone_dark"),
    boulder((0, 0.04, 1.1), (0.25, 0.26, 0.105), "stone_light", (5, 0, 20), RINGS_PLATE, sq=0.8, jit=0.06),   # crown
    plate(180, 44, 0.19, 0.16, 6),                                                                    # back, top
    plate(180, -2, 0.17, 0.16, 5),                                                                    # back, middle
]
BROW = [(-0.175, -0.08), (0.19, 0.0), (0.215, 0.085), (0.02, 0.105), (-0.175, 0.05)]     # the left lobe: its inner end is the low one
MUZZLE = [(0.035, 0.07), (0.2, 0.085), (0.215, -0.03), (0.13, -0.085), (0.075, -0.03)]   # under the left eye, beside the core's top
JAW = [(-0.075, 0.06), (0.1, 0.11), (0.14, -0.02), (0.02, -0.1), (-0.09, -0.06)]
body += mirror(lambda s: [
    slab((s * 0.172, -0.3, 0.975), (s * 0.18, -0.78, 0.6), [(s * x, y) for x, y in BROW], sink=0.08, stand=0.075, inset=0.8, tilt=2),   # brow lobe
    slab((s * 0.335, -0.2, 0.775), (s * 0.8, -0.6, 0.05), poly(5, 0.125, 0.15), stand=0.055),          # cheek
    slab((s * 0.0, FACE_Y, 0.74), (s * 0.12, -1, 0.08), [(s * x, y) for x, y in MUZZLE], sink=0.03, stand=0.035, inset=0.8, tilt=2),
    slab((s * 0.215, -0.275, 0.585), (s * 0.5, -0.8, -0.3), [(s * x, y) for x, y in JAW], sink=0.06, stand=0.05, inset=0.7, tilt=3),   # jaw plate, beside the core
    plate(s * 62, 46, 0.15, 0.15, 5),                                                                 # temple
    plate(s * 124, 40, 0.16, 0.16, 5),
    plate(s * 120, -4, 0.16, 0.16, 5),                                                                # flank
    plate(s * 88, -38, 0.14, 0.14, 5),
    plate(s * 150, -42, 0.15, 0.14, 5),                                                               # lower back
])
# the glow: two angry eye slits on the dark face, and a seam on each side running from the core out between the plates
EYE = [(0.05, 0.825), (0.215, 0.86), (0.24, 0.915), (0.06, 0.875)]
body += [decal(EYE, FACE_Y - 0.004), decal([(-x, z) for x, z in reversed(EYE)], FACE_Y - 0.004)]
body += mirror(lambda s: [
    seam([(s * 0.095, 0, 0.625), (s * 0.19, 0, 0.6), (s * 0.27, 0, 0.67), (s * 0.4, 0, 0.66)]),
])
body_o = part("body", CORE, body, rig, glow="glow_body")

# core: the elongated diamond (an octahedron stretched in Z), its back half sunk in the socket
def core_mesh(bm):
    w, d, h = 0.085, 0.06, 0.115
    c = Vector(CORE)
    top, bot = bm.verts.new(c + Vector((0, 0, h))), bm.verts.new(c - Vector((0, 0, h * 1.1)))
    mid = [bm.verts.new(c + Vector(p)) for p in ((w, 0, 0.01), (0, -d, 0.01), (-w, 0, 0.01), (0, d, 0.01))]
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((mid[i], mid[j], top))
        bm.faces.new((mid[j], mid[i], bot))
part("core", CORE, [custom(core_mesh, "core")], body_o)

# ---------------------------------------------------------------- fists
# Floating, no arms. Built for the left side (+X) and mirrored: one heavy block for the palm and the back of the
# hand, three finger blocks under its front lip, a thumb across the lower front. The knuckles face forward and
# FIST_YAW out. The wrist band (the glow node) is a short six-sided drum on the inner side; the pivot is its centre.
FIST_C = Vector((0.505, -0.1, 0.54))
FIST_YAW = 14
WRIST = (0.375, -0.085, 0.54)
FIST_SEED = 11

def fist_pieces():
    c = FIST_C
    P = [
        boulder(c + Vector((0.0, 0.03, 0.0)), (0.142, 0.135, 0.135), "stone_light", (0, 0, 0), RINGS_PLATE, sq=0.8, jit=0.05),   # palm and back of the hand
        slab(c + Vector((0.005, 0.0, 0.115)), (0.1, -0.25, 1), poly(5, 0.115, 0.12), sink=0.05, stand=0.035, inset=0.72, tilt=3),   # knuckle plate
        slab(c + Vector((-0.03, -0.085, -0.085)), (-0.2, -0.75, -0.6), [(-0.095, -0.04), (0.08, -0.045), (0.09, 0.03), (-0.085, 0.04)],
             sink=0.05, stand=0.04, inset=0.75, tilt=3),                                                                 # thumb, across the lower front
    ]
    for x, k in ((-0.082, 0.92), (0.0, 1.0), (0.082, 0.9)):                                                              # fingers
        P.append(slab(c + Vector((x, -0.085 + 0.012 * abs(x) / 0.082, 0.02)), (x * 2.5, -1, 0.12),
                      [(-0.04, -0.066 * k), (0.04, -0.066 * k), (0.038, 0.066 * k), (-0.038, 0.066 * k)],
                      sink=0.06, stand=0.04 * k, inset=0.84, tilt=4))
    return P

def band():
    r, x0, x1 = 0.1, WRIST[0] - 0.022, WRIST[0] + 0.05
    return hull([(x, WRIST[1] + r * math.cos(i * math.tau / 6), WRIST[2] + r * math.sin(i * math.tau / 6))
                 for x in (x0, x1) for i in range(6)], "glow")

for side, s in (("L", 1), ("R", -1)):
    main, R = R, random.Random(FIST_SEED)       # both fists are the same stones, mirrored
    yaw = Matrix.Translation(FIST_C) @ Matrix.Rotation(math.radians(FIST_YAW), 4, "Z") @ Matrix.Translation(-FIST_C)
    mx = Matrix.Scale(s, 4, (1, 0, 0)) @ yaw
    pv = mx @ Vector(WRIST)
    part(f"fist_{side}", pv, [moved(p, mx) for p in fist_pieces() + [band()]], rig, glow=f"glow_fist_{side}")
    R = main

# ---------------------------------------------------------------- funnel: three corkscrew ribbons and a tip
# Each ribbon is nearly one full turn; at frame 0 each one starts where the one above ends. The Titan's ribbons are
# thin bands round a separate inner cone. Here a ribbon is solid instead: the band (its outer face) plus a lid and
# an underside that run to the axis; the underside is a shallow cone that dips into the ring below. So nobody sees
# through the funnel, the shadowed undersides read as the dark gaps between the bands, and a ring costs 4
# triangles a segment instead of 8. Both ends taper to a point, like the Titan's.
FUNNEL_Z = 0.36
funnel = empty("funnel", (0, 0, FUNNEL_Z), rig)
ARC = 335

def ribbon(z0, z1, r0, r1, height, slope, deep, n):
    def fn(bm):
        top, low = [], []
        for k in range(n + 1):
            t = k / n
            a = -math.radians(ARC) * t                          # going down the turn
            e = max(0.22, min(1.0, t / 0.1, (1 - t) / 0.1))   # both ends taper to a wedge
            r = r0 + (r1 - r0) * t
            z = z0 + (z1 - z0) * t
            rb = r - slope * (0.3 + 0.7 * e)
            top.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
            low.append(bm.verts.new((rb * math.cos(a), rb * math.sin(a), z - height * e)))
        hub_t, hub_b = bm.verts.new((0, 0, (z0 + z1) / 2)), bm.verts.new((0, 0, (z0 + z1) / 2 - height - deep))
        for k in range(n):
            bm.faces.new((top[k], top[k + 1], hub_t))                      # lid
            bm.faces.new((top[k + 1], top[k], low[k], low[k + 1]))         # the band
            bm.faces.new((low[k + 1], low[k], hub_b))                      # underside
        bm.faces.new((hub_t, hub_b, low[0], top[0]))                       # the two ends of the turn
        bm.faces.new((hub_b, hub_t, top[n], low[n]))
    return fn

#        top edge z from, to, radius from, to, band height, slope (how far its bottom edge is in), how far the
#        underside's point is below the band, segments
RING_SPEC = [
    (0.4, 0.35, 0.335, 0.305, 0.085, 0.03, 0.09, 9),
    (0.26, 0.22, 0.245, 0.215, 0.075, 0.025, 0.08, 8),
    (0.15, 0.125, 0.165, 0.14, 0.055, 0.02, 0.03, 7),
]
for i, (z0, z1, r0, r1, h, slope, deep, seg) in enumerate(RING_SPEC):
    o = part(f"ring_{i + 1}", (0, 0, (z0 + z1 - h) / 2), [custom(ribbon(z0, z1, r0, r1, h, slope, deep, seg), "funnel")], funnel)
    o.rotation_euler.z = math.radians(200 - ARC * i)

def spike(z_top, r, z_tip, n=5):
    def fn(bm):
        top = [bm.verts.new((r * math.cos(i * math.tau / n), r * math.sin(i * math.tau / n), z_top)) for i in range(n)]
        apex = bm.verts.new((0, 0, z_tip))
        for i in range(n):
            bm.faces.new((top[i], apex, top[(i + 1) % n]))
        bm.faces.new(tuple(top))
    return fn
part("tip", (0, 0, 0.095), [custom(spike(0.095, 0.065, 0.03), "funnel")], funnel)

# ---------------------------------------------------------------- debris: one rock on an orbit empty
ROCK_R, ROCK_Z, ROCK_A = 0.45, 0.28, -32      # orbit radius, height, start angle (degrees from +X: front left)
orbit = empty("orbit", (0, 0, ROCK_Z), rig)
p = (ROCK_R * math.cos(math.radians(ROCK_A)), ROCK_R * math.sin(math.radians(ROCK_A)), ROCK_Z)
part("rock", p, [boulder(p, (0.058, 0.046, 0.052), "debris", (25, 40, 0), rings=RINGS_PEBBLE, jit=0.15)], orbit)

# The animation clips (emerge, chase, hit, fuse, burst) are made by anim_shardling.py: run it after this file.
scene.frame_set(0)
bpy.context.view_layer.update()

def gpu_verts(me):
    """Unique (position, normal) pairs per material: what the GPU gets."""
    seen = set()
    for poly in me.polygons:
        for li in poly.loop_indices:
            l = me.loops[li]
            n = me.corner_normals[li].vector
            seen.add((poly.material_index, l.vertex_index, round(n.x, 4), round(n.y, 4), round(n.z, 4)))
    return len(seen)

tot = [0, 0, 0]
for o in sorted((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: o.name):
    t, v, pr = len(o.data.polygons), gpu_verts(o.data), len(o.data.materials)
    pts = [o.matrix_world @ w.co for w in o.data.vertices]
    lo, hi = [min(q[k] for q in pts) for k in range(3)], [max(q[k] for q in pts) for k in range(3)]
    print(f"  {o.name:12s} {t:4d} tris {v:5d} verts {pr} prims   x {lo[0]:+.2f}..{hi[0]:+.2f}  y {lo[1]:+.2f}..{hi[1]:+.2f}  z {lo[2]:+.2f}..{hi[2]:+.2f}")
    tot = [tot[0] + t, tot[1] + v, tot[2] + pr]
print(f"built {len([o for o in bpy.data.objects if o.type == 'MESH'])} meshes: {tot[0]} triangles, {tot[1]} GPU vertices, {tot[2]} primitives")
print("retopology:", STATS["raw"], "triangles as modelled;", STATS["points"], "hull points dropped,",
      STATS["hidden"], "hidden triangles removed")
