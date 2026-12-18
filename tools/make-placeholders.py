"""Generate atmospheric placeholder photos for the BEST SHOTS site.

Each image is a procedurally drawn out-of-focus "night shoot": a graded sky,
light leaks, bokeh, optional spotlight beams or fairy-light strings, then
film grain and a vignette. Real photos replace these later.
"""
import sys, math, random
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
W, H = 1440, 960


def hexrgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32) / 255


def gradient(top, bottom, w=W, h=H):
    t = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
    return np.broadcast_to(top * (1 - t) + bottom * t, (h, w, 3)).copy()


def radial(cx, cy, r, w=W, h=H):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.sqrt((x - cx) ** 2 + (y - cy) ** 2) / r
    return np.clip(1 - d, 0, 1) ** 2


def bokeh_layer(rng, colors, n, rmin, rmax, blur, region=None, w=W, h=H):
    layer = Image.new('RGB', (w, h), 0)
    d = ImageDraw.Draw(layer)
    for _ in range(n):
        if region:
            x0, y0, x1, y1 = region
            x, y = rng.uniform(x0, x1) * w, rng.uniform(y0, y1) * h
        else:
            x, y = rng.uniform(0, w), rng.uniform(0, h)
        r = rng.uniform(rmin, rmax)
        c = colors[rng.randrange(len(colors))]
        k = rng.uniform(0.35, 1.0)
        col = tuple(int(255 * v * k) for v in c)
        d.ellipse([x - r, y - r, x + r, y + r], fill=col)
        # bright rim, like a real lens disc
        rim = tuple(min(255, int(v * 1.25)) for v in col)
        d.ellipse([x - r, y - r, x + r, y + r], outline=rim, width=max(1, int(r * 0.08)))
    layer = layer.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(layer, dtype=np.float32) / 255


def strings_layer(rng, color, rows, w=W, h=H):
    """Draped fairy-light strings: points along catenary-ish arcs."""
    layer = Image.new('RGB', (w, h), 0)
    d = ImageDraw.Draw(layer)
    for i in range(rows):
        y0 = h * rng.uniform(0.08, 0.45)
        sag = h * rng.uniform(0.05, 0.18)
        for j in range(60):
            t = j / 59
            x = -40 + t * (w + 80)
            y = y0 + sag * (1 - (2 * t - 1) ** 2)
            r = rng.uniform(5, 13)
            k = rng.uniform(0.6, 1)
            d.ellipse([x - r, y - r, x + r, y + r], fill=tuple(int(255 * v * k) for v in color))
    return np.asarray(layer.filter(ImageFilter.GaussianBlur(6)), dtype=np.float32) / 255


def beams_layer(rng, colors, n, w=W, h=H):
    layer = Image.new('RGB', (w, h), 0)
    d = ImageDraw.Draw(layer)
    for i in range(n):
        x = w * (i + 0.5) / n + rng.uniform(-60, 60)
        spread = rng.uniform(140, 320)
        tx = x + rng.uniform(-300, 300)
        c = colors[i % len(colors)]
        d.polygon([(x - 14, -10), (x + 14, -10), (tx + spread, h * 1.05), (tx - spread, h * 1.05)],
                  fill=tuple(int(255 * v * 0.55) for v in c))
    return np.asarray(layer.filter(ImageFilter.GaussianBlur(28)), dtype=np.float32) / 255


def silhouette_layer(kind, w=W, h=H):
    """A soft dark figure so the frame reads as a photo of someone."""
    m = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(m)
    cx = w * (0.62 if kind == 'portrait' else 0.5)
    if kind in ('portrait', 'makeup'):
        hr = h * 0.2
        cx = w * (0.64 if kind == 'portrait' else 0.36)
        cy = h * 0.38
        head = Image.new('L', (w, h), 0)
        hd = ImageDraw.Draw(head)
        hd.ellipse([cx - hr * 0.78, cy - hr, cx + hr * 0.78, cy + hr * 1.05], fill=255)        # face
        hd.ellipse([cx - hr * 1.05, cy - hr * 1.12, cx + hr * 0.65, cy + hr * 0.55], fill=255)  # hair mass
        if kind == 'makeup':
            hd.ellipse([cx - hr * 1.5, cy - hr * 0.2, cx - hr * 0.55, cy + hr * 0.75], fill=255)  # bun
        head = head.rotate(-12 if kind == 'portrait' else 10, center=(cx, cy), resample=Image.BICUBIC)
        m.paste(255, (0, 0), head)
        d.polygon([(cx - hr * 0.42, cy + hr * 0.7), (cx + hr * 0.42, cy + hr * 0.7),
                   (cx + hr * 0.55, cy + hr * 1.75), (cx - hr * 0.55, cy + hr * 1.75)], fill=255)          # neck
        d.ellipse([cx - hr * 3.2, cy + hr * 1.55, cx + hr * 3.0, cy + hr * 5.5], fill=255)                  # shoulders
    elif kind == 'couple':
        for dx, s in ((-0.07, 1.0), (0.07, 0.92)):
            x = cx + w * dx * 0.75
            hr = h * 0.085 * s
            cy = h * 0.5 + (1 - s) * h * 0.1
            lean = -dx * hr * 4
            d.ellipse([x + lean - hr * 0.8, cy - hr, x + lean + hr * 0.8, cy + hr], fill=255)
            d.rectangle([x - hr * 0.35, cy + hr * 0.5, x + hr * 0.35, cy + hr * 1.6], fill=255)
            d.ellipse([x - hr * 2.1, cy + hr * 1.3, x + hr * 2.1, cy + hr * 3.2], fill=255)
            d.polygon([(x - hr * 2.3, h), (x - hr * 2.05, cy + hr * 2.2), (x + hr * 2.05, cy + hr * 2.2), (x + hr * 2.3, h)], fill=255)
    elif kind == 'crowd':
        rng = random.Random(7)
        for i in range(26):
            x = rng.uniform(-0.05, 1.05) * w
            hr = rng.uniform(0.035, 0.06) * h
            cy = h * rng.uniform(0.78, 0.9)
            d.ellipse([x - hr * 0.8, cy - hr, x + hr * 0.8, cy + hr], fill=255)
            d.ellipse([x - hr * 2.2, cy + hr * 0.8, x + hr * 2.2, cy + hr * 5], fill=255)
    elif kind == 'skyline':
        rng = random.Random(3)
        x = 0
        while x < w:
            bw = rng.uniform(40, 130)
            bh = rng.uniform(0.12, 0.42) * h
            d.rectangle([x, h - bh, x + bw, h], fill=255)
            for wy in range(int(h - bh + 14), h - 10, 22):
                for wx in range(int(x + 8), int(x + bw - 10), 16):
                    if rng.random() < 0.35:
                        d.rectangle([wx, wy, wx + 6, wy + 9], fill=60)
            x += bw + rng.uniform(0, 12)
    m = m.filter(ImageFilter.GaussianBlur(6 if kind != 'skyline' else 2.5))
    return np.asarray(m, dtype=np.float32)[:, :, None] / 255


def finish(img, rng, grain=0.03):
    h, w, _ = img.shape
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    v = 1 - 0.55 * (((x - w / 2) / (w / 1.3)) ** 2 + ((y - h / 2) / (h / 1.2)) ** 2)
    img = img * np.clip(v, 0.25, 1)[:, :, None]
    noise = np.random.default_rng(rng.randrange(10 ** 6)).normal(0, grain, (h, w, 1)).astype(np.float32)
    img = img + noise
    # gentle filmic tone curve
    img = np.clip(img, 0, None) ** 1.12 * 1.08
    return Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))


SCENES = [
    # name, top, bottom, bokeh colours, extras
    ('wedding-1', '#2a1620', '#5a2b2b', ['#ffd9a0', '#ffb27a', '#fff1d6'], dict(strings='#ffd8a0', fig='couple')),
    ('wedding-2', '#1b1424', '#3b2433', ['#ffe3b8', '#f6a6a0', '#ffffff'], dict(fig='couple', leak='#ff9a6a')),
    ('wedding-3', '#24130f', '#4e2a17', ['#ffcf7d', '#ffa64d'], dict(strings='#ffcf86')),
    ('portrait-1', '#0d1d22', '#1d3a3d', ['#5fd1c6', '#ff9b5c', '#e6f7ff'], dict(fig='portrait', leak='#ff7a3d')),
    ('portrait-2', '#141018', '#2c1c2c', ['#ff8a5c', '#ffd1a8'], dict(fig='portrait', leak='#ffb070')),
    ('portrait-3', '#0f1420', '#24314a', ['#8fb7ff', '#ffffff', '#ff9eb0'], dict(fig='portrait')),
    ('makeup-1', '#2a0f22', '#4c1838', ['#ff7ac0', '#ffd0ea', '#ff4f8b'], dict(fig='makeup', leak='#ff5fa2')),
    ('makeup-2', '#1d0f1f', '#3d1a3a', ['#ffb3d9', '#ffe0f0', '#d86bff'], dict(fig='makeup')),
    ('events-1', '#0b0b1c', '#1a1236', ['#5c7cff', '#ff4f6d', '#ffffff'], dict(beams=['#4f6bff', '#ff3d5e', '#8a5cff'], fig='crowd')),
    ('events-2', '#140a0a', '#2c0f12', ['#ff5a36', '#ffd166', '#ffffff'], dict(beams=['#ff5a36', '#ffd166'], fig='crowd')),
    ('events-3', '#0a1416', '#0f2a2c', ['#33e0c8', '#ffffff', '#ffcf5c'], dict(beams=['#2fd6c2', '#ffffff'], fig='crowd')),
    ('promo-1', '#0c1020', '#2a1a2e', ['#ff9a3c', '#ff4f6d', '#6ad0ff', '#ffffff'], dict(fig='skyline')),
    ('promo-2', '#101820', '#1e2f3a', ['#ffd166', '#ff6b35', '#ffffff'], dict(fig='skyline', leak='#ff6b35')),
    ('promo-3', '#120c18', '#301a2a', ['#ff4f9a', '#6a8bff', '#ffd6e8'], dict(leak='#6a8bff')),
]


def render(name, top, bottom, cols, extra, seed, w=W, h=H):
    rng = random.Random(seed)
    cols = [hexrgb(c) for c in cols]
    img = gradient(hexrgb(top), hexrgb(bottom), w, h)
    if 'leak' in extra:
        img += radial(w * rng.uniform(0.05, 0.3), h * rng.uniform(0.1, 0.4), w * 0.7, w, h)[:, :, None] * hexrgb(extra['leak']) * 0.55
    img += radial(w * 0.75, h * 0.3, w * 0.6, w, h)[:, :, None] * cols[0] * 0.25
    if 'beams' in extra:
        img += beams_layer(rng, [hexrgb(c) for c in extra['beams']], 5, w, h)
    if 'strings' in extra:
        img += strings_layer(rng, hexrgb(extra['strings']), 3, w, h) * 0.9
    img += bokeh_layer(rng, cols, 38, 14, 55, 3, None, w, h) * 0.5
    img += bokeh_layer(rng, cols, 9, 80, 170, 12, None, w, h) * 0.22
    fig = extra.get('fig')
    if fig:
        s = silhouette_layer(fig, w, h)
        rim = np.clip(s - np.roll(np.roll(s, -12, axis=1), 6, axis=0), 0, 1)
        rim = np.asarray(Image.fromarray((rim[:, :, 0] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3)), dtype=np.float32)[:, :, None] / 255
        img = img * (1 - s * 0.93) + rim * cols[0] * 1.4
    return finish(img, rng)


for i, (name, top, bottom, cols, extra) in enumerate(SCENES):
    im = render(name, top, bottom, cols, extra, seed=100 + i)
    im.save(OUT / f'{name}.jpg', quality=74, optimize=True, progressive=True)
    print(name)

# Before / after pair: the graded frame and a flat, washed-out "straight off the camera" version.
after = render('ba', '#0d1d22', '#2a2030', ['#ff9b5c', '#5fd1c6', '#fff1d6'], dict(fig='portrait', leak='#ff7a3d'), seed=999)
after.save(OUT / 'after.jpg', quality=80, optimize=True, progressive=True)
before = ImageEnhance.Color(after).enhance(0.25)
before = ImageEnhance.Contrast(before).enhance(0.55)
before = ImageEnhance.Brightness(before).enhance(1.18)
arr = np.asarray(before, dtype=np.float32) / 255
arr = arr * 0.8 + np.array([0.12, 0.13, 0.15], dtype=np.float32)  # lifted, slightly cold
Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8)).save(OUT / 'before.jpg', quality=80, optimize=True, progressive=True)
print('before/after')
