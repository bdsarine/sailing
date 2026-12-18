"""Carving, painted work and stern of the c.1760 rated ships (frigate HMS Southampton 1757, 74 HMS Bellona 1760).

Called by tools/blender/build_rated.py after the hull, wales, upperworks, fittings and guns exist:

    import rated_decor
    parts = rated_decor.build(root, J, ctx)    # -> {'stern': obj, 'decor': obj}; iterating it yields the two objects

Two multi-material mesh objects parented to `root`, written in GAME coordinates (x starboard, y up, z bow; metres)
mapped to Blender by ctx.G (G(p) = (-x, -z, y)), so the glTF lands in game space:

  stern  dress of the flat transom the hull draws (blue ground above the tuck): mouldings, painted counter friezes,
         small-paned sash lights (frigate one tier of 5; 74 two tiers of 7 and small poop lights), the 74's ONE open
         stern walk at upper-deck level with a SOLID (panelled) balustrade, columns and a cornice roof, a modest carved
         taffrail with the royal arms of George II (Hanover in the fourth quarter) in worn gilt / yellow ochre, the
         stern lanterns on iron brackets, and the quarter galleries: the frigate's small one-tier closed 'badges' with
         2-3 lights, the 74's two-stage arc-plan galleries with a domed top and finial.
  decor  crowned lion figurehead (rampant, compact) on the knee head, curved head rails and head timbers, cheeks and
         carved trailboards, head gratings, catheads with supporters and lion-face ends, the painted frieze in the blue
         upper strakes with black mouldings, carved hances (scrolls) at the breaks, plain carved frames round the
         quarterdeck barricade ports, hammock nettings (canvas-covered rolls on wooden stanchions), and the decorated
         entry port in the waist.

Restrained c.1760 work (after the 1703/1737 orders): painted rather than carved where possible, no 1660 wreaths.

ctx (see /home/claude/era/hull/CTX.md) supplies the hull surfaces (surf, surf_n, RAIL, CAP, T, blue_y, stem_z, zT, hwT,
transom_n, PORTS, ENTRY, CHANNELS, HEAD, ...), ctx.mat(name) and ctx.G. Any missing entry falls back to a proxy built
from the same JSON tables (the build_manofwar.py formulae), so the module also runs on its own for testing.

UV layout (textures_1760.py): `frieze` faces carry u = s / (5.33 h) (s = z along the side, x across the stern, arc
length along the balustrade; h the band's height, so the 4 m x .75 m tile keeps its ornament round), v = 0 at the
bottom of the band .. 1 at its top. `netting` u = z / 2 along the roll, v = 0 at the rail .. 1 at the top of the roll.
`hull_side` u = z / 4, v = y / 12. Everything else is box-projected in metres (UV_SCALE per material; gilt 1 m).
"""
import math

import bpy  # noqa: I001
from mathutils import Vector


# ================================================================ small helpers


def lt(tab, z):
    """hulls.ts lerpTable: piecewise linear, clamped."""
    if z <= tab[0][0]: return tab[0][1]
    for i in range(1, len(tab)):
        if z <= tab[i][0]:
            z0, v0 = tab[i - 1]; z1, v1 = tab[i]
            return v0 + (v1 - v0) * (z - z0) / (z1 - z0) if z1 > z0 else v1
    return tab[-1][1]


def clamp01(t): return 0. if t < 0 else 1. if t > 1 else t
def lerp(a, b, t): return a + (b - a) * t


def smooth(a, b, x):
    t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t)


def V(*a):
    return Vector(a[0]) if len(a) == 1 else Vector(a)


def _get(ctx, name, default=None):
    if ctx is None: return default
    if isinstance(ctx, dict): return ctx.get(name, default)
    return getattr(ctx, name, default)


# ================================================================ hull surfaces (ctx, or a proxy from the JSON)


class Hull:
    """The surfaces the carving sits on. Every entry comes from ctx when it has it (build_rated.py), else from a proxy
    that follows build_manofwar.py's formulae on the same JSON tables."""

    def __init__(self, J, ctx=None):
        self.J, self.ctx = J, ctx
        st = J['stern']; self.st = st
        self.Z0, self.Z1 = J['Z0'], J['Z1']
        self.YB = J.get('maxBreadthY', 2.2)
        self.XK, self.KH, self.EXT = .22, .45, 1.0
        self.ZSTEM = _get(ctx, 'ZSTEM', self.Z1 + .3)
        self.TUCK = _get(ctx, 'TUCK', st['tuckY'])
        self.TTOP = _get(ctx, 'TTOP', st['transom'][-1][0])
        self.CAP = _get(ctx, 'CAP', .07)
        self.T = _get(ctx, 'T', .3)
        self.ZBOW = J['plan'][-3][0]
        self.head = J['head']
        g = {k: v for k, v in J['GUNS'].items() if not k.startswith('_')}
        self.GUNS = g
        main = [k for k in ('lower', 'upper') if k in g]
        self.main_tiers = main
        self.U = g[main[-1]]                      # the highest main tier (upper deck)
        self.U_HEAD = self.U['y'] + self.U['h'] / 2
        low = g[main[0]]
        self.RAKE_Z = max(low['z']) - .2
        self.AFT_PORT = min(z - t['w'] / 2 for t in g.values() for z in t['z'] if t['y'] - t['h'] / 2 < self.TUCK) - .1 \
            if any(t['y'] - t['h'] / 2 < self.TUCK for t in g.values()) else self.Z0 + 3
        (y0, z0), (y1, z1) = st['transom'][0], st['transom'][-1]
        tn = V(0, -(z1 - z0), -(y1 - y0)).normalized()          # aft, and up as the transom leans aft
        if tn.z > 0: tn = -tn
        self.tn = V(_get(ctx, 'transom_n', tn))
        # bind ctx functions over the proxies
        for name in ('surf', 'surf_n', 'RAIL', 'deck_t', 'stem_z', 'zT', 'hwT', 'sideX', 'blue_y', 'upper_deck', 'dseg'):
            f = _get(ctx, name)
            if callable(f): setattr(self, name, f)
        self.PORTS = _get(ctx, 'PORTS') or self._ports()
        self.ENTRY = _get(ctx, 'ENTRY')
        self.CHANNELS = _get(ctx, 'CHANNELS') or self._channels()
        self.HEAD = _get(ctx, 'HEAD')
        self.SWIVELS = _get(ctx, 'SWIVELS') or J.get('swivels', {}).get('z', [])
        self.proxy = ctx is None or not callable(_get(ctx, 'surf'))

    # ---- proxy tables
    def plan(self, z): return lt(self.J['plan'], z)
    def railHW(self, z): return lt(self.J['railHW'], z)
    def keel(self, z): return lt(self.J['keel'], min(max(z, self.Z0), self.Z1))
    def deck_t(self, z): return lt(self.J['deck'], z)
    def zT(self, y): return lt([[a, b] for a, b in self.st['transom']], y)
    def hwT(self, y): return lt(self.st['halfW'], y)

    def sideX(self, z, y):
        pw, rw, ry = self.plan(z), self.railHW(z), lt(self.J['rail'], z)
        return pw if y <= self.YB else pw - (pw - rw) * min(1, (y - self.YB) / max(.5, ry - self.YB)) ** 1.4

    def _round(self, tab, z):
        wb = lt(tab, self.ZBOW)
        t = clamp01((z - self.ZBOW) / (self.ZSTEM - self.ZBOW))
        return max(self.XK, wb * (1 - t ** 1.8) ** .5)

    def W(self, z): return self.plan(z) if z <= self.ZBOW else self._round(self.J['plan'], z)
    def RW(self, z): return self.railHW(z) if z <= self.ZBOW else min(self._round(self.J['railHW'], z), self.W(z) - .05)

    def RAIL(self, zn):
        if zn < self.Z0: return lerp(lt(self.J['rail'], self.Z0), self.TTOP, clamp01((self.Z0 - zn) / self.EXT))
        return lt(self.J['rail'], min(zn, self.Z1 + .2))

    def side_top(self, z, y):
        pw, rw, ry = self.W(z), self.RW(z), self.RAIL(z)
        return pw - (pw - rw) * min(1, (y - self.YB) / max(.5, ry - self.YB)) ** 1.4

    def nbilge(self, z): return 2.7 - .35 * smooth(.4 * self.Z1, .92 * self.Z1, z) - .45 * smooth(.3 * self.Z0, .75 * self.Z0, z)

    def Hb(self, z, y):
        if y >= self.YB: return self.side_top(z, y)
        r = -self.keel(z) + self.KH; t = clamp01((self.YB - y) / (self.YB - r)); n = self.nbilge(z)
        return self.XK + (self.W(z) - self.XK) * (1 - t ** n) ** (1 / n)

    def x_end(self, y):
        u = clamp01((y + 1.0) / (self.TUCK + 1.0))
        return self.XK + (self.hwT(self.TUCK) - self.XK) * u ** 3.0

    def X(self, z, y):
        h = self.Hb(z, y)
        if y < self.TUCK and z < -5:
            zs = lerp(.3 * self.Z0, self.AFT_PORT, clamp01((y + 2) / 3.4))
            w = smooth(zs, self.Z0, z) ** 1.3
            if w > 0: h += (min(h, self.x_end(y)) - h) * w
        return h

    def zpost(self, y):
        k = self.keel(self.Z0)
        return self.Z0 + (self.zT(self.TUCK) - self.Z0) * clamp01((y + k) / (self.TUCK + k))

    def R(self, y):
        yf = self.keel(self.Z1)
        return self.J['stemRake'] * clamp01((y + yf) / (self.head['y'] + yf)) ** 1.5

    def rakeW(self, z): return clamp01((z - self.RAKE_Z) / (self.Z1 - self.RAKE_Z)) ** 1.7 if z <= self.Z1 else 1.0

    def surf(self, zn, y, side=1):
        if zn < self.Z0:
            q = clamp01((self.Z0 - zn) / self.EXT)
            if y >= self.TUCK: za, xa = self.zT(y), self.hwT(y)
            else: za, xa = self.zpost(y), self.x_end(y)
            x0 = self.X(self.Z0, y)
            return (side * (x0 + (xa - x0) * q ** 1.5), y, self.Z0 + (za - self.Z0) * q)
        return (side * self.X(zn, y), y, zn + self.rakeW(zn) * self.R(y))

    def surf_n(self, zn, y, side=1):
        e = .03
        a, b = V(self.surf(zn - e, y)), V(self.surf(zn + e, y))
        c, d = V(self.surf(zn, y - e)), V(self.surf(zn, y + e))
        n = (b - a).cross(d - c)
        if n.length < 1e-9: return (side, 0, 0)
        n.normalize()
        if n.x < 0: n = -n
        return (n.x * side, n.y, n.z)

    def stem_z(self, y): return self.ZSTEM + self.R(y)

    def blue_y(self, z):
        """Proxy: bottom of the blue upper strakes = top of the sheer rail over the upper-deck ports."""
        return self.U_HEAD + .32

    def _ports(self):
        out = []
        for tier, g in self.GUNS.items():
            for z in g['z']:
                out.append(dict(tier=tier, z=z, y=g['y'], w=g['w'], h=g['h'], z0=z - g['w'] / 2, z1=z + g['w'] / 2,
                                y0=g['y'] - g['h'] / 2, y1=g['y'] + g['h'] / 2, lids=g.get('lids', False)))
        sw = self.J.get('sweeps')
        if sw:
            for z in sw['z']:
                out.append(dict(tier='sweep', z=z, y=sw['y'], w=sw['w'], h=sw['h'], z0=z - sw['w'] / 2, z1=z + sw['w'] / 2,
                                y0=sw['y'] - sw['h'] / 2, y1=sw['y'] + sw['h'] / 2, lids=True))
        return out

    def _channels(self):
        ch = self.J['channels']
        return [dict(name=n, z0=ch[n][0], z1=ch[n][1], y=ch['y'], w=ch['w']) for n in ('fore', 'main', 'mizzen') if n in ch]

    # ---- derived
    def SP(self, zn, y, h=0.0):
        """Starboard planking point at nominal station zn, height y, lifted h along the outward normal."""
        return V(self.surf(zn, y, 1)) + V(self.surf_n(zn, y, 1)) * h

    def N(self, zn, y): return V(self.surf_n(zn, y, 1))

    def x_at(self, z, y):
        """Half-breadth of the planking at REAL station z and height y near the bow (0 forward of the stem)."""
        lo, hi = self.Z1 - 12, self.ZSTEM
        if self.surf(hi, y)[2] <= z: return 0.0
        if self.surf(lo, y)[2] >= z: return abs(self.surf(lo, y)[0])
        for _ in range(28):
            mid = (lo + hi) / 2
            if self.surf(mid, y)[2] < z: lo = mid
            else: hi = mid
        return abs(self.surf((lo + hi) / 2, y)[0])
    def zT_(self, y): return self.zT(y)

    def TP(self, u, y, h=0.0):
        """Transom point: u = x across the stern, y height, h out (aft) from the face."""
        return V(u, y, self.zT(y)) + self.tn * h

    def steps(self):
        """Breaks of the rail: [(za, zb, y_high, y_low, high_aft)]."""
        r = self.J['rail']; out = []
        for (za, ya), (zb, yb) in zip(r, r[1:]):
            if zb - za <= .8 and abs(ya - yb) > .45:
                out.append((za, zb, max(ya, yb), min(ya, yb), ya > yb))
        return out


# ================================================================ mesh accumulator


class Mesh:
    """Game-space vertices and faces (right-handed, CCW = outward), optional explicit UVs per face."""

    def __init__(self, name):
        self.name, self.V, self.F = name, [], []

    def v(self, p):
        self.V.append((float(p[0]), float(p[1]), float(p[2]))); return len(self.V) - 1

    def vs(self, pts): return [self.v(p) for p in pts]

    def f(self, idx, mat, uv=None):
        idx = list(idx)
        if len(idx) > 3 and uv is None:
            idx = [i for k, i in enumerate(idx) if i != idx[k - 1]]
        if len(idx) >= 3: self.F.append((tuple(idx), mat, tuple(uv) if uv else None))

    def f_out(self, idx, mat, centre, uv=None):
        n = newell([self.V[i] for i in idx])
        c = sum((V(self.V[i]) for i in idx), Vector()) / len(idx)
        if n.dot(c - V(centre)) < 0:
            idx = idx[::-1]; uv = uv[::-1] if uv else None
        self.f(idx, mat, uv)

    def mark(self): return len(self.V), len(self.F)

    def mirror(self, mk):
        """Append the port-side mirror image (x -> -x) of everything added since mark `mk`."""
        v0, f0 = mk; n = len(self.V); off = n - v0; fs = self.F[f0:]
        for i in range(v0, n):
            x, y, z = self.V[i]; self.V.append((-x, y, z))
        for idx, mat, uv in fs:
            self.F.append((tuple(i + off for i in reversed(idx)), mat, tuple(reversed(uv)) if uv else None))

    def tris(self): return sum(len(f) - 2 for f, _, _ in self.F)


def newell(pts):
    n = Vector((0, 0, 0))
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]
        n.x += (a[1] - b[1]) * (a[2] + b[2]); n.y += (a[2] - b[2]) * (a[0] + b[0]); n.z += (a[0] - b[0]) * (a[1] + b[1])
    return n


# ================================================================ primitives


def perp(d, ref=None):
    d = d.normalized()
    ref = V(ref) if ref is not None else (V(1, 0, 0) if abs(d.x) < .9 else V(0, 1, 0))
    u = (ref - d * ref.dot(d))
    if u.length < 1e-6: return perp(d)
    u.normalize()
    return u, d.cross(u)


def lathe(m, a, b, prof, seg, mat, ref=None, sx=1.0, sy=1.0, cap0=True, cap1=True, phase=0.0):
    """Surface of revolution along a->b; prof = [(t, r)], r = 0 collapses to a point."""
    a, b = V(a), V(b); d = b - a; L = d.length; d.normalize()
    u, v = perp(d, ref)
    rings = []
    for t, r in prof:
        c = a + d * (t * L)
        if r <= 1e-6: rings.append([m.v(c)])
        else:
            rings.append(m.vs([c + u * (r * sx * math.cos(phase + 2 * math.pi * k / seg)) +
                               v * (r * sy * math.sin(phase + 2 * math.pi * k / seg)) for k in range(seg)]))
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(seg):
            k2 = (k + 1) % seg
            if len(A) == 1 and len(B) == 1: continue
            if len(A) == 1: m.f([A[0], B[k2], B[k]], mat)
            elif len(B) == 1: m.f([A[k], A[k2], B[0]], mat)
            else: m.f([A[k], A[k2], B[k2], B[k]], mat)
    if cap0 and len(rings[0]) > 1: m.f(rings[0][::-1], mat)
    if cap1 and len(rings[-1]) > 1: m.f(rings[-1], mat)


def ellipsoid(m, c, r, mat, d=(0, 1, 0), ref=(1, 0, 0), seg=8, rings=5):
    """r = (r_ref, r_other, r_axis)."""
    c, d = V(c), V(d).normalized()
    prof = [(i / rings, math.sin(math.pi * i / rings)) for i in range(rings + 1)]
    prof[0] = (0, 0); prof[-1] = (1, 0)
    lathe(m, c - d * r[2], c + d * r[2], prof, seg, mat, ref, r[0], r[1])


def tube(m, pts, radii, seg, mat, caps=True, ref=None):
    """Circle swept along a polyline with rotation-minimising frames."""
    pts = [V(p) for p in pts]
    if not isinstance(radii, (list, tuple)): radii = [radii] * len(pts)
    T = []
    for i in range(len(pts)):
        a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
        T.append((b - a).normalized())
    u, _ = perp(T[0], ref)
    rings = []
    for i, p in enumerate(pts):
        if i: u = (u - T[i] * u.dot(T[i])).normalized()
        w = T[i].cross(u)
        r = radii[i]
        if r <= 1e-6: rings.append([m.v(p)]); continue
        rings.append(m.vs([p + u * (r * math.cos(2 * math.pi * k / seg)) + w * (r * math.sin(2 * math.pi * k / seg))
                           for k in range(seg)]))
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(seg):
            k2 = (k + 1) % seg
            if len(A) == 1: m.f([A[0], B[k], B[k2]][::-1], mat)
            elif len(B) == 1: m.f([A[k], A[k2], B[0]], mat)
            else: m.f([A[k], A[k2], B[k2], B[k]], mat)
    if caps:
        if len(rings[0]) > 1: m.f(rings[0][::-1], mat)
        if len(rings[-1]) > 1: m.f(rings[-1], mat)


def area2(pts):
    return sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))


def sweep(m, pts, outs, prof, mat, caps=True, mats=None):
    """Sweep a 2D profile [(a along out, b along t x out)] along pts; outs[i] is the 'out' direction at pts[i]."""
    pts = [V(p) for p in pts]
    if area2(prof) < 0: prof = prof[::-1]; mats = mats[::-1] if mats else None
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(len(pts) - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
        o = V(outs[i]); o = (o - t * o.dot(t)).normalized(); w = t.cross(o)
        rings.append(m.vs([p + o * a + w * b for a, b in prof]))
    n = len(prof)
    for i in range(len(rings) - 1):
        for k in range(n):
            k2 = (k + 1) % n
            m.f([rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]], mats[k] if mats else mat)
    if caps:
        m.f(rings[0][::-1], mat); m.f(rings[-1], mat)
    return rings


def obox(m, c, axes, half, mat, mats=None):
    """Oriented box. axes: 3 unit vectors; half: half sizes. mats: optional 6 materials (-a0,+a0,-a1,+a1,-a2,+a2)."""
    c = V(c); a = [V(x) for x in axes]
    idx = {}
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                idx[(sx, sy, sz)] = m.v(c + a[0] * (sx * half[0]) + a[1] * (sy * half[1]) + a[2] * (sz * half[2]))
    faces = [[(-1, -1, -1), (-1, 1, -1), (-1, 1, 1), (-1, -1, 1)], [(1, -1, -1), (1, -1, 1), (1, 1, 1), (1, 1, -1)],
             [(-1, -1, -1), (-1, -1, 1), (1, -1, 1), (1, -1, -1)], [(-1, 1, -1), (1, 1, -1), (1, 1, 1), (-1, 1, 1)],
             [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1)], [(-1, -1, 1), (-1, 1, 1), (1, 1, 1), (1, -1, 1)]]
    for k, fc in enumerate(faces):
        m.f_out([idx[t] for t in fc], mats[k] if mats else mat, c)


def beam(m, a, b, w, h, mat, up=(0, 1, 0)):
    """Square-ish timber from a to b, w wide (sideways), h deep (along `up` made perpendicular)."""
    a, b = V(a), V(b); d = b - a; L = d.length; d.normalize()
    u = V(up); u = (u - d * u.dot(d)).normalized(); s = d.cross(u)
    obox(m, (a + b) / 2, (d, u, s), (L / 2, h / 2, w / 2), mat)


def inset(pts, d):
    """Miter-inset a CCW polygon by d."""
    n = len(pts); out = []
    for i in range(n):
        p0, p1, p2 = V(*pts[i - 1], 0), V(*pts[i], 0), V(*pts[(i + 1) % n], 0)
        e1 = (p1 - p0); e2 = (p2 - p1)
        if e1.length < 1e-9 or e2.length < 1e-9: out.append(pts[i]); continue
        e1.normalize(); e2.normalize()
        n1 = V(-e1.y, e1.x, 0); n2 = V(-e2.y, e2.x, 0)
        k = 1 + n1.dot(n2)
        off = (n1 + n2) * (d / k) if k > .25 else (n1 + n2).normalized() * d * 2
        if off.length > 2.5 * d: off = off.normalized() * 2.5 * d
        out.append((p1.x + off.x, p1.y + off.y))
    return out


def relief(m, outline, place, depth, mat, bevel=None, side_mat=None, back=False):
    """Raised carving: outline [(u, v)] on a surface place(u, v, h) -> point; straight sides to depth - bevel, then a
    chamfer to the inset front face. back=True also closes the back (free-standing pieces)."""
    pts = list(outline)
    if area2(pts) < 0: pts = pts[::-1]
    o = place(0, 0, 0)
    nrm = place(0, 0, 1) - o
    flip = (place(1, 0, 0) - o).cross(place(0, 1, 0) - o).dot(nrm) < 0
    if flip: pts = [(-u, v) for u, v in pts][::-1]
    P = (lambda u, v, h: place(-u, v, h)) if flip else place
    bevel = depth * .45 if bevel is None else bevel
    sm = side_mat or mat
    base = m.vs([P(u, v, 0) for u, v in pts])
    layers = [base]
    if bevel > 0:
        layers.append(m.vs([P(u, v, depth - bevel) for u, v in pts]))
        layers.append(m.vs([P(u, v, depth) for u, v in inset(pts, bevel)]))
    else:
        layers.append(m.vs([P(u, v, depth) for u, v in pts]))
    n = len(pts)
    for L in range(len(layers) - 1):
        A, B = layers[L], layers[L + 1]
        for k in range(n):
            k2 = (k + 1) % n
            m.f([A[k], A[k2], B[k2], B[k]], sm if L == 0 else mat)
    m.f(layers[-1], mat)
    if back: m.f(base[::-1], sm)


def xf(pts, s=1.0, at=(0, 0), rot=0.0, mirror=False, sy=None):
    """Scale / rotate / mirror (u -> -u) / translate a 2D outline, keeping it CCW."""
    sy = s if sy is None else sy
    c, sn = math.cos(rot), math.sin(rot)
    out = []
    for u, v in pts:
        u, v = u * s, v * sy
        if mirror: u = -u
        out.append((at[0] + u * c - v * sn, at[1] + u * sn + v * c))
    return out[::-1] if mirror else out


# ---------------------------------------------------------------- 2D motifs


def volute(r0=.25, turns=1.15, w0=.1, w1=.035, tail=.35, n=12):
    """C-scroll: a spiral band curling inward, with a straight tapering tail running off along -u."""
    th1 = 2 * math.pi * turns
    b = math.log(3.2) / th1
    cen, wid = [], []
    for i in range(3):
        t = i / 3
        cen.append((-tail * (1 - t), -r0)); wid.append(w1 * .8 + (w0 - w1 * .8) * t)
    for i in range(n + 1):
        th = th1 * i / n
        r = r0 * math.exp(-b * th)
        a = -math.pi / 2 + th
        cen.append((r * math.cos(a), r * math.sin(a))); wid.append(w0 + (w1 - w0) * i / n)
    left, right = [], []
    for i in range(len(cen)):
        a, c = cen[max(0, i - 1)], cen[min(len(cen) - 1, i + 1)]
        tx, ty = c[0] - a[0], c[1] - a[1]; L = math.hypot(tx, ty) or 1
        nx, ny = -ty / L, tx / L
        left.append((cen[i][0] + nx * wid[i] / 2, cen[i][1] + ny * wid[i] / 2))
        right.append((cen[i][0] - nx * wid[i] / 2, cen[i][1] - ny * wid[i] / 2))
    return right + left[::-1]


def leaf(L=.5, w=.14, bend=.08, n=6):
    top, bot = [], []
    for i in range(n + 1):
        t = i / n
        c = (L * t, bend * math.sin(math.pi * t) * t)
        hw = w / 2 * math.sin(math.pi * min(1, t * 1.15)) ** .7 if t < 1 else 0
        top.append((c[0], c[1] + hw)); bot.append((c[0], c[1] - hw))
    return bot + top[::-1][1:-1]


def oval(rx, ry, n=12, cx=0, cy=0):
    return [(cx + rx * math.cos(2 * math.pi * i / n), cy + ry * math.sin(2 * math.pi * i / n)) for i in range(n)]


def rect(u0, v0, u1, v1): return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]


def shield_outline(w=.6, h=.7):
    hw = w / 2; pts = [(-hw, h), (hw, h)]
    for i in range(7):
        a = i / 6
        pts.append((hw * math.cos(a * math.pi / 2) ** .6, h * .45 * (1 - a)))
    pts += [(0, -.02)]
    pts += [(-x, y) for x, y in reversed(pts[2:-1])]
    return pts[::-1]


def crown_outline(w=.5, h=.32):
    hw = w / 2
    return [(-hw, 0), (hw, 0), (hw, h * .35), (hw * .95, h * .75), (hw * .62, h * .5), (hw * .35, h * .95),
            (hw * .12, h * .62), (0, h * 1.12), (-hw * .12, h * .62), (-hw * .35, h * .95), (-hw * .62, h * .5),
            (-hw * .95, h * .75), (-hw, h * .35)]


# Lion rampant facing +u, in a 1 x 1 box (feet at v = 0) -- the supporters of the arms.
LION = [(.20, .30), (.30, .47), (.40, .62), (.44, .76), (.48, .88), (.56, .97), (.66, .99), (.72, 1.0), (.78, .94),
        (.86, .88), (.84, .83), (.78, .80), (.74, .77), (.86, .80), (.97, .83), (.99, .77), (.88, .73), (.74, .69),
        (.86, .64), (.93, .60), (.88, .55), (.70, .56), (.60, .48), (.55, .38), (.60, .30), (.66, .22), (.55, .12),
        (.60, .02), (.42, 0), (.40, .07), (.43, .17), (.34, .24), (.24, .20), (.20, .06), (.26, 0), (.08, 0),
        (.10, .08), (.14, .24), (.10, .30), (.03, .38), (.01, .52), (.05, .66), (.02, .78), (.07, .80), (.10, .68),
        (.07, .52), (.10, .40)]
UNICORN = LION[:4] + [(.47, .86), (.55, .92), (.62, .95), (.72, 1.12), (.70, .95), (.80, .90), (.90, .82), (.88, .78),
                      (.78, .78)] + LION[13:]


# ================================================================ materials / objects


PLACEHOLDER = {  # name: (rgb, roughness, metallic) -- only when neither ctx nor the file has the material
    'gilt': ((.70, .52, .22), .45, .5), 'frieze': ((.10, .17, .38), .7, 0), 'glass': ((.05, .06, .07), .3, 0),
    'wood': ((.72, .62, .5), .7, 0), 'hull_side': ((.55, .40, .22), .75, 0), 'hull_inner': ((.48, .15, .09), .8, 0),
    'port_red': ((.52, .10, .06), .8, 0), 'dark': ((.03, .025, .02), .9, 0), 'iron': ((.06, .06, .07), .45, .6),
    'hull_black': ((.07, .06, .05), .5, 0), 'blue': ((.12, .18, .34), .7, 0), 'netting': ((.66, .62, .52), .9, 0),
    'spar': ((.6, .47, .3), .7, 0), 'hull_bottom': ((.86, .84, .78), .85, 0)}

UV_SCALE = {'gilt': 1.0, 'glass': 1.0, 'wood': 1.5, 'blue': 2.0}   # metres per texture repeat (box projection)


def get_mat(name, ctx=None):
    f = _get(ctx, 'mat')
    if callable(f):
        try:
            m = f(name)
            if m is not None: return m
        except Exception:  # noqa: BLE001
            pass
    mats = _get(ctx, 'MATS')
    if isinstance(mats, dict) and mats.get(name) is not None: return mats[name]
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name)
    col, rough, metal = PLACEHOLDER.get(name, ((.5, .5, .5), .8, 0))
    try: m.use_nodes = True
    except Exception: pass  # noqa: BLE001
    b = m.node_tree.nodes.get('Principled BSDF') if m.node_tree else None
    if b:
        b.inputs['Base Color'].default_value = (*col, 1)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
    m.diffuse_color = (*col, 1)
    return m


def gilt_patches(mat):
    """Centres (UV) of mostly-gold patches of the gilt material's albedo texture (textures_1760 paints carved scroll
    ornament on a dark ground, made for flat panels), and one darker patch. The carving here is real relief, so each
    face samples a small patch: worn leaf varying face to face, grime in the undercuts. None if there is no texture."""
    try:
        import numpy as np
        img = next((n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image), None)
        if img is None or not img.size[0]: return None
        w, h = img.size
        px = np.empty(w * h * 4, dtype=np.float32); img.pixels.foreach_get(px)
        px = px.reshape(h, w, 4)
        lum = px[..., 0] * .35 + px[..., 1] * .5 + px[..., 2] * .15
        r = max(4, w // 24)
        ii = np.pad(lum, ((1, 0), (1, 0))).cumsum(0).cumsum(1)
        box = (ii[2 * r:, 2 * r:] - ii[:-2 * r, 2 * r:] - ii[2 * r:, :-2 * r] + ii[:-2 * r, :-2 * r]) / (2 * r) ** 2
        b = box.copy(); out = []
        for _ in range(4):
            j, i = np.unravel_index(np.argmax(b), b.shape)
            out.append(((i + r + .5) / w, (j + r + .5) / h))
            b[max(0, j - 3 * r):j + 3 * r, max(0, i - 3 * r):i + 3 * r] = -1
        q = np.quantile(box, .35)
        j, i = np.unravel_index(np.argmin(np.abs(box - q)), box.shape)
        return out, ((i + r + .5) / w, (j + r + .5) / h), r / w
    except Exception:  # noqa: BLE001
        return None


def G_default(p):
    return (-p[0], -p[2], p[1])


def to_object(mesh, root, ctx=None, smooth=False):
    """Blender object from game-space geometry. G mirrors, so every face is reversed to stay outward."""
    G = _get(ctx, 'G') or G_default
    names = []
    for _, mt, _ in mesh.F:
        if mt not in names: names.append(mt)
    me = bpy.data.meshes.new(mesh.name)
    me.from_pydata([tuple(G(p)) for p in mesh.V], [], [tuple(reversed(f)) for f, _, _ in mesh.F])
    for nm in names: me.materials.append(get_mat(nm, ctx))
    me.polygons.foreach_set('material_index', [names.index(mt) for _, mt, _ in mesh.F])
    me.polygons.foreach_set('use_smooth', [True] * len(mesh.F))
    uvl = me.uv_layers.new(name='UVMap')
    sc = [UV_SCALE.get(nm, 1.5) for nm in names]
    gp = gilt_patches(me.materials[names.index('gilt')]) if 'gilt' in names else None
    cen = sum((v.co for v in me.vertices), Vector()) / max(1, len(me.vertices))
    for poly, (fidx, mt, uv) in zip(me.polygons, mesh.F):
        if uv is not None and len(uv) == poly.loop_total:
            for li, q in zip(poly.loop_indices, reversed(uv)): uvl.data[li].uv = q
            continue
        if mt == 'gilt' and gp and smooth:
            # one gold patch, mapped continuously round a vertical axis (cylindrical: u round, v up), so the gilt's
            # normal map keeps one orientation over the figure; the seam faces aft, into the ship
            pats, shadow, rad = gp
            cu, cv = pats[0]
            k = rad * .3 / .6
            ang = []
            for li in poly.loop_indices:
                c = me.vertices[me.loops[li].vertex_index].co - cen
                ang.append((math.atan2(c.x, -c.y), c.z))
            if max(a for a, _ in ang) - min(a for a, _ in ang) > math.pi:
                ang = [(a + 2 * math.pi if a < 0 else a, z) for a, z in ang]
            for li, (a, z) in zip(poly.loop_indices, ang):
                uvl.data[li].uv = (cu + a * .15 * k, cv + z * k)
            continue
        if mt == 'gilt' and gp:
            n = poly.normal; ax = max(range(3), key=lambda i: abs(n[i]))
            pats, shadow, rad = gp
            cu, cv = shadow if n.z < -.4 else pats[poly.index % len(pats)]
            pts = [me.vertices[me.loops[li].vertex_index].co for li in poly.loop_indices]
            uvs = [[(c.y, c.z), (c.x, c.z), (c.x, c.y)][ax] for c in pts]
            mu = sum(p[0] for p in uvs) / len(uvs); mv = sum(p[1] for p in uvs) / len(uvs)
            ext = max(max(abs(p[0] - mu), abs(p[1] - mv)) for p in uvs) or 1
            k = min(.08, rad * .8 / ext)
            for li, (u_, v_) in zip(poly.loop_indices, uvs):
                uvl.data[li].uv = (cu + (u_ - mu) * k, cv + (v_ - mv) * k)
            continue
        if mt == 'hull_side':          # contract mapping in game metres
            for li in poly.loop_indices:
                x, y, z = mesh.V[me.loops[li].vertex_index]
                uvl.data[li].uv = (z / 4, y / 12)
            continue
        n = poly.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        k = sc[poly.material_index]
        for li in poly.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            u, v = [(c.y, c.z), (c.x, c.z), (c.x, c.y)][ax]
            uvl.data[li].uv = (u / k, v / k)
    me.validate(); me.update()
    if hasattr(me, 'set_sharp_from_angle') and not smooth: me.set_sharp_from_angle(angle=math.radians(38))
    old = bpy.data.objects.get(mesh.name)
    if old is not None: old.name = mesh.name + '_old'
    ob = bpy.data.objects.new(mesh.name, me)
    coll = root.users_collection[0] if root is not None and root.users_collection else bpy.context.scene.collection
    coll.objects.link(ob)
    if root is not None:
        ob.parent = root
        ob.matrix_parent_inverse = root.matrix_world.inverted()
    return ob


# ================================================================ STERN


class Stern:
    """The dress of the flat transom and the quarter galleries."""

    def __init__(self, H, J):
        self.H, self.J, self.m = H, J, Mesh('stern')
        st = J['stern']; self.st = st
        self.win = [tuple(w) for w in st['windowsY']]
        self.n = st['windows']
        self.gal = st.get('galleries') or []
        self.big = len(self.win) > 1
        self.ytop = H.TTOP
        self.s = 1.0 if self.big else .8                       # carving scale
        # lanterns: (r, body height) by position; the taffrail arch kept under their bowls
        self.lan = []
        # the ensign staff is the game's (rig.ts: from J.FLAG.ensign up 6.4 m, raking .25 aft, 0.17 m thick at the
        # foot): a lantern it would stand through is carried aft on its bracket until it is clear
        ens = J.get('FLAG', {}).get('ensign')
        for x, y, z in st.get('lanterns', []):
            mid = abs(x) < .1
            r, hb = ((.3, .56) if mid else (.25, .46)) if self.big else (.24, .44)
            if ens and abs(x - ens[0]) < r * 1.2 + .2:
                ylo, yhi = y - hb / 2 - .25, y + hb / 2 + .12          # bracket to the dome's shoulder
                if ylo < ens[1] + 6.4 and yhi > ens[1]:
                    ys = min(max(ens[1], ylo), ens[1] + 6.4)
                    zs = ens[2] - .25 * (ys - ens[1]) / 6.4
                    need = r * 1.16 + .085 + .08
                    if abs(z - zs) < need and z > zs - need:
                        z = zs - need
                        print(f'rated_decor: lantern at x {x} moved aft to z {z:.2f}, clear of the ensign staff')
            self.lan.append((x, y, z, r, hb))
        hwt = H.hwT(self.ytop)
        self.a0, self.a1 = .18, (.45 if self.big else .32)
        for x, y, z, r, hb in self.lan:
            room = y - hb / 2 - .2 - self.ytop                     # free height under the lantern's bowl
            f = 1 - min(1, (x / hwt) ** 2)
            if self.a0 + self.a1 * f > room:
                if f > .9: self.a1 = max(.12, (room - self.a0) / f)
                else: self.a0 = max(.1, room - self.a1 * f)
        self.walk = None
        if self.gal and self.big:
            yf = self.gal[0]
            roof = (self.win[0][1] + self.win[1][0]) / 2 if len(self.win) > 1 else yf + 2.1
            self.walk = dict(yf=yf, D=.9 if self.big else .6, hand=1.0, roof=roof)

    # ---------------------------------------------------------------- helpers
    def TPl(self):
        H = self.H
        return lambda u, v, h: H.TP(u, v, h)

    def carve(self, outline, at, s=1.0, depth=.05, mat='gilt', mirror_too=True, rot=0.0, sy=None, bevel=None, back=0.0):
        """Relief on the transom (u = x, v = y) at `at`; mirror_too adds the larboard twin."""
        H = self.H
        pl = lambda u, v, h: H.TP(u, v, h + back)
        relief(self.m, xf(outline, s, at, rot, sy=sy), pl, depth, mat, bevel)
        if mirror_too and abs(at[0]) > 1e-3:
            relief(self.m, xf(outline, s, (-at[0], at[1]), -rot, mirror=True, sy=sy), pl, depth, mat, bevel)

    def band(self, y0, y1, mat, h=.02, margin=.0, n=8):
        """Flat painted plate across the transom between y0 and y1; frieze plates carry u = x / (5.33 h), v = 0..1."""
        H, m = self.H, self.m
        if y1 - y0 < .05: return
        hw0, hw1 = H.hwT(y0) - margin, H.hwT(y1) - margin
        A = [H.TP(-hw0 + 2 * hw0 * i / n, y0, h) for i in range(n + 1)]
        B = [H.TP(-hw1 + 2 * hw1 * i / n, y1, h) for i in range(n + 1)]
        a, b = m.vs(A), m.vs(B)
        k = 5.33 * (y1 - y0)                 # textures_1760: u = z / (5.33 h) keeps the ornament round
        for i in range(n):
            uv = [(A[i].x / k, 0), (A[i + 1].x / k, 0), (B[i + 1].x / k, 1), (B[i].x / k, 1)]
            idx = [a[i], a[i + 1], b[i + 1], b[i]]
            # outward = aft (transom normal)
            if newell([m.V[k] for k in idx]).dot(H.tn) < 0: idx, uv = idx[::-1], uv[::-1]
            m.f(idx, mat, uv if mat == 'frieze' else None)

    def moulding(self, y, hgt=.08, out=.06, mat='gilt', margin=0.0, back=.0):
        """Moulding (rounded profile) straight across the transom at height y."""
        H = self.H; hw = H.hwT(y) - margin
        pts = [H.TP(-hw + 2 * hw * i / 4, y, back) for i in range(5)]
        prof = [(0, -hgt / 2), (out * .7, -hgt / 2), (out, -hgt * .15), (out * .8, hgt * .3), (out * .3, hgt / 2), (0, hgt / 2)]
        sweep(self.m, pts, [H.tn] * len(pts), prof, mat)

    def light(self, ua, ub, y0, y1, cols=3, rows=3, place=None, depth=.02):
        """A small-paned sash light: dark glass, a painted (buff-white) sash frame and glazing bars standing on it."""
        m = self.m
        pl = place or self.TPl()
        relief(m, rect(ua, y0, ub, y1), pl, depth, 'glass', 0, side_mat='wood')
        b, g = .045, .016
        bars = [rect(ua, y0, ub, y0 + b), rect(ua, y1 - b, ub, y1), rect(ua, y0 + b, ua + b, y1 - b),
                rect(ub - b, y0 + b, ub, y1 - b)]
        for c in range(1, cols):
            u = ua + (ub - ua) * c / cols
            bars.append(rect(u - g, y0 + b, u + g, y1 - b))
        for r in range(1, rows):
            y = y0 + (y1 - y0) * r / rows
            bars.append(rect(ua + b, y - g, ub - b, y + g))
        for q in bars:
            relief(m, q, lambda u, v, h: pl(u, v, h + depth), .022, 'wood', 0)

    def pilaster(self, u, y0, y1, w, place=None, depth=.05, mat='blue'):
        """Plain painted pilaster with ochre cap and base blocks."""
        m = self.m
        pl = place or self.TPl()
        relief(m, rect(u - w / 2, y0 + .07, u + w / 2, y1 - .07), pl, depth, mat, .015)
        relief(m, rect(u - w * .65, y0, u + w * .65, y0 + .07), pl, depth + .02, 'gilt', .02)
        relief(m, rect(u - w * .65, y1 - .07, u + w * .65, y1), pl, depth + .02, 'gilt', .02)

    # ---------------------------------------------------------------- build
    def build(self):
        self.counters()
        self.windows()
        if self.walk: self.balcony()
        self.taffrail()
        self.lanterns()
        mk = self.m.mark(); self.quarter_gallery(); self.m.mirror(mk)
        return self.m

    def counters(self):
        """Mouldings across the transom and the painted frieze bands of the counters (blue ground is the hull's)."""
        H = self.H; win = self.win; yt = self.ytop; ty = H.TUCK
        self.moulding(ty + .05, .13, .09, 'hull_black')                            # tuck rail
        lo = (self.walk['yf'] - .3) if self.walk else win[0][0] - .1
        if lo - (ty + .14) > .1:
            self.band(ty + .12, lo, 'frieze')
        for i, (y0, y1) in enumerate(win):
            self.moulding(y0 - .06, .08, .06)
            # the frigate keeps two levels of gilt (the moulding under her lights and the taffrail's); the mouldings
            # over her lights and under the taffrail are plain black
            self.moulding(y1 + .06, .08, .06, 'gilt' if self.big else 'hull_black')
            if i + 1 < len(win):
                a, b = y1 + .12, win[i + 1][0] - .12
                if self.walk and i == 0: continue           # under the balcony roof
                if b - a > .1: self.band(a, min(b, a + .48), 'frieze')
        top = yt - .12
        self.band(max(win[-1][1] + .12, top - .46), top, 'frieze')
        self.moulding(yt - .06, .1, .08, 'gilt' if self.big else 'hull_black')

    def windows(self):
        """Tiers of small-paned sash lights across the transom with plain pilasters between them."""
        H = self.H
        for row, (y0, y1) in enumerate(self.win):
            poop = self.big and row == 2
            hw = H.hwT((y0 + y1) / 2) - (.95 if poop else (.5 if self.big else .42))
            nb = 5 if poop else self.n
            bay = 2 * hw / nb
            pil = .18 if self.big else .15
            lw = min(bay - pil, .75) if poop else bay - pil
            h = y1 - y0
            for i in range(nb):
                uc = -hw + bay * (i + .5)
                cols = max(2, round(lw / .28)); rows = max(2, round(h / .27))
                self.light(uc - lw / 2, uc + lw / 2, y0, y1, cols, rows)
            if not poop:
                for i in range(nb + 1):
                    self.pilaster(-hw + bay * i, y0 - .04, y1 + .04, pil)
            else:
                for i in range(nb):     # small ochre keystones over the poop lights
                    uc = -hw + bay * (i + .5)
                    relief(self.m, [(uc - .09, y1 + .01), (uc + .09, y1 + .01), (uc + .06, y1 + .13), (uc - .06, y1 + .13)],
                           self.TPl(), .05, 'gilt', .015)

    def slab(self, us, ytop, dep, th, top_mat, edge_mat, soffit_mat):
        """Horizontal slab from the transom out to the walk's front curve dep(u); the edge (fascia) carries frieze UVs."""
        H, m = self.H, self.m
        zt = H.zT(ytop)
        F_t = [V(u, ytop, zt - dep(u)) for u in us]; B_t = [H.TP(u, ytop, -.05) for u in us]
        F_b = [V(u, ytop - th, zt - dep(u)) for u in us]; B_b = [H.TP(u, ytop - th, -.05) for u in us]
        ft, bt, fb, bb = m.vs(F_t), m.vs(B_t), m.vs(F_b), m.vs(B_b)
        acc = [0.0]
        for i in range(len(us) - 1): acc.append(acc[-1] + (F_t[i + 1] - F_t[i]).length)
        for i in range(len(us) - 1):
            c = (F_t[i] + B_t[i + 1]) / 2
            m.f_out([bt[i], bt[i + 1], ft[i + 1], ft[i]], top_mat, c - V(0, th / 2, 0))
            m.f_out([bb[i], bb[i + 1], fb[i + 1], fb[i]], soffit_mat, c - V(0, th / 2, 0))
            k = 5.33 * th
            uv = [(acc[i] / k, 0), (acc[i] / k, 1), (acc[i + 1] / k, 1), (acc[i + 1] / k, 0)]
            m.f_out([fb[i], ft[i], ft[i + 1], fb[i + 1]], edge_mat, c - V(0, th / 2, 0),
                    uv if edge_mat == 'frieze' else None)
        for e in (0, len(us) - 1):
            m.f_out([bb[e], fb[e], ft[e], bt[e]], edge_mat if edge_mat != 'frieze' else 'blue', V(0, ytop - th / 2, zt - .3))

    def balcony(self):
        """The 74's one open stern walk at upper-deck level: floor on carved consoles, a SOLID panelled balustrade
        (painted panels between ochre plinth and handrail), plain columns carrying a cornice roof."""
        H, m = self.H, self.m
        w = self.walk; yf, D = w['yf'], w['D']
        hw = H.hwT(yf) + .02
        N = 20
        def dep(u, D=D): return max(.04, D * max(0, 1 - (abs(u) / hw) ** 4) ** .5)
        us = [-hw + 2 * hw * i / N for i in range(N + 1)]
        self.slab(us, yf, dep, .22, 'wood', 'gilt', 'blue')
        # consoles under the floor
        w0 = self.win[0]; hw0 = H.hwT((w0[0] + w0[1]) / 2) - .5
        for k in range(0, self.n + 1, 2):
            u = -hw0 + 2 * hw0 * k / self.n
            d = dep(u) - .05
            if d < .25: continue
            prof = [(0, -.2), (d, -.2), (d * .75, -.27), (d * .35, -.33), (.05, -.42), (0, -.42)]
            relief(m, prof, lambda a, b, h, u=u: V(u - .05 + h, yf + b, H.zT(yf) - a), .1, 'gilt', .025, back=True)
        # solid balustrade along the front, inset from the floor's edge
        def line(u, y): return V(u, y, H.zT(yf) - max(.02, dep(u) - .07))
        hand = w['hand']; th = .08
        acc = [0.0]
        for i in range(N): acc.append(acc[-1] + (line(us[i + 1], yf) - line(us[i], yf)).length)
        ya, yb = yf + .14, yf + hand - .08
        rows = []
        for y in (ya, yb):
            rows.append([m.vs([line(u, y) for u in us]), m.vs([line(u, y) + V(0, 0, th) for u in us])])
        (fa, ba), (fb, bb) = rows
        for i in range(N):
            k = 5.33 * (yb - ya)
            uv = [(acc[i] / k, 0), (acc[i + 1] / k, 0), (acc[i + 1] / k, 1), (acc[i] / k, 1)]
            cc = (line(us[i], yf) + line(us[i + 1], yf)) / 2 + V(0, hand / 2, th / 2)
            m.f_out([fa[i], fa[i + 1], fb[i + 1], fb[i]], 'frieze', cc, uv)   # front: faces aft (-z)
            m.f_out([ba[i], bb[i], bb[i + 1], ba[i + 1]], 'blue', cc)         # back, inboard
        for e, sg in ((0, 1), (N, -1)):
            m.f_out([fa[e], fb[e], bb[e], ba[e]], 'blue', line(us[e] + sg * .5, yf + .5) + V(0, 0, th / 2))
        # plinth and handrail (ochre mouldings)
        pts = [line(u, 0) + V(0, 0, th / 2) for u in us]
        outs = [V(0, 1, 0)] * len(pts)
        sweep(m, [p + V(0, yf + .08, 0) for p in pts], outs, [(-.07, -.09), (-.07, .09), (.07, .1), (.07, -.1)], 'gilt')
        sweep(m, [p + V(0, yf + hand - .04, 0) for p in pts], outs,
              [(-.05, -.08), (-.05, .09), (.02, .1), (.05, .06), (.05, -.08)], 'gilt')
        # raised panel frames on the balustrade face (painted panels between plain dies)
        for k in range(self.n + 1):
            u = -hw0 + 2 * hw0 * k / self.n
            if dep(u) < .2: continue
            p0 = line(u, ya); p1 = line(u, yb)
            nrm = V(0, 0, -1)
            relief(m, rect(-.07, 0, .07, yb - ya), lambda a, b, h, p0=p0: p0 + V(a, b, -h), .03, 'blue', .01)
        # columns carrying the roof (over the window pilasters), and the roof
        roof = w['roof']
        for k in range(self.n + 1):
            u = -hw0 + 2 * hw0 * k / self.n
            if dep(u) < .3: continue
            base = line(u, yf + hand) + V(0, 0, th / 2)
            h = roof - .13 - base.y
            lathe(m, base, base + V(0, h, 0), [(0, .085), (.05, .085), (.07, .06), (.15, .055), (.85, .045), (.92, .065),
                                               (1, .075)], 8, 'gilt')
        self.slab(us, roof + .1, lambda u: dep(u) * .96 + .04, .24, 'wood', 'frieze', 'blue')
        self.roof_y = roof

    def arch(self, u):
        yt = self.ytop; hw = self.H.hwT(yt)
        return yt + self.a0 + self.a1 * (1 - min(1, (u / hw) ** 2))

    def taffrail(self):
        """Modest carved taffrail: a low arched board over the transom top (painted blue, ochre moulding along the
        arch, scroll ends) with the royal arms of George II in the middle, standing on the upper counter."""
        H, m = self.H, self.m
        yt = self.ytop; hw = H.hwT(yt) + .02
        us = [-hw + 2 * hw * i / 16 for i in range(17)]
        outline = [(-hw, yt + .05), (hw, yt + .05)] + [(u, self.arch(u)) for u in us[::-1]]
        relief(m, outline, lambda u, v, h: H.TP(u, v, h - .05), .2, 'blue', 0, side_mat='gilt', back=True)
        pts = [H.TP(u, self.arch(u) - .01, 0) for u in us]
        sweep(m, pts, [H.tn] * len(pts), [(-.05, -.06), (.17, -.06), (.2, 0), (.17, .05), (-.05, .05)], 'gilt')
        s = self.s
        k = self.a0 + self.a1
        # scroll ends at the corners (the 'quarter pieces', restrained)
        self.carve(volute(.16, 1.1, .08, .03, .12), (hw - .2, yt + .2), max(.6, k / .7), .06, rot=math.pi, back=.15)
        self.carve(leaf(.5, .13, .06), (hw - .75, yt + .14), s, .04, rot=-.12, back=.15)
        # the arms: Garter, quartered shield (England-Scotland / France / Ireland / Hanover), crown, supporters
        y0 = yt - .38 * s
        sa = s * (1.05 if self.big else 1.15)
        def A(ol, at, depth, mat, bevel, sc=1.0, mirror=False):
            relief(m, xf(ol, sc * sa, (at[0] * sa, y0 + at[1] * sa), mirror=mirror), lambda u, v, h: H.TP(u, v, h + .15),
                   depth, mat, bevel)
        A(oval(.36, .4, 16), (0, .3), .04, 'frieze', .012)
        A(oval(.36, .4, 16), (0, .3), .016, 'gilt', 0)
        A(shield_outline(.46, .54), (0, .04), .065, 'gilt', .02)
        q = [((-.2, .3), (-.02, .55)), ((.02, .3), (.2, .55)), ((-.18, .08), (-.02, .28)), ((.02, .08), (.18, .28))]
        for kq, ((qa, qb), (qc, qd)) in enumerate(q):
            A(rect(qa, qb, qc, qd), (0, 0), .078 + .008 * (kq % 2), 'frieze' if kq in (1, 2) else 'gilt', .01)
        A(crown_outline(.36, .26), (0, .7), .075, 'gilt', .025)
        A(LION, (-.86, -.02), .08, 'gilt', .03, sc=.58)
        A(UNICORN, (.86, -.02), .08, 'gilt', .03, sc=.58, mirror=True)
        # compartment: a scroll bracket under the arms
        A([(-.6, -.06), (.6, -.06), (.5, .02), (-.5, .02)], (0, 0), .06, 'gilt', .02)

    def lanterns(self):
        """Stern lanterns: glazed octagonal bodies with domed tops and a finial, on curved iron brackets from the
        taffrail."""
        H, m = self.H, self.m
        for x, y, z, r, hb in self.lan:
            c = V(x, y, z)
            bot, top = c - V(0, hb * .5, 0), c + V(0, hb * .5, 0)
            ytaf = self.arch(x)
            bl = max(.08, min(.22, bot.y - ytaf - .06))
            lathe(m, bot - V(0, bl, 0), bot, [(0, 0), (.25, r * .35), (.7, r * .85), (1, r * 1.02)], 8, 'gilt',
                  cap0=False, phase=math.pi / 8)
            lathe(m, bot, top, [(0, r), (1, r * 1.1)], 8, 'glass', cap0=False, cap1=False, phase=math.pi / 8)
            lathe(m, top, top + V(0, .36 * hb / .5, 0), [(0, r * 1.16), (.12, r * 1.16), (.25, r * .9), (.6, r * .5),
                                                        (.85, r * .2), (.9, .04), (.95, .06), (1, 0)], 8, 'gilt',
                  phase=math.pi / 8)
            for i in range(8):
                a = 2 * math.pi * i / 8 + math.pi / 8
                d = V(math.cos(a), 0, math.sin(a))
                tube(m, [bot + d * (r * 1.01), top + d * (r * 1.12)], .02, 4, 'gilt', caps=False)
            # iron bracket: from the taffrail's inboard face, up and aft under the bowl
            fz = H.zT(ytaf) + .14
            s = [V(x, ytaf - .3, fz)]
            for i in range(1, 7):
                t = i / 6
                s.append(V(x, ytaf - .3 + (bot.y - bl * .5 - ytaf + .3) * t,
                           fz + (z - fz) * t ** 1.5 + .25 * math.sin(math.pi * t)))
            tube(m, s, .03, 5, 'iron')

    # ---------------------------------------------------------------- quarter gallery (starboard; mirrored)
    def qg_span(self):
        """Nominal z range of the quarter gallery: J.quarterGallery.z, with its fore end kept clear of the ports it
        would cover and, if that leaves it short, carried aft round the quarter onto the counter (zn < Z0)."""
        H = self.H
        qg = self.st['quarterGallery']
        za, zf = qg['z']; ya, yt = qg['y']
        for p in H.PORTS:
            if p['tier'] == 'sweep': continue
            if p['y1'] > ya - .3 and p['y0'] < yt and p['z0'] < zf + .1 and p['z1'] > za:
                zf = min(zf, p['z0'] - .12)
        want = 2.1 if self.big else 1.8
        if zf - za < want: za = max(H.Z0 - .85, zf - want)
        return za, zf

    def quarter_gallery(self):
        H, m = self.H, self.m
        qg = self.st['quarterGallery']
        ya, yt = qg['y']; out = qg['out']
        za, zf = self.qg_span()
        self.qg_z = (za, zf)
        stages = self.win[:qg.get('stages', 1)]
        NP = 7
        zs = [za + (zf - za) * i / (NP - 1) for i in range(NP)]
        prof = [math.sin(math.pi * i / (NP - 1)) ** .55 for i in range(NP)]
        zc = (za + zf) / 2
        sz = [H.surf(z, ya) for z in zs]

        def P(i, y, extra=0.0, k=1.0, kz=1.0):
            zn = zc + (zs[i] - zc) * kz
            o = (out * prof[i] + extra * (.35 + .65 * prof[i])) * k
            return V(H.surf(zn, y, 1)) + V(H.surf_n(zn, y, 1)) * (o - .02)

        def row(y, extra=0.0, k=1.0, kz=1.0): return [P(i, y, extra, k, kz) for i in range(NP)]

        def loft(rows, mat):
            R = [m.vs(r) for r in rows]
            for j in range(len(R) - 1):
                for i in range(NP - 1):
                    m.f([R[j][i], R[j + 1][i], R[j + 1][i + 1], R[j][i + 1]], mat)
            return R

        # heights: bottom moulding at ya, a moulding under and over each stage's lights, the cornice, then the top
        rings = []      # (y0, y1, bulge) mouldings
        walls = []      # (y0, y1)
        y = ya
        cuts = [ya]
        for (w0, w1) in stages:
            cuts += [w0 - .12, w1 + .1]
        top_c = stages[-1][1] + (.32 if self.big else .3)          # top of the cornice
        cuts.append(top_c)
        rings.append((ya, ya + .16, .09))
        for (w0, w1) in stages:
            rings.append((w0 - .15, w0 - .05, .06))
            rings.append((w1 + .04, w1 + .14, .06))
        rings.append((top_c - .14, top_c, .1))
        ys = sorted(set([round(a, 4) for a, b, e in rings] + [round(b, 4) for a, b, e in rings]))
        # walls between mouldings
        prev = ys[0]
        for a, b, e in rings:
            if a > prev + .01: walls.append((prev, a))
            prev = b
        for a, b in walls: loft([row(a), row(b)], 'blue')
        for a, b, e in rings:
            loft([row(a, 0), row(a, e), row((a + b) / 2, e * 1.15), row(b, e), row(b, 0)], 'gilt')
        # the top: a small carved cap (frigate) or a dome with a waist and finial (74)
        if self.big:
            ks = [(0, 1.0, 1.0), (.06, .9, .93), (.14, .94, .95), (.3, .86, .86), (.5, .68, .68), (.68, .48, .5),
                  (.84, .26, .28), (.95, .1, .12), (1, .04, .05)]
            hdome = max(.6, yt - top_c)
        else:
            ks = [(0, 1.0, 1.0), (.2, .82, .9), (.45, .62, .72), (.7, .38, .46), (.9, .16, .2), (1, .05, .06)]
            hdome = .42
        tops = [row(top_c + hdome * t, .08 * kk, kk, kz) for t, kk, kz in ks]
        R = loft(tops, 'blue')                                  # painted (lead-covered) cap, ochre ribs
        apex = sum(tops[-1], Vector()) / NP
        tip = m.v(apex + V(0, .02, 0))
        for i in range(NP - 1): m.f([R[-1][i], R[-1][i + 1], tip], 'gilt')
        # ochre ribs on the dome
        if True:
            for i in ((1, 3, 5) if self.big else (2, 4)):
                tube(m, [V(t[i]) + V(H.surf_n(zs[i], top_c, 1)) * .02 for t in tops], .035, 4, 'gilt', caps=False)
        fh = .55 if self.big else .3
        fr = .1 if self.big else .07
        lathe(m, apex - V(0, .05, 0), apex + V(0, fh, 0), [(0, fr), (.2, fr * 1.4), (.35, fr * .7), (.55, fr * 1.2),
                                                         (.72, fr * .55), (.85, fr * .8), (1, 0)], 8, 'gilt')
        # pendant drop under the gallery
        zd = zc; yd = ya - (.75 if self.big else .5)
        q = V(H.surf(zd, yd, 1)) + V(H.surf_n(zd, yd, 1)) * (out * .45)
        rows = []
        for t in (0, .3, .6, .85, 1):
            kk = 1 - t ** .9
            yy = ya - (ya - yd) * t ** 1.1
            r = []
            for i in range(NP):
                p = P(i, ya, .09 * (1 - t))
                r.append(q + (V(p.x, yy, p.z) - V(q.x, yy, q.z)) * kk + V(0, yy - q.y, 0))
            rows.append(r)
        loft(rows[::-1], 'gilt')
        dp = sum(rows[-1], Vector()) / NP
        lathe(m, dp - V(0, .3 * self.s, 0), dp + V(0, .03, 0), [(0, 0), (.25, .06), (.5, .045), (.75, .08), (1, .1)], 8, 'gilt')
        # lights on the middle faces of each stage
        segs = [1, 2, 3, 4] if self.big else [2, 3]
        if not self.big and (zf - za) > 1.6: segs = [1, 2, 3, 4]
        for (w0, w1) in stages:
            for i in segs:
                def place(s_, y_, h, i=i):
                    a, b = P(i, y_), P(i + 1, y_)
                    e = b - a; L = e.length
                    nrm = V(H.surf_n((zs[i] + zs[i + 1]) / 2, y_, 1)); nrm = (nrm - e * (nrm.dot(e) / (L * L))).normalized()
                    return a + e * (s_ / L) + nrm * (h + .004)
                L = (P(i + 1, (w0 + w1) / 2) - P(i, (w0 + w1) / 2)).length
                mg = .07
                if L - 2 * mg < .15: continue
                cols = max(2, round((L - 2 * mg) / .25)); rows_ = max(2, round((w1 - w0) / .27))
                self.light(mg, L - mg, w0, w1, cols, rows_, place=place, depth=.015)
        # back closure above the side (seen from inboard over the rail)
        back = [P(0, y) for y in (ya, top_c)] + [apex] + [P(NP - 1, y) for y in (top_c, ya)] + [dp]
        idx = m.vs([V(p.x - .02, p.y, p.z) for p in back])
        m.f_out(idx, 'blue', V(30, (ya + yt) / 2, zc))


# ================================================================ DECOR


class Decor:
    def __init__(self, H, J, stern=None):
        self.H, self.J, self.m = H, J, Mesh('decor')
        self.hd = J['head']
        self.big = J.get('kind') == 'seventyfour' or len(J['stern']['windowsY']) > 1
        self.s = 1.0 if self.big else .8
        self.qg_z = getattr(stern, 'qg_z', None)
        self.qg_y = J['stern']['quarterGallery']['y']
        self.entry = self.choose_entry()

    def build(self):
        m = self.m
        self.m = self.lion_mesh = Mesh('decor_lion')
        self.lion()
        self.m = m
        mk = m.mark()
        self.frieze()
        self.hances()
        self.qd_frames()
        self.nettings()
        self.entry_port()
        self.head()
        self.cathead()
        m.mirror(mk)
        return m

    # ------------------------------------------------------------ obstacles on the side
    def holes(self):
        """Rectangles (z0, z1, y0, y1) the painted work must stay off (starboard, nominal z)."""
        H = self.H; out = []
        for p in H.PORTS:
            out.append((p['z0'] - .03, p['z1'] + .03, p['y0'] - .03, p['y1'] + .03, p['tier']))
        if self.qg_z:
            out.append((self.qg_z[0] - 2, self.qg_z[1] + .08, self.qg_y[0] - .9, self.qg_y[1] + 1.6, 'qg'))
        e = self.entry
        if e and e.get('z0') is not None and e.get('y0') is not None:
            out.append((e['z0'] - .35, e['z1'] + .35, e['y0'] - .1, e['y1'] + .6, 'entry'))
        for c in H.CHANNELS:
            out.append((c['z0'] - .15, c['z1'] + .15, c['y'] - .22, c['y'] + .05, 'channel'))
        return out

    # ------------------------------------------------------------ painted frieze and mouldings
    def band_edges(self, z):
        H = self.H
        top = H.RAIL(z) - .10 - .02
        bot = max(H.blue_y(z) + .03, top - (.46 if self.big else .36))
        return bot, top

    def frieze(self):
        """Painted frieze plates (material `frieze`, u = z/2, v 0..1 bottom to top) in the blue upper strakes under
        the rail cap, cut round the barricade ports, the channels, the entry port and the quarter gallery, with
        black half-round mouldings along its top and bottom."""
        H, m = self.H, self.m
        za = H.Z0 + .1
        zb = self.hd['z0'] - .35
        holes = self.holes()
        knots = [p[0] for p in self.J['rail']] + [p[0] for p in self.J['deck']]
        zs = set()
        z = za
        while z < zb: zs.add(round(z, 3)); z += .5
        zs.add(round(zb, 3))
        for k in knots:
            if za < k < zb: zs.add(round(k, 3)); zs.add(round(k - .02, 3)); zs.add(round(k + .02, 3))
        for h in holes:
            for k in (h[0], h[1]):
                if za < k < zb: zs.add(round(k, 3))
        zs = sorted(zs)
        lift = .012
        segs = []                  # (z, bottom, top) pieces for the mouldings
        for i in range(len(zs) - 1):
            z0, z1 = zs[i], zs[i + 1]
            zm = (z0 + z1) / 2
            b0, t0 = self.band_edges(z0); b1, t1 = self.band_edges(z1)
            if t0 - b0 < .09 or t1 - b1 < .09: continue
            pieces = [(0.0, 1.0)]
            for (hz0, hz1, hy0, hy1, tier) in holes:
                if not (hz0 - 1e-4 <= zm <= hz1 + 1e-4): continue
                bm, tm = (b0 + b1) / 2, (t0 + t1) / 2
                v0, v1 = (hy0 - bm) / (tm - bm), (hy1 - bm) / (tm - bm)
                if v1 <= 0 or v0 >= 1: continue
                np_ = []
                for a, b in pieces:
                    if v0 > a + .05: np_.append((a, min(b, v0)))
                    if v1 < b - .05: np_.append((max(a, v1), b))
                pieces = [(a, b) for a, b in np_ if b - a > .04]
            for a, b in pieces:
                pts = [(z0, lerp(b0, t0, a)), (z1, lerp(b1, t1, a)), (z1, lerp(b1, t1, b)), (z0, lerp(b0, t0, b))]
                idx = m.vs([H.SP(zz, yy, lift) for zz, yy in pts])
                k = 5.33 * (.46 if self.big else .36)
                uv = [(z0 / k, a), (z1 / k, a), (z1 / k, b), (z0 / k, b)]
                m.f_out(idx, 'frieze', H.SP(zm, lerp((b0 + b1) / 2, (t0 + t1) / 2, (a + b) / 2), -1), uv)
            full = pieces == [(0.0, 1.0)]
            segs.append((z0, z1, full and True, pieces))
        # mouldings: top along the band's top edge, bottom along its bottom edge, each broken where the band is
        for edge in ('top', 'bot'):
            run = []
            def flush():
                if len(run) >= 2:
                    pts = [H.SP(zz, yy, lift) for zz, yy in run]
                    outs = [H.N(zz, yy) for zz, yy in run]
                    sweep(m, pts, outs, [(0, -.03), (.025, -.028), (.04, 0), (.025, .028), (0, .03)], 'hull_black')
                run.clear()
            for z0, z1, full, pieces in segs:
                ok = any((b > .99) if edge == 'top' else (a < .01) for a, b in pieces)
                if not ok: flush(); continue
                for zz in (z0, z1):
                    b_, t_ = self.band_edges(zz)
                    y = t_ + .015 if edge == 'top' else b_ - .015
                    if run and abs(run[-1][0] - zz) < 1e-6: continue
                    if run and zz - run[-1][0] > .6: flush()
                    run.append((zz, y))
            flush()

    # ------------------------------------------------------------ hances
    def hances(self):
        """Carved scroll pieces softening the breaks of the rail (quarterdeck, forecastle, the 74's poop): a quarter-
        round board above the low rail against the end of the high bulwark, a volute at its foot."""
        H, m = self.H, self.m
        CAP = H.CAP
        for za, zb, yh, yl, hi_aft in H.steps():
            if zb > self.hd['z0'] - .6: continue
            zh = za if hi_aft else zb
            d = 1 if hi_aft else -1
            yl2 = yl + CAP
            dy = yh + CAP - yl2
            L = .55 + .35 * dy
            prof = [(-d * .08, yh + CAP - .02)]
            for k in range(1, 10):
                t = k / 9
                prof.append((d * L * t, yl2 + (dy - .02) * math.cos(t * math.pi / 2) ** 1.4))
            prof += [(d * (L + .06), yl2 - .02), (-d * .08, yl2 - .02)]
            prof2 = [(zh + a, b) for a, b in prof]
            xs = H.surf(zh + d * .2, yl2, 1)[0]
            relief(m, prof2, lambda u, v, h: V(xs - .12 + h, v, u), .17, 'gilt', .035, back=True)
            pl = lambda u, v, h: V(xs + .05 + h, v, u)
            sc = min(1.0, .55 + .35 * dy)
            relief(m, xf(volute(.17, 1.1, .075, .03, .05), sc, (zh + d * (L - .1 * sc), yl2 + .2 * sc),
                         rot=math.pi / 2 if hi_aft else -math.pi / 2, mirror=not hi_aft), pl, .06, 'gilt', .025)
            ang = -math.atan2(dy * .7, L * .8)
            relief(m, xf(leaf(L * .6, .12, .04), 1, (zh + d * .12, yh + CAP - .2),
                         rot=ang if hi_aft else math.pi - ang, sy=1 if hi_aft else -1), pl, .045, 'gilt', .02)

    # ------------------------------------------------------------ quarterdeck port frames
    def qd_frames(self):
        """Plain painted surrounds round the quarterdeck barricade ports: a slim black lining, no carving and no gilt
        (gilt port wreaths and frames were a 17th-century touch; by 1757-60 the barricade ports were plain)."""
        H, m = self.H, self.m
        for p in H.PORTS:
            if p['tier'] != 'quarterdeck': continue
            z, y, w, h = p['z'], p['y'], p['w'], p['h']
            pl = lambda u, v, hh, z=z, y=y: H.SP(z + u, y + v, hh + .01)
            a, b, bw = w / 2 + .005, h / 2 + .005, .045
            for q in (rect(-a - bw, -b - bw, a + bw, -b), rect(-a - bw, b, a + bw, b + bw),
                      rect(-a - bw, -b, -a, b), rect(a, -b, a + bw, b)):
                relief(m, q, pl, .022, 'hull_black', .008)

    # ------------------------------------------------------------ hammock nettings
    def netting_ranges(self):
        H = self.H
        steps = H.steps()
        out = []
        for za, zb in self.J['nettings']['z']:
            for sa, sb, *_ in steps:
                if sa - .15 < za < sb + .15: za = sb + .15
                if sa - .15 < zb < sb + .15: zb = sa - .15
            if self.qg_z and za < self.qg_z[0]: pass
            za = max(za, H.Z0 + .15)
            zb = min(zb, self.hd['z0'] - .4)
            if zb - za > .8: out.append((za, zb))
        return out

    def nettings(self):
        """Hammock nettings: the rolled hammocks stowed on the rail tops under painted canvas hammock cloths
        (material `netting`; u = z, v round the section), on plain wooden stanchions with a top rail (no iron
        cranes in 1760)."""
        H, m = self.H, self.m
        h = self.J['nettings']['h']
        Wd = .55 if self.big else .48
        sec = [(.5, 0), (.53, .3), (.52, .62), (.46, .82), (.32, .95), (.12, 1.0), (-.12, .99), (-.32, .93), (-.45, .8),
               (-.5, .6), (-.5, .3), (-.48, 0)]
        per = [0.0]
        for i in range(len(sec) - 1):
            per.append(per[-1] + math.hypot((sec[i + 1][0] - sec[i][0]) * Wd, (sec[i + 1][1] - sec[i][1]) * h))
        per = [p / per[-1] for p in per]
        for za, zb in self.netting_ranges():
            n = max(2, int((zb - za) / .4))
            zs = [za + (zb - za) * i / n for i in range(n + 1)]
            rows = []
            for z in zs:
                yr = H.RAIL(z)
                xo = H.surf(z, yr, 1)[0] + .05
                y0 = yr + H.CAP
                xc = xo - Wd / 2
                rows.append([V(xc + a * Wd, y0 + b * h, z) for a, b in sec])
            R = [m.vs(r) for r in rows]
            for j in range(len(R) - 1):
                for i in range(len(sec) - 1):
                    idx = [R[j][i], R[j + 1][i], R[j + 1][i + 1], R[j][i + 1]]
                    uv = [(zs[j] / 2, sec[i][1]), (zs[j + 1] / 2, sec[i][1]), (zs[j + 1] / 2, sec[i + 1][1]), (zs[j] / 2, sec[i + 1][1])]
                    c = V((rows[j][0].x + rows[j][-1].x) / 2, rows[j][0].y + h * .45, zs[j])
                    m.f_out(idx, 'netting', c, uv)
            for j, sgn in ((0, -1), (len(R) - 1, 1)):            # rounded-off ends
                c = sum(rows[j], Vector()) / len(sec)
                tip = m.v(c + V(0, -h * .05, sgn * .12))
                for i in range(len(sec) - 1):
                    m.f_out([R[j][i], R[j][i + 1], tip], 'netting', c - V(0, 0, sgn * .3),
                            [(zs[j] / 2, sec[i][1]), (zs[j] / 2, sec[i + 1][1]), (zs[j] / 2 + sgn * .06, .6)])
            # stanchions and the top rail
            ns = max(2, round((zb - za) / 1.25))
            tops = []
            for k in range(ns + 1):
                z = za + .1 + (zb - za - .2) * k / ns
                yr = H.RAIL(z)
                xo = H.surf(z, yr, 1)[0] + .05
                yt = yr + H.CAP + h + .06
                obox(m, V(xo + .03, (yr + H.CAP + yt) / 2, z), ((1, 0, 0), (0, 1, 0), (0, 0, 1)),
                     (.03, (yt - yr - H.CAP) / 2, .035), 'wood')
                tops.append(V(xo + .03, yt - .02, z))
            if len(tops) >= 2:
                sweep(m, tops, [V(1, 0, 0)] * len(tops), [(-.03, -.03), (.03, -.03), (.03, .03), (-.03, .03)], 'wood')

    # ------------------------------------------------------------ entry port
    def choose_entry(self):
        """ctx.ENTRY if the hull gives it; else (proxy) the waist gap between two upper-deck ports nearest forward of
        the main channel whose steps clear every port below."""
        H = self.H
        if H.ENTRY: return dict(H.ENTRY)
        main = next((c for c in H.CHANNELS if c['name'] == 'main'), None)
        gw = self.J.get('gangways', {}).get('z', [H.Z0 / 3, H.Z1 / 3])
        U = sorted(H.U['z'])
        best = None
        for a, b in zip(U, U[1:]):
            for k in range(41):
                zc = lerp(a, b, k / 40)
                if not (gw[0] + .8 < zc < gw[1] - .8): continue
                if main and main['z0'] - .5 < zc < main['z1'] + .5: continue
                hw = .36
                if zc - hw < a + H.U['w'] / 2 + .08 or zc + hw > b - H.U['w'] / 2 - .08: continue
                clear = min([abs(zc - p['z']) - p['w'] / 2 - .22 for p in H.PORTS if p['y'] < H.U['y'] - .2] + [9])
                if clear < 0: continue
                score = abs(zc - (main['z1'] + 1.5 if main else 0)) - min(clear, .3)
                if best is None or score < best[0]: best = (score, zc)
        if best is None: return None
        zc = best[1]
        y0 = (H.upper_deck(zc) if hasattr(H, 'upper_deck') and callable(getattr(H, 'upper_deck', None))
              else lt(self.J['deck'], zc)) + .05
        if not self.big: return dict(z=zc, zs=zc, y0=None, proxy=True)
        return dict(z=zc, z0=zc - .38, z1=zc + .38, y0=y0, y1=y0 + 1.6, zs=zc, proxy=True)

    def entry_port(self):
        """74: a modest decorated entry port (plain ochre pilasters, an entablature and a small segmental pediment
        with a crown). Frigate: a pair of turned entering stanchions on the rail at the gangway. In proxy mode also
        the steps up the side (the real hull has its own)."""
        H, m = self.H, self.m
        e = self.entry
        if not e: return
        zc = e['z']
        if e.get('proxy'):          # steps up the side (the hull makes them when ctx is given)
            ytop = (e['y0'] - .15) if e.get('y0') else H.RAIL(zc) - .35
            y = .6
            while y < ytop:
                if not any(p['z0'] - .3 < zc < p['z1'] + .3 and p['y0'] - .1 < y < p['y1'] + .1 for p in H.PORTS):
                    pl = lambda u, v, h, y=y: H.SP(zc + u, y + v, h)
                    relief(m, rect(-.25, -.04, .25, .04), pl, .09, 'wood', .02)
                y += .33
            if e.get('y0'):
                relief(m, rect(-.38, e['y0'], .38, e['y1']), lambda u, v, h: H.SP(zc + u, v, h + .005), .01, 'dark', 0)
        if e.get('y0') is not None and e.get('z0') is not None:
            z0, z1, y0, y1 = e['z0'], e['z1'], e['y0'], e['y1']
            hw = (z1 - z0) / 2
            pl = lambda u, v, h: H.SP(zc + u, v, h + .008)
            px = hw + .07
            for s in (-1, 1):
                relief(m, rect(s * px - .065, y0 - .02, s * px + .065, y1), pl, .06, 'gilt', .02)
                relief(m, rect(s * px - .09, y0 - .08, s * px + .09, y0 + .04), pl, .08, 'gilt', .025)
            we = px + .14
            relief(m, rect(-we, y1, we, y1 + .17), pl, .09, 'gilt', .03)                      # entablature
            relief(m, rect(-we - .03, y1 + .17, we + .03, y1 + .23), pl, .11, 'gilt', .03)     # cornice
            yb = y1 + .23
            arc = [((we - .02) * math.cos(t), yb + .26 * math.sin(t)) for t in [math.pi * i / 10 for i in range(11)]]
            ring_ = arc + [((we - .14) * math.cos(t), yb + .15 * math.sin(t)) for t in [math.pi * i / 10 for i in range(10, -1, -1)]]
            relief(m, ring_, pl, .09, 'gilt', .03)                                             # segmental pediment
            relief(m, xf(crown_outline(.26, .16), 1, (0, yb + .01)), pl, .07, 'gilt', .02)     # small crown
        else:   # frigate: entering stanchions on the rail cap either side of the gangway's entering place
            yr = H.RAIL(zc) + H.CAP
            for dz in (-.42, .42):
                x = H.surf(zc + dz, yr, 1)[0] - .08
                b = V(x, yr, zc + dz)
                lathe(m, b, b + V(0, .95, 0), [(0, .06), (.08, .06), (.12, .045), (.5, .035), (.8, .04), (.86, .055),
                                               (.92, .05), (1, 0)], 8, 'wood')
                ellipsoid(m, b + V(0, 1.0, 0), (.06, .06, .06), 'gilt', seg=6, rings=4)

    # ------------------------------------------------------------ the head
    def head_info(self):
        """ctx.HEAD, or a proxy from J.head: knee outline, its head (top), platform_y."""
        H = self.H
        if H.HEAD: return H.HEAD
        hd = self.hd
        ytop = hd['y'] + .05
        ybot = -.3
        zst = H.stem_z(ytop)
        knee = []
        for i in range(9):
            t = i / 8; y = lerp(ybot, ytop, t)
            knee.append((H.stem_z(y) + (hd['z1'] - zst) * t ** 1.8 + .1 * math.sin(math.pi * t), y))
        knee += [(zst - .1, ytop)] + [(H.stem_z(y) - .1, y) for y in (lerp(ybot, ytop, .5), ybot)]
        return dict(knee=knee, top=(hd['z1'] - .15, ytop), platform_y=hd['y'], z0=hd['z0'], z1=hd['z1'], proxy=True)

    def plat_w(self, z):
        """Half-width of the head grating at real station z (as build_rated builds it), 0 outside it."""
        H = self.H; HI = self.head_info(); hy = HI.get('platform_y', self.hd['y'])
        zp0 = H.stem_z(hy) - .25; hz = HI['top'][0] - .5
        kw = .26 if self.big else .2
        hw0 = abs(H.surf(H.Z1 - .3, hy)[0]) * .8
        plat = [(zp0, hw0), (lerp(zp0, hz, .45), hw0 * .62), (lerp(zp0, hz, .8), hw0 * .32), (hz, kw + .05)]
        if z < zp0: return hw0
        return lt(plat, z)

    def rail_curve(self, k, n=34):
        """Head rail k (0 = upper): an S-sweep in profile and a hugging curve in plan. It leaves the bow just forward of
        the cathead's supporter, runs down along the bow planking (fastened to it), curving down through the stem to
        its lowest point over the head grating, then sweeps up forward into the back of the figure (the upper rail)
        or into the knee of the head under it (the lower rails). In plan it lies on the bow, then follows the edge of
        the head grating in to the knee. Points (starboard)."""
        H = self.H; hd = self.hd; HI = self.head_info()
        tz, ty = HI['top']
        py = HI.get('platform_y', hd['y'])
        fx, fy, fz = hd['figurehead']
        nr = 3 if self.big else 2
        kw = .26 if self.big else .2
        r = self.rail_r(k)
        s = self.s
        q = k / max(1, nr - 1)                                       # 0 upper .. 1 lowest
        # start on the bow, just forward of the cathead and under it
        ya = hd['catheadY'] - (.42 + (.95 if self.big else .75) * q) * s
        A = H.SP(hd['catheadZ'] + (.5 + .45 * q) * s, ya, r + .02)
        # the lowest point: a little forward of the stem's face, over the grating
        zst = H.stem_z(py + .5)
        zl = zst + (.3 + .25 * q) * s
        yl = py + (.5 - .38 * q) * s
        # the fore end: the upper rail into the back of the figure (at its shoulders), the lower ones into the knee
        if k == 0: zf, yf = min(fz, tz) - .48 * s, max(fy + .12 * s, ty + .85 * s)
        else: zf, yf = tz - (.42 + .3 * q) * s, ty + (.5 - .35 * q) * s
        # profile: horizontal at the bow, curving down (concave) to an inflection, flattening at the low point
        # (convex), then rising ever more steeply into the head: a cubic Hermite through four points
        zi = lerp(A.z, zl, .55); yi = lerp(ya, yl, .62)
        knots = [(A.z, ya, 0.), (zi, yi, -1.5 * (ya - yl) / (zl - A.z)), (zl, yl, 0.), (zf, yf, 2.4 * (yf - yl) / (zf - zl))]

        def prof_y(z):
            for (z0, y0, m0), (z1, y1, m1) in zip(knots, knots[1:]):
                if z <= z1 or (z1, y1, m1) == knots[-1]:
                    h = z1 - z0; t = min(1, max(0, (z - z0) / h))
                    return ((2 * t ** 3 - 3 * t * t + 1) * y0 + (t ** 3 - 2 * t * t + t) * h * m0 +
                            (-2 * t ** 3 + 3 * t * t) * y1 + (t ** 3 - t * t) * h * m1)
        flare = (.1 - .08 * q) * s                                   # the upper rails stand a little further out
        xf_ = kw + r + .015
        pts = []
        for i in range(n + 1):
            t = i / n
            t2 = t ** .85                                            # a little closer spacing toward the head
            z = lerp(A.z, zf, t2)
            y = prof_y(z)
            xb = H.x_at(z, y)
            xp = self.plat_w(z) + r + .03 + flare * (1 - t2)
            # leave the bow smoothly: a soft maximum of the planking and the grating edge, closing to the knee at the end
            xs = (max(xb + r + .025, .01) ** 8 + xp ** 8) ** .125
            w = smooth(.82, 1.0, t2)
            x = lerp(xs, xf_, w)
            x = max(x, xb + r + .025, xf_)
            pts.append(V(x, y, z))
        # light smoothing (keep the ends)
        for _ in range(2):
            pts = [pts[0]] + [V(max((pts[i - 1].x + 2 * pts[i].x + pts[i + 1].x) / 4, H.x_at(pts[i].z, pts[i].y) + r + .02),
                                (pts[i - 1].y + 2 * pts[i].y + pts[i + 1].y) / 4, pts[i].z) for i in range(1, n)] + [pts[-1]]
        return pts

    def rail_r(self, k): return (.075 if k == 0 else .06) * (1.15 if self.big else 1)

    def head(self):
        """Curved head rails, head timbers, cheeks and carved trailboards on the knee, head gratings (starboard)."""
        H, m = self.H, self.m
        hd = self.hd; HI = self.head_info()
        tz, ty = HI['top']
        py = HI.get('platform_y', hd['y'])
        nr = 3 if self.big else 2
        rails = [self.rail_curve(k) for k in range(nr)]
        for k, pts in enumerate(rails):
            tube(m, pts, self.rail_r(k), 8, 'hull_black')
        # head timbers: standing on the grating's edge, up past the lower rails to the upper rail, raking a little
        # forward like the stem (3 on the frigate, 4 on the 74), between the stem and the knee's head
        def at_z(pts, z):
            for p0, p1 in zip(pts, pts[1:]):
                if p0.z <= z <= p1.z:
                    t = (z - p0.z) / max(1e-6, p1.z - p0.z); return p0.lerp(p1, t)
            return pts[-1] if z > pts[-1].z else pts[0]
        zst = H.stem_z(py + .3)
        zend = rails[0][-1].z - .35 * self.s
        nt = 4 if self.big else 3
        for j in range(nt):
            zt = lerp(zst + .15, zend, j / (nt - 1))
            top = at_z(rails[0], zt)
            zb = zt - .12
            xb_ = max(self.plat_w(zb) - .02, (.26 if self.big else .2) + .06)
            base = V(xb_, py - .02, zb)
            top = V(top.x - .01, top.y + .03, top.z)
            beam(m, base, top, .1 if self.big else .085, .12 if self.big else .1, 'hull_black', up=(1, 0, 0))
        # cheeks: from the bow planking forward along the knee's side; the trailboard between them
        kx = .26 if self.big else .2              # the knee's half-thickness (build_rated: kw)
        zst = H.stem_z(ty)
        cheeks = [ty - .22, ty - (.95 if self.big else .75)]
        for yc in cheeks:
            pts, outs = [], []
            for zn in (H.Z1 - 1.8 * self.s, H.Z1 - 1.2 * self.s, H.Z1 - .7 * self.s, H.Z1 - .3):
                p = H.SP(zn, yc, .02)
                if p.x > kx + .02: pts.append(p); outs.append(H.N(zn, yc))
            z_end = tz - (.45 if yc == cheeks[0] else 1.0) * self.s
            for zz in (H.stem_z(yc) + .05, (H.stem_z(yc) + z_end) / 2, z_end):
                pts.append(V(kx + .02, yc, zz)); outs.append(V(1, 0, 0))
            sweep(m, pts, outs, [(-.02, -.07), (.06, -.06), (.09, 0), (.06, .06), (-.02, .07)], 'hull_black')
        # trailboard
        z0t = H.stem_z(ty) + .05; z1t = tz - .6 * self.s
        yb, ytb = cheeks[1] + .06, cheeks[0] - .06
        L = z1t - z0t
        if L > .3:
            tb = [(0, yb), (L, yb + (ytb - yb) * .45), (L, ytb), (0, ytb)]
            pl = lambda u, v, h: V(kx + .005 + h, v, z0t + u)
            relief(m, tb, pl, .015, 'frieze', 0)
            # a restrained scroll run: one volute at the after end and a trail of leaves forward
            hh = ytb - yb
            relief(m, xf(volute(.16, 1.1, .065, .025, .2), hh / .5, (.28 * hh / .5, (yb + ytb) / 2 + .02)), pl, .045, 'gilt', .018)
            u = .55 * hh / .5
            while u < L - .2:
                relief(m, xf(leaf(.36, .1, .04), hh / .55, (u, (yb + ytb) / 2 + .02 * math.sin(u * 5)), rot=.1), pl, .04, 'gilt', .016)
                u += .38 * hh / .55
        # head gratings: a grid of slats either side of the knee, between the knee and the lowest rail
        if HI.get('proxy'):          # (the hull builds the grating when ctx.HEAD is given)
            low = rails[-1]
            def rail_x(z):
                best = min(low, key=lambda p: abs(p.z - z)); return best.x
            za, zb = H.stem_z(py) - .1, tz - .5 * self.s
            if zb - za > .3:
                nz = max(2, int((zb - za) / .14))
                for i in range(nz + 1):                         # bars across (x)
                    z = za + (zb - za) * i / nz
                    xr = max(kx + .1, min(rail_x(z) - .04, H.surf(H.Z1 - .9, py, 1)[0] if z < H.Z1 else 9))
                    obox(m, V((kx + xr) / 2, py, z), ((1, 0, 0), (0, 1, 0), (0, 0, 1)), ((xr - kx) / 2, .025, .022), 'wood')
                for xk in (.35, .55, .75, .95, 1.15):           # bars fore and aft, below
                    zz = [z for z in (za + (zb - za) * i / 8 for i in range(9)) if rail_x(z) - .06 > xk]
                    if len(zz) >= 2:
                        obox(m, V(xk, py - .045, (zz[0] + zz[-1]) / 2), ((1, 0, 0), (0, 1, 0), (0, 0, 1)),
                             (.025, .025, (zz[-1] - zz[0]) / 2 + .02), 'wood')

    def cat_frame(self):
        """Cathead: the point where it leaves the side, and its direction (out, a little forward and up)."""
        H = self.H; hd = self.hd
        cz, cy = hd['catheadZ'], hd['catheadY']
        p = H.SP(cz, cy, 0)
        a = math.radians(32)
        d = V(math.cos(a), .1, math.sin(a)).normalized()
        return p, d

    def cathead(self):
        """Cathead standing out from the bow with a supporter under it and a carved lion's face on its end."""
        H, m = self.H, self.m
        p, d = self.cat_frame()
        sz = .36 if self.big else .3
        Lout = 1.65 if self.big else 1.3
        a, b = p - d * .9, p + d * Lout
        beam(m, a, b, sz, sz, 'wood')
        # sheaves in its end
        u = d.cross(V(0, 1, 0)).normalized(); w = u.cross(d).normalized()
        for k in (-1, 1):
            c = b - d * .3 + u * (k * .07)
            relief(m, rect(-.022, -.16, .022, .16), lambda s_, t_, h, c=c: c + u * s_ + d * t_ + w * (sz / 2 + h - .005),
                   .01, 'dark', 0)
        # supporter: a curved knee from the side below up under the cathead
        q0 = H.SP(self.hd['catheadZ'] + .25, self.hd['catheadY'] - (1.15 if self.big else .95), .02)
        q2 = p + d * (.65 * Lout) - V(0, sz / 2 - .02, 0)
        q1 = V(q0.x + .15, q2.y - .25, (q0.z + q2.z) / 2)
        pts = [q0.lerp(q1, t) if t < 1 else q1 for t in (0, .5, 1)] + [q1.lerp(q2, t) for t in (.5, 1)]
        tube(m, pts, [.08, .085, .09, .09, .08], 6, 'wood')
        # lion's face on the end
        pl = lambda s_, t_, h: b + u * s_ + w * t_ + d * h
        sc = sz / .36
        relief(m, oval(.2 * sc, .2 * sc, 12), lambda s_, t_, h: pl(s_, t_, h - .02), .07, 'gilt', .025)          # mane
        relief(m, oval(.12 * sc, .115 * sc, 10, 0, .01), pl, .1, 'gilt', .035)                                    # face
        relief(m, [(-.05 * sc, -.1 * sc), (.05 * sc, -.1 * sc), (.03 * sc, -.01), (-.03 * sc, -.01)], pl, .13, 'gilt', .03)
        for k in (-1, 1):
            relief(m, oval(.04 * sc, .05 * sc, 6, k * .11 * sc, .12 * sc), pl, .08, 'gilt', .02)

    # ------------------------------------------------------------ the figurehead
    def lion(self):
        """Crowned lion rampant on the knee head, leaping forward over the cutwater (the English convention of the
        1750s): compact and upright, hind legs braced on the knee head, forepaws raised, a heavy ruffled mane, the head
        looking ahead under a crown, the tail curled up along the back. Worn gilt / yellow ochre (material gilt).
        Built round and fine enough to take smooth normals (its own object, joined into decor: no hard edges, the gilt
        mapped continuously over it), so it reads as carving close to, not as facets."""
        m = self.m
        HI = self.head_info()
        fx, fy, fz = self.hd['figurehead']
        tz, ty = HI['top']
        s = max(.7, min(1.3, (fy - ty) / .75))
        S = lambda x, y, z: V(x, y, z) * s
        G_ = 'gilt'
        base = V(0, ty + .04, tz)
        lean = math.radians(52)
        ax = V(0, math.sin(lean), math.cos(lean))
        u, v = perp(ax, (1, 0, 0))                    # u across (x), v up-and-back
        hip = base + S(0, .4, -.18)
        chest = hip + ax * (.68 * s)
        # body: lean loins swelling to a deep chest
        lathe(m, hip - ax * (.2 * s), chest + ax * (.12 * s),
              [(0, .02 * s), (.05, .12 * s), (.14, .19 * s), (.3, .2 * s), (.45, .2 * s), (.62, .25 * s), (.78, .3 * s),
               (.9, .29 * s), (.97, .2 * s), (1, .06 * s)], 16, G_, ref=(1, 0, 0), sx=.82, sy=1.0)
        # mane: a heavy hood round the neck and behind the head, ruffled by two rows of locks trailing back
        mc = chest + ax * (.06 * s) + S(0, .06, -.03)
        ellipsoid(m, mc, (.29 * s, .31 * s, .25 * s), G_, d=ax, ref=(1, 0, 0), seg=16, rings=10)
        for row, (nl, rr, back, sz) in enumerate(((12, .24, .06, 1.0), (10, .19, .2, .85))):
            for k in range(nl):
                a = 2 * math.pi * (k + .5 * row + .5) / nl
                if math.sin(a) < -.75: continue                           # none under the chin
                p = mc + (u * math.cos(a) * .9 + v * math.sin(a)) * (rr * s) - ax * (back * s)
                d = (-ax * 1.1 + (u * math.cos(a) + v * math.sin(a)) * .8).normalized()
                ellipsoid(m, p, (.095 * s * sz, .075 * s * sz, .15 * s * sz), G_, d=d, seg=8, rings=6)
        # head, thrust forward out of the mane, looking ahead and a little down
        hd = V(0, -.15, 1).normalized()
        hc = mc + S(0, .1, .2)
        ellipsoid(m, hc, (.155 * s, .165 * s, .18 * s), G_, d=hd, seg=16, rings=10)
        ellipsoid(m, hc + hd * (.15 * s) + S(0, -.05, 0), (.105 * s, .085 * s, .11 * s), G_, d=hd, seg=12, rings=7)  # muzzle
        ellipsoid(m, hc + hd * (.1 * s) + S(0, -.15, 0), (.075 * s, .05 * s, .085 * s), G_, d=hd, seg=10, rings=5)    # jaw
        ellipsoid(m, hc + hd * (.25 * s) + S(0, -.03, 0), (.045 * s, .032 * s, .03 * s), 'dark', d=hd, seg=8, rings=4)  # nose
        for sg in (-1, 1):
            ellipsoid(m, hc + S(sg * .12, .13, -.04), (.04 * s, .055 * s, .03 * s), G_, d=(0, 1, 0), seg=8, rings=5)   # ears
            ellipsoid(m, hc + hd * (.135 * s) + S(sg * .07, .065, 0), (.026 * s, .02 * s, .02 * s), 'dark', d=hd, seg=6, rings=4)
            ellipsoid(m, hc + hd * (.15 * s) + S(sg * .075, .085, -.01), (.05 * s, .018 * s, .03 * s), G_,   # brows
                      d=hd, ref=(1, 0, 0), seg=8, rings=4)
            ellipsoid(m, hc + hd * (.17 * s) + S(sg * .06, -.06, 0), (.05 * s, .045 * s, .06 * s), G_, d=hd, seg=8, rings=5)  # whisker pads
        # crown: band, five rounded fleurons, arched cap, orb
        cb = hc + S(0, .12, -.02)
        lathe(m, cb, cb + S(0, .08, 0), [(0, .135 * s), (.15, .148 * s), (.5, .152 * s), (.85, .148 * s), (1, .14 * s)], 16, G_)
        for k in range(5):
            a = 2 * math.pi * k / 5 + .3
            ellipsoid(m, cb + S(.135 * math.cos(a), .12, .135 * math.sin(a)), (.035 * s, .055 * s, .025 * s), G_,
                      d=(0, 1, 0), ref=(-math.sin(a), 0, math.cos(a)), seg=8, rings=5)
        ellipsoid(m, cb + S(0, .1, 0), (.11 * s, .075 * s, .11 * s), G_, d=(0, 1, 0), seg=14, rings=6)
        ellipsoid(m, cb + S(0, .2, 0), (.035 * s, .035 * s, .035 * s), G_, seg=8, rings=5)
        # forelegs raised forward, paws out (one higher than the other): smooth limbs, a bend at the elbow
        sh_ = chest - ax * (.06 * s) + S(0, -.1, .02)
        for sg, lift in ((1, .1), (-1, -.02)):                       # reaching forward, clear of the face
            a = sh_ + S(sg * .17, 0, 0)
            b = a + S(sg * .05, .02 + lift * .5, .3)
            c = b + S(sg * .02, .08 + lift, .22)
            path = [a, a.lerp(b, .5) + S(0, -.02, 0), b, b.lerp(c, .5) + S(0, -.01, .02), c]
            tube(m, path, [.11 * s, .095 * s, .08 * s, .072 * s, .066 * s], 12, G_)
            ellipsoid(m, a, (.12 * s, .12 * s, .13 * s), G_, d=(0, .3, 1), seg=10, rings=6)                    # shoulder
            ellipsoid(m, c + S(0, .04, .04), (.08 * s, .07 * s, .095 * s), G_, d=(0, .5, 1), seg=12, rings=7)
        # haunches and hind legs braced on the knee head
        for sg in (-1, 1):
            th = hip + S(sg * .16, .02, .02)
            ellipsoid(m, th, (.13 * s, .23 * s, .2 * s), G_, d=(0, .8, .6), seg=14, rings=8)
            knee = th + S(sg * .04, -.12, .22)
            hock = th + S(sg * .05, -.3, -.08)
            foot = V(sg * .15 * s, base.y + .04, hock.z + .1 * s)
            path = [th + S(0, .04, .04), knee, knee.lerp(hock, .5) + S(0, 0, .03), hock, foot]
            tube(m, path, [.11 * s, .088 * s, .075 * s, .066 * s, .056 * s], 10, G_)
            ellipsoid(m, foot + S(0, 0, .07), (.065 * s, .05 * s, .11 * s), G_, d=(0, 0, 1), seg=10, rings=6)
        # tail curled up along the back, with a tuft
        t0 = hip - ax * (.15 * s) + S(0, .03, 0)
        ctl = [(0, 0), (-.08, -.1), (.06, -.2), (.3, -.2), (.46, -.08), (.5, .04)]
        path = []
        for i in range(len(ctl) - 1):                                   # a smoother curl: midpoints between the knots
            path.append(t0 + S(0, *ctl[i])); path.append(t0 + S(0, (ctl[i][0] + ctl[i + 1][0]) / 2, (ctl[i][1] + ctl[i + 1][1]) / 2))
        path.append(t0 + S(0, *ctl[-1]))
        tube(m, path, [s * (.05 - .02 * i / (len(path) - 1)) for i in range(len(path))], 8, G_)
        ellipsoid(m, path[-1] + S(0, .03, .07), (.065 * s, .055 * s, .11 * s), G_, d=(0, .3, 1), seg=10, rings=6)
        # the carved bracket on the knee head it stands on
        lathe(m, base + S(0, -.25, -.3), base + S(0, .03, .18), [(0, .07), (.15, .09), (.3, .11), (.55, .13), (.75, .14), (.9, .135), (1, .12)],
              14, G_, sx=1.0, sy=.6)


# ================================================================ entry point


class Parts(dict):
    """{'stern': obj, 'decor': obj}; iterating yields the objects (build_rated.py iterates the result)."""

    def __iter__(self): return iter(list(self.values()))


def build(root, J, ctx=None):
    """Make the `stern` and `decor` objects (multi-material, game coordinates mapped by ctx.G) parented to `root`."""
    H = Hull(J, ctx)
    st = Stern(H, J)
    sm = st.build()
    dc = Decor(H, J, st)
    dm = dc.build()
    out = Parts(stern=to_object(sm, root, ctx), decor=to_object(dm, root, ctx))
    lm = dc.lion_mesh
    if lm.F:                              # the figurehead: smooth all over, the gilt mapped continuously; joined into decor
        lo = to_object(lm, root, ctx, smooth=True)
        dob = out['decor']
        with bpy.context.temp_override(active_object=dob, selected_editable_objects=[dob, lo], object=dob):
            bpy.ops.object.join()
        dm_tris = dm.tris() + lm.tris()
    else: dm_tris = dm.tris()
    print(f'rated_decor ({J.get("kind")}): stern {sm.tris()} tris, decor {dm_tris} tris (lion {lm.tris()}), total {sm.tris() + dm_tris}'
          f'{" (proxy hull)" if H.proxy else ""}')
    return out
