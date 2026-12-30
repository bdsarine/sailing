#!/usr/bin/env python3
"""The English town's textures (kit/english/materials.ts), seamless, written to public/textures/land/town_en_*.webp.
    python3 tools/map/textures_english.py [name ...]

  brick  1024  2.35 m of red brick in Flemish bond (a header and a stretcher by turns in every course), 32 courses, lime
               joints. Bricks 216 x 102 x 64 mm, the size of the 1660s; Building 4 at Port Royal is laid in this bond.
  wall   1024  two bands, 4.8 m across: v 0 to .5 lapped boards (16 of them, 15 cm showing, in lengths of 1.2 to 2.4 m),
               v .5 to 1 lime plaster. Each band is 2.4 m high and repeats on itself; both near grey, tinted by the wall.
  roof   1024  two bands, 4.8 m across: v 0 to .5 split wood shingles (12 courses), v .5 to 1 flat clay tiles (24 courses)
  glass   512  leaded lights and plain white. u 0 to .5: four lights (two diamond, two square quarrels), u .5 to 1 white,
               for whatever is only a colour.
The bands' v runs up the wall or the slope; kit/english/parts.ts cuts its faces where a band repeats."""
import sys
import numpy as np
from PIL import Image
from textures_town import fnoise, sm, blur, save, rgb, mix, R


def brick(N=1024):
    M = N; yy, xx = np.mgrid[0:M, 0:N]; nc, units = 32, 7
    ch = M / nc; uw = N / units; j = .010 / 2.35 * N           # a course, a header with its stretcher, the joint
    wob = fnoise(N, M, 2.6, 1, 3) * 1.1
    Y = yy + wob; ci = np.floor(Y / ch).astype(int) % nc; fy = Y % ch
    X = np.mod(xx + fnoise(N, M, 2.4, 2, 4) * .9 + (ci % 2) * uw * .5 + ((ci * 37) % 11 - 5) * .5, N)
    ui = np.floor(X / uw).astype(int); fx = X % uw
    st = uw * .66; head = fx > st                                # stretcher first, then the header
    lx = np.where(head, fx - st, fx); bw = np.where(head, uw - st, st)
    d = np.minimum(np.minimum(lx, bw - lx), np.minimum(fy, ch - fy)) - j / 2 + fnoise(N, M, 1.6, 3, 40) * .45
    face = sm(-.6, 1.6, d)
    r = R(9); T = r.random((nc, units, 2)); t = T[ci, ui, head.astype(int)]; T2 = r.random((nc, units, 2)); t2 = T2[ci, ui, head.astype(int)]
    col = mix(rgb(.53, .32, .25), rgb(.68, .46, .36), t)         # soft reds
    col = mix(col, rgb(.76, .56, .42), sm(.86, .95, t2) * .7)    # an underburnt one
    col = mix(col, rgb(.36, .22, .20), (sm(.9, .97, 1 - t2) * np.where(head, .85, .35)))   # an overburnt header
    grit = fnoise(N, M, .9, 4, 40); blot = fnoise(N, M, 2.2, 5, 5)
    col = col * (1 + .05 * grit + .05 * blot)[..., None]
    col = mix(col, rgb(.74, .68, .58), sm(1.1, 2.2, fnoise(N, M, 1.7, 6, 8)) * .30)   # lime bloom
    mort = rgb(.72, .67, .57) * (1 + .06 * grit)[..., None]
    c = mix(mort, col, face); c = c * (.93 + .07 * sm(-1, 2.5, d))[..., None]
    save('en_brick', c, face * .006 + .0012 * grit * face, 260)


def boards(N, M):
    yy, xx = np.mgrid[0:M, 0:N]; nb = 16; bh = M / nb; r = R(21)
    bi = np.floor(yy / bh).astype(int); f = 1 - (yy / bh) % 1       # f: 0 at a board's lower edge, 1 where the next laps over it
    f = np.clip(f + fnoise(N, 1, 2.5, 22, 3)[0][None, :] * .02, 0, 1)
    lens = [1.2, 1.5, 2.1]; cuts = []                                # each board's own joints, three lengths to 4.8 m
    for b in range(nb): p = r.permutation(lens); o = r.random() * 4.8; cuts.append(np.sort(np.mod(o + np.cumsum(p), 4.8)) / 4.8 * N)
    cuts = np.array(cuts); seg = (xx[..., None] >= cuts[bi]).sum(-1) % 3
    dj = np.abs(np.mod(xx[..., None] - cuts[bi] + N / 2, N) - N / 2).min(-1)
    tone = r.random((nb, 3))[bi, seg]
    grain = fnoise(N, M, 1.3, 23, 4, ax=1, ay=.05); fine = fnoise(N, M, .9, 24, 30, ax=1, ay=.12); weather = sm(-.4, 1.6, fnoise(N, M, 2, 25, 2))
    base = .80 + .13 * (tone - .5) + .035 * grain + .03 * fine
    c = base[..., None] * mix(rgb(.98, .95, .90), rgb(.93, .94, .95), weather)
    lap = sm(0, .10, f); under = sm(.72, 1, f)                      # the dark line under each board's edge falls on the top of the one below
    c = c * (1 - .50 * under ** 2)[..., None] * (.82 + .18 * lap)[..., None]
    c = c * (1 - .55 * np.exp(-(dj / 1.3) ** 2))[..., None]
    nail = np.exp(-(((dj - 5) / 1.5) ** 2 + ((f - .2) * bh / 1.5) ** 2)); c = c * (1 - .4 * nail)[..., None]
    h = (1 - f) * .016 + .0012 * grain - .004 * np.exp(-(dj / 1.6) ** 2)
    return c, h


def lime(N, M):
    a = fnoise(N, M, 2.2, 31, 2); b = fnoise(N, M, 1.2, 32, 14); s = fnoise(N, M, 1.8, 33, 4, ax=.12, ay=1)
    c = (.90 + .025 * a + .018 * b)[..., None] * rgb(1, .985, .95)
    c = c * (1 - .05 * sm(.6, 2, s))[..., None]
    crack = np.exp(-(fnoise(N, M, 2.1, 34, 4) / .012) ** 2) * sm(.3, 1.4, fnoise(N, M, 2, 35, 2)); c = c * (1 - .25 * crack)[..., None]
    fall = sm(2.5, 2.7, fnoise(N, M, 2.0, 36, 5) + .18 * b); c = mix(c, rgb(.72, .62, .50) * (1 + .08 * b)[..., None], fall)
    return c, .002 * b + .002 * a - .006 * fall


def shingles(N, M):
    yy, xx = np.mgrid[0:M, 0:N]; nc = 12; ch = M / nc; r = R(41)
    ci = np.floor(yy / ch).astype(int); c = np.zeros((M, N, 3), np.float32); h = np.zeros((M, N), np.float32)
    grain = fnoise(N, M, 1.2, 42, 5, ax=.06, ay=1); moss = sm(.9, 2.1, fnoise(N, M, 2, 43, 4)); damp = fnoise(N, M, 2, 44, 2)
    for q in range(nc):
        w = r.uniform(.075, .17, 60); w = w[:np.searchsorted(np.cumsum(w), 4.8) + 1]; w *= 4.8 / w.sum(); e = np.cumsum(w) / 4.8 * N; o = r.random() * N
        x = np.mod(np.arange(N) + o, N); k = np.searchsorted(e, x, 'right') % len(w); L = np.concatenate([[0], e])
        gap = np.minimum(x - L[k], e[k] - x); tone = r.random(len(w))[k]; drop = (r.random(len(w))[k] - .5) * .16; warm = r.random(len(w))[k]
        rows = slice(int(q * ch), int((q + 1) * ch)); f = 1 - ((np.arange(M)[rows] / ch) % 1)[:, None]   # 0 at the butt
        f = f - drop[None, :] * (f < .5) * 0
        butt = sm(0, .09, f + drop[None, :] * .35)
        t = .60 + .20 * (tone - .5) + .045 * grain[rows]
        col = t[..., None] * mix(rgb(.98, .96, .93), rgb(1.06, .90, .74), (sm(.6, 1, warm) * .8)[None, :] * np.ones_like(t))
        sh = (1 - .52 * sm(.70, 1, f) ** 1.5) * (.60 + .40 * butt) * (1 - .55 * np.exp(-(gap / 1.2) ** 2))[None, :]
        c[rows] = col * sh[..., None]; h[rows] = (1 - f) * .014 - .006 * np.exp(-(gap / 1.6) ** 2)[None, :] + .004 * tone[None, :]
    c = mix(c, rgb(.42, .45, .33), moss * .35); return c * (1 + .06 * damp)[..., None], h + .001 * grain


def flat_tiles(N, M):
    yy, xx = np.mgrid[0:M, 0:N]; nc = 24; nt = 28; ch = M / nc; tw = N / nt; r = R(51)
    Y = yy + fnoise(N, M, 2.6, 52, 3) * .9; ci = np.floor(Y / ch).astype(int) % nc; f = 1 - (Y / ch) % 1
    X = np.mod(xx + (ci % 2) * tw / 2 + r.uniform(-1.6, 1.6, nc)[ci], N); ti = np.floor(X / tw).astype(int) % nt; fx = X % tw
    tone = r.random((nc, nt))[ci, ti]; odd = r.random((nc, nt))[ci, ti]; gap = np.minimum(fx, tw - fx); grit = fnoise(N, M, 1, 53, 30)
    col = mix(rgb(.45, .285, .22), rgb(.60, .395, .30), tone); col = mix(col, rgb(.36, .27, .24), sm(.88, .96, odd) * .8); col = mix(col, rgb(.68, .50, .36), sm(.88, .96, 1 - odd) * .5)
    lich = sm(1.1, 2.0, fnoise(N, M, 1.7, 54, 7)); col = mix(col, rgb(.60, .58, .46), lich * .4)
    c = col * (1 + .06 * grit)[..., None] * ((1 - .45 * sm(.68, 1, f) ** 1.5) * (.62 + .38 * sm(0, .14, f)) * (1 - .45 * np.exp(-(gap / 1.1) ** 2)))[..., None]
    return c, (1 - f) * .012 - .005 * np.exp(-(gap / 1.4) ** 2) + .003 * tone


def two(name, lower, upper, k, N=1024):
    """v = 0 is the image's foot: the first band goes in the lower half."""
    (c0, h0), (c1, h1) = lower(N, N // 2), upper(N, N // 2); save(name, np.concatenate([c1, c0]), np.concatenate([h1, h0]), k)


def glass(N=512):
    im = np.ones((N, N, 3), np.float32); Q = N // 4; r = R(61)     # four lights, Q wide and 2Q high
    for k in range(4):
        M2 = 2 * Q; yy, xx = np.mgrid[0:M2, 0:Q]; x = xx / Q; y = yy / M2
        if k < 2: a = x * 4 + y * 5.6; b = x * 4 - y * 5.6           # diamonds, taller than wide
        else: a = x * 4 + 0; b = y * 6 + 0                            # square quarrels
        ia, ib = np.floor(a).astype(int), np.floor(b).astype(int) + 12; fa, fb = a % 1, b % 1
        lead = 1 - sm(.045, .10, np.minimum(np.minimum(fa, 1 - fa), np.minimum(fb, 1 - fb)))
        T = r.random((40, 40)); t = T[ia % 40, ib % 40]
        g = mix(rgb(.10, .13, .12), rgb(.30, .38, .37), t ** 1.6) * (.8 + .5 * (1 - y))[..., None]   # greenish crown glass, each pane set a little differently
        g = mix(g, rgb(.36, .37, .36), lead); e = np.minimum(np.minimum(xx, Q - 1 - xx), np.minimum(yy, M2 - 1 - yy)); g = mix(rgb(.13, .12, .11), g, sm(1.5, 3.5, e))
        i, j = k % 2, k // 2; im[N - (j + 1) * M2:N - j * M2, i * Q:(i + 1) * Q] = g
    from textures_town import OUT; import os
    Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8), 'RGB').save(os.path.join(OUT, 'town_en_glass.webp'), quality=88, method=6); print('wrote en_glass')


ALL = {'brick': brick, 'wall': lambda: two('en_wall', boards, lime, 200), 'roof': lambda: two('en_roof', shingles, flat_tiles, 220), 'glass': glass}
if __name__ == '__main__':
    for n in sys.argv[1:] or ALL: ALL[n]()
