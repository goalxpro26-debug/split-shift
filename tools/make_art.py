#!/usr/bin/env python3
"""Split Shift - all art drawn in code with PIL. No AI images, no
downloads. A night shift at a small Highland airport: deep blue
night sky, rain on the window, a split-flap departure board glow,
runway lights in the distance, warm terminal floor. The model is a
simple flat-style figure; each garment is its own sprite drawn on
a transparent canvas at the exact aspect the GUI displays it at,
so nothing is ever squeezed.
PIL y is down; the game uses GUI coords (y up), so a GUI point
(x, y) is drawn at PIL (x, 640 - y).
"""
import math
import os
import random

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(os.path.dirname(HERE), "art")
os.makedirs(ART, exist_ok=True)

rng = random.Random(20261206)

OUT = (16, 18, 32, 255)
SKY_T = (10, 16, 44, 255)
SKY_M = (24, 38, 78, 255)
SKY_B = (52, 74, 120, 255)
FLOOR = (58, 52, 66, 255)
FLOOR_L = (74, 66, 82, 255)
WHITE = (245, 242, 230, 255)
GOLD = (255, 205, 60, 255)
AMBER = (255, 184, 51, 255)
RED = (235, 64, 56, 255)
PINK = (240, 90, 160, 255)
YELLOW = (255, 204, 51, 255)
GREEN = (64, 191, 89, 255)
TEAL = (33, 160, 150, 255)
BLUE = (60, 120, 235, 255)
PURPLE = (150, 90, 210, 255)
ORANGE = (245, 140, 40, 255)
SKIN = (222, 178, 140, 255)
SKIN_D = (198, 152, 116, 255)
HAIR = (90, 60, 40, 255)
GREY = (120, 120, 130, 255)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def save(img, name):
    p = os.path.join(ART, name)
    img.save(p, "PNG")
    print("wrote", p, img.size)


def blend(fg, bg, a):
    """Opaque RGBA result of drawing fg (RGB) at alpha a over bg (RGB)."""
    return tuple(int(fg[i] * a / 255 + bg[i] * (1 - a / 255))
                 for i in range(3)) + (255,)


def circle(d, cx, cy, r, fill, outline=None, width=1):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=fill,
              outline=outline, width=width)


def rrect(d, box, rad, fill, outline=None, width=1):
    d.rounded_rectangle(box, radius=rad, fill=fill, outline=outline, width=width)


def background():
    W, H = 1136, 640
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img, 'RGBA')
    # Night sky gradient (PIL y 0..380): deep blue up top, lighter
    # towards the horizon glow.
    for y in range(380):
        t = y / 380
        if t < 0.55:
            u = t / 0.55
            c = tuple(int(SKY_T[i] + (SKY_M[i] - SKY_T[i]) * u) for i in range(3))
        else:
            u = (t - 0.55) / 0.45
            c = tuple(int(SKY_M[i] + (SKY_B[i] - SKY_M[i]) * u) for i in range(3))
        d.line([(0, y), (W, y)], fill=c + (255,))
    # Stars + a crescent moon.
    for _ in range(70):
        x = rng.randint(4, W - 4)
        y = rng.randint(4, 200)
        r = rng.choice([1, 1, 2])
        b = rng.randint(170, 255)
        d.ellipse([x - r, y - r, x + r, y + r],
                  fill=(b, b, int(b * 0.94), 255))
    circle(d, 1020, 60, 26, (250, 240, 200, 255))
    circle(d, 1030, 54, 22, SKY_T)
    # Distant runway lights + control tower silhouette.
    d.rectangle([60, 330, 90, 380], fill=(14, 18, 38, 255))
    d.rectangle([52, 318, 98, 330], fill=(14, 18, 38, 255))
    for i in range(3):
        d.ellipse([66 + i * 8, 322, 72 + i * 8, 328], fill=AMBER)
    for x in range(140, 1100, 60):
        circle(d, x, 372, 3, AMBER)
        circle(d, x + 30, 372, 2, (200, 220, 255, 255))
    # Terminal floor (PIL y 380..640): warm dark tiles.
    for y in range(380, H):
        t = (y - 380) / 260
        c = tuple(int(FLOOR[i] + (FLOOR_L[i] - FLOOR[i]) * t) for i in range(3))
        d.line([(0, y), (W, y)], fill=c + (255,))
    for x in range(0, W, 142):
        d.line([(x, 380), (x, H)], fill=(40, 36, 48, 255), width=2)
    d.line([(0, 380), (W, 380)], fill=(40, 36, 48, 255), width=3)
    # Rain on the window: diagonal streaks, pre-blended so they
    # never punch see-through holes (PIL replaces, never blends).
    rain = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rain)
    for _ in range(160):
        x = rng.randint(0, W)
        y = rng.randint(0, 360)
        ln = rng.randint(14, 34)
        rd.line([(x, y), (x - 5, y + ln)], fill=(180, 200, 255, 90), width=1)
        rd.ellipse([x - 7, y + ln + 2, x - 3, y + ln + 6], fill=(180, 200, 255, 60))
    img = Image.alpha_composite(img, rain)
    d = ImageDraw.Draw(img)
    # Warm terminal glow along the bottom edge.
    glow = Image.new("RGBA", (W, 90), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for y in range(90):
        a = int(46 * (1 - y / 90))
        gd.line([(0, y), (W, y)], fill=(255, 190, 90, a))
    img.paste(glow, (0, H - 90), glow)
    save(img, "background.png")


def title():
    # Stencil-style title on transparent canvas.
    W, H = 560, 110
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype(FONT, 62)
    lines = ["SPLIT", "SHIFT"]
    y = 2
    for line in lines:
        bb = d.textbbox((0, 0), line, font=font, stroke_width=4)
        tw = bb[2] - bb[0]
        x = (W - tw) / 2
        d.text((x, y), line, font=font, fill=(255, 246, 220, 255),
               stroke_width=4, stroke_fill=(16, 18, 32, 255))
        # Stencil cuts across the letter band.
        for gy in (y + 24, y + 38):
            cut = img.crop((0, max(0, y - 4), W, max(1, y))).resize((W, 3))
            img.paste(cut, (0, gy))
        y += 52
    save(img, "title.png")


def model_base():
    # Bare figure, 200x360. Head top, torso middle, legs bottom.
    # Clothes cover the torso and legs; skin shows at head, arms,
    # and lower legs. PIL y down: head at y 8..78.
    W, H = 200, 360
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # Neck + head.
    d.rectangle([92, 66, 108, 88], fill=SKIN)
    circle(d, 100, 48, 34, SKIN, OUT, 3)
    # Hair: dark bob.
    d.pieslice([64, 8, 136, 62], 180, 360, fill=HAIR)
    d.rectangle([64, 30, 76, 62], fill=HAIR)
    d.rectangle([124, 30, 136, 62], fill=HAIR)
    # Eyes + smile.
    circle(d, 88, 48, 3, OUT)
    circle(d, 112, 48, 3, OUT)
    d.arc([90, 54, 110, 66], 20, 160, fill=OUT, width=2)
    # Arms (skin, hang at the sides).
    rrect(d, [30, 96, 52, 210], 11, SKIN, OUT, 2)
    rrect(d, [148, 96, 170, 210], 11, SKIN, OUT, 2)
    circle(d, 41, 212, 11, SKIN, OUT, 2)
    circle(d, 159, 212, 11, SKIN, OUT, 2)
    # Torso under-layer (plain vest, mostly covered by tops).
    rrect(d, [58, 88, 142, 210], 14, (200, 190, 175, 255), OUT, 2)
    # Legs (skin, covered by bottoms above the knee; bare below).
    rrect(d, [66, 210, 92, 330], 10, SKIN, OUT, 2)
    rrect(d, [108, 210, 134, 330], 10, SKIN, OUT, 2)
    # Feet.
    d.ellipse([60, 326, 94, 344], fill=SKIN, outline=OUT, width=2)
    d.ellipse([106, 326, 140, 344], fill=SKIN, outline=OUT, width=2)
    save(img, "model_base.png")


def portrait(name, hair, skin, scarf, bun=False):
    # Small square portrait for the client / Morag.
    S = 130 if name == "morag" else 52
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    k = S / 130
    # Shoulders + scarf.
    d.ellipse([int(8 * k), int(96 * k), int(122 * k), int(150 * k)],
              fill=scarf, outline=OUT, width=max(1, int(2 * k)))
    # Head.
    circle(d, int(65 * k), int(58 * k), int(38 * k), skin, OUT, max(1, int(2 * k)))
    if bun:
        circle(d, int(65 * k), int(14 * k), int(16 * k), hair, OUT, max(1, int(2 * k)))
        d.pieslice([int(27 * k), int(22 * k), int(103 * k), int(66 * k)],
                   180, 360, fill=hair)
    else:
        d.pieslice([int(27 * k), int(20 * k), int(103 * k), int(64 * k)],
                   180, 360, fill=hair)
        d.rectangle([int(27 * k), int(44 * k), int(38 * k), int(70 * k)], fill=hair)
        d.rectangle([int(92 * k), int(44 * k), int(103 * k), int(70 * k)], fill=hair)
    circle(d, int(52 * k), int(58 * k), max(1, int(3 * k)), OUT)
    circle(d, int(78 * k), int(58 * k), max(1, int(3 * k)), OUT)
    d.arc([int(55 * k), int(66 * k), int(75 * k), int(78 * k)],
          20, 160, fill=OUT, width=max(1, int(2 * k)))
    save(img, name + ".png")


def star():
    img = Image.new("RGBA", (72, 72), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx, cy, r1, r2 = 36, 36, 32, 13
    pts = []
    for i in range(10):
        r = r1 if i % 2 == 0 else r2
        a = -math.pi / 2 + i * math.pi / 5
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    d.polygon(pts, fill=GOLD, outline=OUT)
    save(img, "star.png")


def lock():
    img = Image.new("RGBA", (40, 52), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.arc([10, 4, 30, 26], 180, 360, fill=WHITE, width=5)
    rrect(d, [6, 22, 34, 48], 5, WHITE, OUT, 2)
    circle(d, 20, 33, 4, OUT)
    d.rectangle([18, 33, 22, 42], fill=OUT)
    save(img, "lock.png")


def particle():
    img = Image.new("RGBA", (20, 20), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    circle(d, 10, 10, 8, WHITE)
    circle(d, 10, 10, 4, GOLD)
    save(img, "particle.png")


# ---------------------------------------------------------------- garments --
# Each garment is drawn on a transparent canvas at the exact aspect
# the GUI displays it at (see main/gui.gui_script SLOT_LAYOUT).
# Colours follow the garment's attributes: warm = deep warm tones,
# bright = saturated neon, formal = dark neutrals.

def garment_canvas(w, h):
    return Image.new("RGBA", (w, h), (0, 0, 0, 0))


def hat_beanie():
    img = garment_canvas(130, 72)
    d = ImageDraw.Draw(img)
    d.pieslice([25, 6, 105, 66], 180, 360, fill=(46, 90, 52, 255), outline=OUT, width=2)
    d.rectangle([22, 48, 108, 66], fill=(36, 70, 42, 255), outline=OUT, width=2)
    circle(d, 65, 8, 8, (245, 242, 230, 255), OUT, 2)
    for x in range(32, 100, 12):
        d.line([(x, 50), (x, 64)], fill=(245, 242, 230, 255), width=2)
    save(img, "g_hat1.png")


def hat_sun():
    img = garment_canvas(130, 72)
    d = ImageDraw.Draw(img)
    d.ellipse([6, 40, 124, 66], fill=(255, 204, 51, 255), outline=OUT, width=2)
    d.pieslice([40, 6, 90, 52], 180, 360, fill=(255, 220, 90, 255), outline=OUT, width=2)
    d.rectangle([40, 36, 90, 46], fill=(235, 64, 56, 255))
    save(img, "g_hat2.png")


def hat_bowler():
    img = garment_canvas(130, 72)
    d = ImageDraw.Draw(img)
    d.ellipse([14, 50, 116, 68], fill=(30, 28, 34, 255), outline=OUT, width=2)
    d.pieslice([42, 8, 88, 56], 180, 360, fill=(30, 28, 34, 255), outline=OUT, width=2)
    d.rectangle([42, 44, 88, 52], fill=(60, 58, 66, 255))
    save(img, "g_hat3.png")


def hat_nightcap():
    img = garment_canvas(130, 72)
    d = ImageDraw.Draw(img)
    d.polygon([(30, 62), (100, 62), (96, 26), (70, 8), (52, 22)],
              fill=(38, 54, 110, 255), outline=OUT)
    d.rectangle([28, 56, 102, 66], fill=(28, 42, 88, 255), outline=OUT, width=2)
    circle(d, 72, 10, 7, (245, 242, 230, 255), OUT, 2)
    save(img, "g_hat4.png")


def top_aran():
    img = garment_canvas(190, 140)
    d = ImageDraw.Draw(img)
    rrect(d, [52, 14, 138, 130], 16, (232, 222, 198, 255), OUT, 3)
    rrect(d, [18, 22, 54, 112], 12, (222, 210, 184, 255), OUT, 2)
    rrect(d, [136, 22, 172, 112], 12, (222, 210, 184, 255), OUT, 2)
    # Cable knit lines.
    for x in (76, 95, 114):
        for y in range(24, 122, 12):
            d.arc([x - 6, y, x + 6, y + 12], 0, 180, fill=(190, 176, 148, 255), width=2)
    rrect(d, [52, 118, 138, 130], 4, (210, 198, 172, 255))
    save(img, "g_top1.png")


def top_hivis():
    img = garment_canvas(190, 140)
    d = ImageDraw.Draw(img)
    rrect(d, [52, 14, 138, 130], 16, (245, 140, 40, 255), OUT, 3)
    rrect(d, [18, 22, 54, 112], 12, (235, 130, 36, 255), OUT, 2)
    rrect(d, [136, 22, 172, 112], 12, (235, 130, 36, 255), OUT, 2)
    d.rectangle([52, 58, 138, 70], fill=(230, 240, 120, 255))
    d.rectangle([52, 96, 138, 108], fill=(230, 240, 120, 255))
    save(img, "g_top2.png")


def top_blazer():
    img = garment_canvas(190, 140)
    d = ImageDraw.Draw(img)
    rrect(d, [52, 14, 138, 130], 16, (52, 52, 60, 255), OUT, 3)
    rrect(d, [18, 22, 54, 112], 12, (44, 44, 52, 255), OUT, 2)
    rrect(d, [136, 22, 172, 112], 12, (44, 44, 52, 255), OUT, 2)
    # Lapels.
    d.polygon([(78, 16), (95, 16), (88, 62), (74, 44)], fill=(70, 70, 80, 255), outline=OUT)
    d.polygon([(112, 16), (95, 16), (102, 62), (116, 44)], fill=(70, 70, 80, 255), outline=OUT)
    d.rectangle([88, 20, 102, 58], fill=(245, 242, 230, 255), outline=OUT, width=2)
    circle(d, 95, 84, 4, GOLD, OUT, 2)
    circle(d, 95, 102, 4, GOLD, OUT, 2)
    save(img, "g_top3.png")


def top_linen():
    img = garment_canvas(190, 140)
    d = ImageDraw.Draw(img)
    rrect(d, [52, 14, 138, 130], 16, (170, 205, 230, 255), OUT, 3)
    rrect(d, [18, 22, 54, 112], 12, (160, 195, 220, 255), OUT, 2)
    rrect(d, [136, 22, 172, 112], 12, (160, 195, 220, 255), OUT, 2)
    d.polygon([(80, 14), (95, 26), (110, 14)], fill=(200, 225, 240, 255), outline=OUT)
    for y in (52, 76, 100):
        circle(d, 95, y, 3, WHITE, OUT, 1)
    save(img, "g_top4.png")


def bot_skirt():
    img = garment_canvas(180, 132)
    d = ImageDraw.Draw(img)
    # Tartan wool skirt: red with green/blue checks.
    d.polygon([(52, 8), (128, 8), (142, 124), (38, 124)], fill=(150, 40, 50, 255), outline=OUT, width=2)
    for x in range(52, 140, 18):
        d.line([(x, 8), (x - 6, 124)], fill=(40, 90, 60, 255), width=5)
    for y in range(28, 124, 22):
        d.line([(46, y), (138, y)], fill=(40, 70, 110, 255), width=4)
    # Pleat folds.
    for x in range(56, 136, 14):
        d.line([(x, 10), (x - 4, 122)], fill=(110, 28, 36, 255), width=2)
    d.rectangle([50, 6, 130, 18], fill=(120, 32, 40, 255), outline=OUT, width=2)
    save(img, "g_bot1.png")


def bot_leggings():
    img = garment_canvas(180, 132)
    d = ImageDraw.Draw(img)
    rrect(d, [52, 8, 88, 124], 10, PINK, OUT, 2)
    rrect(d, [92, 8, 128, 124], 10, PINK, OUT, 2)
    d.rectangle([52, 8, 128, 24], fill=(225, 60, 140, 255), outline=OUT, width=2)
    d.line([(70, 30), (70, 120)], fill=(225, 60, 140, 255), width=3)
    d.line([(110, 30), (110, 120)], fill=(225, 60, 140, 255), width=3)
    save(img, "g_bot2.png")


def bot_trousers():
    img = garment_canvas(180, 132)
    d = ImageDraw.Draw(img)
    rrect(d, [52, 8, 88, 124], 8, (96, 96, 104, 255), OUT, 2)
    rrect(d, [92, 8, 128, 124], 8, (96, 96, 104, 255), OUT, 2)
    d.rectangle([52, 8, 128, 22], fill=(80, 80, 88, 255), outline=OUT, width=2)
    d.line([(70, 26), (70, 120)], fill=(70, 70, 78, 255), width=2)
    d.line([(110, 26), (110, 120)], fill=(70, 70, 78, 255), width=2)
    d.rectangle([52, 116, 88, 124], fill=(70, 70, 78, 255))
    d.rectangle([92, 116, 128, 124], fill=(70, 70, 78, 255))
    save(img, "g_bot3.png")


def bot_shorts():
    img = garment_canvas(180, 132)
    d = ImageDraw.Draw(img)
    rrect(d, [52, 8, 88, 66], 8, (240, 238, 230, 255), OUT, 2)
    rrect(d, [92, 8, 128, 66], 8, (240, 238, 230, 255), OUT, 2)
    d.rectangle([52, 8, 128, 20], fill=(210, 205, 195, 255), outline=OUT, width=2)
    d.line([(70, 24), (70, 62)], fill=(200, 195, 185, 255), width=2)
    d.line([(110, 24), (110, 62)], fill=(200, 195, 185, 255), width=2)
    save(img, "g_bot4.png")


def shoe_boots():
    img = garment_canvas(180, 62)
    d = ImageDraw.Draw(img)
    for x0 in (28, 104):
        d.rectangle([x0, 6, x0 + 44, 34], fill=(120, 82, 44, 255), outline=OUT, width=2)
        d.ellipse([x0 - 2, 30, x0 + 46, 52], fill=(120, 82, 44, 255), outline=OUT, width=2)
        d.rectangle([x0 - 2, 48, x0 + 46, 54], fill=(70, 48, 26, 255))
        for y in (14, 22, 30):
            d.line([(x0 + 20, y), (x0 + 28, y)], fill=(245, 242, 230, 255), width=2)
    save(img, "g_sho1.png")


def shoe_trainers():
    img = garment_canvas(180, 62)
    d = ImageDraw.Draw(img)
    for x0 in (28, 104):
        d.polygon([(x0, 40), (x0 + 6, 18), (x0 + 30, 18), (x0 + 46, 40)],
                  fill=(120, 220, 90, 255), outline=OUT)
        d.rectangle([x0 - 2, 40, x0 + 48, 50], fill=(245, 242, 230, 255), outline=OUT, width=2)
        for y in (24, 30, 36):
            d.line([(x0 + 18, y), (x0 + 28, y)], fill=WHITE, width=2)
    save(img, "g_sho2.png")


def shoe_oxfords():
    img = garment_canvas(180, 62)
    d = ImageDraw.Draw(img)
    for x0 in (28, 104):
        d.ellipse([x0 - 2, 18, x0 + 46, 48], fill=(24, 22, 28, 255), outline=OUT, width=2)
        d.rectangle([x0 - 2, 44, x0 + 46, 50], fill=(10, 10, 12, 255))
        d.line([(x0 + 22, 22), (x0 + 22, 40)], fill=(200, 200, 210, 255), width=2)
        for y in (26, 32):
            circle(d, x0 + 18, y, 2, WHITE)
            circle(d, x0 + 26, y, 2, WHITE)
    save(img, "g_sho3.png")


def shoe_sandals():
    img = garment_canvas(180, 62)
    d = ImageDraw.Draw(img)
    for x0 in (28, 104):
        d.ellipse([x0 - 2, 34, x0 + 46, 52], fill=(190, 150, 90, 255), outline=OUT, width=2)
        d.line([(x0 + 8, 36), (x0 + 22, 20)], fill=(150, 110, 55, 255), width=4)
        d.line([(x0 + 36, 36), (x0 + 22, 20)], fill=(150, 110, 55, 255), width=4)
        d.line([(x0 + 8, 36), (x0 + 36, 36)], fill=(150, 110, 55, 255), width=4)
    save(img, "g_sho4.png")


def bag_satchel():
    img = garment_canvas(72, 92)
    d = ImageDraw.Draw(img)
    rrect(d, [8, 30, 64, 84], 8, (120, 82, 44, 255), OUT, 2)
    d.polygon([(8, 32), (64, 32), (56, 56), (16, 56)], fill=(100, 66, 34, 255), outline=OUT)
    d.arc([18, 6, 54, 34], 180, 360, fill=(100, 66, 34, 255), width=5)
    circle(d, 36, 52, 5, GOLD, OUT, 2)
    save(img, "g_bag1.png")


def bag_tote():
    img = garment_canvas(72, 92)
    d = ImageDraw.Draw(img)
    d.polygon([(12, 30), (60, 30), (56, 86), (16, 86)], fill=PINK, outline=OUT, width=2)
    d.arc([20, 8, 52, 36], 180, 360, fill=(225, 60, 140, 255), width=5)
    circle(d, 36, 58, 10, WHITE, OUT, 2)
    save(img, "g_bag2.png")


def bag_clutch():
    img = garment_canvas(72, 92)
    d = ImageDraw.Draw(img)
    rrect(d, [8, 38, 64, 74], 10, (24, 22, 28, 255), OUT, 2)
    d.rectangle([8, 52, 64, 56], fill=GOLD)
    circle(d, 36, 54, 5, GOLD, OUT, 2)
    d.arc([24, 28, 48, 44], 180, 360, fill=GOLD, width=3)
    save(img, "g_bag3.png")


def bag_canvas():
    img = garment_canvas(72, 92)
    d = ImageDraw.Draw(img)
    rrect(d, [10, 30, 62, 84], 6, (210, 195, 165, 255), OUT, 2)
    d.arc([20, 10, 52, 38], 180, 360, fill=(170, 150, 120, 255), width=5)
    d.rectangle([10, 44, 62, 48], fill=(170, 150, 120, 255))
    circle(d, 36, 64, 8, (150, 90, 210, 255), OUT, 2)
    save(img, "g_bag4.png")


if __name__ == "__main__":
    background()
    title()
    model_base()
    portrait("morag", (150, 150, 155, 255), SKIN, (120, 70, 160, 255), bun=True)
    portrait("client", (90, 60, 40, 255), SKIN, (40, 90, 140, 255))
    star()
    lock()
    particle()
    hat_beanie()
    hat_sun()
    hat_bowler()
    hat_nightcap()
    top_aran()
    top_hivis()
    top_blazer()
    top_linen()
    bot_skirt()
    bot_leggings()
    bot_trousers()
    bot_shorts()
    shoe_boots()
    shoe_trainers()
    shoe_oxfords()
    shoe_sandals()
    bag_satchel()
    bag_tote()
    bag_clutch()
    bag_canvas()
    print("art done")
