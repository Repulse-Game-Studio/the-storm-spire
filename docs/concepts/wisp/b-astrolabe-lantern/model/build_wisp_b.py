# Builds the Prism wisp, the "Astrolabe Lantern" (concept B), from scratch in Blender, exports wisp_b.glb (with the
# `idle` and `fire` clips baked in) and saves wisp_b.blend.
#   blender -b --factory-startup --python-exit-code 1 --python build_wisp_b.py [-- render]
# With `render` after --, it also writes hero.png, back.png and turntable.mp4 next to this file.
# See ../../MODELING.md for the brief ("Round 2": one model per path, this one ships as wisp_prism.glb).
#
# Metres, scale 1. Blender is Z-up and the wisp faces -Y (the glTF export turns that into +Z forward, Y up).
# The origin is the centre of the glowing core; every ring turns about that same point.
#
# Nodes (a real gimbal: each ring hangs in the one outside it, so the pivot pins never come apart):
#   wisp                root, never animated: the game moves, bobs, scales and turns it
#     core              the faceted pearl                            glow_core, glow_edge, glow_tint
#     cap               hex cap and hanging loop, static             silver, pewter
#     finial            collar, bead and point, static               silver, pewter
#     ring_1            outer ring, turns about Blender Z (glTF Y)   silver, pewter, glow_glint_1
#       ring_2          middle ring, turns about its X               silver, pewter, glow_glint_2
#         ring_3        inner ring, turns about its Blender Z        silver, pewter, glow_glint_3
#     muzzle            empty on the core's front: bolts leave here
# The rest pose in the GLB is the idle clip's frame 0: the three rings at REST angles, an armillary sphere.
# With every ring rotation at zero the rings lie in one plane across the firing line, like a gunsight: the firing pose.
# Clips (60 fps keys, on core and the three rings only):
#   idle  2.0 s loop   ring_1 one turn, ring_2 one turn the other way, ring_3 one turn, the core one slow turn
#   fire  0.35 s       from idle frame 0, the rings snap flat by 0.117 s, hold to 0.15 s, ease back to idle frame 0
import bpy, bmesh, json, math, os, random, shutil, struct, subprocess, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = "wisp_b"
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RENDER = "render" in ARGS
BUDGET = 600
BOX = 0.40
rnd = random.Random(4)
TAU = math.tau

# ---- sizes ----
CORE_R = 0.108
SEGS = 12
#        inner radius, outer radius, strap width
RINGS = [(0.152, 0.164, 0.030), (0.133, 0.144, 0.028), (0.117, 0.127, 0.025)]
REST = (math.radians(40), math.radians(72), math.radians(55))     # idle frame 0: ring_1 Z, ring_2 X, ring_3 Z
FPS = 60
IDLE_LEN, FIRE_LEN, FIRE_PEAK, FIRE_HOLD = 120, 21, 7, 9          # frames: 2.0 s, 0.35 s, peak at 0.117 s, held to 0.15 s
FIRE_PUNCH = 0.04                                                 # the core swells this much at the peak (it must clear ring_3)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---- materials ----
def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hexrgb(h):
    return tuple(lin(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5))

def mat(name, rgb, rough=0.5, metal=0.0, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = emit
    m.diffuse_color = (*rgb, 1)
    return m

def pastel(rgb, k=2.0):
    """Push a near-white tint `k` times further from white, so it still reads as a colour once it glows and blooms."""
    return tuple(lin(max(0.0, 1 - (1 - c) * k)) for c in rgb)

def srgb(rgb):
    return tuple(lin(c) for c in rgb)

# Colours: shared/src/spire/wisplook.ts, WISP_COLOURS.prism (core, halo, and the cycle tints for the pastel cast).
# The cage is a pale silver: brass turned sage green under the storm's blue light, silver just goes cool.
# Only part metal: a full metal mirrors the dark storm sky and goes slate.
PRISM_CORE, PRISM_HALO = (0.95, 0.94, 1), (0.8, 0.85, 1)
PRISM_CYCLE = [(1, 0.84, 0.95), (0.84, 0.92, 1), (0.86, 1, 0.94), (1, 0.97, 0.84)]
MATS = {
    "silver": mat("silver", hexrgb("#F1F3F7"), 0.32, 0.3),
    "pewter": mat("pewter", hexrgb("#AEB4C0"), 0.45, 0.3),
    "glow_core": mat("glow_core", srgb(PRISM_CORE), 0.5, 0.0, 1.5),
    "glow_edge": mat("glow_edge", srgb(PRISM_HALO), 0.5, 0.0, 1.3),
    "glow_tint": mat("glow_tint", pastel(PRISM_CYCLE[0], 1.5), 0.5, 0.0, 1.3),
    "glow_glint_1": mat("glow_glint_1", pastel(PRISM_CYCLE[0]), 0.5, 0.0, 1.6),
    "glow_glint_2": mat("glow_glint_2", pastel(PRISM_CYCLE[2]), 0.5, 0.0, 1.6),
    "glow_glint_3": mat("glow_glint_3", pastel(PRISM_CYCLE[1]), 0.5, 0.0, 1.6),
}

# ---- mesh helpers ----
def face(bm, pts, out, mi):
    """A flat face through pts whose normal points along `out`."""
    f = bm.faces.new([p if isinstance(p, bmesh.types.BMVert) else bm.verts.new(p) for p in pts])
    f.normal_update()
    if f.normal.dot(Vector(out)) < 0:
        f.normal_flip()
    f.material_index = mi
    return f

def obj(name, bm, mats, parent):
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(MATS[m])
    for p in me.polygons:
        p.use_smooth = False
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o.parent = parent
    return o

def ring(bm, r_in, r_out, w, mi_out=0, mi_in=1):
    """A strap ring in the XZ plane (its axis is Y): corners on the X and Z axes, so the pivots sit on corners."""
    for i in range(SEGS):
        a0, a1 = i * TAU / SEGS, (i + 1) * TAU / SEGS
        e0, e1 = Vector((math.cos(a0), 0, math.sin(a0))), Vector((math.cos(a1), 0, math.sin(a1)))
        mid = (e0 + e1).normalized()
        y = Vector((0, w / 2, 0))
        face(bm, (e0 * r_out - y, e1 * r_out - y, e1 * r_out + y, e0 * r_out + y), mid, mi_out)
        face(bm, (e0 * r_in - y, e1 * r_in - y, e1 * r_in + y, e0 * r_in + y), -mid, mi_in)
        face(bm, (e0 * r_out - y, e1 * r_out - y, e1 * r_in - y, e0 * r_in - y), (0, -1, 0), mi_out)
        face(bm, (e0 * r_out + y, e1 * r_out + y, e1 * r_in + y, e0 * r_in + y), (0, 1, 0), mi_out)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)

def star(bm, r_out, seg, su, sv, mi, simple=False):
    """A small glowing four-point glint on the outer face of strap segment `seg` (a diamond when simple)."""
    a = (seg + 0.5) * TAU / SEGS
    e, t, y = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a))), Vector((0, 1, 0))
    c = e * (r_out * math.cos(math.pi / SEGS) + 0.0012)
    pts = []
    for k in range(8):
        ang = k * TAU / 8
        if k % 2 == 0:
            pts.append(c + t * su * math.cos(ang) + y * sv * math.sin(ang))
        elif not simple:
            q = 0.3 * min(su, sv)
            pts.append(c + t * q * math.cos(ang) + y * q * math.sin(ang))
    face(bm, pts, e, mi)

def pin(bm, axis, r0, r1, h, mi):
    """Two pivot pins on +-axis from r0 to r1: square bars turned 45 degrees, ends buried in the rings."""
    ax = Vector(axis)
    u = Vector((0, 1, 0))
    v = ax.cross(u)
    for s in (1, -1):
        for k in range(4):
            d0 = u * math.cos(k * TAU / 4) + v * math.sin(k * TAU / 4)
            d1 = u * math.cos((k + 1) * TAU / 4) + v * math.sin((k + 1) * TAU / 4)
            face(bm, (ax * s * r0 + d0 * h, ax * s * r0 + d1 * h, ax * s * r1 + d1 * h, ax * s * r1 + d0 * h), d0 + d1, mi)

def lathe(bm, profile, n, mats, turn=0.0):
    """Bands between (z, r) rows round the Z axis; a row with r = 0 is a point. mats: one index per band."""
    for (z0, r0), (z1, r1), mi in zip(profile, profile[1:], mats):
        for i in range(n):
            a0, a1 = turn + i * TAU / n, turn + (i + 1) * TAU / n
            d0, d1 = Vector((math.cos(a0), math.sin(a0), 0)), Vector((math.cos(a1), math.sin(a1), 0))
            pts = [d0 * r0 + Vector((0, 0, z0)), d1 * r0 + Vector((0, 0, z0)), d1 * r1 + Vector((0, 0, z1)), d0 * r1 + Vector((0, 0, z1))]
            if r0 == 0:
                pts = pts[1:]
            elif r1 == 0:
                pts = pts[:3]
            out = (d0 + d1).normalized() + Vector((0, 0, (r0 - r1) / max(abs(z1 - z0), 1e-6))) * (1 if z1 > z0 else -1)
            face(bm, pts, out, mi)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)

def disc(bm, z, r, n, up, mi, turn=0.0):
    face(bm, [(r * math.cos(turn + i * TAU / n), r * math.sin(turn + i * TAU / n), z) for i in range(n)], (0, 0, up), mi)

# ---- build ----
root = bpy.data.objects.new("wisp", None)
root.empty_display_size = 0.05
scene.collection.objects.link(root)

# core: an 80-facet icosphere, its corners pushed in a little so it reads as a cut pearl. Most facets are the pearly
# white, some the pale blue of the halo and a few a soft pink, so the facets still show when the bloom washes the
# shading out and the cast drifts as the core turns.
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=2, radius=CORE_R)
for v in bm.verts:
    v.co *= 1 + rnd.uniform(-0.06, 0.0)
bm.normal_update()
for f in bm.faces:
    x = rnd.random()
    f.material_index = 2 if x < 0.16 else 1 if x < 0.42 else 0
core = obj("core", bm, ["glow_core", "glow_edge", "glow_tint"], root)

# rings
ring_objs, parent = [], root
for i, (r_in, r_out, w) in enumerate(RINGS):
    bm = bmesh.new()
    ring(bm, r_in, r_out, w)
    for seg in (1, 4, 7, 10):
        star(bm, r_out, seg, 0.014 - 0.0015 * i, w * 0.36, 2, simple=(i == 2))
    if i == 1:      # ring_2 hangs in ring_1 on the X axis
        pin(bm, (1, 0, 0), r_out - 0.004, RINGS[0][0] + 0.003, 0.0065, 1)
    if i == 2:      # ring_3 hangs in ring_2 on the Z axis
        pin(bm, (0, 0, 1), r_out - 0.004, RINGS[1][0] + 0.003, 0.006, 1)
    o = obj(f"ring_{i + 1}", bm, ["silver", "pewter", f"glow_glint_{i + 1}"], parent)
    ring_objs.append(o)
    parent = o

# cap: a stepped hex cap over ring_1's top pivot, with the diamond hanging loop of the concept
bm = bmesh.new()
lathe(bm, [(0.148, 0.031), (0.155, 0.040), (0.162, 0.029), (0.171, 0.014)], 6, [1, 0, 0], turn=TAU / 12)
disc(bm, 0.171, 0.014, 6, 1, 1, turn=TAU / 12)
LOOP_Z, LA, LB, LD = 0.1825, 0.0175, 0.0085, 0.005
for k in range(4):
    a0, a1 = k * TAU / 4, (k + 1) * TAU / 4
    e0, e1 = Vector((math.cos(a0), 0, math.sin(a0))), Vector((math.cos(a1), 0, math.sin(a1)))
    c, y, mid = Vector((0, 0, LOOP_Z)), Vector((0, LD, 0)), e0 + e1
    face(bm, (c + e0 * LA - y, c + e1 * LA - y, c + e1 * LA + y, c + e0 * LA + y), mid, 0)
    face(bm, (c + e0 * LB - y, c + e1 * LB - y, c + e1 * LB + y, c + e0 * LB + y), -mid, 1)
    face(bm, (c + e0 * LA - y, c + e1 * LA - y, c + e1 * LB - y, c + e0 * LB - y), (0, -1, 0), 0)
    face(bm, (c + e0 * LA + y, c + e1 * LA + y, c + e1 * LB + y, c + e0 * LB + y), (0, 1, 0), 0)
bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
cap = obj("cap", bm, ["silver", "pewter"], root)

# finial: a collar under ring_1's bottom pivot, a bead and a point
bm = bmesh.new()
lathe(bm, [(-0.200, 0.0), (-0.172, 0.022), (-0.164, 0.013), (-0.156, 0.036), (-0.148, 0.029)], 6, [0, 1, 0, 1], turn=TAU / 12)
finial = obj("finial", bm, ["silver", "pewter"], root)

muzzle = bpy.data.objects.new("muzzle", None)
muzzle.empty_display_size = 0.02
muzzle.location = (0, -(CORE_R + 0.007), 0)
muzzle.parent = root
scene.collection.objects.link(muzzle)

def pose(a1=0.0, a2=0.0, a3=0.0, core_turn=0.0, core_size=1.0):
    ring_objs[0].rotation_euler = (0, 0, a1)
    ring_objs[1].rotation_euler = (a2, 0, 0)
    ring_objs[2].rotation_euler = (0, 0, a3)
    core.rotation_euler = (0, 0, core_turn)
    core.scale = (core_size,) * 3

# ---- checks ----
meshes = [core, cap, finial] + ring_objs
tris = 0
print("build_wisp_b: node tree")
def tree(o, depth=0):
    global tris
    n = 0
    if o.type == "MESH":
        o.data.calc_loop_triangles()
        n = len(o.data.loop_triangles)
        tris += n
    info = f"{n:4d} tris  {', '.join(m.name for m in o.data.materials)}" if o.type == "MESH" else "empty"
    print(f"  {'  ' * depth}{o.name:<{14 - 2 * depth}} {info}")
    for c in sorted(o.children, key=lambda c: c.name):
        tree(c, depth + 1)
tree(root)
print(f"build_wisp_b: {tris} triangles")
if not 200 <= tris <= BUDGET:
    raise RuntimeError(f"build_wisp_b: {tris} triangles is outside 200..{BUDGET}")
for label, angles in (("aligned", (0, 0, 0, 0, 1 + FIRE_PUNCH)), ("rest", REST), ("odd", (1.0, 2.2, 0.7))):
    pose(*angles)
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    lo, hi = [min(p[k] for p in pts) for k in range(3)], [max(p[k] for p in pts) for k in range(3)]
    print(f"build_wisp_b: {label} box " + "  ".join(f"{'xyz'[k]} {lo[k]:+.3f}..{hi[k]:+.3f}" for k in range(3)))
    if max(hi[k] - lo[k] for k in range(3)) > BOX + 1e-6 or max(max(abs(x) for x in lo), max(abs(x) for x in hi)) > BOX / 2 + 1e-6:
        raise RuntimeError(f"build_wisp_b: the {label} pose leaves the {BOX} m box")
cs = [v.co.length for v in core.data.vertices]
print(f"build_wisp_b: core {2 * min(cs):.3f}..{2 * max(cs):.3f} m across")
pose(*REST)

# ---- clips ----
# Decentraland can't turn a GLB's child nodes from code, so both motions are baked: a key on every frame, one action
# per part, stashed on NLA tracks named after the clip (the exporter merges same-named tracks into one animation).
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 0, IDLE_LEN
parts = [core] + ring_objs

def idle_pose(f):
    """Whole turns for every ring and the core, so the loop is seamless vertex for vertex (tools/check-wisps.mjs)."""
    k = f / IDLE_LEN
    return (REST[0] + TAU * k, REST[1] - TAU * k, REST[2] + TAU * k, -TAU * k, 1.0)

def fire_pose(f):
    """m = how much of the rest pose is left: 1 at both ends, 0 from the peak through the short hold."""
    if f <= FIRE_PEAK:
        m = (1 - f / FIRE_PEAK) ** 3                                # snap: fast at first, easing into the stop
    elif f <= FIRE_HOLD:
        m = 0.0
    else:
        u = (f - FIRE_HOLD) / (FIRE_LEN - FIRE_HOLD)
        m = u * u * (3 - 2 * u)
    return (REST[0] * m, REST[1] * m, REST[2] * m, 0.0, 1 + FIRE_PUNCH * (1 - m))

def bake(clip, length, fn):
    for f in range(length + 1):
        pose(*fn(f))
        for o in parts:
            o.keyframe_insert("rotation_euler", frame=f)
        core.keyframe_insert("scale", frame=f)
    for o in parts:
        ad = o.animation_data
        act = ad.action
        act.name = f"{clip}.{o.name}"
        ad.action = None
        track = ad.nla_tracks.new()
        track.name = clip
        strip = track.strips.new(clip, 0, act)
        if strip.action_slot is None:
            strip.action_slot = act.slots[0]

bake("idle", IDLE_LEN, idle_pose)
bake("fire", FIRE_LEN, fire_pose)

def play(clip, seconds=0.0):
    """Show one clip at a time, like the game does."""
    for o in parts:
        for tr in o.animation_data.nla_tracks:
            tr.mute = tr.name != clip
    scene.frame_set(round(seconds * FPS))

def play_all():
    for o in parts:
        for tr in o.animation_data.nla_tracks:
            tr.mute = False
    scene.frame_set(0)

# ---- export (the rest pose = idle frame 0, where both clips start) ----
play_all()
GLB = os.path.join(HERE, NAME + ".glb")
for o in bpy.data.objects:
    o.select_set(True)
bpy.context.view_layer.objects.active = root
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_apply=True,
                          export_animations=True, export_animation_mode="NLA_TRACKS", export_force_sampling=True,
                          export_optimize_animation_size=False, export_optimize_animation_keep_anim_object=True, export_yup=True, export_cameras=False, export_lights=False,
                          export_extras=False, export_texcoords=False, export_tangents=False)
KB = os.path.getsize(GLB) / 1024
print(f"build_wisp_b: wrote {GLB} ({KB:.1f} KB)")
if KB > 120:
    raise RuntimeError(f"build_wisp_b: the GLB is {KB:.1f} KB, over 120")

def fix_quaternions(path):
    """The exporter writes every quaternion with w >= 0, so a whole turn jumps from q to -q half way round. Same
    rotation, but a player that interpolates without taking the short way would spin the ring backwards for a frame.
    Flip the signs in place so each key is on the same side as the one before it."""
    raw = bytearray(open(path, "rb").read())
    n = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20:20 + n])
    base, done = 20 + n + 8, set()
    for a in gltf["animations"]:
        for ch in a["channels"]:
            i = a["samplers"][ch["sampler"]]["output"]
            if ch["target"]["path"] != "rotation" or i in done:
                continue
            done.add(i)
            ac = gltf["accessors"][i]
            at = base + gltf["bufferViews"][ac["bufferView"]].get("byteOffset", 0) + ac.get("byteOffset", 0)
            prev = None
            for k in range(ac["count"]):
                q = struct.unpack_from("<4f", raw, at + 16 * k)
                if prev and sum(x * y for x, y in zip(q, prev)) < 0:
                    q = tuple(-x for x in q)
                    struct.pack_into("<4f", raw, at + 16 * k, *q)
                prev = q
    open(path, "wb").write(raw)
fix_quaternions(GLB)

# ---- read the GLB back: exactly `idle` and `fire`, on part nodes only, starting from the rest pose ----
def check_glb(path):
    raw = open(path, "rb").read()
    n = struct.unpack_from("<I", raw, 12)[0]
    gltf = json.loads(raw[20:20 + n])
    blob = raw[20 + n + 8:]
    def acc(i):
        a = gltf["accessors"][i]
        bv = gltf["bufferViews"][a["bufferView"]]
        w = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
        vals = struct.unpack_from(f"<{a['count'] * w}f", blob, bv.get("byteOffset", 0) + a.get("byteOffset", 0))
        return [vals[k:k + w] for k in range(0, len(vals), w)]
    nodes = gltf["nodes"]
    part_names = {o.name for o in parts}
    want = {"idle": IDLE_LEN / FPS, "fire": FIRE_LEN / FPS}
    names = [a.get("name") for a in gltf.get("animations", [])]
    if sorted(names) != sorted(want):
        raise RuntimeError(f"build_wisp_b: the GLB's animations are {names}, not idle and fire")
    for a in gltf["animations"]:
        length, hit = 0.0, {}
        for ch in a["channels"]:
            node, path_ = nodes[ch["target"]["node"]], ch["target"]["path"]
            smp = a["samplers"][ch["sampler"]]
            times, vals = acc(smp["input"]), acc(smp["output"])
            length = max(length, times[-1][0])
            hit.setdefault(node["name"], []).append(path_)
            if node["name"] not in part_names:
                raise RuntimeError(f"build_wisp_b: clip {a['name']} moves {node['name']}, which is not a part")
            if times[0][0] != 0:
                raise RuntimeError(f"build_wisp_b: clip {a['name']} starts at {times[0][0]} s")
            rest = node.get(path_, {"translation": [0, 0, 0], "rotation": [0, 0, 0, 1], "scale": [1, 1, 1]}[path_])
            if path_ == "rotation":
                if min(sum(x * y for x, y in zip(p, q)) for p, q in zip(vals, vals[1:])) <= 0:
                    raise RuntimeError(f"build_wisp_b: clip {a['name']} flips a quaternion on {node['name']}")
                off = 1 - abs(sum(x * y for x, y in zip(vals[0], rest)))
            else:
                off = max(abs(x - y) for x, y in zip(vals[0], rest))
            if off > 1e-4:
                raise RuntimeError(f"build_wisp_b: clip {a['name']} does not start on the rest pose of {node['name']}")
        if abs(length - want[a["name"]]) > 1e-3 or set(hit) != part_names or any(sorted(v) != ["rotation", "scale", "translation"] for v in hit.values()):
            raise RuntimeError(f"build_wisp_b: clip {a['name']} is {length} s on {sorted(hit)}")
        print(f"build_wisp_b: clip {a['name']:<5} {length:.3f} s  " + "  ".join(f"{k} ({', '.join(v)})" for k, v in sorted(hit.items())))
    for nd in nodes:
        print(f"build_wisp_b: glb node {nd['name']:<7} rotation {[round(x, 3) for x in nd.get('rotation', [0, 0, 0, 1])]}")
check_glb(GLB)

# ---- render rig (MODELING.md: the same setup for all three variants) ----
world = bpy.data.worlds.new("storm")
world.use_nodes = True
next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (*hexrgb("#0b101b"), 1)
scene.world = world
r = scene.render
r.engine = "BLENDER_EEVEE"
r.image_settings.file_format = "PNG"
r.film_transparent = False
scene.eevee.taa_render_samples = 64
try:
    scene.view_settings.view_transform = "Filmic"  # the same for all three wisps
except TypeError:
    pass

comp = bpy.data.node_groups.new("bloom", "CompositorNodeTree")
comp.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
n_rl, n_gl, n_out = comp.nodes.new("CompositorNodeRLayers"), comp.nodes.new("CompositorNodeGlare"), comp.nodes.new("NodeGroupOutput")
n_gl.inputs["Type"].default_value = "Bloom"
n_gl.inputs["Quality"].default_value = "High"
n_gl.inputs["Threshold"].default_value = 0.8
n_gl.inputs["Strength"].default_value = 0.8
n_gl.inputs["Size"].default_value = 0.45
comp.links.new(n_rl.outputs["Image"], n_gl.inputs["Image"])
comp.links.new(n_gl.outputs["Image"], n_out.inputs[0])
scene.compositing_node_group = comp

# the camera and both lights hang on one empty, so turning it is a turntable with the light staying put on screen
rig = bpy.data.objects.new("render_rig", None)
scene.collection.objects.link(rig)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.lens = 50
cam.data.clip_start = 0.05
cam.parent = rig
scene.collection.objects.link(cam)
scene.camera = cam
def sun(name, colour, energy):
    l = bpy.data.lights.new(name, "SUN")
    l.color = hexrgb(colour)
    l.energy = energy
    o = bpy.data.objects.new(name, l)
    o.parent = rig
    scene.collection.objects.link(o)
    return o
key, rim = sun("key", "#8cbfff", 4.0), sun("rim", "#3fe0f5", 0.7)

def shot(az, el, dist):
    """Camera `az` degrees off the forward axis (0 = in front of the wisp, 180 = behind), `el` up, aimed at the origin.
    Key light from the camera's upper left, rim from behind the wisp on the right."""
    a, e = math.radians(az), math.radians(el)
    rig.rotation_euler = (0, 0, 0)
    pos = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist
    cam.location = pos
    cam.rotation_euler = (-pos).to_track_quat("-Z", "Y").to_euler()
    f = (-pos).normalized()
    right = f.cross(Vector((0, 0, 1))).normalized()
    up = right.cross(f)
    for o, to_light in ((key, -f - right * 0.9 + up * 1.0), (rim, f * 1.0 + right * 0.9 + up * 0.35)):
        o.rotation_euler = (-to_light).to_track_quat("-Z", "Y").to_euler()

def render(path, w, h):
    r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100
    r.filepath = path
    bpy.ops.render.render(write_still=True)

def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *args], check=True)

if RENDER:
    tmp = os.path.join(HERE, "_tmp")
    os.makedirs(tmp, exist_ok=True)

    play("idle")                                 # the rest pose: the armillary, what you see between shots
    shot(35, 12, 1.1)
    render(os.path.join(HERE, "hero.png"), 1280, 960)

    shot(180, 25, 1.6)
    render(os.path.join(HERE, "back.png"), 1280, 960)

    # turntable: 4 s, one turn. idle plays, one fire at the 2 s mark, then idle again from its frame 0. The bob is
    # only here: in the game the root bobs.
    FRAMES = 120
    scene.eevee.taa_render_samples = 24
    for fr in range(FRAMES):
        t = fr / 30
        if t < 2:
            play("idle", t)
        elif t < 2 + FIRE_LEN / FPS:
            play("fire", t - 2)
        else:
            play("idle", t - 2 - FIRE_LEN / FPS)
        root.location.z = 0.012 * math.sin(TAU * t / 2)
        rig.rotation_euler = (0, 0, TAU * fr / FRAMES)
        render(os.path.join(tmp, f"tt_{fr:04d}.png"), 640, 480)
    ffmpeg("-framerate", "30", "-i", os.path.join(tmp, "tt_%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17",
           "-movflags", "+faststart", os.path.join(HERE, "turntable.mp4"))
    shutil.rmtree(tmp)
    rig.rotation_euler = (0, 0, 0)
    root.location.z = 0

play_all()
shot(35, 12, 1.1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, NAME + ".blend"))
print("build_wisp_b: done")
