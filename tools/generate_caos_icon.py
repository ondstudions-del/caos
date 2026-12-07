import math
import os
import random
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SIZE = 1024
rng = random.Random(42)

# 1. Dark stormy dusk sky gradient
img = Image.new("RGBA", (SIZE, SIZE), (10, 12, 16, 255))
px = img.load()
for y in range(SIZE):
    t = y / SIZE
    if t < 0.62:
        k = t / 0.62
        r = int(12 + 52 * (k ** 1.7))
        g = int(16 + 24 * (k ** 1.8))
        b = int(26 + 18 * (1 - k))
    else:
        # Dark ocean & reflection zone
        k = (t - 0.62) / 0.38
        r = int(18 * (1 - k * 0.5) + 8)
        g = int(22 * (1 - k * 0.4) + 12)
        b = int(32 * (1 - k * 0.3) + 16)
    for x in range(SIZE):
        px[x, y] = (r, g, b, 255)

# 2. Fiery horizon storm glow behind ruined skyline
glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse([140, 360, 884, 760], fill=(220, 74, 24, 155))
gd.ellipse([260, 440, 764, 700], fill=(255, 138, 42, 175))
glow = glow.filter(ImageFilter.GaussianBlur(70))
img = Image.alpha_composite(img, glow)

# 3. Storm cloud streaks
clouds = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
cd = ImageDraw.Draw(clouds)
for i in range(18):
    cx = rng.randint(50, 960)
    cy = rng.randint(40, 440)
    w = rng.randint(180, 460)
    h = rng.randint(24, 68)
    alpha = rng.randint(40, 95)
    cd.ellipse([cx - w // 2, cy - h // 2, cx + w // 2, cy + h // 2], fill=(16, 20, 26, alpha))
clouds = clouds.filter(ImageFilter.GaussianBlur(24))
img = Image.alpha_composite(img, clouds)

# 4. Distant mountains + ruined city skyline silhouettes at horizon (y=635)
horizon = 635
skyline = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
sd = ImageDraw.Draw(skyline)
# Andean mountain silhouette
mountain_pts = [(0, horizon), (0, 520), (140, 455), (290, 515), (460, 430), (670, 505), (840, 445), (1024, 510), (1024, horizon)]
sd.polygon(mountain_pts, fill=(14, 17, 22, 235))

# Collapsed buildings / towers across the island bay
buildings = [
    (60, 470, 62), (132, 410, 76), (220, 455, 58), (288, 365, 84),
    (386, 430, 68), (470, 345, 92), (575, 420, 72), (660, 380, 82),
    (758, 440, 66), (836, 395, 78), (924, 465, 56),
]
for bx, by, bw in buildings:
    # Jagged/damaged roofline
    pts = [
        (bx, horizon),
        (bx, by + rng.randint(0, 18)),
        (bx + bw * 0.35, by),
        (bx + bw * 0.65, by + rng.randint(10, 34)),
        (bx + bw, by + rng.randint(4, 22)),
        (bx + bw, horizon),
    ]
    sd.polygon(pts, fill=(9, 11, 15, 255))
    # Few warm lit/burning windows
    for wy in range(by + 36, horizon - 18, 26):
        for wx in range(bx + 10, bx + bw - 14, 18):
            if rng.random() < 0.14:
                c = (255, 130, 40, 210) if rng.random() < 0.7 else (225, 200, 145, 150)
                sd.rectangle([wx, wy, wx + 7, wy + 11], fill=c)

img = Image.alpha_composite(img, skyline)

# 5. Ocean water ripples & firelight reflection below horizon
water = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
wd = ImageDraw.Draw(water)
for y in range(horizon, SIZE, 6):
    t = (y - horizon) / (SIZE - horizon)
    spread = int(110 + t * 240)
    alpha = int(110 * (1 - t * 0.65))
    x0 = 512 - spread + rng.randint(-28, 28)
    x1 = 512 + spread + rng.randint(-28, 28)
    wd.line([(x0, y), (x1, y)], fill=(240, 115, 36, alpha), width=3)
    # Dark wave bands
    wd.line([(0, y + 3), (SIZE, y + 3)], fill=(6, 10, 16, 135), width=2)
water = water.filter(ImageFilter.GaussianBlur(3))
img = Image.alpha_composite(img, water)

# 6. Floating glowing embers
embers = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
ed = ImageDraw.Draw(embers)
for _ in range(95):
    ex = rng.randint(90, 934)
    ey = rng.randint(210, 890)
    r = rng.randint(2, 6)
    ed.ellipse([ex - r, ey - r, ex + r, ey + r], fill=(255, rng.randint(95, 195), 40, rng.randint(120, 240)))
embers = embers.filter(ImageFilter.GaussianBlur(1.5))
img = Image.alpha_composite(img, embers)

# 7. Subtle dark radial vignette + outer metallic tactical reticle ring
vig = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
vd = ImageDraw.Draw(vig)
vd.ellipse([-80, -80, SIZE + 80, SIZE + 80], outline=(0, 0, 0, 195), width=140)
vig = vig.filter(ImageFilter.GaussianBlur(45))
img = Image.alpha_composite(img, vig)

hud = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
hd = ImageDraw.Draw(hud)
cx, cy = 512, 502
# Outer thin steel ring
hd.ellipse([cx - 355, cy - 355, cx + 355, cy + 355], outline=(215, 220, 225, 85), width=4)
# Four broken amber tactical arcs
r_arc = 330
for start_deg in (-32, 58, 148, 238):
    hd.arc([cx - r_arc, cy - r_arc, cx + r_arc, cy + r_arc], start=start_deg, end=start_deg + 64, fill=(235, 118, 36, 235), width=14)
# Crosshair ticks
for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
    hd.line([(cx + dx * 305, cy + dy * 305), (cx + dx * 372, cy + dy * 372)], fill=(235, 118, 36, 220), width=7)
# Crimson diagonal slash emblem behind CAOS
hd.line([(cx + 185, cy - 175), (cx - 185, cy + 175)], fill=(195, 36, 28, 195), width=26)
img = Image.alpha_composite(img, hud)

# 8. Bold distressed/clean metallic typography: CAOS + OND-S
txt = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
td = ImageDraw.Draw(txt)

def load_font(size):
    for fp in [
        r"C:\Windows\Fonts\impact.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\seguibl.ttf",
    ]:
        if os.path.exists(fp):
            return ImageFont.truetype(fp, size)
    return ImageFont.load_default()

f_main = load_font(196)
f_sub = load_font(44)
title = "CAOS"
bb = td.textbbox((0, 0), title, font=f_main)
tw, th = bb[2] - bb[0], bb[3] - bb[1]
tx = (SIZE - tw) // 2 - bb[0]
ty = 478 - th // 2 - bb[1]

# Dark shadow + warm metallic off-white lettering
td.text((tx + 6, ty + 10), title, font=f_main, fill=(0, 0, 0, 225))
td.text((tx, ty), title, font=f_main, fill=(242, 238, 230, 255))

sub = "OND-S  •  SURVIVAL"
sbb = td.textbbox((0, 0), sub, font=f_sub)
sw = sbb[2] - sbb[0]
td.text(((SIZE - sw) // 2 - sbb[0] + 2, 624), sub, font=f_sub, fill=(0, 0, 0, 210))
td.text(((SIZE - sw) // 2 - sbb[0], 622), sub, font=f_sub, fill=(242, 138, 46, 255))

img = Image.alpha_composite(img, txt)

out_png = os.path.join(os.path.dirname(os.path.dirname(__file__)), "mobile", "assets", "branding", "caos_icon.png")
out_ico = os.path.join(os.path.dirname(os.path.dirname(__file__)), "mobile", "assets", "branding", "app_icon.ico")
img.convert("RGBA").save(out_png, "PNG")
img.convert("RGBA").save(out_ico, format="ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("Generated icon PNG:", out_png, "and ICO:", out_ico)
