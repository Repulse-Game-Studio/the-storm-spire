# Builds the camp's banner pillar (banner_pillar.glb) from scratch in Blender and exports it next to this file.
#   blender -b --factory-startup --python-exit-code 1 --python build_banner_pillar.py [-- preview.png [back]]
# With a path after --, it also renders a review image there ("back" renders the other side of the banner).
#
# Real size, in metres: a 3.2 m stone post, 0.64 m wide (base 0.84, cap 0.80), with a wooden arm sticking 1.1 m out
# of its front face and a 0.8 x 1.6 m red banner hanging under the arm. The origin is the centre of the base on the
# ground; nothing goes below it. Blender is Z-up, the GLB is Y-up: the arm points to Blender +Y, which is glTF -Z.
# The banner hangs in the plane of the arm, so its two faces look to +X and -X (like a shop sign on a bracket).
#
# The Decentraland client culls back faces on every material, so the banner is a thin closed solid (2.4 cm) and the
# emblem is modelled once on each side.
#
# Nodes:
#   banner_pillar   root
#     pillar        the stone post, moss on the base, the ledges and the cap     stone, moss
#     arm           the beam through the post, its end knob, a brace and a peg   wood
#     banner        the cloth, its sleeve over the arm, gold trim, leaf emblem   banner_red, banner_gold
import bpy, bmesh, json, math, os, random, struct, sys
from mathutils import Vector, Matrix, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.join(HERE, "banner_pillar.glb")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = ARGS[0] if ARGS else None
BACK = len(ARGS) > 1 and ARGS[1] == "back"
BUDGET = {"triangles": 900}
rnd = random.Random(7)

# ---- sizes (metres) ----
HEIGHT = 3.2
SHAFT_HW = 0.32                  # half width of the shaft
ARM_Z = 2.70                     # centre line of the arm
ARM_T = 0.13                     # the arm is a square beam this thick
ARM_BACK, ARM_TIP = -0.47, 1.42  # the arm in y: a stub behind the post, 1.1 m out of the front face
BAN_Y0, BAN_W, BAN_L = 0.53, 0.80, 1.60
BAN_T = 0.024                    # cloth thickness: a closed solid, both sides drawn
NOTCH = 0.34                     # how far the swallowtail cut reaches up
EMBLEM_OFF = 0.008               # the emblem floats this far off the cloth

bpy.ops.wm.read_factory_settings(use_empty=True)

# ---- materials: flat colours, rough, no metal. Colours are given as sRGB hex; Blender and glTF store them linear ----
def lin(hexcol):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(ch(int(hexcol[i:i + 2], 16)) for i in (1, 3, 5))

def mat(name, hexcol, rough=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lin(hexcol), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = 0.0
    m.use_backface_culling = True
    return m

HEX = {"stone": "#8f9396", "moss": "#6f8f3a", "wood": "#7a4a26", "banner_red": "#cf3d2b", "banner_gold": "#f0d58a"}
MATS = {k: mat(k, v, 0.95 if k in ("stone", "moss") else 0.88) for k, v in HEX.items()}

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

root = bpy.data.objects.new("banner_pillar", None)
bpy.context.scene.collection.objects.link(root)

# ---- pillar: a stack of chamfered-square rings (8 verts each). Three courses of slightly different width and twist,
# a plinth below, a flared cap above. Ledges, some slopes and the cap top are moss. ----
bm = bmesh.new()
def ring(z, hw, ch, twist=0.0, jit=0.010):
    pts = []
    for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
        a = Vector((sx * hw, sy * (hw - ch), 0))
        b = Vector((sx * (hw - ch), sy * hw, 0))
        pts += [a, b] if sx * sy > 0 else [b, a]
    rot = Matrix.Rotation(twist, 3, "Z")
    out = []
    for p in pts:
        p = rot @ p
        p.x += rnd.uniform(-jit, jit)
        p.y += rnd.uniform(-jit, jit)
        out.append(bm.verts.new((p.x, p.y, z)))
    return out

t1, t2, t3 = math.radians(2.5), math.radians(-3.0), math.radians(1.5)
# (z, half width, chamfer, twist, moss chance for the band BELOW this ring)
RINGS = [
    (0.00, 0.42, 0.07, 0, 0),
    (0.26, 0.42, 0.07, 0, 0.0),
    (0.36, SHAFT_HW + 0.01, 0.06, t1, 0.75),          # plinth slope
    (1.22, SHAFT_HW + 0.005, 0.06, t1, 0.0),          # course 1
    (1.22, SHAFT_HW - 0.02, 0.05, t2, 0.6),           # ledge
    (2.12, SHAFT_HW - 0.02, 0.05, t2, 0.0),           # course 2
    (2.12, SHAFT_HW, 0.06, t3, 0.0),                  # underside of the step out
    (2.90, SHAFT_HW - 0.01, 0.06, t3, 0.0),           # course 3
    (2.98, 0.40, 0.07, 0, 0.0),                       # flare
    (3.10, 0.40, 0.07, 0, 0.0),                       # cap
    (HEIGHT, 0.24, 0.05, 0, 0.5),                     # cap slope
]
rings = [ring(z, hw, ch, tw, 0.0 if z == 0 else 0.010) for z, hw, ch, tw, _ in RINGS]
for r in range(len(rings) - 1):
    for i in range(8):
        j = (i + 1) % 8
        face(bm, (rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]), 1 if rnd.random() < RINGS[r + 1][4] else 0)
face(bm, rings[-1], 1)                                 # mossy top
bottom = face(bm, rings[0][::-1], 0)                   # closes the solid so the normals can be worked out
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
bmesh.ops.delete(bm, geom=[bottom], context="FACES")   # never seen: it sits on the ground

# moss clumps hugging the plinth: six-sided lumps, open underneath
def clump(cx, cy, r, h):
    c = Vector((cx, cy, 0))
    spin = rnd.uniform(0, 6.28)
    foot = [bm.verts.new(c + Vector((r * rnd.uniform(0.85, 1.1) * math.cos(spin + i * math.pi / 3),
                                     r * rnd.uniform(0.85, 1.1) * math.sin(spin + i * math.pi / 3), 0))) for i in range(6)]
    mid = [bm.verts.new(c + Vector((r * 0.62 * math.cos(spin + 0.3 + i * math.pi / 3),
                                    r * 0.62 * math.sin(spin + 0.3 + i * math.pi / 3), h * rnd.uniform(0.6, 0.8)))) for i in range(6)]
    top = bm.verts.new(c + Vector((rnd.uniform(-0.02, 0.02), rnd.uniform(-0.02, 0.02), h)))
    made = []
    for i in range(6):
        j = (i + 1) % 6
        made.append(face(bm, (foot[i], foot[j], mid[j], mid[i]), 1))
        made.append(face(bm, (mid[i], mid[j], top), 1))
    for f in made:                                     # convex and open: point every face away from the middle
        f.normal_update()
        if f.normal.dot(f.calc_center_median() - (c + Vector((0, 0, h * 0.3)))) < 0:
            f.normal_flip()
for cx, cy, r, h in ((0.40, -0.36, 0.15, 0.20), (-0.41, 0.30, 0.13, 0.16), (-0.30, -0.42, 0.11, 0.12), (0.36, 0.40, 0.12, 0.13)):
    clump(cx, cy, r, h)
pillar = obj("pillar", bm, ["stone", "moss"], root)

# ---- arm: a square beam through the post, a thicker end knob, a brace under it at the post, a peg behind ----
bm = bmesh.new()
def box(p0, p1, w, h, mi=0):
    """A box from p0 to p1, w wide (sideways) and h deep (across the other axis)."""
    axis = (p1 - p0).normalized()
    side = Vector((1, 0, 0)) if abs(axis.x) < 0.9 else Vector((0, 1, 0))
    side = (side - axis * side.dot(axis)).normalized()
    up = axis.cross(side)
    a = [bm.verts.new(p0 + side * (sx * w / 2) + up * (sz * h / 2)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    b = [bm.verts.new(p1 + side * (sx * w / 2) + up * (sz * h / 2)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        j = (i + 1) % 4
        face(bm, (a[i], a[j], b[j], b[i]), mi)
    face(bm, a[::-1], mi)
    face(bm, b, mi)

box(Vector((0, ARM_BACK, ARM_Z)), Vector((0, ARM_TIP - 0.09, ARM_Z)), ARM_T, ARM_T)
box(Vector((0, ARM_TIP - 0.09, ARM_Z)), Vector((0, ARM_TIP, ARM_Z)), ARM_T + 0.06, ARM_T + 0.06)          # end knob
box(Vector((0, SHAFT_HW - 0.06, ARM_Z - 0.40)), Vector((0, BAN_Y0 - 0.02, ARM_Z - 0.04)), 0.09, 0.09)     # brace
box(Vector((0, ARM_BACK + 0.07, ARM_Z - 0.14)), Vector((0, ARM_BACK + 0.07, ARM_Z + 0.15)), 0.05, 0.05)   # peg
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
arm = obj("arm", bm, ["wood"], root)

# ---- banner: a thin closed solid hanging under the arm. Columns across its width (u), rows down its length (d).
# Gold trim on both side strips, the top band and the swallowtail band; a slight sway and twist toward the tips. ----
bm = bmesh.new()
BAN_TOP = ARM_Z - ARM_T / 2
US = (0.0, 0.09, 0.5, 0.91, 1.0)
DS = (0.0, 0.09, 0.42, 0.78, 1.10)                     # straight rows; two more follow the swallowtail cut
def sway(u, d):
    k = d / BAN_L
    return 0.055 * math.sin(k * math.pi * 1.15) * k + (u - 0.5) * 0.10 * k * k
def notch(u):
    return NOTCH * (1 - abs(2 * u - 1))
def row_d(r, u):
    if r < len(DS):
        return DS[r]
    return BAN_L - notch(u) - (0.10 if r == len(DS) else 0.0)
ROWS = len(DS) + 2
def cloth_x(u, d):
    """x of the cloth's mid surface inside the straight rows: the same straight-line blend the faces make."""
    for r in range(len(DS) - 1):
        if DS[r] <= d <= DS[r + 1]:
            k = (d - DS[r]) / (DS[r + 1] - DS[r])
            return sway(u, DS[r]) * (1 - k) + sway(u, DS[r + 1]) * k
    raise ValueError(d)

grid = {}
for s in (1, -1):                                      # the +X face and the -X face
    for r in range(ROWS):
        for c, u in enumerate(US):
            d = row_d(r, u)
            grid[s, r, c] = bm.verts.new((sway(u, d) + s * BAN_T / 2, BAN_Y0 + u * BAN_W, BAN_TOP - d))
for s in (1, -1):
    for r in range(ROWS - 1):
        for c in range(len(US) - 1):
            gold = c in (0, len(US) - 2) or r in (0, ROWS - 2)
            face(bm, (grid[s, r, c], grid[s, r, c + 1], grid[s, r + 1, c + 1], grid[s, r + 1, c]), 1 if gold else 0)
for r in range(ROWS - 1):                              # the two long edges
    for c in (0, len(US) - 1):
        face(bm, (grid[1, r, c], grid[1, r + 1, c], grid[-1, r + 1, c], grid[-1, r, c]), 1)
for c in range(len(US) - 1):                           # top and swallowtail edges
    for r in (0, ROWS - 1):
        face(bm, (grid[1, r, c], grid[1, r, c + 1], grid[-1, r, c + 1], grid[-1, r, c]), 1)
# the sleeve: the cloth wrapped over the arm
box(Vector((0, BAN_Y0 + 0.01, ARM_Z)), Vector((0, BAN_Y0 + BAN_W - 0.01, ARM_Z)), ARM_T + 0.035, ARM_T + 0.035, 0)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])

# emblem: a sprig (stem, three pairs of leaves, a top leaf) on each side, in the upper middle of the red field.
# Drawn in (y, d) and laid on the cloth; each copy faces outward only, the cloth is behind it.
def emblem_quads():
    quads = [[(-0.016, 0.92), (0.016, 0.92), (0.011, 0.42), (-0.011, 0.42)]]      # stem
    def leaf(b, tip, w):
        b, tip = Vector(b), Vector(tip)
        m = b + (tip - b) * 0.42
        n = Vector((-(tip - b).y, (tip - b).x)).normalized() * w
        quads.append([tuple(b), tuple(m + n), tuple(tip), tuple(m - n)])
    for d0, reach, w in ((0.82, 0.21, 0.050), (0.68, 0.19, 0.047), (0.54, 0.155, 0.042)):
        for sgn in (1, -1):
            leaf((sgn * 0.008, d0), (sgn * reach, d0 - 0.20), w)
    leaf((0, 0.46), (0, 0.21), 0.050)
    return quads
YC = BAN_Y0 + BAN_W / 2
for s in (1, -1):
    for q in emblem_quads():
        vs = []
        for y, d in q:
            u = (y + BAN_W / 2) / BAN_W
            vs.append(bm.verts.new((cloth_x(u, d) + s * (BAN_T / 2 + EMBLEM_OFF), YC + y, BAN_TOP - d)))
        f = face(bm, vs, 1)
        f.normal_update()
        if f.normal.x * s < 0:
            f.normal_flip()
banner = obj("banner", bm, ["banner_red", "banner_gold"], root)

PARTS = (pillar, arm, banner)

# ---- checks ----
tris = 0
for o in PARTS:
    o.data.calc_loop_triangles()
    tris += len(o.data.loop_triangles)
    zmin = min(v.co.z for v in o.data.vertices)
    if zmin < -1e-6:
        raise RuntimeError(f"build_banner_pillar: {o.name} goes below the floor ({zmin:.3f})")
print(f"build_banner_pillar: {tris} triangles")
if tris > BUDGET["triangles"]:
    raise RuntimeError(f"build_banner_pillar: {tris} triangles is over the budget of {BUDGET['triangles']}")

# ---- export ----
for o in bpy.data.objects:
    o.select_set(o in (root, *PARTS))
bpy.context.view_layer.objects.active = root
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_apply=True, export_animations=False,
                          export_yup=True, export_cameras=False, export_lights=False, export_extras=False,
                          export_texcoords=False, export_tangents=False)
print(f"build_banner_pillar: wrote {GLB} ({os.path.getsize(GLB) / 1024:.1f} KB)")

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
    lo, hi, tri, names, per = Vector((1e9,) * 3), Vector((-1e9,) * 3), 0, [], {}
    def walk(i, m, depth):
        nonlocal tri
        nd = nodes[i]
        m = m @ local(nd)
        names.append("  " * depth + nd.get("name", "?"))
        if "mesh" in nd:
            nlo, nhi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
            for p in g["meshes"][nd["mesh"]]["primitives"]:
                acc = g["accessors"][p["attributes"]["POSITION"]]
                tri += g["accessors"][p["indices"]]["count"] // 3
                for x in (acc["min"][0], acc["max"][0]):
                    for y in (acc["min"][1], acc["max"][1]):
                        for z in (acc["min"][2], acc["max"][2]):
                            w = m @ Vector((x, y, z))
                            for c in range(3):
                                nlo[c], nhi[c] = min(nlo[c], w[c]), max(nhi[c], w[c])
            per[nd.get("name", "?")] = (nlo, nhi)
            for c in range(3):
                lo[c], hi[c] = min(lo[c], nlo[c]), max(hi[c], nhi[c])
        for c in nd.get("children", []):
            walk(c, m, depth + 1)
    for i in g["scenes"][g.get("scene", 0)]["nodes"]:
        walk(i, Matrix.Identity(4), 0)
    return g, tri, names, lo, hi, per

g, gtri, names, lo, hi, per = inspect_glb(GLB)
blo, bhi = per["banner"]
bz = (blo.z + bhi.z) / 2
print(f"build_banner_pillar: GLB check: {gtri} triangles")
print("build_banner_pillar: GLB nodes:\n" + "\n".join("    " + s for s in names))
print(f"build_banner_pillar: GLB bounds (Y-up, m): min ({lo.x:.3f}, {lo.y:.3f}, {lo.z:.3f})  max ({hi.x:.3f}, {hi.y:.3f}, {hi.z:.3f})")
print(f"build_banner_pillar: GLB banner centre z {bz:.3f}")
print("build_banner_pillar: GLB materials: " + ", ".join(m["name"] for m in g["materials"]))
if gtri != tris or abs(lo.y) > 1e-4 or abs(hi.y - HEIGHT) > 1e-3:
    raise RuntimeError("build_banner_pillar: the exported GLB does not match the build")
if bz > -0.5:
    raise RuntimeError(f"build_banner_pillar: the banner must hang toward glTF -Z, its centre is at z {bz:.3f}")
if names[0] != "banner_pillar" or sorted(s.strip() for s in names[1:]) != ["arm", "banner", "pillar"]:
    raise RuntimeError(f"build_banner_pillar: unexpected nodes {names}")
if g.get("animations") or g.get("cameras") or g.get("images"):
    raise RuntimeError("build_banner_pillar: the GLB carries animations, cameras or images")

# ---- review render: front three-quarter view on light grey, warm afternoon sun ----
if PREVIEW:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 96
    scene.cycles.device = "CPU"
    scene.render.resolution_x, scene.render.resolution_y = 800, 1000
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("w"); world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.62, 0.63, 0.65, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    scene.world = world
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
    ground = bpy.data.materials.new("ground"); ground.use_nodes = True
    ground.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.60, 0.61, 0.63, 1)
    ground.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1.0
    bpy.context.object.data.materials.append(ground)
    side = -1 if BACK else 1
    sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 3.2; sun.color = (1.0, 0.86, 0.68); sun.angle = math.radians(3)
    so = bpy.data.objects.new("sun", sun); scene.collection.objects.link(so)
    so.rotation_euler = (Vector((0, 0, 0)) - Vector((side * 3.0, 1.2, 3.2))).to_track_quat("-Z", "Y").to_euler()
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 50
    scene.collection.objects.link(cam)
    cam.location = (side * 6.6, 4.2, 2.6)
    cam.rotation_euler = (Vector((0, 0.45, 1.62)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print(f"build_banner_pillar: rendered {PREVIEW}")
