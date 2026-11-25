# Exports the Tempest Titan (run after build_titan.py): only the TempestTitan hierarchy, one 4 s loop named "idle".
# Writes tempest_titan.glb and tempest_titan.blend next to this file. Also checks that the loop is seamless.
import bpy, json, os, struct

HERE = globals().get("HERE") or os.path.dirname(bpy.data.texts[0].filepath if bpy.data.texts else __file__)
GLB = os.path.join(HERE, "tempest_titan.glb")
scene = bpy.context.scene
root = bpy.data.objects["TempestTitan"]
parts = [root, *root.children_recursive]

def pose(f):
    scene.frame_set(f)
    return {o.name: [round(x, 4) for row in o.matrix_world for x in row] for o in parts}
a, b = pose(scene.frame_start), pose(scene.frame_end)
bad = [n for n in a if max(abs(x - y) for x, y in zip(a[n], b[n])) > 1e-3]
print("loop seamless" if not bad else f"loop seam in: {bad}")

for o in bpy.data.objects:
    o.select_set(False)
for o in parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = root
scene.frame_set(0)
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_apply=True,
                          export_animations=True, export_animation_mode="ACTIVE_ACTIONS", export_frame_range=True,
                          export_force_sampling=True, export_yup=True, export_cameras=False, export_lights=False)

# name the merged animation "idle" (rewrite the GLB's JSON chunk)
data = open(GLB, "rb").read()
jlen = struct.unpack_from("<I", data, 12)[0]
gltf = json.loads(data[20:20 + jlen])
for anim in gltf.get("animations", []):
    anim["name"] = "idle"
js = json.dumps(gltf, separators=(",", ":")).encode()
js += b" " * (-len(js) % 4)
rest = data[20 + jlen:]
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + len(rest)) + struct.pack("<II", len(js), 0x4E4F534A) + js + rest
open(GLB, "wb").write(out)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "tempest_titan.blend"))
print("wrote", GLB, len(out), "bytes; animations:", [x["name"] for x in gltf.get("animations", [])])
