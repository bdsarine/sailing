#!/usr/bin/env python3
"""The raid map's vegetation atlas: one 1024 px RGBA sheet (alpha-cut leaves) that every plant samples, so all the
palms, trees, bushes and ground cover share one material.  python3 tools/map/textures_nature.py
Writes public/textures/land/nature_atlas.webp. Drawn at 2x and filtered down; colour bleeds into the cut-away parts so
the leaf edges never fringe dark when the texture is mipmapped. Layout (pixels, y down, in the 1024 sheet):
  fronds   y 0-160 green coconut frond, y 160-320 older yellowing frond   (base at x 0, tip at x 1024, rachis at mid-row)
  clusters y 320-576, 4 cells of 256: broadleaf, airy compound leaves, seagrape, mangrove
  ground   y 576-832, 4 cells of 256: grass tuft, scrub, fallen dry frond (top view), fern   (tufts stand on the cell's foot)
  bark     y 832-1024: palm trunk x 0-512 (height runs along x), tree bark 512-768, mangrove bark 768-896, stone 896-1024
Keep this layout in step with src/land/kit/plants.ts (ATLAS)."""
import math, os, numpy as np
from PIL import Image, ImageDraw, ImageFilter
import cv2

S = 2; N = 1024 * S
rng = np.random.default_rng(1715)
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'textures', 'land')

def fbm(h, w, oct=4, base=8, seed=0):
    """Periodic value noise (FFT-filtered white noise), 0..1."""
    r = np.random.default_rng(seed); out = np.zeros((h, w))
    for o in range(oct):
        n = r.standard_normal((h, w)); F = np.fft.fft2(n); fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.fftfreq(w)[None, :]
        f = np.sqrt(fx * fx + fy * fy); c = base * 2 ** o / max(h, w)
        out += np.real(np.fft.ifft2(F * np.exp(-(f / c) ** 2))) * .5 ** o
    out -= out.min(); return out / (out.max() + 1e-9)

img = Image.new('RGBA', (N, N), (0, 0, 0, 0)); D = ImageDraw.Draw(img)
def col(c, j=0.):
    c = np.clip(np.array(c) * (1 + rng.uniform(-j, j)) + rng.uniform(-j, j, 3) * .25, 0, 1)
    return tuple(int(v * 255) for v in c) + (255,)
def lerp(a, b, t): return [a[i] + (b[i] - a[i]) * t for i in range(3)]

def leaf(cx, cy, ang, L, W, c, light, rib=True, tipcurl=0., shape='ovate', n=12):
    """One leaf from its stalk end (cx, cy) along ang: two-tone (the half facing the light paler), a midrib."""
    dx, dy = math.cos(ang), math.sin(ang); px, py = -dy, dx
    def edge(side, k=1.):
        pts = []
        for i in range(n + 1):
            u = i / n
            if shape == 'ovate': w = W * math.sin(math.pi * min(1, u * 1.08)) ** .7 * (1 - .25 * u)
            elif shape == 'round': w = W * math.sqrt(max(0, 1 - (2 * u - 1) ** 2))
            else: w = W * math.sin(math.pi * u) ** .55          # lanceolate blade
            bend = tipcurl * u * u * L
            pts.append((cx + dx * L * u + px * (w * side * k + bend), cy + dy * L * u + py * (w * side * k + bend)))
        return pts
    L1, R1 = edge(1), edge(-1)
    D.polygon(L1 + R1[::-1], fill=col(c, .06))
    D.polygon([(cx, cy)] + edge(light, .92)[1:] + [(cx + dx * L * (1 + 0), cy + dy * L)], fill=col(lerp(c, [1, 1, .75], .16), .05))
    if rib and L > 18 * S:
        D.line([(cx, cy), (cx + dx * L * .92 + px * tipcurl * .85 * L, cy + dy * L * .92 + py * tipcurl * .85 * L)], fill=col(lerp(c, [.9, .9, .6], .35)), width=max(1, int(W * .12)))

def frond(x0, y0, x1, cy, palette, dry=0., L0=150, seed=0, ang0=None, skip=.05, n=110):
    """A pinnate coconut frond along x (base x0, tip x1), leaflets both sides angled toward the tip, drooping."""
    r = np.random.default_rng(seed)
    for side in (1, -1):
        for i in range(n):
            t = .03 + .95 * i / n + r.uniform(-.003, .003)
            if r.random() < skip: continue                              # a leaflet torn away
            x = x0 + (x1 - x0) * t; L = L0 * S * math.sin(math.pi * (t * .86 + .1)) ** .65 * r.uniform(.85, 1.05)
            if r.random() < .12: L *= r.uniform(.4, .75)
            a = math.radians((62 - 30 * t) + r.uniform(-6, 6)) if ang0 is None else ang0
            c = lerp(palette[0], palette[1], r.random()); c = lerp(c, palette[2], dry * min(1, t * 1.3 + r.random() * .5))
            leaf(x, cy, side * a, L, 5.5 * S, c, side, rib=False, tipcurl=.06 * side, shape='lance', n=8)
    # the rachis: thick at the base, thin at the tip
    for i in range(40):
        t0, t1 = i / 40, (i + 1) / 40
        D.line([(x0 + (x1 - x0) * t0, cy), (x0 + (x1 - x0) * t1, cy)], fill=col(lerp(palette[3], palette[2], dry * .6)), width=max(2, int((9 - 7 * t0) * S)))

# ---- fronds ----
GREEN = ([.30, .44, .15], [.42, .52, .18], [.62, .52, .25], [.62, .62, .36])
frond(16 * S, 0, 1010 * S, 80 * S, GREEN, dry=.05, L0=76, seed=3)
OLD = ([.42, .48, .18], [.55, .55, .22], [.6, .45, .22], [.66, .6, .38])
frond(16 * S, 160 * S, 1010 * S, 240 * S, OLD, dry=.55, L0=74, seed=5)

# ---- leaf clusters ----
def cluster(ox, oy, kind, seed):
    r = np.random.default_rng(seed); C = 128 * S; cx, cy = ox + C, oy + C; R = 118 * S
    D.line  # twigs first, then leaves back (dark, inside) to front (light, outside)
    if kind == 'broad':
        for k in range(9):
            a = r.uniform(0, 6.283); D.line([(cx, cy), (cx + math.cos(a) * R * .7, cy + math.sin(a) * R * .7)], fill=col([.28, .22, .16]), width=3 * S)
        for k in range(170):
            d = math.sqrt(r.random()) * R * .74; a = r.uniform(0, 6.283); x, y = cx + math.cos(a) * d, cy + math.sin(a) * d
            sh = .45 + .55 * (d / (R * .74)) ** .7 * (k / 170) ** .3
            c = lerp([.12, .24, .07], [.36, .5, .16], sh); c = lerp(c, [.5, .52, .2], r.random() * .15)
            leaf(x, y, a + r.uniform(-.7, .7), r.uniform(26, 44) * S, r.uniform(10, 15) * S, c, 1 if r.random() < .5 else -1, tipcurl=r.uniform(-.08, .08))
    elif kind == 'compound':
        for k in range(30):
            a = r.uniform(0, 6.283); L = r.uniform(.5, .97) * R; ex, ey = cx + math.cos(a) * L, cy + math.sin(a) * L
            D.line([(cx, cy), (ex, ey)], fill=col([.3, .25, .17]), width=2 * S)
            for j in range(16):
                t = .15 + .85 * j / 16; x, y = cx + (ex - cx) * t, cy + (ey - cy) * t
                sh = .4 + .6 * t * (k / 30) ** .3
                for side in (1, -1):
                    c = lerp([.2, .32, .09], [.52, .6, .2], sh)
                    leaf(x, y, a + side * r.uniform(.9, 1.3), r.uniform(9, 14) * S, r.uniform(3, 4.5) * S, c, side, rib=False, n=6)
    elif kind == 'seagrape':
        for k in range(6):
            a = r.uniform(0, 6.283); D.line([(cx, cy), (cx + math.cos(a) * R * .6, cy + math.sin(a) * R * .6)], fill=col([.42, .25, .2]), width=3 * S)
        for k in range(60):
            d = math.sqrt(r.random()) * R * .68; a = r.uniform(0, 6.283); x, y = cx + math.cos(a) * d, cy + math.sin(a) * d
            sh = .45 + .55 * (k / 60) ** .5; c = lerp([.2, .3, .1], [.5, .55, .22], sh)
            if r.random() < .1: c = lerp(c, [.6, .3, .15], .6)              # an old leaf going red
            Lr = r.uniform(32, 46) * S; leaf(x, y, a + r.uniform(-.5, .5), Lr, Lr * .5, c, 1, shape='round', n=14)
            aa = a; vx, vy = math.cos(aa), math.sin(aa)
            for v in (-.6, 0, .6):   # red-brown veins fanning from the stalk
                D.line([(x, y), (x + (vx * math.cos(v) - vy * math.sin(v)) * Lr * .8, y + (vy * math.cos(v) + vx * math.sin(v)) * Lr * .8)], fill=col([.6, .4, .28]), width=S)
    elif kind == 'mangrove':
        for k in range(340):
            d = math.sqrt(r.random()) * R * .8; a = r.uniform(0, 6.283); x, y = cx + math.cos(a) * d, cy + math.sin(a) * d
            sh = .35 + .65 * (k / 340) ** .5; c = lerp([.07, .15, .06], [.3, .4, .14], sh)
            leaf(x, y, a + r.uniform(-1, 1), r.uniform(13, 21) * S, r.uniform(5, 7) * S, c, 1 if r.random() < .5 else -1, n=8)
for i, (k, sd) in enumerate([('broad', 11), ('compound', 12), ('seagrape', 13), ('mangrove', 14)]): cluster(i * 256 * S, 320 * S, k, sd)

# ---- ground cover ----
def tuft(ox, oy, seed, kind):
    global D
    r = np.random.default_rng(seed); bx, by = ox + 128 * S, oy + 252 * S
    if kind == 'grass':
        for k in range(70):
            a = -math.pi / 2 + r.uniform(-.75, .75); L = r.uniform(120, 240) * S * (1 - .4 * abs(a + math.pi / 2)); w = r.uniform(3, 5) * S
            c = lerp([.3, .42, .14], [.66, .62, .32], r.random() ** 1.5); c = lerp(c, [.2, .3, .1], .4 * (1 - k / 70))
            x = bx + r.uniform(-30, 30) * S
            pts_l, pts_r = [], []
            for i in range(11):
                u = i / 10; ww = w * (1 - u) ** .8; ax = a + (a + math.pi / 2) * u * .9   # bending out as it rises
                px = x + math.cos(a) * L * u + math.cos(ax) * L * u * u * .2; py = by + math.sin(a) * L * u + .25 * L * u * u
                pts_l.append((px - ww, py)); pts_r.append((px + ww, py))
            D.polygon(pts_l + pts_r[::-1], fill=col(c, .05))
    elif kind == 'scrub':
        for k in range(10):
            a = -math.pi / 2 + r.uniform(-.9, .9); L = r.uniform(130, 220) * S
            ex, ey = bx + math.cos(a) * L, by + math.sin(a) * L
            D.line([(bx + r.uniform(-8, 8) * S, by), (ex, ey)], fill=col([.32, .26, .2]), width=3 * S)
        for k in range(220):
            a = -math.pi / 2 + r.uniform(-1, 1); d = r.uniform(.35, 1) * 200 * S
            x, y = bx + math.cos(a) * d * .9, by + math.sin(a) * d
            if y > by - 25 * S: continue
            c = lerp([.2, .28, .1], [.52, .54, .26], (k / 130) * .6 + r.random() * .4)
            leaf(x, y, r.uniform(0, 6.283), r.uniform(12, 20) * S, r.uniform(4, 6) * S, c, 1, rib=False, n=6)
    elif kind == 'fallen':
        DRY = ([.5, .42, .3], [.6, .52, .38], [.4, .33, .24], [.55, .47, .34])
        sub = Image.new('RGBA', (256 * S, 256 * S), (0, 0, 0, 0)); D0 = D; D = ImageDraw.Draw(sub)
        frond(6 * S, 0, 250 * S, 128 * S, DRY, dry=.3, L0=90, seed=seed, skip=.45, n=40); D = D0
        sub = sub.rotate(r.uniform(-12, 12), resample=Image.BICUBIC)
        img.alpha_composite(sub, (ox, oy))
    elif kind == 'fern':
        for k in range(9):
            a = -math.pi / 2 + (k / 8 - .5) * 2.0 + r.uniform(-.1, .1); L = r.uniform(120, 175) * S
            pts = []
            for i in range(30):
                u = i / 29; aa = a + (a + math.pi / 2) * u * .8
                pts.append((bx + math.cos(a) * L * u + math.cos(aa) * 0, by + math.sin(a) * L * u + .35 * L * u * u * abs(math.cos(a))))
            D.line(pts, fill=col([.3, .38, .14]), width=2 * S)
            for i in range(2, 29):
                u = i / 29; (x, y) = pts[i]; dx_, dy_ = pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]; ta = math.atan2(dy_, dx_)
                Ll = 26 * S * math.sin(math.pi * u) ** .7
                c = lerp([.17, .3, .08], [.42, .55, .18], .4 + .6 * u * r.random())
                for side in (1, -1): leaf(x, y, ta + side * 1.2, Ll, 3.5 * S, c, side, rib=False, shape='lance', n=5)
for i, (k, sd) in enumerate([('grass', 21), ('scrub', 22), ('fallen', 23), ('fern', 24)]): tuft(i * 256 * S, 576 * S, sd, k)

# ---- bark strips (opaque) ----
def strip(x0, x1, y0, y1, fn):
    h, w = y1 - y0, x1 - x0; rgb = fn(h, w); a = np.full((h, w, 1), 255, np.uint8)
    img.paste(Image.fromarray(np.concatenate([np.clip(rgb * 255, 0, 255).astype(np.uint8), a], 2), 'RGBA'), (x0, y0))
def palm_bark(h, w):
    n = fbm(h, w, 4, 6, 31); f = fbm(h, w, 3, 40, 32); x = np.arange(w)[None, :]
    ring = np.zeros((h, w)); pos = 0
    while pos < w:   # leaf-scar rings round the trunk (height runs along x), each a little wavy
        pos += rng.uniform(9, 16) * S; wob = 1.2 * S * np.sin(np.arange(h)[:, None] / h * 6.283 * 2 + rng.uniform(0, 6))
        ring = np.maximum(ring, np.exp(-((x - pos - wob) / (1.6 * S)) ** 2) * rng.uniform(.5, 1))
    base = np.array([.56, .5, .42]); g = (.8 + .3 * n + .12 * f - .35 * ring)[..., None]
    return base * g + (np.array([.5, .52, .45]) - base) * (n[..., None] > .6) * .3
def tree_bark(h, w):
    n = fbm(h, w, 4, 5, 41); f = fbm(h, w, 3, 30, 42); lich = fbm(h, w, 3, 10, 43)
    streak = fbm(h, max(4, w // 8), 3, 6, 44); streak = cv2.resize(streak, (w, h))
    base = np.array([.52, .5, .44]) * (.75 + .35 * n + .15 * f - .15 * streak)[..., None]
    return base + (np.array([.72, .72, .58]) - base) * (lich[..., None] > .66) * .5
def man_bark(h, w):
    n = fbm(h, w, 4, 6, 51); f = fbm(h, w, 3, 30, 52)
    return np.array([.42, .32, .26]) * (.75 + .35 * n + .15 * f)[..., None]
def stone(h, w):
    n = fbm(h, w, 5, 5, 61); f = fbm(h, w, 3, 50, 62); sp = (np.random.default_rng(63).random((h, w)) > .985)
    return np.array([.62, .6, .55]) * (.65 + .4 * n + .15 * f)[..., None] - sp[..., None] * .2
strip(0, 512 * S, 832 * S, N, palm_bark); strip(512 * S, 768 * S, 832 * S, N, tree_bark)
strip(768 * S, 896 * S, 832 * S, N, man_bark); strip(896 * S, N, 832 * S, N, stone)

# ---- finish: a little painterly mottling on the leaves, filter down, bleed colour into the cut-away parts ----
A = np.asarray(img).astype(np.float32) / 255
mott = fbm(N, N, 3, 24, 71)[..., None]; A[..., :3] *= (.9 + .2 * mott)
A = cv2.resize(A, (1024, 1024), interpolation=cv2.INTER_AREA)
rgb, a = A[..., :3], A[..., 3:]
filled = (a[..., 0] > .3).astype(np.float32); acc = rgb * filled[..., None]; k = 2
for i in range(8):   # spread the leaves' colour outward into the transparent texels (so mipmaps never fringe pale or dark)
    num = cv2.GaussianBlur(acc * filled[..., None], (0, 0), k); den = cv2.GaussianBlur(filled, (0, 0), k)
    new = num / np.maximum(den, 1e-5)[..., None]; grow = (filled < .5) & (den > 1e-3)
    acc[grow] = new[grow]; filled = np.maximum(filled, grow.astype(np.float32)); k *= 1.7
col_out = np.where(a > .3, rgb, acc)
out = np.concatenate([np.clip(col_out, 0, 1), a], 2)
os.makedirs(OUT, exist_ok=True)
Image.fromarray((out * 255 + .5).astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'nature_atlas.webp'), quality=88, method=6)
Image.fromarray((out * 255 + .5).astype(np.uint8), 'RGBA').save('/tmp/nat/atlas_preview.png')
print('wrote', os.path.join(OUT, 'nature_atlas.webp'), os.path.getsize(os.path.join(OUT, 'nature_atlas.webp')))
