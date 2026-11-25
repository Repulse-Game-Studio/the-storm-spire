# Puts the model's compare_render.py renders under the concept turnaround at the same scale (floor and 1.2 m line up):
# row 1 the concept, row 2 the model upright, row 3 the in-game rest pose; writes <dir>/turn_cmp.jpg and
# <dir>/hero_cmp.jpg (0-hero.png next to the model's hero render, cropped to the model).
#   python3 compose_compare.py <dir with compare_render.py output>
import os, sys
from PIL import Image
S = sys.argv[1]
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
turn = Image.open(f"{D}/1-turnaround.png").convert("RGB")
PXM, FLOOR = 327 / 1.2, 645            # the turnaround: px per metre, floor row
W_M, H_M, FLOOR_FRAC, T = 1.4, 1.5, 0.88, 360
tw = int(T * W_M / H_M)
def crop(im, cx, floor, pxm):
    w, h = W_M * pxm, H_M * pxm
    top = floor - FLOOR_FRAC * h
    return im.crop((int(cx - w / 2), int(top), int(cx + w / 2), int(top + h))).resize((tw, T), Image.LANCZOS)
CX = {"front": 423, "side": 728, "back": 1040, "q34": 1360}
rows = [[crop(turn, CX[v], FLOOR, PXM) for v in CX]]
for pose in ("upright", "rest"):
    rows.append([crop(Image.open(f"{S}/{pose}_{v}.png").convert("RGB"), 350, 350 + 0.6 * 400, 400) for v in CX])
sheet = Image.new("RGB", (tw * 4, T * 3), (128, 128, 128))
for r, row in enumerate(rows):
    for c, im in enumerate(row):
        sheet.paste(im, (c * tw, r * T))
sheet.save(f"{S}/turn_cmp.jpg", quality=88)
hero = Image.open(f"{D}/0-hero.png").convert("RGB").crop((0, 0, 1110, 941)).resize((555, 470))
m = Image.open(f"{S}/rest_hero.png").convert("RGB")
bg, px = m.getpixel((5, 5)), m.load()
pts = [(x, y) for y in range(0, m.height, 2) for x in range(0, m.width, 2) if sum(abs(px[x, y][i] - bg[i]) for i in range(3)) > 30]
xs, ys = [p[0] for p in pts], [p[1] for p in pts]
cx, cy, s = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, max(max(xs) - min(xs), max(ys) - min(ys)) * 0.575
m = m.crop((int(cx - s), int(cy - s), int(cx + s), int(cy + s))).resize((470, 470), Image.LANCZOS)
out = Image.new("RGB", (555 + 8 + 470, 470), (20, 20, 20))
out.paste(hero, (0, 0)); out.paste(m, (563, 0))
out.save(f"{S}/hero_cmp.jpg", quality=88)
print("wrote", f"{S}/turn_cmp.jpg", f"{S}/hero_cmp.jpg")
