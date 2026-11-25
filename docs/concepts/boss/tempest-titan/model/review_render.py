# Review renders of the Tempest Titan (run after build_titan.py). Lights and cameras go in a "review" collection,
# which the export leaves out. Set OUT and FRAMES below (or from the caller) before running.
import bpy, math
from mathutils import Vector

OUT = globals().get("OUT", "/tmp/titan")
FRAMES = globals().get("FRAMES", [0])
VIEWS = globals().get("VIEWS", ["hero", "front", "side"])

scene = bpy.context.scene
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
    return o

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

def aim(loc, target, lens=35, ortho=None):
    cam.location = Vector(loc)
    d = Vector(target) - cam.location
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    if ortho:
        cam_data.type, cam_data.ortho_scale = "ORTHO", ortho
    else:
        cam_data.type, cam_data.lens = "PERSP", lens

SHOTS = {
    "hero": lambda: aim((-11, -15, -5), (0, 1.0, -1.5), lens=30),
    "front": lambda: aim((0, -30, -2), (0, 1.2, -2), ortho=19),
    "side": lambda: aim((30, 1.2, -2), (0, 1.2, -2), ortho=19),
}
r = scene.render
r.engine = "BLENDER_EEVEE"
r.resolution_x, r.resolution_y = 1280, 720
r.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"
try:
    scene.eevee.taa_render_samples = 16
    scene.eevee.use_bloom = True
except Exception:
    pass
out = []
for v in VIEWS:
    SHOTS[v]()
    for f in FRAMES:
        scene.frame_set(f)
        r.filepath = f"{OUT}_{v}_{f:03d}.png"
        bpy.ops.render.render(write_still=True)
        out.append(r.filepath)
scene.frame_set(0)
print("\n".join(out))
