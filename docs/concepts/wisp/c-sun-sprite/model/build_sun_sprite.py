# Builds the Sunfire wisp, the "Sun Sprite" (sun_sprite.glb), from scratch in Blender and exports it next to this file.
#   blender -b --factory-startup --python-exit-code 1 --python build_sun_sprite.py [-- --render [hero] [back] [turntable]]
# With --render it also writes hero.png, back.png and turntable.mp4 here (see ../../MODELING.md, "Round 2").
#
# Metres, scale 1. Blender is Z-up and the wisp faces -Y (the glTF export turns that into +Z forward, Y up).
# The origin is the centre of the head, which is the glowing core. The wisp's left is +X.
#
# Nodes (rigid, no armature). The Sunfire colours are baked in; the glow_* materials are the ones the game may flash:
#   wisp              root (the game moves, bobs, scales and turns it: no clip touches it)
#     core            the faceted teardrop head                      glow_core
#       eye_L, eye_R  white eyes with a gold rim                     eye, glow_ray
#     tail            empty at the tail root (sways)
#       petal_1..4    the flame curl: stacked petals, pivot at each  glow_flame
#                     base, local +Z runs along the petal
#     crown           empty at the origin (rocks all rays)
#       ray_1..5      sun rays from the left (+X) to the right,      glow_ray
#                     pivot at the inner end, local +Z points out
#     hand_L, hand_R  floating ember hands, pivot at the centre      glow_hand
#     muzzle          empty: the bolt leaves here (between the hands at the peak of `fire`)
#
# Clips (glTF animations, sampled at 60 fps, on tail, petal_*, crown, ray_* and hand_* only):
#   idle  2.0 s seamless loop: the petals flicker by scaling, the hands drift, the rays shimmer
#   fire  0.35 s one shot: both hands thrust forward, peak at 7/60 s; it starts and ends on idle's frame 0
import bpy, bmesh, json, math, os, random, shutil, struct, subprocess, sys
from mathutils import Vector, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = "sun_sprite"
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RENDER = "--render" in ARGS
ONLY = [a for a in ARGS if a in ("hero", "back", "turntable")]   # render just these (default: all)
BUDGET = (200, 600)
BOX = 0.40
MAX_KB = 120
FPS = 60
IDLE_FRAMES, FIRE_FRAMES, FIRE_PEAK = 120, 21, 7      # 2.0 s, 0.35 s, peak at 0.117 s
rnd = random.Random(3)
TAU = math.tau

# ---- sizes ----
HEAD_R = 0.112                       # the core: 0.22 m across
TAIL_DIR = Vector((0, 0.5, 0.87)).normalized()   # the teardrop's tip points up and back
TAIL_ROOT = Vector((0, 0.030, 0.090))
# The tail is a flame curl: a chain of petals that rises from the back of the head, then hooks over to the wisp's left
# into a crescent. TAIL_A and TAIL_B span the plane of the curl. It stands almost upright just behind the top of the
# head, so the camera behind and above the wisp sees the whole hook over the head, not a crest lying on it. A petal's
# angle in the plane is how far round the hook it points. Each petal bends the way the curl turns, so the outside of the
# crescent stays one clean arc and the last petal is its point.
TAIL_A, TAIL_B = Vector((0, 0.12, 0.993)).normalized(), Vector((1, 0, 0))
#          angle (degrees), length, in-plane size, across size, bend, how far along the petal the next one starts
PETALS = [
    (-14, 0.128, 0.100, 0.084, 0.20, 0.60),
    (26, 0.118, 0.082, 0.066, 0.25, 0.60),
    (76, 0.086, 0.062, 0.050, 0.30, 0.60),
    (138, 0.070, 0.042, 0.034, 0.35, 0.0),
]
PETAL_0 = Vector((-0.015, 0.030, 0.070))
RAY_ANGLES = (72, 36, 0, -36, -72)   # degrees from straight up, towards the wisp's left (+X) first
RAY_R0, RAY_LEN, RAY_Y = 0.132, 0.056, -0.020
EYE_AZ, EYE_EL, EYE_W, EYE_H = 25, 2, 0.028, 0.043   # half sizes
HAND_R = 0.030
HAND_REST = Vector((0.158, -0.040, -0.088))            # left hand; the right one is mirrored
HAND_FIRE = Vector((0.135, -0.165, -0.106))
MUZZLE = Vector((0, -0.185, -0.092))

# Sunfire (shared/src/spire/wisplook.ts, WISP_COLOURS.sunfire), sRGB: a white-hot pale gold core, bright gold around it.
CORE_RGB, GOLD_RGB = (1, 0.97, 0.84), (1, 0.78, 0.32)
CORE_MATS, GOLD_MATS = ("glow_core",), ("glow_flame", "glow_ray", "glow_hand")

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection

# ---- materials ----
def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def mat(name, rgb, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Roughness"].default_value = 0.7
    b.inputs["Emission Strength"].default_value = strength
    paint(m, rgb)
    return m

def paint(m, rgb):
    c = (*[lin(v) for v in rgb], 1)
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = c
    b.inputs["Emission Color"].default_value = c
    m.diffuse_color = c

GLOW = float(os.environ.get("WISP_GLOW", 1.1))
CORE_GLOW = float(os.environ.get("WISP_CORE_GLOW", 1.3))
MATS = {n: mat(n, CORE_RGB, CORE_GLOW) for n in CORE_MATS}
MATS.update({n: mat(n, GOLD_RGB, GLOW) for n in GOLD_MATS})
MATS["eye"] = mat("eye", (1, 1, 1), 2.5)

# ---- object helpers ----
WORLD = {}    # object name -> its world matrix at rest

def place(o, parent, world):
    col.objects.link(o)
    WORLD[o.name] = world.copy()
    if parent:
        o.parent = parent
        o.matrix_parent_inverse = Matrix.Identity(4)
        o.matrix_local = WORLD[parent.name].inverted() @ world
    else:
        o.matrix_local = world
    return o

def empty(name, pos, parent=None):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.03
    return place(o, parent, Matrix.Translation(pos))

def mesh(name, bm, material, parent, world):
    """bm is in the object's local space."""
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in ([material] if isinstance(material, str) else material):
        me.materials.append(MATS[m])
    for p in me.polygons:
        p.use_smooth = False
    return place(bpy.data.objects.new(name, me), parent, world)

def hull(bm, pts):
    vs = [bm.verts.new(p) for p in pts]
    res = bmesh.ops.convex_hull(bm, input=vs)
    junk = [g for g in list(res["geom_interior"]) + list(res["geom_unused"]) if isinstance(g, bmesh.types.BMVert)]
    if junk:
        bmesh.ops.delete(bm, geom=junk, context="VERTS")

def stone(r, rings, jit):
    """A chunky faceted ball: rings of points (latitude, count) on a sphere, hulled."""
    pts = []
    for lat, n in rings:
        off = rnd.uniform(0, TAU)
        for i in range(n):
            a = off + (i + rnd.uniform(-0.12, 0.12)) * TAU / n
            la = math.radians(lat)
            k = r * (1 + rnd.uniform(-jit, jit))
            pts.append(Vector((k * math.cos(la) * math.cos(a), k * math.cos(la) * math.sin(a), k * math.sin(la))))
    bm = bmesh.new()
    hull(bm, pts)
    return bm

def frame(pos, z, x_hint):
    """A matrix at pos whose +Z is z and whose +X leans towards x_hint."""
    z = Vector(z).normalized()
    x = Vector(x_hint)
    x = (x - z * x.dot(z)).normalized()
    y = z.cross(x)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = Vector(pos)
    return m

# ---- build ----
root = empty("wisp", (0, 0, 0))

# core: a faceted ball pulled into a teardrop towards the tail
bm = stone(HEAD_R, ((90, 1), (52, 5), (16, 8), (-20, 8), (-56, 5), (-90, 1)), 0.035)
for v in bm.verts:
    v.co = Vector((v.co.x * 1.06, v.co.y, v.co.z * 0.95))        # a little wider than tall
    d = v.co.normalized().dot(TAIL_DIR)
    k = max(0.0, (d - 0.35) / 0.65)
    v.co += TAIL_DIR * 0.04 * k * k * (3 - 2 * k)
core = mesh("core", bm, "glow_core", root, Matrix.Identity(4))

# eyes: a tall eight-sided button on the head, its rim sunk under the facets. The bevel is gold, so the white eye
# still reads on the pale Sunfire core.
def eye_mesh(c, fwd):
    u = Vector((0, 0, 1)).cross(fwd).normalized()
    v = fwd.cross(u)
    bm = bmesh.new()
    rim, face = [], []
    for i in range(8):
        a = (i + 0.5) * TAU / 8
        p = c + u * EYE_W * math.cos(a) + v * EYE_H * math.sin(a)
        rim.append(bm.verts.new(p.normalized() * (HEAD_R - 0.02) - c))
        q = c + (u * EYE_W * math.cos(a) + v * EYE_H * math.sin(a)) * 0.68 + fwd * 0.010
        face.append(bm.verts.new(q - c))
    for i in range(8):
        j = (i + 1) % 8
        bm.faces.new((rim[i], rim[j], face[j], face[i])).material_index = 1      # a gold bevel round the white
    bm.faces.new(face)
    return bm

for side, s in (("L", 1), ("R", -1)):
    a, e = math.radians(EYE_AZ * s), math.radians(EYE_EL)
    fwd = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    c = fwd * (HEAD_R - 0.003)
    mesh(f"eye_{side}", eye_mesh(c, fwd), ("eye", "glow_ray"), core, Matrix.Translation(c))

# tail: stacked flame petals. A petal is a four-sided horn (a diamond in section) that bends towards its local +X,
# so its tip sticks out of the chain as a flame lick.
def petal_mesh(length, wide, across, bend, n=4):
    bm = bmesh.new()
    rings = []
    for t, s in ((0.0, 0.72), (0.32, 1.0), (0.68, 0.62)):
        off = bend * length * t * t
        rings.append([bm.verts.new((off + wide / 2 * s * math.cos(i * TAU / n),
                                    across / 2 * s * math.sin(i * TAU / n), length * t)) for i in range(n)])
    tip = bm.verts.new((bend * length, 0, length))
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    for i in range(n):
        bm.faces.new((rings[-1][i], rings[-1][(i + 1) % n], tip))
    return bm                          # no base cap: it sits inside the head or the petal below

tail = empty("tail", TAIL_ROOT, root)
petals = []
base = PETAL_0.copy()
for i, (deg, length, wide, across, bend, nxt) in enumerate(PETALS):
    t = math.radians(deg)
    d = TAIL_A * math.cos(t) + TAIL_B * math.sin(t)
    side = -TAIL_A * math.sin(t) + TAIL_B * math.cos(t)
    petals.append(mesh(f"petal_{i + 1}", petal_mesh(length, wide, across, bend), "glow_flame", tail, frame(base, d, side)))
    base = base + d * length * nxt + side * bend * length * nxt * nxt

# crown: five short rays in a fan over the head, each a tapered bar that is wider at its outer end
def ray_mesh(length, w0, w1, t0, t1):
    bm = bmesh.new()
    a = [bm.verts.new((sx * w0 / 2, sy * t0 / 2, 0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    b = [bm.verts.new((sx * w1 / 2, sy * t1 / 2, length)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(reversed(a))
    bm.faces.new(b)
    return bm

crown = empty("crown", (0, 0, 0), root)
rays = []
for i, deg in enumerate(RAY_ANGLES):
    t = math.radians(deg)
    d = Vector((math.sin(t), 0, math.cos(t)))
    pos = d * RAY_R0 + Vector((0, RAY_Y, 0))
    rays.append(mesh(f"ray_{i + 1}", ray_mesh(RAY_LEN, 0.018, 0.036, 0.014, 0.020), "glow_ray", crown,
                     frame(pos, d, (math.cos(t), 0, -math.sin(t)))))

# hands: two small ember nuggets, no arms
hands = {}
for side, s in (("L", 1), ("R", -1)):
    bm = stone(HAND_R, ((90, 1), (28, 4), (-28, 4), (-90, 1)), 0.10)
    if s < 0:
        bmesh.ops.scale(bm, vec=(-1, 1, 1), verts=bm.verts[:])
    p = Vector((HAND_REST.x * s, HAND_REST.y, HAND_REST.z))
    hands[side] = mesh(f"hand_{side}", bm, "glow_hand", root, Matrix.Translation(p))

muzzle = empty("muzzle", MUZZLE, root)
MODEL = [o for o in bpy.data.objects]
REST = {o.name: (o.location.copy(), o.rotation_euler.copy(), o.scale.copy()) for o in MODEL}

# ---- the two clips. A pose is {node name: (location, euler, scale)} for the nodes that move. ----
# What each node keys, the same in both clips so a cross-fade never leaves a channel behind.
PATHS = {tail.name: ("rotation_euler",), crown.name: ("rotation_euler",)}
PATHS.update({p.name: ("scale",) for p in petals})
PATHS.update({r.name: ("scale",) for r in rays})
PATHS.update({h.name: ("location", "rotation_euler") for h in hands.values()})

def idle_pose(f):
    """Frame f of the 2 s loop. Every wave makes a whole number of turns per loop, so frame 120 is frame 0."""
    w = TAU * f / IDLE_FRAMES
    out = {n: tuple(v.copy() for v in REST[n]) for n in PATHS}
    def put(o, loc=None, rot=None, scale=None):
        l, r, sc = out[o.name]
        out[o.name] = (Vector(loc) if loc else l, Euler(rot) if rot else r, Vector(scale) if scale else sc)
    put(tail, rot=(0.06 * math.sin(w + 0.6), 0.07 * math.sin(w + 1.0), 0))
    for i, (p, cyc) in enumerate(zip(petals, (3, 4, 3, 5))):          # flicker: each petal stretches and thins
        k = math.sin(cyc * w + 1.7 * i)
        put(p, scale=(1 - 0.05 * k, 1 - 0.05 * k, 1 + (0.10 + 0.03 * i) * k))
    put(crown, rot=(0, 0.07 * math.sin(w), 0))
    for i, r in enumerate(rays):                                      # shimmer: a wave of longer rays crosses the fan
        k = math.sin(2 * w - 1.3 * i)
        put(r, scale=(1 + 0.07 * k, 1 + 0.07 * k, 1 + 0.16 * k))
    for side, sg in (("L", 1), ("R", -1)):
        h = hands[side]
        ph = 0.0 if sg > 0 else 1.9
        d = Vector((0.006 * math.sin(2 * w + ph), 0.008 * math.sin(w + ph + 1), 0.010 * math.sin(w + ph + 2.4)))
        put(h, loc=REST[h.name][0] + d, rot=(0.3 * math.sin(w + ph), 0, 0.4 * math.sin(2 * w + ph)))
    return out

def fire_peak():
    out = idle_pose(0)
    out[tail.name] = (out[tail.name][0], Euler((-0.14, 0, 0)), out[tail.name][2])          # the curl whips back
    out[crown.name] = (out[crown.name][0], Euler((0.12, 0, 0)), out[crown.name][2])        # the rays tip forward
    for p in petals:
        out[p.name] = (out[p.name][0], out[p.name][1], Vector((0.95, 0.95, 1.18)))
    for r in rays:
        out[r.name] = (out[r.name][0], out[r.name][1], Vector((1.08, 1.08, 1.25)))
    for side, sg in (("L", 1), ("R", -1)):                # both hands thrust forward, the bolt forms between them
        h = hands[side]
        out[h.name] = (Vector((HAND_FIRE.x * sg, HAND_FIRE.y, HAND_FIRE.z)), Euler((-0.5, 0, 0.3 * sg)), out[h.name][2])
    return out

def mix(a, b, k):
    return {n: (a[n][0].lerp(b[n][0], k), Euler(Vector(a[n][1]).lerp(Vector(b[n][1]), k)), a[n][2].lerp(b[n][2], k))
            for n in a}

def fire_pose(f):
    """Frame f of the 0.35 s shot: out fast to the peak at FIRE_PEAK, back slower. Frames 0 and 21 are idle frame 0."""
    if f <= FIRE_PEAK:
        k = 1 - (1 - f / FIRE_PEAK) ** 3
    else:
        x = (f - FIRE_PEAK) / (FIRE_FRAMES - FIRE_PEAK)
        k = 1 - x * x * (3 - 2 * x)
    return mix(idle_pose(0), fire_peak(), k)

def apply(p):
    for n, (l, r, sc) in p.items():
        o = bpy.data.objects[n]
        o.location, o.rotation_euler, o.scale = l, r, sc

def bounds():
    bpy.context.view_layer.update()
    lo, hi = Vector((9, 9, 9)), Vector((-9, -9, -9))
    for o in MODEL:
        if o.type == "MESH":
            for v in o.data.vertices:
                q = o.matrix_world @ v.co
                lo, hi = Vector(map(min, lo, q)), Vector(map(max, hi, q))
    return lo, hi

# ---- checks ----
tris = 0
for o in MODEL:
    if o.type == "MESH":
        tris += len(o.data.polygons)
        print(f"  {o.name:10s} {len(o.data.polygons):3d} tris  {', '.join(m.name for m in o.data.materials)}")
lo, hi = bounds()
size = hi - lo
print(f"build_{NAME}: {tris} triangles, rest box {size.x:.3f} x {size.y:.3f} x {size.z:.3f} m "
      f"(x {lo.x:+.3f}..{hi.x:+.3f}, y {lo.y:+.3f}..{hi.y:+.3f}, z {lo.z:+.3f}..{hi.z:+.3f})")
if not BUDGET[0] <= tris <= BUDGET[1]:
    raise RuntimeError(f"build_{NAME}: {tris} triangles is outside {BUDGET}")
for f in range(IDLE_FRAMES):                              # the box holds through both clips, not only at rest
    apply(idle_pose(f))
    a, b = bounds()
    lo, hi = Vector(map(min, lo, a)), Vector(map(max, hi, b))
for f in range(FIRE_FRAMES + 1):
    apply(fire_pose(f))
    a, b = bounds()
    lo, hi = Vector(map(min, lo, a)), Vector(map(max, hi, b))
size = hi - lo
print(f"build_{NAME}: animated box {size.x:.3f} x {size.y:.3f} x {size.z:.3f} m "
      f"(x {lo.x:+.3f}..{hi.x:+.3f}, y {lo.y:+.3f}..{hi.y:+.3f}, z {lo.z:+.3f}..{hi.z:+.3f})")
if max(size) > BOX + 1e-6:
    raise RuntimeError(f"build_{NAME}: the model is {max(size):.3f} m, over the {BOX} m box")

# ---- bake the clips: one action per node and clip, on NLA tracks named idle and fire ----
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 0, IDLE_FRAMES
for clip, fn, last in (("idle", idle_pose, IDLE_FRAMES), ("fire", fire_pose, FIRE_FRAMES)):
    for n, paths in PATHS.items():
        o = bpy.data.objects[n]
        o.animation_data_create()
        o.animation_data.action = bpy.data.actions.new(f"{clip}_{n}")
        for f in range(last + 1):
            apply({n: fn(f)[n]})
            for path in paths:
                o.keyframe_insert(path, frame=f)
        act = o.animation_data.action
        slot = o.animation_data.action_slot
        o.animation_data.action = None
        track = o.animation_data.nla_tracks.new()
        track.name = clip
        strip = track.strips.new(clip, 0, act)
        strip.name = clip
        if slot and strip.action_slot != slot:
            strip.action_slot = slot
apply(idle_pose(0))
scene.frame_set(0)

# ---- export ----
for o in bpy.data.objects:
    o.select_set(o in MODEL)
bpy.context.view_layer.objects.active = root
GLB = os.path.join(HERE, NAME + ".glb")
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_apply=True,
                          export_yup=True, export_cameras=False, export_lights=False, export_extras=False,
                          export_texcoords=False, export_tangents=False,
                          export_animations=True, export_animation_mode="NLA_TRACKS", export_force_sampling=True,
                          export_optimize_animation_size=False, export_bake_animation=False, export_skins=False,
                          export_morph=False)

# Read the GLB back: exactly the two clips, the right lengths, and nothing on the root or the still nodes.
with open(GLB, "rb") as fh:
    fh.seek(12)
    n_json = struct.unpack("<I", fh.read(4))[0]
    fh.read(4)
    gltf = json.loads(fh.read(n_json))
    fh.read(8)
    blob = fh.read()
clips = {}
for an in gltf.get("animations", []):
    t_max = max(gltf["accessors"][sm["input"]]["max"][0] for sm in an["samplers"])
    nodes = sorted({gltf["nodes"][ch["target"]["node"]]["name"] for ch in an["channels"]})
    chans = sorted((gltf["nodes"][ch["target"]["node"]]["name"], ch["target"]["path"]) for ch in an["channels"])
    clips[an["name"]] = (t_max, nodes, chans)
    print(f"  clip {an['name']:5s} {t_max:.3f} s, {len(an['channels'])} channels on {', '.join(nodes)}")
if sorted(clips) != ["fire", "idle"]:
    raise RuntimeError(f"build_{NAME}: the GLB has animations {sorted(clips)}, want exactly fire and idle")
for clip, want in (("idle", IDLE_FRAMES / FPS), ("fire", FIRE_FRAMES / FPS)):
    t_max, nodes, _ = clips[clip]
    if abs(t_max - want) > 1e-3:
        raise RuntimeError(f"build_{NAME}: {clip} is {t_max:.3f} s, want {want:.3f}")
    if set(nodes) != set(PATHS):
        raise RuntimeError(f"build_{NAME}: {clip} moves {nodes}, want {sorted(PATHS)}")
if clips["idle"][2] != clips["fire"][2]:
    raise RuntimeError(f"build_{NAME}: idle and fire key different channels")
kb = os.path.getsize(GLB) / 1024
print(f"build_{NAME}: wrote {GLB} ({kb:.1f} KB)")
if kb > MAX_KB:
    raise RuntimeError(f"build_{NAME}: the GLB is {kb:.1f} KB, over {MAX_KB} KB")

# ---- poses for the renders. The clips stay in the .blend; the renders pose the nodes directly, tracks muted. ----
def mute(on):
    for o in MODEL:
        if o.animation_data:
            for t in o.animation_data.nla_tracks:
                t.mute = on

def pose(p, spin=0.0):
    apply(p)
    root.rotation_euler.z = spin

# ---- the review scene (MODELING.md "Renders"): the same for all three variants ----
scene.render.engine = "BLENDER_EEVEE"
scene.eevee.taa_render_samples = 32
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.view_settings.view_transform = os.environ.get("WISP_VIEW", "Filmic")   # AgX washes the gold out to beige
world = bpy.data.worlds.new("night")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (*[lin(int("0b101b"[i:i + 2], 16) / 255) for i in (0, 2, 4)], 1)
scene.world = world

rig = bpy.data.objects.new("camera_rig", None)        # turn it about Z: azimuth 0 looks at the wisp's front
col.objects.link(rig)
cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
cam.data.lens = 50
cam.data.clip_start, cam.data.clip_end = 0.05, 20
col.objects.link(cam)
cam.parent = rig
scene.camera = cam

def sun(name, hexc, energy, pos):
    l = bpy.data.lights.new(name, "SUN")
    l.color = [lin(int(hexc[i:i + 2], 16) / 255) for i in (1, 3, 5)]
    l.energy = energy
    o = bpy.data.objects.new(name, l)
    col.objects.link(o)
    o.parent = rig
    o.rotation_euler = Vector(pos).to_track_quat("Z", "Y").to_euler()    # a sun shines along its -Z
    return o

sun("key", "#8cbfff", 3.0, (-0.8, -0.7, 0.9))         # upper left of the view, cool blue like the storm
sun("rim", "#3fe0f5", 2.0, (0.7, 0.9, 0.25))          # faint cyan from behind right

def view(azimuth, elevation, dist):
    e = math.radians(elevation)
    rig.rotation_euler.z = math.radians(azimuth)
    cam.location = (0, -dist * math.cos(e), dist * math.sin(e))
    cam.rotation_euler = (-Vector(cam.location)).to_track_quat("-Z", "Y").to_euler()

tree = bpy.data.node_groups.new("bloom", "CompositorNodeTree")
tree.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
n_in, n_glare, n_out = (tree.nodes.new(t) for t in ("CompositorNodeRLayers", "CompositorNodeGlare", "NodeGroupOutput"))
n_glare.inputs["Type"].default_value = "Bloom"
n_glare.inputs["Threshold"].default_value = float(os.environ.get("WISP_THRESH", 0.8))
n_glare.inputs["Strength"].default_value = float(os.environ.get("WISP_BLOOM", 0.6))
n_glare.inputs["Size"].default_value = 0.55
tree.links.new(n_in.outputs["Image"], n_glare.inputs["Image"])
tree.links.new(n_glare.outputs["Image"], n_out.inputs[0])
scene.compositing_node_group = tree

view(-35, 12, 1.05)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, NAME + ".blend"))

def shot(path, w, h):
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = w, h, 100
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)

def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *args], check=True)

if RENDER:
    mute(True)
    want = lambda n: not ONLY or n in ONLY
    if want("hero"):                                    # 3/4 front, the peak of `fire`
        pose(fire_pose(FIRE_PEAK))
        view(-35, 12, 1.05)
        shot(os.path.join(HERE, "hero.png"), 1280, 960)
    if want("back"):                                    # the in-game view: behind and 25 degrees above, 1.6 m away
        pose(idle_pose(0))
        view(180, 25, 1.6)
        shot(os.path.join(HERE, "back.png"), 1280, 960)
    if want("turntable"):       # 4 s, 30 fps: one spin with `idle` playing and one `fire` at 2 s, faded back like the game
        frames = os.path.join(HERE, "_frames")
        os.makedirs(frames, exist_ok=True)
        view(0, 12, 1.05)
        shot_s, fade = FIRE_FRAMES / FPS, 0.1
        for f in range(120):
            t = f / 30
            p = idle_pose((t * FPS) % IDLE_FRAMES)
            if 2 <= t < 2 + shot_s:
                p = fire_pose((t - 2) * FPS)
            elif 2 + shot_s <= t < 2 + shot_s + fade:
                p = mix(idle_pose(0), p, (t - 2 - shot_s) / fade)
            pose(p, spin=TAU * f / 120)
            shot(os.path.join(frames, f"{f:03d}.png"), 640, 480)
        ffmpeg("-framerate", "30", "-i", os.path.join(frames, "%03d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p",
               "-crf", "18", os.path.join(HERE, "turntable.mp4"))
        shutil.rmtree(frames)
    print(f"build_{NAME}: rendered {', '.join(ONLY) or 'all'}")
