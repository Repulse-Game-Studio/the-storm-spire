# Renders frames of the Shardling's clips for review (run on shardling.blend, or after anim_shardling.py):
#   blender -b shardling.blend --python anim_render.py -- <view> <width> <height> <clip>:<frame>:<out.png> ...
# view: hero (3/4 front, a little above), wide (the same, further back, for the burst), front, side.
# Lights, the camera and a floor (so emerge shows the floor line) go in the "review" collection, which the export
# leaves out. Frames may be fractional (hit ends on frame 7.5).
import bpy, math, sys
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1:]
VIEW, RES = ARGS[0], (int(ARGS[1]), int(ARGS[2]))
JOBS = [(j.split(":")[0], float(j.split(":")[1]), j.split(":", 2)[2]) for j in ARGS[3:]]
scene = bpy.context.scene

def play(name):
    act = bpy.data.actions[name]
    for slot in act.slots:
        ad = bpy.data.objects[slot.name_display].animation_data
        ad.action, ad.action_slot = act, slot

rc = bpy.data.collections.get("review") or bpy.data.collections.new("review")
if rc.name not in scene.collection.children:
    scene.collection.children.link(rc)
for o in list(rc.objects):
    bpy.data.objects.remove(o, do_unlink=True)

def light(name, kind, loc, energy, color, rot=None, size=None):
    l = bpy.data.lights.new(name, kind)
    l.energy, l.color = energy, color
    if size:
        l.shadow_soft_size = size
    o = bpy.data.objects.new(name, l)
    rc.objects.link(o)
    o.location = loc
    if rot:
        o.rotation_euler = [math.radians(a) for a in rot]

light("key", "SUN", (0, 0, 10), 2.2, (0.75, 0.82, 1.0), rot=(55, 0, -35))
light("rim", "SUN", (0, 0, 10), 1.6, (0.4, 0.9, 1.0), rot=(-60, 0, 160))
light("back", "SUN", (0, 0, 10), 1.0, (0.7, 0.78, 1.0), rot=(-50, 0, 35))     # not in the Titan's set: so the side and back views show
light("fill", "POINT", (0, -1.0, 0.3), 12, (0.5, 0.6, 1.0), size=0.4)
w = scene.world or bpy.data.worlds.new("World")
scene.world = w
try:
    w.use_nodes = True
except Exception:
    pass
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.018, 0.024, 0.045, 1)
bg.inputs[1].default_value = 2.0

fm = bpy.data.meshes.new("floor")
fm.from_pydata([(-4, -4, 0), (4, -4, 0), (4, 4, 0), (-4, 4, 0)], [], [(0, 1, 2, 3)])
mat = bpy.data.materials.new("review_floor")
mat.diffuse_color = (0.03, 0.035, 0.05, 1)
try:
    mat.use_nodes = True
except Exception:
    pass
bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Base Color"].default_value = (0.03, 0.035, 0.05, 1)
bsdf.inputs["Roughness"].default_value = 0.9
fm.materials.append(mat)
floor = bpy.data.objects.new("review_floor", fm)
rc.objects.link(floor)

cam_data = bpy.data.cameras.new("cam")
cam = bpy.data.objects.new("cam", cam_data)
rc.objects.link(cam)
scene.camera = cam
loc, target, lens = {"hero": ((-1.9, -3.4, 1.25), (0, -0.05, 0.62), 50), "wide": ((-3.2, -5.6, 2.2), (0, 0, 0.7), 58),
                     "front": ((0, -5, 0.8), (0, 0, 0.65), 60), "side": ((-5, 0, 0.8), (0, 0, 0.65), 60)}[VIEW]
cam.location = Vector(loc)
cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
cam_data.lens = lens
r = scene.render
r.engine = "BLENDER_EEVEE"
r.resolution_x, r.resolution_y = RES
r.resolution_percentage = 100
r.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"
try:
    scene.eevee.taa_render_samples = 8
except Exception:
    pass
last = None
for name, frame, path in JOBS:
    if name != last:
        play(name)
        last = name
    scene.frame_set(int(frame), subframe=frame - int(frame))
    r.filepath = path
    bpy.ops.render.render(write_still=True)
play("chase")
scene.frame_set(0)
print("rendered", len(JOBS))
