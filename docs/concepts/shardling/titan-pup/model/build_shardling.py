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

def seam(path, snap=(0, 1, 0), w=0.03, lift=0.004, step=0.02, out=0.25):
    """A thin glowing strip over the stones built so far in this part: one flat quad between each two path points.
    Each path point is dropped onto the surface along `snap` (so only its two other coordinates matter), then every
    run is pushed out until it clears the stones under it, so the line never dips into a gap between two plates
    and stays one clean unbroken line. It is far wider for its size than the Titan's seams: it has to read from
    15 m away. The strip faces the viewer in front, turned `out` towards the side it runs to."""
    def fn(bm):
        tree = BVHTree.FromBMesh(bm)
        d = Vector(snap).normalized()
        def depth(p):
            loc = tree.ray_cast(Vector(p) - d * 8, d)[0]
            return None if loc is None else (loc - Vector(p)).dot(d)
        pts = [Vector(p) for p in path]
        dep = [depth(p) for p in pts]
        dep = [x if x is not None else next(y for y in dep if y is not None) for x in dep]
        for _ in range(4):
            for i in range(len(pts) - 1):
                n = max(2, round((pts[i + 1] - pts[i]).length / step))
                for k in range(n + 1):
                    q = pts[i].lerp(pts[i + 1], k / n)
                    here = depth(q)
                    over = dep[i] + (dep[i + 1] - dep[i]) * k / n - (here if here is not None else 99)
                    if over > 0:                      # the stone is in front of the line here: bring the run forward
                        dep[i] -= over
                        dep[i + 1] -= over
        on = [p + d * (x - lift) for p, x in zip(pts, dep)]
        side_x = 1 if on[-1].x >= on[0].x else -1
        face = (Vector((side_x * out, 0, 0)) - d).normalized()
        st = []
        for i, q in enumerate(on):
            t = (on[min(i + 1, len(on) - 1)] - on[max(i - 1, 0)]).normalized()
            side = t.cross(face).normalized() * (w / 2)
            k = 0.3 if i in (0, len(on) - 1) else 1.15          # pointed ends, full width at the bends
            st.append([bm.verts.new(q - side * k), bm.verts.new(q + side * k)])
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
# Sizes are measured from 1-turnaround.png (272.5 px per metre, the ground line = the funnel tip), row by row on the
# silhouette: the body is 0.90 m wide at 0.78 to 0.86 m up and 0.64 m deep, its top is at 1.20 and its underside
# at about 0.49; the fists are 0.25 m boulders at x +-0.48, 0.54 up; the funnel is a stepped cone, 0.56 m across
# under the body, 0.34 m at ring 2, 0.18 m at ring 3, with a point that ends on the ground line.
root = empty("Shardling", (0, 0, 0))
RIG_Z = 0.67                                 # the rig's pivot: on the funnel axis at the core's height. Leaning about it
rig = empty("rig", (0, 0, RIG_Z), root)      # keeps the body over the origin (the funnel trails behind), so the game's
                                             # hit centre stays on the core

CORE = (0, -0.35, 0.67)                      # the core's centre: also the body's pivot (CONTRACT.md)
FACE_Y = -0.325                              # the flat dark face the eyes sit on

# ---------------------------------------------------------------- body: head and torso in one round lump
# A dark egg carrying chunky plates, like the Titan's torso but in one piece. The plates are the cells of a Voronoi
# diagram of hand-placed points on the egg, so they tile it with thin even gaps (pass 1 scattered loose slabs, which
# left the body boxy and full of holes). A plate is a slab: one big flat face and chamfered sides (a flat facet with
# many corners is cheap on the GPU). The face is hand-made: two brow lobes that jut out over a flat dark face, and
# muzzle and jaw plates that leave a socket for the core.
EGG_C = Vector((0, -0.01, 0.80))
EGG_R = (0.425, 0.32, 0.375, 0.315)          # half width, half depth, height above the centre, depth below it

def egg(d, k=1.0):
    """The point of the body's surface in direction d (from the egg's centre), and the way it faces there."""
    d = Vector(d).normalized()
    rz = EGG_R[2] if d.z >= 0 else EGG_R[3]
    p = EGG_C + Vector((EGG_R[0] * d.x, EGG_R[1] * d.y, rz * d.z)) * k
    return p, Vector((d.x / EGG_R[0], d.y / EGG_R[1], d.z / rz)).normalized()

def aim(az, el):
    """A direction. az: degrees from the front towards its left; el: up."""
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))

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

def voronoi(dirs):
    """The Voronoi cells of unit vectors on the sphere: per vector, its cell's corners (unit vectors, in order).
    The corners are the face normals of the convex hull of the vectors."""
    tb = bmesh.new()
    vs = [tb.verts.new(d) for d in dirs]
    bmesh.ops.convex_hull(tb, input=vs)
    tb.normal_update()
    cells = []
    for v in vs:
        d = v.co.normalized()
        u = d.orthogonal().normalized()
        w = d.cross(u)
        cs = []
        for f in v.link_faces:
            n = f.normal if f.normal.dot(f.calc_center_median()) > 0 else -f.normal
            cs.append((math.atan2(n.dot(w), n.dot(u)), n.normalized()))
        cells.append([n for _, n in sorted(cs, key=lambda x: x[0])])
    tb.free()
    return cells

def fewer(pts, most, short):
    """Drop corners of an outline until it has at most `most` and no side shorter than `short`: always the corner
    whose loss changes the outline least."""
    pts = list(pts)
    while len(pts) > 3:
        n = len(pts)
        cost = [((pts[i] - pts[i - 1]).cross(pts[(i + 1) % n] - pts[i])).length for i in range(n)]
        sides = [(pts[i] - pts[i - 1]).length for i in range(n)]
        if n <= most and min(sides) >= short:
            break
        if n > most:
            k = min(range(n), key=lambda i: cost[i])
        else:
            i = min(range(n), key=lambda i: sides[i])
            k = i if cost[i] < cost[i - 1] else (i - 1) % n
        pts.pop(k)
    return pts

GAP = globals().get("GAP", 0.02)             # how far a plate's face edge is pulled in from its cell (a share of the cell)
SPREAD = globals().get("SPREAD", 0.35)       # a plate's back edge reaches this far past its cell, and
SINK = globals().get("SINK", 0.9)           # lies on the egg scaled by this: inside the under-body

def cell_plate(d, corners, stand=0.03, inset=0.72, most=5, tilt=4.0, on=None, sink=None, spread=None):
    """The plate of one cell (direction d, corner directions) of a round stone; on(direction, scale) is the stone's
    surface, the egg by default. The plate's flat face is a chord of the stone (the cell pulled in to `inset`,
    `stand` proud), so the plates together stay as round as the stone; its sides slope down to the cell's edge
    and go on into the stone, so two neighbours meet in a narrow V with the dark under-body at the bottom."""
    on, sink, spread = on or egg, SINK if sink is None else sink, SPREAD if spread is None else spread
    d = Vector(d).normalized()
    corners = fewer([Vector(c).lerp(d, GAP).normalized() for c in corners], most, 0.16)
    _, n = on(d)
    n = (n + Vector([R.uniform(-1, 1) for _ in range(3)]) * math.tan(math.radians(tilt))).normalized()
    ring = [on(c.lerp(d, 1 - inset))[0] for c in corners]
    h = sum(q.dot(n) for q in ring) / len(ring) + stand
    face = [q + n * (h - q.dot(n)) for q in ring]                          # flat: every corner on one plane
    base = [on(c.lerp(d, -spread), sink)[0] for c in corners]
    add, m = _hull(base + face, "stone_light", planar=3.0)
    add.base = base
    return add, m

#  az, el (degrees), what: a number = a plate standing that proud of the egg; "face" = hand-made below; None = bare
#  (the underside, which sits in the funnel's top ring)
CELLS = [
    (2, 58, 0.03), (165, 82, 0.03),                                       # forehead, crown
    (64, 40, 0.025), (-62, 38, 0.03), (130, 32, 0.03), (-120, 46, 0.02), (172, 50, 0.025),       # the dome
    (26, 24, "face"), (-26, 24, "face"),                                  # under the brow lobes
    (0, 2, "face"), (30, -10, "face"), (-30, -10, "face"),                # the face
    (68, 2, 0.04), (-67, 0, 0.035), (114, -6, 0.03), (-122, 6, 0.04), (184, 6, 0.035),           # the belt: cheeks, flanks, back
    (40, -40, "face"), (-40, -40, "face"), (0, -58, 0.02),                # under the jaw plates; the chin
    (94, -42, 0.03), (-90, -38, 0.03), (150, -36, 0.035), (-142, -44, 0.03), (188, -42, 0.025),  # lower flanks and back
    (0, -90, 0.012),                                                      # the underside (it sits in ring 1's dish)
]
_dirs = [aim(az, el) for az, el, _ in CELLS]
body = [
    hull([egg(aim(az + (45 if i % 2 else 0), el), 0.975)[0] for i, (el, n) in enumerate(((60, 4), (16, 6), (-28, 6), (-72, 4)))
          for az in [k * 360 / n for k in range(n)]], "stone_dark"),                                  # under-body
    # the face and the core's socket: one dark block with a flat front
    hull([(sx * 0.255, FACE_Y, 0.94) for sx in (-1, 1)] + [(sx * 0.13, FACE_Y, 0.575) for sx in (-1, 1)]
         + [(sx * 0.2, -0.1, sz) for sx in (-1, 1) for sz in (0.63, 0.94)], "stone_dark"),
]
body += [cell_plate(d, cs, stand=what) for d, cs, (_, _, what) in zip(_dirs, voronoi(_dirs), CELLS) if isinstance(what, float)]
BROW = [(-0.175, -0.08), (0.19, 0.0), (0.215, 0.075), (0.02, 0.085), (-0.175, 0.04)]     # the left lobe: its inner end is the low one
MUZZLE = [(0.035, 0.07), (0.2, 0.085), (0.215, -0.03), (0.13, -0.085), (0.075, -0.03)]   # under the left eye, beside the core's top
JAW = [(-0.1, 0.065), (0.1, 0.11), (0.14, -0.02), (0.02, -0.09), (-0.15, -0.06)]
body += mirror(lambda s: [
    slab((s * 0.172, -0.272, 0.975), (s * 0.18, -0.78, 0.6), [(s * x, y) for x, y in BROW], sink=0.08, stand=0.05, inset=0.8, tilt=2),   # brow lobe
    slab((s * 0.0, FACE_Y, 0.74), (s * 0.12, -1, 0.08), [(s * x, y) for x, y in MUZZLE], sink=0.03, stand=0.035, inset=0.8, tilt=2),
    slab((s * 0.215, -0.275, 0.585), (s * 0.5, -0.8, -0.3), [(s * x, y) for x, y in JAW], sink=0.06, stand=0.05, inset=0.7, tilt=3),   # jaw plate, beside the core
])
# the glow: two angry eye slits on the dark face, and a seam on each side running from the core out between the plates
EYE = [(0.05, 0.825), (0.215, 0.86), (0.24, 0.915), (0.06, 0.875)]
body += [decal(EYE, FACE_Y - 0.004), decal([(-x, z) for x, z in reversed(EYE)], FACE_Y - 0.004)]
body += mirror(lambda s: [
    seam([(s * 0.095, 0, 0.63), (s * 0.2, 0, 0.585), (s * 0.275, 0, 0.665), (s * 0.315, 0, 0.69)]),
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
# Floating, no arms: a rounded boulder held upright (thumb up), so the curled fingers are three bars stacked on its
# front, fanned round it; a knuckle plate on the back of the hand (the outer side) and a thumb on top. Built for the
# left side (+X) and mirrored. The knuckles face forward and FIST_YAW out. The wrist band (the glow node) is a short
# six-sided drum on the inner side; the pivot is its centre.
FIST_C = Vector((0.485, -0.04, 0.54))
FIST_R = (0.122, 0.12, 0.128)
FIST_YAW = 14
WRIST = (0.36, -0.03, 0.54)
FIST_SEED = 11
RINGS_FIST = ((90, 1), (48, 5), (8, 6), (-30, 6), (-68, 4))

def fist_on(d, k=1.0):
    d = Vector(d).normalized()
    return (FIST_C + Vector((FIST_R[0] * d.x, FIST_R[1] * d.y, FIST_R[2] * d.z)) * k,
            Vector((d.x / FIST_R[0], d.y / FIST_R[1], d.z / FIST_R[2])).normalized())

def fist_pieces():
    """A round boulder with three low plates that follow its curve: the curled fingers (the big square one in
    front), the knuckles above them and the thumb on the inner side."""
    cell = lambda d, cs, **kw: cell_plate(aim(*d), [aim(*c) for c in cs], on=fist_on, sink=0.6, spread=0.0, tilt=2, **kw)
    return [
        boulder(FIST_C, FIST_R, "stone_light", (0, 0, 0), RINGS_FIST, sq=0.95, jit=0.04),
        cell((8, -20), [(-36, 12), (-34, -52), (10, -64), (56, -50), (58, 12)], stand=0.02, inset=0.8),       # fingers
        cell((10, 44), [(-40, 20), (60, 20), (72, 62), (-50, 66)], stand=0.018, inset=0.8, most=4),            # knuckles
        cell((-52, -14), [(-38, 14), (-38, -44), (-76, -40), (-78, 16)], stand=0.02, inset=0.78, most=4),     # thumb
    ]

def band():
    r, x0, x1 = 0.09, WRIST[0] - 0.014, WRIST[0] + 0.016
    def fn(bm):
        a = [bm.verts.new((x0, WRIST[1] + r * math.cos(i * math.tau / 6), WRIST[2] + r * math.sin(i * math.tau / 6))) for i in range(6)]
        b = [bm.verts.new((x1, v.co.y, v.co.z)) for v in a]
        for i in range(6):
            bm.faces.new((a[i], a[(i + 1) % 6], b[(i + 1) % 6], b[i]))
        bm.faces.new(a)                                                    # the end towards the body; the other is in the fist
    add, m = custom(fn, "glow")
    add.overlay = True
    return add, m

for side, s in (("L", 1), ("R", -1)):
    main, R = R, random.Random(FIST_SEED)       # both fists are the same stones, mirrored
    yaw = Matrix.Translation(FIST_C) @ Matrix.Rotation(math.radians(FIST_YAW), 4, "Z") @ Matrix.Translation(-FIST_C)
    mx = Matrix.Scale(s, 4, (1, 0, 0)) @ yaw
    pv = mx @ Vector(WRIST)
    part(f"fist_{side}", pv, [moved(p, mx) for p in fist_pieces() + [band()]], rig, glow=f"glow_fist_{side}")
    R = main

# ---------------------------------------------------------------- funnel: three corkscrew ribbons and a tip
# A stepped cone, as in the turnaround: three flat ribbons, each nearly one full turn, each starting at frame 0 where
# the one above ends, each overlapping the next. The Titan's ribbons are thin bands round a separate inner cone.
# Here a ribbon is solid instead: the band (its outer face, leaning in like the cone) plus a lid and an underside
# that run to the axis. The underside is a steep cone that dips into the ring below: it reads as the darker inner
# cone between the bands, nobody sees through the funnel, and a ring costs 4 triangles a segment instead of 8.
# Ring 1's lid is a dish: the body's underside sits in it, so body and funnel read as one creature.
FUNNEL_Z = 0.52
funnel = empty("funnel", (0, 0, FUNNEL_Z), rig)
ARC = 345

def ribbon(z0, z1, r0, r1, height, slope, dish, deep, n):
    def fn(bm):
        top, low = [], []
        for k in range(n + 1):
            t = k / n
            a = -math.radians(ARC) * t                          # going down the turn
            e = max(0.5, min(1.0, t / 0.1, (1 - t) / 0.1))   # both ends taper to a wedge
            r = r0 + (r1 - r0) * t
            z = z0 + (z1 - z0) * t
            rb = r - slope * e
            top.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
            low.append(bm.verts.new((rb * math.cos(a), rb * math.sin(a), z - height * e)))
        hub_t, hub_b = bm.verts.new((0, 0, (z0 + z1) / 2 - dish)), bm.verts.new((0, 0, (z0 + z1) / 2 - height - deep))
        for k in range(n):
            bm.faces.new((top[k], top[k + 1], hub_t))                      # lid
            bm.faces.new((top[k + 1], top[k], low[k], low[k + 1]))         # the band
            bm.faces.new((low[k + 1], low[k], hub_b))                      # underside
        bm.faces.new((hub_t, hub_b, low[0], top[0]))                       # the two ends of the turn
        bm.faces.new((hub_b, hub_t, top[n], low[n]))
    return fn

#        top edge z from, to, radius from, to, band height, slope (how far its bottom edge is in), dish (how far the
#        lid's middle is below its edge), how far the underside's point is below the band, segments
RING_SPEC = [
    (0.535, 0.475, 0.315, 0.29, 0.085, 0.05, 0.14, 0.2, 9),
    (0.385, 0.315, 0.205, 0.18, 0.07, 0.04, 0.0, 0.15, 8),
    (0.245, 0.185, 0.128, 0.105, 0.058, 0.03, 0.0, 0.07, 7),
]
for i, (z0, z1, r0, r1, h, slope, dish, deep, seg) in enumerate(RING_SPEC):
    o = part(f"ring_{i + 1}", (0, 0, (z0 + z1 - h) / 2), [custom(ribbon(z0, z1, r0, r1, h, slope, dish, deep, seg), "funnel")], funnel)
    o.rotation_euler.z = math.radians(200 - ARC * i)

def spike(z_top, r, z_tip, n=5):
    def fn(bm):
        top = [bm.verts.new((r * math.cos(i * math.tau / n), r * math.sin(i * math.tau / n), z_top)) for i in range(n)]
        apex = bm.verts.new((0, 0, z_tip))
        for i in range(n):
            bm.faces.new((top[i], apex, top[(i + 1) % n]))
        bm.faces.new(tuple(top))
    return fn
part("tip", (0, 0, 0.135), [custom(spike(0.135, 0.055, 0.03), "funnel")], funnel)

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
