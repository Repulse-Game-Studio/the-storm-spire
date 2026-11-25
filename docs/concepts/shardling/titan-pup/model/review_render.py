# Review renders of the Shardling (run after build_shardling.py, or on shardling.blend). Lights and the camera go
# in a "review" collection, which the export leaves out.
#   blender -b --factory-startup --python build_shardling.py --python review_render.py -- <out prefix> [views] [size]
#   views: comma list of hero,front,side,back,top,far (default hero,front,side). far = the hero angle from 12 m, the
#   size it has in the game. With UPRIGHT=1 in the environment the rig's rest lean is taken out first.
import bpy, math, os, sys
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = ARGS[0] if ARGS else "/tmp/shardling"
VIEWS = ARGS[1].split(",") if len(ARGS) > 1 else ["hero", "front", "side"]
SIZE = int(ARGS[2]) if len(ARGS) > 2 else 900

scene = bpy.context.scene
if os.environ.get("UPRIGHT") and "rig" in bpy.data.objects:
    rig = bpy.data.objects["rig"]
    if rig.animation_data:
        rig.animation_data.action = None
    rig.rotation_euler = (0, 0, 0)
rc = bpy.data.collections.get("review") or bpy.data.collections.new("review")
if rc.name not in scene.collection.children:
    scene.collection.children.link(rc)
for o in list(rc.objects):
    bpy.data.objects.remove(o, do_unlink=True)

# The lights hang on `lamp`, which aim() turns with the camera: every view is lit as the hero view is. (With fixed
# lights the side and back views came out nearly black: the key, the rim and the fill all shine from the front.)
lamp = bpy.data.objects.new("lamp", None)
rc.objects.link(lamp)
HERO_AZ = math.atan2(-1.25, 2.3)     # the hero camera's bearing; the lights below are set up for it

def light(name, kind, loc, energy, color, rot=None, size=None):
    l = bpy.data.lights.new(name, kind)
    l.energy, l.color = energy, color
    if size:
        l.shadow_soft_size = size
    o = bpy.data.objects.new(name, l)
    rc.objects.link(o)
    o.parent = lamp
    o.location = loc
    if rot:
        o.rotation_euler = [math.radians(a) for a in rot]
    return o

# the Titan's review lights (a key from the front left above, a cyan one from the front right above, a fill from
# below in front), and one from behind
light("key", "SUN", (0, 0, 10), 2.2, (0.75, 0.82, 1.0), rot=(55, 0, -35))
light("rim", "SUN", (0, 0, 10), 1.6, (0.4, 0.9, 1.0), rot=(-60, 0, 160))
light("back", "SUN", (0, 0, 10), 1.0, (0.7, 0.78, 1.0), rot=(-50, 0, 35))     # not in the Titan's set: it outlines the far side
light("fill", "POINT", (0, -1.0, -0.2), 12, (0.5, 0.6, 1.0), size=0.4)

w = scene.world or bpy.data.worlds.new("World")
scene.world = w
try:
    w.use_nodes = True
except Exception:
    pass
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.018, 0.024, 0.045, 1)
bg.inputs[1].default_value = 2.0

cam_data = bpy.data.cameras.new("cam")
cam = bpy.data.objects.new("cam", cam_data)
rc.objects.link(cam)
scene.camera = cam

def aim(loc, target, lens=35, ortho=None):
    cam.location = Vector(loc)
    lamp.rotation_euler = (0, 0, 0 if abs(loc[2]) > 5 else math.atan2(loc[0], -loc[1]) - HERO_AZ)
    d = Vector(target) - cam.location
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    if ortho:
        cam_data.type, cam_data.ortho_scale = "ORTHO", ortho
    else:
        cam_data.type, cam_data.lens = "PERSP", lens

MID = (0, 0, 0.62)
SHOTS = {
    "hero": lambda: aim((-1.25, -2.3, 0.5), (0.02, 0, 0.6), lens=42),       # 3/4 front from a little below, as 0-hero.png
    "front": lambda: aim((0, -6, 0.62), MID, ortho=1.7),
    "side": lambda: aim((-6, 0, 0.62), MID, ortho=1.7),                     # from its right: the face looks to the right, as in the turnaround
    "back": lambda: aim((0, 6, 0.62), MID, ortho=1.7),
    "top": lambda: aim((0, -0.01, 6), MID, ortho=1.7),
    "q34": lambda: aim((3.4, -4.6, 0.62), MID, ortho=1.7),                  # the turnaround's 3/4
    "far": lambda: aim((-4.5, -10.5, 3.2), (0, 0, 0.6), lens=50),           # about 12 m away, from above: the size it has in the game
}
r = scene.render
r.engine = "BLENDER_EEVEE"
r.resolution_x, r.resolution_y, r.resolution_percentage = SIZE, SIZE, 100
r.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"
try:
    scene.eevee.taa_render_samples = 16
except Exception:
    pass
for v in VIEWS:
    SHOTS[v]()
    r.filepath = f"{OUT}{v}.png"
    bpy.ops.render.render(write_still=True)
    print("rendered", r.filepath)
