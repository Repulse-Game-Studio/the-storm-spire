# The Shardling's animation clips (run inside Blender after build_shardling.py; it can be re-run on its own).
# Makes one action per clip of ../CONTRACT.md (5 clips, 30 fps, rigid object keys on every frame), one slot per
# animated object, plus a muted NLA track per clip on every object. export_shardling.py writes them into the GLB.
# The method is the Tempest Titan's (docs/concepts/boss/tempest-titan/model/anim_titan.py).
#
# How a clip is described: a pose is a dict of offsets from the REST pose (= frame 0 of `chase` = the model as
# built, leaning LEAN degrees forward), e.g. {"rig.z": 0.08, "fi.x": 0.1}. Keys are "<object>.<channel>":
#   channels  x y z (metres), rx ry rz (degrees, Blender XYZ euler), s (uniform scale offset), sx sy sz
#   objects   rig body core funnel ring_N tip rock, and the fists: "fi.x" poses both as mirror images; "fi_L.x" /
#             "fi_R.x" pose one, still written for the LEFT fist (the right one gets the mirror image)
#   axes      Blender's: +Z up, the Shardling faces -Y, its left is +X. rx > 0 leans forward.
#   "rock.k"  pushes the rock outwards along its orbit radius (1 = twice the radius)
# The funnel rings, the tip, the rock's orbit and its tumble spin in every clip: a clip gives their speed (turns
# per second) at its start and its end and always turns them a whole number of times, so every clip starts AND
# ends on the rest angles and the clips chain without a jump.
import bpy, math
from mathutils import Vector

FPS = 30
LEAN = 12.0            # degrees the whole creature leans forward at rest (it is always chasing)
scene = bpy.context.scene
OB = bpy.data.objects
SIDES = (("L", 1), ("R", -1))
RINGS = ["ring_1", "ring_2", "ring_3"]

# The animated nodes and their channels (L location, R rotation, S scale). Every clip keys all of them, also the
# ones it leaves at rest, so switching clips in the engine always puts every node back.
CHANNELS = {"rig": "LR", "body": "LRS", "core": "LRS", "fist_L": "LR", "fist_R": "LR", "funnel": "LRS",
            "ring_1": "LR", "ring_2": "LR", "ring_3": "LR", "tip": "LR", "orbit": "R", "rock": "LR"}

# ---------------------------------------------------------------- rest pose (kept on the objects, so re-runs work)
for name in CHANNELS:
    o = OB[name]
    if o.animation_data:
        o.animation_data_clear()
    if "rest_loc" not in o:
        o["rest_loc"], o["rest_rot"] = list(o.location), list(o.rotation_euler)
        if name == "rig":
            o["rest_rot"] = [math.radians(LEAN), 0.0, 0.0]
    o.location, o.rotation_euler, o.scale = o["rest_loc"], o["rest_rot"], (1, 1, 1)
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
REST = {n: (Vector(OB[n]["rest_loc"]), Vector(OB[n]["rest_rot"])) for n in CHANNELS}

# ---------------------------------------------------------------- poses
def mix(a, b, k):
    return {key: a.get(key, 0.0) * (1 - k) + b.get(key, 0.0) * k for key in set(a) | set(b)}

def add(*poses):
    out = {}
    for p in poses:
        for key, v in p.items():
            out[key] = out.get(key, 0.0) + v
    return out

EASE = {
    "lin": lambda u: u,
    "io": lambda u: u * u * (3 - 2 * u),                    # ease in and out
    "in": lambda u: u * u,                                   # starts slow, arrives at full speed
    "out": lambda u: 1 - (1 - u) ** 2,                       # leaves at full speed, settles
    "out3": lambda u: 1 - (1 - u) ** 3,
}

def seq(*keys):
    """Key poses (time in seconds, pose, ease used to arrive at it) -> a function of time."""
    def at(t):
        if t <= keys[0][0]:
            return dict(keys[0][1])
        for (t0, p0, _), (t1, p1, e) in zip(keys, keys[1:]):
            if t <= t1:
                return mix(p0, p1, EASE[e]((t - t0) / (t1 - t0)))
        return dict(keys[-1][1])
    return at

def wave(t, hz, phase=0.0):
    return math.sin(math.tau * (hz * t + phase))

def hump(t, T, n=1):
    """0 at the clip's start and end, 1 in between (n times), flat at t = 0."""
    return (1 - math.cos(math.tau * n * t / T)) / 2

# ---------------------------------------------------------------- spins (turns per second)
SPIN = RINGS + ["tip", "orbit", "rock"]
SP_CHASE = dict(zip(SPIN, (1, 2, 3, 3, 1, 1)))     # the lower, smaller rings turn faster: the corkscrew winds down
SP_FUSE0 = {k: 2 * v for k, v in SP_CHASE.items()}  # the fuse starts at twice the chase speed...
SP_FUSE1 = dict(zip(SPIN, (4, 6, 8, 8, 4, 4)))     # ...and ends faster still
SP_STOP = {k: 0 for k in SPIN}

def spin_angle(w0, w1, T, t, turns=None):
    """Angle (in turns) after t seconds of a spin that starts at w0 and ends at w1 turns per second and makes a
    whole number of turns over T seconds. turns=0: it stalls and comes back to where it was."""
    if w0 == w1 and turns is None and abs(w0 * T - round(w0 * T)) < 1e-6:
        return w0 * t
    n = turns if turns is not None else max(1, round((w0 + w1) / 2 * T))
    u = t / T
    return (u ** 3 - 2 * u * u + u) * w0 * T + (-2 * u ** 3 + 3 * u * u) * n + (u ** 3 - u * u) * w1 * T

# ---------------------------------------------------------------- pose -> channel values
def channels(p, turns):
    """Channel values of every animated node for pose p and spin angles `turns` (name -> turns so far)."""
    out = {}
    g = lambda key: p.get(key, 0.0)
    def loc(name, off):
        out[name, "L"] = tuple(REST[name][0] + Vector(off))
    def rot(name, deg):
        out[name, "R"] = tuple(REST[name][1][i] + math.radians(deg[i]) for i in range(3))
    def scl(name):
        out[name, "S"] = tuple(1 + g(f"{name}.s") + g(f"{name}.s{c}") for c in "xyz")
    xyz = lambda n: (g(n + ".x"), g(n + ".y"), g(n + ".z"))
    rxyz = lambda n: (g(n + ".rx"), g(n + ".ry"), g(n + ".rz"))
    for n in ("rig", "body", "core", "funnel"):
        loc(n, xyz(n))
        rot(n, rxyz(n))
        if "S" in CHANNELS[n]:
            scl(n)
    for side, s in SIDES:
        v = lambda ch: (g(f"fi.{ch}") + g(f"fi_{side}.{ch}")) * (s if ch in ("x", "ry", "rz") else 1)   # the right fist mirrors
        loc(f"fist_{side}", [v(c) for c in "xyz"])
        rot(f"fist_{side}", [v(c) for c in ("rx", "ry", "rz")])
    for n in RINGS + ["tip"]:
        r = rxyz(n)
        rot(n, (r[0], r[1], r[2] - 360 * turns[n]))          # clockwise seen from above, as the ribbons wind down
        loc(n, xyz(n))
    rot("orbit", (0, 0, -360 * turns["orbit"]))
    r = list(rxyz("rock"))
    r[0] += 360 * turns["rock"]                              # tumble
    rot("rock", r)
    rest, k = REST["rock"][0], g("rock.k")
    out["rock", "L"] = (rest.x * (1 + k) + g("rock.x"), rest.y * (1 + k) + g("rock.y"), rest.z + g("rock.z"))
    return out

# ---------------------------------------------------------------- clips -> actions
CLIPS = {}        # name -> (seconds, loop)

def key_frames(T):
    """The frames a clip is keyed on: every whole frame, and the clip's last instant if it falls between two
    (hit is 0.25 s = 7.5 frames)."""
    n = T * FPS
    fr = [float(f) for f in range(int(n + 1e-6) + 1)]
    if n - fr[-1] > 1e-6:
        fr.append(n)
    return fr

def clip(name, T, fn, sp0, sp1=None, loop=False, turns=None):
    """Bake one clip: fn(t) is the pose at t seconds; the spins go from speeds sp0 to sp1."""
    sp1 = sp0 if sp1 is None else sp1
    fr = key_frames(T)
    frames = [channels(fn(f / FPS), {k: spin_angle(sp0[k], sp1[k], T, f / FPS, turns) for k in sp0}) for f in fr]
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    strip = act.layers.new("Layer").strips.new(type="KEYFRAME")
    for obj_name, paths in CHANNELS.items():
        slot = act.slots.new(id_type="OBJECT", name=obj_name)
        bag = strip.channelbag(slot, ensure=True)
        for path, key in (("location", "L"), ("rotation_euler", "R"), ("scale", "S")):
            if key not in paths:
                continue
            for i in range(3):
                fc = bag.fcurves.new(path, index=i)
                fc.keyframe_points.add(len(fr))
                co = []
                for j, f in enumerate(fr):
                    co += (f, frames[j][obj_name, key][i])
                fc.keyframe_points.foreach_set("co", co)
                fc.keyframe_points.foreach_set("interpolation", [1] * len(fr))   # LINEAR
                fc.update()
    CLIPS[name] = (T, loop)
    act["seconds"], act["loop"] = T, loop

REST_POSE = {}

# ================================================================ the clips
# ---------------------------------------------------------------- chase (1.0 s loop)
# Leaning forward (the lean is the rest pose), two small hops, the fists pump out of step (left on the first hop,
# right on the second) and the body twists a little with each punch. Everything is back at rest, with no speed,
# at the loop point, so emerge and hit flow into it.
HOP = 0.08

def chase(t, T=1.0):
    hop = hump(t, T, 2)
    pl, pr = max(0.0, wave(t, 1)) ** 2, max(0.0, -wave(t, 1)) ** 2       # the left fist's punch, then the right's
    return {
        "rig.z": HOP * hop, "rig.rx": 2.0 * hop,
        "body.rz": -3 * wave(t, 1) * hump(t, T, 1), "body.rx": 2.5 * hop, "body.sz": 0.03 * hop, "body.z": 0.03 * hop,
        "fi_L.y": -0.1 * pl + 0.035 * pr, "fi_L.z": 0.035 * pl, "fi_L.rx": -16 * pl,
        "fi_R.y": -0.1 * pr + 0.035 * pl, "fi_R.z": 0.035 * pr, "fi_R.rx": -16 * pr,
        "funnel.sz": 0.05 * hop, "rock.z": 0.03 * wave(t, 2) * hump(t, T, 1),
    }

clip("chase", 1.0, chase, SP_CHASE, loop=True)

# ---------------------------------------------------------------- emerge (0.7 s): out of the floor, into the rest pose
# The rig starts 1.3 m lower and upright, so every part is under the floor; it shoots up, overshoots, sinks a
# little and settles. The fists fly apart as they clear the floor and come back; the body stretches, then squashes.
RISE = 1.3
clip("emerge", 0.7, seq(
    (0.0, {"rig.z": -RISE, "rig.rx": -LEAN, "body.sz": 0.06}, "lin"),
    (0.4, {"rig.z": 0.1, "rig.rx": -5, "body.sz": 0.08, "body.z": 0.025, "body.sx": -0.03, "body.sy": -0.03, "fi.x": 0.14, "fi.z": 0.07, "fi.rx": -18,
           "funnel.sz": 0.1, "rock.k": 0.25}, "out3"),
    (0.55, {"rig.z": -0.03, "rig.rx": 2, "body.z": 0.02, "body.sz": -0.07, "body.sx": 0.02, "body.sy": 0.02, "fi.x": 0.06, "fi.z": -0.02,
            "funnel.sz": -0.06}, "io"),
    (0.7, REST_POSE, "io")), SP_CHASE)

# ---------------------------------------------------------------- hit (0.25 s): knocked back, squashed, recovers
RECOIL = {"rig.rx": -15, "rig.y": 0.12, "body.sz": -0.13, "body.sx": 0.06, "body.sy": 0.04, "body.rx": -6, "body.z": 0.04,
          "fi.x": 0.09, "fi.y": -0.05, "fi.z": 0.04, "fi.rx": -22, "rock.k": 0.2}
clip("hit", 0.25, seq((0.0, REST_POSE, "io"), (0.07, RECOIL, "out3"), (0.25, REST_POSE, "io")), SP_CHASE, turns=0)

# ---------------------------------------------------------------- fuse (1.0 s): it stops, swells and shakes
SWELL = 0.15

def fuse(t, T=1.0):
    u = t / T
    up, k = EASE["io"](min(1.0, t / 0.25)), u * u                        # it straightens up first; the shaking grows
    grow = EASE["io"](u)
    return {
        "rig.rx": -LEAN * up, "rig.z": 0.05 * grow, "rig.x": 0.012 * k * wave(t, 11), "rig.y": 0.008 * k * wave(t, 13),
        "body.s": SWELL * u ** 1.3 + 0.025 * u * wave(t, 6), "body.z": 0.04 * grow, "body.rz": 3.0 * k * wave(t, 9), "body.ry": 2.5 * k * wave(t, 7),
        "fi.x": 0.17 * grow, "fi.z": 0.16 * grow, "fi.rx": -24 * grow, "fi.ry": -14 * grow,
        "fi_L.z": 0.015 * k * wave(t, 12), "fi_R.z": 0.015 * k * wave(t, 10), "fi_L.rx": 6 * k * wave(t, 8), "fi_R.rx": 6 * k * wave(t, 11),
        "funnel.sz": 0.06 * grow, "rock.k": 0.2 * grow, "rock.z": 0.03 * k * wave(t, 9),
    }

clip("fuse", 1.0, fuse, SP_FUSE0, SP_FUSE1)

# ---------------------------------------------------------------- burst (0.6 s): the body pops, the rest flies apart
# 0 to POP0: the body swells. POP0 to POP1: it collapses to a hundredth of its size (the eyes, seams and core with
# it), and everything else is thrown outwards and falls. From POP1 the core comes back out of the pop as a flying
# shard: `core` is a child of `body`, so it grows 100 times while the body stays at 0.01. (Growing it while the body
# is still shrinking would show the core many times too big between two keys, because an engine interpolates the
# two scales separately. From POP1 the body's scale is constant, so there the product is exact.)
POP0, POP1, G = 0.1, 0.2, 9.0

def burst(t):
    a, c = max(0.0, t - POP0), max(0.0, t - POP1)
    fall = -0.5 * G * a * a
    if t <= POP0:
        s = 0.3 * EASE["out"](t / POP0)
    else:
        s = 0.3 - 1.29 * EASE["in"](min(1.0, a / (POP1 - POP0)))
    p = {"body.s": s, "body.rz": 5 * wave(t, 10) * (1 - min(1.0, t / POP0)) * min(1.0, t / 0.03)}
    def fly(name, v, spin, drop=True):
        p[name + ".x"], p[name + ".y"] = v[0] * a, v[1] * a
        p[name + ".z"] = v[2] * a + (fall if drop else 0.0)
        for ch, w in zip(("rx", "ry", "rz"), spin):
            p[name + "." + ch] = w * a
    fly("fi", (2.7, -0.6, 2.5), (-320, 0, 240))                 # the fists (mirrored): out to the sides and up
    for i, n in enumerate(RINGS):                               # the rings: three ways
        ang = math.radians(100 + 120 * i)
        fly(n, (2.3 * math.cos(ang), 2.3 * math.sin(ang), 2.9 - 0.3 * i), (220 + 40 * i, -160 + 70 * i, 0))
    fly("tip", (0.4, -1.7, 3.2), (420, 0, 120))
    k = EASE["out"](min(1.0, a / 0.5))
    p["rock.k"], p["rock.z"] = 3.0 * k, 1.8 * a + fall
    grow = EASE["out3"](min(1.0, c / 0.1))
    p["core.s"] = 99 * grow                                     # times the body's 0.01: back to full size
    for ch, w in zip("xyz", (0.3 * c, -1.5 * c, 2.6 * c - 0.5 * G * c * c)):
        p["core." + ch] = 100 * w                               # in the body's space, which is 100 times smaller
    p["core.rx"], p["core.rz"] = 300 * c, 500 * c
    return p

clip("burst", 0.6, burst, SP_CHASE, SP_STOP, turns=1)

# ---------------------------------------------------------------- hand the clips to the objects
ORDER = ["emerge", "chase", "hit", "fuse", "burst"]
assert sorted(ORDER) == sorted(CLIPS)
scene["clips"] = ORDER

def play(name):
    """Make `name` the clip every object plays (used by the export and the review renders)."""
    act = bpy.data.actions[name]
    for obj_name in CHANNELS:
        ad = OB[obj_name].animation_data or OB[obj_name].animation_data_create()
        ad.action = act
        ad.action_slot = act.slots["OB" + obj_name]
    scene.frame_start, scene.frame_end = 0, math.ceil(act["seconds"] * FPS)

for obj_name in CHANNELS:      # one muted NLA track per clip, so Blender's own exporters see every clip too
    ad = OB[obj_name].animation_data_create()
    for name in ORDER:
        tr = ad.nla_tracks.new()
        tr.name = name
        st = tr.strips.new(name, 0, bpy.data.actions[name])
        st.action_slot = bpy.data.actions[name].slots["OB" + obj_name]
        tr.mute = True
play("chase")
scene.render.fps = FPS
scene.frame_set(0)
print("clips:", ", ".join(f"{n} {CLIPS[n][0]}s{' loop' if CLIPS[n][1] else ''}" for n in ORDER))
