# Builds the Tempest Titan boss (low-poly, rigid parts) and its idle loop in Blender.
# Run it inside Blender (Text editor > Run, or the blender-mcp add-on). It clears the current scene first.
# Blender axes: Z up, the Titan faces -Y (the glTF export turns that into +Z forward, Y up).
# Origin = the centre of the chest core (the game puts the boss and its weak spot there). Metres.
# See ../MODELING.md and the concept sheets next to it.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, Euler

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
def _place(verts, c, s, rot, jit):
    T = Matrix.Translation(Vector(c)) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
    for v in verts:
        p = v.co + Vector([R.uniform(-jit, jit) for _ in range(3)])
        v.co = T @ Vector((p.x * s[0], p.y * s[1], p.z * s[2]))

def _tag(bm, verts, mi):
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mi

def rock(c, s, mat_name, rot=(0, 0, 0), jit=0.08, sub=1):
    """A faceted rock: a jittered icosphere."""
    def add(bm, mats):
        vs = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)["verts"]
        _place(vs, c, s, rot, jit)
        _tag(bm, vs, mats.index(mat_name))
    return add, mat_name

def block(c, s, mat_name, rot=(0, 0, 0), jit=0.06):
    """A chunky box (teeth, fingers, eye slits)."""
    def add(bm, mats):
        vs = bmesh.ops.create_cube(bm, size=1.0)["verts"]
        _place(vs, c, [x * 2 for x in s], rot, jit)
        _tag(bm, vs, mats.index(mat_name))
    return add, mat_name

def custom(fn, mat_name):
    def add(bm, mats):
        vs = fn(bm)
        _tag(bm, vs, mats.index(mat_name))
    return add, mat_name

def part(name, pivot, pieces, parent=None):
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
        v.co -= pv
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

# ---------------------------------------------------------------- layout numbers
AXIS_Y = 1.2           # the body and the funnel axis sit this far behind the core
BODY = (0, AXIS_Y, 0.3)

root = empty("TempestTitan", (0, 0, 0))
body = empty("body", BODY, root)

# chest core: an elongated six-sided bipyramid, origin at its centre (= the model origin)
def core_mesh(bm):
    top = bm.verts.new((0, 0, 0.82))
    bot = bm.verts.new((0, 0, -0.82))
    ring = [bm.verts.new((0.56 * math.cos(a), 0.36 * math.sin(a), 0.08))
            for a in [i * math.pi / 3 + math.pi / 2 for i in range(6)]]
    for i in range(6):
        a, b = ring[i], ring[(i + 1) % 6]
        bm.faces.new((a, b, top))
        bm.faces.new((b, a, bot))
    return [top, bot, *ring]

# torso: plates over an inner glow, so the gaps between the plates read as cyan seams
torso = [
    rock(BODY, (1.5, 0.9, 1.4), "seam", jit=0.0),                          # inner glow
    rock((-1.0, 0.6, 1.0), (1.12, 0.78, 0.85), "stone_light", (0, 8, 0), sub=2),  # pecs
    rock((1.0, 0.6, 1.0), (1.12, 0.78, 0.85), "stone_light", (0, -8, 0), sub=2),
    rock((-1.65, 1.1, 0.05), (0.72, 1.0, 1.2), "stone_dark"),                # flanks
    rock((1.65, 1.1, 0.05), (0.72, 1.0, 1.2), "stone_dark"),
    rock((0, 1.95, 0.6), (1.95, 0.8, 1.55), "stone_dark"),                   # back
    rock((-1.1, 1.35, 1.8), (0.9, 0.8, 0.5), "stone_dark"),                  # trapezius
    rock((1.1, 1.35, 1.8), (0.9, 0.8, 0.5), "stone_dark"),
    rock((0, 1.25, -1.45), (1.35, 1.0, 0.38), "stone_dark"),                 # waist
]
for x, z in [(-0.5, -0.35), (0.5, -0.35), (-0.45, -1.05), (0.45, -1.05)]:  # abs
    torso.append(rock((x, 0.55, z), (0.58, 0.55, 0.42), "stone_light"))
for i in range(6):                                                          # the core's stone socket
    a = i * math.pi / 3 + math.pi / 6
    torso.append(rock((0.82 * math.cos(a), 0.32, 0.08 + 0.95 * math.sin(a)), (0.3, 0.26, 0.3), "stone_dark", jit=0.12))
part("torso", BODY, torso, body)
part("core", (0, 0, 0), [custom(core_mesh, "core")], body)

# head: small and heavy, sunk between the shoulders
NECK = (0, 1.0, 1.9)
part("head", NECK, [
    rock((0, 1.15, 2.5), (0.86, 0.78, 0.68), "stone_dark", sub=2),
    rock((0, 0.55, 2.7), (0.9, 0.4, 0.26), "stone_light", (-10, 0, 0), jit=0.05),  # brow
    block((0, 0.58, 2.42), (0.55, 0.14, 0.12), "stone_dark", jit=0.0),               # eye recess
    block((-0.28, 0.43, 2.42), (0.17, 0.05, 0.06), "eyes", (0, 0, -14), jit=0.0),
    block((0.28, 0.43, 2.42), (0.17, 0.05, 0.06), "eyes", (0, 0, 14), jit=0.0),
    rock((-0.62, 0.8, 2.35), (0.3, 0.36, 0.36), "stone_light"),                     # cheeks
    rock((0.62, 0.8, 2.35), (0.3, 0.36, 0.36), "stone_light"),
    rock((0, 0.8, 2.05), (0.6, 0.42, 0.22), "stone_dark", jit=0.06),                # jaw
    *[block((x, 0.52, 2.08), (0.15, 0.2, 0.18), "stone_light") for x in (-0.33, 0, 0.33)],  # jaw plates
], body)

# arms: shoulder > upper arm > forearm + fist. L is +X (the Titan faces -Y).
for side, s in (("L", 1), ("R", -1)):
    sh_p = (s * 2.25, 1.1, 1.35)
    sh = part(f"shoulder_{side}", sh_p, [
        rock((s * 2.45, 1.1, 1.45), (1.35, 1.25, 1.05), "stone_light", sub=2),
        rock((s * 3.25, 1.05, 1.15), (0.7, 0.82, 0.72), "stone_light", (0, s * 20, 0)),
        rock((s * 2.5, 1.1, 0.55), (0.6, 0.6, 0.22), "seam", jit=0.0),  # joint glow
    ], body)
    ua_p = (s * 2.95, 1.0, 0.6)
    ua = part(f"upperarm_{side}", ua_p, [
        rock((s * 3.1, 0.95, -0.15), (0.75, 0.75, 0.95), "stone_dark"),
        rock((s * 3.15, 0.55, 0.05), (0.5, 0.4, 0.6), "stone_light"),
        rock((s * 3.2, 0.8, -0.98), (0.48, 0.48, 0.18), "seam", jit=0.0),  # elbow glow
    ], sh)
    el = (s * 3.2, 0.8, -1.0)
    fx = s * 3.35
    part(f"fist_{side}", el, [
        rock((s * 3.28, 0.62, -1.6), (0.8, 0.85, 0.75), "stone_light"),     # forearm
        rock((fx, 0.3, -2.4), (0.88, 0.78, 0.68), "stone_light", sub=2),    # knuckle plate
        *[block((fx + dx, -0.32, -2.62), (0.17, 0.24, 0.24), "stone_dark") for dx in (-0.5, -0.17, 0.17, 0.5)],
        block((fx - s * 0.78, 0.0, -2.35), (0.2, 0.26, 0.3), "stone_dark", (0, 0, s * 20)),  # thumb
    ], ua)

# funnel: six open spiral ribbons and a tip, all spinning on the axis under the body
funnel = empty("funnel", (0, AXIS_Y, -1.6), root)

def ribbon(zc, radius, height, thick, arc=290, n=9, pitch=0.5):
    def fn(bm):
        stations = []
        for k in range(n + 1):
            t = k / n
            a = math.radians(arc) * t
            taper = 0.35 + 0.65 * math.sin(math.pi * min(1, t * 1.15)) if t < 0.87 else 0.35
            h, th = height * taper, thick * taper
            r = radius * (1 - 0.12 * t)
            z = zc + pitch * (0.5 - t)
            ca, sa = math.cos(a), math.sin(a)
            ro, ri = r + 0.1 * height, r - th
            stations.append([
                bm.verts.new((ri * ca, AXIS_Y + ri * sa, z - h / 2)),
                bm.verts.new((ro * ca, AXIS_Y + ro * sa, z - h / 2)),
                bm.verts.new(((ro + 0.12) * ca, AXIS_Y + (ro + 0.12) * sa, z + h / 2)),
                bm.verts.new(((ri + 0.12) * ca, AXIS_Y + (ri + 0.12) * sa, z + h / 2)),
            ])
        for k in range(n):
            A, B = stations[k], stations[k + 1]
            for j in range(4):
                bm.faces.new((A[j], A[(j + 1) % 4], B[(j + 1) % 4], B[j]))
        bm.faces.new(tuple(reversed(stations[0])))
        bm.faces.new(tuple(stations[-1]))
        return [v for st in stations for v in st]
    return fn

RINGS = []
for i in range(6):
    zc = -1.75 - i * 0.72
    p = (0, AXIS_Y, zc)
    o = part(f"ring_{i + 1}", p, [custom(ribbon(zc, 1.95 - i * 0.27, 0.56 - i * 0.05, 0.36 - i * 0.035), "funnel")], funnel)
    o.rotation_euler.z = R.uniform(0, math.tau)
    o.rotation_euler.x = math.radians(R.uniform(-4, 4))
    RINGS.append(o)

def tip_mesh(bm):
    vs, n = [], 5
    for lvl, (z, r) in enumerate([(-5.75, 0.5), (-6.3, 0.3), (-6.75, 0.14)]):
        tw = lvl * 0.6
        vs.append([bm.verts.new((r * math.cos(tw + i * math.tau / n), AXIS_Y + r * math.sin(tw + i * math.tau / n), z)) for i in range(n)])
    apex = bm.verts.new((0, AXIS_Y, -7.15))
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    for i in range(n):
        bm.faces.new((vs[-1][i], vs[-1][(i + 1) % n], apex))
    bm.faces.new(tuple(reversed(vs[0])))
    return [v for l in vs for v in l] + [apex]
tip = part("tip", (0, AXIS_Y, -5.75), [custom(tip_mesh, "funnel")], funnel)

# debris: each rock rides its own orbit empty on the funnel axis
ROCKS = []
for i, (rad, z, size) in enumerate([(2.5, -2.55, 0.5), (2.8, -3.55, 0.4), (2.3, -4.45, 0.34), (3.0, -3.0, 0.3)]):
    orbit = empty(f"orbit_{i + 1}", (0, AXIS_Y, z), root)
    a = i * math.tau / 4 + 0.4
    p = (rad * math.cos(a), AXIS_Y + rad * math.sin(a), z)
    rk = part(f"rock_{i + 1}", p, [rock(p, (size, size * 0.85, size * 0.9), "debris", jit=0.25)], orbit)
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
