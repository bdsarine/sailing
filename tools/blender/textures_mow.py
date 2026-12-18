"""Procedural textures for the man-of-war (an English two-decked third rate of about 1660), painted the way a
17th-century marine painter sees a ship's side: big value shapes first (the dark wet boot along the water, the black
wales, the warm sunlit varnished planking, the blue friezes along the top of the side), then broken colour within them
(every plank its own tone and temperature, warmer where the wood is clean and sunlit, cooler and greyer in grime and
salt), and last a few accents (tar runs below the wales, treenails, worn gold catching the light).

build(tex_dir) writes (numpy + PIL only, so it runs in the Blender venv; everything is vectorised, ~20 s in all):

  mow_hull_albedo.png / mow_hull_normal.png  1024 x 2048. The TOPSIDES. Mapping u = z / 4 m, v = y / 12 m in BLENDER UV
      convention (v = 0 at the image's BOTTOM row): the bottom row is the waterline (y = 0), the top row y = 12 m.
      Tiles seamlessly left-right every 4 m. Pixel density differs per axis (256 px/m along the ship, 171 px/m up the
      side); all features are laid out in metres, so they are not stretched. Band heights come from manofwar.json:
      main wales just under the lower-deck port sills, middle wales midway between the tiers, a gilt-edged blue frieze
      between the upper-deck port heads and the waist rail, another under the quarterdeck/forecastle rail, and a broad
      one along the poop; the port tiers themselves are kept plain planking (the ports are geometry).
      The colour is final (natural varnished wood, tarred wales, blue/gilt friezes): use it with albedoColor white.
  mow_deck_albedo.png / mow_deck_normal.png  1024 x 1024 tile = 4 m x 4 m; planks run along u (fore and aft).
      Final colour (holystoned oak): use with albedoColor white.
  mow_gilt_albedo.png / mow_gilt_normal.png  512 x 512 tile: worn gold leaf over carving, red bole on the high
      points, grime in the recesses. Also mow_gilt_mr.png (optional, glTF metallic-roughness: G = roughness,
      B = metallic) so rubbed bole and grime are not metallic.
  mow_frieze_albedo.png  1024 x 256 tile = 4 m x 1 m: painted frieze, blue ground with gilded foliate scrollwork.
      Also mow_frieze_red.png (the same frieze on a red ground, e.g. Spanish) and mow_frieze_mask.png (white = the
      painted ground) so the game can swap textures per ship rather than tint (an albedoColor tint would also tint the
      gold).
  Optional (build(..., variants=True) or the CLI): mow_hull_albedo_red.png, the topsides with red friezes.

Normal maps: tangent space, OpenGL convention (+Y = green points UP the image, i.e. toward v = 1), same as the existing
textures.py maps, 8-bit RGB.

CLI: python textures_mow.py [tex_dir] [--preview DIR]
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
JSON = os.path.join(HERE, '..', '..', 'src', 'game', 'manofwar.json')
F = np.float32


# ----------------------------------------------------------------------------------------------------- helpers
def gnoise(h, w, sy, sx, rng):
    """Gaussian-filtered white noise, periodic in both axes (so it tiles), zero mean, unit std.
    sy, sx: filter sigma in pixels (anisotropic: large sx and small sy gives streaks along u)."""
    n = rng.standard_normal((h, w)).astype(F)
    fy = np.fft.fftfreq(h)[:, None].astype(F); fx = np.fft.rfftfreq(w)[None, :].astype(F)
    k = np.exp(-2 * np.pi ** 2 * ((fy * sy) ** 2 + (fx * sx) ** 2)).astype(F)
    r = np.fft.irfft2(np.fft.rfft2(n) * k, s=(h, w)).astype(F)
    r -= r.mean(); r /= r.std() + 1e-8
    return r


def blur(a, sy, sx=None):
    """Periodic gaussian blur (FFT), sigma in pixels."""
    sx = sy if sx is None else sx
    h, w = a.shape
    fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.rfftfreq(w)[None, :]
    k = np.exp(-2 * np.pi ** 2 * ((fy * sy) ** 2 + (fx * sx) ** 2))
    return np.fft.irfft2(np.fft.rfft2(a) * k, s=(h, w)).astype(F)


def sstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    a = np.asarray(a, F); b = np.asarray(b, F); t = np.asarray(t, F)
    if t.ndim and not (t.ndim >= 3 and t.shape[-1] in (1, 3)): t = t[..., None]
    return a + (b - a) * t


def hash1(*k):
    """Deterministic per-index random in [0, 1) for integer arrays."""
    v = np.zeros(np.broadcast(*k).shape, np.float64) if len(k) > 1 else np.asarray(k[0], np.float64) * 0
    for i, x in enumerate(k): v = v + np.asarray(x, np.float64) * (12.9898 + 61.7 * i)
    return (np.sin(v) * 43758.5453) % 1.0


def normal_map(hm, ppx, ppy, strength=1.0, wrap_y=True):
    """Height (metres of relief) -> tangent-space normal, OpenGL (+Y up). ppx/ppy: pixels per metre along u / v."""
    dx = (np.roll(hm, -1, 1) - np.roll(hm, 1, 1)) * .5 * ppx
    if wrap_y: dr = (np.roll(hm, -1, 0) - np.roll(hm, 1, 0)) * .5 * ppy
    else: dr = np.gradient(hm, axis=0) * ppy
    nx, ny, nz = -dx * strength, dr * strength, np.ones_like(hm)   # rows run down the image: dh/dv_up = -dh/drow
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / l, ny / l, nz / l], -1) * .5 + .5


def save(arr, path):
    a = np.clip(arr, 0, 1)
    Image.fromarray((a * 255 + .5).astype(np.uint8)).save(path, optimize=True)


def _wrap_draw(d, W, fn):
    for dx in (-W, 0, W): fn(dx)


# ------------------------------------------------------------------------------------------- foliate scrollwork
def _leaf_poly(path, wout, win):
    """Outline of a leaf along a midrib path (n,2), with outer / inner half-widths per point (image coords)."""
    p = np.asarray(path, np.float64)
    t = np.gradient(p, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    nrm = np.stack([-t[:, 1], t[:, 0]], 1)
    a = p + nrm * np.asarray(wout)[:, None]; b = p - nrm * np.asarray(win)[:, None]
    return [tuple(q) for q in a] + [tuple(q) for q in b[::-1]]


def acanthus(path, width, lobes=4, curl=1.0):
    """Lobed acanthus leaf along `path`: the outer edge cut into pointed fingers, the inner edge plain.
    Returns the polygon and the vein lines (each a list of points)."""
    n = len(path); t = np.linspace(0, 1, n)
    env = np.sin(np.pi * np.clip(t * 1.05, 0, 1)) ** .65
    fr = (t * lobes) % 1.0
    teeth = .55 + .45 * (1 - fr) ** 1.8                     # each finger: broad at its root, a sharp notch after
    wout = width * env * teeth; win = width * .45 * env
    p = np.asarray(path, np.float64)
    tg = np.gradient(p, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True) + 1e-9
    nrm = np.stack([-tg[:, 1], tg[:, 0]], 1)
    veins = []
    for k in range(lobes):
        i = min(n - 1, int((k + .08) / lobes * n)); j = min(n - 1, int((k + .45) / lobes * n))
        veins.append([tuple(p[i]), tuple(p[j] + nrm[j] * wout[j] * .8)])
    return _leaf_poly(p, wout, win), veins


def spiral(cx, cy, x0, y0, turns=1.15, decay=.3, squash=1.0, forward=1, n=120):
    """Points of a spiral that starts at (x0, y0), winds round (cx, cy) and tightens."""
    r0 = np.hypot(x0 - cx, y0 - cy); th0 = np.arctan2(y0 - cy, x0 - cx)
    # choose the winding sense that makes the curve set off in +x * forward
    dirn = 1 if -np.sin(th0) * forward > 0 else -1
    t = np.linspace(0, turns * 2 * np.pi, n)
    r = r0 * np.exp(-decay * t); th = th0 + dirn * t
    return np.stack([cx + r * np.cos(th), cy + r * np.sin(th) * squash], 1)


class Carver:
    """Draws ornament into a wrapped (periodic in x, optionally y) 'L' canvas: mask, veins and a layered height."""
    def __init__(self, W, H, ss=2, wrap_y=False):
        self.W, self.H, self.ss = W * ss, H * ss, ss
        self.wy = wrap_y
        self.m = Image.new('L', (self.W, self.H), 0); self.dm = ImageDraw.Draw(self.m)
        self.v = Image.new('L', (self.W, self.H), 0); self.dv = ImageDraw.Draw(self.v)
        self.layers = []                                    # (mask image, level) for the layered relief

    def _offs(self):
        ys = (-self.H, 0, self.H) if self.wy else (0,)
        return [(dx, dy) for dx in (-self.W, 0, self.W) for dy in ys]

    def poly(self, pts, level=None, fill=255):
        for dx, dy in self._offs(): self.dm.polygon([(x + dx, y + dy) for x, y in pts], fill=fill)
        if level is not None:
            im = Image.new('L', (self.W, self.H), 0); d = ImageDraw.Draw(im)
            for dx, dy in self._offs(): d.polygon([(x + dx, y + dy) for x, y in pts], fill=255)
            self.layers.append((im, level))

    def tube(self, pts, rad, level=None, vein=0):
        """A tapering round stem: a string of discs."""
        im = d = None
        if level is not None: im = Image.new('L', (self.W, self.H), 0); d = ImageDraw.Draw(im)
        for (x, y), r in zip(pts, np.broadcast_to(rad, (len(pts),))):
            r = max(r, .7)
            for dx, dy in self._offs():
                box = [x + dx - r, y + dy - r, x + dx + r, y + dy + r]
                self.dm.ellipse(box, fill=255)
                if d: d.ellipse(box, fill=255)
        if im is not None: self.layers.append((im, level))
        if vein: self.line(pts, vein)

    def line(self, pts, w):
        for dx, dy in self._offs():
            self.dv.line([(x + dx, y + dy) for x, y in pts], fill=255, width=max(1, int(w)), joint='curve')

    def result(self, round_px):
        """mask, relief (0..1, each piece rounded and stacked by level), veins, at the final size."""
        W, H, ss = self.W // self.ss, self.H // self.ss, self.ss
        down = lambda im: np.asarray(im.resize((W, H), Image.LANCZOS), F) / 255
        mk = np.clip(down(self.m), 0, 1); ve = np.clip(down(self.v), 0, 1)
        rel = np.zeros((H, W), F)
        top = max([lv for _, lv in self.layers] + [1])
        for im, lv in self.layers:
            a = np.clip(down(im), 0, 1)
            prof = np.clip(blur(a, round_px) * 2 - 1, 0, 1) ** .6     # rounded: 0 at the edge, 1 inside
            h = (.45 + .55 * lv / top) * (.35 + .65 * prof)
            rel = np.where(a > .5, h, np.maximum(rel, h * a))
        return mk, rel * mk, ve * mk


def scrollwork(W, H, periods, seed, ss=2, density=1.0):
    """A running foliate (acanthus) scroll as on 17th-century friezes: a waved stem with a spiral tendril curling into
    each hollow, the spiral clad in a lobed acanthus leaf and ending in a rosette; sheath leaves where the tendril
    springs from the stem, small leaves and berries along it. Periodic in x (W px, `periods` waves); H px tall.
    Returns (mask 0..1, relief 0..1, veins 0..1)."""
    rng = np.random.default_rng(seed)
    C = Carver(W, H, ss); Ws, Hs = C.W, C.H
    P = Ws / periods; yc = Hs * .5; a = Hs * .2
    stem = lambda x: yc + a * np.sin(2 * np.pi * x / P)
    xs = np.arange(-4, Ws + 4, 2.0)
    C.tube(list(zip(xs, stem(xs))), Hs * .04 * (1 + .25 * np.cos(4 * np.pi * xs / P)), level=1, vein=Hs * .008)
    for k in range(int(periods * 2)):
        xk = (k * .5 + .25) * P; ek = stem(xk); side = np.sign(ek - yc)       # +1: the stem dips low here
        # the tendril springs from the stem just past the extreme and curls into the hollow beyond it
        x0 = xk - .1 * P; y0 = stem(x0)
        cx = xk + .04 * P + rng.uniform(-.01, .01) * P; cy = yc - side * Hs * .1
        sp = spiral(cx, cy, x0, y0, turns=1.35, decay=.24, squash=.85, forward=1)
        n = len(sp); tt = np.linspace(0, 1, n)
        C.tube(sp, Hs * (.035 * (1 - tt) + .012), level=2, vein=Hs * .006)
        # the big acanthus wrapped round the outer side of the first turn
        seg = sp[:int(n * .62)]
        poly, veins = acanthus(seg, Hs * .16 * density, lobes=4)
        C.poly(poly, level=3)
        for v in veins: C.line(v, Hs * .007)
        C.line(seg, Hs * .007)
        # a second, smaller leaf turning back inside the curl
        seg2 = sp[int(n * .35):int(n * .85)]
        poly, veins = acanthus(seg2[::-1], Hs * .085 * density, lobes=3)
        C.poly(poly, level=4)
        for v in veins: C.line(v, Hs * .006)
        # rosette in the eye
        bx, by = sp[-1]
        for j in range(5):
            ang = j * 2 * np.pi / 5 + rng.uniform(0, .4)
            px_ = bx + np.cos(ang) * Hs * .045; py_ = by + np.sin(ang) * Hs * .045
            C.tube([(px_, py_)], Hs * .028, level=4)
        C.tube([(bx, by)], Hs * .03, level=5)
        C.line([(bx - 1, by), (bx + 1, by)], Hs * .02)
        # a sheath leaf curling back along the stem where the tendril leaves it
        xb = np.linspace(x0 + .02 * P, x0 - .2 * P, 30); yb = stem(xb) + side * Hs * np.linspace(.0, .09, 30)
        poly, veins = acanthus(np.stack([xb, yb], 1), Hs * .1 * density, lobes=3)
        C.poly(poly, level=3)
        for v in veins: C.line(v, Hs * .006)
        # a small leaf and a bunch of berries on the outer side of the stem, mid-way between tendrils
        for dxl, sgn in ((-.13, 1), (-.27, -1)):
            xl2 = xk + dxl * P; yl2 = stem(xl2); ang2 = sgn * side * (np.pi / 2) * .7 + np.pi * (dxl < -.2)
            tt2 = np.linspace(0, 1, 20); L2 = Hs * .16
            mx2 = xl2 + np.cos(ang2) * L2 * tt2; my2 = yl2 + np.sin(ang2) * L2 * tt2 + np.sin(tt2 * 3) * Hs * .02
            poly, veins = acanthus(np.stack([mx2, my2], 1), Hs * .055 * density, lobes=3)
            C.poly(poly, level=2)
        xl = xk - .2 * P; yl = stem(xl)
        ang = -side * (np.pi / 2) + rng.uniform(-.4, .4); L = Hs * .2
        tt = np.linspace(0, 1, 24)
        mx = xl + np.cos(ang) * L * tt + np.sin(tt * 2.5) * Hs * .03; my = yl + np.sin(ang) * L * tt
        poly, veins = acanthus(np.stack([mx, my], 1), Hs * .07 * density, lobes=3)
        C.poly(poly, level=2)
        C.line(list(zip(mx, my)), Hs * .005)
        xb2 = xk - .34 * P; yb2 = stem(xb2) - side * Hs * .07
        for j in range(3):
            C.tube([(xb2 + (j - 1) * Hs * .042, yb2 - side * Hs * .03 * (j == 1))], Hs * .022, level=3)
    return C.result(max(1.0, H * .045))


def gilt_paint(mask, relief, veins, rng, shape):
    """Albedo of worn gold leaf laid over a painted/carved ornament: warm gold, brighter on the rounded crowns,
    browner at the edges and in the veins, red bole (and a little gesso) where the leaf has rubbed off the high points."""
    h, w = shape
    n1 = gnoise(h, w, 1.5, 1.5, rng); n2 = gnoise(h, w, 8, 8, rng); n3 = gnoise(h, w, 3, 3, rng)
    gold = mix((.40, .27, .10), (.80, .62, .29), np.clip(.1 + .95 * relief ** .8 + .04 * n1 + .1 * n2, 0, 1))
    gold = mix(gold, (.92, .79, .47), np.clip((relief - .72) * 2.5 + .2 * n3, 0, 1) * .55)     # the leaf catching light
    gold = mix(gold, gold * np.array([.92, .9, .95], F), np.clip(n2, 0, 1) * .3)                  # leaf tarnished cooler
    rub = np.clip((n3 * .7 + n2 * .6 - 1.6) * 2.0, 0, 1) * np.clip(relief * 1.5, 0, 1)        # rubbed through on crowns
    gold = mix(gold, (.50, .22, .12), rub * .85)
    gold = mix(gold, (.30, .20, .10), veins * .7)
    edge = np.clip(1 - relief * 2.2, 0, 1)
    gold = mix(gold, (.36, .25, .11), edge * .5)
    return gold, rub


# ----------------------------------------------------------------------------------------------- layout
def hull_layout(cfg):
    """Height bands of the topsides (metres above the waterline), derived from manofwar.json (research: two black main
    wales just under the lower ports, a middle wale between the tiers carrying the channels, a sheer rail above the
    upper ports, blue friezes with gilt under each rail step, natural rosin-and-oil wood everywhere else).
    Returns (zones, info); zones: list of (y0, y1, kind) covering 0..12 m, kinds: boot (wet strake at the water),
    plank, wale (tarred timber), stuff (tarred thick stuff between wales), sheer (tarred sheer rail), mould (gilt
    moulding), frieze (painted ground)."""
    G = cfg['GUNS']
    def port(k, h=.7):
        g = G.get(k)
        if not g: return None
        hh = g.get('h', h) / 2
        return g['y'] - hh, g['y'] + hh
    lo, up, qd, pp = port('lower'), port('upper', .6), port('quarterdeck', .5), port('poop', .45)
    rail = cfg['rail']
    def rmin(pred, dflt): v = [r for z, r in rail if pred(z)]; return min(v) if v else dflt
    zs = [z for z, _ in rail]; rs = [r for _, r in rail]
    # rail steps: the waist (lowest), quarterdeck/forecastle (middle), poop (highest, aft)
    lowest = min(rs); steps = sorted(set(round(r, 2) for r in rs))
    waist = lowest
    upr = min([r for r in rs if r > waist + 1.0] or [waist + 1.8])
    poop = min([r for r in rs if r > upr + 1.0] or [upr + 1.8])
    mw1 = lo[0] - .08                                        # top of the main wales, just under the lower port sills
    midw = (lo[1] + up[0]) / 2                               # middle wale between the tiers
    sheer = (up[1] + .05, up[1] + .17)                       # the sheer rail above the upper ports
    f1 = (sheer[1], max(waist + .22, sheer[1] + .45))        # frieze above the sheer rail, up past the waist rail
    top2 = qd[1] if qd else upr - .35
    f2 = (top2 + .04, upr + .3)                              # under the quarterdeck / forecastle rail
    top3 = pp[1] if pp else poop - .35
    f3 = (max(top3 + .04, f2[1] + .3), poop + .45)          # along the poop
    Z = [(0, .38, 'boot')]
    if mw1 - .66 > .40: Z.append((.38, mw1 - .66, 'plank'))
    else: Z[0] = (0, mw1 - .66, 'boot')
    Z += [(mw1 - .66, mw1 - .39, 'wale'), (mw1 - .39, mw1 - .27, 'stuff'), (mw1 - .27, mw1, 'wale')]
    Z += [(mw1, midw - .15, 'plank'), (midw - .15, midw, 'wale'), (midw, midw + .15, 'wale'),
          (midw + .15, sheer[0], 'plank'), (sheer[0], sheer[1], 'sheer')]
    for a, b in (f1, f2, f3):
        if Z[-1][1] < a - .01: Z.append((Z[-1][1], a, 'plank'))
        Z += [(a, a + .05, 'mould'), (a + .05, b - .05, 'frieze'), (b - .05, b, 'mould')]
    Z.append((Z[-1][1], 12.0, 'plank'))
    return Z, dict(lower=lo, upper=up, qd=qd, poop_port=pp, waist=waist, upr=upr, poop=poop, friezes=(f1, f2, f3),
                   main_wales=(mw1 - .66, mw1), middle_wale=(midw - .15, midw + .15), sheer=sheer)


def strakes(zones, rng, width=.27):
    """Cut the bands into strakes. Returns list of (y0, y1, kind)."""
    out = []
    for y0, y1, k in zones:
        if k == 'plank':
            n = max(1, int(round((y1 - y0) / width)))
            w = rng.uniform(.88, 1.12, n); w = w / w.sum() * (y1 - y0)
            e = y0 + np.concatenate([[0], np.cumsum(w)])
            out += [(e[i], e[i + 1], 'plank') for i in range(n)]
        else: out.append((y0, y1, k))
    return out


# ----------------------------------------------------------------------------------------------- planking
def plank_field(Y, X, S, period_x, rng, frame=4 / 6, nails=True, butts_per=1):
    """Shared plank geometry. Y: (H,1) metres, X: (1,W) metres, S: strake list. Returns a dict of 2-D fields:
    sid (strake id per row), f (0..1 across the strake), wid, dseam (m to the nearest strake seam), dbutt (m to the
    nearest butt), along (0..1 along the plank from its butt), nail (0..1 treenail discs), nid (hash per nail)."""
    H = Y.shape[0]; W = X.shape[1]
    e0 = np.array([s[0] for s in S]); e1 = np.array([s[1] for s in S])
    sid = np.clip(np.searchsorted(e1, Y[:, 0], side='right'), 0, len(S) - 1)
    y0 = e0[sid][:, None]; wid = (e1 - e0)[sid][:, None]
    f = np.clip((Y - y0) / wid, 0, 1)
    dseam = np.minimum(f, 1 - f) * wid
    # butts, shifted so that no two strakes close together have butts near each other (the shipwright's rule)
    ns = len(S)
    base = (np.arange(ns) * period_x * .382 + rng.uniform(-.25, .25, ns)) % period_x
    bpos = base[sid][:, None]
    rel = (X - bpos) % period_x
    if butts_per == 2:
        rel = rel % (period_x / 2); L = period_x / 2
    else: L = period_x
    dbutt = np.minimum(rel, L - rel)
    along = rel / L
    out = dict(sid=sid, f=f, wid=wid, dseam=dseam, dbutt=dbutt, along=along, plank=sid[:, None] * 3 + (np.floor((X - bpos) % period_x / L)).astype(int))
    if nails:
        # treenails: two per strake at every frame (room-and-space ~ .67 m), slightly irregular; extra near the butts
        off = rng.uniform(-.015, .015, ns)[sid][:, None]
        t = (X - off) / frame - .5; k = np.round(t); dx = (t - k) * frame
        jit = (hash1(sid[:, None] + 0 * k, k) - .5) * .02
        dx = dx + jit
        dy1 = (f - .3) * wid; dy2 = (f - .7) * wid
        r = np.sqrt(dx * dx + np.minimum(np.abs(dy1), np.abs(dy2)) ** 2)
        # butt fastenings: a pair each side of the butt
        db = (X - bpos + period_x / 2) % (L if butts_per == 2 else period_x) - (L if butts_per == 2 else period_x) / 2
        rb = np.sqrt((np.abs(db) - .06) ** 2 + np.minimum(np.abs(dy1), np.abs(dy2)) ** 2)
        R = .017
        nail = np.clip((R - r) / .004, 0, 1) * (dbutt > .09) + np.clip((R - rb) / .004, 0, 1)
        out['nail'] = np.clip(nail, 0, 1)
        out['nid'] = hash1(sid[:, None] * 7 + 0 * k, k + 50 * (dy1 > 0))
        out['nr'] = np.minimum(r + (dbutt <= .09) * 9, rb) / R
    return out


def wood_grain(H, W, ppx, ppy, rng, sid):
    """Long fibres along u with per-strake offsets (so the grain breaks at every seam)."""
    g1 = gnoise(H, W, .006 * ppy, .5 * ppx, rng)           # long streaks
    g2 = gnoise(H, W, .002 * ppy, .05 * ppx, rng)          # fine fibre
    g3 = gnoise(H, W, .035 * ppy, .7 * ppx, rng)           # broad figure (flame / heart and sap)
    shift = (np.random.default_rng(sid.max() + 3).integers(0, W, sid.max() + 1))[sid]
    idx = (np.arange(W)[None, :] + shift[:, None]) % W
    rows = np.arange(H)[:, None]
    return g1[rows, idx], g2[rows, idx], g3[rows, idx]


# ----------------------------------------------------------------------------------------------- hull topsides
def hull_topsides(cfg, W=1024, H=2048, seed=1660, ground='blue'):
    rng = np.random.default_rng(seed)
    ppx = W / 4.0; ppy = H / 12.0
    X = ((np.arange(W) + .5) / ppx)[None, :].astype(F)
    Y = ((H - np.arange(H) - .5) / ppy)[:, None].astype(F)
    zones, L = hull_layout(cfg)
    S = strakes(zones, rng)
    kinds = np.array([s[2] for s in S])
    P = plank_field(Y, X, S, 4.0, rng)
    sid, f, wid = P['sid'], P['f'], P['wid']
    kind = kinds[sid][:, None]
    is_plank = (kind == 'plank') | (kind == 'boot')
    is_wale = (kind == 'wale') | (kind == 'stuff') | (kind == 'sheer')
    is_fr = kind == 'frieze'; is_mo = kind == 'mould'
    g1, g2, g3 = wood_grain(H, W, ppx, ppy, rng, sid)

    # --- 1. big shapes: the varnished ("rozin"-paid) oak, warm yellow-brown; per plank tone and temperature
    ns = len(S)
    tone = rng.normal(0, 1, ns)[sid][:, None] * .055 + (P['along'] - .5) * rng.normal(0, .05, ns)[sid][:, None]
    temp = rng.normal(0, 1, ns)[sid][:, None]                     # + warmer/redder, - yellower/greyer
    grey = np.clip(rng.normal(0, 1, ns), 0, None)[sid][:, None]   # a few boards weathered silvery
    base = np.array([.585, .43, .25], F)
    col = base * (1 + tone)[..., None]
    col = mix(col, col * np.array([1.05, .95, .86], F), np.clip(temp * .35, 0, 1))
    col = mix(col, col * np.array([.98, 1.03, 1.02], F), np.clip(-temp * .35, 0, 1))
    col = mix(col, np.array([.56, .51, .43], F) * (1 + tone)[..., None], np.clip(grey * .22, 0, .45))
    # grain: darker late-wood streaks, broad figure
    col = col * (1 + .022 * g1 + .012 * g2 + .045 * g3)[..., None]
    # knots, a few per tile
    knot = np.zeros((H, W), F)
    for _ in range(9):
        kx, ky = rng.uniform(0, 4), rng.uniform(.6, 11.5)
        dx = ((X - kx + 2) % 4 - 2) / .035; dy = (Y - ky) / .022
        knot += np.exp(-(dx * dx + dy * dy)) + .35 * np.exp(-(dx * dx / 9 + dy * dy / 2))
    col = mix(col, np.array([.30, .19, .10], F), np.clip(knot, 0, 1) * .6 * is_plank)

    # --- 2. light and weather over the whole side (value shapes a painter would block in)
    big = gnoise(H, W, .45 * ppy, .5 * ppx, rng); mid = gnoise(H, W, .12 * ppy, .2 * ppx, rng)
    warmcool = gnoise(H, W, .35 * ppy, .45 * ppx, rng)
    col = mix(col, col * np.array([1.06, .97, .88], F), np.clip(warmcool, 0, 1) * .5)
    col = mix(col, col * np.array([.95, 1.0, 1.04], F), np.clip(-warmcool, 0, 1) * .45)
    mott = gnoise(H, W, .05 * ppy, .09 * ppx, rng)
    col = col * (1 + .03 * mott)[..., None]
    lo_s = L['lower'][0]
    lift = .78 + .1 * sstep(0, lo_s, Y) + .12 * sstep(lo_s - .1, lo_s + 1.6, Y) - .04 * sstep(7, 11, Y)
    col = col * (lift + .06 * big + .025 * mid)[..., None]
    col = mix(col, col * np.array([.92, .9, .92], F), sstep(lo_s + .5, .4, Y) * .6)            # browner, cooler low down
    col = mix(col, col * np.array([1.03, 1.0, .95], F), sstep(lo_s + .8, lo_s + 2.2, Y) * sstep(7.5, 5.5, Y) * .6)  # golden mid-side
    col = mix(col, col * np.array([.96, .98, 1.02], F) + .03, sstep(7.5, 11.5, Y) * .4)        # bleached aloft
    # the wet strake along the water: dark, cool, a ragged upper edge, a little green slime at the very bottom
    edge = .36 + .025 * gnoise(H, W, .05 * ppy, .35 * ppx, rng) + .02 * big
    wet = sstep(edge + .12, edge - .1, Y) * (.75 + .25 * sstep(edge, 0, Y))
    col = mix(col, col * np.array([.5, .5, .48], F), wet * .9)
    col = mix(col, np.array([.20, .22, .14], F), sstep(.16, .0, Y + .04 * mid) * .55)
    # salt tide-mark: a pale crust just above the wet line
    tide = np.exp(-((Y - edge - .1) / .035) ** 2) * np.clip(.2 + .6 * mid + .4 * gnoise(H, W, .02 * ppy, .03 * ppx, rng), 0, 1)
    col = mix(col, np.array([.70, .68, .62], F), tide * .16)

    # --- 3. running stains: rain and spray carry dirt and salt down from every ledge (wales, mouldings, the rail)
    sv1 = gnoise(H, W, .35 * ppy, .018 * ppx, rng); sv2 = gnoise(H, W, .9 * ppy, .06 * ppx, rng)
    sv = .55 * sv1 + .45 * sv2
    sgate = np.clip(gnoise(H, W, .25 * ppy, .2 * ppx, rng) * .8 + .6, 0, 1)            # runs start and stop
    srcs = [z[0] for z in zones if z[2] in ('wale', 'mould', 'sheer') and (z[1] - z[0]) > 0]
    under = np.zeros_like(Y)
    for s in srcs:
        d = s - Y
        under = np.maximum(under, np.where(d > 0, np.exp(-d / .7), 0))
    streak_amt = .35 + .65 * under
    dark = np.clip((sv - .8) * 1.2, 0, 1) * streak_amt * sgate
    salt = np.clip((-sv - 1.1) * 1.2, 0, 1) * (streak_amt * .5 + .5 * sstep(2.5, .4, Y)) * sgate
    col = mix(col, col * np.array([.66, .64, .62], F), dark * .5)
    col = mix(col, np.array([.74, .72, .67], F), salt * .25)
    # tar bleeding from the wales: short dark runs just below them
    tv = gnoise(H, W, .05 * ppy, .014 * ppx, rng)
    for y0, y1, k in zones:
        if k in ('wale', 'sheer'):
            d = y0 - Y
            run = np.exp(-np.clip(d, 0, None) / (.06 + .1 * np.clip(tv - 1.6, 0, 1))) * (d > 0) * np.clip((tv - 2.0) * 1.5, 0, 1)
            col = mix(col, np.array([.16, .11, .07], F), run * .55)

    # --- 4. seams, butts, fastenings
    seam = np.clip(P['dseam'] / .0045, 0, 1)
    seamvar = .55 + .45 * np.clip(.5 + .3 * gnoise(H, W, 2, .3 * ppx, rng), 0, 1)
    butt = np.clip(P['dbutt'] / .003, 0, 1)
    gap = np.minimum(seam, butt)
    pitch = np.array([.10, .08, .06], F)
    col = mix(col, pitch, (1 - gap) * .85 * seamvar)
    # rounded plank edges: a lit upper edge, a shadowed lower one (very slight: the normal map carries most of it)
    col = col * (1 + .05 * sstep(.82, 1, f) - .06 * sstep(.2, 0, f))[..., None] * np.where(is_plank, 1, 1)[..., None]
    nail = P['nail'] * (is_plank | is_wale)
    tn = np.where(is_wale, 0, 1)
    nailc = mix(col * .8, col * 1.08, P['nid'][..., None])
    nailc = np.where(is_wale[..., None], np.array([.20, .12, .07], F), nailc)                  # iron bolts in the wales
    col = mix(col, nailc, nail * .4)

    # --- 5. tarred wales and the thick stuff between them
    wv = gnoise(H, W, .03 * ppy, .25 * ppx, rng)
    tar = np.array([.115, .095, .078], F) * (1 + .18 * g1 + .12 * wv)[..., None]
    tar = mix(tar, np.array([.24, .21, .17], F), np.clip(wv - .8, 0, 1) * .5)                # weathered, dusty tar
    tar = mix(tar, np.array([.42, .41, .38], F), salt * .4 + np.clip((-sv1 - 1.5), 0, 1) * .2)  # salt on the black
    wprof = np.sin(np.pi * f)                                                                 # rounded timber
    tar = tar * (.85 + .3 * sstep(.4, 1, f) * wprof)[..., None]
    tar = mix(tar, pitch, (1 - seam) * .8)
    col = np.where(is_wale[..., None], tar, col)

    # --- 6. friezes: painted ground with gilt scrollwork, gilt mouldings at top and bottom
    grounds = {'blue': (np.array([.13, .18, .30], F), np.array([.28, .33, .41], F)),
               'red': (np.array([.42, .11, .08], F), np.array([.55, .30, .24], F))}
    g0, gfade = grounds[ground]
    pn1 = gnoise(H, W, .012 * ppy, .015 * ppx, rng); pn2 = gnoise(H, W, .08 * ppy, .1 * ppx, rng)
    fr_alb = np.zeros((H, W, 3), F); fr_m = np.zeros((H, W), F); fr_rel = np.zeros((H, W), F)
    for i, (a, b) in enumerate(L['friezes']):
        a2, b2 = a + .05, b - .05
        r0, r1 = int(np.floor(H - b2 * ppy)), int(np.ceil(H - a2 * ppy))
        hb = r1 - r0
        if hb < 4: continue
        hm = (b2 - a2)
        per = max(1, int(round(4 / (hm * 2.3))))
        # draw isotropically at the u density, then squash to the v density
        hi = max(8, int(round(hm * ppx)))
        mk, rel, ve = scrollwork(W, hi, per, seed + 31 * i, density=1.0)
        mk = np.asarray(Image.fromarray(mk).resize((W, hb), Image.BILINEAR), F)
        rel = np.asarray(Image.fromarray(rel).resize((W, hb), Image.BILINEAR), F)
        ve = np.asarray(Image.fromarray(ve).resize((W, hb), Image.BILINEAR), F)
        fr_m[r0:r1] = np.maximum(fr_m[r0:r1], mk); fr_rel[r0:r1] = np.maximum(fr_rel[r0:r1], rel)
        g, rub = gilt_paint(mk, rel, ve, rng, (hb, W))
        fr_alb[r0:r1] = g
    # the ground: deep blue, faded where the sun strikes, chalky bloom, grimy at the bottom, worn to the wood in places
    gcol = g0 * (1 + .1 * pn2 + .05 * pn1)[..., None]
    gcol = mix(gcol, gfade, np.clip(.25 + .2 * pn2 + .3 * f, 0, 1) * .55)
    gcol = mix(gcol, gcol * .7, sstep(.35, 0, f) * .5)
    wear = np.clip((pn1 * .8 + pn2 * .5 - 1.8) * 2.5, 0, 1) * (.25 + .75 * sstep(.3, 0, np.minimum(f, 1 - f)))
    gcol = mix(gcol, col * .95, wear * .8)
    halo = np.clip(blur(fr_m, 1.5) * 1.6 - fr_m, 0, 1)                                       # the grime round the gilt
    gcol = mix(gcol, gcol * .55, halo * .5)
    gcol = mix(gcol, gcol * np.array([.62, .6, .58], F), dark * .4)
    gcol = mix(gcol, np.array([.6, .62, .62], F), salt * .25)
    frc = mix(gcol, fr_alb, fr_m)
    col = np.where(is_fr[..., None], frc, col)
    # gilt mouldings: half-round, worn leaf, dark line of grime beneath
    mrel = np.sin(np.pi * f) ** .7
    mg, mrub = gilt_paint(np.ones((H, W), F), (mrel * (.85 + .15 * pn1)).astype(F) * np.ones((1, W), F), np.zeros((H, W), F), rng, (H, W))
    mg = mix(mg, mg * .5, sstep(.25, 0, f))
    col = np.where(is_mo[..., None], mg, col)

    alb = np.clip(col, 0, 1)

    # --- height (metres of relief) for the normal map
    hgt = np.zeros((H, W), F)
    rnd = np.clip(P['dseam'] / .02, 0, 1); rnd = 1 - (1 - rnd) ** 2                      # edge round-over
    rb = np.clip(P['dbutt'] / .02, 0, 1); rb = 1 - (1 - rb) ** 2
    plank_h = .0025 * rnd * rb - .003 * (1 - gap) + .00025 * g1 + .00012 * g2 + .0004 * g3
    plank_h -= .0008 * np.clip(1 - P['nr'], 0, 1) * (P['nr'] < 1)                         # treenails, a shallow dish
    hgt = np.where(is_plank, plank_h, hgt)
    wale_h = .018 * np.sin(np.pi * f) ** .5 + .0003 * g1 - .003 * (1 - seam)
    hgt = np.where((kind == 'wale') | (kind == 'sheer'), wale_h, hgt)
    hgt = np.where(kind == 'stuff', .006 * np.sin(np.pi * f) ** .5 - .003 * (1 - seam), hgt)
    hgt = np.where(is_mo, .012 * np.sin(np.pi * f) ** .6 + .0004 * pn1, hgt)
    hgt = np.where(is_fr, .0018 * fr_rel + .0003 * pn1 - .0006 * wear - .002 * (1 - seam), hgt)
    nrm = normal_map(hgt, ppx, ppy, 1.0, wrap_y=False)
    return alb, nrm, L


# ----------------------------------------------------------------------------------------------- deck
def deck(N=1024, seed=7):
    """Holystoned oak: pale grey-brown, sun-bleached, the grain raised by scrubbing; tarred seams, spike/treenail pairs
    over the beams, water and grime stains, a few tar spots. Planks .25 m along u, tile = 4 m."""
    rng = np.random.default_rng(seed)
    pp = N / 4.0
    X = ((np.arange(N) + .5) / pp)[None, :].astype(F)
    Y = ((N - np.arange(N) - .5) / pp)[:, None].astype(F)
    n = 16
    w = rng.uniform(.9, 1.1, n); w = w / w.sum() * 4
    e = np.concatenate([[0], np.cumsum(w)])
    S = [(e[i], e[i + 1], 'plank') for i in range(n)]
    P = plank_field(Y, X, S, 4.0, rng, frame=1.0)
    sid, f = P['sid'], P['f']
    g1, g2, g3 = wood_grain(N, N, pp, pp, rng, sid)
    tone = rng.normal(0, 1, n)[sid][:, None] * .05 + (P['along'] - .5) * rng.normal(0, .06, n)[sid][:, None]
    temp = rng.normal(0, 1, n)[sid][:, None]
    base = np.array([.56, .51, .44], F)
    col = base * (1 + tone)[..., None]
    col = mix(col, col * np.array([1.04, .99, .92], F), np.clip(temp * .4, 0, 1))
    col = mix(col, col * np.array([.97, 1.0, 1.03], F), np.clip(-temp * .4, 0, 1))
    col = col * (1 + .025 * g1 + .02 * g2 + .05 * g3)[..., None]
    big = gnoise(N, N, .5 * pp, .5 * pp, rng); mid = gnoise(N, N, .12 * pp, .25 * pp, rng)
    col = col * (1 + .04 * big)[..., None]
    # water stains and grime: soft, cool, darker blotches; worn paler tracks scrubbed clean
    stain = np.clip((mid * .7 + big * .5 - .7) * 1.2, 0, 1)
    col = mix(col, col * np.array([.80, .80, .80], F), stain * .5)
    clean = np.clip((-mid * .6 - big * .6 - .9) * 1.2, 0, 1)
    col = mix(col, np.array([.68, .65, .59], F), clean * .35)
    # tarred seams (pitch slightly overflowing in places) and butts
    sv = gnoise(N, N, 1.5, .25 * pp, rng)
    seamw = .004 + .0015 * np.clip(sv, -1, 2)
    seam = np.clip(P['dseam'] / seamw, 0, 1); butt = np.clip(P['dbutt'] / .003, 0, 1)
    gap = np.minimum(seam, butt)
    col = mix(col, np.array([.09, .08, .07], F), (1 - gap) * .92)
    smear = np.clip(1 - P['dseam'] / .012, 0, 1) * np.clip((sv - .8) * 1.5, 0, 1)
    col = mix(col, col * .7, smear * .6)
    # fastenings: a pair per plank over each beam, plugged; iron weeping rust
    nail = P['nail']; nc = mix(col * .75, col * .55, P['nid'][..., None])
    col = mix(col, nc, nail * .6)
    rust = np.clip(1 - P['nr'] / 1.8, 0, 1) * (P['nid'] > .8)
    col = mix(col, np.array([.45, .28, .16], F), rust * .35)
    # tar spots and splashes, a few
    for _ in range(14):
        sx, sy, r = rng.uniform(0, 4), rng.uniform(0, 4), rng.uniform(.006, .02)
        dx = (X - sx + 2) % 4 - 2; dy = (Y - sy + 2) % 4 - 2
        sp = np.clip((r - np.sqrt(dx * dx * 1.0 + dy * dy * 1.6)) / .003, 0, 1)
        col = mix(col, np.array([.12, .10, .08], F), sp * .7)
    alb = np.clip(col, 0, 1)
    rnd = 1 - (1 - np.clip(P['dseam'] / .012, 0, 1)) ** 2
    rb = 1 - (1 - np.clip(P['dbutt'] / .012, 0, 1)) ** 2
    hgt = .0015 * rnd * rb - .002 * (1 - gap) + .0003 * g1 + .00018 * g2 + .0002 * g3 - .0004 * nail
    return alb, normal_map(hgt, pp, pp, 1.0)


# ----------------------------------------------------------------------------------------------- gilt carving
def gilt(N=512, seed=21):
    """Worn gold leaf over carved work: a dense, layered tangle of acanthus leaves, scrolls and rosettes (generic enough
    for any carving it is boxed onto; tile ~ 1 m). Albedo: the leaf, brighter on the crowns, red bole where it has rubbed
    through, dark grime packed into the recesses; the normal map carries the carving."""
    rng = np.random.default_rng(seed)
    C = Carver(N, N, ss=2, wrap_y=True); M = C.W
    lvl = 0
    for i in range(70):                         # big scrolling leaves first (the ground of the carving), small on top
        lvl += 1
        cx, cy = rng.uniform(0, M, 2); r0 = rng.uniform(.07, .17) * M * (1 - i / 120)
        th0 = rng.uniform(0, 2 * np.pi)
        sp = spiral(cx, cy, cx + r0 * np.cos(th0), cy + r0 * np.sin(th0), turns=rng.uniform(.8, 1.25), decay=.32,
                    squash=rng.uniform(.75, 1), forward=rng.choice([-1, 1]), n=100)
        n = len(sp)
        C.tube(sp, M * (.018 * (1 - np.linspace(0, 1, n)) + .007), level=lvl, vein=M * .004)
        seg = sp[:int(n * rng.uniform(.5, .75))]
        poly, veins = acanthus(seg, M * rng.uniform(.045, .075), lobes=int(rng.integers(3, 6)))
        lvl += 1; C.poly(poly, level=lvl)
        for v in veins: C.line(v, M * .005)
        C.line(seg, M * .004)
        bx, by = sp[-1]
        lvl += 1; C.tube([(bx, by)], M * rng.uniform(.012, .022), level=lvl)
    for i in range(14):                         # berries / pearls
        lvl += 1; x, y = rng.uniform(0, M, 2)
        C.tube([(x, y)], M * .012, level=lvl)
    mk, rel, ve = C.result(2.2)
    hgt = rel - .25 * ve * mk
    gouge = gnoise(N, N, .8, 4, rng) * .012 + gnoise(N, N, 4, .8, rng) * .012            # chisel marks
    hgt = np.clip(hgt + gouge * mk, 0, None) + .04 * (1 - mk) * (1 + gnoise(N, N, 3, 3, rng) * .3)
    hgt = blur(hgt, .7)
    cav = np.clip((blur(hgt, 5) - hgt) * 5, 0, 1)                                          # recesses
    conv = np.clip((hgt - blur(hgt, 2.5)) * 8, 0, 1)                                       # crowns and edges
    n1 = gnoise(N, N, 2.0, 2.0, rng); n2 = gnoise(N, N, 12, 12, rng)
    col = mix((.50, .35, .15), (.76, .58, .28), np.clip(.2 + .9 * hgt + .1 * n1 + .08 * n2, 0, 1))
    q = N / 5.0; xs = np.arange(N); gx = np.minimum(xs % q, q - xs % q)                  # leaf laid in squares
    lap = (np.clip(1 - gx[None, :] / 1.5, 0, 1) + np.clip(1 - np.roll(gx, 37)[:, None] / 1.5, 0, 1)) * .5
    col = col * (1 - .05 * lap)[..., None]
    rub = np.clip((conv * 1.3 + .45 * n1 + .35 * n2 - 1.1) * 2.2, 0, 1)
    col = mix(col, (.46, .20, .11), rub * .8)                                              # red bole
    col = mix(col, (.74, .68, .55), np.clip(rub - .85, 0, 1) * 1.5)                         # gesso peeping
    dirt = np.clip(cav * 1.3 + (1 - mk) * .8 + .12 * n2, 0, 1)
    col = mix(col, (.13, .09, .05), dirt * .85)                                            # packed grime
    col = mix(col, (.90, .76, .45), np.clip((conv - .45) * 2, 0, 1) * (1 - rub) * .4)
    alb = np.clip(col, 0, 1)
    nrm = normal_map(hgt * .025, N, N, 1.0)                    # tile ~ 1 m: relief up to 2.5 cm
    rough = np.clip(.38 + .35 * dirt + .25 * rub + .05 * n1, 0, 1)
    metal = np.clip(.85 - .8 * rub - .8 * dirt, 0, 1)
    mr = np.stack([np.ones_like(rough), rough, metal], -1)
    return alb, nrm, mr


# ----------------------------------------------------------------------------------------------- frieze tile
def frieze(W=1024, H=256, seed=33, ground='blue'):
    """Painted frieze, 4 m x 1 m: a running acanthus scroll in worn gold on a painted ground, thin gilt fillets at the
    top and bottom, the paint faded aloft, grimy below, rubbed through to the wood here and there."""
    rng = np.random.default_rng(seed)
    pp = W / 4.0
    yy = ((np.arange(H) + .5) / H)[:, None]                     # 0 top .. 1 bottom
    mk, rel, ve = scrollwork(W, int(H * .8), 2, seed)
    pad = (H - mk.shape[0]) // 2
    M = np.zeros((H, W), F); R = np.zeros((H, W), F); V = np.zeros((H, W), F)
    M[pad:pad + mk.shape[0]] = mk; R[pad:pad + mk.shape[0]] = rel; V[pad:pad + mk.shape[0]] = ve
    fil = (np.abs(yy - .045) < .012) | (np.abs(yy - .955) < .012)
    fil = np.broadcast_to(fil, (H, W)).astype(F)
    filr = np.broadcast_to(np.clip(1 - np.minimum(np.abs(yy - .045), np.abs(yy - .955)) / .012, 0, 1), (H, W)).astype(F)
    M = np.maximum(M, fil); R = np.maximum(R, filr * fil)
    gold, rub = gilt_paint(M, R, V, rng, (H, W))
    pn1 = gnoise(H, W, 5, 5, rng); pn2 = gnoise(H, W, 20, 25, rng)
    grounds = {'blue': ((.14, .21, .37), (.30, .37, .48)), 'red': ((.43, .12, .08), (.56, .31, .25))}
    g0, gf = grounds[ground]
    gc = np.asarray(g0, F) * (1 + .1 * pn2 + .05 * pn1)[..., None]
    gc = mix(gc, gf, np.clip(.25 + .2 * pn2 + .3 * (1 - yy), 0, 1) * .5)
    gc = mix(gc, gc * .72, sstep(.7, 1, yy) * .5)
    wood = np.array([.55, .41, .24], F) * (1 + .05 * gnoise(H, W, 1, 40, rng))[..., None]
    wear = np.clip((pn1 * .7 + pn2 * .5 - 1.75) * 2, 0, 1) * (.3 + .7 * sstep(.25, 0, np.minimum(yy, 1 - yy)))
    gc = mix(gc, wood, wear * .8)
    sv = gnoise(H, W, 40, 2.5, rng)
    gc = mix(gc, gc * .65, np.clip((sv - 1) * 1.5, 0, 1) * .5)
    halo = np.clip(blur(M, 1.5) * 1.6 - M, 0, 1)
    gc = mix(gc, gc * .55, halo * .5)
    alb = np.clip(mix(gc, gold, M), 0, 1)
    return alb, (1 - M) * (1 - wear * .5)


# ----------------------------------------------------------------------------------------------- build
def build(tex_dir, variants=False):
    os.makedirs(tex_dir, exist_ok=True)
    cfg = json.load(open(JSON))
    a, n, L = hull_topsides(cfg)
    save(a, f'{tex_dir}/mow_hull_albedo.png'); save(n, f'{tex_dir}/mow_hull_normal.png')
    if variants:
        a, _, _ = hull_topsides(cfg, ground='red'); save(a, f'{tex_dir}/mow_hull_albedo_red.png')
    a, n = deck(); save(a, f'{tex_dir}/mow_deck_albedo.png'); save(n, f'{tex_dir}/mow_deck_normal.png')
    a, n, mr = gilt(); save(a, f'{tex_dir}/mow_gilt_albedo.png'); save(n, f'{tex_dir}/mow_gilt_normal.png')
    save(mr, f'{tex_dir}/mow_gilt_mr.png')
    a, m = frieze(); save(a, f'{tex_dir}/mow_frieze_albedo.png'); save(np.stack([m] * 3, -1), f'{tex_dir}/mow_frieze_mask.png')
    a, _ = frieze(ground='red'); save(a, f'{tex_dir}/mow_frieze_red.png')
    return L


if __name__ == '__main__':
    import sys, time
    t = time.time()
    out = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else os.path.join(HERE, 'tex')
    L = build(out, variants='--variants' in sys.argv)
    print('wrote', out, 'in %.1fs' % (time.time() - t), {k: v for k, v in L.items()})
