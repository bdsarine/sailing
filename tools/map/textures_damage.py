#!/usr/bin/env python3
"""The marks round shot leaves ashore (src/land/kit/scars.ts): one sheet of sixteen pictures with their own transparency.

  python3 tools/map/textures_damage.py     -> public/textures/land/town_damage.webp (and _lo for phones)

Row 1: plaster knocked off a wall down to the rubble behind it, cracks running from it. Row 2: dressed stone, spalled pale, with chips out of the
joints and dust run down below. Row 3: turned earth (two), sand (two). Row 4: a furrow in earth, torn cobbles (two), small shot's pocks.
The bared masonry is the town's own (town_rubble.webp), so that it meets the broken edges the wall gets in 3D (kit/ruin.ts)."""
import os
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); LAND = os.path.join(HERE, '../../public/textures/land')
C = 256; SS = 2; N = C * SS   # a picture's size, and how much larger it is painted
rng = np.random.default_rng(1719)
Y, X = np.mgrid[0:N, 0:N].astype(np.float32); X = (X + .5) / N * 2 - 1; Y = (Y + .5) / N * 2 - 1   # -1..1, y down

def noise(f, seed, oct=5, gain=.55):
    """Smooth noise, -1..1, f lumps across, with oct finer ones on top."""
    r = np.random.default_rng(seed); out = np.zeros((N, N), np.float32); a = 1; tot = 0
    for _ in range(oct):
        g = r.uniform(-1, 1, (int(f) + 3, int(f) + 3)).astype(np.float32); big = N + 2 * N // (int(f) + 1); o = N // (int(f) + 1)
        out += a * np.asarray(Image.fromarray(g).resize((big, big), Image.BICUBIC))[o:, o:][:N, :N]; tot += a; a *= gain; f *= 2
    return out / tot * 1.6
def st(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def tile(name, span, seed):
    """A stretch of one of the town's own textures, span tiles across, as N x N colours 0..1."""
    im = Image.open(f'{LAND}/{name}.webp').convert('RGB'); w = im.width; r = np.random.default_rng(seed); a = np.asarray(im, np.float32) / 255
    u = (np.arange(N) / N * span * w + r.integers(w)).astype(int) % w; v = (np.arange(N) / N * span * w + r.integers(w)).astype(int) % w
    return a[np.ix_(v, u)]
def gauss(a, s):
    k = np.exp(-.5 * (np.arange(-int(3 * s) - 1, int(3 * s) + 2) / s) ** 2); k /= k.sum(); p = len(k) // 2
    b = np.pad(a, ((p, p), (p, p)), mode='edge'); b = np.apply_along_axis(lambda m: np.convolve(m, k, 'valid'), 0, b); return np.apply_along_axis(lambda m: np.convolve(m, k, 'valid'), 1, b)
def over(img, col, a):
    """Lay colour col (N x N x 3 or one colour) with cover a on img (premultiplied RGBA)."""
    a = np.clip(a, 0, 1)[..., None]; col = np.broadcast_to(np.asarray(col, np.float32), (N, N, 3)); img[..., :3] = col * a + img[..., :3] * (1 - a); img[..., 3:] = a + img[..., 3:] * (1 - a)
def cracks(n, seed, r0, r1, wide=1.4, level=False):
    """n cracks wandering out from the middle: how strongly each point is cut."""
    r = np.random.default_rng(seed); im = np.zeros((N, N), np.float32); todo = [(r.uniform(0, 6.283), r0 * r.uniform(.6, 1), r1 * r.uniform(.6, 1.1), wide) for _ in range(n)]; born = n
    while todo:
        a, d, end, w = todo.pop(); x, y = np.cos(a) * d, np.sin(a) * d; way = a
        while np.hypot(x, y) < end and abs(x) < .98 and abs(y) < .98 and w > .3:
            way += r.normal(0, .28) + .06 * np.sin(a - way)
            if level and r.random() < .3: way = round(way / 1.5708) * 1.5708 + r.normal(0, .1)   # (dressed stone parts along its joints)
            for _ in range(5):
                x += np.cos(way) * .006; y += np.sin(way) * .006; i, j = int((y + 1) / 2 * N), int((x + 1) / 2 * N); q = int(np.ceil(w)); p = im[max(0, i - q):i + q + 1, max(0, j - q):j + q + 1]; np.maximum(p, min(1, w * .7), out=p)
            w *= .985
            if r.random() < .04 and born < n * 2: born += 1; todo.append((np.arctan2(y, x) + r.uniform(-.12, .12), np.hypot(x, y), end * .9, w * .6))
    return gauss(im, .55 * SS)

def plaster(k):
    s = 100 + k * 17; img = np.zeros((N, N, 4), np.float32); a = np.arctan2(Y, X); r = np.hypot(X * (1 + .15 * np.sin(k * 2.1)), Y * (1 - .12 * np.sin(k * 1.3)))
    f = r + .17 * noise(3, s) + .1 * noise(9, s + 1) + .05 * noise(26, s + 2) + .06 * np.sin(a * 3 + k * 2); edge = .5 + .05 * np.sin(k * 5)
    bare = st(edge + .012, edge - .012, f)
    # a few more flakes off by themselves, where cracks met
    g = noise(5, s + 3) + .5 * noise(14, s + 4); bare = np.maximum(bare, st(.52, .56, g) * st(.86, .6, r))
    wall = tile('town_rubble', 2.9 / 2.5, s + 5); wall = np.clip((wall * .7 + wall.mean(-1, keepdims=True) * .3) * np.array([1.16, 1.07, .94]) * (1 + .2 * noise(12, s + 6)[..., None]) + .03, 0, .9)
    over(img, [.86, .83, .77], .34 * st(.92, .4, r + .2 * noise(6, s + 7)))   # plaster dust smeared on the plaster round about
    over(img, [.2, .17, .14], cracks(7, s + 8, .4, .93, 1.1) * .62 * st(1, .8, r))
    # the coat's own thickness: a pale broken edge, and its shadow on the stones under it
    over(img, [.93, .9, .83], np.clip((gauss(bare, 1.1 * SS) - bare) * 2.2, 0, .85))
    over(img, wall, bare); up = np.roll(bare, (int(1.6 * SS), int(1.2 * SS)), (0, 1)); over(img, [.1, .08, .06], bare * np.clip(1 - gauss(up, SS), 0, 1) * .62)
    over(img, [.8, .76, .68], bare * .22 * st(.1, .6, noise(18, s + 9)))
    # the ball's hole itself, until the wall behind is opened in earnest
    h = r + .07 * noise(7, s + 10) + .03 * noise(20, s + 11); over(img, wall * .5, st(.235, .2, h)); over(img, [.045, .038, .032], st(.185, .155, h)); return img
def stone(k):
    s = 300 + k * 23; img = np.zeros((N, N, 4), np.float32); a = np.arctan2(Y, X); r = np.hypot(X, Y * 1.06); f = r + .13 * noise(3, s) + .1 * noise(8, s + 1) + .05 * noise(22, s + 2) + .05 * np.sin(a * 5 + k)
    # dust run down the wall below it
    over(img, [.78, .74, .66], st(.5, 0, np.abs(X + .06 * noise(3, s + 3)) - .1) * st(-.1, .2, Y) * st(1, .5, Y) * (.6 + .5 * noise(10, s + 4)) * .3)
    over(img, [.8, .76, .68], .5 * st(.72, .42, f)); over(img, [.16, .14, .12], cracks(8, s + 5, .3, .85, 1.2, True) * .6 * st(1, .75, r))
    # the spall: broken in flat faces, each catching the light its own way; darkest at the heart of it
    core = tile('town_rubble', 1, s + 6); core = core * .45 + core.mean(-1, keepdims=True) * .55; g = np.floor((noise(6, s + 7) + 1) * 4) / 4 + np.floor((noise(11, s + 8) + 1) * 3) / 6
    face = np.clip(core * (.74 + .24 * g[..., None]) * np.array([1.03, .97, .87]), 0, .86); bite = st(.47, .445, f); up = np.roll(bite, (int(2 * SS), int(1.4 * SS)), (0, 1))
    over(img, face * 1.12, bite); over(img, [.09, .075, .06], bite * np.clip(1 - gauss(up, 1.6 * SS), 0, 1) * .6); over(img, face * .55, st(.3, .24, f)); over(img, [.13, .11, .09], st(.17, .11, f) * .75)
    for q in range(26):   # chips out of the stones round about
        x, y = rng.normal(0, .42, 2); d = np.hypot((X - x) * rng.uniform(.8, 1.4), Y - y) + .02 * noise(24, s + 30 + q % 3); w = rng.uniform(.012, .05); over(img, [.84, .79, .7], st(w, w * .6, d) * .75); over(img, [.2, .17, .14], st(w * .6, w * .3, d) * .5)
    return img
def ground(k, kind):
    s = 500 + k * 31; img = np.zeros((N, N, 4), np.float32); a = np.arctan2(Y, X); r = np.hypot(X, Y); dark, mid, pale = {'earth': ([.13, .1, .07], [.27, .2, .135], [.4, .31, .21]), 'sand': ([.42, .34, .24], [.68, .58, .43], [.88, .79, .62])}[kind]
    # what was thrown: rays and clods, more of them the way it flew (up the picture)
    ray = .5 + .3 * np.sin(a * 9 + 3 * noise(2, s) + k) + .4 * noise(8, s + 1); far = r - .22 * ray - .16 * np.clip(-Y, 0, 1); cast = st(.62, .3, far + .16 * noise(16, s + 2)); clod = st(.12, .3, noise(34, s + 3, 3) - .9 * (r - .45))
    over(img, mid, cast * .62); over(img, pale if kind == 'sand' else mid, clod * st(1, .7, r) * .75); over(img, dark, st(.3, .5, noise(40, s + 4, 2)) * cast * .5)
    rim = r + .08 * noise(5, s + 5) + .04 * noise(16, s + 6); over(img, np.asarray(pale) * (.8 + .3 * noise(20, s + 7)[..., None]), st(.44, .36, rim) * .95); over(img, np.asarray(dark) * (1 + .35 * noise(18, s + 8)[..., None]), st(.31, .22, rim) * (.96 if kind == 'earth' else .8))
    over(img, mid, st(.31, .2, rim) * st(-.05, .25, Y + .1 * noise(8, s + 9)) * .5); return img
def furrow():
    s = 700; img = np.zeros((N, N, 4), np.float32); x = X + .05 * noise(2, s); w = .1 * np.sqrt(np.clip(1 - (Y / .92) ** 2, 0, 1)) * (1 + .3 * noise(4, s + 1)); d = np.abs(x) - w + .03 * noise(14, s + 2)
    over(img, [.3, .225, .15], st(.16, .02, d + .05 * noise(20, s + 3)) * st(.99, .8, np.abs(Y)) * .9); over(img, [.42, .33, .22], st(.05, .02, d) * st(-.02, .02, d) * .8); over(img, np.array([.19, .15, .1]) * (1 + .5 * noise(16, s + 5)[..., None]), st(.015, -.03, d + .03 * noise(12, s + 6)) * .85); over(img, [.3, .23, .15], st(.2, .42, noise(36, s + 4, 3)) * st(.4, .1, np.abs(X)) * st(.98, .8, np.abs(Y)) * .7); return img
def cobble(k):
    s = 800 + k * 41; img = ground(6 + k, 'earth') * .8; mean = tile('town_cobble', .6, s).mean((0, 1)); r2 = np.random.default_rng(s)
    for q in range(64):   # setts turned out of their bed
        a, d = r2.uniform(0, 6.283), .3 + abs(r2.normal(0, .26)); x, y, t, w, h = np.cos(a) * d, np.sin(a) * d - .05, r2.uniform(0, 3.1), r2.uniform(.03, .062), r2.uniform(.024, .042); u = (X - x) * np.cos(t) + (Y - y) * np.sin(t); v = -(X - x) * np.sin(t) + (Y - y) * np.cos(t)
        box = lambda p, q: (np.abs(p / w) ** 3 + np.abs(q / h) ** 3) ** (1 / 3); over(img, [.05, .04, .03], st(1.3, .8, box(u - .012, v - .016)) * .6 * (d < .93)); over(img, np.clip(mean * r2.uniform(.7, 1.2) * (1.04 - .35 * v[..., None] / h), 0, 1), st(1.02, .9, box(u, v)) * (d < .93))
    return img
def pock():
    s = 900; img = np.zeros((N, N, 4), np.float32)
    for q in range(4): x, y = rng.uniform(-.55, .55, 2); d = np.hypot(X - x, Y - y) + .05 * noise(9, s + q); over(img, [.8, .75, .66], st(.26, .1, d) * .7); over(img, [.32, .27, .21], st(.12, .07, d) * .9)
    return img
cells = [plaster(k) for k in range(4)] + [stone(k) for k in range(4)] + [ground(0, 'earth'), ground(1, 'earth'), ground(2, 'sand'), ground(3, 'sand'), furrow(), cobble(0), cobble(1), pock()]
edge = st(1, .93, np.maximum(np.abs(X), np.abs(Y)))[..., None]; S = np.zeros((4 * C, 4 * C, 4), np.float32)
for i, c in enumerate(cells): S[i // 4 * C:(i // 4 + 1) * C, i % 4 * C:(i % 4 + 1) * C] = (c * edge).reshape(C, SS, C, SS, 4).mean((1, 3))
# colours carried out past the edges of what is painted, so that no dark fringe shows when it is drawn small
A = S[..., 3:]; acc, w = S[..., :3].copy(), A.copy()
for r in (1, 2, 4, 8, 16):
    b = np.stack([gauss(acc[..., i], r) for i in range(3)], -1); bw = gauss(w[..., 0], r)[..., None]; k = np.clip(1 - w * 40, 0, 1) * (bw > 1e-6); acc = acc * (1 - k) + b / np.maximum(bw, 1e-6) * .02 * k; w = w * (1 - k) + .02 * k
rgb = np.where(A > .02, S[..., :3] / np.maximum(A, 1e-4), acc / np.maximum(w, 1e-6)); im = Image.fromarray((np.clip(np.concatenate([rgb, A], -1), 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
im.save(f'{LAND}/town_damage.webp', quality=86, alpha_quality=90, method=6, exact=True); im.resize((2 * C, 2 * C), Image.LANCZOS).save(f'{LAND}/town_damage_lo.webp', quality=84, alpha_quality=88, method=6, exact=True)
print([(f, os.path.getsize(f'{LAND}/{f}') // 1024) for f in ('town_damage.webp', 'town_damage_lo.webp')])
