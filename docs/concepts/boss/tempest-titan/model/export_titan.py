# Exports the Tempest Titan (run after build_titan.py and anim_titan.py): tempest_titan.glb with one glTF animation
# per clip of ../CONTRACT.md, and tempest_titan.blend. It stops with an error if the result breaks the contract.
#   1. Blender exports the model at rest (idle frame 0) with no animation.
#   2. Every clip's action is sampled at 30 fps and written as a glTF animation (LINEAR samplers). Keys that the
#      neighbours already give by interpolation are dropped; every clip still has a channel for every animated
#      node (also the ones it leaves at rest), so an engine that switches clips always puts every node back.
#   3. Checks, on the GLB itself: node and material names, the glow nodes, the 25 clip names and lengths, loops
#      are seamless, and each clip starts and ends on the pose the contract names (rest, the attack's pose, slumped).
# Set HERE (this folder) before running when the file is not run from disk.
import bpy, json, math, os, struct
from mathutils import Euler, Quaternion, Vector

HERE = globals().get("HERE") or os.path.dirname(bpy.data.texts[0].filepath if bpy.data.texts else __file__)
GLB = os.path.join(HERE, "tempest_titan.glb")
FPS = 30
TOL_MOVE, TOL_TURN = 0.002, math.radians(0.15)     # a key is dropped when interpolation is this close to it
MAX_TURN = math.radians(120)                       # ... and spins keep a key at least this often
scene = bpy.context.scene
root = bpy.data.objects["TempestTitan"]
parts = [root, *root.children_recursive]
KINDS = ("bolts", "orb", "clap", "sweep", "shards", "skyfall")
#        clip: (seconds, loop, starts on, ends on)
CONTRACT = {"idle": (4.0, True, "rest", "rest"), "idle_enraged": (4.0, True, "rest", "rest"),
            "hit": (0.4, False, "rest", "rest"), "overload_in": (0.8, False, "rest", "slumped"),
            "overload": (2.0, True, "slumped", "slumped"), "overload_out": (0.8, False, "slumped", "rest"),
            "death": (2.5, False, "rest", None)}
for k in KINDS:
    CONTRACT.update({f"windup_{k}": (0.6, False, "rest", k), f"charge_{k}": (1.0, True, k, k), f"fire_{k}": ((0.8, 1.2), False, k, "rest")})
GLOW = {"core": ("body", "core"), "eyes": ("head", "eyes"), "seams_torso": ("torso", "seam")}
for s in "LR":
    GLOW.update({f"seams_{p}_{s}": (f"{p}_{s}", "seam") for p in ("shoulder", "upperarm", "fist")})
STONE = ("stone_light", "stone_dark", "funnel", "debris")
ORDER = list(scene["clips"])

def fail(msg):
    raise RuntimeError("export_titan: " + msg)

def play(name):
    act = bpy.data.actions[name]
    for slot in act.slots:
        ad = bpy.data.objects[slot.name_display].animation_data
        ad.action, ad.action_slot = act, slot

# ---------------------------------------------------------------- 1. the model at rest
play("idle")
scene.frame_set(0)
for o in bpy.data.objects:
    o.select_set(o in parts)
bpy.context.view_layer.objects.active = root
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_apply=True, export_animations=False,
                          export_yup=True, export_cameras=False, export_lights=False, export_extras=False)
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

def sample(name):
    """{(node name, glTF path): [value per frame]} for one action."""
    act = bpy.data.actions[name]
    n = round(act["seconds"] * FPS)
    strip = act.layers[0].strips[0]
    out = {}
    for slot in act.slots:
        curves = {}
        for fc in strip.channelbag(slot).fcurves:
            curves.setdefault(fc.data_path, [None] * 3)[fc.array_index] = fc
        for path, fcs in curves.items():
            if None in fcs:
                fail(f"{name}: {slot.name_display}.{path} is missing a component")
            vals = [to_gltf(PATHS[path], [fc.evaluate(f) for fc in fcs]) for f in range(n + 1)]
            if path == "rotation_euler":
                for i in range(1, len(vals)):          # keep neighbouring quaternions on the same side
                    if sum(a * b for a, b in zip(vals[i - 1], vals[i])) < 0:
                        vals[i] = tuple(-c for c in vals[i])
            out[slot.name_display, PATHS[path]] = vals
    return out

def qangle(a, b):
    return 2 * math.acos(min(1.0, abs(sum(x * y for x, y in zip(a, b)))))

def slerp(a, b, k):
    qa, qb = Quaternion((a[3], a[0], a[1], a[2])), Quaternion((b[3], b[0], b[1], b[2]))
    q = qa.slerp(qb, k)
    return (q.x, q.y, q.z, q.w)

def thin(vals, rot):
    """The frames to keep: every dropped frame is within tolerance of the line between its kept neighbours."""
    keep, i, n = [0], 0, len(vals) - 1
    while i < n:
        j = i + 1
        while j < n:
            c = j + 1                                   # can the key at j go, i.e. can i connect straight to c?
            if rot and qangle(vals[i], vals[c]) > MAX_TURN:
                break
            ok = True
            for m in range(i + 1, c):
                k = (m - i) / (c - i)
                if rot:
                    ok = qangle(slerp(vals[i], vals[c], k), vals[m]) <= TOL_TURN
                else:
                    ok = max(abs(a + (b - a) * k - x) for a, b, x in zip(vals[i], vals[c], vals[m])) <= TOL_MOVE
                if not ok:
                    break
            if not ok:
                break
            j = c
        keep.append(j)
        i = j
    return keep

SAMPLES = {name: sample(name) for name in ORDER}
CHANNELS = sorted(SAMPLES["idle"])
for name in ORDER:
    if sorted(SAMPLES[name]) != CHANNELS:
        fail(f"{name} does not key the same channels as idle")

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
    for node, path in CHANNELS:
        vals = SAMPLES[name][node, path]
        keep = thin(vals, path == "rotation")
        kept, total = kept + len(keep), total + len(vals)
        anim["samplers"].append({"input": accessor([f / FPS for f in keep], "SCALAR", times=True), "interpolation": "LINEAR",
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
    off = G["bufferViews"][a["bufferView"]].get("byteOffset", 0) + a.get("byteOffset", 0)
    flat = struct.unpack_from(f"<{a['count'] * w}f", B, off)
    return [flat[k:k + w] for k in range(0, len(flat), w)]

nodes = G["nodes"]
parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
mats = [m["name"] for m in G["materials"]]
EXPECT = (["TempestTitan", "body", "torso", "core", "head", "funnel", "tip", "cone"] + [f"{p}_{s}" for p in ("shoulder", "upperarm", "fist") for s in "LR"]
          + [f"ring_{i}" for i in range(1, 7)] + [f"orbit_{i}" for i in range(1, 9)] + [f"rock_{i}" for i in range(1, 9)]
          + [n for n in GLOW if n != "core"])
names = [n["name"] for n in nodes]
if sorted(names) != sorted(EXPECT):
    errors.append(f"nodes differ from the contract: missing {sorted(set(EXPECT) - set(names))}, extra {sorted(set(names) - set(EXPECT))}")
for m in G["materials"]:
    glow = any(m.get("emissiveFactor", [0, 0, 0]))
    if m["name"] in STONE and glow:
        errors.append(f"material {m['name']} must not be emissive")
    if m["name"] in ("core", "eyes", "seam"):
        base, em = m["pbrMetallicRoughness"].get("baseColorFactor", [1, 1, 1, 1])[:3], m.get("emissiveFactor", [0, 0, 0])
        # the same hue: the exporter scales the emissive colour by its strength, so compare the directions
        if not glow or Vector(base).normalized().dot(Vector(em).normalized()) < 0.999:
            errors.append(f"material {m['name']} must be emissive with a matching base colour (base {base}, emissive {em})")
    if m.get("doubleSided"):
        errors.append(f"material {m['name']} is double-sided")
    if "baseColorTexture" in m.get("pbrMetallicRoughness", {}):
        errors.append(f"material {m['name']} has a texture")
if sorted(mats) != sorted(STONE + ("core", "eyes", "seam")):
    errors.append(f"materials: {mats}")
tris = verts = prims = 0
for n in nodes:
    if "mesh" not in n:
        continue
    used = [mats[p["material"]] for p in G["meshes"][n["mesh"]]["primitives"]]
    for p in G["meshes"][n["mesh"]]["primitives"]:
        tris += G["accessors"][p["indices"]]["count"] // 3
        verts += G["accessors"][p["attributes"]["POSITION"]]["count"]
        prims += 1
    if n["name"] in GLOW:
        want_parent, want_mat = GLOW[n["name"]]
        if used != [want_mat]:
            errors.append(f"glow node {n['name']} uses {used}, not just {want_mat}")
        if nodes[parent[NODE[n["name"]]]]["name"] != want_parent:
            errors.append(f"glow node {n['name']} is not a child of {want_parent}")
    elif set(used) - set(STONE):
        errors.append(f"stone node {n['name']} uses a glow material: {used}")
if G.get("extensionsRequired"):
    errors.append(f"required extensions: {G['extensionsRequired']}")

def rest_of(node, path):
    return tuple(nodes[node].get(path, {"translation": (0, 0, 0), "rotation": (0, 0, 0, 1), "scale": (1, 1, 1)}[path]))

def same(path, a, b):
    return qangle(a, b) < math.radians(0.05) if path == "rotation" else max(abs(x - y) for x, y in zip(a, b)) < 2e-4

anims = {a["name"]: a for a in G["animations"]}
if [a["name"] for a in G["animations"]] != ORDER or sorted(ORDER) != sorted(CONTRACT):
    errors.append(f"clip names differ from the contract: {sorted(set(CONTRACT) ^ set(anims))}")
ends, table = {}, []
targets = None
for name, a in anims.items():
    sec, loop, begins, finishes = CONTRACT[name]
    first, last, length = {}, {}, 0.0
    for ch in a["channels"]:
        smp = a["samplers"][ch["sampler"]]
        t, v = read(smp["input"]), read(smp["output"])
        key = (ch["target"]["node"], ch["target"]["path"])
        first[key], last[key] = v[0], v[-1]
        length = max(length, t[-1][0])
        if abs(t[0][0]) > 1e-6 or len(t) != len(v) or any(b[0] <= a_[0] for a_, b in zip(t, t[1:])):
            errors.append(f"{name}: bad key times on {nodes[key[0]]['name']}.{key[1]}")
        if abs(t[-1][0] - length) > 1e-6 and length == t[-1][0]:
            pass
    if targets is None:
        targets = sorted(first)
    if sorted(first) != targets:
        errors.append(f"{name}: animates a different set of channels than idle")
    if any(abs(read(a["samplers"][c["sampler"]]["input"])[-1][0] - length) > 1e-6 for c in a["channels"]):
        errors.append(f"{name}: channels of different lengths")
    lo, hi = sec if isinstance(sec, tuple) else (sec, sec)
    if not lo - 1e-4 <= length <= hi + 1e-4:
        errors.append(f"{name}: is {length:.3f} s, the contract says {sec}")
    for label, pose in ((begins, first), (finishes, last)):
        if label is None:
            continue
        ref = {k: rest_of(*k) for k in pose} if label == "rest" else ends.setdefault(label, pose)
        off = [f"{nodes[k[0]]['name']}.{k[1]}" for k in pose if not same(k[1], pose[k], ref[k])]
        if off:
            errors.append(f"{name}: does not {'start' if pose is first else 'end'} on the {label} pose: {off[:6]}")
    if loop:
        off = [f"{nodes[k[0]]['name']}.{k[1]}" for k in first if not same(k[1], first[k], last[k])]
        if off:
            errors.append(f"{name}: the loop has a seam in {off[:6]}")
    table.append((name, length, loop, begins, finishes or "broken apart"))
# the rest pose in the file must be the model as built (the samples were converted by hand, so check the axes too)
for (node, path), vals in SAMPLES["idle"].items():
    if not same(path, vals[0], rest_of(NODE[node], path)):
        errors.append(f"idle frame 0 of {node}.{path} is not the node's rest value in the GLB")

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "tempest_titan.blend"))
if os.path.exists(os.path.join(HERE, "tempest_titan.blend1")):
    os.remove(os.path.join(HERE, "tempest_titan.blend1"))
print(f"wrote {GLB}: {len(out)} bytes ({len(out) / 1024:.0f} KB), {len(nodes)} nodes, {sum('mesh' in n for n in nodes)} meshes, "
      f"{tris} triangles, {verts} GPU vertices, {prims} primitives, {len(mats)} materials, {len(G['animations'])} animations")
print(f"animation: {len(CHANNELS)} channels per clip, {kept} of {total} sampled keys kept, {len(blob) / 1024:.0f} KB of key data, JSON {len(js) / 1024:.0f} KB")
print("glow nodes:", ", ".join(f"{n} ({GLOW[n][1]}, child of {GLOW[n][0]})" for n in GLOW if n in NODE))
print("materials:", "; ".join(f"{m['name']} emissive {[round(x, 3) for x in m.get('emissiveFactor', [0, 0, 0])]}"
                              f"{' x' + str(m['extensions']['KHR_materials_emissive_strength']['emissiveStrength']) if 'extensions' in m else ''}"
                              f" doubleSided {bool(m.get('doubleSided'))}" for m in G["materials"]))
for name, length, loop, begins, finishes in table:
    print(f"  {name:16s} {length:.2f} s  {'loop' if loop else '    '}  {begins} -> {finishes}")
if errors:
    fail("the GLB breaks the contract:\n  " + "\n  ".join(errors))
print("contract checks passed: names, glow nodes, materials, clip lengths, seamless loops, start/end poses")
