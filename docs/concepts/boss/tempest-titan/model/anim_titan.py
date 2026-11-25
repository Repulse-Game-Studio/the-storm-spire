# The Tempest Titan's animation clips (run inside Blender after build_titan.py; it can be re-run on its own).
# Makes one action per clip of ../CONTRACT.md (25 clips, 30 fps, rigid object keys on every frame), one slot per
# animated object, plus a muted NLA track per clip on every object. export_titan.py writes them into the GLB.
#
# How a clip is described: a pose is a dict of offsets from the REST pose (= the model as built = frame 0 of `idle`),
# e.g. {"body.z": -0.3, "sh.rx": -120}. Keys are "<object>.<channel>":
#   channels  x y z (metres), rx ry rz (degrees, Blender XYZ euler), s (uniform scale offset), sx sy sz
#   objects   body head core funnel ring_N tip cone orbit_N rock_N, and the arm parts sh / ua / fi (shoulder, upper
#             arm, forearm+fist). "sh.rx" poses both arms as mirror images; "sh_L.rx" / "sh_R.rx" pose one arm, still
#             written for the LEFT arm (the right arm gets the mirror image), so the same numbers mean the same pose.
#   arm axes  rx < 0 swings the arm forward and up; ry < 0 lifts it out to the side; rz < 0 turns it inwards
#   "rocks.k" pushes every rock outwards along its orbit radius (1 = twice the radius)
# The funnel rings, tip, cone, rock orbits and rock tumbles spin in every clip: a clip gives their speed (turns per
# second) at its start and its end, and always turns them a whole number of times, so every clip starts AND ends on
# the rest angles and the clips chain without a jump (idle > windup > charge > fire > idle).
import bpy, math
from mathutils import Vector

FPS = 30
scene = bpy.context.scene
OB = bpy.data.objects
SIDES = (("L", 1), ("R", -1))
ARM = {"sh": "shoulder", "ua": "upperarm", "fi": "fist"}
RINGS = [f"ring_{i}" for i in range(1, 7)]
ORBITS = [f"orbit_{i}" for i in range(1, 9)]
ROCKS = [f"rock_{i}" for i in range(1, 9)]

# The animated nodes and their channels (L location, R rotation, S scale). Every clip keys all of them, also the
# ones it leaves at rest, so switching clips in the engine always puts every node back.
CHANNELS = {"body": "LR", "head": "LR", "core": "S", "funnel": "LS", "tip": "R", "cone": "R"}
for side, _ in SIDES:
    CHANNELS.update({f"shoulder_{side}": "LR", f"upperarm_{side}": "R", f"fist_{side}": "LR"})
CHANNELS.update({n: "LR" for n in RINGS + ROCKS})
CHANNELS.update({n: "R" for n in ORBITS})

# ---------------------------------------------------------------- rest pose (kept on the objects, so re-runs work)
for name in CHANNELS:
    o = OB[name]
    if o.animation_data:
        o.animation_data_clear()
    if "rest_loc" not in o:
        o["rest_loc"], o["rest_rot"] = list(o.location), list(o.rotation_euler)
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

def scaled(p, k):
    return {key: v * k for key, v in p.items()}

EASE = {
    "lin": lambda u: u,
    "io": lambda u: u * u * (3 - 2 * u),                    # ease in and out
    "in": lambda u: u * u,                                   # starts slow, arrives at full speed
    "in3": lambda u: u ** 3,
    "out": lambda u: 1 - (1 - u) ** 2,                       # leaves at full speed, settles
    "out3": lambda u: 1 - (1 - u) ** 3,
    "back": lambda u: 1 + 2.4 * (u - 1) ** 3 + 1.4 * (u - 1) ** 2,   # overshoots by about 7%, then settles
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

def lagged(fn, T, lags):
    """Follow-through: the parts in `lags` (key prefix -> seconds) run late in the middle of the clip, but still
    start and end on time."""
    def at(t):
        p = fn(t)
        for prefix, lag in lags.items():
            q = fn(max(0.0, t - lag * math.sin(math.pi * min(1.0, t / T))))
            for key in set(p) | set(q):
                if key.startswith(prefix):
                    p[key] = q.get(key, 0.0)
        return p
    return at

def wave(t, hz, phase=0.0):
    return math.sin(math.tau * (hz * t + phase))

def tremble(t, k=1.0):
    """Shaking with strain. Whole numbers of cycles per second, all zero at t = 0, so it loops over 1 s."""
    return {"sh_L.rz": 1.6 * k * wave(t, 7), "sh_R.rz": 1.6 * k * wave(t, 8), "sh_L.z": 0.03 * k * wave(t, 9),
            "sh_R.z": 0.03 * k * wave(t, 7), "fi_L.rx": 2.5 * k * wave(t, 8), "fi_R.rx": 2.5 * k * wave(t, 9),
            "fi_L.rz": 2.0 * k * wave(t, 6), "fi_R.rz": 2.0 * k * wave(t, 7), "head.rz": 1.2 * k * wave(t, 6),
            "body.x": 0.025 * k * wave(t, 8), "body.rz": 0.5 * k * wave(t, 5)}

# ---------------------------------------------------------------- spins (turns per second)
def speeds(rings, tip, cone, orbits, tumble):
    """orbits: one speed for all eight, or a list."""
    sp = dict(zip(RINGS, rings))
    sp.update({"tip": tip, "cone": cone})
    sp.update(zip(ORBITS, orbits if isinstance(orbits, list) else [orbits] * 8))
    sp.update({n: tumble for n in ROCKS})
    return sp

ORBIT_IDLE = [OB[n]["turns"] / 4 for n in ORBITS]            # 1 or 2 turns per 4 s loop, as built
SP_IDLE = speeds([0.25, 0.25, 0.5, 0.5, 0.75, 0.75], 1.0, 0.25, ORBIT_IDLE, 0.25)
SP_RAGE = speeds([0.5, 0.5, 1.0, 1.0, 1.5, 1.5], 2.0, 0.5, [2 * v for v in ORBIT_IDLE], 0.5)
SP_CAST = speeds([1, 1, 1, 2, 2, 2], 3, 1, 1, 1)             # charging: whole turns per second (1 s loops)
SP_FAST = speeds([2, 2, 2, 3, 3, 3], 4, 2, 2, 2)             # skyfall (funnel fast) and shards (rocks fast)
SP_STOP = speeds([0] * 6, 0, 0, 0, 0)

def spin_angle(w0, w1, T, t, turns=None):
    """Angle (in turns) after t seconds of a spin that starts at w0 and ends at w1 turns per second and makes a
    whole number of turns over T seconds. turns=0: it stalls and comes back to where it was."""
    if w0 == w1 and turns is None:
        n = w0 * T
        assert abs(n - round(n)) < 1e-6, "a steady spin must make whole turns over the clip"
        return w0 * t
    n = turns if turns is not None else max(1, round((w0 + w1) / 2 * T))
    u = t / T
    return (u ** 3 - 2 * u * u + u) * w0 * T + (-2 * u ** 3 + 3 * u * u) * n + (u ** 3 - u * u) * w1 * T

# ---------------------------------------------------------------- pose -> channel values
def arm_value(p, part, side, s, ch):
    v = p.get(f"{part}.{ch}", 0.0) + p.get(f"{part}_{side}.{ch}", 0.0)     # the one-arm keys add to the both-arms key
    return v * s if ch in ("x", "ry", "rz") else v          # the right arm is the mirror image

def channels(p, turns):
    """Channel values of every animated node for pose p and spin angles `turns` (name -> turns so far)."""
    out = {}
    def loc(name, off):
        out[name, "L"] = tuple(REST[name][0] + Vector(off))
    def rot(name, deg):
        out[name, "R"] = tuple(REST[name][1][i] + math.radians(deg[i]) for i in range(3))
    g = lambda key: p.get(key, 0.0)
    xyz = lambda n: (g(n + ".x"), g(n + ".y"), g(n + ".z"))
    rxyz = lambda n: (g(n + ".rx"), g(n + ".ry"), g(n + ".rz"))
    for n in ("body", "head"):
        loc(n, xyz(n))
        rot(n, rxyz(n))
    out["core", "S"] = (1 + g("core.s"),) * 3
    loc("funnel", xyz("funnel"))
    out["funnel", "S"] = (1 + g("funnel.s") + g("funnel.sx"), 1 + g("funnel.s") + g("funnel.sy"), 1 + g("funnel.s") + g("funnel.sz"))
    for side, s in SIDES:
        for part, full in ARM.items():
            name = f"{full}_{side}"
            if "L" in CHANNELS[name]:
                loc(name, [arm_value(p, part, side, s, c) for c in "xyz"])
            rot(name, [arm_value(p, part, side, s, c) for c in ("rx", "ry", "rz")])
    for n in RINGS + ["tip", "cone"]:
        r = rxyz(n)
        rot(n, (r[0], r[1], r[2] - 360 * turns[n]))          # clockwise seen from above, as built
        if n in RINGS:
            loc(n, xyz(n))
    for i, (orbit, rock) in enumerate(zip(ORBITS, ROCKS)):
        rot(orbit, (0, 0, -360 * turns[orbit]))
        r = list(rxyz(rock))
        r[i % 2] += 360 * turns[rock]                         # tumble
        rot(rock, r)
        rest = REST[rock][0]
        k = g("rocks.k") + g(rock + ".k")
        out[rock, "L"] = (rest.x * (1 + k) + g(rock + ".x"), rest.y * (1 + k) + g(rock + ".y"), rest.z + g("rocks.z") + g(rock + ".z"))
    return out

# ---------------------------------------------------------------- clips -> actions
CLIPS = {}        # name -> (seconds, loop)

def clip(name, T, fn, sp0, sp1=None, loop=False, turns=None):
    """Bake one clip: fn(t) is the pose at t seconds; the spins go from speeds sp0 to sp1."""
    sp1 = sp0 if sp1 is None else sp1
    n = round(T * FPS)
    assert abs(n - T * FPS) < 1e-6
    frames = []
    for f in range(n + 1):
        t = f / FPS
        frames.append(channels(fn(t), {k: spin_angle(sp0[k], sp1[k], T, t, turns) for k in sp0}))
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
                fc.keyframe_points.add(n + 1)
                co = []
                for f in range(n + 1):
                    co += (f, frames[f][obj_name, key][i])
                fc.keyframe_points.foreach_set("co", co)
                fc.keyframe_points.foreach_set("interpolation", [1] * (n + 1))   # LINEAR
                fc.update()
    CLIPS[name] = (T, loop)
    act["seconds"], act["loop"] = T, loop

REST_POSE = {}

# ================================================================ the clips
# ---------------------------------------------------------------- idle (4 s loops)
# Every part starts (and ends) at rest with no speed, so any clip that ends at rest flows into it.
def hump(t, T, n=1, lead=0.0):
    """0 at the loop's start/end, 1 in between (n times), flat at t = 0. lead tilts it earlier (< 0) or later."""
    a = math.tau * n * t / T
    return (1 - math.cos(a)) / 2 + lead * math.sin(a) * (1 - math.cos(math.tau * t / T)) / 2

def idle(t, T=4.0):
    h1, h2 = hump(t, T), hump(t, T, 2)
    return {
        "body.z": -0.2 * h1, "body.rx": 2.0 * h2 - 0.6 * h1,                  # slow bob, a slight lean
        "head.rx": 5 * h2 * (1 - 0.5 * h1), "head.rz": 7 * math.sin(math.tau * t / T) * h1,   # nods, looks round
        "core.s": 0.08 * h2,                                                    # the core pulses twice
        "sh.z": 0.08 * hump(t, T, 1, 0.5),
        "ua_L.ry": 4 * hump(t, T, 1, -0.6), "ua_R.ry": 4 * hump(t, T, 1, 0.6),  # arms swing out, out of step
        "ua_L.rx": -6 * hump(t, T, 2, 0.4), "ua_R.rx": -6 * hump(t, T, 1, -0.3),
        "fi_L.rx": -9 * hump(t, T, 1, 0.7), "fi_R.rx": -9 * hump(t, T, 2, -0.5),  # fists curl
    }

clip("idle", 4.0, idle, SP_IDLE, loop=True)

# idle_enraged: phase 4. Hunched and bristling: shoulders up, fists clenched and raised in front, three heavy heaves
# per loop, the head jerks from side to side, everything shakes, the funnel and rocks spin twice as fast.
def rage_weight(t, T=4.0):
    """The enraged stance blends in over the first 0.35 s and out over the last, so the loop still starts at rest."""
    e = EASE["io"]
    return e(min(1.0, t / 0.35)) * e(min(1.0, (T - t) / 0.35))

RAGE = {"body.rx": 11, "body.z": -0.25, "head.rx": 6, "sh.z": 0.42, "sh.rx": -24, "sh.ry": -16, "ua.rx": -14, "fi.rx": -28,
        "fi.rz": -14, "core.s": 0.1, "rocks.k": 0.1}

def idle_enraged(t, T=4.0):
    w = rage_weight(t, T)
    heave = hump(t, T, 3, 0.4)
    snap = math.sin(math.tau * 2 * t / T)
    p = add(RAGE, {
        "body.z": -0.22 * heave, "body.rx": 5 * heave, "body.rz": 5 * snap,
        "head.rz": 16 * math.copysign(abs(snap) ** 0.5, snap), "head.rx": -5 * heave,
        "sh.z": 0.16 * heave, "sh_L.rx": -5 * hump(t, T, 3, -0.5), "sh_R.rx": -5 * hump(t, T, 3, 0.5),
        "fi_L.rx": -8 * hump(t, T, 6), "fi_R.rx": -8 * hump(t, T, 6, 0.8),
        "core.s": 0.14 * hump(t, T, 6), "rocks.k": 0.08 * heave,
    }, scaled(tremble(t, 1.0), 1.0))
    return scaled(p, w)

clip("idle_enraged", 4.0, idle_enraged, SP_RAGE, loop=True)

# ---------------------------------------------------------------- attacks
# POSE[k] is the pose a wind-up ends on, a charge holds and a fire starts from.
POSE = {
    # both fists raised overhead, head up
    "bolts": {"body.rx": -9, "body.z": 0.35, "head.rx": -24, "sh.rx": -117, "sh.ry": -24, "sh.z": 0.25, "ua.rx": -26, "ua.rz": -7,
              "fi.rx": -17, "core.s": 0.12},
    # fists brought together in front of the core, cupping it
    "orb": {"body.rx": 7, "body.z": -0.1, "head.rx": 10, "sh.rx": -26, "sh.ry": -10, "sh.rz": -20, "sh.y": -0.2, "ua.rx": -17, "ua.ry": 7,
            "ua.rz": -15, "fi.rx": -33, "fi.rz": -19, "core.s": 0.2},
    # arms opened wide, elbows out and bent, fists far apart in front at chest height, chest out. (Straight out to
    # the sides the arms are 7 m from the axis: too wide for the Crown's opening, see check_titan.py.)
    "clap": {"body.rx": -11, "body.z": 0.1, "body.y": 0.1, "head.rx": -8, "sh.rx": -13, "sh.ry": -27, "sh.rz": 4, "sh.z": 0.0,
             "ua.rx": -15, "ua.rz": -9, "fi.rx": -38, "fi.rz": -10, "core.s": 0.1},
    # torso twisted to its left (right shoulder forward), the right arm pulled back across the body, the left arm
    # out as a counterweight; the head keeps looking ahead
    "sweep": {"body.rz": 34, "body.rx": 5, "body.z": -0.1, "head.rz": -30, "head.rx": 4,
              "sh_R.rx": -43, "sh_R.rz": -47, "sh_R.x": -0.2, "sh_R.y": -0.65, "ua_R.rx": -8, "ua_R.ry": 3, "ua_R.rz": -5,
              "fi_R.rx": -6, "fi_R.rz": -9,
              "sh_L.ry": -34, "sh_L.rx": 16, "fi_L.rx": -20, "core.s": 0.08},
    # hunched forward, shoulders up, fists clenched in front of the belly; the rocks orbit wider and faster
    "shards": {"body.rx": 22, "body.z": -0.4, "body.y": -0.1, "head.rx": 12, "sh.z": 0.32, "sh.rx": -20, "sh.rz": -14,
               "ua.rx": -10, "fi.rx": -40, "fi.rz": -16, "core.s": 0.06, "rocks.k": 0.18},
    # both arms raised high and wide to the sky, head back, funnel fast
    "skyfall": {"body.rx": -15, "body.z": 0.5, "head.rx": -34, "sh.ry": -118, "sh.rx": -14, "sh.z": 0.3, "sh.x": 0.35, "ua.ry": -18,
                "fi.ry": -8, "fi.rx": -12, "core.s": 0.15, "funnel.sz": 0.06},
}
# The anticipation before each wind-up (a short move the other way), as a share of the pose plus its own offsets.
ANTIC = {
    "bolts": {"body.z": -0.3, "body.rx": 6, "sh.rx": 12, "fi.rx": -12, "head.rx": 8},
    "orb": {"body.rx": -5, "sh.ry": -16, "sh.rx": 8, "body.z": 0.08},
    "clap": {"body.rx": 8, "body.z": -0.2, "sh.rx": -18, "sh.rz": -10, "fi.rx": -20},
    "sweep": {"body.rz": -9, "head.rz": 6, "sh_R.ry": -14, "body.z": 0.08},
    "shards": {"body.rx": -7, "body.z": 0.2, "sh.ry": -14, "head.rx": -8},
    "skyfall": {"body.z": -0.4, "body.rx": 9, "sh.rx": -14, "fi.rx": -24, "head.rx": 10},
}
CAST_SPEED = {k: SP_CAST for k in POSE}
CAST_SPEED["skyfall"] = CAST_SPEED["shards"] = SP_FAST

# Arms that go up do it in front of the body with the elbows folded, and only then punch out, so they never swing
# wide at shoulder height (the arena rule in check_titan.py).
VIA = {
    "bolts": {"body.rx": -4, "body.z": 0.15, "head.rx": -12, "sh.rx": -70, "sh.ry": -4, "sh.z": 0.15, "ua.rx": -30, "fi.rx": -42},
    "skyfall": {"body.rx": -7, "body.z": 0.2, "head.rx": -16, "sh.rx": -90, "sh.ry": -20, "sh.z": 0.2, "sh.x": 0.1, "ua.rx": -30, "fi.rx": -40},
}

def windup(k):
    P = POSE[k]
    if k in VIA:
        keys = ((0.0, REST_POSE, "io"), (0.15, ANTIC[k], "out"), (0.38, VIA[k], "in"), (0.52, scaled(P, 1.04), "out"), (0.6, P, "io"))
    else:
        keys = ((0.0, REST_POSE, "io"), (0.17, ANTIC[k], "out"), (0.5, scaled(P, 1.06), "io"), (0.6, P, "io"))
    return lagged(seq(*keys), 0.6, {"fi": 0.05, "head": 0.04})

def charge(k):
    P = POSE[k]
    def at(t):
        strain = hump(t, 1.0)                                  # one slow swell per loop, on top of the shaking
        q = add(P, tremble(t, 1.0 if k != "shards" else 1.8),
                {"core.s": 0.1 * hump(t, 1.0, 2), "body.z": 0.05 * strain, "sh.z": 0.04 * strain})
        if k == "shards":
            q = add(q, {"sh_L.z": 0.09 * wave(t, 5), "sh_R.z": 0.09 * wave(t, 6), "rocks.k": 0.06 * hump(t, 1.0, 2)})
        if k == "skyfall":
            q = add(q, {"funnel.sz": 0.03 * hump(t, 1.0, 2)})
        return q
    return at

# fire_<k>: from the pose, a last short pull back, the strike, an overshoot, then back to rest.
def fire_bolts():
    P = POSE["bolts"]
    slam = {"body.rx": 26, "body.z": -0.85, "body.y": -0.2, "head.rx": 16, "sh.rx": -20, "sh.ry": -23, "sh.rz": -39, "sh.z": -0.15,
            "ua.ry": 4, "ua.rz": -9, "fi.rx": 17, "fi.rz": -6, "funnel.sz": -0.07, "core.s": 0.25, "rocks.k": -0.15, "rocks.z": -0.7}
    return lagged(seq((0.0, P, "io"), (0.13, add(P, {"sh.rx": -9, "body.rx": -5, "body.z": 0.12, "fi.rx": -8}), "out"),
                      (0.33, slam, "in3"), (0.45, add(slam, {"body.z": 0.18, "sh.rx": 5, "body.rx": -3}), "out"),
                      (0.62, scaled(slam, 0.9), "io"), (1.1, REST_POSE, "io")), 1.1, {"fi": 0.04, "head": 0.05})

def fire_orb():
    P = POSE["orb"]
    pull = add(P, {"body.rx": -9, "body.y": 0.3, "sh.rz": 5, "fi.rx": -8, "core.s": 0.1})
    throw = {"body.rx": 14, "body.y": -0.6, "body.z": -0.15, "head.rx": 2, "sh.rx": -67, "sh.ry": 5, "sh.rz": -27, "sh.y": -0.3,
             "ua.rx": -11, "ua.ry": 12, "ua.rz": 3, "fi.rx": 2, "fi.rz": 9, "core.s": -0.05}
    recoil = {"body.rx": -6, "body.y": 0.3, "sh.rx": -44, "sh.rz": -12, "ua.ry": 5, "fi.rx": -12, "head.rx": -4}
    return lagged(seq((0.0, P, "io"), (0.15, pull, "out"), (0.3, throw, "in3"), (0.38, add(throw, {"sh.rx": -4}), "out"),
                      (0.6, recoil, "io"), (1.0, REST_POSE, "io")), 1.0, {"fi": 0.035, "head": 0.05})

def fire_clap():
    P = POSE["clap"]
    back = add(P, {"sh.rz": 5, "body.rx": -6, "body.y": 0.15, "fi.rx": -8})
    smash = {"body.rx": 12, "body.y": -0.25, "body.z": -0.2, "head.rx": 8, "sh.rx": -32, "sh.ry": -24, "sh.rz": -37, "sh.y": -0.3,
             "ua.rx": -12, "ua.ry": 4, "ua.rz": -16, "fi.rx": -21, "fi.rz": -19, "core.s": 0.25}
    base = seq((0.0, P, "io"), (0.14, back, "out"), (0.3, smash, "in3"), (0.4, add(smash, {"sh.rz": 5, "body.z": -0.12}), "out"),
               (0.62, add(scaled(smash, 0.85), {"body.z": 0.1}), "io"), (1.1, REST_POSE, "io"))
    def at(t):
        p = base(t)
        for i, n in enumerate(RINGS):                          # the shockwave: each ring is knocked down in turn
            u = (t - 0.3 - 0.055 * i) / 0.3
            if 0 < u < 1:
                p[n + ".z"] = -0.42 * math.sin(math.pi * u) ** 2 * (1 - 0.06 * i)
        u = (t - 0.3) / 0.35
        if 0 < u < 1:
            p["funnel.s"] = 0.07 * math.sin(math.pi * u) ** 2
        return p
    return lagged(at, 1.1, {"fi": 0.035, "head": 0.05})

def fire_sweep():
    P = POSE["sweep"]
    coil = add(P, {"body.rz": 8, "sh_R.y": -0.1, "head.rz": -4, "body.z": -0.08})
    left = {"sh_L.ry": -18, "sh_L.rx": 22, "fi_L.rx": -24}
    # the backhand: the torso unwinds to its right and the right arm swings out flat across the front...
    mid = add(left, {"body.rz": -2, "body.rx": 6, "head.rz": 0, "sh_R.rx": -45, "sh_R.ry": -13, "sh_R.rz": -31, "ua_R.rx": -4, "ua_R.ry": -7})
    across = add(left, {"body.rz": -30, "body.rx": 6, "head.rz": 22, "sh_R.rx": -32, "sh_R.ry": -16, "sh_R.rz": -8, "ua_R.ry": -11, "ua_R.rz": 3, "fi_R.rz": 5})
    # ...and back again (the beam reverses)
    back = add(scaled(P, 0.75), {"body.rx": 2})
    return lagged(seq((0.0, P, "io"), (0.12, coil, "out"), (0.3, mid, "in"), (0.44, across, "out"), (0.52, add(across, {"body.rz": -3, "sh_R.ry": -4}), "io"),
                      (0.68, mid, "in"), (0.86, back, "out"), (1.2, REST_POSE, "io")), 1.2, {"fi": 0.05, "head": 0.04})

def fire_shards():
    P = POSE["shards"]
    crouch = add(P, {"body.rx": 6, "body.z": -0.15, "sh.z": 0.1, "fi.rx": -4})
    burst = {"body.rx": -12, "body.z": 0.2, "head.rx": -16, "sh.ry": -30, "sh.rx": 14, "sh.z": 0.0, "ua.ry": -8, "fi.rx": 6,
             "fi.ry": -4, "core.s": 0.25, "rocks.k": 1.1, "rocks.z": 0.5}
    hold = add(scaled(burst, 0.85), {"rocks.k": 0.25, "rocks.z": 0.1})
    return lagged(seq((0.0, P, "io"), (0.13, crouch, "out"), (0.3, burst, "in3"), (0.42, add(burst, {"sh.rz": 6, "rocks.k": 0.12}), "out"),
                      (0.62, hold, "io"), (1.0, REST_POSE, "io")), 1.0, {"fi": 0.04, "head": 0.05, "rocks": 0.04})

def fire_skyfall():
    P = POSE["skyfall"]
    reach = add(P, {"body.z": 0.15, "sh.ry": -8, "head.rx": -5})
    down = {"body.rx": 18, "body.z": -0.8, "head.rx": 20, "sh.ry": -22, "sh.rx": -16, "sh.z": -0.2, "ua.ry": 4, "fi.rx": -6,
            "funnel.sz": -0.1, "core.s": 0.25}
    # the arms come down in front with the elbows folded (they drag the sky down), not wide at shoulder height
    pull = {"body.rx": 2, "body.z": 0.1, "head.rx": -8, "sh.rx": -90, "sh.ry": -20, "sh.z": 0.15, "sh.x": 0.1, "ua.rx": -30, "fi.rx": -42,
            "core.s": 0.2}
    return lagged(seq((0.0, P, "io"), (0.15, reach, "out"), (0.3, pull, "in"), (0.42, down, "lin"), (0.54, add(down, {"body.z": -0.12, "sh.ry": 6}), "out"),
                      (0.77, scaled(down, 0.8), "io"), (1.2, REST_POSE, "io")), 1.2, {"head": 0.06})

FIRE = {"bolts": (1.1, fire_bolts), "orb": (1.0, fire_orb), "clap": (1.1, fire_clap), "sweep": (1.2, fire_sweep),
        "shards": (1.0, fire_shards), "skyfall": (1.2, fire_skyfall)}
for k in POSE:
    clip(f"windup_{k}", 0.6, windup(k), SP_IDLE, CAST_SPEED[k])
    clip(f"charge_{k}", 1.0, charge(k), CAST_SPEED[k], loop=True)
    clip(f"fire_{k}", FIRE[k][0], FIRE[k][1](), CAST_SPEED[k], SP_IDLE)

# ---------------------------------------------------------------- hit (0.4 s): knocked back, the funnel stalls
RECOIL = {"body.y": 0.5, "body.rx": -15, "body.z": 0.1, "head.rx": -20, "head.rz": 8, "sh.rx": 20, "sh.ry": -20, "sh.z": 0.12,
          "fi.rx": -22, "core.s": -0.2, "rocks.k": 0.18}
clip("hit", 0.4, lagged(seq((0.0, REST_POSE, "io"), (0.1, RECOIL, "out3"), (0.4, REST_POSE, "io")), 0.4, {"fi": 0.03, "head": 0.02}),
     SP_IDLE, SP_IDLE, turns=0)

# ---------------------------------------------------------------- Overload: slumped, powered down
SLUMP = {"body.rx": 27, "body.z": -0.6, "body.y": -0.15, "head.rx": 30, "head.rz": -7, "sh.z": -0.3, "sh.rx": -8, "sh.rz": -8,
         "sh.ry": -5, "ua.rx": -6, "fi.rx": 8, "core.s": -0.22, "funnel.sz": -0.07, "rocks.k": -0.1, "rocks.z": -0.9}
clip("overload_in", 0.8, lagged(seq((0.0, REST_POSE, "io"), (0.16, {"body.z": 0.22, "body.rx": -9, "head.rx": -14, "sh.z": 0.18,
                                                                    "sh.ry": -14, "core.s": 0.3}, "out"),
                                    (0.58, add(SLUMP, {"body.z": -0.2, "sh.z": -0.1, "head.rx": 6}), "in"), (0.8, SLUMP, "io")),
                                0.8, {"fi": 0.06, "head": 0.06, "sh": 0.03}), SP_IDLE, SP_STOP, turns=0)

def overload(t, T=2.0):
    h = hump(t, T)
    p = add(SLUMP, {"body.z": -0.1 * h, "body.rx": 2.5 * h, "body.rz": 2.5 * math.sin(math.tau * t / T) * h, "head.rx": 4 * hump(t, T, 1, 0.6),
                    "sh_L.z": -0.07 * hump(t, T, 1, 0.5), "sh_R.z": -0.07 * hump(t, T, 1, -0.5), "fi_L.rx": 5 * hump(t, T, 1, 0.7),
                    "fi_R.rx": 5 * hump(t, T, 1, -0.7), "core.s": 0.05 * hump(t, T, 4)})
    for i, n in enumerate(RINGS + ["tip", "cone"]):            # the funnel has stalled: it only rocks to and fro
        p[n + ".rz"] = (7 + 2 * i) * math.sin(math.tau * t / T) * h * (1 if i % 2 else -1)
    return p

clip("overload", 2.0, overload, SP_STOP, loop=True)
clip("overload_out", 0.8, lagged(seq((0.0, SLUMP, "io"), (0.2, add(SLUMP, {"body.z": -0.12, "body.rx": 4}), "out"),
                                     (0.58, {"body.z": 0.25, "body.rx": -7, "head.rx": -10, "sh.z": 0.15, "sh.ry": -12, "core.s": 0.2}, "io"),
                                     (0.8, REST_POSE, "io")), 0.8, {"fi": 0.05, "head": 0.05}), SP_STOP, SP_IDLE, turns=0)

# ---------------------------------------------------------------- death (2.5 s): shudder, then the body breaks apart
G = 4.5     # gravity, m/s2 (light: the Titan is 10 m tall, so slow falls read as heavy)
BREAK = 0.55

def death(t):
    # 0 to BREAK: struck, it arches back and shakes harder and harder, the core flares
    u = min(1.0, t / BREAK)
    shake = u * u
    p = add(scaled({"body.rx": -16, "body.z": 0.3, "head.rx": -28, "sh.ry": -26, "sh.rx": 10, "sh.z": 0.2, "fi.rx": -24, "core.s": 0.45},
                   EASE["out"](u)), scaled(tremble(t, 3.0), shake))
    if t <= BREAK:
        return p
    # after BREAK: every piece is thrown outwards and falls (location = start + v t - g t2 / 2), tumbling
    a = t - BREAK
    fall = -0.5 * G * a * a
    k = EASE["out"](min(1.0, a / 0.5))
    def fly(name, v, spin, drop=True):
        p[name + ".x"] = p.get(name + ".x", 0) + v[0] * a
        p[name + ".y"] = p.get(name + ".y", 0) + v[1] * a
        p[name + ".z"] = p.get(name + ".z", 0) + v[2] * a + (fall if drop else 0)
        for c, w in zip(("rx", "ry", "rz"), spin):
            p[name + "." + c] = p.get(name + "." + c, 0) + w * a
    # (the head and the arms hang on the body, so they fall with it: only their own throw is added)
    fly("body", (0, 0.6, 0.6), (-24, 0, 9))                    # the torso (with the core) topples backwards
    p["core.s"] = 0.45 - 1.25 * EASE["io"](min(1.0, a / 0.6))   # the core goes out (it shrinks to a fifth)
    fly("head", (0.5, -2.2, 2.6), (-190, 30, 60), drop=False)
    fly("sh", (3.0, -0.4, 1.4), (20, -60, 25), drop=False)      # shoulders (mirrored), each with its upper arm
    fly("fi", (0.9, -0.9, -1.0), (-90, 0, 60), drop=False)      # the forearms and fists tear off the upper arms
    p["ua.ry"] = -50 * k
    p["funnel.sz"] = -0.25 * k                                  # the funnel sags and drops (cone, tip and rings with it)...
    p["funnel.z"] = 0.6 * a + fall
    for i, n in enumerate(RINGS):                               # ...while its rings fly off in six directions
        ang = math.radians(35 + 137.5 * i)
        fly(n, (3.4 * math.cos(ang), 3.4 * math.sin(ang), 2.0 - 0.25 * i), (120 + 30 * i, -90 + 40 * i, 0), drop=False)
    p["rocks.k"] = 2.2 * k
    p["rocks.z"] = 1.8 * a + fall
    return p

clip("death", 2.5, death, SP_IDLE, SP_STOP, turns=1)

# ---------------------------------------------------------------- hand the clips to the objects
ORDER = (["idle", "idle_enraged"] + [f"{c}_{k}" for k in POSE for c in ("windup", "charge", "fire")]
         + ["hit", "overload_in", "overload", "overload_out", "death"])
assert sorted(ORDER) == sorted(CLIPS) and len(ORDER) == 25
scene["clips"] = ORDER

def play(name):
    """Make `name` the clip every object plays (used by the export and the review renders)."""
    act = bpy.data.actions[name]
    for obj_name in CHANNELS:
        ad = OB[obj_name].animation_data or OB[obj_name].animation_data_create()
        ad.action = act
        ad.action_slot = act.slots["OB" + obj_name]
    scene.frame_start, scene.frame_end = 0, round(act["seconds"] * FPS)

for obj_name in CHANNELS:      # one muted NLA track per clip, so Blender's own exporters see every clip too
    ad = OB[obj_name].animation_data_create()
    for name in ORDER:
        tr = ad.nla_tracks.new()
        tr.name = name
        st = tr.strips.new(name, 0, bpy.data.actions[name])
        st.action_slot = bpy.data.actions[name].slots["OB" + obj_name]
        tr.mute = True
play("idle")
scene.render.fps = FPS
scene.frame_set(0)
print("clips:", ", ".join(f"{n} {CLIPS[n][0]}s{' loop' if CLIPS[n][1] else ''}" for n in ORDER))
