# Checks the Titan's clips for parts that run into each other (run after anim_titan.py). For every clip (not the
# death) and every STEP-th frame it measures how deep the fists, arms, shoulders and head sink into the torso, the
# head, the funnel, the rocks and each other, and reports what is more than LIMIT metres deeper than in the rest
# pose (parts of one arm overlap by design; the torso sitting in the top funnel ring is not checked). 
# Also prints how far each clip reaches from the origin, and checks the arena rule: the Titan rises through the
# Crown tier's open centre, so whatever is more than HIGH metres above the core must stay within WIDE metres of the
# vertical axis through the core (model units; below that height the arms may reach wider). The death is exempt.
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

STEP = globals().get("STEP", 2)
LIMIT = globals().get("LIMIT", 0.12)
ONLY = globals().get("ONLY", None)
HIGH, WIDE = 1.1, 4.9
scene = bpy.context.scene
OB = bpy.data.objects
RINGS = [f"ring_{i}" for i in range(1, 7)]
ROCKS = [f"rock_{i}" for i in range(1, 9)]
PAIRS = set()
for a, b in (("L", "R"), ("R", "L")):
    for other in ["torso", "head", "core", "cone", "tip", f"fist_{b}", f"upperarm_{b}", f"shoulder_{b}", f"shoulder_{a}"] + RINGS + ROCKS:
        PAIRS.add(tuple(sorted((f"fist_{a}", other))))
    for other in ["torso", "head", "ring_1", f"upperarm_{b}", f"shoulder_{b}"] + ROCKS:
        PAIRS.add(tuple(sorted((f"upperarm_{a}", other))))
    PAIRS.add(tuple(sorted((f"shoulder_{a}", "head"))))
PAIRS |= {("shoulder_L", "shoulder_R"), ("head", "torso"), ("core", "head")}
# pairs that are allowed more: the neck (the head turns in its socket), an upper arm rolling in the chest's side
# (it sits inside it at rest too), and the two fists meeting in the clap
SOFT = {("head", "torso"): 0.5, ("torso", "upperarm_L"): 0.4, ("torso", "upperarm_R"): 0.4, ("fist_L", "fist_R"): 0.25}
PAIRS |= {tuple(sorted((r, o))) for r in ROCKS for o in ("torso", "cone")}
NAMES = sorted({n for p in PAIRS for n in p})
MESH = {}
for n in NAMES:
    me = OB[n].data
    pts = [v.co.copy() for v in me.vertices] + [p.center.copy() for p in me.polygons]
    MESH[n] = (pts, [tuple(p.vertices) for p in me.polygons], len(me.vertices))

def play(name):
    act = bpy.data.actions[name]
    for slot in act.slots:
        ad = OB[slot.name_display].animation_data
        ad.action, ad.action_slot = act, slot

def snapshot():
    out = {}
    for n in NAMES:
        mw = OB[n].matrix_world.copy()
        pts = [mw @ p for p in MESH[n][0]]
        lo = Vector([min(p[k] for p in pts) for k in range(3)])
        hi = Vector([max(p[k] for p in pts) for k in range(3)])
        out[n] = (pts, BVHTree.FromPolygons(pts[:MESH[n][2]], MESH[n][1]), lo, hi)
    return out

AXES = [Vector(v) for v in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]

def sink(A, B):
    """How deep points of A lie inside B. A point is inside when at least five of six rays from it leave B through
    the back of a face (the parts are open skins and not convex, so one test is not enough)."""
    worst = 0.0
    for p in A[0]:
        if any(p[k] < B[2][k] or p[k] > B[3][k] for k in range(3)):
            continue
        loc, nor, _, dist = B[1].find_nearest(p)
        if loc is None or dist <= worst or (p - loc).dot(nor) >= 0:
            continue
        inside = 0
        for d in AXES:
            hit, n, _, _ = B[1].ray_cast(p, d)
            inside += hit is not None and n.dot(d) > 0
        if inside >= 5:
            worst = dist
    return worst

def depths():
    snap = snapshot()
    return {(a, b): max(sink(snap[a], snap[b]), sink(snap[b], snap[a])) for a, b in PAIRS}, snap

play("idle")
scene.frame_set(0)
base, _ = depths()
clips = [c for c in scene["clips"] if c != "death" and (ONLY is None or c in ONLY)]
total = 0
for name in clips:
    play(name)
    worst, reach, wide = {}, [0.0, -99.0, 99.0, 99.0], (0.0, 0)
    for f in list(range(0, scene_end := round(bpy.data.actions[name]["seconds"] * 30), STEP)) + [scene_end]:
        scene.frame_set(f)
        d, snap = depths()
        for pair, v in d.items():
            extra = v - base[pair]
            if extra > worst.get(pair, (SOFT.get(pair, LIMIT), 0))[0]:
                worst[pair] = (extra, f)
        for n in NAMES:
            reach[0] = max(reach[0], max(abs(snap[n][2].x), abs(snap[n][3].x)))
            reach[1] = max(reach[1], snap[n][3].z)
            reach[2] = min(reach[2], snap[n][2].z)
            reach[3] = min(reach[3], snap[n][2].y)
            if snap[n][3].z > HIGH:
                r = max((p.x * p.x + p.y * p.y) ** 0.5 for p in snap[n][0] if p.z > HIGH)
                if r > wide[0]:
                    wide = (r, f)
    total += len(worst) + (wide[0] > WIDE)
    print(f"{name}: side {reach[0]:.1f} m, top {reach[1]:.1f}, bottom {reach[2]:.1f}, front {-reach[3]:.1f}, "
          f"radius above {HIGH} m: {wide[0]:.2f}{f' TOO WIDE @f{wide[1]}' if wide[0] > WIDE else ''}; "
          + (", ".join(f"{a}/{b} {v:.2f} m @f{f}" for (a, b), (v, f) in sorted(worst.items(), key=lambda x: -x[1][0])) or "clear"))
play("idle")
scene.frame_set(0)
print("problems (intersections over the limit, too wide above the core):", total)
