#!/usr/bin/env python3
"""The town's textures (kit/materials.ts): colour + normal maps, seamless (periodic FFT noise and periodic Voronoi cells),
written to public/textures/land/town_*.webp.   python3 tools/map/textures_town.py [name ...]

  plaster  1024  a whole wall, 6 m across, foot (v = 0, image bottom) to eaves (v = 1): lime plaster, near white so the
                 houses' vertex colours tint it, mottled and sun-faded, patches fallen off to show the rubble behind,
                 rising damp and splashed dirt at the foot, rain streaks hanging from the eaves
  tiles    1024  2.4 m of barrel-tile roof: caps and channels in uneven courses, odd tiles darker or paler, moss and
                 lichen, dirt in the channels (in its own colour: the roof's vertex colour is near white)
  ashlar   1024  3 m of coursed coral-stone ashlar: courses of different heights, pitted blocks, lime in the joints
  rubble    512  2.5 m of rubble stone laid in lime mortar
  planks    512  2 m of weathered boards (grey-brown, tinted by vertex colour)
  cobble    512  3 m of rounded setts in sandy joints
  thatch    512  1.5 m of palm thatch in hanging courses
Normal maps: +x right, +y up the image (v), height from `h` arrays in metres scaled by `k`."""
import os, sys
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from scipy import ndimage as ndi

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'public', 'textures', 'land')
R = np.random.default_rng


def fnoise(N, M=None, beta=2.0, seed=0, lo=1.0, ax=1.0, ay=1.0):
    """Periodic fractal noise, zero mean and unit deviation; ax/ay stretch it (ax > 1: finer across x)."""
    M = M or N; r = R(seed)
    ky = np.fft.fftfreq(M)[:, None] * M; kx = np.fft.fftfreq(N)[None, :] * N
    k = np.sqrt((kx * ax) ** 2 + (ky * ay) ** 2); k[0, 0] = 1
    amp = k ** (-beta / 2); amp[k < lo] = 0; amp[0, 0] = 0
    f = np.real(np.fft.ifft2(amp * (r.normal(size=(M, N)) + 1j * r.normal(size=(M, N)))))
    return (f - f.mean()) / (f.std() + 1e-9)


def cells(N, M, pts, sx=1.0, sy=1.0):
    """Periodic Voronoi: distance to nearest and second nearest site (pixels) and the nearest site's index."""
    P = np.mod(pts, [N, M]) * [sx, sy]
    tree = cKDTree(P, boxsize=[N * sx, M * sy])
    yy, xx = np.mgrid[0:M, 0:N]
    q = np.stack([(xx.ravel() + .5) * sx, (yy.ravel() + .5) * sy], 1)
    d, i = tree.query(q, k=2)
    return d[:, 0].reshape(M, N), d[:, 1].reshape(M, N), i[:, 0].reshape(M, N)


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def blur(a, s): return ndi.gaussian_filter(a, s, mode='wrap')


def save(name, col, h, k, q=76):
    os.makedirs(OUT, exist_ok=True)
    c = np.clip(col, 0, 1)
    Image.fromarray((c * 255 + .5).astype(np.uint8), 'RGB').save(os.path.join(OUT, f'town_{name}.webp'), quality=q, method=6)
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    nx, ny, nz = -dx * k, dy * k, np.ones_like(h); L = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / L, ny / L, nz / L], -1) * .5 + .5
    im = Image.fromarray((n * 255 + .5).astype(np.uint8), 'RGB')
    if im.width > 512: im = im.resize((512, 512), Image.LANCZOS)   # the normals at half size: their detail is coarse
    im.save(os.path.join(OUT, f'town_{name}_n.webp'), quality=80, method=6)
    print('wrote', name, c.shape)


def rgb(*c): return np.array(c, dtype=np.float32)


def mix(a, b, t): t = t[..., None] if np.ndim(t) == 2 else t; return a * (1 - t) + b * t


def rubble_field(N, M, cell_px, seed, mortar=(.78, .75, .68)):
    """Irregular stones in mortar: colour and height (0 mortar .. 1 stone top)."""
    r = R(seed); n = int(N * M / cell_px ** 2)
    pts = r.random((n, 2)) * [N, M]
    w1 = fnoise(N, M, 3.2, seed + 1, 2) * cell_px * .22 + fnoise(N, M, 2.4, seed + 5, 8) * cell_px * .04; w2 = fnoise(N, M, 3.2, seed + 2, 2) * cell_px * .22 + fnoise(N, M, 2.4, seed + 6, 8) * cell_px * .04
    yy, xx = np.mgrid[0:M, 0:N]
    d1, d2, idx = cells(N, M, pts, 1, 1.3)
    # warp: sample cells at displaced coords (approximate by re-querying with warped grid)
    P = np.mod(pts, [N, M]) * [1, 1.3]; tree = cKDTree(P, boxsize=[N, M * 1.3])
    q = np.stack([np.mod(xx + w1, N).ravel(), np.mod((yy + w2) * 1.3, M * 1.3).ravel()], 1)
    d, i = tree.query(q, k=2); d1 = d[:, 0].reshape(M, N); d2 = d[:, 1].reshape(M, N); idx = i[:, 0].reshape(M, N)
    e = d2 - d1
    stone = sm(cell_px * .06, cell_px * .13, e)
    dome = sm(0, cell_px * .35, e) ** .7
    tone = r.random(n)[idx]; hue = r.random(n)[idx]
    grain = fnoise(N, M, 1.6, seed + 3, 8)
    pal = [rgb(.62, .58, .5), rgb(.7, .64, .52), rgb(.55, .53, .5), rgb(.74, .66, .54), rgb(.6, .52, .44)]
    sc = np.zeros((M, N, 3), np.float32)
    for k, p in enumerate(pal): sc += ((np.floor(hue * len(pal)) == k)[..., None]) * p
    sc *= (.78 + .34 * tone)[..., None] * (1 + .05 * grain)[..., None] * (.8 + .25 * dome)[..., None]
    mc = rgb(*mortar) * (1 + .05 * fnoise(N, M, 1.5, seed + 4, 4))[..., None]
    col = mix(mc, sc, stone)
    h = stone * (.4 + .6 * dome) + .04 * grain * stone
    return col, h


def plaster(N=1024):
    M = N; yy, xx = np.mgrid[0:M, 0:N]; v = 1 - (yy + .5) / M   # v: 0 at the wall's foot (image bottom), 1 at the eaves
    big = fnoise(N, M, 3.0, 10, 1); mid = fnoise(N, M, 2.6, 11, 3); fine = fnoise(N, M, 1.6, 12, 30)
    trow = fnoise(N, M, 2.4, 13, 2, ax=.35, ay=1.6)   # trowel sweeps, long across
    # where the plaster has fallen: big blotches, more of them low on the wall, ragged edges
    lossN = fnoise(N, M, 3.0, 14, 1) + .3 * fnoise(N, M, 2.0, 15, 10)
    lossT = 1.85 - .7 * sm(.35, 1, 1 - v) - .2 * sm(.88, 1, v)
    loss = sm(lossT - .03, lossT + .03, lossN)
    rim = sm(lossT - .18, lossT - .02, lossN) * (1 - loss)   # the broken edge, a little proud and lighter
    stoneC, stoneH = rubble_field(N, M, 44, 20, (.66, .62, .55))
    # the plaster itself: near white lime with a faint warm cast, mottled, sun-faded higher up
    base = rgb(.96, .945, .91)
    col = base * (1 + .015 * big + .012 * mid + .012 * fine + .012 * trow)[..., None]
    col = col * (1 + .04 * sm(.3, 1, v))[..., None]
    # old limewash coats showing through: a slightly greyer, cooler layer in patches
    coat = sm(.6, 1.1, fnoise(N, M, 2.4, 16, 3))
    col = mix(col, col * rgb(.95, .955, .96), coat * .6)
    col = mix(col, rgb(.98, .97, .94), rim * .6)
    col = mix(col, stoneC * .92, loss)
    # rising damp: a darker, greenish-grey tide mark with a ragged top, splashed dirt at the very foot
    tide = .13 + .04 * fnoise(N, 8, 3.0, 17, 1, ay=50)[0][None, :] + .015 * blur(mid, 3)
    damp = 1 - sm(tide - .05, tide + .02, v)
    edge = np.exp(-((v - tide) / .012) ** 2) * .5
    splash = (1 - sm(0, .06, v)) * (.6 + .4 * sm(-.2, .8, fine))
    col = col * (1 - .22 * damp - .12 * edge)[..., None] * mix(np.ones(3, np.float32), rgb(.95, .94, .9), damp)
    col = mix(col, rgb(.52, .46, .38), splash * .5)
    # rain streaks from the eaves: thin dark runs of varied length, wider and fainter near the top
    sx = fnoise(N, 8, 1.2, 18, 2, ay=50)[0]
    runs = sm(.6, 1.6, sx)[None, :] * sm(.45 + .3 * (fnoise(N, 8, 1.4, 19, 2, ay=50)[0][None, :] * .5 + .5), 1, v)
    runs = blur(runs, (1.5, 2.5))
    col = col * (1 - .16 * runs)[..., None] * mix(np.ones(3, np.float32), rgb(.96, .95, .92), runs)
    sooty = sm(.93, 1, v) * .12   # the shade and grime right under the eaves
    col = col * (1 - sooty)[..., None]
    h = .003 * mid + .0015 * fine + .002 * trow
    h = h * (1 - loss) + (stoneH * .02 - .018) * loss + rim * .006
    save('plaster', col, h, 260)


def tiles(N=1024):
    """Barrel tiles: 12 columns (caps and channels alternating) and 5 courses across 2.4 m; tiles run down the image."""
    M = N; r = R(30); yy, xx = np.mgrid[0:M, 0:N]
    C, K = 12, 5; cw = N / C; ch = M / K
    wob = fnoise(N, M, 3.2, 31, 1) * cw * .06
    x = xx + wob; col_i = np.floor(x / cw).astype(int) % C; fx = (x / cw) % 1     # across a column 0..1
    cap = (col_i % 2 == 0)
    # each column's courses are a little out of step with its neighbours'
    off = r.random(C) * .35
    y = yy / ch + off[col_i] + fnoise(N, M, 3.2, 32, 1) * .05
    row_i = np.floor(y).astype(int) % K; fy = y % 1      # down a tile 0 (its top, under the one above) .. 1 (its lower end)
    tid = (col_i * 7 + row_i * 13) % 997
    T = r.random(1000)
    prof = np.sin(np.pi * np.clip(fx, 0, 1))
    # caps: convex, overlapping the channels; channels: concave
    capw = .62 + .08 * T[tid]   # how much of the column the cap covers
    capf = np.clip((fx - (1 - capw) / 2) / capw, 0, 1)
    hcap = np.sin(np.pi * capf) * (np.abs(fx - .5) < capw / 2) * .07 + .03
    hch = -.03 * np.sin(np.pi * fx) + .0
    h = np.where(cap, hcap, hch)
    # the lap: each tile rises toward its lower end and drops to the next one's top
    lap = fy ** 1.5 * .02
    h = h + lap
    gap = sm(.0, .06, fy)
    # colour: terracotta, each tile its own fire (orange, red, buff, now and then a dark replacement)
    pal = [rgb(.76, .4, .25), rgb(.7, .34, .21), rgb(.8, .5, .32), rgb(.66, .38, .26), rgb(.82, .58, .4), rgb(.52, .3, .22)]
    pw = np.array([.25, .22, .18, .17, .1, .08]); pk = np.searchsorted(np.cumsum(pw), T[(tid * 3 + 1) % 997] * pw.sum())
    base = np.zeros((M, N, 3), np.float32)
    for k, p in enumerate(pal): base += (pk == k)[..., None] * p
    grain = fnoise(N, M, 1.8, 33, 20); blot = fnoise(N, M, 2.6, 34, 4)
    col = base * (1 + .06 * grain + .07 * blot)[..., None]
    shade = np.where(cap, .84 + .2 * np.sin(np.pi * capf), .7 + .2 * np.sin(np.pi * fx))
    col = col * (shade * (.72 + .28 * gap))[..., None]
    # dirt and leaf litter down the channels, lime mortar bedding the lower ends of the caps (a few)
    dirt = (~cap) * sm(.3, .9, fnoise(N, M, 2.0, 35, 3) * .5 + .5) * (1 - prof * .5)
    col = mix(col, rgb(.32, .26, .2), dirt * .45)
    # moss and lichen: green-black moss in the channels and laps, pale grey-green lichen spots on the caps
    mossN = fnoise(N, M, 2.2, 36, 2) + .5 * fnoise(N, M, 1.4, 37, 12)
    moss = sm(.9, 1.6, mossN) * np.where(cap, .35 + .65 * (1 - gap), 1.0)
    col = mix(col, rgb(.3, .34, .18) * (1 + .2 * grain)[..., None], moss * .8)
    lich = sm(1.6, 2.4, fnoise(N, M, 1.2, 38, 30) + .6 * fnoise(N, M, 2, 39, 3)) * cap
    col = mix(col, rgb(.72, .72, .6), lich * .6)
    h = h + .0015 * grain + moss * .005
    save('tiles', col, h, 160)


def ashlar(N=1024):
    """Coursed ashlar of coral stone, 3 m: courses .35-.6 m tall, blocks .5-1.3 m long, pitted, joints in lime."""
    M = N; r = R(40); px = N / 3.0
    hs = []; tot = 0
    while True:
        hh = r.choice([.36, .42, .48, .55, .6]); hs.append(hh); tot += hh
        if tot > 3.0: break
    hs = np.array(hs) * 3.0 / tot; ys = np.concatenate([[0], np.cumsum(hs)]) * px
    col = np.zeros((M, N, 3), np.float32); h = np.zeros((M, N), np.float32)
    yy, xx = np.mgrid[0:M, 0:N]
    blk = np.zeros((M, N), np.int32); fxl = np.zeros((M, N)); fyl = np.zeros((M, N)); bw = np.ones((M, N)); bh = np.ones((M, N))
    nb = 0
    for k in range(len(hs)):
        y0, y1 = ys[k], ys[k + 1]; rowm = (yy >= y0) & (yy < y1)
        xs = [r.random() * px];
        while xs[-1] - xs[0] < N:
            xs.append(xs[-1] + (.5 + r.random() * .8) * px)
        xs = np.array(xs); xs = xs[0] + (xs - xs[0]) * N / (xs[-2] - xs[0]) if len(xs) > 2 else xs
        for j in range(len(xs) - 1):
            a, b = xs[j], xs[j + 1]
            xw = np.mod(xx - a, N); m = rowm & (xw < b - a)
            blk[m] = nb; fxl[m] = xw[m]; fyl[m] = yy[m] - y0; bw[m] = b - a; bh[m] = y1 - y0; nb += 1
    T = r.random(nb + 1); T2 = r.random(nb + 1)
    jw = 4.5   # joint, pixels
    ex = np.minimum(fxl, bw - fxl); ey = np.minimum(fyl, bh - fyl); e = np.minimum(ex, ey)
    face = sm(jw * .5, jw * 1.6, e)
    bevel = sm(jw * .5, jw * 4, e)
    grain = fnoise(N, M, 1.7, 41, 20); blot = fnoise(N, M, 2.6, 42, 3)
    # coral stone: pits and fossil holes
    pits = .7 * sm(2.2, 3.0, fnoise(N, M, 1.0, 43, 60)) + .6 * sm(2.2, 3, fnoise(N, M, 1.4, 44, 25))
    pal = [rgb(.8, .74, .62), rgb(.74, .69, .6), rgb(.84, .78, .64), rgb(.7, .66, .58), rgb(.78, .7, .56)]
    base = np.zeros((M, N, 3), np.float32); pk = np.floor(T[blk] * len(pal)).astype(int)
    for k, p in enumerate(pal): base += (pk == k)[..., None] * p
    sc = base * (.9 + .16 * T2[blk])[..., None] * (1 + .05 * grain + .07 * blot)[..., None]
    sc = sc * (1 - .35 * np.clip(pits, 0, 1))[..., None]
    # weather: dark streaks running down from the joints, lichen
    streak = sm(.8, 1.8, fnoise(N, M, 1.6, 45, 2, ax=6, ay=.25)) * .5
    lich = sm(1.4, 2.2, fnoise(N, M, 1.8, 46, 4) + .5 * fnoise(N, M, 1, 47, 30))
    sc = sc * (1 - .14 * streak)[..., None]
    sc = mix(sc, rgb(.42, .44, .36), lich * .35)
    mortar = rgb(.8, .77, .7) * (1 + .05 * grain)[..., None] * .9
    col = mix(mortar, sc, face)
    h = bevel * .02 + face * (.006 * blot + .002 * grain) - np.clip(pits, 0, 1) * .006
    save('ashlar', col, h, 220)


def rubble(N=512):
    col, h = rubble_field(N, N, 52, 50)
    lich = sm(1.3, 2.1, fnoise(N, N, 1.8, 51, 3) + .5 * fnoise(N, N, 1, 52, 20))
    col = mix(col, rgb(.4, .42, .34), lich * .3)
    save('rubble', col, h * .03, 240)


def planks(N=512):
    """Boards across the image (8 boards of 25 cm in 2 m), grain along x, butt joints, knots, nail heads, silvered."""
    M = N; r = R(60); yy, xx = np.mgrid[0:M, 0:N]; nb = 8; bwp = M / nb
    bi = np.floor(yy / bwp).astype(int); fy = (yy / bwp) % 1
    sh = r.random(nb) * N; ln = (.45 + r.random(nb) * .5) * N
    xb = np.mod(xx + sh[bi], N); seg = np.floor(xb / (N / 2)).astype(int); fx = (xb % (N / 2)) / (N / 2)
    bid = bi * 2 + seg; T = r.random(nb * 2 + 1)
    grain = fnoise(N, M, 1.4, 61, 4, ax=.06, ay=1.0)
    ring = np.sin((yy * .9 + grain * 14 + T[bid] * 40) * .55)
    fine = fnoise(N, M, 1.0, 62, 30, ax=.15, ay=1)
    gap = sm(0, .06, fy) * sm(0, .06, 1 - fy) * sm(0, .008, fx) * sm(0, .008, 1 - fx)
    base = (.7 + .16 * T[bid] + .07 * ring + .06 * fine + .05 * grain)
    weather = sm(-.5, 1.5, fnoise(N, M, 2.0, 63, 2))
    col = base[..., None] * mix(rgb(.86, .8, .72), rgb(.8, .8, .78), weather * .7)
    # knots
    for k in range(10):
        cx, cy = r.random() * N, (np.floor(r.random() * nb) + .5) * bwp
        d = np.hypot(np.mod(xx - cx + N / 2, N) - N / 2, (yy - cy) * 1.6)
        col = col * (1 - .35 * np.exp(-(d / 5) ** 2))[..., None]
    col = col * (.35 + .65 * gap)[..., None]
    h = gap * .01 + .002 * ring + .002 * fine
    save('planks', col, h, 300)


def cobble(N=512):
    """Rounded setts and river stones, about 22 cm, in sandy joints; 3 m."""
    M = N; r = R(70); n = int((3 / .22) ** 2)
    g = int(np.sqrt(n)); jx, jy = np.meshgrid(np.arange(g), np.arange(g))
    pts = np.stack([(jx.ravel() + .5 + (r.random(g * g) - .5) * .7) * N / g, (jy.ravel() + .5 + (r.random(g * g) - .5) * .7) * M / g], 1)
    d1, d2, idx = cells(N, M, pts, 1.0, 1.1)
    cp = N / g; e = d2 - d1
    stone = sm(cp * .05, cp * .14, e); dome = sm(0, cp * .4, e) ** .6
    T = r.random(g * g); grain = fnoise(N, M, 1.6, 71, 20); blot = fnoise(N, M, 2.0, 72, 3)
    tone = .6 + .3 * T[idx]
    col = (tone * (.7 + .38 * dome) * (1 + .05 * grain))[..., None] * mix(rgb(.95, .95, .95), rgb(1.02, .97, .9), (T[(idx * 7) % len(T)] > .6) * 1.0)
    sand = rgb(.62, .56, .46) * (1 + .08 * grain + .06 * blot)[..., None]
    col = mix(sand, col, stone)
    moss = sm(.8, 1.6, blot) * (1 - stone) * .5
    col = mix(col, rgb(.34, .36, .22), moss)
    h = stone * dome * .03 + .002 * grain
    save('cobble', col, h, 200)


def thatch(N=512):
    """Palm thatch: courses of hanging straw 25 cm deep, strands running down the image."""
    M = N; yy, xx = np.mgrid[0:M, 0:N]; K = 6; ch = M / K
    wob = fnoise(N, M, 2.4, 80, 2) * 4
    y = (yy + wob) / ch; fy = y % 1; ci = np.floor(y).astype(int)
    strands = fnoise(N, M, 1.2, 81, 20, ax=1.0, ay=.04)
    strands2 = fnoise(N, M, 1.4, 82, 8, ax=1.0, ay=.08)
    edge = 1 - sm(.85, 1, fy) * .55
    col = (.62 + .1 * strands + .06 * strands2)[..., None] * rgb(.92, .84, .64)
    col = col * (.55 + .45 * fy ** .5)[..., None] * edge[..., None]
    grey = sm(-.3, 1.3, fnoise(N, M, 2.2, 83, 2)); col = mix(col, col.mean(-1, keepdims=True) * rgb(.95, .93, .9), grey * .5)
    h = fy * .03 + .004 * strands
    save('thatch', col, h, 200)


ALL = dict(plaster=plaster, tiles=tiles, ashlar=ashlar, rubble=rubble, planks=planks, cobble=cobble, thatch=thatch)
if __name__ == '__main__':
    for k in (sys.argv[1:] or ALL): ALL[k]()
