# Checks the Shardling's clips (run after anim_shardling.py). For every clip but the burst, on every frame:
#   - how deep the fists, the body, the core, the rings, the tip and the rock sink into each other. CONTRACT.md: no
#     part may sink deeper into another than it does at rest; more than LIMIT metres deeper is a problem.
#   - nothing may go under the floor (z < 0), except while it rises in `emerge`;
#   - on frame 0 of `emerge`, nothing may be above the floor.
# Also prints how far each clip reaches from the origin (the game's hit centre is 0.7 m above it).
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

LIMIT = globals().get("LIMIT", 0.012)
FPS = 30
scene = bpy.context.scene
OB = bpy.data.objects
RINGS = ["ring_1", "ring_2", "ring_3"]
PAIRS = {("fist_L", "fist_R"), ("body", "ring_1"), ("body", "rock"), ("core", "fist_L"), ("core", "fist_R")}
for f in ("fist_L", "fist_R"):
    PAIRS |= {tuple(sorted((f, o))) for o in ["body", "rock", "tip"] + RINGS}
PAIRS |= {tuple(sorted(("rock", o))) for o in RINGS + ["tip"]}
NAMES = sorted({n for p in PAIRS for n in p})
ALL = [o.name for o in OB["Shardling"].children_recursive if o.type == "MESH"]
MESH = {}
for n in ALL:
    me = OB[n].data
    pts = [v.co.copy() for v in me.vertices] + [p.center.copy() for p in me.polygons]
    MESH[n] = (pts, [tuple(p.vertices) for p in me.polygons], len(me.vertices))

def play(name):
    act = bpy.data.actions[name]
    for slot in act.slots:
        ad = OB[slot.name_display].animation_data
        ad.action, ad.action_slot = act, slot

def frames(name):
    n = bpy.data.actions[name]["seconds"] * FPS
    fr = [float(f) for f in range(int(n + 1e-6) + 1)]
    return fr + ([n] if n - fr[-1] > 1e-6 else [])

def snapshot():
    out = {}
    for n in ALL:
        mw = OB[n].matrix_world.copy()
        pts = [mw @ p for p in MESH[n][0]]
        lo = Vector([min(p[k] for p in pts) for k in range(3)])
        hi = Vector([max(p[k] for p in pts) for k in range(3)])
        out[n] = (pts, BVHTree.FromPolygons(pts[:MESH[n][2]], MESH[n][1]) if n in NAMES else None, lo, hi)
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

def depths(snap):
    return {(a, b): max(sink(snap[a], snap[b]), sink(snap[b], snap[a])) for a, b in PAIRS}

def set_frame(f):
    scene.frame_set(int(f), subframe=f - int(f))

play("chase")
set_frame(0)
base = depths(snapshot())
print("at rest:", ", ".join(f"{a}/{b} {v * 100:.1f} cm" for (a, b), v in sorted(base.items()) if v > 0) or "no part touches another")
total = 0
for name in scene["clips"]:
    play(name)
    worst, reach, low, notes = {}, [0.0, -99.0, 99.0, 0.0, 0.0], (99.0, 0, ""), []
    fr = frames(name)
    for f in fr:
        set_frame(f)
        snap = snapshot()
        if name != "burst":
            for pair, v in depths(snap).items():
                extra = v - base[pair]
                if extra > worst.get(pair, (LIMIT, 0))[0]:
                    worst[pair] = (extra, f)
        for n in ALL:
            reach[0] = max(reach[0], abs(snap[n][2].x), abs(snap[n][3].x))
            reach[1] = max(reach[1], snap[n][3].z)
            reach[3] = max(reach[3], -snap[n][2].y)
            reach[4] = max(reach[4], snap[n][3].y)
            floor_counts = name in ("chase", "hit", "fuse") or (name == "emerge" and f == fr[-1])
            if floor_counts and snap[n][2].z < low[0]:
                low = (snap[n][2].z, f, n)
        if name == "emerge" and f == 0:
            top = max((snap[n][3].z, n) for n in ALL)
            notes.append(f"frame 0 top {top[0]:+.3f} m ({top[1]})")
            total += top[0] > 0
    if low[0] < -1e-4:
        notes.append(f"UNDER THE FLOOR {low[0]:+.3f} m @f{low[1]:g} ({low[2]})")
        total += 1
    elif low[0] < 99:
        notes.append(f"lowest {low[0]:+.3f} m")
    total += len(worst)
    print(f"{name}: side {reach[0]:.2f} m, top {reach[1]:.2f}, front {reach[3]:.2f}, back {reach[4]:.2f}; " + "; ".join(notes) + "; "
          + (", ".join(f"{a}/{b} {v * 100:.1f} cm deeper @f{f:g}" for (a, b), (v, f) in sorted(worst.items(), key=lambda x: -x[1][0]))
             or ("not checked" if name == "burst" else "clear")))
play("chase")
set_frame(0)
print("problems (deeper than at rest by more than %.1f cm, under the floor, above it at emerge frame 0): %d" % (LIMIT * 100, total))
scene["check_problems"] = total
