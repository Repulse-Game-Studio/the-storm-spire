# Builds the updraft vent (vent.glb) from scratch in Blender and exports it next to this file.
#   blender -b --factory-startup --python-exit-code 1 --python build_vent.py [-- preview.png]
# With a path after --, it also renders a review image there. Then `npm run models -- vent` in the repo root.
#
# Unit size: radius 1 at the collar's outer edge (the game scales it by the vent radius, 1.5 m). The origin is the
# centre of the floor; nothing goes below it (the pad's top would hide it). Blender is Z-up, the GLB is Y-up.
#
# Nodes (the game recolours `glow` with GltfNodeModifiers when the vent turns on; at rest it shows the baked dim
# teal, which is the "off" look):
#   vent            root
#     collar        a ring of 12 broken stone blocks             stone, stone_dark
#     grate         bronze grate: hub, 8 spokes, outer band       metal
#     glow          the throat under the grate and the inlay on the collar's lip   glow
import bpy, bmesh, math, os, random, sys
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.join(HERE, "vent.glb")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = ARGS[0] if ARGS else None
BUDGET = {"triangles": 650}
rnd = random.Random(7)

# ---- sizes (unit radius) ----
R_OUT, R_IN = 1.0, 0.76          # collar
COLLAR_H = 0.22
BLOCKS, GAP = 12, 0.035          # blocks round the ring, gap between them (radians)
GRATE_R, GRATE_Y = 0.74, 0.07    # grate outer band radius, top height
BAND_W, SPOKES = 0.07, 8
HUB_R = 0.14
THROAT_Y = 0.012
LIP_R0, LIP_R1, LIP_Y = 0.70, 0.765, 0.055   # glowing inlay ring inside the collar

bpy.ops.wm.read_factory_settings(use_empty=True)

# ---- materials: the night palette of tools/models.recipes.mjs ----
def mat(name, rgb, rough=0.9, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    return m

MATS = {
    "stone": mat("stone", (0.27, 0.32, 0.40)),
    "stone_dark": mat("stone_dark", (0.17, 0.20, 0.26), 0.95),
    "metal": mat("metal", (0.24, 0.21, 0.17), 0.55, 0.7),
    "glow": mat("glow", (0.10, 0.32, 0.27), 0.4, 0.0, (0.10, 0.36, 0.28), 0.7),
}

def obj(name, bm, mats, parent=None):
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

def ring_points(r, a0, a1, n):
    return [(r * math.cos(a0 + (a1 - a0) * i / n), r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]

def prism(bm, outline, z0, z1, mi=0, top_tilt=None):
    """Extrude a convex-ish outline (list of (x, y)) from z0 to z1; top_tilt: function (x, y) -> dz."""
    lo = [bm.verts.new((x, y, z0)) for x, y in outline]
    hi = [bm.verts.new((x, y, z1 + (top_tilt(x, y) if top_tilt else 0))) for x, y in outline]
    n = len(outline)
    f = bm.faces.new(hi); f.material_index = mi
    for i in range(n):
        j = (i + 1) % n
        f = bm.faces.new((lo[i], lo[j], hi[j], hi[i])); f.material_index = mi
    # no bottom face: it sits on the pad

def annulus(bm, r0, r1, z0, z1, segs, mi=0, a0=0.0, a1=2 * math.pi):
    full = abs(a1 - a0 - 2 * math.pi) < 1e-6
    n = segs if full else segs + 1
    pts = [(math.cos(a0 + (a1 - a0) * i / segs), math.sin(a0 + (a1 - a0) * i / segs)) for i in range(n)]
    ring = lambda r, z: [bm.verts.new((r * c, r * s, z)) for c, s in pts]
    ib, ob, it, ot = ring(r0, z0), ring(r1, z0), ring(r0, z1), ring(r1, z1)
    m = segs if full else segs
    for i in range(m):
        j = (i + 1) % n
        for quad in ((it[i], ot[i], ot[j], it[j]), (ob[i], ob[j], ot[j], ot[i]), (ib[j], ib[i], it[i], it[j])):
            f = bm.faces.new(quad); f.material_index = mi

# ---- build ----
root = bpy.data.objects.new("vent", None)
bpy.context.scene.collection.objects.link(root)

# collar: 12 blocks, each a 3-step arc with jittered heights and a chamfered top; two are broken lower
bm = bmesh.new()
step = 2 * math.pi / BLOCKS
broken = {3, 8}
for k in range(BLOCKS):
    a0, a1 = k * step + GAP / 2, (k + 1) * step - GAP / 2
    h = COLLAR_H * (0.45 if k in broken else rnd.uniform(0.85, 1.1))
    ro = R_OUT * rnd.uniform(0.97, 1.0)
    ri = R_IN * rnd.uniform(0.99, 1.02)
    outline = ring_points(ro, a0, a1, 3) + list(reversed(ring_points(ri, a0, a1, 3)))
    tilt_a = rnd.uniform(-0.02, 0.02)
    # the top slopes down a little towards the outside, like worn masonry
    prism(bm, outline, 0.0, h, 1 if k % 3 == 1 else 0,
          lambda x, y, ta=tilt_a: -0.035 * (math.hypot(x, y) - R_IN) / (R_OUT - R_IN) + ta)
collar = obj("collar", bm, ["stone", "stone_dark"], root)

# grate: an outer band, a hub and 8 spokes, all bronze
bm = bmesh.new()
annulus(bm, GRATE_R - BAND_W, GRATE_R, 0.03, GRATE_Y, 16, 0)
annulus(bm, HUB_R * 0.45, HUB_R, 0.03, GRATE_Y + 0.015, 8, 0)
for i in range(SPOKES):
    a = i * 2 * math.pi / SPOKES + math.pi / SPOKES
    d, n = Vector((math.cos(a), math.sin(a))), Vector((-math.sin(a), math.cos(a)))
    w = 0.028
    r0, r1 = HUB_R - 0.01, GRATE_R - BAND_W + 0.01
    # spokes twist like a fan's vanes: the leading edge sits higher
    pts = [d * r0 - n * w, d * r1 - n * w * 1.6, d * r1 + n * w * 1.6, d * r0 + n * w]
    lo = [bm.verts.new((p.x, p.y, 0.025)) for p in pts]
    hi = [bm.verts.new((p.x, p.y, GRATE_Y - (0.02 if j in (0, 1) else 0))) for j, p in enumerate(pts)]
    bm.faces.new(hi)
    for j in range(4):
        q = (j + 1) % 4
        bm.faces.new((lo[j], lo[q], hi[q], hi[j]))
grate = obj("grate", bm, ["metal"], root)

# glow: the throat disc (seen through the grate) and a thin inlay ring on the collar's inner lip
bm = bmesh.new()
c = bm.verts.new((0, 0, THROAT_Y))
rim = [bm.verts.new((GRATE_R * math.cos(i * math.pi / 12), GRATE_R * math.sin(i * math.pi / 12), THROAT_Y)) for i in range(24)]
for i in range(24):
    bm.faces.new((c, rim[i], rim[(i + 1) % 24]))
annulus(bm, LIP_R0, LIP_R1, THROAT_Y, LIP_Y, 16, 0)
glow = obj("glow", bm, ["glow"], root)

# ---- checks ----
tris = 0
for o in (collar, grate, glow):
    o.data.calc_loop_triangles()
    tris += len(o.data.loop_triangles)
    zmin = min(v.co.z for v in o.data.vertices)
    if zmin < -1e-6:
        raise RuntimeError(f"build_vent: {o.name} goes below the floor ({zmin:.3f})")
print(f"build_vent: {tris} triangles")
if tris > BUDGET["triangles"]:
    raise RuntimeError(f"build_vent: {tris} triangles is over the budget of {BUDGET['triangles']}")

# ---- export ----
for o in bpy.data.objects:
    o.select_set(o in (root, collar, grate, glow))
bpy.context.view_layer.objects.active = root
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_apply=True, export_animations=False,
                          export_yup=True, export_cameras=False, export_lights=False, export_extras=False,
                          export_texcoords=False, export_tangents=False)
print(f"build_vent: wrote {GLB} ({os.path.getsize(GLB) / 1024:.1f} KB)")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "vent.blend"))

# ---- review render ----
if PREVIEW:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 64
    scene.cycles.device = "CPU"
    scene.render.resolution_x = scene.render.resolution_y = 800
    world = bpy.data.worlds.new("w"); world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.02, 0.025, 0.04, 1)
    scene.world = world
    # a pad of stone to stand it on
    bpy.ops.mesh.primitive_plane_add(size=5, location=(0, 0, 0))
    bpy.context.object.data.materials.append(MATS["stone_dark"])
    for name, loc, energy in (("key", (2.5, -3, 4), 400), ("rim", (-3, 2.5, 2), 150)):
        l = bpy.data.lights.new(name, "POINT"); l.energy = energy
        lo = bpy.data.objects.new(name, l); lo.location = loc; scene.collection.objects.link(lo)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    cam.location = (0, -2.6, 2.1)
    cam.rotation_euler = (Vector((0, 0, 0.05)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print(f"build_vent: rendered {PREVIEW}")
