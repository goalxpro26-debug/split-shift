#!/usr/bin/env python3
"""Split Shift - GD thumbnails from a real gameplay screenshot.
Rules enforced: JPG only; exact sizes 512x384 / 512x512 / 200x120 /
1280x720 / 1280x550; no squeezing (crops match target aspect exactly);
200x120 and 1280x550 have NO text, logo, or buttons; main sizes carry
large bold stencil-style title text; no IP (all original art).
Usage: python3 tools/make_thumbnails.py [source.png]
Default source: verify/03-play.png (mid-play, level 1: model in the
centre-left with Morag's picks tagged, the rail on the right).
Layout (page coords, PNG y down = 640 - GUI y): departure board
y 0-48, client bubble y 69-131, HUD y 62-84, rail rows hat y 99-185,
top y 199-285, bottoms y 299-385, shoes y 399-485, bag y 499-585.
Model x ~230-530, y ~156-530. DELIVER button x 190-470, y 550-614.
The 512 sizes crop the model + the left of the rail and end above
the DELIVER button; their titles sit over the dark sky at the top.
The wide sizes crop the full play area; the 1280x720 title sits over
the dark sky strip above the client bubble, the 1280x550 has no
title and starts below the bubble.
"""
import sys
import os
from PIL import Image, ImageDraw, ImageFont

FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.dirname(HERE)


def crop_exact(im, box, tw, th):
    """Crop `box` (x0,y0,x1,y1) adjusted to exactly tw:th aspect, centred."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    want = tw / th
    if w / h > want:
        nw = int(h * want)
        cx = (x0 + x1) // 2
        x0, x1 = cx - nw // 2, cx + nw // 2
    else:
        nh = int(w / want)
        cy = (y0 + y1) // 2
        y0, y1 = cy - nh // 2, cy + nh // 2
    return im.crop((x0, y0, x1, y1)).resize((tw, th), Image.LANCZOS)


def add_title(im, lines, y_frac, scale=1.0):
    """Large bold stencil-style title: white letters with a dark
    outline and two thin horizontal cuts across the letter band,
    centred at y_frac."""
    d = ImageDraw.Draw(im)
    W, H = im.size
    fs = int(W * 0.115 * scale)
    font = ImageFont.truetype(FONT, fs)
    while True:
        widths = [d.textbbox((0, 0), ln, font=font,
                             stroke_width=max(2, fs // 12))[2] for ln in lines]
        if max(widths) <= int(W * 0.92) or fs <= 10:
            break
        fs = int(fs * 0.92)
        font = ImageFont.truetype(FONT, fs)
    lh = int(fs * 1.25)
    total = lh * len(lines)
    y = int(H * y_frac - total / 2)
    for line in lines:
        bb = d.textbbox((0, 0), line, font=font, stroke_width=max(2, fs // 12))
        tw = bb[2] - bb[0]
        x = (W - tw) / 2
        d.text((x, y), line, font=font, fill=(255, 246, 220),
               stroke_width=max(2, fs // 12), stroke_fill=(16, 18, 32))
        # Stencil cuts across the letter band (sample the backdrop
        # colour from just above the text so the cuts blend in).
        for gy in (y + int(fs * 0.38), y + int(fs * 0.62)):
            cut = im.crop((0, max(0, y - 6), W, max(1, y - 2))).resize((W, 3))
            im.paste(cut, (0, gy))
        y += lh
    return im


def save(im, path):
    im.convert('RGB').save(path, 'JPEG', quality=90)
    print('wrote', path, im.size)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        PROJ, 'verify', '03-play.png')
    im = Image.open(src).convert('RGB')
    out = os.path.join(PROJ, 'dist', 'gd-upload')
    os.makedirs(out, exist_ok=True)
    jobs = [
        # Model + rail rows, ends below the DELIVER button. Crop
        # starts below the client bubble / Morag mood line so the
        # title sits over clean dark sky.
        ('thumbnail_512x384.jpg', (180, 160, 820, 640), 512, 384,
         ['SPLIT SHIFT'], 0.10, 0.7, None),
        # Model + rail, exact 1:1. Same clean-sky top, full DELIVER.
        ('thumbnail_512x512.jpg', (200, 160, 680, 640), 512, 512,
         ['SPLIT SHIFT'], 0.07, 0.55, None),
        # Model + rail band, no text: starts below the client bubble,
        # ends above the DELIVER button (no half-cut button).
        ('thumbnail_200x120.jpg', (200, 200, 800, 548), 200, 120,
         None, 0, 1.0, None),
        # Title screen: the big stencil title is already rendered
        # in-game over the sky, so no added title is needed.
        ('thumbnail_1280x720.jpg', (0, 0, 1136, 640), 1280, 720,
         None, 0, 1.0, 'verify/01-title.png'),
        # Model + rail band, no title: starts below the client bubble,
        # ends above the DELIVER button (no half-cut button).
        ('thumbnail_1280x550.jpg', (150, 132, 1092, 537), 1280, 550,
         None, 0, 1.0, None),
    ]
    for name, box, tw, th, title, y_frac, scale, srcname in jobs:
        sim = Image.open(os.path.join(PROJ, srcname)).convert('RGB') \
            if srcname else im
        img = crop_exact(sim, box, tw, th)
        if title:
            img = add_title(img, title, y_frac, scale=scale)
        save(img, os.path.join(out, name))


if __name__ == '__main__':
    main()
