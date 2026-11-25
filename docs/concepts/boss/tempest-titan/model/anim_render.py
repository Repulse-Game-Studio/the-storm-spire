# Renders frames of the Titan's clips for review (run after anim_titan.py). Set JOBS (and optionally RES, VIEW)
# before running: JOBS = [(clip name, frame, output png), ...]. Lights and camera go in the "review" collection.
import bpy, math
from mathutils import Vector

JOBS = globals().get("JOBS", [("idle", 0, "/tmp/titan_idle_000.png")])
RES = globals().get("RES", (480, 540))
VIEW = globals().get("VIEW", "hero")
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
light("fill", "POINT", (0, -8, -6), 900, (0.5, 0.6, 1.0), size=3)
w = scene.world or bpy.data.worlds.new("World")
scene.world = w
try:
    w.use_nodes = True
except Exception:
    pass
bg = w.node_tree.nodes.get("Background")
bg.inputs[0].default_value = (0.018, 0.024, 0.045, 1)
bg.inputs[1].default_value = 1.0
cam_data = bpy.data.cameras.new("cam")
cam = bpy.data.objects.new("cam", cam_data)
rc.objects.link(cam)
scene.camera = cam
# hero: the player's view, from the front-left and below. wide: the same, further back (for the death).
loc, target, lens = {"hero": ((-11, -19, -7.5), (0, 0.4, -0.6), 50), "wide": ((-16, -30, -11), (0, 0.6, -4.5), 42),
                     "front": ((0, -30, -1), (0, 1.2, -0.6), 62), "side": ((30, 0.6, -1), (0, 0.6, -1.0), 50),
                     "top": ((0, 0.5, 34), (0, 0.4, 0), 70)}[VIEW]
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
    scene.frame_set(frame)
    r.filepath = path
    bpy.ops.render.render(write_still=True)
play("idle")
scene.frame_set(0)
print("rendered", len(JOBS))
