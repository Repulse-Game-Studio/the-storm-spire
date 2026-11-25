# Exports the Shardling (run after build_shardling.py, anim_shardling.py and check_shardling.py): shardling.glb with
# one glTF animation per clip of ../CONTRACT.md, and shardling.blend. It stops with an error if the result breaks
# the contract. The method is the Tempest Titan's (docs/concepts/boss/tempest-titan/model/export_titan.py):
#   1. Blender exports the model at rest (chase frame 0) with no animation.
#   2. Every clip's action is sampled at 30 fps and written as a glTF animation (LINEAR samplers). Keys that the
#      neighbours already give by interpolation are dropped; every clip still has a channel for every animated
#      node (also the ones it leaves at rest), so an engine that switches clips always puts every node back.
#   3. Checks, on the GLB itself: the node tree (names and paths), the glow nodes and their materials, single-sided
#      flat materials, the budget, the 5 clip names and lengths, that every clip keys every animated node, that
#      the file's rest pose is frame 0 of chase, the start and end poses, the seamless loop, and that the whole
#      model is under the floor on frame 0 of emerge.
# Set HERE (this folder) before running when the file is not run from disk.
import bpy, json, math, os, struct
from mathutils import Matrix, Quaternion, Euler, Vector

HERE = globals().get("HERE") or os.path.dirname(os.path.abspath(__file__))
GLB = os.path.join(HERE, "shardling.glb")
FPS = 30
TOL_MOVE, TOL_TURN = 0.0005, math.radians(0.15)    # a key is dropped when interpolation is this close to it
MAX_TURN = math.radians(120)                       # ... and spins keep a key at least this often
BUDGET = {"triangles": 700, "GPU vertices": 1600, "primitives": 13, "bytes": 150 * 1024}
scene = bpy.context.scene
root = bpy.data.objects["Shardling"]
parts = [root, *root.children_recursive]
#        clip: (seconds, loop, starts on rest, ends on rest)
CONTRACT = {"emerge": (0.7, False, False, True), "chase": (1.0, True, True, True), "hit": (0.25, False, True, True),
            "fuse": (1.0, False, True, False), "burst": (0.6, False, True, False)}
#        node: parent (the contract's tree)
TREE = {"Shardling": None, "rig": "Shardling", "body": "rig", "core": "body", "glow_body": "body", "fist_L": "rig",
        "glow_fist_L": "fist_L", "fist_R": "rig", "glow_fist_R": "fist_R", "funnel": "rig", "ring_1": "funnel",
        "ring_2": "funnel", "ring_3": "funnel", "tip": "funnel", "orbit": "rig", "rock": "orbit"}
GLOW = {"core": "core", "glow_body": "glow", "glow_fist_L": "glow", "glow_fist_R": "glow"}      # glow node: its one material
GLOW_PATHS = ["Shardling/rig/body/core", "Shardling/rig/body/glow_body", "Shardling/rig/fist_L/glow_fist_L", "Shardling/rig/fist_R/glow_fist_R"]
ANIMATED = ["rig", "body", "core", "fist_L", "fist_R", "funnel", "ring_1", "ring_2", "ring_3", "tip", "orbit", "rock"]
STONE = ("stone_light", "stone_dark", "funnel", "debris")
ORDER = list(scene["clips"])

def fail(msg):
    raise RuntimeError("export_shardling: " + msg)

if scene.get("check_problems"):
    fail(f"check_shardling.py found {scene['check_problems']} problems; fix them first")

def play(name):
    act = bpy.data.actions[name]
    for slot in act.slots:
        ad = bpy.data.objects[slot.name_display].animation_data
        ad.action, ad.action_slot = act, slot

# ---------------------------------------------------------------- 1. the model at rest
play("chase")
scene.frame_set(0)
for o in bpy.data.objects:
    o.select_set(o in parts)
bpy.context.view_layer.objects.active = root
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_apply=True, export_animations=False,
                          export_yup=True, export_cameras=False, export_lights=False, export_extras=False,
                          export_texcoords=False, export_tangents=False)
data = open(GLB, "rb").read()
jlen = struct.unpack_from("<I", data, 12)[0]
gltf = json.loads(data[20:20 + jlen])
bin_ = bytearray(data[20 + jlen + 8:20 + jlen + 8 + struct.unpack_from("<I", data, 20 + jlen)[0]])
assert len(gltf["buffers"]) == 1 and "animations" not in gltf
NODE = {n["name"]: i for i, n in enumerate(gltf["nodes"])}
if len(NODE) != len(gltf["nodes"]):
    fail("node names are not unique")

# ---------------------------------------------------------------- 2. sample the actions
def to_gltf(kind, v):
    """Blender (Z up, facing -Y) -> glTF (Y up, facing +Z)."""
    if kind == "translation":
        return (v[0], v[2], -v[1])
    if kind == "scale":
        return (v[0], v[2], v[1])
    q = Euler(v, "XYZ").to_quaternion()
    return (q.x, q.z, -q.y, q.w)

PATHS = {"location": "translation", "rotation_euler": "rotation", "scale": "scale"}

def key_frames(T):
    """Every whole frame, and the clip's last instant if it falls between two (hit is 0.25 s = 7.5 frames)."""
    n = T * FPS
    fr = [float(f) for f in range(int(n + 1e-6) + 1)]
    return fr + ([n] if n - fr[-1] > 1e-6 else [])

def sample(name):
    """{(node name, glTF path): [value per key frame]} for one action."""
    act = bpy.data.actions[name]
    fr = key_frames(act["seconds"])
    strip = act.layers[0].strips[0]
    out = {}
    for slot in act.slots:
        curves = {}
        for fc in strip.channelbag(slot).fcurves:
            curves.setdefault(fc.data_path, [None] * 3)[fc.array_index] = fc
        for path, fcs in curves.items():
            if None in fcs:
                fail(f"{name}: {slot.name_display}.{path} is missing a component")
            vals = [to_gltf(PATHS[path], [fc.evaluate(f) for fc in fcs]) for f in fr]
            if path == "rotation_euler":
                for i in range(1, len(vals)):          # keep neighbouring quaternions on the same side
                    if sum(a * b for a, b in zip(vals[i - 1], vals[i])) < 0:
                        vals[i] = tuple(-c for c in vals[i])
            out[slot.name_display, PATHS[path]] = vals
    return out, fr

def qangle(a, b):
    return 2 * math.acos(min(1.0, abs(sum(x * y for x, y in zip(a, b)))))

def slerp(a, b, k):
    qa, qb = Quaternion((a[3], a[0], a[1], a[2])), Quaternion((b[3], b[0], b[1], b[2]))
    q = qa.slerp(qb, k)
    return (q.x, q.y, q.z, q.w)

def thin(vals, fr, rot):
    """The keys to keep: every dropped one is within tolerance of the line between its kept neighbours.
    The tolerance is relative for big values (the flying core is keyed in a space 100 times smaller)."""
    keep, i, n = [0], 0, len(vals) - 1
    while i < n:
        j = i + 1
        while j < n:
            c = j + 1                                   # can the key at j go, i.e. can i connect straight to c?
            if rot and qangle(vals[i], vals[c]) > MAX_TURN:
                break
            ok = True
            for m in range(i + 1, c):
                k = (fr[m] - fr[i]) / (fr[c] - fr[i])
                if rot:
                    ok = qangle(slerp(vals[i], vals[c], k), vals[m]) <= TOL_TURN
                else:
                    ok = all(abs(a + (b - a) * k - x) <= TOL_MOVE * max(1.0, abs(x)) for a, b, x in zip(vals[i], vals[c], vals[m]))
                if not ok:
                    break
            if not ok:
                break
            j = c
        keep.append(j)
        i = j
    return keep

SAMPLES, FRAMES = {}, {}
for name in ORDER:
    SAMPLES[name], FRAMES[name] = sample(name)
CHANNELS = sorted(SAMPLES["chase"])
for name in ORDER:
    if sorted(SAMPLES[name]) != CHANNELS:
        fail(f"{name} does not key the same channels as chase")

view = len(gltf["bufferViews"])
start = len(bin_) + (-len(bin_) % 4)
bin_ += b"\0" * (start - len(bin_))
blob, cache = bytearray(), {}

def accessor(values, kind, times=False):
    flat = [float(x) for v in values for x in (v if not times else (v,))]
    raw = struct.pack(f"<{len(flat)}f", *flat)
    key = (kind, raw)
    if key not in cache:
        acc = {"bufferView": view, "byteOffset": len(blob), "componentType": 5126, "count": len(values), "type": kind}
        if times:
            raw_vals = struct.unpack(f"<{len(flat)}f", raw)
            acc["min"], acc["max"] = [min(raw_vals)], [max(raw_vals)]
        blob.extend(raw)
        gltf["accessors"].append(acc)
        cache[key] = len(gltf["accessors"]) - 1
    return cache[key]

gltf["animations"] = []
kept = total = 0
for name in ORDER:
    anim = {"name": name, "channels": [], "samplers": []}
    fr = FRAMES[name]
    for node, path in CHANNELS:
        vals = SAMPLES[name][node, path]
        keep = thin(vals, fr, path == "rotation")
        kept, total = kept + len(keep), total + len(vals)
        anim["samplers"].append({"input": accessor([fr[f] / FPS for f in keep], "SCALAR", times=True), "interpolation": "LINEAR",
                                 "output": accessor([vals[f] for f in keep], "VEC4" if path == "rotation" else "VEC3")})
        anim["channels"].append({"sampler": len(anim["samplers"]) - 1, "target": {"node": NODE[node], "path": path}})
    gltf["animations"].append(anim)
gltf["bufferViews"].append({"buffer": 0, "byteOffset": start, "byteLength": len(blob)})
bin_ += blob
bin_ += b"\0" * (-len(bin_) % 4)
gltf["buffers"][0]["byteLength"] = len(bin_)
js = json.dumps(gltf, separators=(",", ":")).encode()
js += b" " * (-len(js) % 4)
out = (struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack("<II", len(js), 0x4E4F534A) + js
       + struct.pack("<II", len(bin_), 0x004E4942) + bytes(bin_))
open(GLB, "wb").write(out)

# ---------------------------------------------------------------- 3. check the GLB against the contract
data = open(GLB, "rb").read()
jlen = struct.unpack_from("<I", data, 12)[0]
G = json.loads(data[20:20 + jlen])
B = data[20 + jlen + 8:]
errors = []

def read(i):
    a = G["accessors"][i]
    w = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
    bv = G["bufferViews"][a["bufferView"]]
    if a["componentType"] != 5126 or bv.get("byteStride", w * 4) != w * 4:
        fail("unexpected accessor layout")
    flat = struct.unpack_from(f"<{a['count'] * w}f", B, bv.get("byteOffset", 0) + a.get("byteOffset", 0))
    return [flat[k:k + w] for k in range(0, len(flat), w)]

nodes = G["nodes"]
parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
mats = [m["name"] for m in G["materials"]]
names = [n["name"] for n in nodes]

def path_of(i):
    return (path_of(parent[i]) + "/" if i in parent else "") + nodes[i]["name"]

# the node tree: exactly the contract's names, each under the contract's parent, one root
if sorted(names) != sorted(TREE):
    errors.append(f"nodes differ from the contract: missing {sorted(set(TREE) - set(names))}, extra {sorted(set(names) - set(TREE))}")
for i, n in enumerate(nodes):
    want = TREE.get(n["name"], "?")
    have = nodes[parent[i]]["name"] if i in parent else None
    if want != "?" and want != have:
        errors.append(f"node {n['name']} is a child of {have}, the contract says {want}")
if [nodes[i]["name"] for i in G["scenes"][G.get("scene", 0)]["nodes"]] != ["Shardling"]:
    errors.append("the scene's only root must be Shardling")
paths = {path_of(i) for i in range(len(nodes))}
for p in GLOW_PATHS:
    if p not in paths:
        errors.append(f"glow node path {p} is not in the file")
for key in ("translation", "rotation", "scale"):
    if key in nodes[names.index("Shardling")]:
        errors.append(f"the root has a {key}: it must be the identity (the game places and yaws it)")

# materials: flat colours, single-sided, the stone not emissive, the glow emissive in its own colour
for m in G["materials"]:
    glow = any(m.get("emissiveFactor", [0, 0, 0]))
    if m["name"] in STONE and glow:
        errors.append(f"material {m['name']} must not be emissive")
    if m["name"] in ("core", "glow"):
        base, em = m["pbrMetallicRoughness"].get("baseColorFactor", [1, 1, 1, 1])[:3], m.get("emissiveFactor", [0, 0, 0])
        # the same hue: the exporter scales the emissive colour by its strength, so compare the directions
        if not glow or Vector(base).normalized().dot(Vector(em).normalized()) < 0.999:
            errors.append(f"material {m['name']} must be emissive with a matching base colour (base {base}, emissive {em})")
    if m.get("doubleSided"):
        errors.append(f"material {m['name']} is double-sided")
    if m.get("alphaMode", "OPAQUE") != "OPAQUE":
        errors.append(f"material {m['name']} is not opaque")
    if "baseColorTexture" in m.get("pbrMetallicRoughness", {}) or any(k.endswith("Texture") for k in m):
        errors.append(f"material {m['name']} has a texture")
if sorted(mats) != sorted(STONE + ("core", "glow")):
    errors.append(f"materials: {mats}")
if G.get("extensionsRequired") or set(G.get("extensionsUsed", [])) - {"KHR_materials_emissive_strength"}:
    errors.append(f"extensions: used {G.get('extensionsUsed')}, required {G.get('extensionsRequired')}")
if G.get("skins") or G.get("images") or G.get("textures"):
    errors.append("the file has skins or textures")

# meshes: the glow nodes have exactly their one glow material and no stone; nothing else uses a glow material
tris = verts = prims = 0
per_node = {}
for n in nodes:
    if "mesh" not in n:
        if n["name"] in GLOW:
            errors.append(f"glow node {n['name']} has no mesh")
        continue
    ps = G["meshes"][n["mesh"]]["primitives"]
    used = [mats[p["material"]] for p in ps]
    t = sum(G["accessors"][p["indices"]]["count"] // 3 for p in ps)
    v = sum(G["accessors"][p["attributes"]["POSITION"]]["count"] for p in ps)
    per_node[n["name"]] = (t, v, len(ps))
    tris, verts, prims = tris + t, verts + v, prims + len(ps)
    for p in ps:
        if set(p["attributes"]) - {"POSITION", "NORMAL"} or p.get("mode", 4) != 4 or "extensions" in p:
            errors.append(f"{n['name']}: a primitive has more than plain positions and normals: {sorted(p['attributes'])}")
    if n["name"] in GLOW:
        if used != [GLOW[n["name"]]]:
            errors.append(f"glow node {n['name']} uses {used}, not just {GLOW[n['name']]}")
    elif set(used) - set(STONE):
        errors.append(f"stone node {n['name']} uses a glow material: {used}")
for label, have in (("triangles", tris), ("GPU vertices", verts), ("primitives", prims), ("bytes", len(data))):
    if have > BUDGET[label]:
        errors.append(f"over budget: {have} {label}, at most {BUDGET[label]}")

# clips
def rest_of(node, path):
    return tuple(nodes[node].get(path, {"translation": (0, 0, 0), "rotation": (0, 0, 0, 1), "scale": (1, 1, 1)}[path]))

def same(path, a, b):
    return qangle(a, b) < math.radians(0.05) if path == "rotation" else max(abs(x - y) for x, y in zip(a, b)) < 2e-4

anims = {a["name"]: a for a in G["animations"]}
if sorted(anims) != sorted(CONTRACT) or len(G["animations"]) != len(CONTRACT):
    errors.append(f"clip names differ from the contract: {sorted(set(CONTRACT) ^ set(anims))}")
table, targets, FIRST = [], None, {}
for name, a in anims.items():
    if name not in CONTRACT:
        continue
    sec, loop, from_rest, to_rest = CONTRACT[name]
    first, last, length = {}, {}, 0.0
    for ch in a["channels"]:
        smp = a["samplers"][ch["sampler"]]
        t, v = read(smp["input"]), read(smp["output"])
        key = (ch["target"]["node"], ch["target"]["path"])
        first[key], last[key] = v[0], v[-1]
        length = max(length, t[-1][0])
        if smp.get("interpolation", "LINEAR") != "LINEAR" or abs(t[0][0]) > 1e-6 or len(t) != len(v) or any(b[0] <= a_[0] for a_, b in zip(t, t[1:])):
            errors.append(f"{name}: bad keys on {nodes[key[0]]['name']}.{key[1]}")
        if any(not all(math.isfinite(x) for x in row) for row in v):
            errors.append(f"{name}: a key of {nodes[key[0]]['name']}.{key[1]} is not a number")
    FIRST[name] = first
    if targets is None:
        targets = sorted(first)
    if sorted(first) != targets:
        errors.append(f"{name}: animates a different set of channels than {next(iter(anims))}")
    missing = [n for n in ANIMATED if not any(nodes[k[0]]["name"] == n for k in first)]
    extra = sorted({nodes[k[0]]["name"] for k in first} - set(ANIMATED))
    if missing or extra:
        errors.append(f"{name}: must key every animated node and no other (missing {missing}, extra {extra})")
    if any(abs(read(a["samplers"][c["sampler"]]["input"])[-1][0] - length) > 1e-6 for c in a["channels"]):
        errors.append(f"{name}: channels of different lengths")
    if abs(length - sec) > 1e-4:
        errors.append(f"{name}: is {length:.3f} s, the contract says {sec}")
    for wanted, pose, word in ((from_rest, first, "start"), (to_rest, last, "end")):
        off = [f"{nodes[k[0]]['name']}.{k[1]}" for k in pose if not same(k[1], pose[k], rest_of(*k))]
        if wanted and off:
            errors.append(f"{name}: does not {word} on the rest pose: {off[:6]}")
    if loop:
        off = [f"{nodes[k[0]]['name']}.{k[1]}" for k in first if not same(k[1], first[k], last[k])]
        if off:
            errors.append(f"{name}: the loop has a seam in {off[:6]}")
    table.append((name, length, loop, "rest" if from_rest else "under the floor", "rest" if to_rest else {"fuse": "swollen", "burst": "broken apart"}.get(name, "?")))
# the rest pose in the file = frame 0 of chase (the samples were converted by hand, so this checks the axes too)
for (node, path), vals in SAMPLES["chase"].items():
    if not same(path, vals[0], rest_of(NODE[node], path)):
        errors.append(f"chase frame 0 of {node}.{path} is not the node's rest value in the GLB")

# frame 0 of emerge: every vertex of every mesh is under the floor (y < 0 in glTF)
def local(i, pose):
    t = pose.get((i, "translation"), rest_of(i, "translation"))
    r = pose.get((i, "rotation"), rest_of(i, "rotation"))
    s = pose.get((i, "scale"), rest_of(i, "scale"))
    return Matrix.LocRotScale(Vector(t), Quaternion((r[3], r[0], r[1], r[2])), Vector(s))

def world(i, pose):
    return (world(parent[i], pose) if i in parent else Matrix.Identity(4)) @ local(i, pose)

def height(pose):
    """(lowest, highest) y of the whole model in a pose, with the node that reaches highest."""
    lo, hi = (99.0, ""), (-99.0, "")
    for i, n in enumerate(nodes):
        if "mesh" not in n:
            continue
        mw = world(i, pose)
        for p in G["meshes"][n["mesh"]]["primitives"]:
            for co in read(p["attributes"]["POSITION"]):
                y = (mw @ Vector(co)).y
                lo, hi = min(lo, (y, n["name"])), max(hi, (y, n["name"]))
    return lo, hi

rest_lo, rest_hi = height({})
if "emerge" in FIRST:
    _, top = height(FIRST["emerge"])
    if top[0] > 0:
        errors.append(f"emerge frame 0: {top[1]} reaches {top[0]:+.3f} m, above the floor")
else:
    top = (float("nan"), "?")
if rest_lo[0] < 0:
    errors.append(f"at rest {rest_lo[1]} is {rest_lo[0]:+.3f} m under the floor")

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "shardling.blend"))
if os.path.exists(os.path.join(HERE, "shardling.blend1")):
    os.remove(os.path.join(HERE, "shardling.blend1"))
print(f"wrote {GLB}: {len(out)} bytes ({len(out) / 1024:.1f} KB), {len(nodes)} nodes, {sum('mesh' in n for n in nodes)} meshes, "
      f"{tris} triangles, {verts} GPU vertices, {prims} primitives, {len(mats)} materials, {len(G['animations'])} animations")
print("per node (triangles, GPU vertices, primitives):", ", ".join(f"{n} {t}/{v}/{p}" for n, (t, v, p) in sorted(per_node.items())))
print(f"animation: {len(CHANNELS)} channels per clip, {kept} of {total} sampled keys kept, {len(blob) / 1024:.1f} KB of key data, JSON {len(js) / 1024:.1f} KB")
print("glow node paths:", ", ".join(GLOW_PATHS))
print("materials:", "; ".join(f"{m['name']} emissive {[round(x, 3) for x in m.get('emissiveFactor', [0, 0, 0])]}"
                              f"{' x' + str(m['extensions']['KHR_materials_emissive_strength']['emissiveStrength']) if 'extensions' in m else ''}"
                              f" doubleSided {bool(m.get('doubleSided'))}" for m in G["materials"]))
print(f"rest pose: lowest {rest_lo[0]:+.3f} m ({rest_lo[1]}), highest {rest_hi[0]:+.3f} m ({rest_hi[1]}); emerge frame 0: highest {top[0]:+.3f} m ({top[1]})")
for name, length, loop, begins, finishes in table:
    print(f"  {name:8s} {length:.2f} s  {'loop' if loop else '    '}  {begins} -> {finishes}")
if errors:
    fail("the GLB breaks the contract:\n  " + "\n  ".join(errors))
print("contract checks passed: node tree and paths, glow nodes, materials, budget, clip names and lengths, every clip keys "
      "every animated node, rest = chase frame 0, start/end poses, seamless loop, emerge starts under the floor")
