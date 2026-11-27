# Builds the camp fire ring (fire_ring.glb) from scratch in Blender and exports it next to this file.
#   blender -b --factory-startup --python-exit-code 1 --python build_fire_ring.py [-- preview.png]
# With a path after --, it also renders a review image there.
#
# Real size, in metres: 2.0 m across (x and z), stones 0.25 to 0.35 m tall, logs under 0.55 m. The origin is the
# centre of the floor; nothing goes below it. Blender is Z-up, the GLB is Y-up. The centre column above the logs is
# left empty: the flame model (../flame) stands there.
#
# Nodes:
#   fire_ring       root
#     stones        a ring of 11 chunky stones, moss on their tops      stone, stone_dark, moss
#     ash           packed ash and dirt inside the ring, a few coals    ash, char, ember
#     logs          4 charred split logs leaning into a tepee           char, char_split, ember
import bpy, bmesh, json, math, os, random, struct, sys
from mathutils import Vector, Matrix, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.join(HERE, "fire_ring.glb")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = ARGS[0] if ARGS else None
BUDGET = {"triangles": 900}
rnd = random.Random(11)

# ---- sizes (metres) ----
DIAMETER = 2.0                   # the stones are fitted to exactly this in x and in y
STONES = 11
STONE_RC = 0.84                  # radius of the circle the stones sit on
STONE_H = (0.25, 0.35)
STONE_SIDES = 6
ASH_R, ASH_RIM_Z, ASH_MID_Z = 0.80, 0.012, 0.045   # a low dome, just above the ground so it does not z-fight
LOGS = 4
LOG_R = 0.085                    # radius of the round the logs were split from
LOG_TOP = 0.55                   # nothing in `logs` may reach above this

bpy.ops.wm.read_factory_settings(use_empty=True)

# ---- materials: flat colours, rough, no metal, like the Fantasy pack's palette ----
def mat(name, rgb, rough=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = 0.0
    return m

MATS = {
    "stone": mat("stone", (0.270, 0.305, 0.300)),
    "stone_dark": mat("stone_dark", (0.165, 0.195, 0.200)),
    "moss": mat("moss", (0.200, 0.330, 0.115)),
    "ash": mat("ash", (0.105, 0.090, 0.075)),
    "char": mat("char", (0.030, 0.027, 0.026), 0.9),
    "char_split": mat("char_split", (0.085, 0.070, 0.060)),
    "ember": mat("ember", (0.420, 0.130, 0.030), 0.9),
}

def obj(name, bm, mats, parent=None):
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(MATS[m])
    for p in me.polygons:
        p.use_smooth = False
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    return o

def face(bm, verts, mi):
    f = bm.faces.new(verts)
    f.material_index = mi
    return f

# ---- build ----
root = bpy.data.objects.new("fire_ring", None)
bpy.context.scene.collection.objects.link(root)

# stones: each is a six-sided lump of four rings (foot, belly, shoulder, crown) with a capped top. The crown and
# some shoulder faces are moss. Open underneath: they sit on the ground.
bm = bmesh.new()
step = 2 * math.pi / STONES
for k in range(STONES):
    a = k * step + rnd.uniform(-0.05, 0.05)
    h = rnd.uniform(*STONE_H)
    half_t = STONE_RC * step / 2 * rnd.uniform(0.98, 1.12)     # along the ring; a touch of overlap closes the gaps
    half_r = rnd.uniform(0.135, 0.165)                          # across the ring
    rc = STONE_RC + 0.16 - half_r                               # keep the outer faces near the 1.0 m circle
    radial, tangent = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    spin = rnd.uniform(0, 2 * math.pi)
    tilt = Matrix.Rotation(rnd.uniform(-0.10, 0.10), 4, tangent) @ Matrix.Rotation(rnd.uniform(-0.12, 0.12), 4, radial)
    body = 1 if k % 3 == 1 else 0
    rings = []
    for z, s in ((0.0, 0.96), (0.42, 1.10), (0.84, 0.90), (1.0, 0.58)):
        ring = []
        for i in range(STONE_SIDES):
            t = spin + i * 2 * math.pi / STONE_SIDES + rnd.uniform(-0.16, 0.16)
            j = s * rnd.uniform(0.90, 1.08)
            p = radial * (half_r * j * math.cos(t)) + tangent * (half_t * j * math.sin(t))
            p.z = h * z + (rnd.uniform(-0.022, 0.022) if z > 0 else 0)
            p = tilt @ p
            p.z = max(p.z, 0.0)
            ring.append(bm.verts.new(p + radial * rc))
        rings.append(ring)
    for r in range(3):
        for i in range(STONE_SIDES):
            j = (i + 1) % STONE_SIDES
            mossy = r == 2 and rnd.random() < 0.55
            face(bm, (rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]), 2 if mossy else body)
    top = bm.verts.new(sum((v.co for v in rings[3]), Vector()) / STONE_SIDES + Vector((0, 0, 0.018)))
    for i in range(STONE_SIDES):
        face(bm, (rings[3][i], rings[3][(i + 1) % STONE_SIDES], top), 2)
# fit the footprint to DIAMETER in both axes
xs, ys = [v.co.x for v in bm.verts], [v.co.y for v in bm.verts]
sx, sy = DIAMETER / (max(xs) - min(xs)), DIAMETER / (max(ys) - min(ys))
for v in bm.verts:
    v.co.x = (v.co.x - (max(xs) + min(xs)) / 2) * sx
    v.co.y = (v.co.y - (max(ys) + min(ys)) / 2) * sy
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
stones = obj("stones", bm, ["stone", "stone_dark", "moss"], root)

# ash: a low dome of packed ash under the fire, reaching under the stones, and a few coals lying on it
bm = bmesh.new()
SEG = 12
mid = bm.verts.new((0, 0, ASH_MID_Z))
inner = [bm.verts.new((0.42 * math.cos(i * 2 * math.pi / SEG), 0.42 * math.sin(i * 2 * math.pi / SEG),
                       ASH_MID_Z - 0.012 + rnd.uniform(-0.006, 0.006))) for i in range(SEG)]
outer = [bm.verts.new((ASH_R * math.cos((i + 0.5) * 2 * math.pi / SEG), ASH_R * math.sin((i + 0.5) * 2 * math.pi / SEG),
                       ASH_RIM_Z)) for i in range(SEG)]
for i in range(SEG):
    j = (i + 1) % SEG
    face(bm, (mid, inner[i], inner[j]), 0)
    face(bm, (inner[i], outer[i], inner[j]), 0)
    face(bm, (inner[j], outer[i], outer[j]), 0)
for k in range(5):                                             # coals: small four-sided lumps
    a, r = k * 2.4 + 0.6, rnd.uniform(0.40, 0.58)
    c = Vector((r * math.cos(a), r * math.sin(a), 0.02))
    s = rnd.uniform(0.045, 0.07)
    spin = rnd.uniform(0, 6.28)
    base = [bm.verts.new(c + Vector((s * math.cos(spin + i * math.pi / 2), s * math.sin(spin + i * math.pi / 2), 0))) for i in range(4)]
    tip = bm.verts.new(c + Vector((rnd.uniform(-0.015, 0.015), rnd.uniform(-0.015, 0.015), s * 1.1)))
    for i in range(4):
        face(bm, (base[i], base[(i + 1) % 4], tip), 2 if (k % 2 == 0 and i == 0) else 1)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
for f in bm.faces:                                             # the dome must face up
    if f.material_index == 0 and f.normal.z < 0:
        f.normal_flip()
ash = obj("ash", bm, ["ash", "char", "ember"], root)

# logs: quarter-split lengths leaning together. Cross-section: the heart corner, then four points along the bark.
bm = bmesh.new()
def log(p0, p1, r, roll):
    axis = (p1 - p0).normalized()
    side = axis.cross(Vector((0, 0, 1))).normalized()
    up = side.cross(axis)
    q = Quaternion(axis, roll)
    side, up = q @ side, q @ up
    pts = [Vector((0, 0))] + [Vector((r * math.cos(t), r * math.sin(t))) for t in (math.radians(d) for d in (-8, 28, 64, 100))]
    cen = sum(pts, Vector((0, 0))) / len(pts)
    pts = [p - cen for p in pts]
    n = len(pts)
    at = lambda base, p, s=1.0: base + side * (p.x * s) + up * (p.y * s)
    a = [bm.verts.new(at(p0, p, 1.08)) for p in pts]
    b = [bm.verts.new(at(p1, p, 0.86)) for p in pts]
    for i in range(n):
        j = (i + 1) % n
        split = i == 0 or j == 0                               # the two faces that meet at the heart corner
        face(bm, (a[i], a[j], b[j], b[i]), 1 if split else 0)
    for ring, base, s in ((a, p0, 1.08), (b, p1, 0.86)):       # ends: a charred rim round a dull ember core
        core = [bm.verts.new(at(base, p, s * 0.5)) for p in pts]
        for i in range(n):
            j = (i + 1) % n
            face(bm, (ring[i], ring[j], core[j], core[i]), 0)
        face(bm, core, 2)

for k in range(LOGS):
    a = math.radians((18, 112, 205, 292)[k])
    foot = Vector((0.37 * math.cos(a), 0.37 * math.sin(a), 0.075))
    # the heads cross just past the centre, each a little to one side, so they stack like a tepee
    head = Vector((-0.07 * math.cos(a) - 0.05 * math.sin(a), -0.07 * math.sin(a) + 0.05 * math.cos(a), 0.40 + 0.022 * k))
    log(foot, head, LOG_R * rnd.uniform(0.95, 1.1), rnd.uniform(0, 6.28))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
logs = obj("logs", bm, ["char", "char_split", "ember"], root)

PARTS = (stones, ash, logs)

# ---- checks ----
tris = 0
for o in PARTS:
    o.data.calc_loop_triangles()
    tris += len(o.data.loop_triangles)
    zmin = min(v.co.z for v in o.data.vertices)
    if zmin < -1e-6:
        raise RuntimeError(f"build_fire_ring: {o.name} goes below the floor ({zmin:.3f})")
ztop = max(v.co.z for v in logs.data.vertices)
if ztop > LOG_TOP:
    raise RuntimeError(f"build_fire_ring: the logs reach {ztop:.3f}, over {LOG_TOP}")
print(f"build_fire_ring: {tris} triangles, logs top {ztop:.3f} m")
if tris > BUDGET["triangles"]:
    raise RuntimeError(f"build_fire_ring: {tris} triangles is over the budget of {BUDGET['triangles']}")

# ---- export ----
for o in bpy.data.objects:
    o.select_set(o in (root, *PARTS))
bpy.context.view_layer.objects.active = root
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_apply=True, export_animations=False,
                          export_yup=True, export_cameras=False, export_lights=False, export_extras=False,
                          export_texcoords=False, export_tangents=False)
print(f"build_fire_ring: wrote {GLB} ({os.path.getsize(GLB) / 1024:.1f} KB)")

# ---- read the GLB back: triangles, nodes, bounds (Y-up metres), materials ----
def inspect_glb(path):
    data = open(path, "rb").read()
    n = struct.unpack("<I", data[12:16])[0]
    g = json.loads(data[20:20 + n])
    nodes = g["nodes"]
    def local(nd):
        if "matrix" in nd:
            return Matrix([nd["matrix"][i::4] for i in range(4)])
        t, r, s = nd.get("translation", (0, 0, 0)), nd.get("rotation", (0, 0, 0, 1)), nd.get("scale", (1, 1, 1))
        return Matrix.LocRotScale(Vector(t), Quaternion((r[3], r[0], r[1], r[2])), Vector(s))
    lo, hi, tri, names = Vector((1e9,) * 3), Vector((-1e9,) * 3), 0, []
    def walk(i, m, depth):
        nonlocal tri
        nd = nodes[i]
        m = m @ local(nd)
        names.append("  " * depth + nd.get("name", "?"))
        if "mesh" in nd:
            for p in g["meshes"][nd["mesh"]]["primitives"]:
                acc = g["accessors"][p["attributes"]["POSITION"]]
                tri += g["accessors"][p["indices"]]["count"] // 3
                for x in (acc["min"][0], acc["max"][0]):
                    for y in (acc["min"][1], acc["max"][1]):
                        for z in (acc["min"][2], acc["max"][2]):
                            w = m @ Vector((x, y, z))
                            for c in range(3):
                                lo[c], hi[c] = min(lo[c], w[c]), max(hi[c], w[c])
        for c in nd.get("children", []):
            walk(c, m, depth + 1)
    for i in g["scenes"][g.get("scene", 0)]["nodes"]:
        walk(i, Matrix.Identity(4), 0)
    return g, tri, names, lo, hi

g, gtri, names, lo, hi = inspect_glb(GLB)
print(f"build_fire_ring: GLB check: {gtri} triangles")
print("build_fire_ring: GLB nodes:\n" + "\n".join("    " + s for s in names))
print(f"build_fire_ring: GLB bounds (Y-up, m): min ({lo.x:.3f}, {lo.y:.3f}, {lo.z:.3f})  max ({hi.x:.3f}, {hi.y:.3f}, {hi.z:.3f})")
print("build_fire_ring: GLB materials: " + ", ".join(m["name"] for m in g["materials"]))
if gtri != tris or lo.y < -1e-4 or abs((hi.x - lo.x) - DIAMETER) > 1e-3 or abs((hi.z - lo.z) - DIAMETER) > 1e-3:
    raise RuntimeError("build_fire_ring: the exported GLB does not match the build")
if names[0] != "fire_ring" or sorted(s.strip() for s in names[1:]) != ["ash", "logs", "stones"]:
    raise RuntimeError(f"build_fire_ring: unexpected nodes {names}")

# ---- review render: 3/4 view, warm late-afternoon sun, mossy ground ----
if PREVIEW:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 96
    scene.cycles.device = "CPU"
    scene.render.resolution_x, scene.render.resolution_y = 1000, 800
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("w"); world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.56, 0.80, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    scene.world = world
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
    ground = bpy.data.materials.new("ground"); ground.use_nodes = True
    ground.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.115, 0.185, 0.065, 1)
    ground.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1.0
    bpy.context.object.data.materials.append(ground)
    sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 3.6; sun.color = (1.0, 0.80, 0.58); sun.angle = math.radians(3)
    so = bpy.data.objects.new("sun", sun); scene.collection.objects.link(so)
    so.rotation_euler = (math.radians(62), 0, math.radians(-55))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    cam.location = (2.05, -2.75, 1.75)
    cam.rotation_euler = (Vector((0, 0, 0.12)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print(f"build_fire_ring: rendered {PREVIEW}")
