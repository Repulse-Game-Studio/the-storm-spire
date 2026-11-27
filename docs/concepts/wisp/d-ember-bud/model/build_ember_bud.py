# Builds the wisp's level-1 form, the "Ember Bud" (ember_bud.glb), from scratch in Blender and exports it next to this file.
#   blender -b --factory-startup --python-exit-code 1 --python build_ember_bud.py [-- --render [hero] [back] [open] [turntable]]
# With --render it also writes hero.png, back.png, open.png and turntable.mp4 here (see ../../MODELING.md, "Round 3").
#
# Metres, scale 1. Blender is Z-up and the wisp faces -Y (the glTF export turns that into +Z forward, Y up).
# The origin is the centre of the core. The wisp's left is +X.
#
# Nodes (rigid, no armature):
#   wisp              root (the game moves, bobs, scales and turns it: no clip touches it)
#     core            the faceted gold ball                                       glow_core
#     petal_1         the back petal (+Y), a little taller than the other two     glow_petal
#     petal_2         the front-left petal (+X)                                   glow_petal
#     petal_3         the front-right petal (-X)                                  glow_petal
#     muzzle          empty: the bolt leaves here, in front of the seam between petal_2 and petal_3
# A petal is a closed plate with its own inner faces (the Decentraland client ignores doubleSided). Its pivot is at
# its base under the core, and it hinges outwards about the horizontal axis through that pivot.
#
# Clips (glTF animations, sampled at 60 fps, on core and petal_1..3 only, the same channels in all three):
#   idle  2.0 s seamless loop: the petals breathe open a few degrees, the core makes one turn
#   fire  0.35 s one shot: the petals flick open and back, peak at 7/60 s; it starts and ends on idle's frame 0
#   open  0.6 s one shot, the level-2 hatch: the petals fold open and the core swells. It starts on idle's frame 0 and
#         does not come back: the game swaps in the path model when it ends.
import bpy, bmesh, json, math, os, random, shutil, struct, subprocess, sys
from mathutils import Vector, Matrix, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = "ember_bud"
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RENDER = "--render" in ARGS
ONLY = [a for a in ARGS if a in ("hero", "back", "open", "turntable")]   # render just these (default: all)
BUDGET = (100, 250)
BOX = 0.40
MAX_KB = 120
FPS = 60
IDLE_FRAMES, FIRE_FRAMES, FIRE_PEAK, OPEN_FRAMES = 120, 21, 7, 36   # 2.0 s, 0.35 s (peak at 0.117 s), 0.6 s
rnd = random.Random(7)
TAU = math.tau
UP = Vector((0, 0, 1))

# ---- sizes ----
CORE_R = 0.086
# A petal follows a meridian of the core from under it to above its shoulder. Rows from the base up:
#          latitude, half width (degrees of azimuth), edge radius, ridge radius
PETAL_ROWS = ((-50, 52, 0.106, 0.114), (-4, 58, 0.106, 0.119), (36, 40, 0.108, 0.121))
PETAL_IN = (0.095, 0.097)            # the inner faces: edge and ridge radius
PETAL_BASE = (-88, 0.110)            # latitude, radius
PETAL_TIP = (60, 0.134)              # the tips stand off the core, so the three never meet in one point
PIVOT_LAT, PIVOT_R = -82, 0.104
#          name, azimuth of its middle (0 = front, 90 = the wisp's left), extra tip radius
PETALS = (("petal_1", 180, 0.012), ("petal_2", 60, 0.0), ("petal_3", -60, 0.0))
MUZZLE = Vector((0, -0.135, 0))

BREATHE = math.radians(5)            # idle: how far a petal breathes open
FIRE_OPEN = math.radians(26)
HATCH_OPEN = math.radians(float(os.environ.get("BUD_HATCH", 56)))
FIRE_CORE, HATCH_CORE = 1.06, 1.35   # core scale at the peak of fire and at the end of open
HATCH_TURN = math.radians(120)

# Gold (shared/src/spire/wisplook.ts): core #FFD159, petals #FFBF4D. Pale and yellow, never amber.
CORE_RGB, PETAL_RGB = (1, 0.82, 0.35), (1, 0.75, 0.30)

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
    c = (*[lin(v) for v in rgb], 1)
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Roughness"].default_value = 0.7
    b.inputs["Base Color"].default_value = c
    b.inputs["Emission Color"].default_value = c
    b.inputs["Emission Strength"].default_value = strength
    m.diffuse_color = c
    return m

MATS = {"glow_core": mat("glow_core", CORE_RGB, float(os.environ.get("BUD_CORE_GLOW", 1.6))),
        "glow_petal": mat("glow_petal", PETAL_RGB, float(os.environ.get("BUD_GLOW", 0.55)))}

# ---- object helpers ----
def empty(name, pos, parent=None):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.03
    col.objects.link(o)
    o.parent = parent
    o.location = pos
    return o

def mesh(name, bm, material, parent, pivot):
    """bm is in wisp space; the object sits at pivot with no rotation."""
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for v in bm.verts:
        v.co -= pivot
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(MATS[material])
    for p in me.polygons:
        p.use_smooth = False
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    o.parent = parent
    o.location = pivot
    o.rotation_mode = "QUATERNION"
    return o

def ball(lat, az, r):
    """A point on a sphere about the origin. Azimuth 0 is the front (-Y), 90 the wisp's left (+X)."""
    la, a = math.radians(lat), math.radians(az)
    return Vector((r * math.cos(la) * math.sin(a), -r * math.cos(la) * math.cos(a), r * math.sin(la)))

# ---- build ----
root = empty("wisp", (0, 0, 0))

# core: a chunky faceted ball, rings of jittered points on a sphere, hulled
pts = []
for lat, n in ((90, 1), (45, 5), (0, 7), (-45, 5), (-90, 1)):
    off = rnd.uniform(0, 360)
    for i in range(n):
        pts.append(ball(lat, off + (i + rnd.uniform(-0.12, 0.12)) * 360 / n, CORE_R * (1 + rnd.uniform(-0.03, 0.03))))
bm = bmesh.new()
bmesh.ops.convex_hull(bm, input=[bm.verts.new(p) for p in pts])
core = mesh("core", bm, "glow_core", root, Vector((0, 0, 0)))

def petal_mesh(az, tall):
    """A closed plate: an outer shell with a raised ridge, an inner shell, and a rim joining them. Base and tip are
    single points shared by both shells."""
    bm = bmesh.new()
    base = bm.verts.new(ball(PETAL_BASE[0], az, PETAL_BASE[1]))
    tip = bm.verts.new(ball(PETAL_TIP[0] + (4 if tall else 0), az, PETAL_TIP[1] + tall))
    out = [[bm.verts.new(ball(lat, az + s * h, r_ridge if s == 0 else r_edge)) for s in (-1, 0, 1)]
           for lat, h, r_edge, r_ridge in PETAL_ROWS]
    inn = [[bm.verts.new(ball(lat, az + s * h, PETAL_IN[1] if s == 0 else PETAL_IN[0])) for s in (-1, 0, 1)]
           for lat, h, _, _ in PETAL_ROWS]
    for rows in (out, inn):
        for k in (0, 1):
            bm.faces.new((base, rows[0][k], rows[0][k + 1]))
            bm.faces.new((rows[-1][k], tip, rows[-1][k + 1]))
            for a, b in zip(rows, rows[1:]):
                bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    for k in (0, 2):                                     # the rim down each side
        bm.faces.new((base, inn[0][k], out[0][k]))
        bm.faces.new((out[-1][k], inn[-1][k], tip))
        for j in range(len(out) - 1):
            bm.faces.new((out[j][k], inn[j][k], inn[j + 1][k], out[j + 1][k]))
    return bm

petals, HINGE = [], {}
for name, az, tall in PETALS:
    d = ball(0, az, 1)                                   # the way the petal leans when it opens
    petals.append(mesh(name, petal_mesh(az, tall), "glow_petal", root, ball(PIVOT_LAT, az, PIVOT_R)))
    HINGE[name] = UP.cross(d).normalized()               # a positive turn about it takes the tip outwards

muzzle = empty("muzzle", MUZZLE, root)
MODEL = [o for o in bpy.data.objects]
PARTS = [core] + petals                                  # the nodes the clips move

# ---- the three clips. A state is (the three petal angles, the core's turn, the core's scale). ----
def idle_state(f):
    """Frame f of the 2 s loop: frame 120 is frame 0 (the core has made one whole turn)."""
    w = TAU * f / IDLE_FRAMES
    return ([BREATHE * 0.5 * (1 - math.cos(w - 0.7 * i)) for i in range(3)], w, 1 + 0.02 * math.sin(2 * w))

def mix(a, b, k):
    return ([x + (y - x) * k for x, y in zip(a[0], b[0])], a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k)

def fire_state(f):
    """Frame f of the 0.35 s shot: out fast to the peak at FIRE_PEAK, back slower. Frames 0 and 21 are idle frame 0."""
    if f <= FIRE_PEAK:
        k = 1 - (1 - f / FIRE_PEAK) ** 3
    else:
        x = (f - FIRE_PEAK) / (FIRE_FRAMES - FIRE_PEAK)
        k = 1 - x * x * (3 - 2 * x)
    return mix(idle_state(0), ([FIRE_OPEN] * 3, 0.0, FIRE_CORE), k)

def open_state(f):
    """Frame f of the 0.6 s hatch: the petals swing out fast and settle, the core swells behind them."""
    x = f / OPEN_FRAMES
    a = idle_state(0)
    k = 1 - (1 - x) ** 3
    return ([t + (HATCH_OPEN - t) * k for t in a[0]], HATCH_TURN * x * x * (3 - 2 * x),
            a[2] + (HATCH_CORE - a[2]) * x * x * (3 - 2 * x))

def apply(s):
    thetas, turn, swell = s
    core.rotation_quaternion = Quaternion(UP, turn)
    core.scale = (swell,) * 3
    for p, t in zip(petals, thetas):
        p.rotation_quaternion = Quaternion(HINGE[p.name], t)

CLIPS = (("idle", idle_state, IDLE_FRAMES), ("fire", fire_state, FIRE_FRAMES), ("open", open_state, OPEN_FRAMES))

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
apply(idle_state(0))
lo, hi = bounds()
size = hi - lo
print(f"build_{NAME}: {tris} triangles, rest box {size.x:.3f} x {size.y:.3f} x {size.z:.3f} m "
      f"(x {lo.x:+.3f}..{hi.x:+.3f}, y {lo.y:+.3f}..{hi.y:+.3f}, z {lo.z:+.3f}..{hi.z:+.3f})")
if not BUDGET[0] <= tris <= BUDGET[1]:
    raise RuntimeError(f"build_{NAME}: {tris} triangles is outside {BUDGET}")
for clip, fn, last in CLIPS:                             # the box holds through every clip, the hatch included
    for f in range(last + 1):
        apply(fn(f))
        a, b = bounds()
        lo, hi = Vector(map(min, lo, a)), Vector(map(max, hi, b))
size = hi - lo
print(f"build_{NAME}: animated box {size.x:.3f} x {size.y:.3f} x {size.z:.3f} m "
      f"(x {lo.x:+.3f}..{hi.x:+.3f}, y {lo.y:+.3f}..{hi.y:+.3f}, z {lo.z:+.3f}..{hi.z:+.3f})")
if max(size) > BOX + 1e-6:
    raise RuntimeError(f"build_{NAME}: the model is {max(size):.3f} m, over the {BOX} m box")

# ---- bake the clips: one action per node and clip, on NLA tracks named idle, fire and open ----
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 0, IDLE_FRAMES
for clip, fn, last in CLIPS:
    for o in PARTS:
        o.animation_data_create()
        o.animation_data.action = bpy.data.actions.new(f"{clip}_{o.name}")
        for f in range(last + 1):
            apply(fn(f))
            o.keyframe_insert("rotation_quaternion", frame=f)
            o.keyframe_insert("scale", frame=f)
        act = o.animation_data.action
        slot = o.animation_data.action_slot
        o.animation_data.action = None
        track = o.animation_data.nla_tracks.new()
        track.name = clip
        strip = track.strips.new(clip, 0, act)
        strip.name = clip
        if slot and strip.action_slot != slot:
            strip.action_slot = slot
apply(idle_state(0))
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
                          export_optimize_animation_size=False, export_optimize_animation_keep_anim_object=True,
                          export_bake_animation=False, export_skins=False,
                          export_morph=False)

def glb_parts(raw):
    n = struct.unpack_from("<I", raw, 12)[0]
    return json.loads(raw[20:20 + n]), 20 + n + 8        # the JSON and where the binary chunk's data starts

def fix_quaternions(path):
    """The exporter writes every quaternion with w >= 0, so the core's whole turn jumps from q to -q half way round.
    Same rotation, but a player that interpolates without taking the short way would spin the core backwards for a
    frame. Flip the signs in place so each key is on the same side as the one before it."""
    raw = bytearray(open(path, "rb").read())
    gltf, base = glb_parts(raw)
    done = set()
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
                if prev and sum(x * y for x, y in zip(prev, q)) < 0:
                    q = tuple(-x for x in q)
                    struct.pack_into("<4f", raw, at + 16 * k, *q)
                prev = q
    open(path, "wb").write(raw)
fix_quaternions(GLB)

# Read the GLB back: exactly the three clips at their lengths, on the part nodes only, each starting on the rest pose
# (idle's frame 0), with no quaternion flip left in a rotation track.
raw = open(GLB, "rb").read()
gltf, base = glb_parts(raw)
def acc(i):
    a = gltf["accessors"][i]
    bv = gltf["bufferViews"][a["bufferView"]]
    w = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
    vals = struct.unpack_from(f"<{a['count'] * w}f", raw, base + bv.get("byteOffset", 0) + a.get("byteOffset", 0))
    return [vals[k:k + w] for k in range(0, len(vals), w)]
REST = {"translation": [0, 0, 0], "rotation": [0, 0, 0, 1], "scale": [1, 1, 1]}
part_names = {o.name for o in PARTS}
clips = {}
for an in gltf.get("animations", []):
    hit = {}
    for ch in an["channels"]:
        node, path = gltf["nodes"][ch["target"]["node"]], ch["target"]["path"]
        hit.setdefault(node["name"], []).append(path)
        vals = acc(an["samplers"][ch["sampler"]]["output"])
        rest = node.get(path, REST[path])
        if path == "rotation":
            if min(sum(x * y for x, y in zip(p, q)) for p, q in zip(vals, vals[1:])) <= 0:
                raise RuntimeError(f"build_{NAME}: clip {an['name']} flips a quaternion on {node['name']}")
            off = 1 - abs(sum(x * y for x, y in zip(vals[0], rest)))
        else:
            off = max(abs(x - y) for x, y in zip(vals[0], rest))
        if off > 1e-4:
            raise RuntimeError(f"build_{NAME}: clip {an['name']} does not start on the rest pose of {node['name']}")
    t_max = max(gltf["accessors"][sm["input"]]["max"][0] for sm in an["samplers"])
    clips[an["name"]] = (t_max, {k: sorted(v) for k, v in hit.items()})
    print(f"  clip {an['name']:5s} {t_max:.3f} s, {len(an['channels'])} channels on {', '.join(sorted(hit))}")
if sorted(clips) != sorted(c[0] for c in CLIPS):
    raise RuntimeError(f"build_{NAME}: the GLB has animations {sorted(clips)}, want exactly idle, fire and open")
for clip, _, last in CLIPS:
    t_max, hit = clips[clip]
    if abs(t_max - last / FPS) > 1e-3:
        raise RuntimeError(f"build_{NAME}: {clip} is {t_max:.3f} s, want {last / FPS:.3f}")
    if set(hit) != part_names:
        raise RuntimeError(f"build_{NAME}: {clip} moves {sorted(hit)}, want {sorted(part_names)}")
    if hit != clips["idle"][1]:
        raise RuntimeError(f"build_{NAME}: {clip} and idle key different channels")
if any(m.get("doubleSided") for m in gltf["materials"]):
    raise RuntimeError(f"build_{NAME}: a material is doubleSided (the Decentraland client ignores it)")
def tree(i, depth=0):
    nd = gltf["nodes"][i]
    print(f"  node {'  ' * depth}{nd['name']}" + (" (mesh)" if "mesh" in nd else ""))
    for c in nd.get("children", []):
        tree(c, depth + 1)
for i in gltf["scenes"][gltf.get("scene", 0)]["nodes"]:
    tree(i)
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

def pose(s, spin=0.0):
    apply(s)
    root.rotation_euler.z = spin

# ---- the review scene (MODELING.md "Renders"): the same as the three path models ----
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

comp = bpy.data.node_groups.new("bloom", "CompositorNodeTree")
comp.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
n_in, n_glare, n_out = (comp.nodes.new(t) for t in ("CompositorNodeRLayers", "CompositorNodeGlare", "NodeGroupOutput"))
n_glare.inputs["Type"].default_value = "Bloom"
n_glare.inputs["Threshold"].default_value = float(os.environ.get("WISP_THRESH", 0.8))
n_glare.inputs["Strength"].default_value = float(os.environ.get("WISP_BLOOM", 0.6))
n_glare.inputs["Size"].default_value = 0.55
comp.links.new(n_in.outputs["Image"], n_glare.inputs["Image"])
comp.links.new(n_glare.outputs["Image"], n_out.inputs[0])
scene.compositing_node_group = comp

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
    frames = os.path.join(HERE, "_frames")
    if want("hero"):                                    # 3/4 front, the peak of `fire`
        pose(fire_state(FIRE_PEAK))
        view(-35, 12, 1.05)
        shot(os.path.join(HERE, "hero.png"), 1280, 960)
    if want("back"):                                    # the in-game view: behind and 25 degrees above, 1.6 m away
        pose(idle_state(0))
        view(180, 25, 1.6)
        shot(os.path.join(HERE, "back.png"), 1280, 960)
    if want("open"):                                    # four frames of `open`, left to right: 0, 0.2, 0.4 and 0.6 s
        os.makedirs(frames, exist_ok=True)
        view(-35, 22, 1.05)
        names = []
        for i in range(4):
            pose(open_state(OPEN_FRAMES * i / 3))
            names.append(os.path.join(frames, f"open_{i}.png"))
            shot(names[-1], 640, 480)
        ffmpeg(*[x for n in names for x in ("-i", n)], "-filter_complex", "hstack=inputs=4", "-frames:v", "1",
               "-update", "1", os.path.join(HERE, "open.png"))
        shutil.rmtree(frames)
    if want("turntable"):       # 4 s, 30 fps: one spin with `idle` playing and one `fire` at 2 s, faded back like the game
        os.makedirs(frames, exist_ok=True)
        view(0, 12, 1.05)
        shot_s, fade = FIRE_FRAMES / FPS, 0.1
        for f in range(120):
            t = f / 30
            s = idle_state((t * FPS) % IDLE_FRAMES)
            if 2 <= t < 2 + shot_s:
                s = fire_state((t - 2) * FPS)
            elif 2 + shot_s <= t < 2 + shot_s + fade:
                s = mix(idle_state(0), s, (t - 2 - shot_s) / fade)
            pose(s, spin=TAU * f / 120)
            shot(os.path.join(frames, f"{f:03d}.png"), 640, 480)
        ffmpeg("-framerate", "30", "-i", os.path.join(frames, "%03d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p",
               "-crf", "18", os.path.join(HERE, "turntable.mp4"))
        shutil.rmtree(frames)
    print(f"build_{NAME}: rendered {', '.join(ONLY) or 'all'}")
