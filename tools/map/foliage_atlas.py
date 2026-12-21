#!/usr/bin/env python3
"""Foliage textures for the raid map's trees (src/land/kit/trees.ts).

Paints one 2048x2048 RGBA atlas of alpha-cut cards from photographed leaves (ambientCG LeafSet009, CC0), plus a bark
texture (ambientCG Bark007) and a palm-trunk texture with leaf-scar rings (from Bark004). Run once; outputs go to
public/textures/land/.

  python3 tools/map/foliage_atlas.py LEAFSET009_DIR BARK007_DIR BARK004_DIR

Atlas regions (pixels, origin top left; trees.ts has the same table as UVs):
  A   0,0     1024x1024  broadleaf spray, open (crown edges)
  B   1024,0  1024x1024  broadleaf spray, dense and darker (crown body, far canopy)
  C   0,1024  2048x512   coconut frond, green: rachis along x, base at the left, leaflets both sides
  D   0,1536  1024x512   undergrowth: broad lance leaves fanning from the ground (heliconia, aroids)
  E   1024,1536 1024x256 dead frond, brown, leaflets hanging
  F   1024,1792 1024x256 grass and sedge tuft
"""
import sys, math, random, glob, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

LEAF, BARK7, BARK4 = sys.argv[1:4]
OUT = os.path.join(os.path.dirname(__file__), '../../public/textures/land')
rng = random.Random(11)
SS = 2  # supersampling for drawn shapes

# ---------- the photographed leaves, cut out one by one ----------
col = np.asarray(Image.open(glob.glob(LEAF + '/*_Color.png')[0]).convert('RGB')).astype(np.float32) / 255
op = np.asarray(Image.open(glob.glob(LEAF + '/*_Opacity.png')[0]).convert('L')).astype(np.float32) / 255
lab, n = ndimage.label(op > .5)
leaves = []
for sl in ndimage.find_objects(lab):
    h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    if h < 300: continue
    c = col[sl]; a = op[sl]
    # toward a deeper tropical green: less yellow, a little darker; keep the photo's variation
    l = c.mean(axis=2, keepdims=True)
    c = np.clip(l + (c - l) * 1.1, 0, 1) * np.array([.62, .8, .5])
    rgba = np.dstack([c, a])
    leaves.append(Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA'))
print('leaves', len(leaves))

def tone(im, k, warm=0.):
    a = np.asarray(im).astype(np.float32)
    a[..., 0] *= k * (1 + warm); a[..., 1] *= k * (1 + warm * .35); a[..., 2] *= k * (1 - warm * .4)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')

def stamp(canvas, leaf, x, y, length, ang, k=1., warm=0., squash=1.):
    """A leaf with its stalk at (x, y), pointing along ang (radians, 0 = up), length in pixels."""
    w, h = leaf.size
    s = length / h
    im = leaf.resize((max(2, int(w * s * squash)), max(2, int(h * s))), Image.LANCZOS)
    im = tone(im, k, warm)
    im = im.rotate(-math.degrees(ang), resample=Image.BICUBIC, expand=True)
    # the stalk end (bottom centre before rotation) sits at (x, y)
    cx, cy = im.size[0] / 2, im.size[1] / 2
    ox, oy = math.sin(ang) * length / 2, -math.cos(ang) * length / 2
    canvas.alpha_composite(im, (int(x + ox - cx), int(y + oy - cy)))

def spray(N, dense, seed, squash=1.):
    """A clump of leafy twigs filling a round card: twigs fan up from the stalk at the bottom centre."""
    r = random.Random(seed)
    cv = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    d = ImageDraw.Draw(cv)
    C, R = (N * .5, N * .5), N * .43
    inside = lambda p: (p[0] - C[0]) ** 2 + (p[1] - C[1]) ** 2 < R * R
    base = (N * .5, N * .96)
    twigs = []
    nt = 9 if dense else 7
    for i in range(nt):
        a = (i / (nt - 1) - .5) * 2.3 + r.uniform(-.12, .12)
        # as long as the circle allows along this bearing
        L = 0
        while inside((base[0] + math.sin(a) * (L + 4), base[1] - math.cos(a) * (L + 4))) or L < N * .1: L += 4
        L *= r.uniform(.8, .97)
        p1 = (base[0] + math.sin(a) * L * .5, base[1] - math.cos(a) * L * .5)
        p2 = (base[0] + math.sin(a) * L, base[1] - math.cos(a) * L)
        twigs.append((base, p1, a)); twigs.append((p1, p2, a))
        for sd in (-1, 1):
            if r.random() < .75:
                a3 = a + sd * r.uniform(.45, .8); L3 = L * r.uniform(.25, .4)
                p3 = (p1[0] + math.sin(a3) * L3, p1[1] - math.cos(a3) * L3)
                if inside(p3): twigs.append((p1, p3, a3))
    for p0, p1, a in twigs:
        d.line([p0, p1], fill=(62, 52, 40, 255), width=max(2, N // 260))
    items = []
    step = N * (.022 if dense else .03)
    for p0, p1, a in twigs:
        L = math.dist(p0, p1)
        for j in range(int(L / step)):
            t = r.uniform(.1, 1.)
            x = p0[0] + (p1[0] - p0[0]) * t; y = p0[1] + (p1[1] - p0[1]) * t
            if y > N * .8 and abs(x - N * .5) < N * .12: continue   # bare stalk at the bottom
            side = r.choice([-1, 1])
            items.append((r.random(), x, y, a + side * r.uniform(.4, 1.3)))
        for j in range(4):
            items.append((r.uniform(.4, 1), p1[0], p1[1], a + r.uniform(-.8, .8)))
    items.sort()
    for depth, x, y, ang in items:
        k = (.42 + .62 * depth) * (.8 if dense else 1)
        k *= .82 + .32 * (1 - y / N)
        stamp(cv, r.choice(leaves), x, y, N * r.uniform(.065, .1) * (1.15 if squash < 1 else 1), ang, k, warm=r.uniform(-.08, .1), squash=squash * r.uniform(.9, 1.1))
    # keep it inside the card
    m = Image.new('L', (N, N), 0); ImageDraw.Draw(m).ellipse([C[0] - R * 1.12, C[1] - R * 1.12, C[0] + R * 1.12, C[1] + R * 1.12], fill=255)
    m = m.filter(ImageFilter.GaussianBlur(6))
    a = np.asarray(cv).astype(np.float32); a[..., 3] *= np.asarray(m) / 255
    return Image.fromarray(a.astype(np.uint8), 'RGBA')

def leaflet(d, x, y, ang, L, W, c, droop):
    """One narrow palm leaflet as a tapered, slightly curved polygon with a paler midrib."""
    pts_l, pts_r, mid = [], [], []
    for i in range(13):
        t = i / 12
        a = ang + droop * t * t
        px = x + math.cos(ang) * L * t + (math.cos(a) - math.cos(ang)) * L * t * .5
        py = y + math.sin(ang) * L * t + (math.sin(a) - math.sin(ang)) * L * t * .5
        w = W * (math.sin(math.pi * min(1, t * 1.15)) ** .6) * (1 - t * .55)
        nx, ny = -math.sin(a), math.cos(a)
        pts_l.append((px + nx * w, py + ny * w)); pts_r.append((px - nx * w, py - ny * w)); mid.append((px, py))
    d.polygon(pts_l + pts_r[::-1], fill=c)
    d.line(mid, fill=tuple(min(255, int(v * 1.25)) for v in c[:3]) + (255,), width=max(1, int(W * .25)))

def frond(Wd, Ht, seed, dead=False):
    r = random.Random(seed)
    cv = Image.new('RGBA', (Wd * SS, Ht * SS), (0, 0, 0, 0)); d = ImageDraw.Draw(cv)
    cy = Ht * SS / 2
    items = []
    x = Wd * SS * .1
    while x < Wd * SS * .985:
        t = x / (Wd * SS)
        for side in (-1, 1):
            L = Ht * SS * .5 * (.55 + .45 * math.sin(math.pi * min(1, t * 1.25))) * r.uniform(.88, 1.05) * (1.15 if dead else 1)
            ang = side * (math.radians(r.uniform(38, 52)) if not dead else math.radians(r.uniform(70, 88)))
            # pointing forward (toward the tip, +x), out to this side
            a = ang
            items.append((r.random(), x, cy, a, L, t))
        x += Wd * SS * (.0105 if not dead else .014) * r.uniform(.8, 1.2)
    items.sort()
    for depth, x, y, a, L, t in items:
        if dead:
            g = r.uniform(.75, 1.05); c = (int(128 * g), int(100 * g), int(62 * g), 255)
        else:
            k = .62 + .5 * depth
            yel = r.random() < .06
            c = (int((70 if not yel else 140) * k), int((104 if not yel else 128) * k), int((40 if not yel else 50) * k), 255)
        # some leaflets torn short
        if r.random() < .1: L *= r.uniform(.45, .8)
        leaflet(d, x, y, a, min(L, Ht * SS * .5 / max(.3, abs(math.sin(a))) * .97), SS * Ht * (.016 if not dead else .012), c, (.35 if not dead else .15) * (1 if a > 0 else -1))
    # the rachis: thick at the base, tapering to the tip
    for i in range(60):
        t0, t1 = i / 60, (i + 1) / 60
        w = int(SS * Ht * .028 * (1 - t0 * .85)) + 1
        d.line([(Wd * SS * t0, cy), (Wd * SS * t1, cy)], fill=(150, 140, 80, 255) if not dead else (120, 96, 60, 255), width=w)
    return cv.resize((Wd, Ht), Image.LANCZOS)

def under(Wd, Ht, seed):
    r = random.Random(seed)
    cv = Image.new('RGBA', (Wd, Ht), (0, 0, 0, 0)); d = ImageDraw.Draw(cv)
    base = (Wd / 2, Ht * .99)
    items = []
    for i in range(22):
        a = r.uniform(-1.15, 1.15)
        L = Ht * r.uniform(.55, .95) * (1 - abs(a) * .2)
        tip = (base[0] + math.sin(a) * L * .5, base[1] - math.cos(a) * L * .5)
        items.append((r.random(), a, L, tip))
    items.sort()
    for depth, a, L, tip in items:
        d.line([base, tip], fill=(60, 74, 36, 255), width=3)
        stamp(cv, r.choice(leaves), tip[0], tip[1], L * .7, a + r.uniform(-.2, .2), k=.5 + .6 * depth, warm=r.uniform(-.1, .05), squash=.55)
    return cv

def tuft(Wd, Ht, seed):
    r = random.Random(seed)
    cv = Image.new('RGBA', (Wd * SS, Ht * SS), (0, 0, 0, 0)); d = ImageDraw.Draw(cv)
    for i in range(140):
        x0 = Wd * SS * (.5 + r.gauss(0, .13)); a = r.gauss(0, .38); L = Ht * SS * r.uniform(.35, .98)
        g = r.uniform(.6, 1.15); dry = r.random() < .3
        c = (int((96 if not dry else 150) * g), int((112 if not dry else 132) * g), int((50 if not dry else 78) * g), 255)
        pts = []
        for j in range(9):
            t = j / 8; bend = a * t * t * 1.4
            pts.append((x0 + math.sin(a * t + bend) * L * t, Ht * SS - math.cos(a * t + bend) * L * t))
        d.line(pts, fill=c, width=max(2, int(SS * 3 * (1 - .3 * r.random()))))
    return cv.resize((Wd, Ht), Image.LANCZOS)

atlas = Image.new('RGBA', (2048, 2048), (0, 0, 0, 0))
atlas.alpha_composite(spray(1024, False, 3, squash=.6), (0, 0))   # lance leaves (mango, mahogany)
atlas.alpha_composite(spray(1024, True, 5), (1024, 0))
atlas.alpha_composite(frond(2048, 512, 7), (0, 1024))
atlas.alpha_composite(under(1024, 512, 9), (0, 1536))
atlas.alpha_composite(frond(1024, 256, 13, dead=True), (1024, 1536))
atlas.alpha_composite(tuft(1024, 256, 15), (1024, 1792))

# bleed colour into the clear pixels so the mip levels don't fringe the cut edges dark
a = np.asarray(atlas).astype(np.float32)
alpha = a[..., 3] / 255
rgb = a[..., :3]
acc, wsum = np.zeros_like(rgb), np.zeros_like(alpha)
for rad in (2, 6, 16, 40):
    w = ndimage.gaussian_filter(alpha, rad)
    acc += np.dstack([ndimage.gaussian_filter(rgb[..., i] * alpha, rad) for i in range(3)]); wsum += w
fill = acc / np.maximum(wsum, 1e-4)[..., None]
rgb = np.where(alpha[..., None] > .02, rgb / np.maximum(alpha[..., None], 1e-3) * 0 + rgb, fill)
# un-premultiply the composited edges a little (alpha_composite keeps straight colour; leave it)
out = np.dstack([np.clip(rgb, 0, 255), a[..., 3]]).astype(np.uint8)
Image.fromarray(out, 'RGBA').save(OUT + '/foliage.webp', quality=88, method=6)
Image.fromarray(out, 'RGBA').resize((1024, 1024), Image.LANCZOS).save(OUT + '/foliage_lo.webp', quality=86, method=6)

# ---------- bark: Bark007 toned a little darker and greyer ----------
b = np.asarray(Image.open(glob.glob(BARK7 + '/*_Color.jpg')[0]).convert('RGB').resize((512, 512), Image.LANCZOS)).astype(np.float32)
l = b.mean(axis=2, keepdims=True); b = (l + (b - l) * .7) * .78
Image.fromarray(np.clip(b, 0, 255).astype(np.uint8)).save(OUT + '/bark.webp', quality=86)

# ---------- palm trunk: Bark004's grain, greyed, with leaf-scar rings every ~12 cm (the texture spans 1 m up) ----------
p = np.asarray(Image.open(glob.glob(BARK4 + '/*_Color.jpg')[0]).convert('RGB').resize((256, 512), Image.LANCZOS)).astype(np.float32)
l = p.mean(axis=2, keepdims=True); p = l + (p - l) * .45
y = np.arange(512)[:, None]
ring = np.zeros((512, 256), np.float32)
for k in range(8):
    y0 = k * 64 + 3 * math.sin(k)
    wob = 3 * np.sin(np.arange(256) / 256 * 2 * math.pi * 2 + k)[None, :]
    dy = y - (y0 + wob)
    ring += np.exp(-(dy / 4) ** 2) * .55 - np.exp(-((dy - 7) / 5) ** 2) * .25
p *= (1 - ring[..., None] * .55) * np.array([.92, .88, .8])
Image.fromarray(np.clip(p, 0, 255).astype(np.uint8)).save(OUT + '/palmbark.webp', quality=86)
print('done')
