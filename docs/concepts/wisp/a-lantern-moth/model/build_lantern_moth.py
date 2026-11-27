# Builds the "Lantern Moth" (lantern_moth.glb), the wisp's look on the SWARM path, from scratch in Blender and exports
# it next to this file, with its two animation clips.
#   blender -b --factory-startup --python-exit-code 1 --python build_lantern_moth.py -- [render|stills] [front]
# With `render` after --, it also writes hero.png, back.png and turntable.mp4 (needs ffmpeg). `stills` skips the
# turntable. `front` adds _front.png, a head-on review shot.
# See ../../MODELING.md ("Round 2") and ../../variant-a-lantern-moth.png.
#
# Metres, scale 1. Origin = the centre of the glowing body. Blender is Z-up and the moth faces -Y; the GLB is Y-up and
# the moth faces +Z. Its left is +X. Every part is rigid, with its pivot where it turns. The wings' 20 degree sweep is
# baked into the meshes; the GLB's node transforms are idle's frame 0 (a couple of degrees off identity).
#
# Colours: the Swarm path's honey-lime (WISP_COLOURS.swarm in shared/src/spire/wisplook.ts), baked in. The game does
# not repaint the model, but glowing materials keep the glow_ prefix so it can flash them.
#
# Nodes (all direct children of `wisp`):
#   core                    the faceted body             glow_core, glow_core_hi, glow_core_lo
#   eye_L, eye_R            small pale glowing eyes      glow_eye
#   antenna_L, antenna_R    stalk and feather, pivot at the base on the head   brass, glow_edge
#   wing_FL, wing_FR        fore (upper) wings, pivot at the wing root         glow_wing, glow_edge
#   wing_HL, wing_HR        hind (lower) wings, pivot at the wing root         glow_wing, glow_edge
#   tail                    the tail tip, pivot at its base                    glow_edge
#   muzzle                  empty between the antennae: the bolt leaves here
#
# Clips (60 fps samples, on the wings, antennae and tail only; `wisp`, core, eyes and muzzle never move):
#   idle   2.0 s, loops: the wings flutter (5 beats), the antennae sway (1), the tail pulses (2)
#   fire   0.35 s, one shot: the wings flare open and the tail pops, peak at 0.12 s. Starts and ends on idle's frame 0.
import bpy, bmesh, json, math, os, random, struct, subprocess, sys
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = "lantern_moth"
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RENDER = "render" in ARGS or "stills" in ARGS or "front" in ARGS
TURNTABLE = "render" in ARGS
BOX, SPAN = 0.40, 0.50           # every pose fits a box this big, except the wings: they may span SPAN across (X)
BUDGET = (200, 600)              # triangles
MAX_KB = 120                     # the GLB
FPS = 60                         # 0.35 s is a whole number of frames at 60, not at 30
IDLE_S, FIRE_S, FIRE_PEAK_S = 2.0, 0.35, 0.12
rnd = random.Random(3)

# ---- sizes ----
BODY_R = (0.100, 0.096, 0.108, 0.114)       # half width, half depth, height above the centre, depth below it
REST_SWEEP = 20                             # the wings are built swept this far back (degrees)
FLARE_SWEEP, FLARE_SPREAD = 26, 9           # the firing pose: forward of rest, and spread
#          root (left side),      length, rise (degrees above level), outline scale
WINGS = {
    "F": ((0.030, 0.062, 0.028), 0.228, 28, 1.0),
    "H": ((0.028, 0.064, -0.030), 0.175, -40, 0.9),
}
# a wing's outline, seen from behind: (along the wing, across it), as shares of its length. Fat near the tip.
WING_OUTLINE = [(0.0, 0.0), (0.20, 0.15), (0.52, 0.30), (0.80, 0.27), (1.0, 0.06), (0.84, -0.13), (0.52, -0.19), (0.20, -0.11)]
EDGE = 0.055                                # width of the glowing rim, as a share of the wing's length
ANT_BASE, ANT_TIP = Vector((0.036, -0.034, 0.094)), Vector((0.094, -0.060, 0.190))
TAIL_BASE, TAIL_TIP = Vector((0.0, 0.030, -0.098)), Vector((0.0, 0.052, -0.176))
MUZZLE = (0.0, -0.085, 0.135)
EYE_R = 0.014

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---- materials ----
def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hexrgb(h):
    return [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]

def mix(a, b, t):
    return [x + (y - x) * t for x, y in zip(a, b)]

def mat(name, rgb, emit=0.0, rough=0.6, alpha=1.0, metal=0.0):
    """rgb is sRGB (0..1). Glow materials are named glow_*: the game may flash those white."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = alpha == 1.0 and not name.startswith("glow_e")
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Alpha"].default_value = alpha
    if alpha < 1.0:
        m.surface_render_method = "BLENDED"          # the GLB gets alphaMode BLEND
    m["emit"] = emit
    paint(m, rgb)
    return m

def paint(m, rgb):
    c = (*[lin(x) for x in rgb], 1)
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = c
    m.diffuse_color = c
    if m["emit"]:
        b.inputs["Emission Color"].default_value = c
        b.inputs["Emission Strength"].default_value = m["emit"]

WHITE = [1, 1, 1]
SWARM = {"core": [0.9, 1, 0.45], "halo": [0.78, 0.95, 0.3]}     # WISP_COLOURS.swarm

def glow_colours(core, halo):
    """The glow materials from the path's core and halo colours. The body's three tones stay close together, so the
    gem facets read but nothing leaves the honey-lime family (round 1's pale facets went cream)."""
    return {
        "glow_core": core,                           # the body
        "glow_core_hi": mix(core, WHITE, 0.14),      # its upper facets: a touch paler
        "glow_core_lo": [x * 0.90 for x in core],    # its facets that face down or away: a touch deeper
        "glow_wing": mix(halo, WHITE, 0.25),         # translucent wing panels: pale
        "glow_edge": halo,                           # wing rims, antenna feathers, tail tip
        "glow_eye": mix(core, WHITE, 0.82),          # the eyes: nearly white, the brightest thing on the face
    }

_g = glow_colours(SWARM["core"], SWARM["halo"])
MATS = {
    "glow_core": mat("glow_core", _g["glow_core"], emit=1.6, rough=0.45),
    "glow_core_hi": mat("glow_core_hi", _g["glow_core_hi"], emit=1.85, rough=0.45),
    "glow_core_lo": mat("glow_core_lo", _g["glow_core_lo"], emit=1.3, rough=0.45),
    "glow_wing": mat("glow_wing", _g["glow_wing"], emit=1.5, rough=0.5, alpha=0.55),
    "glow_edge": mat("glow_edge", _g["glow_edge"], emit=2.6, rough=0.5),
    "glow_eye": mat("glow_eye", _g["glow_eye"], emit=5.0, rough=0.3),
    "brass": mat("brass", hexrgb("#7E8440"), rough=0.7),                 # antenna stalks: a green-leaning brass
}

# ---- helpers: every mesh is built in world space, then moved so its origin is the pivot ----
root = bpy.data.objects.new("wisp", None)
root.empty_display_size = 0.05
scene.collection.objects.link(root)
PARTS = {}

def obj(name, bm, mats, pivot):
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
    # Two-sided parts (the wings, the glowing edges) get real back faces: the Decentraland client ignores the glTF
    # doubleSided flag, so a mirrored wing seen from behind vanished. The materials then export single-sided.
    two = {i for i, m in enumerate(mats) if not MATS[m].use_backface_culling}
    faces = [f for f in bm.faces if f.material_index in two]
    if faces:
        dup = bmesh.ops.duplicate(bm, geom=faces)["geom"]
        bmesh.ops.reverse_faces(bm, faces=[g for g in dup if isinstance(g, bmesh.types.BMFace)])
    pv = Vector(pivot)
    for v in bm.verts:
        v.co -= pv
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(MATS[m])
    for p in me.polygons:
        p.use_smooth = False                          # flat facets
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o.parent = root
    o.location = pv
    PARTS[name] = o
    return o

def hull(bm, pts, mi=0):
    before = set(bm.faces)
    vs = [bm.verts.new(p) for p in pts]
    res = bmesh.ops.convex_hull(bm, input=vs)
    junk = list({g for g in list(res["geom_interior"]) + list(res["geom_unused"]) if isinstance(g, bmesh.types.BMVert)})
    if junk:
        bmesh.ops.delete(bm, geom=junk, context="VERTS")
    faces = [f for f in bm.faces if f not in before]
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    for f in faces:
        f.material_index = mi
    return faces

def body_point(az, el, k=1.0):
    """A point of the body's surface. az: degrees from the front (-Y) towards its left (+X); el: up."""
    a, e = math.radians(az), math.radians(el)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    return Vector((BODY_R[0] * d.x, BODY_R[1] * d.y, (BODY_R[2] if d.z >= 0 else BODY_R[3]) * d.z)) * k

# ---- core: a plump gem. Rings of points on an egg, hulled; the upper facets get the paler material ----
bm = bmesh.new()
pts = [Vector((0, 0, BODY_R[2] * 0.97)), Vector((0, 0, -BODY_R[3] * 0.93))]
for el, n, off in ((56, 5, 36), (22, 8, 0), (-14, 8, 22), (-46, 6, 30), (-72, 4, 0)):
    for i in range(n):
        pts.append(body_point(off + i * 360 / n + rnd.uniform(-7, 7), el + rnd.uniform(-5, 5), 1 + rnd.uniform(-0.03, 0.03)))
for f in hull(bm, pts):
    f.normal_update()
    # a baked light from above, a touch to its left and behind (the side the camera sees), with some jitter per
    # facet so the tones break up like a cut gem instead of banding
    k = f.normal.dot(Vector((0.3, 0.25, 0.92)).normalized()) + rnd.uniform(-0.28, 0.28)
    f.material_index = 1 if k > 0.5 else 2 if k < -0.2 else 0
core = obj("core", bm, ["glow_core", "glow_core_hi", "glow_core_lo"], (0, 0, 0))

# ---- eyes: small pale glowing beads, half sunk in the front of the body ----
for side, s in (("L", 1), ("R", -1)):
    c = body_point(s * 31, 14, 0.97)
    bm = bmesh.new()
    r = EYE_R
    pts = [c + Vector((0, 0, r)), c - Vector((0, 0, r))]
    for el, n, off in ((35, 5, 0), (-35, 5, 36)):
        for i in range(n):
            a, e = math.radians(off + i * 360 / n), math.radians(el)
            pts.append(c + Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))) * r)
    hull(bm, pts)
    obj(f"eye_{side}", bm, ["glow_eye"], c)

# ---- antennae: a thin stalk, and a feather of barbs on its upper part (flat, folded into a shallow V) ----
def antenna(bm, s):
    base, tip = Vector((s * ANT_BASE.x, ANT_BASE.y, ANT_BASE.z)), Vector((s * ANT_TIP.x, ANT_TIP.y, ANT_TIP.z))
    up = (tip - base).normalized()
    out = Vector((s, 0, 0))
    out = (out - up * out.dot(up)).normalized()       # across the feather
    back = up.cross(out) * s                          # behind it
    # the stalk: a three-sided spike from inside the head to the tip
    r0, lo = 0.0065, base - up * 0.02
    ring = [lo + (out * math.cos(a) + back * math.sin(a)) * r0 for a in (math.radians(90), math.radians(210), math.radians(330))]
    top = bm.verts.new(tip)
    rv = [bm.verts.new(p) for p in ring]
    for i in range(3):
        f = bm.faces.new((rv[i], rv[(i + 1) % 3], top))
        f.material_index = 0
    bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if top in f.verts])
    # the feather: barbs on both sides, each a triangle whose tip points up and out. The outer side has longer barbs.
    L = (tip - base).length
    spine = lambda t: base + up * (L * t)
    for side_k, reach in ((1, 0.036), (-1, 0.024)):
        for t0, t1, w in ((0.34, 0.60, 1.0), (0.52, 0.78, 0.92), (0.70, 0.93, 0.72), (0.86, 1.06, 0.42)):
            a, b = spine(t0), spine(min(t1, 1.0))
            p = spine(t1 + 0.05) + out * (side_k * reach * w) + back * 0.008
            f = bm.faces.new((bm.verts.new(a), bm.verts.new(p), bm.verts.new(b)))
            f.material_index = 1
    return base

for side, s in (("L", 1), ("R", -1)):
    bm = bmesh.new()
    pv = antenna(bm, s)
    obj(f"antenna_{side}", bm, ["brass", "glow_edge"], pv)

# ---- wings: a flat faceted panel with a glowing rim. Built in the wing's own frame, then stood at the root ----
def wing_frame(root_pt, rise, s, sweep=REST_SWEEP):
    """The wing's axes at rest: `along` (root to tip), `across` (in the wing's plane) and `face` (its normal, backwards)."""
    r, w = math.radians(rise), math.radians(sweep)
    along = Vector((s * math.cos(r) * math.cos(w), math.cos(r) * math.sin(w), math.sin(r)))
    face = Vector((-s * math.sin(w), math.cos(w), 0))
    across = face.cross(along) * s
    return Vector((s * root_pt[0], root_pt[1], root_pt[2])), along, across, face

def wing(bm, root_pt, length, rise, k, s):
    o, along, across, face = wing_frame(root_pt, rise, s)
    P = lambda u, v, lift=0.0: o + along * (u * length) + across * (v * length * k) + face * lift
    outer = [P(u, v) for u, v in WING_OUTLINE]
    cu = sum(u for u, _ in WING_OUTLINE) / len(WING_OUTLINE)
    cv = sum(v for _, v in WING_OUTLINE) / len(WING_OUTLINE)
    n = len(WING_OUTLINE)
    inner = []
    for i, (u, v) in enumerate(WING_OUTLINE):
        du, dv = cu - u, (cv - v) * k
        d = math.hypot(du, dv)
        e = EDGE * (0.45 if i == 0 else 1.0)          # the rim thins out at the root
        inner.append(P(u + du / d * e, v + dv / d * e / k, 0.004))
    ov, iv = [bm.verts.new(p) for p in outer], [bm.verts.new(p) for p in inner]
    for i in range(n):                                # the rim
        j = (i + 1) % n
        bm.faces.new((ov[i], ov[j], iv[j], iv[i])).material_index = 1
    # the panel: a fan from two raised points on the wing's midline, so its facets tilt and catch the light apart
    m1, m2 = bm.verts.new(P(0.36, 0.05, 0.013)), bm.verts.new(P(0.68, 0.07, 0.011))
    near = {0: m1, 1: m1, 2: m1, 3: m2, 4: m2, 5: m2, 6: m1, 7: m1}
    for i in range(n):
        j = (i + 1) % n
        if near[i] is near[j]:
            bm.faces.new((iv[i], iv[j], near[i])).material_index = 0
        else:
            bm.faces.new((iv[i], iv[j], near[j], near[i])).material_index = 0
    return o

for key, (root_pt, length, rise, k) in WINGS.items():
    for side, s in (("L", 1), ("R", -1)):
        bm = bmesh.new()
        pv = wing(bm, root_pt, length, rise, k, s)
        obj(f"wing_{key}{side}", bm, ["glow_wing", "glow_edge"], pv)

# ---- tail tip: a short five-sided spike under the back of the body ----
bm = bmesh.new()
ax = (TAIL_TIP - TAIL_BASE).normalized()
u = ax.orthogonal().normalized()
v = ax.cross(u)
top = TAIL_BASE - ax * 0.03                            # starts inside the body
rim = [bm.verts.new(top + (u * math.cos(i * math.tau / 5) + v * math.sin(i * math.tau / 5)) * 0.034) for i in range(5)]
mid = [bm.verts.new(TAIL_BASE + ax * 0.012 + (u * math.cos((i + 0.5) * math.tau / 5) + v * math.sin((i + 0.5) * math.tau / 5)) * 0.03) for i in range(5)]
apex = bm.verts.new(TAIL_TIP)
for i in range(5):
    j = (i + 1) % 5
    bm.faces.new((rim[i], rim[j], mid[i]))
    bm.faces.new((mid[i], rim[j], mid[j]))
    bm.faces.new((mid[i], mid[j], apex))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
obj("tail", bm, ["glow_edge"], TAIL_BASE)

muzzle = bpy.data.objects.new("muzzle", None)
muzzle.empty_display_size = 0.03
scene.collection.objects.link(muzzle)
muzzle.parent = root
muzzle.location = MUZZLE

# ---- poses and clips ----
MOVING = [f"wing_{k}{side}" for k in "FH" for side in "LR"] + ["antenna_L", "antenna_R", "tail"]
for n in MOVING:
    PARTS[n].rotation_mode = "QUATERNION"

def pose(flare=0.0, flap=0.0, sway=0.0, pulse=0.0):
    """flare 0..1 = the firing pose. flap = extra wing sweep in degrees (positive: back). sway = antennae, degrees.
    pulse = tail scale offset. Only the part nodes move, never `wisp`."""
    for key in ("F", "H"):
        for side, s in (("L", 1), ("R", -1)):
            sweep = flap * (1.0 if key == "F" else 0.8) - FLARE_SWEEP * flare
            spread = FLARE_SPREAD * flare * (1 if key == "F" else -1)
            # spread turns the wing in its own plane, sweep turns it about the vertical: spread first
            face = Vector((-s * math.sin(math.radians(REST_SWEEP)), math.cos(math.radians(REST_SWEEP)), 0))
            q = Matrix.Rotation(math.radians(s * sweep), 4, "Z") @ Matrix.Rotation(math.radians(s * spread), 4, face)
            PARTS[f"wing_{key}{side}"].rotation_quaternion = q.to_quaternion()
    for side, s in (("L", 1), ("R", -1)):
        q = Matrix.Rotation(math.radians(s * sway * 0.6), 4, "Y") @ Matrix.Rotation(math.radians(sway - 14 * flare), 4, "X")
        PARTS[f"antenna_{side}"].rotation_quaternion = q.to_quaternion()
    PARTS["tail"].scale = (1 + pulse,) * 3
    bpy.context.view_layer.update()

def idle_at(t):
    """The idle pose t seconds in. Every term makes whole turns in IDLE_S, so the clip loops."""
    return dict(flap=16 * math.sin(math.tau * 2.5 * t) - 2, sway=5 * math.sin(math.tau * 0.5 * t + 0.8),
                pulse=0.12 * math.sin(math.tau * t))

def fire_at(t):
    """The firing pose t seconds in: idle's frame 0, with the wings snapping open (fast out, slow back)."""
    if t < FIRE_PEAK_S:
        k = 1 - (1 - t / FIRE_PEAK_S) ** 3
    else:
        k = 0.5 + 0.5 * math.cos(math.pi * min(1.0, (t - FIRE_PEAK_S) / (FIRE_S - FIRE_PEAK_S)))
    p = idle_at(0)
    return dict(p, flare=k, pulse=p["pulse"] + 0.18 * k)

CLIPS = {"idle": (idle_at, round(IDLE_S * FPS)), "fire": (fire_at, round(FIRE_S * FPS))}

def bounds():
    lo, hi = Vector((9, 9, 9)), Vector((-9, -9, -9))
    for o in PARTS.values():
        for vert in o.data.vertices:
            p = o.matrix_world @ vert.co
            lo, hi = Vector(map(min, lo, p)), Vector(map(max, hi, p))
    return lo, hi

# ---- checks ----
tris = 0
print(f"build_{NAME}: nodes")
print(f"  {root.name}")
for o in sorted(root.children, key=lambda o: o.name):
    if o.type == "MESH":
        n = len(o.data.polygons)
        tris += n
        print(f"    {o.name:10s} {n:3d} tris  pivot ({o.location.x:+.3f}, {o.location.y:+.3f}, {o.location.z:+.3f})  {', '.join(m.name for m in o.data.materials)}")
    else:
        print(f"    {o.name:10s} empty     at    ({o.location.x:+.3f}, {o.location.y:+.3f}, {o.location.z:+.3f})")
print(f"build_{NAME}: {tris} triangles")
if not BUDGET[0] <= tris <= BUDGET[1]:
    raise RuntimeError(f"build_{NAME}: {tris} triangles is outside {BUDGET}")
pose()
lo, hi = bounds()
print(f"  rest         size {hi.x - lo.x:.3f} {hi.y - lo.y:.3f} {hi.z - lo.z:.3f}")
for clip, (fn, frames) in CLIPS.items():
    lo, hi = Vector((9, 9, 9)), Vector((-9, -9, -9))
    for f in range(frames + 1):
        pose(**fn(f / FPS))
        a, b = bounds()
        lo, hi = Vector(map(min, lo, a)), Vector(map(max, hi, b))
    size = hi - lo
    print(f"  {clip:12s} x {lo.x:+.3f}..{hi.x:+.3f}  y {lo.y:+.3f}..{hi.y:+.3f}  z {lo.z:+.3f}..{hi.z:+.3f}  size {size.x:.3f} {size.y:.3f} {size.z:.3f}")
    if size.x > SPAN + 1e-6 or max(size.y, size.z) > BOX + 1e-6:
        raise RuntimeError(f"build_{NAME}: the {clip} clip sweeps {size.x:.3f} x {size.y:.3f} x {size.z:.3f} m, over {SPAN} x {BOX} x {BOX}")
pose()
cl, ch = [min(v.co[k] for v in core.data.vertices) for k in range(3)], [max(v.co[k] for v in core.data.vertices) for k in range(3)]
print(f"  core: {ch[0] - cl[0]:.3f} wide, {ch[1] - cl[1]:.3f} deep, {ch[2] - cl[2]:.3f} tall")

# ---- bake the clips: one action per part and clip, each on an NLA track named after the clip. The exporter merges
# the tracks of the same name into one glTF animation ----
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 0, max(n for _, n in CLIPS.values())
# sample every pose first, while nothing is animated: once a part has a track, Blender's own evaluation can overwrite
# a pose set by hand before it is keyed (it did: fire's first key came out as idle's frame 1)
SAMPLES = {}
for clip, (fn, frames) in CLIPS.items():
    for f in range(frames + 1):
        pose(**fn(f / FPS))
        for n in MOVING:
            o = PARTS[n]
            SAMPLES[clip, n, f] = tuple(o.scale) if n == "tail" else tuple(o.rotation_quaternion)
pose()
for clip, (fn, frames) in CLIPS.items():
    for n in MOVING:
        o = PARTS[n]
        act = bpy.data.actions.new(f"{clip}_{n}")
        path = "scale" if n == "tail" else "rotation_quaternion"
        ad = o.animation_data or o.animation_data_create()
        ad.action = act
        for i in range(len(SAMPLES[clip, n, 0])):
            fc = act.fcurve_ensure_for_datablock(o, path, index=i)
            fc.keyframe_points.add(frames + 1)
            for f in range(frames + 1):
                kp = fc.keyframe_points[f]
                kp.co = (f, SAMPLES[clip, n, f][i])
                kp.interpolation = "LINEAR"
            fc.update()
        ad.action = None
        track = ad.nla_tracks.new()
        track.name = clip
        strip = track.strips.new(clip, 0, act)
        strip.action_slot = act.slots[0]
for n in MOVING:                                      # idle plays on top, so frame 0 below is idle's
    PARTS[n].animation_data.nla_tracks["fire"].mute = True
scene.frame_set(0)                                    # the GLB's rest pose = idle frame 0

# ---- export ----
GLB = os.path.join(HERE, f"{NAME}.glb")
for o in bpy.data.objects:
    o.select_set(True)
bpy.context.view_layer.objects.active = root
for m in MATS.values():
    m.use_backface_culling = True                     # back faces are real geometry now (see obj)
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_apply=True, export_animations=True,
                          export_animation_mode="NLA_TRACKS", export_force_sampling=True, export_frame_step=1,
                          export_frame_range=False, export_yup=True, export_cameras=False, export_lights=False,
                          export_extras=False, export_texcoords=False, export_tangents=False)
kb = os.path.getsize(GLB) / 1024
print(f"build_{NAME}: wrote {GLB} ({kb:.1f} KB)")
if kb > MAX_KB:
    raise RuntimeError(f"build_{NAME}: the GLB is {kb:.1f} KB, over {MAX_KB}")

# read the GLB back: exactly the two clips, the right lengths, on part nodes only
with open(GLB, "rb") as fh:
    fh.seek(12)
    n = struct.unpack("<I", fh.read(4))[0]
    fh.seek(4, 1)
    gltf = json.loads(fh.read(n))
    fh.seek(8, 1)
    blob = fh.read()

def ends(acc):
    """The first and last value of an accessor of float vectors."""
    a = gltf["accessors"][acc]
    k = {"VEC3": 3, "VEC4": 4}[a["type"]]
    at = gltf["bufferViews"][a["bufferView"]].get("byteOffset", 0) + a.get("byteOffset", 0)
    return struct.unpack_from(f"<{k}f", blob, at), struct.unpack_from(f"<{k}f", blob, at + (a["count"] - 1) * k * 4)

START = {}                                            # (node, path) -> the pose every clip must start and end on
names = [a.get("name") for a in gltf.get("animations", [])]
if sorted(names) != sorted(CLIPS):
    raise RuntimeError(f"build_{NAME}: the GLB has animations {names}, wanted {list(CLIPS)}")
for a in gltf["animations"]:
    length = max(gltf["accessors"][s["input"]]["max"][0] for s in a["samplers"])
    start = min(gltf["accessors"][s["input"]]["min"][0] for s in a["samplers"])
    targets = {}
    for c in a["channels"]:
        targets.setdefault(gltf["nodes"][c["target"]["node"]]["name"], []).append(c["target"]["path"])
    print(f"build_{NAME}: clip {a['name']}: {start:.3f}..{length:.3f} s, " + ", ".join(f"{k} ({'/'.join(sorted(v))})" for k, v in sorted(targets.items())))
    want = CLIPS[a["name"]][1] / FPS
    if start != 0 or abs(length - want) > 1e-4:
        raise RuntimeError(f"build_{NAME}: clip {a['name']} runs {start}..{length} s, wanted 0..{want}")
    for c in a["channels"]:
        nd = gltf["nodes"][c["target"]["node"]]
        key = (nd["name"], c["target"]["path"])
        rest = nd.get(key[1], (1, 1, 1) if key[1] == "scale" else (0, 0, 0, 1))
        for v in (*ends(a["samplers"][c["sampler"]]["output"]), rest):
            ref = START.setdefault(key, v)
            if max(abs(x - y) for x, y in zip(v, ref)) > 1e-4:
                raise RuntimeError(f"build_{NAME}: clip {a['name']}, {key}: {v} is not the idle frame 0 pose {ref}")
    if set(targets) != set(MOVING):
        raise RuntimeError(f"build_{NAME}: clip {a['name']} moves {sorted(targets)}, wanted {sorted(MOVING)}")

# the .blend opens on idle: fire sits muted on its own track. Renders below pose the parts directly, so mute both.
for n in MOVING:
    PARTS[n].animation_data.nla_tracks["fire"].mute = True
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, f"{NAME}.blend"))
for n in MOVING:
    for tr in PARTS[n].animation_data.nla_tracks:
        tr.mute = True

# ---- review renders (the setup MODELING.md asks for, the same for all three variants) ----
if RENDER:
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 64
    scene.view_settings.view_transform = "Filmic"      # AgX washes the glow out to cream; Filmic keeps the colour
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (*[lin(x) for x in hexrgb("#0b101b")], 1)
    scene.world = world

    # camera and lights hang on one rig that turns about the wisp, so every view has the key at the upper left
    rig = bpy.data.objects.new("rig", None)
    scene.collection.objects.link(rig)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens, cam.data.sensor_width = 50, 36
    cam.data.clip_start = 0.05
    scene.collection.objects.link(cam)
    cam.parent = rig
    scene.camera = cam

    def light(name, hexc, energy, loc, size):
        l = bpy.data.lights.new(name, "AREA")
        l.color = [lin(x) for x in hexrgb(hexc)]
        l.energy, l.size = energy, size
        o = bpy.data.objects.new(name, l)
        o.location = loc
        o.rotation_euler = (-Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(o)
        o.parent = rig
    # rig space: the camera looks along +Y from -Y; +X is the camera's right
    light("key", "#8cbfff", 5, (-0.9, -0.9, 1.1), 0.6)        # upper left, cool blue
    light("rim", "#3fe0f5", 3, (0.8, 1.0, 0.35), 0.4)         # behind right, faint cyan

    def view(az, el, dist):
        """az: degrees round from the front (0 = in front of the wisp, 180 = behind it); el: degrees above level."""
        rig.rotation_euler = (0, 0, math.radians(az))
        e = math.radians(el)
        cam.location = (0, -dist * math.cos(e), dist * math.sin(e))
        cam.rotation_euler = (-Vector(cam.location)).to_track_quat("-Z", "Y").to_euler()

    # bloom in the compositor
    tree = bpy.data.node_groups.new("bloom", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    rl, glare, out = tree.nodes.new("CompositorNodeRLayers"), tree.nodes.new("CompositorNodeGlare"), tree.nodes.new("NodeGroupOutput")
    glare.inputs["Type"].default_value = "Bloom"
    glare.inputs["Threshold"].default_value = 0.7
    glare.inputs["Strength"].default_value = 0.55
    glare.inputs["Size"].default_value = 0.45
    tree.links.new(rl.outputs["Image"], glare.inputs["Image"])
    tree.links.new(glare.outputs["Image"], out.inputs[0])
    scene.compositing_node_group = tree

    def shot(path, w, h):
        scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = w, h, 100
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)

    def ffmpeg(*a):
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *a], check=True)

    HERO = dict(az=35, el=12, dist=0.92)
    tmp = os.path.join(HERE, "_frames")
    os.makedirs(tmp, exist_ok=True)

    # 1. hero: 3/4 front, the peak of the fire clip
    pose(**fire_at(FIRE_PEAK_S))
    view(**HERO)
    shot(os.path.join(HERE, "hero.png"), 1280, 960)

    # 2. back: the in-game view, idle frame 0
    pose(**idle_at(0))
    view(az=180, el=25, dist=1.6)
    shot(os.path.join(HERE, "back.png"), 1280, 960)

    if "front" in ARGS:                                               # review only: do the eyes read head-on?
        view(az=0, el=5, dist=0.92)
        shot(os.path.join(HERE, "_front.png"), 1280, 960)

    # 3. turntable: 4 s, one full turn, playing idle with one fire at the 2 s mark
    N = 120 if TURNTABLE else 0
    for f in range(N):
        t = f / 30
        pose(**(idle_at(t) if t < 2 else fire_at(t - 2) if t < 2 + FIRE_S else idle_at(t - 2 - FIRE_S)))
        view(az=35 + 360 * f / N, el=12, dist=0.92)
        shot(os.path.join(tmp, f"t_{f:03d}.png"), 640, 480)
    if TURNTABLE:
        ffmpeg("-framerate", "30", "-i", os.path.join(tmp, "t_%03d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17",
               "-movflags", "+faststart", os.path.join(HERE, "turntable.mp4"))
    for fn in os.listdir(tmp):
        os.remove(os.path.join(tmp, fn))
    os.rmdir(tmp)
    pose()
    print(f"build_{NAME}: rendered hero.png, back.png" + (", turntable.mp4" if TURNTABLE else ""))
