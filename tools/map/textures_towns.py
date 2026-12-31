#!/usr/bin/env python3
"""Pictures for Tortuga, Nassau and Willemstad (kit/towns/materials.ts), seamless, written to public/textures/land/town_*.webp.
    python3 tools/map/textures_towns.py [name ...]

  is_wall    1024  two bands, 3.2 m across, each 1.6 m high: v 0 to .5 reeds and split stakes set upright and tied to
                   rails, v .5 to 1 lime daub on wattle, cracked, fallen off here and there
  is_thatch  1024  two bands, 4.8 m across, each 2.4 m high: v 0 to .5 palm leaf plaited in courses (Tortuga),
                   v .5 to 1 fans of palmetto laid like shingles (Nassau)
  nl_wall    1024  two bands, 4.8 m across, each 2.4 m high: v 0 to .5 small yellow IJssel brick (17 x 8 x 4 cm),
                   v .5 to 1 lime over coral rubble, washed many times
  nl_roof    1024  two bands, 4.8 m across, each 2.4 m high: Old Dutch pantiles, S-shaped, 24 cm wide; v .5 to 1
                   the same older, with lichen and a few smoked grey ones
The bands' v runs up the wall or the slope (kit/english/parts.ts STUFF). Colours are near what the thing is, a little
pale, because the geometry's own colours multiply them."""
import sys
import numpy as np
from textures_town import fnoise as fnoise_, sm, rgb, mix, R
from textures_english import two

W = lambda c, k: c * k[..., None]


def fnoise(N, M, beta, seed, lo=1.0, ax=1.0, ay=1.0): return fnoise_(N, M, beta, seed, lo, ax, ay * N / M)   # (the bands are twice as wide as high: round blots stay round)


def strands(N, M, courses, wide, seed, base, dry, slant=.0, rag=.30, k_h=.03):
    """Courses of leaf hanging down: each course a row of strands of random width, tone and length, over the one below."""
    ch = M / courses; c = np.zeros((M, N, 3), np.float32) + rgb(.36, .32, .24); h = np.zeros((M, N), np.float32)
    # y is image rows (down the slope). The bottom course is drawn first, each one above it over the last; one more at each end, the same as at the other, to join
    for q in range(-1, courses + 1)[::-1]:
        r = R(seed + q % courses)
        for lay in range(2):
            w = r.uniform(*wide, 2 * N); w = w[:np.searchsorted(np.cumsum(w), N) + 1]; w *= N / w.sum(); e = np.cumsum(w); L = np.concatenate([[0], e]); n = len(w)
            top = q * ch - ch * .25; ln = ch * (1.25 + .12 * lay) * (1 + rag * (r.random(n) - .72)); lean = (r.random(n) - .5) * slant + .06 * np.sin(np.arange(n) * .13 + q)
            tone = r.random(n); warm = r.random(n); y0 = int(np.floor(top)); rows = np.arange(y0, int(top + ch * 1.75)); f = (rows - top)[:, None]
            x = np.mod(np.arange(N)[None, :] + f * 0 + r.random() * 3, N); i = np.clip(np.searchsorted(e, x.ravel(), 'right').reshape(x.shape), 0, n - 1)
            sx = np.mod(x - f * lean[i], N); i = np.clip(np.searchsorted(e, sx.ravel(), 'right').reshape(x.shape), 0, n - 1)
            u = np.clip((sx - L[i]) / w[i], 0, 1); v = f / ln[i]; tip = np.clip((1 - v) * 5, 0, 1); inside = (v >= 0) & (v < 1) & (np.abs(u - .5) < .5 * np.clip(tip + .15, 0, 1))
            if lay: inside &= (r.random(n) < .55)[i]
            t = .74 + .34 * (tone[i] - .5); fold = 1 - .42 * np.abs(u - .45) ** 1.2 * 2 * .5; shade = (.52 + .48 * np.clip(v * 1.6, 0, 1)) * (1 - .10 * (v > .9))
            col = t[..., None] * mix(base, dry, warm[i] ** 1.5); col = col * (fold * shade)[..., None]
            ok = (rows >= 0) & (rows < M); ry = rows[ok]; m = inside[ok]; b = c[ry]; b[m] = col[ok][m]; c[ry] = b; hh = h[ry]; hh[m] = ((v * k_h) + .006 * fold)[ok][m]; h[ry] = hh
    return c, h


def palm(N, M):
    c, h = strands(N, M, 8, (3.2, 7.5), 101, rgb(.86, .76, .55), rgb(.70, .64, .54), slant=.5)
    age = sm(-.6, 1.4, fnoise(N, M, 2.2, 102, 2)); c = mix(c, W(rgb(.80, .77, .72) * np.ones((M, N, 1)), c.mean(-1) * 1.12), age * .55)
    dark = sm(1.0, 2.2, fnoise(N, M, 1.9, 103, 4)); c = W(c, 1 - .30 * dark); return c * 1.02, h


def fan(N, M):
    """Palmetto fans, stalk up, laid course over course: each a half round of pleats spread from the stalk."""
    c = np.zeros((M, N, 3), np.float32) + rgb(.25, .22, .17); h = np.zeros((M, N), np.float32); rows = 6; ch = M / rows
    for q in range(-1, rows + 1)[::-1]:
        n = 15; r = R(111 + q % rows)
        for a in r.permutation(n * 2):
            cx = (a / (n * 2) + r.uniform(-.02, .02)) * N; cy = q * ch - ch * (.42 + .2 * r.random()); rad = ch * r.uniform(1.25, 1.62); turn = r.uniform(-.34, .34); g = r.uniform(.72, 1.08); w = r.random()
            x0, x1, y0, y1 = int(cx - rad), int(cx + rad) + 1, int(cy), int(cy + rad) + 1; yy, xx = np.mgrid[y0:y1, x0:x1]; dx, dy = xx - cx, yy - cy; rr = np.hypot(dx, dy) / rad; th = np.arctan2(dx, dy) - turn
            P = 15; p = (th / 2.5 + .5) * P; fp = p % 1; ip = np.floor(p).astype(int); ln = .80 + .20 * r.random(P + 2)[np.clip(ip, 0, P + 1)]; taper = np.clip((ln - rr) * 4.5, 0, 1)
            inside = (np.abs(th) < 1.12) & (rr < ln) & (np.abs(fp - .5) < .5 * np.where(rr > .55, np.clip(taper + .1, 0, 1), 1))
            pleat = .70 + .42 * np.where(fp < .5, fp * 2, (1 - fp) * 1.25); col = mix(rgb(.74, .70, .60), rgb(.82, .72, .54), np.full(rr.shape, w ** 2.2)) * g
            col = col * (pleat * (.55 + .5 * np.clip(rr * 1.3, 0, 1)))[..., None]; m = inside & (yy >= 0) & (yy < M); Y, X = np.mod(yy, M), np.mod(xx, N); b = c[Y, X]; b[m] = col[m]; c[Y, X] = b; hh = h[Y, X]; hh[m] = (.02 * rr + .010 * pleat)[m]; h[Y, X] = hh
    age = sm(-.4, 1.6, fnoise(N, M, 2.2, 112, 2)); c = W(c, 1 - .16 * age); return c, h


def reeds(N, M):
    r = R(121); yy, xx = np.mgrid[0:M, 0:N]; w = r.uniform(6, 15, N); w = w[:np.searchsorted(np.cumsum(w), N) + 1]; w *= N / w.sum(); e = np.cumsum(w); L = np.concatenate([[0], e]); n = len(w)
    X = np.mod(xx + fnoise(N, M, 2.6, 122, 1, ax=.3, ay=1) * 1.6, N); i = np.clip(np.searchsorted(e, X.ravel(), 'right').reshape(X.shape), 0, n - 1); u = (X - L[i]) / w[i]
    round_ = np.sqrt(np.clip(1 - (2 * u - 1) ** 2, 0, 1)); tone = r.random(n)[i]; kind = r.random(n)[i]; grain = fnoise(N, M, 1.2, 123, 6, ax=1, ay=.05)
    col = mix(rgb(.80, .72, .56), rgb(.62, .57, .49), kind); col = W(col, (.70 + .34 * tone) * (.45 + .60 * round_) * (1 + .06 * grain))
    joint = np.exp(-((((yy + (r.random(n)[i] * M)) % (M / 4)) - M / 8) / 1.6) ** 2) * (kind < .6); col = W(col, 1 - .25 * joint)
    h = .016 * round_
    for k in range(3):   # the withes that tie them to a rail
        y = (k + .5) * M / 3; d = yy - y - 2.5 * np.sin(X * .11 + k) ; band = sm(9, 6, np.abs(d)); tw = .62 + .30 * np.sin((X + d * 1.6) * .55); col = mix(col, W(rgb(.58, .48, .34) * np.ones((M, N, 1)), tw), band * .92); h = h + .012 * band
        col = W(col, 1 - .35 * np.exp(-((d - 12) / 4) ** 2))
    return col, h


def daub(N, M):
    a = fnoise(N, M, 2.2, 131, 2); b = fnoise(N, M, 1.2, 132, 14); c = W(rgb(1, .965, .89) * np.ones((M, N, 1)), .84 + .035 * a + .028 * b)
    crack = np.exp(-(fnoise(N, M, 2.0, 134, 5) / .018) ** 2) * sm(-.2, 1.0, fnoise(N, M, 2, 135, 2)); c = W(c, 1 - .34 * crack)
    yy, xx = np.mgrid[0:M, 0:N]; X = xx + fnoise(N, M, 2.4, 136, 2) * 3; stick = np.abs((yy / M * 26 + .16 * np.sin(X * 2 * np.pi / N * 24) * np.where(np.floor(yy / M * 26) % 2, 1, -1)) % 1 - .5) * 2
    wat = W(mix(rgb(.30, .24, .17), rgb(.62, .50, .35), 1 - stick), 1 + .1 * b); fall = sm(1.75, 1.95, fnoise(N, M, 2.0, 137, 3) + .22 * b); edge = sm(1.5, 1.8, fnoise(N, M, 2.0, 137, 3) + .22 * b) * (1 - fall)
    c = mix(W(c, 1 - .10 * edge), wat, fall); return c, .002 * a + .002 * b - .014 * fall + .008 * fall * (1 - stick)


def yellow(N, M):
    yy, xx = np.mgrid[0:M, 0:N]; nc, nb = 48, 26; ch = M / nc; uw = N / nb; Y = yy + fnoise(N, M, 2.6, 141, 3) * .8; ci = np.floor(Y / ch).astype(int) % nc; fy = Y % ch
    X = np.mod(xx + (ci % 2) * uw / 2 + ((ci * 37) % 11 - 5) * .4, N); ui = np.floor(X / uw).astype(int) % nb; fx = X % uw; d = np.minimum(np.minimum(fx, uw - fx), np.minimum(fy, ch - fy)) - 1.0 + fnoise(N, M, 1.6, 142, 40) * .35
    face = sm(-.5, 1.1, d); r = R(143); t = r.random((nc, nb))[ci, ui]; t2 = r.random((nc, nb))[ci, ui]; col = mix(rgb(.78, .66, .44), rgb(.90, .80, .58), t); col = mix(col, rgb(.76, .52, .36), sm(.86, .94, t2) * .7); col = mix(col, rgb(.55, .47, .36), sm(.90, .97, 1 - t2) * .7)
    grit = fnoise(N, M, .9, 144, 40); col = W(col, 1 + .05 * grit); c = mix(W(rgb(.80, .75, .65) * np.ones((M, N, 1)), 1 + .05 * grit), col, face); return c, face * .004 + .001 * grit


def limewash(N, M):
    a = fnoise(N, M, 2.4, 151, 1); b = fnoise(N, M, 1.3, 152, 10); s = fnoise(N, M, 1.8, 153, 5, ax=1, ay=.08); trowel = fnoise(N, M, 1.7, 154, 6, ax=.35, ay=1)
    c = W(rgb(1, .985, .945) * np.ones((M, N, 1)), .925 + .020 * a + .014 * b + .010 * trowel); c = mix(c, W(c, .90 + 0 * a) * rgb(1, .965, .90), sm(.7, 2.0, s) * .7)
    coat = fnoise(N, M, 2.1, 155, 3) + .15 * b; peel = sm(1.45, 1.52, coat); c = mix(c, c * rgb(.93, .90, .84), peel)    # where a coat of wash has flaked, the older one
    crack = np.exp(-(fnoise(N, M, 2.1, 156, 4) / .010) ** 2) * sm(.4, 1.5, fnoise(N, M, 2, 157, 2)); c = W(c, 1 - .20 * crack)
    fall = sm(2.75, 2.9, coat); rub = fnoise(N, M, 1.5, 158, 12); c = mix(c, W(rgb(.74, .67, .55) * np.ones((M, N, 1)), 1 + .10 * rub), fall); return c, .0022 * b + .003 * trowel - .002 * peel - .010 * fall


def pantiles(seed, old):
    def draw(N, M):
        r = R(seed); yy, xx = np.mgrid[0:M, 0:N]; nc, nt = 8, 20; ch = M / nc; tw = N / nt
        Y = yy + fnoise(N, M, 2.6, seed + 1, 2) * 1.6; ci = np.floor(Y / ch).astype(int) % nc; v = (Y % ch) / ch           # v 0 at the head (tucked under), 1 at the lip
        X = np.mod(xx + r.uniform(-1.5, 1.5, nc)[ci] + fnoise(N, M, 2.6, seed + 2, 3) * .8, N); ti = np.floor(X / tw).astype(int) % nt; u = (X % tw) / tw
        # the S: a trough over the first six tenths, then the roll that laps the next tile
        hs = np.where(u < .62, -.55 * np.sin(np.pi * u / .62), np.sin(np.pi * (u - .62) / .38)); slope = np.where(u < .62, -.55 * np.cos(np.pi * u / .62) / .62, np.cos(np.pi * (u - .62) / .38) / .38)
        lit = .84 + .20 * hs - .035 * slope + .14 * np.exp(-((u - .74) / .07) ** 2); lap = 1 - .50 * np.exp(-(u / .055) ** 2) - .25 * np.exp(-((1 - u) / .04) ** 2)
        tone = r.random((nc, nt))[ci, ti]; odd = r.random((nc, nt))[ci, ti]; grit = fnoise(N, M, 1, seed + 3, 30); blot = fnoise(N, M, 2, seed + 4, 6)
        col = mix(rgb(.66, .33, .23), rgb(.84, .48, .33), tone); col = mix(col, rgb(.90, .60, .42), sm(.86, .95, odd) * .7); col = mix(col, rgb(.50, .26, .21), sm(.86, .95, 1 - odd) * .7)
        if old: col = mix(col, rgb(.47, .45, .43), sm(.90, .93, r.random((nc, nt))[ci, ti]) * .75); col = W(col, .90 + 0 * u)
        lich = sm(.9 if old else 1.5, 2.1 if old else 2.6, fnoise(N, M, 1.7, seed + 5, 6) + .3 * hs); col = mix(col, rgb(.62, .60, .47) if old else rgb(.72, .64, .50), lich * .55)
        dirt = sm(.0, .8, -hs) * sm(-.6, 1.4, blot); col = W(col, (1 + .05 * grit) * lit * lap * (1 - .16 * dirt)); under = np.exp(-(v / .10) ** 2); col = W(col, 1 - .55 * under)
        return col, .030 * hs * .6 + .014 * v
    return draw


ALL = {'is_wall': lambda: two('is_wall', reeds, daub, 170), 'is_thatch': lambda: two('is_thatch', palm, fan, 210), 'nl_wall': lambda: two('nl_wall', yellow, limewash, 220), 'nl_roof': lambda: two('nl_roof', pantiles(161, False), pantiles(171, True), 190)}
if __name__ == '__main__':
    for n in sys.argv[1:] or ALL: ALL[n]()
