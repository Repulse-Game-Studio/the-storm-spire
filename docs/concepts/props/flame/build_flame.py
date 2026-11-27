# Builds the animated campfire flame (flame.glb) from scratch in Blender and exports it next to this file.
#   blender -b --factory-startup --python-exit-code 1 --python build_flame.py [-- preview.png [preview_with_ring.png]]
# With paths after --, it also renders a still of the flame alone and one of it standing in ../fire-ring/fire_ring.glb.
#
# Real size, in metres. The origin is the centre of the ring on the ground; the flame stands on the logs, from
# y 0.25 to about 1.2 at rest (the tallest tongue stretches to about 1.36 at the peak of its flicker), 0.7 m wide at
# the base. Blender is Z-up, the GLB is Y-up.
#
# Nodes (each tongue is its own node, with its origin at its foot, so that scaling it stretches it upwards):
#   flame           root
#     outer_1..3    tall orange tongues with red tips, leaning in over the middle     flame_outer, flame_tip
#     core_1..3     the yellow heart and two small yellow licks between the tongues   flame_core
#
# Animation: one clip, `burn`, 1.2 s, looping. Node scale and rotation only (no shape keys, no armature): each tongue
# pulses in height (0.8 to 1.2), breathes in width the other way, sways round its axis and nods a little, all out of
# phase with the others. Every channel is a sum of whole numbers of sine cycles over the clip, so the loop is seamless.
import bpy, bmesh, json, math, os, random, struct, sys
from mathutils import Vector, Matrix, Quaternion, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.join(HERE, "flame.glb")
RING_GLB = os.path.join(HERE, "..", "fire-ring", "fire_ring.glb")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = ARGS[0] if ARGS else None
PREVIEW_RING = ARGS[1] if len(ARGS) > 1 else None
BUDGET = {"triangles": 400}
rnd = random.Random(5)

FOOT = 0.25                      # height of the tongues' feet: the top of the log stack's crossing
CLIP, FPS, FRAMES = "burn", 30, 36          # 36 frames at 30 fps = 1.2 s; frame 36 equals frame 0

# name, angle round the centre (degrees), distance from the centre, height, belly radius, sides, lean (in/out, sideways), twist
TONGUES = (
    ("outer_1", 90, 0.185, 0.95, 0.165, 6, (-0.19, 0.05), 0.9),
    ("outer_2", 215, 0.195, 0.80, 0.155, 6, (-0.15, -0.06), -0.8),
    ("outer_3", 330, 0.195, 0.68, 0.150, 6, (-0.12, 0.07), 0.7),
    ("core_1", 0, 0.0, 0.60, 0.215, 6, (0.03, 0.02), 0.6),
    ("core_2", 152, 0.235, 0.40, 0.105, 5, (0.05, 0.03), -0.5),
    ("core_3", 272, 0.240, 0.34, 0.100, 5, (0.05, -0.03), 0.5),
)
# profile of a tongue: (height fraction, radius fraction). A point at the foot, a fat belly low down, a long taper.
OUTER_PROFILE = ((0.10, 0.70), (0.30, 1.00), (0.56, 0.64), (0.80, 0.30))
CORE_PROFILE = ((0.12, 0.72), (0.36, 1.00), (0.70, 0.46))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 0, FRAMES

# ---- materials: emissive, the emissive colour equal to the base colour, so they read as unlit and glow ----
def mat(name, rgb, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = 1.0
    b.inputs["Metallic"].default_value = 0.0
    b.inputs["Emission Color"].default_value = (*rgb, 1)
    b.inputs["Emission Strength"].default_value = strength
    return m

STRENGTH = {"flame_outer": 1.6, "flame_tip": 1.4, "flame_core": 2.0}  # in the Explorer, 3-4 washed the orange out to white
MATS = {
    "flame_outer": mat("flame_outer", (1.00, 0.30, 0.03), STRENGTH["flame_outer"]),
    # keep the largest channel at 1: the exporter normalises the emissive colour and folds the rest into the strength
    "flame_tip": mat("flame_tip", (1.00, 0.10, 0.02), STRENGTH["flame_tip"]),
    "flame_core": mat("flame_core", (1.00, 0.74, 0.20), STRENGTH["flame_core"]),
}

root = bpy.data.objects.new("flame", None)
scene.collection.objects.link(root)

def tongue(name, angle, dist, height, radius, sides, lean, twist):
    """A closed, pointed teardrop standing on its own origin. Mesh coordinates are local to the foot."""
    core = name.startswith("core")
    a = math.radians(angle)
    out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    profile = CORE_PROFILE if core else OUTER_PROFILE
    bend = lambda t: (out * lean[0] + side * lean[1]) * (t ** 1.7)      # the tongue curls as it rises
    bm = bmesh.new()
    foot = bm.verts.new((0, 0, 0))
    rings = []
    for t, f in profile:
        ring = []
        for i in range(sides):
            ang = a + i * 2 * math.pi / sides + twist * t
            r = radius * f * (1 + 0.13 * math.cos(3 * (ang - a)) * (1 - t)) * rnd.uniform(0.94, 1.06)
            p = Vector((r * math.cos(ang), r * math.sin(ang), height * t + rnd.uniform(-0.012, 0.012))) + bend(t)
            ring.append(bm.verts.new(p))
        rings.append(ring)
    tip = bm.verts.new(Vector((0, 0, height)) + bend(1.0))
    # outer tongues: orange below, red from the third ring up. cores: one material.
    for i in range(sides):
        j = (i + 1) % sides
        bm.faces.new((foot, rings[0][j], rings[0][i])).material_index = 0
        for k in range(len(rings) - 1):
            f = bm.faces.new((rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]))
            f.material_index = 1 if (not core and k >= 2) else 0
        bm.faces.new((rings[-1][i], rings[-1][j], tip)).material_index = 0 if core else 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in (("flame_core",) if core else ("flame_outer", "flame_tip")):
        me.materials.append(MATS[m])
    for p in me.polygons:
        p.use_smooth = False
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o.parent = root
    o.location = out * dist + Vector((0, 0, FOOT))
    o.rotation_mode = "XYZ"
    return o

PARTS = [tongue(*t) for t in TONGUES]

# ---- animation: one action, `burn`, a slot per tongue ----
def wave(u, phase, parts):
    """Sum of sines over whole cycles of the clip: parts = ((cycles, amplitude, phase offset), ...). u in 0..1."""
    return sum(amp * math.sin(2 * math.pi * (n * u + phase + off)) for n, amp, off in parts)

action = bpy.data.actions.new(CLIP)
for idx, o in enumerate(PARTS):
    ad = o.animation_data_create()
    ad.action = action
    ad.action_slot = action.slots.new(id_type="OBJECT", name=o.name)
    phase = idx * 0.37
    core = o.name.startswith("core")
    for frame in range(FRAMES + 1):
        u = (frame % FRAMES) / FRAMES                          # frame 36 is frame 0 again
        up = wave(u, phase, ((1, 0.07, 0.0), (2, 0.08, 0.31), (3, 0.06, 0.62)))
        up = max(-0.2, min(0.2, up * (0.85 if core else 1.0)))
        wide = -0.38 * up + wave(u, phase, ((2, 0.02, 0.5),))
        o.scale = (1 + wide, 1 + wide, 1 + up)
        o.rotation_euler = Euler((
            wave(u, phase, ((1, 0.045, 0.2), (3, 0.02, 0.7))),             # nod
            wave(u, phase, ((2, 0.04, 0.55), (1, 0.02, 0.1))),             # nod, the other way
            wave(u, phase, ((1, 0.16, 0.0), (2, 0.07, 0.4))),              # sway round its own axis (GLB Y)
        ), "XYZ")
        o.keyframe_insert("scale", frame=frame)
        o.keyframe_insert("rotation_euler", frame=frame)

# ---- checks ----
def bounds(frame):
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for o in PARTS:
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            for c in range(3):
                lo[c], hi[c] = min(lo[c], w[c]), max(hi[c], w[c])
    return lo, hi

tris = 0
for o in PARTS:
    o.data.calc_loop_triangles()
    tris += len(o.data.loop_triangles)
print(f"build_flame: {tris} triangles")
if tris > BUDGET["triangles"]:
    raise RuntimeError(f"build_flame: {tris} triangles is over the budget of {BUDGET['triangles']}")
alo, ahi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
for frame in range(FRAMES + 1):
    lo, hi = bounds(frame)
    for c in range(3):
        alo[c], ahi[c] = min(alo[c], lo[c]), max(ahi[c], hi[c])
if alo.z < 0:
    raise RuntimeError(f"build_flame: goes below the floor ({alo.z:.3f})")
print(f"build_flame: over the whole clip (Y-up, m): min ({alo.x:.3f}, {alo.z:.3f}, {-ahi.y:.3f})  max ({ahi.x:.3f}, {ahi.z:.3f}, {-alo.y:.3f})")
scene.frame_set(0)                                             # export from the first frame, which is the rest pose

# ---- export ----
for o in bpy.data.objects:
    o.select_set(o is root or o in PARTS)
bpy.context.view_layer.objects.active = root
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_apply=True,
                          export_yup=True, export_cameras=False, export_lights=False, export_extras=False,
                          export_texcoords=False, export_tangents=False,
                          export_animations=True, export_animation_mode="ACTIONS", export_force_sampling=True,
                          export_optimize_animation_size=False, export_frame_range=True, export_anim_slide_to_zero=True,
                          export_skins=False, export_morph=False)
print(f"build_flame: wrote {GLB} ({os.path.getsize(GLB) / 1024:.1f} KB)")

# ---- read the GLB back: triangles, nodes, bounds, materials, the clip and its loop ----
def inspect_glb(path):
    data = open(path, "rb").read()
    n = struct.unpack("<I", data[12:16])[0]
    g = json.loads(data[20:20 + n])
    blob = data[20 + n + 8:]
    nodes = g["nodes"]
    def floats(ai):
        acc = g["accessors"][ai]
        bv = g["bufferViews"][acc["bufferView"]]
        w = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[acc["type"]]
        off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        vals = struct.unpack_from(f"<{acc['count'] * w}f", blob, off)
        return [vals[i * w:(i + 1) * w] for i in range(acc["count"])]
    def local(nd):
        t, r, s = nd.get("translation", (0, 0, 0)), nd.get("rotation", (0, 0, 0, 1)), nd.get("scale", (1, 1, 1))
        return Matrix.LocRotScale(Vector(t), Quaternion((r[3], r[0], r[1], r[2])), Vector(s))
    lo, hi, names, tri = Vector((1e9,) * 3), Vector((-1e9,) * 3), [], 0
    def walk(i, m, depth):
        nonlocal tri
        nd = nodes[i]
        m = m @ local(nd)
        names.append("  " * depth + nd.get("name", "?"))
        if "mesh" in nd:
            for p in g["meshes"][nd["mesh"]]["primitives"]:
                tri += g["accessors"][p["indices"]]["count"] // 3
                for v in floats(p["attributes"]["POSITION"]):
                    w = m @ Vector(v)
                    for c in range(3):
                        lo[c], hi[c] = min(lo[c], w[c]), max(hi[c], w[c])
        for c in nd.get("children", []):
            walk(c, m, depth + 1)
    for i in g["scenes"][g.get("scene", 0)]["nodes"]:
        walk(i, Matrix.Identity(4), 0)
    clips = []
    for an in g.get("animations", []):
        length, worst, targets, keys = 0.0, 0.0, set(), 0
        for ch in an["channels"]:
            sm = an["samplers"][ch["sampler"]]
            times, vals = floats(sm["input"]), floats(sm["output"])
            length, keys = max(length, times[-1][0]), max(keys, len(times))
            d = max(abs(x - y) for x, y in zip(vals[0], vals[-1]))
            if ch["target"]["path"] == "rotation":             # q and -q are the same rotation
                d = min(d, max(abs(x + y) for x, y in zip(vals[0], vals[-1])))
            worst = max(worst, d)
            targets.add((nodes[ch["target"]["node"]]["name"], ch["target"]["path"]))
        clips.append((an.get("name"), length, keys, worst, sorted(targets)))
    return g, tri, names, lo, hi, clips

g, gtri, names, lo, hi, clips = inspect_glb(GLB)
print(f"build_flame: GLB check: {gtri} triangles")
print("build_flame: GLB nodes:\n" + "\n".join("    " + s for s in names))
print(f"build_flame: GLB bounds at rest (Y-up, m): min ({lo.x:.3f}, {lo.y:.3f}, {lo.z:.3f})  max ({hi.x:.3f}, {hi.y:.3f}, {hi.z:.3f})")
for m in g["materials"]:
    es = m.get("extensions", {}).get("KHR_materials_emissive_strength", {}).get("emissiveStrength", 1.0)
    print(f"build_flame: GLB material {m['name']}: base {[round(c, 3) for c in m['pbrMetallicRoughness'].get('baseColorFactor', [1, 1, 1, 1])[:3]]}"
          f" emissive {[round(c, 3) for c in m.get('emissiveFactor', [0, 0, 0])]} strength {es} alpha {m.get('alphaMode', 'OPAQUE')}")
    if abs(es - STRENGTH[m["name"]]) > 1e-3:
        raise RuntimeError(f"build_flame: {m['name']} lost its emissive strength")
for name, length, keys, worst, targets in clips:
    print(f"build_flame: GLB clip `{name}`: {length:.3f} s, {keys} keys, first-to-last key difference {worst:.2e}, "
          f"{len(targets)} channels: " + ", ".join(sorted({p for _, p in targets})) + " on " + ", ".join(sorted({n for n, _ in targets})))
if gtri != tris or lo.y < 0:
    raise RuntimeError("build_flame: the exported GLB does not match the build")
if names[0] != "flame" or sorted(s.strip() for s in names[1:]) != sorted(t[0] for t in TONGUES):
    raise RuntimeError(f"build_flame: unexpected nodes {names}")
if len(clips) != 1 or clips[0][0] != CLIP:
    raise RuntimeError(f"build_flame: expected one clip named {CLIP}, got {[c[0] for c in clips]}")
if abs(clips[0][1] - FRAMES / FPS) > 1e-3 or clips[0][3] > 1e-4 or len(clips[0][4]) != 2 * len(TONGUES):
    raise RuntimeError("build_flame: the clip is the wrong length, does not loop, or misses a tongue")

# ---- review renders: 3/4 view, warm late-afternoon sun, mossy ground ----
def render(path, cam_at, look_at, frame=7):
    scene.frame_set(frame)                                     # a frame where the tongues are at different heights
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 96
    scene.cycles.device = "CPU"
    scene.render.resolution_x, scene.render.resolution_y = 1000, 800
    scene.view_settings.view_transform = "Standard"
    if not scene.world:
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
        scene.camera = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        scene.collection.objects.link(scene.camera)
    cam = scene.camera
    cam.location = cam_at
    cam.rotation_euler = (Vector(look_at) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f"build_flame: rendered {path}")

if PREVIEW:
    render(PREVIEW, Vector((1.55, -2.1, 1.35)), (0, 0, 0.68))
if PREVIEW_RING:
    if not os.path.exists(RING_GLB):
        raise RuntimeError(f"build_flame: {RING_GLB} is missing; run ../fire-ring/build_fire_ring.py first")
    bpy.ops.import_scene.gltf(filepath=RING_GLB)
    render(PREVIEW_RING, Vector((2.3, -3.1, 1.95)), (0, 0, 0.42))
