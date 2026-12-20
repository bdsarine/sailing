#!/usr/bin/env python3
"""Ground textures for the raid map's land (src/land/kit/ground.ts): seamless 1024 px tiles, painterly but real.

  python3 tools/map/textures_ground.py [OUT_DIR]      (default public/textures/land)

Each layer is a colour map (ground_NAME.webp, RGB, 1024 px) and a height map (ground_NAME_h.webp, grey, 512 px):
ground.ts makes the normal maps from the heights when it loads them, and blends the layers by height. Layers: sand (dry, wind ripples), wet (wet sand, shell grit), grass
(scrub grass in tufts over bare soil), earth (red-brown trodden track: pebbles, cracks, hoof marks), rock (strata,
cracks, lichen), mud (mangrove mud, leaves, crab holes), litter (jungle floor: fallen leaves and twigs). Plus macro.webp,
a 512 px low-frequency map (brightness, dryness, a blend noise) laid over hundreds of metres so no tile repeat shows.
Everything is periodic (FFT noise, wrapped grids, wrapped drawing), so every map tiles without a seam.
"""
import os, sys, math
import numpy as np, cv2
from PIL import Image
from scipy.spatial import cKDTree

N = 1024
QUALITY = int(os.environ.get('QUALITY', 72))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'textures', 'land')
os.makedirs(OUT, exist_ok=True)

def norm01(a, lo=1, hi=99):
    p0, p1 = np.percentile(a, [lo, hi]); return np.clip((a - p0) / (p1 - p0 + 1e-9), 0, 1)

def fnoise(seed, beta=2.0, fmin=1.0, fmax=None, n=N, aniso=None):
    """Periodic noise with a 1/f^beta power spectrum between fmin and fmax cycles per tile. aniso=(angle, k) stretches it."""
    r = np.random.default_rng(seed); F = np.fft.fft2(r.standard_normal((n, n)))
    f1 = np.fft.fftfreq(n) * n; fx, fy = np.meshgrid(f1, f1)
    if aniso: a, k = aniso; u = fx * math.cos(a) + fy * math.sin(a); v = -fx * math.sin(a) + fy * math.cos(a); f = np.sqrt(u * u + (v * k) ** 2)
    else: f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1; amp = f ** (-beta / 2)
    amp *= 1 / (1 + np.exp(-(f - fmin) * 3))
    if fmax: amp *= np.exp(-(f / fmax) ** 2)
    amp[0, 0] = 0
    return norm01(np.real(np.fft.ifft2(F * amp)))

def fbm(seed, fmin=2, fmax=None, beta=2.0): return fnoise(seed, beta, fmin, fmax)

def worley(seed, npts, n=N, k=2):
    """Periodic cellular noise: distance (in pixels) to the nearest k feature points, and the nearest point's index."""
    r = np.random.default_rng(seed); P = r.random((npts, 2))
    t = cKDTree(P, boxsize=1.0); ys, xs = np.mgrid[0:n, 0:n] / n
    d, i = t.query(np.stack([ys.ravel(), xs.ravel()], 1), k=k)
    return d.reshape(n, n, k) * n, i[:, 0].reshape(n, n), P

def wrapdraw(fn, x, y, reach):
    """Call fn(x, y) at (x, y) and at its wrapped copies when it is within reach of an edge."""
    xs = [x] + ([x + N] if x < reach else []) + ([x - N] if x > N - reach else [])
    ys = [y] + ([y + N] if y < reach else []) + ([y - N] if y > N - reach else [])
    for a in xs:
        for b in ys: fn(a, b)

def blurw(a, s):
    """Gaussian blur that wraps round the tile."""
    if s <= 0: return a
    p = int(s * 3) + 1; big = np.pad(a, [(p, p), (p, p)] + [(0, 0)] * (a.ndim - 2), mode='wrap')
    return cv2.GaussianBlur(big, (0, 0), s)[p:-p, p:-p]

def normal_map(h, strength):
    """Height (0..1) -> tangent-space normal: R = -dh/du, G = -dh/dv (u along x, v down the rows), B = up."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5
    nx, ny, nz = -dx * strength, -dy * strength, np.ones_like(h)
    L = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / L * .5 + .5, ny / L * .5 + .5, nz / L * .5 + .5], -1)

def ramp(t, cols):
    """Map t (0..1) through a list of (pos, (r, g, b)) colour stops (0..255)."""
    pos = np.array([c[0] for c in cols]); rgb = np.array([c[1] for c in cols], float) / 255
    return np.stack([np.interp(t, pos, rgb[:, k]) for k in range(3)], -1)

def lerp(a, b, t): t = t[..., None] if np.ndim(t) == 2 and np.ndim(a) == 3 else t; return a + (b - a) * t

def save(name, col, h, nrm):
    Image.fromarray((np.clip(col, 0, 1) * 255 + .5).astype(np.uint8), 'RGB').save(os.path.join(OUT, f'ground_{name}.webp'), quality=QUALITY, method=6)
    hs = cv2.resize(blurw(np.clip(h, 0, 1).astype(np.float32), .8), (N // 2, N // 2), interpolation=cv2.INTER_AREA)
    Image.fromarray((hs * 255 + .5).astype(np.uint8), 'L').save(os.path.join(OUT, f'ground_{name}_h.webp'), quality=80, method=6)
    if os.environ.get('NORMALS'): Image.fromarray((np.clip(nrm, 0, 1) * 255 + .5).astype(np.uint8), 'RGB').save(os.path.join(OUT, f'ground_{name}_n_preview.png'))
    print(name, 'mean colour', np.round(col.reshape(-1, 3).mean(0), 3))

def grains(seed, density, n=N):
    """Sparse single-pixel-ish flecks: a mask of where they are (0..1)."""
    r = np.random.default_rng(seed); m = (r.random((n, n)) < density).astype(np.float32)
    return np.clip(blurw(m, .6) * 2.2, 0, 1)

yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)

def ripples(seed, kx, ky, warp, sharp=.35):
    """Wind ripples: a wave with an integer wave vector (so it tiles), its phase warped by periodic noise; asymmetric
    (a long gentle stoss side and a short steep lee) and fading in and out across the tile."""
    w = fnoise(seed, 2.4, 2, 24) - .5; w2 = fnoise(seed + 1, 2.0, 4, 60) - .5
    ph = 2 * np.pi * (kx * xx + ky * yy) / N + warp * w + warp * .25 * w2
    t = (ph / (2 * np.pi)) % 1.0
    prof = np.where(t < 1 - sharp, t / (1 - sharp), (1 - t) / sharp)          # saw: slow rise, quick fall
    prof = prof * prof * (3 - 2 * prof)
    return prof

# ---------------------------------------------------------------- dry sand
def sand():
    base = ramp(fbm(11, 2, 40), [(0, (196, 174, 136)), (.5, (214, 194, 156)), (1, (226, 210, 176))])
    mott = fbm(12, 6, 120) - .5; base *= 1 + mott[..., None] * .07
    rp = ripples(13, 3, 27, 9) ; amp = .35 + .65 * fbm(14, 1, 6)
    rp2 = ripples(15, -5, 41, 7, .45)
    h = rp * amp * .8 + rp2 * (1 - amp) * .3
    # heavy dark minerals settle in the troughs; the crests are paler, sun-dried
    trough = (1 - rp) * amp
    base *= (1 - .06 * trough[..., None]); base = lerp(base, base * 1.04, (rp * amp) ** 2 * .6)
    g = np.random.default_rng(16).random((N, N)); fine = blurw(g, .5) - .5
    base *= 1 + fine[..., None] * .14
    for sd, dens, col, k in [(17, .012, (92, 80, 66), .7), (18, .006, (245, 240, 230), .6), (19, .002, (222, 168, 140), .7), (20, .003, (60, 52, 46), .5)]:
        m = grains(sd, dens * (1 + trough.mean()), N) * (1 + .8 * trough if sd in (17, 20) else 1); base = lerp(base, np.array(col) / 255, np.clip(m * k, 0, 1))
    h = h * .85 + (fine + .5) * .15
    return base, norm01(h), normal_map(norm01(h), 26)

# ---------------------------------------------------------------- wet sand
def wet():
    base = ramp(fbm(21, 2, 30), [(0, (122, 104, 80)), (.6, (140, 120, 92)), (1, (156, 136, 104))])
    base *= 1 + (fbm(22, 8, 160) - .5)[..., None] * .1
    rp = ripples(23, 2, 19, 5, .5); amp = fbm(24, 1, 5) ** 2
    h = rp * amp * .35 + fbm(25, 3, 60) * .4
    # thin sheets of water left in the hollows: darker and glassy
    film = np.clip((fbm(26, 2, 20) - .62) * 6, 0, 1) * (1 - rp * amp)
    base = lerp(base, base * .78, film * .8); h = h * (1 - film * .6) + film * .1
    g = np.random.default_rng(27).random((N, N)); base *= 1 + (blurw(g, .7) - .5)[..., None] * .08
    # shell grit and little broken shells, whitish and pink, thicker in drifts
    drift = fbm(28, 2, 16)
    for sd, dens, col in [(29, .003, (232, 226, 210)), (30, .0015, (214, 170, 150)), (31, .002, (70, 62, 54))]:
        m = grains(sd, dens * (.4 + drift * 1.6), N); base = lerp(base, np.array(col) / 255, m * .8); h = h + m * .15
    img = (np.clip(base, 0, 1) * 255).astype(np.uint8).copy(); hh = (norm01(h) * 255).astype(np.uint8).copy()
    r = np.random.default_rng(32)
    for _ in range(900):   # shell fragments: little curved flakes
        x, y = r.random() * N, r.random() * N
        if r.random() > drift[int(y), int(x)] * 1.4: continue
        s = 2 + r.random() * 5; a = r.random() * 180; c = [(238, 230, 214), (226, 196, 176), (200, 190, 170), (180, 150, 120)][r.integers(4)]
        def dr(px, py): cv2.ellipse(img, (int(px), int(py)), (int(s), int(s * .55)), a, 0, 200 + r.random() * 160, c, -1, cv2.LINE_AA); cv2.ellipse(hh, (int(px), int(py)), (int(s), int(s * .55)), a, 0, 360, 230, -1, cv2.LINE_AA)
        wrapdraw(dr, x, y, 12)
    base = img / 255.0; h = hh / 255.0
    return base, h, normal_map(blurw(h, .6), 10)

# ---------------------------------------------------------------- scrub grass and earth
def soil(seed, warm=1.0):
    b = ramp(fbm(seed, 2, 50), [(0, (92, 72, 50)), (.5, (112, 88, 60)), (1, (132, 106, 74))])
    b *= 1 + (fbm(seed + 1, 10, 200) - .5)[..., None] * .22
    b[..., 0] *= warm
    return b

def grass():
    base = soil(41, 1.04); h = fbm(42, 6, 150) * .25
    cover = fbm(43, 2, 14); cover2 = fbm(44, 6, 40)
    mask = np.clip((cover * .75 + cover2 * .25 - .38) * 3.2, 0, 1)          # where the grass grows thick
    # a low fuzz of short grass and herbs over the covered ground
    fz = blurw(np.random.default_rng(45).random((N, N)), .8)
    fuzzc = ramp(fbm(46, 3, 30), [(0, (76, 92, 40)), (.5, (104, 112, 52)), (1, (140, 134, 70))])
    fm = np.clip(mask * 1.2 - .1, 0, 1) * (.55 + .45 * fz)
    base = lerp(base, fuzzc * (.8 + .4 * fz[..., None]), fm * .9); h = h + fm * .3
    # shade under the tufts (painted before them)
    img = (np.clip(base, 0, 1) * 255).astype(np.uint8).copy(); hh = (np.clip(h, 0, 1) * 255).astype(np.uint8).copy()
    ao = np.zeros((N, N), np.uint8)
    r = np.random.default_rng(47); tufts = []
    for _ in range(9000):
        x, y = r.random() * N, r.random() * N
        if r.random() < mask[int(y), int(x)] * .9 + .03: tufts.append((x, y))
    for x, y in tufts: wrapdraw(lambda px, py: cv2.circle(ao, (int(px), int(py)), int(10 + r.random() * 8), 255, -1, cv2.LINE_AA), x, y, 20)
    aof = blurw(ao.astype(np.float32) / 255, 6)
    img = (img * (1 - aof[..., None] * .35)).astype(np.uint8)
    pal = [(86, 104, 42), (110, 122, 52), (134, 132, 64), (160, 146, 84), (62, 84, 34), (178, 160, 102), (120, 108, 58)]
    for x, y in tufts:
        nb = int(10 + r.random() * 26); dry = r.random(); lean = r.random() * 6.283; lk = r.random() * .6
        for _ in range(nb):
            a = r.random() * 6.283; a = a + (math.atan2(math.sin(lean - a), math.cos(lean - a))) * lk
            L = 14 + r.random() * 42; ox, oy = (r.random() - .5) * 8, (r.random() - .5) * 8
            c = pal[min(len(pal) - 1, int(r.random() * 4 + dry * 3.2))]; sh = .75 + r.random() * .4
            c = tuple(int(min(255, v * sh)) for v in c); th = 1 if r.random() < .7 else 2; hv = int(150 + r.random() * 100)
            ex, ey = math.cos(a) * L, math.sin(a) * L; mx, my = ex * .5 + math.cos(a + 1.57) * L * .12 * (r.random() - .5), ey * .5 + math.sin(a + 1.57) * L * .12 * (r.random() - .5)
            def dr(px, py):
                p0 = (int((px + ox) * 4), int((py + oy) * 4)); p1 = (int((px + ox + mx) * 4), int((py + oy + my) * 4)); p2 = (int((px + ox + ex) * 4), int((py + oy + ey) * 4))
                cv2.line(img, p0, p1, c, th, cv2.LINE_AA, 2); cv2.line(img, p1, p2, tuple(int(v * 1.08) for v in c), 1, cv2.LINE_AA, 2)
                cv2.line(hh, p0, p1, hv - 40, th, cv2.LINE_AA, 2); cv2.line(hh, p1, p2, hv, 1, cv2.LINE_AA, 2)
            wrapdraw(dr, x, y, 64)
    # a few pebbles and dry twigs in the bare soil
    for _ in range(500):
        x, y = r.random() * N, r.random() * N
        if mask[int(y), int(x)] > .4: continue
        s = 1.5 + r.random() * 3.5; c = tuple(int(v) for v in (np.array([150, 138, 118]) * (.7 + r.random() * .5)))
        wrapdraw(lambda px, py: (cv2.circle(img, (int(px), int(py)), int(s), c, -1, cv2.LINE_AA), cv2.circle(hh, (int(px), int(py)), int(s), 200, -1, cv2.LINE_AA)), x, y, 8)
    col = img / 255.0; h = hh / 255.0
    return col, h, normal_map(blurw(h, .7), 7)

# ---------------------------------------------------------------- red-brown earth: tracks and paths
def earth():
    base = ramp(fbm(51, 2, 40), [(0, (122, 86, 62)), (.45, (142, 104, 76)), (.8, (158, 122, 90)), (1, (170, 140, 106))])
    ochre = np.clip((fbm(52, 3, 30) - .55) * 3, 0, 1); base = lerp(base, np.array([178, 140, 92]) / 255, ochre * .5)
    base *= 1 + (fbm(53, 12, 220) - .5)[..., None] * .2
    h = fbm(54, 4, 80) * .35
    # dried cracks in the packed earth, in patches
    d, idx, _ = worley(55, 160); edge = d[..., 1] - d[..., 0]
    crk = np.clip(1 - edge / 2.2, 0, 1) * np.clip((fbm(56, 2, 12) - .45) * 4, 0, 1)
    base = lerp(base, base * .55, crk * .8); h = h - crk * .25
    # hoof and foot dimples: soft dark hollows
    d2, i2, _ = worley(57, 900); dim = np.clip(1 - d2[..., 0] / 7, 0, 1) ** 2 * (np.random.default_rng(58).random(900)[i2] > .6)
    base = lerp(base, base * .8, dim * .7); h = h - dim * .25
    # pebbles and small stones: domes, grey, ochre and white quartz, thicker along the low streaks
    d3, i3, _ = worley(59, 2600); r = np.random.default_rng(60); sz = r.random(2600) ** 3 * 7 + 1.8; keep = r.random(2600) < .3
    rad = sz[i3]; inside = (d3[..., 0] < rad) & keep[i3]
    dome = np.where(inside, np.sqrt(np.clip(1 - (d3[..., 0] / rad) ** 2, 0, 1)), 0)
    pc = np.array([[150, 140, 124], [120, 112, 100], [190, 150, 104], [214, 206, 190], [96, 70, 52]], float) / 255
    stone = pc[r.integers(0, 5, 2600)][i3] * (.75 + .35 * r.random(2600)[i3])[..., None]
    stone *= (.8 + .25 * dome)[..., None]; stone = lerp(stone, base, .35 + .3 * (1 - dome))
    rim = np.clip(1 - np.abs(d3[..., 0] - rad) / 1.5, 0, 1) * keep[i3]
    base = lerp(base, base * .7, rim * .5)
    base = np.where(inside[..., None], stone, base); h = np.maximum(h, dome * .9 * inside)
    g = np.random.default_rng(61).random((N, N)); base *= 1 + (blurw(g, .5) - .5)[..., None] * .12
    return base, norm01(h, 0, 100), normal_map(blurw(norm01(h, 0, 100), .6), 9)

# ---------------------------------------------------------------- rock: strata, cracks, lichen
def rock():
    warp = (fbm(71, 1, 8) - .5) * 90 + (fbm(72, 3, 30) - .5) * 14
    v = (yy + warp) / N
    # bedding: layers of different thickness and tone, built from a 1-D noise along v
    r = np.random.default_rng(73); nb = 9; edges = np.sort(r.random(nb)); tones = r.random(nb + 1)
    layer = np.searchsorted(edges, v % 1.0); t = tones[layer]
    t = t * .4 + fbm(74, 3, 60) * .6
    base = ramp(t, [(0, (88, 82, 74)), (.35, (114, 106, 92)), (.7, (136, 126, 108)), (1, (152, 142, 122))])
    iron = np.clip((fbm(75, 2, 24) - .55) * 3, 0, 1) * (tones[layer] > .5); base = lerp(base, base * np.array([1.12, .92, .76]), iron * .6)
    base *= 1 + (fbm(76, 16, 260) - .5)[..., None] * .25 + (fbm(86, 2, 10) - .5)[..., None] * .3
    h = tones[layer] * .35 + fbm(77, 4, 90) * .4
    # the bedding planes themselves: thin dark recessed lines
    vv = (v % 1.0)[..., None] - edges[None, None, :]; bd = np.min(np.abs(np.where(np.abs(vv) > .5, 1 - np.abs(vv), vv)), -1) * N
    bed = np.clip(1 - bd / 2.5, 0, 1) * np.clip((fbm(78, 3, 40) - .3) * 2.2, 0, 1)
    base = lerp(base, base * .62, bed * .5); h -= bed * .25
    # joints: cracks across the beds (worley stretched along v so they run up and down)
    d, _, _ = worley(79, 120); e = d[..., 1] - d[..., 0]; jt = np.clip(1 - e / 2.0, 0, 1) * np.clip((fbm(80, 3, 30) - .35) * 3, 0, 1)
    base = lerp(base, base * .42, jt * .85); h -= jt * .4
    # weathering: pitted, darker in the hollows
    pits = np.clip((fbm(81, 20, 300) - .7) * 4, 0, 1); base = lerp(base, base * .7, pits * .5); h -= pits * .1
    # lichen: crusts of pale grey-green and rusty orange on the upper faces
    lg = np.clip((fbm(82, 3, 50) - .58) * 5, 0, 1) * (.5 + .5 * blurw(np.random.default_rng(83).random((N, N)), 1.2))
    lo = np.clip((fbm(84, 4, 60) - .7) * 6, 0, 1)
    base = lerp(base, np.array([168, 170, 146]) / 255 * (.9 + .2 * fbm(85, 20, 300))[..., None], lg * .45)
    base = lerp(base, np.array([180, 142, 88]) / 255, lo * .28); h += lg * .06
    return base, norm01(h), normal_map(norm01(h), 14)

# ---------------------------------------------------------------- mangrove mud
def mud():
    base = ramp(fbm(91, 2, 40), [(0, (58, 50, 40)), (.5, (76, 66, 52)), (1, (96, 86, 68))])
    base *= 1 + (fbm(92, 10, 200) - .5)[..., None] * .16
    h = fbm(93, 3, 50) * .5
    pud = np.clip((fbm(94, 2, 16) - .6) * 5, 0, 1)                          # standing water: dark, flat, a grey sky in it
    base = lerp(base, np.array([70, 72, 70]) / 255, pud * .55); h = h * (1 - pud) + pud * .05
    img = (np.clip(base, 0, 1) * 255).astype(np.uint8).copy(); hh = (np.clip(h, 0, 1) * 255).astype(np.uint8).copy()
    r = np.random.default_rng(95)
    for _ in range(160):   # crab holes, with a little rim of spoil
        x, y = r.random() * N, r.random() * N; s = 1.5 + r.random() * 2
        if pud[int(y), int(x)] > .3: continue
        def dr(px, py): cv2.circle(img, (int(px), int(py)), int(s * 2), (96, 84, 66), -1, cv2.LINE_AA); cv2.circle(img, (int(px), int(py)), int(s), (20, 16, 12), -1, cv2.LINE_AA); cv2.circle(hh, (int(px), int(py)), int(s * 2), 180, -1, cv2.LINE_AA); cv2.circle(hh, (int(px), int(py)), int(s), 10, -1, cv2.LINE_AA)
        wrapdraw(dr, x, y, 12)
    leaves(img, hh, r, 700, [(96, 74, 40), (120, 92, 46), (70, 60, 36), (84, 92, 44), (140, 110, 60)], 6, 14)
    twigs(img, hh, r, 160, (54, 42, 30))
    col = img / 255.0; h = hh / 255.0; col *= 1 + (blurw(np.random.default_rng(96).random((N, N)), .6) - .5)[..., None] * .1
    return col, h, normal_map(blurw(h, .7), 8)

def leaves(img, hh, r, n, pal, s0, s1):
    for _ in range(n):
        x, y = r.random() * N, r.random() * N; L = s0 + r.random() * (s1 - s0); a = r.random() * 180
        c = tuple(int(v * (.75 + r.random() * .4)) for v in pal[r.integers(len(pal))]); hv = int(150 + r.random() * 90)
        def dr(px, py):
            cv2.ellipse(img, (int(px), int(py)), (int(L), int(L * .38)), a, 0, 360, c, -1, cv2.LINE_AA)
            ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
            cv2.line(img, (int(px - ca * L), int(py - sa * L)), (int(px + ca * L), int(py + sa * L)), tuple(int(v * .7) for v in c), 1, cv2.LINE_AA)
            cv2.ellipse(hh, (int(px), int(py)), (int(L), int(L * .38)), a, 0, 360, hv, -1, cv2.LINE_AA)
        wrapdraw(dr, x, y, L + 2)

def twigs(img, hh, r, n, col):
    for _ in range(n):
        x, y = r.random() * N, r.random() * N; L = 20 + r.random() * 60; a = r.random() * 6.283; c = tuple(int(v * (.8 + r.random() * .5)) for v in col)
        def dr(px, py):
            ex, ey = px + math.cos(a) * L, py + math.sin(a) * L; mx, my = (px + ex) / 2 + (r.random() - .5) * 8, (py + ey) / 2 + (r.random() - .5) * 8
            for im, cc in ((img, c), (hh, 200)): cv2.polylines(im, [np.array([[px, py], [mx, my], [ex, ey]], np.int32)], False, cc, 2, cv2.LINE_AA)
        wrapdraw(dr, x, y, L + 4)

# ---------------------------------------------------------------- jungle floor
def litter():
    base = soil(101, .94) * .9 * np.array([.98, 1.04, .96]); h = fbm(102, 4, 80) * .3
    img = (np.clip(base, 0, 1) * 255).astype(np.uint8).copy(); hh = (np.clip(h, 0, 1) * 255).astype(np.uint8).copy()
    r = np.random.default_rng(103)
    leaves(img, hh, r, 2200, [(96, 78, 46), (114, 90, 54), (82, 66, 40), (124, 104, 64), (78, 86, 44), (62, 58, 36), (134, 116, 74), (70, 92, 42)], 6, 17)
    leaves(img, hh, r, 2400, [(80, 62, 38), (98, 76, 46), (62, 60, 36), (70, 54, 34)], 4, 9)
    twigs(img, hh, r, 120, (64, 48, 32))
    for _ in range(50):   # seedlings and small herbs: tight green stars
        x, y = r.random() * N, r.random() * N; c = (62 + int(r.random() * 30), 80 + int(r.random() * 26), 40)
        def dr(px, py):
            for k in range(5):
                a = k * 1.256 + r.random() * .5; L = 8 + r.random() * 10
                cv2.ellipse(img, (int(px + math.cos(a) * L * .6), int(py + math.sin(a) * L * .6)), (int(L * .6), int(L * .22)), math.degrees(a), 0, 360, c, -1, cv2.LINE_AA)
                cv2.ellipse(hh, (int(px + math.cos(a) * L * .6), int(py + math.sin(a) * L * .6)), (int(L * .6), int(L * .22)), math.degrees(a), 0, 360, 250, -1, cv2.LINE_AA)
        wrapdraw(dr, x, y, 24)
    col = img / 255.0; h = hh / 255.0
    ao = blurw(h, 4); col *= (.8 + .3 * np.clip(h - ao + .5, 0, 1))[..., None]
    return col, h, normal_map(blurw(h, .7), 8)

# ---------------------------------------------------------------- macro variation (512 px, tiled over ~600 m)
def macro():
    n = 512
    a = fnoise(201, 2.2, 1, 40, n); b = fnoise(202, 2.0, 2, 60, n); c = fnoise(203, 1.8, 3, 120, n)
    Image.fromarray((np.stack([a, b, c], -1) * 255 + .5).astype(np.uint8), 'RGB').save(os.path.join(OUT, 'ground_macro.webp'), quality=85, method=6)

if __name__ == '__main__':
    which = os.environ.get('ONLY', '').split(',') if os.environ.get('ONLY') else None
    for name, fn in [('sand', sand), ('wet', wet), ('grass', grass), ('earth', earth), ('rock', rock), ('mud', mud), ('litter', litter)]:
        if which and name not in which: continue
        save(name, *fn())
    if not which or 'macro' in which: macro()
    tot = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.startswith('ground_'))
    print('total', round(tot / 1e6, 2), 'MB')
