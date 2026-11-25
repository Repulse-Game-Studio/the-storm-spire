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
    "stone_dark": mat("stone_dark", "#2E384A"),
    "stone_light": mat("stone_light", "#6E82A5"),
    "funnel": mat("funnel", "#7C9AC3"),
    "debris": mat("debris", "#7789AB"),
    "core": mat("core", "#1FFDFF", 2.5),
    "seam": mat("seam", "#65FCFD", 1.8),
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

def seam(path, snap=(0, 1, 0), w=0.1, lift=0.025, step=0.3):
    """A thin glowing strip laid on the stones built so far in this part.
    Each path point is dropped onto the surface along `snap` (so only the two other coordinates matter)."""
    def fn(bm):
        tree = BVHTree.FromBMesh(bm)
        d = Vector(snap).normalized()
        pts = []
        for a, b in zip(path, path[1:]):
            a, b = Vector(a), Vector(b)
            n = max(1, round((b - a).length / step))
            pts += [a.lerp(b, k / n) for k in range(n)]
        pts.append(Vector(path[-1]))
        on = []
        for p in pts:
            hit = tree.ray_cast(p - d * 8, d)[0]
            on.append(hit if hit is not None else p)
        st = []
        for i, q in enumerate(on):
            t = (on[min(i + 1, len(on) - 1)] - on[max(i - 1, 0)])
            side = t.cross(d)
            side = side.normalized() * (w / 2) if side.length > 1e-6 else Vector((w / 2, 0, 0))
            k = 0.3 if i in (0, len(on) - 1) else 1.0
            st.append([bm.verts.new(q - side * k + d * lift), bm.verts.new(q - d * (lift + w * 0.45 * k)),
                       bm.verts.new(q + side * k + d * lift)])
        for A, B in zip(st, st[1:]):
            for j in (0, 1):
                f = bm.faces.new((A[j], A[j + 1], B[j + 1], B[j]))
                f.normal_update()
                if f.normal.dot(d) > 0:
                    f.normal_flip()
    return custom(fn, "seam", closed=False)

def part(name, pivot, pieces, parent=None, scale=1.0):
    """One rigid object made of pieces given in world space; its origin is `pivot`."""
    mats = []
    for _, m in pieces:
        if m not in mats:
            mats.append(m)
    bm = bmesh.new()
    for add, _ in pieces:
        add(bm, mats)
    for f in bm.faces:
        f.smooth = False
    pv = Vector(pivot)
    for v in bm.verts:
        v.co = (v.co - pv) * scale   # scale about the pivot
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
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
# Proportions follow 1-turnaround.png (about 55 px per metre, measured from the core's centre).
AXIS_Y = 1.2           # the body and the funnel axis sit this far behind the core
BODY = (0, AXIS_Y, 0.3)

root = empty("TempestTitan", (0, 0, 0))
body = empty("body", BODY, root)

# chest core: an elongated six-sided bipyramid, origin at its centre (= the model origin)
def core_mesh(bm):
    top = bm.verts.new((0, 0, 0.82))
    bot = bm.verts.new((0, 0, -0.82))
    ring = [bm.verts.new((0.58 * math.cos(a), 0.36 * math.sin(a), 0.1))
            for a in [i * math.pi / 3 for i in range(6)]]
    for i in range(6):
        a, b = ring[i], ring[(i + 1) % 6]
        bm.faces.new((a, b, top))
        bm.faces.new((b, a, bot))

# torso: a dark under-body with the big plates on top; the seams are strips laid in the gaps between plates
torso = [
    boulder((0, 1.5, 0.1), (1.5, 1.15, 1.35), "stone_dark", (0, 0, 0), sq=0.8, jit=0.03),       # under-body
    boulder((0, 1.3, -1.35), (1.1, 0.95, 0.4), "stone_dark", (0, 0, 0), sq=0.6),                # waist
    boulder((0, 2.5, 0.5), (1.3, 0.62, 1.3), "stone_light", (0, 0, 0), RINGS_BIG, sq=0.7),      # back plate
    boulder((0, 2.3, -0.8), (1.0, 0.6, 0.55), "stone_dark"),                                   # lower back
    boulder((0, 1.5, 1.3), (0.7, 0.8, 0.35), "stone_dark", (0, 0, 0)),                          # neck base
    boulder((0, 0.62, 1.05), (0.4, 0.35, 0.3), "stone_dark", (0, 0, 0), RINGS_SMALL, sq=0.7),   # socket: keystone
    boulder((0, 0.62, -1.02), (0.34, 0.4, 0.3), "stone_dark", (0, 0, 0), RINGS_SMALL, sq=0.7), # socket: under the tip
    boulder((0, 0.7, -1.5), (0.5, 0.4, 0.26), "stone_dark"),                                   # belly
]
torso += mirror(lambda s: [
    boulder((s * 1.08, 0.66, 0.6), (0.98, 0.68, 0.8), "stone_light", (0, -s * 8, s * 10), RINGS_BIG, sq=0.74, jit=0.1),  # pec
    boulder((s * 0.95, 1.5, 1.38), (0.85, 0.85, 0.42), "stone_dark", (0, s * 16, 0)),           # trapezius
    boulder((s * 0.62, 0.52, -0.5), (0.42, 0.36, 0.4), "stone_dark", (0, s * 25, 0), sq=0.7),  # socket: lower sides
    boulder((s * 1.42, 1.2, -0.55), (0.55, 0.9, 0.62), "stone_dark"),                          # flank
    boulder((s * 1.5, 2.1, 0.45), (0.75, 0.85, 1.1), "stone_dark"),                            # lat
    boulder((s * 0.68, 0.72, -1.12), (0.42, 0.45, 0.32), "stone_dark", sq=0.7),                # abs
])
torso += mirror(lambda s: [
    seam([(s * 0.55, 0, 1.3), (s * 0.9, 0, 1.2), (s * 1.3, 0, 1.5), (s * 1.8, 0, 1.25)], w=0.08),   # neck to shoulder
    seam([(s * 2.0, 0, 0.1), (s * 1.6, 0, -0.14), (s * 1.2, 0, -0.2), (s * 1.0, 0, -0.62), (s * 0.5, 0, -0.9)], w=0.08),  # under the pec
    seam([(s * 0.75, 0, 1.9), (s * 1.35, 0, 1.6), (s * 1.6, 0, 0.5), (s * 1.25, 0, -0.55), (s * 0.6, 0, -0.9)], snap=(0, -1, 0)),  # round the back plate
])
part("torso", BODY, torso, body)
part("core", (0, 0, 0), [custom(core_mesh, "core")], body)

# head: small and heavy. A crown rock on top, a thick V brow over sunken eyes, a squared jaw of upright plates.
NECK = (0, 1.2, 1.4)
HZ = -0.1   # the whole head, up/down
head = [
    boulder((0, 1.25, 2.3 + HZ), (0.66, 0.72, 0.6), "stone_dark", (0, 0, 0), sq=0.7),           # skull
    boulder((0, 1.15, 2.86 + HZ), (0.56, 0.62, 0.3), "stone_light", (8, 0, 30), sq=0.75),       # crown
    boulder((0, 1.0, 1.8 + HZ), (0.5, 0.5, 0.3), "stone_dark", (0, 0, 0), RINGS_SMALL),         # jaw mass
    cbox((0, 0.76, 2.2 + HZ), (0.62, 0.2, 0.17), "stone_dark", mode="cheap", jit=0.0),          # eye recess
]
head += mirror(lambda s: [
    boulder((s * 0.42, 0.66, 2.54 + HZ), (0.5, 0.5, 0.25), "stone_light", (-8, -s * 14, s * 8), sq=0.7),   # brow half
    cbox((s * 0.32, 0.54, 2.2 + HZ), (0.16, 0.04, 0.06), "eyes", (0, -s * 14, 0), mode="cheap", jit=0.0),
    boulder((s * 0.72, 0.95, 2.2 + HZ), (0.26, 0.42, 0.3), "stone_dark", rings=RINGS_SMALL),   # cheek
    boulder((s * 0.6, 0.9, 1.84 + HZ), (0.24, 0.36, 0.27), "stone_dark", rings=RINGS_SMALL),   # jaw corner
    chunk((s * 0.14, 0.5, 1.82 + HZ), (0.135, 0.17, 0.25), "stone_light", (5, 0, s * 4)),      # jaw plates
    chunk((s * 0.41, 0.57, 1.84 + HZ), (0.13, 0.17, 0.23), "stone_light", (5, 0, s * 24)),
])
part("head", NECK, head, body, scale=1.12)

# ---------------------------------------------------------------- fists
# One big closed fist per arm, after the FIST "Closed" panel of 3-details.png: a heavy knuckle plate on the back of
# the hand, four thick fingers curled under it (two stones each), a thumb wrapped across the front, a dark palm.
# The hand is modelled in its own frame: X across the knuckles (thumb side +), -Y the punching direction (the
# knuckles), +Z the back of the hand. fist_pose() then hangs it under the forearm.
OLD_FIST_RANDOMS = 523   # v2's fist drew this many numbers from R; skip them so every other stone stays as it was
FIST_SEED = 11
FIST_C = (3.6, -0.25, -2.2)      # centre of the left hand (the right one is mirrored)
FIST_PITCH = 30                  # knuckles point this far below straight ahead
FIST_YAW = 10                    # turns the knuckles outwards
FIST_ROLL = 50                   # rolls the back of the hand from facing out to facing up
FIST_SIZE = 1.12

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
    P = [
        boulder((0, 0.15, -0.08), (0.84, 0.74, 0.58), "stone_dark", (0, 0, 0), sq=0.6),                       # palm
        boulder((0, 0.1, 0.42), (0.98, 0.9, 0.46), "stone_light", (-10, 0, 20), RINGS_BIG, sq=0.85, jit=0.09),  # knuckle plate
    ]
    #           x, half width, how far it sticks out, size
    for x, w, out, k in ((-0.74, 0.215, -0.06, 0.9), (-0.25, 0.245, 0.03, 1.0), (0.25, 0.25, 0.05, 1.04), (0.74, 0.235, 0.0, 1.0)):
        P += [
            chunk((x, -0.66 - out, -0.1), (w, 0.34 * k, 0.36 * k), "stone_light", (j(6), j(4), j(5))),            # first joint: faces forward
            chunk((x, -0.36 - out, -0.66 * k), (w * 0.95, 0.38 * k, 0.26 * k), "stone_light", (30 + j(6), j(4), j(5))),  # second: curled under
        ]
    P += [
        chunk((0.98, -0.1, -0.34), (0.28, 0.46, 0.34), "stone_light", (0, 0, 14)),      # thumb base
        chunk((0.66, -0.84, -0.6), (0.44, 0.25, 0.29), "stone_light", (0, 10, -28)),    # thumb tip, across the fingers
    ]
    return P

def build_fist(side, s, el, parent):
    global R
    main, R = R, random.Random(FIST_SEED)
    mx = fist_pose(s)
    pieces = [boulder((s * 3.2, 0.85, -1.2), (0.84, 0.86, 0.8), "stone_light", rings=RINGS_BIG, jit=0.1)]   # forearm
    pieces += [moved(p, mx) for p in hand_pieces()]
    pieces.append(boulder((s * 3.36, 0.42, -1.66), (0.64, 0.64, 0.045), "seam", (-42, s * 10, 0), RINGS_SMALL, jit=0.0))   # wrist glow, between the two
    o = part(f"fist_{side}", el, pieces, parent)
    R = main
    for _ in range(OLD_FIST_RANDOMS):
        R.random()
    return o


# arms: shoulder > upper arm > forearm + fist. L is +X (the Titan faces -Y).
for side, s in (("L", 1), ("R", -1)):
    sh_p = (s * 1.9, 1.3, 1.0)
    sh = part(f"shoulder_{side}", sh_p, [
        boulder((s * 2.38, 1.3, 1.02), (1.25, 1.25, 0.86), "stone_light", (R.uniform(-8, 8), s * 12, R.uniform(0, 60)), RINGS_BIG, jit=0.1),  # cap
        boulder((s * 2.98, 1.25, 0.42), (0.55, 0.8, 0.5), "stone_dark", (0, s * 20, 0)),        # outer deltoid
        boulder((s * 2.55, 1.15, 0.3), (0.62, 0.68, 0.05), "seam", (0, 0, 0), RINGS_SMALL, jit=0.0),   # joint glow (a thin slab)
    ], body)
    ua_p = (s * 2.55, 1.2, 0.3)
    ua = part(f"upperarm_{side}", ua_p, [
        boulder((s * 2.66, 1.08, -0.32), (0.76, 0.82, 0.74), "stone_light"),
        boulder((s * 2.98, 1.0, -0.82), (0.42, 0.48, 0.36), "stone_dark", rings=RINGS_SMALL),    # elbow
    ], sh)
    el = (s * 2.95, 1.0, -0.78)
    build_fist(side, s, el, ua)

# funnel: six open spiral ribbons and a tip, all spinning on the axis under the body.
# Each ribbon is one turn of a corkscrew; at frame 0 each one starts where the one above ends.
funnel = empty("funnel", (0, AXIS_Y, -1.6), root)
ARC = 300

def ribbon(z0, z1, r0, r1, height, thick, n=12):
    def fn(bm):
        stations = []
        for k in range(n + 1):
            t = k / n
            a = -math.radians(ARC) * t                      # going down the turn
            e = max(0.15, min(1.0, t / 0.1, (1 - t) / 0.16))  # both ends taper to a wedge
            h, th = height * e, thick * (0.5 + 0.5 * e)
            r = r0 + (r1 - r0) * t
            z = z0 + (z1 - z0) * t
            fl = 0.13 * height                              # the band leans out: its top edge is wider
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

#        z from, z to, radius from, to, height, thickness
RING_SPEC = [
    (-1.30, -2.30, 1.70, 1.85, 0.66, 0.24),
    (-2.30, -3.30, 1.85, 1.60, 0.66, 0.24),
    (-3.30, -4.25, 1.60, 1.15, 0.62, 0.22),
    (-4.25, -5.10, 1.15, 0.78, 0.56, 0.19),
    (-5.10, -5.85, 0.78, 0.50, 0.48, 0.16),
    (-5.85, -6.50, 0.50, 0.30, 0.40, 0.13),
]
RINGS = []
for i, (z0, z1, r0, r1, h, th) in enumerate(RING_SPEC):
    p = (0, AXIS_Y, (z0 + z1) / 2)
    o = part(f"ring_{i + 1}", p, [custom(ribbon(z0, z1, r0, r1, h, th), "funnel")], funnel)
    o.rotation_euler.z = math.radians(200 - ARC * i)
    RINGS.append(o)

TIP_Z = (-6.3, -7.4)
def tip_mesh(bm):
    vs, n = [], 5
    for lvl, (z, r) in enumerate([(TIP_Z[0], 0.34), (-6.7, 0.22), (-7.05, 0.11)]):
        tw = lvl * 0.6
        vs.append([bm.verts.new((r * math.cos(tw + i * math.tau / n), AXIS_Y + r * math.sin(tw + i * math.tau / n), z)) for i in range(n)])
    apex = bm.verts.new((0, AXIS_Y, TIP_Z[1]))
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    for i in range(n):
        bm.faces.new((vs[-1][i], vs[-1][(i + 1) % n], apex))
    bm.faces.new(tuple(reversed(vs[0])))
tip = part("tip", (0, AXIS_Y, TIP_Z[0]), [custom(tip_mesh, "funnel")], funnel)

# debris: each rock rides its own orbit empty on the funnel axis
ROCKS = []
for i, (rad, z, size) in enumerate([(2.7, -3.4, 0.46), (2.9, -4.3, 0.38), (2.2, -5.2, 0.32), (2.5, -4.0, 0.28)]):
    orbit = empty(f"orbit_{i + 1}", (0, AXIS_Y, z), root)
    a = i * math.tau / 4 + 0.4
    p = (rad * math.cos(a), AXIS_Y + rad * math.sin(a), z)
    rk = part(f"rock_{i + 1}", p, [boulder(p, (size, size * 0.75, size * 0.85), "debris", (R.uniform(0, 90), R.uniform(0, 90), 0),
                                           rings=RINGS_SMALL, jit=0.15)], orbit)
    ROCKS.append((orbit, rk))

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
for i, (orbit, rk) in enumerate(ROCKS):
    spin(orbit, 2, -1 if i != 3 else -2)
    spin(rk, i % 2, 1)                                # tumble
prefs.keyframe_new_interpolation_type = "BEZIER"
scene.frame_set(0)

tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
print("built", len([o for o in bpy.data.objects if o.type == "MESH"]), "meshes,", tris, "tris")
