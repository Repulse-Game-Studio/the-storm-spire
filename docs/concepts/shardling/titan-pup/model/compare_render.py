# Renders the Shardling like 1-turnaround.png (for compose_compare.py): mid-grey studio, soft even light, orthographic front/side/back/3-4
# at one scale (1.2 m = a fixed share of the frame, the floor at a fixed row), and the hero angle in the rest pose.
#   blender -b shardling.blend --python compare_render.py -- <out dir>   then   python3 compose_compare.py <out dir>
import bpy, math, os, sys
from mathutils import Vector
OUT = sys.argv[sys.argv.index("--") + 1]
scene = bpy.context.scene
rig = bpy.data.objects["rig"]
act = rig.animation_data.action if rig.animation_data else None
rest_rot = tuple(rig.rotation_euler)
rc = bpy.data.collections.new("cmp"); scene.collection.children.link(rc)
# The lights turn with the camera (they hang on `lamp`, which aim() turns to the view), so every view is lit like the
# turnaround's: soft, from above and the camera's left. (Pass 1 had three fixed suns that all shone from the front,
# so the side and back views came out nearly black.)
lamp = bpy.data.objects.new("lamp", None); rc.objects.link(lamp)
def light(name, kind, energy, rot, color=(1, 1, 1)):
    l = bpy.data.lights.new(name, kind); l.energy = energy; l.color = color
    o = bpy.data.objects.new(name, l); rc.objects.link(o); o.parent = lamp; o.rotation_euler = [math.radians(a) for a in rot]
light("key", "SUN", 3.0, (52, 0, -38))      # from above, the camera's left
light("fill", "SUN", 1.3, (68, 0, 48))      # from the camera's right, lower
light("top", "SUN", 0.9, (8, 0, 0))
light("under", "SUN", 0.45, (118, 0, 10))   # from below in front: the undersides stay readable
w = scene.world or bpy.data.worlds.new("W"); scene.world = w; w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.2, 0.2, 0.2, 1); bg.inputs[1].default_value = 1.0
cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd); rc.objects.link(cam); scene.camera = cam
r = scene.render; r.engine = "BLENDER_EEVEE"; r.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"
try: scene.eevee.taa_render_samples = 32
except Exception: pass
r.resolution_x, r.resolution_y = 700, 700
ORTHO = 1.75  # frame = 1.75 m tall
def aim(loc, target, ortho=None, lens=42):
    lamp.rotation_euler = (0, 0, math.atan2(loc[0], -loc[1]))
    cam.location = Vector(loc); cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    if ortho: cd.type, cd.ortho_scale = "ORTHO", ortho
    else: cd.type, cd.lens = "PERSP", lens
C = 0.6  # frame centre height: the floor sits ORTHO/2 - C below the middle
VIEWS = {"front": (0, -6, C), "side": (-6, 0, C), "back": (0, 6, C), "q34": (3.4, -4.6, C)}
def upright(on):
    if on:
        if rig.animation_data: rig.animation_data.action = None
        rig.rotation_euler = (0, 0, 0)
    else:
        if rig.animation_data: rig.animation_data.action = act
        scene.frame_set(0)
for pose in ("upright", "rest"):
    upright(pose == "upright")
    for v, loc in VIEWS.items():
        aim(loc, (0, 0, C), ortho=ORTHO); r.filepath = f"{OUT}/{pose}_{v}.png"; bpy.ops.render.render(write_still=True)
upright(False)
r.resolution_x, r.resolution_y = 900, 900
aim((-1.25, -2.3, 0.5), (0.02, 0, 0.6)); r.filepath = f"{OUT}/rest_hero.png"; bpy.ops.render.render(write_still=True)
print("DONE")
