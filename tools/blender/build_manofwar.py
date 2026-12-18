"""Build the man-of-war (an English two-decked third rate of about 1660, 58 guns) procedurally in Blender and export
it for the game.

Run (no Blender UI needed, uses the `bpy` package):
    python tools/blender/build_manofwar.py      # writes public/models/manofwar.glb + models/manofwar.blend

Every number comes from src/game/manofwar.json (the single source of truth, read live): hull lines (plan, railHW, rail,
deck, keel, maxBreadthY, stemRake, stern, beakhead), the gun ports (GUNS), masts, yards, bowsprit and flag. The topsides
are exactly hulls.ts C.sideX(z, y) above maxBreadthY; below it the hull rounds down to the keel (full round bilges,
a fine run aft into a round tuck under the flat upper transom, a bluff bow with a raking stem).

All geometry is written in GAME coordinates (x starboard, y up, z toward the bow, metres; waterline y = 0) and mapped
to Blender by G() (as build_sloop.py), so the glTF lands exactly in game space.

glb parts (directly under the root): hull, wales, upperworks, deck_fittings, rudder, masts, yard_fore, yard_main,
yard_mizzen, guns_S, guns_P, flag_mast_head (empty), plus stern and decor from mow_decor.py (if present).
"""
import json
import math
import os
import random
import sys

import bpy  # noqa: I001  (bpy must load before bmesh)
import bmesh

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
J = json.load(open(os.path.join(ROOT, 'src', 'game', 'manofwar.json')))
TEX = os.path.join(HERE, 'tex')


# ---------------------------------------------------------------- tables
def lt(tab, z):
    """hulls.ts lerpTable: piecewise linear, clamped."""
    if z <= tab[0][0]: return tab[0][1]
    for i in range(1, len(tab)):
        if z <= tab[i][0]:
            z0, v0 = tab[i - 1]; z1, v1 = tab[i]
            return v0 + (v1 - v0) * (z - z0) / (z1 - z0)
    return tab[-1][1]


def clamp01(t): return 0. if t < 0 else 1. if t > 1 else t
def lerp(a, b, t): return a + (b - a) * t
def smooth(a, b, x):
    t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t)


Z0, Z1 = J['Z0'], J['Z1']
YB = J.get('maxBreadthY', 2.6)
XK = .22                      # half-width of keel, stem and sternpost at the rabbet
KH = .45                      # depth of the keel below the rabbet
T = .3                        # thickness of the side (bulwarks, port linings)
STN = J['stern']; TUCK = STN['tuckY']
ZSTEM = Z1 + .3               # the stem column: both sides close onto the stem timber
EXT = 1.0                     # nominal length of the counter columns (aft of Z0)
GUNS = {k: v for k, v in J['GUNS'].items() if not k.startswith('_')}


def plan(z): return lt(J['plan'], z)
def railHW(z): return lt(J['railHW'], z)
def keel(z): return lt(J['keel'], min(max(z, Z0), Z1))
def deck_t(z): return lt(J['deck'], z)
def zT(y): return lt([[a, b] for a, b in STN['transom']], y)          # transom centre line z(y)
def hwT(y): return lt(STN['halfW'], y)
TTOP = STN['transom'][-1][0]                                       # height of the top of the transom


def sideX(z, y):
    """hulls.ts C.sideX exactly."""
    pw, rw, ry = plan(z), railHW(z), lt(J['rail'], z)
    return pw if y <= YB else pw - (pw - rw) * min(1, (y - YB) / max(.5, ry - YB)) ** 1.4


ZBOW = J['plan'][-3][0]       # from here forward the bow rounds in to the stem (a bluff, round bow, not a wedge)


def _round_bow(tab, z):
    wb = lt(tab, ZBOW)
    t = clamp01((z - ZBOW) / (ZSTEM - ZBOW))
    return max(XK, wb * (1 - t ** 1.8) ** .5)


def W(z): return plan(z) if z <= ZBOW else _round_bow(J['plan'], z)
def RW(z): return railHW(z) if z <= ZBOW else min(_round_bow(J['railHW'], z), W(z) - .05)


def RAIL(zn):
    if zn < Z0: return lerp(lt(J['rail'], Z0), TTOP, clamp01((Z0 - zn) / EXT))
    return lt(J['rail'], min(zn, Z1))


def side_top(z, y):
    pw, rw, ry = W(z), RW(z), RAIL(z)
    return pw - (pw - rw) * min(1, (y - YB) / max(.5, ry - YB)) ** 1.4


# deck segments (poop, quarterdeck, waist, forecastle, head): found from the steps in the deck table
def _segments():
    d = J['deck']; cuts = []
    for (za, ya), (zb, yb) in zip(d, d[1:]):
        if zb - za <= .6 and abs(yb - ya) > .8: cuts.append((za, zb))
    segs, lo = [], -99.
    for za, zb in cuts:
        segs.append((lo, za, (za + zb) / 2)); lo = zb
    segs.append((lo, 99., 99.))
    return segs, [(a + b) / 2 for a, b in cuts]


SEGS, BOUNDS = _segments()         # SEGS: (plateau lo, plateau hi, segment end); BOUNDS: z of the bulkheads
SEG_NAMES = ['poop', 'quarterdeck', 'waist', 'forecastle', 'head'][:len(SEGS)]


def seg_of(z):
    for i, b in enumerate(BOUNDS):
        if z < b: return i
    return len(BOUNDS)


def dseg(zn, i=None):
    """The weather deck height at zn (flat across the steps; the bulkheads stand at BOUNDS)."""
    if i is None: i = seg_of(zn)
    lo, hi, _ = SEGS[i]
    return deck_t(min(max(zn, lo, Z0), hi))


WAIST = SEG_NAMES.index('waist')


def upper_deck(z):
    """The upper (gun) deck: the waist deck, carried on fore and aft under the quarterdeck and forecastle."""
    lo, hi, _ = SEGS[WAIST]
    return deck_t(min(max(z, lo), hi)) + .012 * (max(0, lo - z) + max(0, z - hi))


# ---------------------------------------------------------------- hull lines
def nbilge(z): return 2.7 - .35 * smooth(8, 18, z) - .45 * smooth(-8, -19, z)
def rabbet(z): return -keel(z) + KH


def Hb(z, y):
    if y >= YB: return side_top(z, y)
    r = rabbet(z); t = clamp01((YB - y) / (YB - r)); n = nbilge(z)
    return XK + (W(z) - XK) * (1 - t ** n) ** (1 / n)


AFT_PORT = min(z - g['w'] / 2 for g in GUNS.values() for z in g['z'] if g['y'] - g['h'] / 2 < TUCK) - .1


def x_end(y):
    """Half-breadth of the aftmost station below the tuck: the round tuck narrowing into the sternpost."""
    u = clamp01((y + 1.0) / (TUCK + 1.0))
    return XK + (hwT(TUCK) - XK) * u ** 3.0


def blendW(z, y):
    zs = lerp(-7.5, AFT_PORT, clamp01((y + 2) / 3.4))
    return smooth(zs, Z0, z) ** 1.3


def X(z, y):
    h = Hb(z, y)
    if y < TUCK and z < -5:
        w = blendW(z, y)
        if w > 0: h += (min(h, x_end(y)) - h) * w
    return h


def zpost(y):
    """The sternpost (the after end of the planking below the tuck)."""
    k = keel(Z0)
    return Z0 + (zT(TUCK) - Z0) * clamp01((y + k) / (TUCK + k))


def R(y):
    yf = keel(Z1) - KH * 0
    return J['stemRake'] * clamp01((y + yf) / (J['beakhead']['y'] + yf)) ** 1.5


RAKE_Z = max(GUNS['lower']['z']) - .2


def rakeW(z): return clamp01((z - RAKE_Z) / (Z1 - RAKE_Z)) ** 1.7 if z <= Z1 else 1.0


def surf(zn, y, side=1):
    """Outer planking point at nominal station zn and height y (z warped round the counter and up the stem)."""
    if zn < Z0:
        q = clamp01((Z0 - zn) / EXT)
        if y >= TUCK: za, xa = zT(y), hwT(y)
        else: za, xa = zpost(y), x_end(y)
        x0 = X(Z0, y)
        return (side * (x0 + (xa - x0) * q ** 1.5), y, Z0 + (za - Z0) * q)
    return (side * X(zn, y), y, zn + rakeW(zn) * R(y))


def surf_n(zn, y, side=1):
    """Outward normal of the planking (numerical)."""
    e = .03
    a = surf(zn - e, y); b = surf(zn + e, y); c = surf(zn, y - e); d = surf(zn, y + e)
    n = norm(cross(sub(b, a), sub(d, c)))
    if n[0] < 0: n = mul(n, -1)
    return (n[0] * side, n[1], n[2])


def stem_z(y):
    """Fore face of the planking at the stem (centreline)."""
    return ZSTEM + R(y)


# ---------------------------------------------------------------- vector helpers
def add(a, b): return (a[0] + b[0], a[1] + b[1], a[2] + b[2])
def sub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def mul(a, k): return (a[0] * k, a[1] * k, a[2] * k)
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def norm(a):
    l = math.sqrt(dot(a, a)) or 1; return mul(a, 1 / l)


def G(p):
    """Game (x, y, z) -> Blender (X, Y, Z). Mirrors once; the glTF loader mirrors back."""
    return (-p[0], -p[2], p[1])


# ---------------------------------------------------------------- materials
def tex_path(*names):
    for n in names:
        p = os.path.join(TEX, n + '.png')
        if os.path.exists(p): return p
    return None


def image(path, noncolor=False):
    img = bpy.data.images.load(path, check_existing=True)
    img.name = os.path.splitext(os.path.basename(path))[0]
    if noncolor: img.colorspace_settings.name = 'Non-Color'
    return img


def material(name, color=(1, 1, 1), tex=None, normal=None, rough=.8, metal=0., mr=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = (*color, 1)
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(tex)
        if tuple(color) != (1, 1, 1):
            mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'
            mx.inputs['Factor'].default_value = 1.0
            nt.links.new(t.outputs['Color'], mx.inputs[6]); mx.inputs[7].default_value = (*color, 1)
            nt.links.new(mx.outputs[2], bsdf.inputs['Base Color'])
        else:
            nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    if normal:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(normal, True)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if mr:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(mr, True)
        sp = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(t.outputs['Color'], sp.inputs['Color'])
        nt.links.new(sp.outputs['Green'], bsdf.inputs['Roughness'])
        nt.links.new(sp.outputs['Blue'], bsdf.inputs['Metallic'])
    return m


MATS = {}


def make_materials():
    hull_a = tex_path('mow_hull_albedo', 'hull_albedo'); hull_n = tex_path('mow_hull_normal', 'hull_normal')
    plain_a = tex_path('hull_albedo'); plain_n = tex_path('hull_normal')
    deck_a = tex_path('mow_deck_albedo', 'deck_albedo'); deck_n = tex_path('mow_deck_normal', 'deck_normal')
    mow = hull_a and 'mow_' in hull_a
    # topsides: the textures agent's painted topsides carry their final colour
    MATS['hull_side'] = material('hull_side', (1, 1, 1) if mow else (.42, .27, .13), hull_a, hull_n, .65)
    MATS['hull_black'] = material('hull_black', (.09, .08, .07), plain_a, plain_n, .5)
    MATS['hull_bottom'] = material('hull_bottom', (.86, .84, .78), tex_path('tallow_albedo'), None, .85)
    MATS['hull_inner'] = material('hull_inner', (.62, .2, .12), plain_a, plain_n, .75)
    MATS['deck'] = material('deck', (1, 1, 1), deck_a, deck_n, .8)
    MATS['wood'] = material('wood', (.72, .62, .5), tex_path('wood_albedo'), None, .75)
    MATS['spar'] = material('spar', (.62, .48, .32), tex_path('wood_albedo'), None, .6)
    MATS['iron'] = material('iron', (.08, .08, .09), None, None, .42, .7)
    MATS['dark'] = material('dark', (.03, .025, .02), None, None, .9)
    MATS['gilt'] = material('gilt', (.78, .58, .26), tex_path('mow_gilt_albedo'), tex_path('mow_gilt_normal'), .4, .8,
                            tex_path('mow_gilt_mr'))
    MATS['frieze'] = material('frieze', (.15, .22, .45), tex_path('mow_frieze_albedo'), None, .7)
    MATS['port_red'] = material('port_red', (.55, .12, .08), None, None, .8)
    MATS['glass'] = material('glass', (.08, .1, .12), None, None, .15, .2)


# ---------------------------------------------------------------- mesh builder
class Builder:
    """Collects game-space polygons with a material, UVs and (optionally) an outward hint, then makes one object.
    Faces with a hint are oriented by it; the rest (closed solids) get their normals recalculated."""

    def __init__(self, name):
        self.name, self.bm = name, bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')
        self.mats, self.solid, self.cache = [], [], {}

    def mat_index(self, m):
        if m not in self.mats: self.mats.append(m)
        return self.mats.index(m)

    def verts(self, pts):
        return [self.bm.verts.new(G(p)) for p in pts]

    def vkey(self, key, p):
        v = self.cache.get(key)
        if v is None: v = self.cache[key] = self.bm.verts.new(G(p))
        return v

    def face(self, vs, mat, uvs=None, out=None, box=1.2):
        if len(set(vs)) < len(vs):
            keep = [i for i in range(len(vs)) if vs[i] is not vs[i - 1]]
            vs = [vs[i] for i in keep]; uvs = [uvs[i] for i in keep] if uvs else None
            if len(set(vs)) < 3 or len(set(vs)) < len(vs): return None
        try:
            f = self.bm.faces.new(vs)
        except ValueError:
            return None
        f.material_index = self.mat_index(mat)
        f.smooth = True
        # UVs go by vertex, not by loop position: normal_flip() below reverses the loop order, and zipping the UVs onto
        # the flipped loops transposed them (planks standing on end, sawtooth butts at every row of one side)
        uvmap = dict(zip(vs, uvs)) if uvs else None
        if out is not None:
            f.normal_update()
            if f.normal.length < 1e-9:
                self.bm.faces.remove(f); return None
            g = G(out)
            if f.normal.x * g[0] + f.normal.y * g[1] + f.normal.z * g[2] < 0: f.normal_flip()
        else:
            self.solid.append(f)
        if uvmap:
            for loop in f.loops: loop[self.uv].uv = uvmap[loop.vert]
        else:
            box_uv(f, self.uv, box)
        return f

    def finish(self, origin=(0, 0, 0), parent=None, sharp=35, merge=0.0):
        bm = self.bm
        if merge: bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=merge)
        solid = [f for f in self.solid if f.is_valid]
        if solid: bmesh.ops.recalc_face_normals(bm, faces=solid)
        o = G(origin)
        for v in bm.verts: v.co.x -= o[0]; v.co.y -= o[1]; v.co.z -= o[2]
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me); bm.free()
        for m in self.mats: me.materials.append(MATS[m])
        if hasattr(me, 'set_sharp_from_angle'): me.set_sharp_from_angle(angle=math.radians(sharp))
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.collection.objects.link(ob)
        place(ob, origin, parent)
        return ob


def place(ob, origin, parent=None):
    o = G(origin)
    if parent:
        ob.parent = parent
        p = parent.matrix_world.translation
        ob.location = (o[0] - p.x, o[1] - p.y, o[2] - p.z)
    else:
        ob.location = o


def empty(name, origin, parent=None, size=.3):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = size
    bpy.context.collection.objects.link(e)
    place(e, origin, parent)
    bpy.context.view_layer.update()
    return e


def box_uv(f, uvl, scale=1.2):
    n = f.normal
    ax = max(range(3), key=lambda i: abs(n[i]))
    for loop in f.loops:
        c = loop.vert.co
        u, v = [(c.y, c.z), (c.x, c.z), (c.y, c.x)][ax]
        loop[uvl].uv = (u / scale, v / scale)


def frame(d):
    d = norm(d)
    up = (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0)
    u = norm(cross(d, up)); v = cross(u, d)
    return d, u, v


def lathe(b, axis_a, axis_b, prof, mat, seg=12, cap=True):
    """Surface of revolution: prof = [(t 0..1 along a->b, radius)]. Closed solid (normals recalculated)."""
    d, u, v = frame(sub(axis_b, axis_a))
    L = math.dist(axis_a, axis_b)
    rings = []
    for t, r in prof:
        c = add(axis_a, mul(d, t * L))
        if r <= 1e-6:
            rings.append([b.verts([c])[0]] * seg); continue
        rings.append(b.verts([add(c, add(mul(u, r * math.cos(a)), mul(v, r * math.sin(a))))
                              for a in [2 * math.pi * k / seg for k in range(seg)]]))
    acc = [0]
    for i in range(1, len(prof)):
        acc.append(acc[-1] + math.hypot(prof[i][1] - prof[i - 1][1], (prof[i][0] - prof[i - 1][0]) * L))
    for i in range(len(rings) - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            u0, u1 = k / seg, (k + 1) / seg
            vs = [rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]]
            uvs = [(u0, acc[i] / 2), (u1, acc[i] / 2), (u1, acc[i + 1] / 2), (u0, acc[i + 1] / 2)]
            b.face(vs, mat, uvs)
    if cap:
        for ring in (rings[0], rings[-1]):
            if len(set(ring)) == seg: b.face(ring, mat)


def cyl(b, a, c, r0, r1, mat, seg=10):
    lathe(b, a, c, [(0, r0), (1, r1)], mat, seg)


def obox(b, c, ax, half, mat):
    """Oriented box: centre c, axes (3 unit vectors), half sizes."""
    pts = []
    for sx, sy, sz in [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]:
        pts.append(add(c, add(mul(ax[0], sx * half[0]), add(mul(ax[1], sy * half[1]), mul(ax[2], sz * half[2])))))
    vs = b.verts(pts)
    for f in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (0, 4, 7, 3)]:
        b.face([vs[i] for i in f], mat)


def box(b, center, size, mat, rot_y=0.0):
    cs, sn = math.cos(rot_y), math.sin(rot_y)
    obox(b, center, [(cs, 0, -sn), (0, 1, 0), (sn, 0, cs)], [s / 2 for s in size], mat)


def beam(b, a, c, w, h, mat, up=(0, 1, 0)):
    """Rectangular timber from a to c, w wide, h deep (h along `up`)."""
    d = norm(sub(c, a)); s = norm(cross(d, up)); u = cross(s, d)
    obox(b, mul(add(a, c), .5), [d, s, u], [math.dist(a, c) / 2, w / 2, h / 2], mat)


def prism(b, profile_zy, x0, x1, mat):
    """Extrude a (z, y) polygon across x from x0 to x1 (closed solid)."""
    a = b.verts([(x0, y, z) for z, y in profile_zy]); c = b.verts([(x1, y, z) for z, y in profile_zy])
    n = len(profile_zy)
    b.face(a[::-1], mat); b.face(c, mat)
    for i in range(n):
        j = (i + 1) % n
        b.face([a[i], a[j], c[j], c[i]], mat)


def tube(b, pts, r, mat, seg=6):
    """A rope or rail along a polyline (closed ends)."""
    rings = []
    for i, p in enumerate(pts):
        d = norm(sub(pts[min(i + 1, len(pts) - 1)], pts[max(i - 1, 0)]))
        _, u, v = frame(d)
        rings.append(b.verts([add(p, add(mul(u, r * math.cos(2 * math.pi * k / seg)), mul(v, r * math.sin(2 * math.pi * k / seg))))
                              for k in range(seg)]))
    for i in range(len(rings) - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            b.face([rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]], mat)
    b.face(rings[0], mat); b.face(rings[-1], mat)


def bez(p0, p1, p2, p3, n):
    out = []
    for i in range(n + 1):
        t = i / n; s = 1 - t
        out.append(tuple(s * s * s * p0[k] + 3 * s * s * t * p1[k] + 3 * s * t * t * p2[k] + t * t * t * p3[k] for k in range(3)))
    return out


def clip(poly, f):
    """Sutherland-Hodgman: keep the part of a (z, y) polygon where f(z, y) <= 0."""
    out, n = [], len(poly)
    for i in range(n):
        a, c = poly[i], poly[(i + 1) % n]
        fa, fc = f(*a), f(*c)
        if fa <= 0: out.append(a)
        if (fa <= 0) != (fc <= 0):
            t = fa / (fa - fc)
            out.append((a[0] + t * (c[0] - a[0]), a[1] + t * (c[1] - a[1])))
    return out


# ---------------------------------------------------------------- the grid: stations and waterlines
def port_list():
    """Every port on one side: dict(tier, z, y, w, h, lids, open, deck)."""
    out = []
    for tier, g in GUNS.items():
        for z in g['z']:
            if tier == 'lower': gd, opn = J.get('lowerDeck', 1.0), False
            elif tier == 'upper':
                gd = upper_deck(z); opn = abs(dseg(z) - gd) < .3
            else: gd, opn = dseg(z), True
            out.append(dict(tier=tier, z=z, y=g['y'], w=g.get('w', .78), h=g.get('h', .78), lids=g.get('lids', tier in ('lower', 'upper')),
                            open=opn, deck=gd, lb=g['lb'], z0=z - g.get('w', .78) / 2, z1=z + g.get('w', .78) / 2,
                            y0=g['y'] - g.get('h', .78) / 2, y1=g['y'] + g.get('h', .78) / 2))
    return out


PORTS = port_list()
ENTRY = None   # the entering port in the waist: chosen below


def choose_entry():
    """One entering port a side in the waist: cut down to the upper deck, clear of the upper ports and with room for
    the steps clear of the lower ports below."""
    lo, hi, _ = SEGS[WAIST]
    up = sorted(p for p in PORTS if p['tier'] == 'upper' and lo < p['z'] < hi for p in [p] and True) if False else \
        sorted([p for p in PORTS if p['tier'] == 'upper' and lo + 1 < p['z'] < hi - 1], key=lambda p: p['z'])
    lows = [p for p in PORTS if p['tier'] == 'lower']
    best = None
    w = .76
    for a, c in zip(up, up[1:]):
        for k in range(41):
            zc = lerp(a['z1'] + .1 + w / 2, c['z0'] - .1 - w / 2, k / 40)
            for off in (0, .15, -.15, .25, -.25, .32, -.32):
                zs = zc + off      # the steps down the side
                if any(abs(zs - p['z']) < p['w'] / 2 + .33 for p in lows): continue
                sc = abs(zc - (J['MASTS']['main']['z'] + 5)) + abs(off)
                if best is None or sc < best[0]: best = (sc, zc, zs)
    if best is None: return None
    _, zc, zs = best; dk = dseg(zc)
    return dict(z=zc, zs=zs, z0=zc - w / 2, z1=zc + w / 2, y0=dk + .02, y1=min(RAIL(zc) - .3, dk + 1.15))


ENTRY = choose_entry()
HOLES = PORTS + ([dict(ENTRY, tier='entry', open=True, lids=False)] if ENTRY else [])


def columns():
    imp = set()
    for p in HOLES: imp.update([round(p['z0'], 4), round(p['z1'], 4)])
    for key in ('plan', 'railHW', 'rail', 'deck', 'keel'):
        for z, _ in J[key]:
            if Z0 <= z <= Z1: imp.add(round(z, 4))
    for b in BOUNDS: imp.add(round(b, 4))
    imp.update([Z0, Z1, ZSTEM])
    cols = sorted(imp)
    n = int((Z1 - Z0) / .34)
    for i in range(n + 1):
        z = Z0 + (Z1 - Z0) * i / n
        if min(abs(z - c) for c in cols) > .14: cols.append(z)
    for z in (Z1 + .1, Z1 + .2): cols.append(z)
    cols = sorted(set(cols))
    ext = [Z0 - EXT * q for q in (.15, .35, .6, 1.0)]
    return sorted(ext) + cols


def rows():
    ys = [-.5, -.3, -.12, .05, .15, .25, .4]
    y = .4
    while y < TTOP + .5:
        y += .25; ys.append(round(y, 3))
    imp = {TUCK, YB}
    for p in HOLES: imp.update([round(p['y0'], 4), round(p['y1'], 4)])
    spans = [(p['y0'], p['y1']) for p in PORTS]
    ys = [y for y in ys if not any(a + .02 < y < c - .02 for a, c in spans) and min(abs(y - i) for i in imp) > .07]
    return sorted(set(ys) | imp)


COLS, ROWS = columns(), rows()


# ---------------------------------------------------------------- wales (heights along the side)
def sheer(z, aft, fwd):
    zm = J['MASTS']['main']['z']
    return aft * ((zm - z) / (zm - Z0)) ** 2 if z < zm else fwd * ((z - zm) / (Z1 - zm)) ** 2


LOWER = GUNS['lower']; UPPER = GUNS.get('upper', LOWER)
L_SILL = LOWER['y'] - LOWER['h'] / 2; L_HEAD = LOWER['y'] + LOWER['h'] / 2
U_SILL = UPPER['y'] - UPPER['h'] / 2; U_HEAD = UPPER['y'] + UPPER['h'] / 2


def dip_under(z, top, sill, ports, clear=.06):
    """Step a wale down where it would run into a port: the top stays `clear` under the sill, with short ramps."""
    lim = top
    for p in ports:
        d = abs(z - p['z']) - p['w'] / 2 - .1
        allow = sill - clear + max(0, d) / .35 * 1.0
        lim = min(lim, allow)
    return lim


LOWS = [p for p in PORTS if p['tier'] == 'lower']


def wale_bands(z):
    """(bottom, top, projection) of each wale at station z: two main wales (a pair of black strakes) just under the
    lower ports, the middle wale between the tiers (the channels sit on it), a light sheer rail above the upper ports."""
    s1 = sheer(z, .3, .3)
    t1 = dip_under(z, L_SILL - .08 + s1, L_SILL, LOWS)
    out = [(t1 - .3, t1, .2), (t1 - .62, t1 - .38, .17)]
    s2 = sheer(z, TUCK + .1 - (L_HEAD + U_SILL) / 2 + .2, .3)
    mid = (L_HEAD + U_SILL) / 2 - .05 + s2
    out.append((mid - .2, mid + .2, .18))
    s3 = sheer(z, .3, .2)
    out.append((U_HEAD + .07 + s3, U_HEAD + .24 + s3, .1))
    return out


def black_top(z):
    return wale_bands(z)[0][1] - .05


# ---------------------------------------------------------------- hull
def hole_at(zc, yc):
    for p in HOLES:
        if p['z0'] < zc < p['z1'] and p['y0'] < yc < p['y1']: return p
    return None


def side_mat(zn, yc, rnd):
    boot = .15 + rnd
    if yc < boot: return 'hull_bottom'
    if yc < black_top(zn): return 'hull_black'
    return 'hull_side'


def build_hull():
    b = Builder('hull')
    rng = random.Random(5)
    jit = {zn: 0.0 for zn in COLS}

    def hv(side, zn, y, layer='o'):
        if layer == 'o': p = surf(zn, y, side)
        else:
            q = surf(zn, y, side); p = (q[0] - side * T, q[1], q[2])
        return b.vkey((layer, side, round(zn, 4), round(y, 4)), p), p

    def uvh(p): return (p[2] / 4, p[1] / 12)

    for side in (1, -1):
        # ---- underbody: rows evenly round the bilge (by angle) from y = ROWS[0] down to the rabbet
        NU = 9
        def under_rows(zn):
            zc = min(max(zn, Z0), ZSTEM)
            r = rabbet(zc); bb = YB - r; n = nbilge(zc); yg = ROWS[0]
            th0 = math.asin(min(1, ((YB - yg) / bb)) ** (n / 2))
            return [YB - bb * math.sin(lerp(th0, math.pi / 2, k / NU)) ** (2 / n) for k in range(NU + 1)]
        UR = {zn: under_rows(zn) for zn in COLS}
        for i in range(len(COLS) - 1):
            za, zc = COLS[i], COLS[i + 1]
            ra, rc = UR[za], UR[zc]
            for k in range(NU):
                pts = [(za, ra[k]), (zc, rc[k]), (zc, rc[k + 1]), (za, ra[k + 1])]
                vp = [hv(side, z, y) for z, y in pts]
                ctr = mul(add(vp[0][1], vp[2][1]), .5)
                b.face([v for v, _ in vp], 'hull_bottom', [uvh(p) for _, p in vp], out=(ctr[0], ctr[1] - 1.5, 0))
        # ---- topsides: fixed-height rows, clipped at the sheer, holes at the ports
        for i in range(len(COLS) - 1):
            za, zc = COLS[i], COLS[i + 1]
            ra, rc = RAIL(za), RAIL(zc)
            def frail(z, y, za=za, zc=zc, ra=ra, rc=rc): return y - (ra + (rc - ra) * (z - za) / (zc - za))
            for j in range(len(ROWS) - 1):
                ya, yc = ROWS[j], ROWS[j + 1]
                if ya >= max(ra, rc): break
                if hole_at((za + zc) / 2, (ya + yc) / 2): continue
                poly = clip([(za, ya), (zc, ya), (zc, yc), (za, yc)], frail)
                if len(poly) < 3: continue
                vp = [hv(side, z, y) for z, y in poly]
                ym = sum(y for _, y in poly) / len(poly)
                ctr = vp[0][1]
                b.face([v for v, _ in vp], side_mat(za, ym, jit[za]), [uvh(p) for _, p in vp], out=(ctr[0], ctr[1] - 1.5, 0))
        # ---- inner side of the bulwarks, from each deck up to the rail
        for i in range(len(COLS) - 1):
            za, zc = COLS[i], COLS[i + 1]
            if zc > ZSTEM - .35: continue
            sg = seg_of((za + zc) / 2)
            ra, rc = RAIL(za), RAIL(zc); da, dc = dseg(za, sg), dseg(zc, sg)
            def fr(z, y, za=za, zc=zc, ra=ra, rc=rc): return y - (ra + (rc - ra) * (z - za) / (zc - za))
            def fd(z, y, za=za, zc=zc, da=da, dc=dc): return (da + (dc - da) * (z - za) / (zc - za)) - y
            for j in range(len(ROWS) - 1):
                ya, yc = ROWS[j], ROWS[j + 1]
                if yc <= min(da, dc): continue
                if ya >= max(ra, rc): break
                h = hole_at((za + zc) / 2, (ya + yc) / 2)
                if h and h['open']: continue
                poly = clip(clip([(za, ya), (zc, ya), (zc, yc), (za, yc)], fr), fd)
                if len(poly) < 3: continue
                vp = [hv(side, z, y, 'i') for z, y in poly]
                b.face([v for v, _ in vp], 'hull_inner', [uvh(p) for _, p in vp], out=(-side, 0, 0))
        # ---- port linings (red), the dark inside of the closed ones
        for p in HOLES:
            zs = [z for z in COLS if p['z0'] - 1e-4 <= z <= p['z1'] + 1e-4]
            ys = [y for y in ROWS if p['y0'] - 1e-4 <= y <= p['y1'] + 1e-4]
            loop = [(z, ys[0]) for z in zs] + [(zs[-1], y) for y in ys[1:]] + [(z, ys[-1]) for z in zs[::-1][1:]] + \
                   [(zs[0], y) for y in ys[::-1][1:-1]]
            c = surf(p['z'], (p['y0'] + p['y1']) / 2, side); c = (c[0] - side * T / 2, c[1], c[2])
            depth = T if p['open'] else T - .03
            for k in range(len(loop)):
                (z1, y1), (z2, y2) = loop[k], loop[(k + 1) % len(loop)]
                a1 = surf(z1, y1, side); a2 = surf(z2, y2, side)
                i1 = (a1[0] - side * depth, a1[1], a1[2]); i2 = (a2[0] - side * depth, a2[1], a2[2])
                mid = mul(add(a1, i2), .5)
                mat = 'deck' if (p['tier'] == 'entry' and k < len(zs) - 1) else 'port_red'
                b.face([hv(side, z1, y1)[0], hv(side, z2, y2)[0]] + b.verts([i2, i1]), mat,
                       [(0, 0), (1, 0), (1, .3), (0, .3)], out=sub(c, mid))
            if not p['open']:
                inner = [surf(z, y, side) for z, y in loop]
                inner = [(q[0] - side * depth, q[1], q[2]) for q in inner]
                b.face(b.verts(inner), 'dark', [(q[2], q[1]) for q in inner], out=(side, 0, 0))
    # ---- the stern: the round tuck closes on the sternpost, the flat transom above
    zl = COLS[0]
    ys = sorted(set([y for y in ROWS if y <= TTOP + 1e-4]))
    r = rabbet(Z0); bb = YB - r; n = nbilge(Z0); yg = ROWS[0]
    th0 = math.asin(min(1, ((YB - yg) / bb)) ** (n / 2))
    yu = [YB - bb * math.sin(lerp(th0, math.pi / 2, k / 9)) ** (2 / n) for k in range(10)][::-1]
    ycap = yu[:-1] + [y for y in ys if y >= ROWS[0]]
    for ya, yc in zip(ycap, ycap[1:]):
        pa, pc = surf(zl, ya, 1), surf(zl, yc, 1)
        if pa[0] < XK + .01 and pc[0] < XK + .01: continue
        va = [b.vkey(('o', -1, round(zl, 4), round(ya, 4)), surf(zl, ya, -1)), b.vkey(('o', 1, round(zl, 4), round(ya, 4)), pa)]
        vc = [b.vkey(('o', 1, round(zl, 4), round(yc, 4)), pc), b.vkey(('o', -1, round(zl, 4), round(yc, 4)), surf(zl, yc, -1))]
        ym = (ya + yc) / 2
        mat = 'hull_side' if ym >= TUCK - .01 else side_mat(Z0, ym, 0)
        b.face(va + vc, mat, [(-pa[0] / 4, ya / 12), (pa[0] / 4, ya / 12), (pc[0] / 4, yc / 12), (-pc[0] / 4, yc / 12)],
               out=(0, -.3 if ym < TUCK else 0, -1))
    # inner face of the transom above the poop deck
    dk = dseg(Z0 - EXT, 0)
    yi = [dk] + [y for y in ys if dk < y < TTOP] + [TTOP]
    for ya, yc in zip(yi, yi[1:]):
        za_, zc_ = zT(ya) + T * .8, zT(yc) + T * .8
        xa, xc = surf(zl, ya)[0] - T, surf(zl, yc)[0] - T
        b.face(b.verts([(-xa, ya, za_), (xa, ya, za_), (xc, yc, zc_), (-xc, yc, zc_)]), 'hull_inner',
               [(-xa / 4, ya / 12), (xa / 4, ya / 12), (xc / 4, yc / 12), (-xc / 4, yc / 12)], out=(0, 0, 1))
    # ---- decks (with camber), one per segment
    for si in range(len(SEGS)):
        cs = [z for z in COLS if (si == 0 or z >= BOUNDS[si - 1] - 1e-6) and (si == len(BOUNDS) or z <= BOUNDS[si] + 1e-6)]
        cs = [z for z in cs if z <= ZSTEM - .45] + ([] if si < len(BOUNDS) else [ZSTEM - .45])
        NX = 8
        prev = None
        for zn in cs:
            y0 = dseg(zn, si)
            q = surf(zn, y0); xi = max(.05, q[0] - T)
            row = []
            for k in range(NX + 1):
                t = -1 + 2 * k / NX; x = xi * t
                row.append((x, y0 + .1 * (1 - t * t) * min(1, xi / 3), q[2]))
            vr = b.verts(row)
            if prev:
                pr, pv = prev
                for k in range(NX):
                    pts = [pr[k], pr[k + 1], row[k + 1], row[k]]
                    b.face([pv[k], pv[k + 1], vr[k + 1], vr[k]], 'deck', [(p[2] / 4, p[0] / 4) for p in pts], out=(0, 1, 0))
            prev = (row, vr)
    # ---- bulkheads at the breaks: from the lower deck up to the higher deck (a breastwork rail stands above)
    for bi, zb in enumerate(BOUNDS):
        dl, dh = dseg(zb, bi), dseg(zb, bi + 1)
        lo, hi = min(dl, dh), max(dl, dh)
        face_fwd = dl > dh       # the higher deck is aft: the bulkhead faces forward
        top = hi + (0 if bi < len(BOUNDS) - 1 else 0)
        if bi == len(BOUNDS) - 1: top = RAIL(zb - .25)      # the beakhead bulkhead runs up to the forecastle rail
        yy = [lo] + [y for y in ROWS if lo < y < top] + [top]
        zf = zb + (.02 if face_fwd else -.02)
        mat = 'hull_side' if bi == len(BOUNDS) - 1 else 'wood'
        for ya, yc in zip(yy, yy[1:]):
            xa, xc = surf(zb, ya)[0] - T + .01, surf(zb, yc)[0] - T + .01
            za_, zc_ = surf(zb, ya)[2] + (zf - zb), surf(zb, yc)[2] + (zf - zb)
            pts = [(-xa, ya, za_), (xa, ya, za_), (xc, yc, zc_), (-xc, yc, zc_)]
            b.face(b.verts(pts), mat, [(p[0] / 4, p[1] / 12) for p in pts], out=(0, 0, 1 if face_fwd else -1))
            if bi == len(BOUNDS) - 1 and yc > hi - .01:   # the back of the forecastle breastwork
                pts2 = [(p[0], p[1], p[2] - .25) for p in pts]
                b.face(b.verts(pts2), 'hull_inner', [(p[0] / 4, p[1] / 12) for p in pts2], out=(0, 0, -1))
    # ---- rail cap along the sheer, both sides, and across the taffrail
    for side in (1, -1):
        prof = []
        for zn in COLS:
            if zn > ZSTEM - .3: break
            y = RAIL(zn); q = surf(zn, y, side)
            xo, xi = q[0] + side * .07, q[0] - side * (T + .06)
            prof.append([(xo, y - .1, q[2]), (xo, y + .07, q[2]), (xi, y + .07, q[2]), (xi, y - .1, q[2])])
        rings = [b.verts(p) for p in prof]
        for i in range(len(rings) - 1):
            for k in range(3):
                pa, pc = prof[i], prof[i + 1]
                o = [(side, 0, 0), (0, 1, 0), (-side, 0, 0)][k]
                b.face([rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]], 'wood',
                       [(pa[k][2] / 2, k * .1), (pa[k][2] / 2, k * .1 + .1), (pc[k][2] / 2, k * .1 + .1), (pc[k][2] / 2, k * .1)], out=o)
            b.face([rings[i][3], rings[i][0], rings[i + 1][0], rings[i + 1][3]], 'wood', out=(0, -1, 0))
    hw = hwT(TTOP)
    box(b, (0, TTOP + .0, zT(TTOP) + .12), (2 * hw + .1, .17, T + .2), 'wood')
    # ---- keel, sternpost, stem
    kb = Builder  # noqa
    zs_k = [z for z in COLS if Z0 <= z <= Z1]
    prev = None
    for z in zs_k:
        yt, yb_ = rabbet(z) + .05, -keel(z)
        ring = b.verts([(-XK - .02, yt, z), (XK + .02, yt, z), (XK + .02, yb_, z), (-XK - .02, yb_, z)])
        if prev:
            for k in range(4):
                k2 = (k + 1) % 4
                o = [(0, 1, 0), (1, 0, 0), (0, -1, 0), (-1, 0, 0)][k]
                b.face([prev[k], prev[k2], ring[k2], ring[k]], 'hull_bottom', out=o)
        prev = ring
    # stem: from the forefoot up the raking stem to the head
    yk = rabbet(Z1)
    ys_st = [yk + (TTOP * 0 + J['beakhead']['y'] + .4 - yk) * (i / 14) ** 1.0 for i in range(15)]
    sp = [(y, stem_z(y)) for y in ys_st]
    # forefoot: curve from the keel to the stem foot
    ff = bez((0, -keel(Z1 - 1.2), Z1 - 1.2), (0, -keel(Z1), Z1 - .2), (0, yk - .3, ZSTEM + .1), (0, yk + .4, stem_z(yk + .4)), 5)
    path = [(p[1], p[2]) for p in ff] + [(y, z) for y, z in sp if y > yk + .45]
    for i in range(len(path) - 1):
        (ya, za_), (yc, zc_) = path[i], path[i + 1]
        def edge(y, z, j):
            d = norm((0, path[min(j + 1, len(path) - 1)][0] - path[max(j - 1, 0)][0], path[min(j + 1, len(path) - 1)][1] - path[max(j - 1, 0)][1]))
            nrm = (0, -d[2], d[1])   # forward/down normal of the stem line
            if nrm[2] < 0: nrm = mul(nrm, -1)
            return [(-XK - .02, y - nrm[1] * .15, z - nrm[2] * .15), (XK + .02, y - nrm[1] * .15, z - nrm[2] * .15),
                    (XK + .02, y + nrm[1] * .42, z + nrm[2] * .42), (-XK - .02, y + nrm[1] * .42, z + nrm[2] * .42)]
        A, C = edge(ya, za_, i), edge(yc, zc_, i + 1)
        va, vc = b.verts(A), b.verts(C)
        ym = (ya + yc) / 2
        mat = 'hull_bottom' if ym < .12 else 'hull_black' if ym < 2.6 else 'wood'
        for k in range(4):
            k2 = (k + 1) % 4
            mid = mul(add(A[k], C[k2]), .5)
            o = [(0, -.5, -1), (1, 0, 0), (0, .5, 1), (-1, 0, 0)][k]
            b.face([va[k], va[k2], vc[k2], vc[k]], mat, out=o)
    # sternpost
    yb0, yb1 = -keel(Z0), TUCK + .15
    pts = []
    for y in (yb0, rabbet(Z0), 0, TUCK * .5, yb1):
        zp = zpost(min(y, TUCK)) if y <= TUCK else zT(TUCK)
        pts.append((y, zp))
    for (ya, za_), (yc, zc_) in zip(pts, pts[1:]):
        A = [(-XK - .02, ya, za_ + .1), (XK + .02, ya, za_ + .1), (XK + .02, ya, za_ - .32), (-XK - .02, ya, za_ - .32)]
        C = [(-XK - .02, yc, zc_ + .1), (XK + .02, yc, zc_ + .1), (XK + .02, yc, zc_ - .32), (-XK - .02, yc, zc_ - .32)]
        va, vc = b.verts(A), b.verts(C)
        mat = 'hull_bottom' if (ya + yc) / 2 < .12 else 'hull_black'
        for k in range(4):
            k2 = (k + 1) % 4
            o = [(1, 0, 0) if False else (0, 0, 1), (1, 0, 0), (0, 0, -1), (-1, 0, 0)][k]
            b.face([va[k], va[k2], vc[k2], vc[k]], mat, out=o)
    # ---- knee of the head (cutwater) carrying the beakhead platform
    bh = J['beakhead']; hy = bh['y']; hz1 = bh['z1']
    yb = .0
    knee = [(stem_z(yb) + .4, yb), (stem_z(.9) + 1.0, .9), (lerp(stem_z(1.8), hz1, .55), 1.8),
            (lerp(stem_z(2.6), hz1, .8), 2.6), (hz1 - .1, hy - .45), (hz1 + .25, hy - .15), (hz1 + .2, hy + .05),
            (stem_z(hy) + .3, hy + .05), (stem_z(hy * .5) + .35, hy * .5)]
    knee = [(z, y) for z, y in knee]
    a = b.verts([(-.2, y, z) for z, y in knee]); c = b.verts([(.2, y, z) for z, y in knee])
    b.face(a[::-1], 'wood', out=(-1, 0, 0)); b.face(c, 'wood', out=(1, 0, 0))
    nk = len(knee)
    for i in range(nk):
        j = (i + 1) % nk
        (za_, ya), (zc_, yc) = knee[i], knee[j]
        o = (0, -(zc_ - za_), (yc - ya))
        b.face([a[i], a[j], c[j], c[i]], 'hull_black' if (ya + yc) / 2 < 2.4 else 'wood', out=o)
    # the beakhead platform (a grating deck) from the stem forward to the knee's head
    zp0 = stem_z(hy) - .2
    plat = [(zp0, 1.5), (lerp(zp0, hz1, .5), 1.0), (hz1 - .2, .45), (hz1, .25)]
    up = [(-w, hy + .04, z) for z, w in plat]; dn = [(w, hy + .04, z) for z, w in plat]
    for i in range(len(plat) - 1):
        pts = [up[i], dn[i], dn[i + 1], up[i + 1]]
        b.face(b.verts(pts), 'deck', [(p[2] / 4, p[0] / 4) for p in pts], out=(0, 1, 0))
        lo = [(p[0], p[1] - .14, p[2]) for p in pts]
        b.face(b.verts(lo), 'wood', out=(0, -1, 0))
        for s_ in (0, 1):
            e = [up, dn][s_]
            q = [e[i], e[i + 1], (e[i + 1][0], e[i + 1][1] - .14, e[i + 1][2]), (e[i][0], e[i][1] - .14, e[i][2])]
            b.face(b.verts(q), 'wood', out=(-1 if s_ == 0 else 1, 0, 0))
    # ---- gunport lids (lower and upper tiers), hinged at the head of the port, hauled up nearly level (82 degrees) so
    # the run-out muzzles clear them
    ang = math.radians(82)
    for side in (1, -1):
        for p in PORTS:
            if not p['lids']: continue
            za_, zc_, yh = p['z0'] - .04, p['z1'] + .04, p['y1'] + .04
            ha, hc = surf(za_, yh, side), surf(zc_, yh, side)
            n = surf_n(p['z'], yh, side)
            down = norm(sub(surf(p['z'], yh - .3, side), surf(p['z'], yh, side)))
            d2 = norm(add(mul(down, math.cos(ang)), mul(n, math.sin(ang))))
            n2 = norm(add(mul(n, math.cos(ang)), mul(down, -math.sin(ang))))
            L = p['h'] + .08; th = .09
            ha = add(ha, mul(n, .01)); hc = add(hc, mul(n, .01))
            c0 = [ha, hc, add(hc, mul(d2, L)), add(ha, mul(d2, L))]
            c1 = [add(q, mul(n2, th)) for q in c0]
            v0, v1 = b.verts(c0), b.verts(c1)
            b.face(v1, 'hull_side', [(q[2] / 4, q[1] / 12) for q in c1], out=n2)
            b.face(v0, 'port_red', [(q[2] / 4, q[1] / 12) for q in c0], out=mul(n2, -1))
            for k in range(4):
                k2 = (k + 1) % 4
                mid = mul(add(c0[k], c0[k2]), .5); ctr = mul(add(c0[0], c0[2]), .5)
                b.face([v0[k], v0[k2], v1[k2], v1[k]], 'wood', out=sub(mid, ctr))
            # iron hinge straps on the outside
            for zz in (.22, .78):
                s0 = add(lerp_v(c1[0], c1[1], zz), mul(n2, .012)); s1 = add(lerp_v(c1[3], c1[2], zz), mul(n2, .012))
                s1 = lerp_v(s0, s1, .8)
                e = mul(norm(sub(c1[1], c1[0])), .035)
                q = [sub(s0, e), add(s0, e), add(s1, e), sub(s1, e)]
                b.face(b.verts(q), 'iron', out=n2)
    return b.finish(merge=.003, sharp=40)


def lerp_v(a, c, t): return (lerp(a[0], c[0], t), lerp(a[1], c[1], t), lerp(a[2], c[2], t))


# ---------------------------------------------------------------- wales
def build_wales():
    b = Builder('wales')
    for side in (1, -1):
        for wi in range(4):
            prof, zs = [], []
            zmax = BOUNDS[-1] - .3 if wi == 3 else ZSTEM - .05
            zmin = COLS[0] if wi >= 2 else Z0
            for zn in COLS:
                if zn < zmin or zn > zmax: continue
                y0, y1, out = wale_bands(min(max(zn, Z0), Z1))[wi]
                if zn > Z1 - 1.0: out *= clamp01((ZSTEM - zn) / 1.2) * .6 + .4
                if zn < Z0 and y0 < TUCK + .02: continue
                pa, pc = surf(zn, y0, side), surf(zn, y1, side)
                na, nc = surf_n(zn, y0, side), surf_n(zn, y1, side)
                nm = norm(add(na, nc))
                bev = min(.05, (y1 - y0) * .25)
                prof.append([pa, add(add(pa, mul(nm, out)), (0, bev, 0)), add(add(pc, mul(nm, out)), (0, -bev, 0)), pc,
                             add(pc, mul(nm, out * .5)), add(pa, mul(nm, out * .5))])
                zs.append(pa[2])
            rings = [b.verts(p[:4]) for p in prof]
            for i in range(len(rings) - 1):
                for k in range(3):
                    pa, pc = prof[i], prof[i + 1]
                    o = add(sub(pa[k], pa[5]), sub(pa[k + 1], pa[4] if k else pa[5]))
                    o = [mul(norm(sub(pa[1], pa[0])), 1), surf_n(0, 2, side), (0, 1, 0)][k] if False else o
                    ou = [(0, -1, 0), (side, 0, 0), (0, 1, 0)][k]
                    b.face([rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]], 'hull_black',
                           [(pa[k][2] / 4, pa[k][1] / 4 + k * .05), (pa[k][2] / 4, pa[k + 1][1] / 4 + k * .05 + .05),
                            (pc[k][2] / 4, pc[k + 1][1] / 4 + k * .05 + .05), (pc[k][2] / 4, pc[k][1] / 4 + k * .05)],
                           out=add(ou, mul(sub(pa[k], pa[0]), 0)) if k != 1 else mul(norm(add(sub(pa[1], pa[0]), sub(pa[2], pa[3]))), 1))
            for ri, oz in ((0, -1), (len(rings) - 1, 1)):
                if rings: b.face(rings[ri], 'hull_black', out=(0, 0, oz))
    return b.finish(sharp=40)


# ---------------------------------------------------------------- upperworks
MAST = J['MASTS']


# The shrouds' and backstays' lower deadeyes. rig.ts draws each shroud from (sideX(z, chanY) + .62, chanY + .55, z) up
# to the masthead: the upper deadeye stands there, the lower one below it on the channel's edge, lanyards between.
# The deadeyes are spaced to fall clear of the upper-tier ports (a run-out gun must not fire through a deadeye), so
# rig.ts must use these same z (J['CHANNELS'], if the JSON carries it, overrides them).
CHAN_RIG = {  # chanY (rig.ts chan), shroud z (fore to aft), backstay z
    'fore': (2.85, [16.55, 15.95, 15.35, 14.75, 13.62, 13.02, 12.42], [11.92, 10.88, 10.3]),
    'main': (2.85, [-.31, -.9, -1.5, -2.09, -3.11, -3.7, -4.3, -4.89], [-5.92, -6.5, -7.1]),
    'mizzen': (4.7, [-12.5, -13.0, -13.5, -14.0], []),
}
for _k, _v in (J.get('CHANNELS') or {}).items():
    if _k in CHAN_RIG: CHAN_RIG[_k] = (_v.get('y', CHAN_RIG[_k][0]), _v.get('shrouds', CHAN_RIG[_k][1]), _v.get('backstays', CHAN_RIG[_k][2]))


def channel_spec():
    """Channels for the shrouds: (mast, [(z, lo, hi) of each shroud/backstay line, starboard], channel height, chain foot).
    lo, hi are rig.ts's line ends; the lines aim at hi, so the deadeyes and lanyards lie along them."""
    out = []
    for name in ('fore', 'main', 'mizzen'):
        m = MAST[name]; mz = m['z']
        chy, zs, bz = CHAN_RIG[name]
        lines = []
        for k, z in enumerate(zs):
            lines.append((z, (sideX(z, chy) + .62, chy + .55, z), (.42, m['top'] - .4, mz - .05 * k)))
        for k, z in enumerate(bz):
            top = m['topmast'] - .5 if k < 2 else (m['truck'] - 1.6 if m['truck'] > m['topmast'] + .5 else m['topmast'] - .3)
            lines.append((z, (sideX(z, chy) + .62, chy + .55, z), (.25, top, mz)))
        if name == 'mizzen':
            y = wale_bands(mz)[3][1]               # on the sheer rail, below the quarterdeck ports
            foot = wale_bands(mz)[3][0] - .05
        else:
            y = wale_bands(mz)[2][1]               # on the middle wale, below the upper-deck ports
            foot = wale_bands(mz)[0][1] - .1      # chains run down past the lower ports to the main wale
        out.append((name, lines, y, foot))
    return out


CHANNELS = channel_spec()


def build_upperworks():
    b = Builder('upperworks')
    for side in (1, -1):
        # ---- channels, deadeyes, lanyards and chains
        for name, lines, yc, foot in CHANNELS:
            wi = 3 if name == 'mizzen' else 2
            def chtop(z): return wale_bands(z)[wi][1] + .14
            pairs = []
            for z, lo, hi in lines:
                lo = (side * lo[0], lo[1], lo[2]); hi = (side * hi[0], hi[1], hi[2])
                d = norm(sub(hi, lo))
                ylo = chtop(z) - .02                                   # the lower deadeye half below the channel top
                low = sub(lo, mul(d, (lo[1] - ylo) / d[1]))
                upp = add(lo, mul(d, (max(lo[1], ylo + .44) - lo[1]) / d[1]))
                nx = norm(cross(d, (0, 0, 1)))
                if nx[0] * side < 0: nx = mul(nx, -1)                   # the disc's face, out of the plane of the shroud
                za = norm(cross(nx, d))
                pairs.append((z, low, upp, d, nx, za))
            # the channel: a thick plank on the wale, its outer edge just inside the lower deadeyes
            offs = []
            for z, low, *_ in pairs:
                p = surf(z, wale_bands(z)[wi][1], side); n = surf_n(z, wale_bands(z)[wi][1], side); n = norm((n[0], 0, n[2]))
                offs.append(dot(sub(low, p), n))
            wout = min(.9, max(.45, min(offs) - .07))
            z0, z1 = min(q[0] for q in pairs) - .35, max(q[0] for q in pairs) + .35
            prof = []
            for k in range(9):
                zn = lerp(z0, z1, k / 8)
                y = wale_bands(zn)[wi][1]
                p = surf(zn, y, side); n = surf_n(zn, y, side); n = norm((n[0], 0, n[2]))
                prof.append([add(p, (0, .14, 0)), add(add(p, mul(n, wout)), (0, .14, 0)), add(p, mul(n, wout)), add(p, mul(n, -.02))])
            rings = [b.verts(q) for q in prof]
            for i in range(8):
                for k in range(4):
                    k2 = (k + 1) % 4
                    o = [(0, 1, 0), (side, 0, 0), (0, -1, 0), (-side, 0, 0)][k]
                    b.face([rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]], 'wood', out=o)
            b.face(rings[0], 'wood', out=(0, 0, -1)); b.face(rings[-1], 'wood', out=(0, 0, 1))
            for z, low, upp, d, nx, za in pairs:
                # deadeyes: flat elm discs (0.31 m across, 0.12 thick, rounded rims) in the plane of the shroud
                for c in (low, upp):
                    lathe(b, add(c, mul(nx, -.06)), add(c, mul(nx, .06)), [(0, .125), (.5, .155), (1, .125)], 'spar', 12)
                # lanyards: three parts rove between the deadeyes
                for o in (-.065, 0, .065):
                    e = .035 if o == 0 else -.02
                    tube(b, [add(add(upp, mul(za, o)), mul(d, -.06 + e)), add(add(low, mul(za, o)), mul(d, .06 - e))], .017, 'dark', 3)
                # chain: from the strap under the lower deadeye down past the channel to the chain plate on the wale below
                zf = z - .25
                for lp in LOWS:
                    if abs(zf - lp['z']) < lp['w'] / 2 + .12:
                        zf = lp['z'] + (lp['w'] / 2 + .14) * (1 if zf > lp['z'] else -1)
                pf = surf(zf, foot, side); nf = surf_n(zf, foot, side)
                top = sub(low, mul(d, .1))
                bot = add(pf, mul(nf, .1))
                beam(b, top, bot, .05, .07, 'iron', up=nx)
                box(b, add(pf, mul(nf, .06)), (.12, .1, .12), 'iron')
        # ---- entering port steps (battens) down the side in the waist
        if ENTRY:
            ze = ENTRY['zs']
            y = .35
            while y < ENTRY['y0'] - .1:
                p = surf(ze, y, side); n = surf_n(ze, y, side)
                o = max(.1, max((wb[2] for wb in wale_bands(ze) if wb[0] - .05 < y < wb[1] + .05), default=0) + .08)
                beam(b, add(add(p, mul(n, o * .5)), (0, 0, -.26)), add(add(p, mul(n, o * .5)), (0, 0, .26)), o, .09, 'wood')
                y += .36
            for dz in (-.36, .36):
                pts = [add(surf(ze + dz, y, side), mul(surf_n(ze + dz, y, side), .08)) for y in (.3, 1.2, 2.2, ENTRY['y0'])]
                tube(b, pts, .025, 'dark', 5)
        # ---- catheads: heavy timbers out over the bow from the forecastle
        zb = BOUNDS[-1]
        zc0 = zb - 1.0; y0 = RAIL(zc0) - .35
        p_in = (side * (surf(zc0, y0)[0] - .9), y0, zc0)
        p_out = (side * (surf(zb, y0)[0] + 1.25), y0 + .35, zb + 1.0)
        beam(b, p_in, p_out, .34, .34, 'wood')
        box(b, p_out, (.4, .4, .4), 'hull_black', rot_y=side * .6)
        # supporter knee under it
        ps = surf(zb - .3, y0 - 1.1, side)
        beam(b, add(ps, (0, 0, 0)), add(lerp_v(p_in, p_out, .62), (0, -.12, 0)), .18, .22, 'wood')
        # ---- hawse holes on the bow, either side of the stem
        hy = J['beakhead']['y'] - .75
        for zz in (Z1 - 1.75, Z1 - 1.05):
            p = surf(zz, hy, side); n = surf_n(zz, hy, side)
            cyl(b, add(p, mul(n, -.02)), add(p, mul(n, .1)), .24, .24, 'iron', 10)
            cyl(b, add(p, mul(n, .02)), add(p, mul(n, .105)), .16, .16, 'dark', 10)
    # ---- the beakhead bulkhead: doors either side, a moulding along its head
    zb = BOUNDS[-1]; dh = dseg(zb + .5); dt = dseg(zb - .5)
    for xd in (-1.4, 1.4):
        zf = surf(zb, dh)[2] + .03
        box(b, (xd, dh + .78, zf + .03), (.8, 1.4, .06), 'dark')
        for dx in (-.44, .44): box(b, (xd + dx, dh + .78, zf + .06), (.1, 1.5, .1), 'wood')
        box(b, (xd, dh + 1.55, zf + .07), (1.0, .14, .14), 'wood')
    xw = surf(zb, dt)[0] - T
    box(b, (0, dt + .05, surf(zb, dt)[2] + .1), (2 * xw, .14, .18), 'wood')
    # ---- breastwork rails with balusters at the fore edge of the quarterdeck / poop and the after edge of the forecastle
    for bi, zb_ in enumerate(BOUNDS[:-1]):
        hi_seg = bi if dseg(zb_, bi) > dseg(zb_, bi + 1) else bi + 1
        dy = dseg(zb_, hi_seg)
        zr = zb_ + (.12 if hi_seg == bi + 1 else -.12)
        xw = surf(zb_, dy + .5)[0] - T - .02
        hr = .95
        box(b, (0, dy + hr, zr), (2 * xw, .1, .2), 'wood')
        box(b, (0, dy + .08, zr), (2 * xw, .1, .2), 'wood')
        nb = int(2 * xw / .32)
        for k in range(nb + 1):
            x = -xw + 2 * xw * k / nb
            if abs(x) < .75: continue        # the ladder way
            lathe(b, (x, dy + .13, zr), (x, dy + hr - .05, zr), [(0, .045), (.2, .075), (.35, .04), (.8, .05), (1, .04)], 'wood', 6)
        # ladder down to the waist
        dl = dseg(zb_, bi + (1 if hi_seg == bi else 0))
        sgn = 1 if hi_seg == bi else -1
        for xs in (-.6, .6):
            beam(b, (xs, dl, zb_ + sgn * 1.2), (xs, dy + .02, zb_ + sgn * .05), .08, .2, 'wood')
        nst = int((dy - dl) / .3)
        for k in range(1, nst + 1):
            t = k / (nst + 1)
            box(b, (0, lerp(dl, dy, t), lerp(zb_ + sgn * 1.2, zb_ + sgn * .05, t)), (1.15, .05, .26), 'wood')
    # ---- the ensign staff at the taffrail, raking aft
    ey = J['FLAG'].get('ensign', [0, TTOP + 1, zT(TTOP)])
    a = (0, TTOP - .4, zT(TTOP) + .15); c = (0, ey[1] + 5.5, ey[2] - .8)
    lathe(b, a, c, [(0, .1), (.85, .07), (.93, .055), (1, .05)], 'spar', 8)
    cyl(b, add(c, (0, -.02, 0)), add(c, (0, .1, 0)), .1, .1, 'spar', 8)
    return b.finish(merge=0, sharp=35)


# ---------------------------------------------------------------- deck fittings
def build_deck_fittings():
    b = Builder('deck_fittings')
    wlo, whi, _ = SEGS[WAIST]
    MZ, FZ = MAST['main']['z'], MAST['fore']['z']

    def grating(zc, w, L, si=None):
        y = dseg(zc, si)
        box(b, (0, y + .14, zc), (w + .2, .28, L + .2), 'wood')
        box(b, (0, y + .27, zc), (w - .05, .02, L - .05), 'dark')
        for i in range(int(L / .3) + 1):
            box(b, (0, y + .3, zc - L / 2 + .1 + i * .3), (w - .1, .05, .07), 'wood')
        for i in range(int(w / .3) + 1):
            box(b, (-w / 2 + .1 + i * .3, y + .3, zc), (.07, .05, L - .1), 'wood')

    # hatches in the waist
    grating(MZ + 2.4, 1.8, 2.0)
    grating(lerp(MZ, FZ, .6), 1.6, 1.6)
    # main capstan on the upper deck abaft the main mast
    cz = max(wlo + .8, MZ - 1.45); cy = dseg(cz)
    lathe(b, (0, cy, cz), (0, cy + 1.1, cz), [(0, .55), (.08, .5), (.12, .36), (.75, .3), (.8, .45), (.88, .62), (1, .6)], 'wood', 10)
    for k in range(8):
        a = 2 * math.pi * k / 8
        box(b, (math.cos(a) * .36, cy + .48, cz + math.sin(a) * .36), (.1, .7, .1), 'wood', rot_y=-a)
    # topsail sheet bitts abaft the fore and main masts, the knightheads at the bowsprit heel
    for mz, sgz in ((MZ, -.9), (FZ, -1.0)):
        y = dseg(mz + sgz)
        for x in (-.75, .75): box(b, (x, y + .6, mz + sgz), (.28, 1.2, .28), 'wood')
        box(b, (0, y + .95, mz + sgz - .17), (1.9, .18, .14), 'wood')
    bs = J['BOWSPRIT']; hz = bs['heel'][2]
    y = dseg(hz + .4)
    for x in (-.6, .6): box(b, (x, y + .55, hz + .45), (.32, 1.1, .32), 'wood')
    # mast partners (coats) where each mast goes through its deck
    for name in ('fore', 'main', 'mizzen'):
        mz = MAST[name]['z']; y = dseg(mz)
        cyl(b, (0, y - .02, mz), (0, y + .22, mz), .72, .6, 'wood', 12)
    # chain pumps beside the main mast
    for x in (-1.2, 1.2):
        y = dseg(MZ + .1)
        box(b, (x, y + .45, MZ + .1), (.5, .9, .7), 'wood')
        cyl(b, (x, y + .8, MZ - .25), (x, y + .8, MZ + .45), .05, .05, 'iron', 6)
    # the longboat, stowed on chocks over the main hatch in the waist: low enough that the gunner on the gangway sees
    # over her gunwale (no skids at the rail: they and a boat on them stood across his line of sight)
    bz0, bz1 = MZ + .75, whi - 1.15
    boat(b, (bz0 + bz1) / 2, bz1 - bz0, dseg((bz0 + bz1) / 2) + .5, lambda z: dseg(z))
    # companions (hooded hatchways) on the quarterdeck and poop, a grating on the quarterdeck
    for si, zc in ((1, lerp(SEGS[1][0], SEGS[1][1], .55)), (0, lerp(Z0, SEGS[0][1], .55))):
        y = dseg(zc, si)
        box(b, (0, y + .35, zc), (1.1, .7, 1.2), 'wood')
        prism(b, [(zc - .62, y + .7), (zc + .62, y + .7), (zc + .62, y + .95), (zc - .62, y + 1.05)], -.6, .6, 'wood')
        box(b, (0, y + .4, zc + .61), (.7, .6, .03), 'dark')
    grating(lerp(SEGS[1][0], SEGS[1][1], .25), 1.4, 1.4, 1)
    # the galley chimney on the forecastle, the belfry at its after edge
    zc = lerp(BOUNDS[2], FZ, .45); y = dseg(zc)
    box(b, (.6, y + .5, zc), (.5, 1.0, .5), 'iron')
    zbf = BOUNDS[2] + .5; y = dseg(zbf)
    for x in (-.4, .4):
        for dz in (-.25, .25): box(b, (x, y + .75, zbf + dz), (.1, 1.5, .1), 'wood')
    prism(b, [(zbf - .4, y + 1.5), (zbf + .4, y + 1.5), (zbf, y + 1.85)], -.55, .55, 'wood')
    lathe(b, (0, y + 1.1, zbf), (0, y + 1.45, zbf), [(0, .2), (.6, .14), (1, .06)], 'gilt', 10)
    return b.finish(merge=0, sharp=35)


def boat(b, zc, L, y0, deck_y):
    """The ship's longboat (about 30 ft), upright on chocks: a clinker-built open hull with a raked stem, a small
    transom, sheer, thwarts and stowed oars, in bare oiled wood. y0: the underside of her keel amidships."""
    hw, D = .125 * L, .118 * L                    # half-beam at the gunwale, depth amidships
    NS, NSTR, LAP = 12, 6, .022
    zt, zs = zc - L / 2, zc + L / 2               # transom, stem head
    def sta(s):
        """(half-breadth at the gunwale, keel y, gunwale y, section fullness, z) at s 0 (transom) .. 1 (stem)."""
        if s < .42: w = hw * (1 - .42 * ((.42 - s) / .42) ** 2)
        else: w = hw * max(0, 1 - ((s - .42) / .58) ** 2.2) ** .55
        yk = y0 + .1 * ((s - .45) / .55) ** 2 + (.18 * (s - .8) / .2 if s > .8 else 0)
        yg = y0 + D + .2 * (s - .5) ** 2 * 4 * (.55 if s < .5 else 1)
        n = lerp(2.6, 1.3, smooth(.55, 1, s))     # full round sections aft, a fine V forward
        z = lerp(zt, zs, s)
        return max(w, .05), yk, yg, n, z, s
    def pt(st, t, off=0.):
        w, yk, yg, n, z, s = st
        th = t * math.pi / 2
        x = .05 + (w - .05) * math.sin(th) ** (2 / n)
        y = yk + (yg - yk) * (1 - math.cos(th) ** (2 / n))
        # the stem rakes forward with height, the transom aft
        f = (y - yk) / (yg - yk)
        z += f * (.42 * smooth(.6, 1, s) - .22 * (1 - smooth(0, .25, s)))
        return (x + off * math.sin(th) ** .5, y - off * math.cos(th) ** .5, z)
    def half_at(st, y):
        """Half-breadth of the planking at height y."""
        w, yk, yg, n, z, _ = st
        q = clamp01(1 - (y - yk) / (yg - yk))
        th = math.acos(q ** (n / 2))
        return .05 + (w - .05) * math.sin(th) ** (2 / n)
    def y_at(st, x):
        """Height of the planking's underside at half-breadth x."""
        w, yk, yg, n, z, _ = st
        q = clamp01((x - .05) / (w - .05))
        th = math.asin(q ** (n / 2))
        return yk + (yg - yk) * (1 - math.cos(th) ** (2 / n))
    S = [i / NS for i in range(NS + 1)]
    ST = [sta(s) for s in S]
    # strakes: each laps outside the one below it, so every land is a little step that catches a shadow line
    ts = [k / NSTR for k in range(NSTR + 1)]
    outer_t = [(ts[0], 0.)]
    for k in range(1, NSTR + 1):
        outer_t.append((ts[k], 0.))
        if k < NSTR: outer_t.append((ts[k], LAP))
    for sd in (1, -1):
        rows = [[pt(st, t, o) for t, o in outer_t] for st in ST]
        rows = [[(sd * p[0], p[1], p[2]) for p in r] for r in rows]
        vr = [b.verts(r) for r in rows]
        vv = [(j // 2) * .1 + (j % 2) * .098 for j in range(len(outer_t))]     # one texture plank per strake
        for i in range(NS):
            for k in range(len(outer_t) - 1):
                pa = rows[i][k]
                ctr = (0, y0 + D * .9, ST[i][4])
                ua, uc = rows[i][k][2] / 2.4, rows[i + 1][k][2] / 2.4
                b.face([vr[i][k], vr[i + 1][k], vr[i + 1][k + 1], vr[i][k + 1]], 'wood',
                       [(ua, vv[k]), (uc, vv[k]), (uc, vv[k + 1]), (ua, vv[k + 1])], out=sub(pa, ctr))
        # the inside: ceiling planks, smooth, a plank's thickness in
        inner_t = [k / 4 for k in range(5)]
        ri = [[pt(st, t, -.035) for t in inner_t] for st in ST]
        ri = [[(sd * p[0], p[1] + (.035 if j == 0 else 0), p[2]) for j, p in enumerate(r)] for r in ri]
        vi = [b.verts(r) for r in ri]
        for i in range(NS):
            for k in range(4):
                q = [ri[i][k], ri[i + 1][k], ri[i + 1][k + 1], ri[i][k + 1]]
                b.face([vi[i][k], vi[i + 1][k], vi[i + 1][k + 1], vi[i][k + 1]], 'deck',
                       [(p[2] / 4, (k + p[0] * 0) * .12) for p in q], out=(-sd * .4, 1, 0))
        # the gunwale: a capping rail over the sheer strake, outer edge to inner
        go = [rows[i][-1] for i in range(NS + 1)]; gi = [ri[i][-1] for i in range(NS + 1)]
        top = [add(p, (sd * .03, .045, 0)) for p in go]; topi = [add(p, (-sd * .02, .045, 0)) for p in gi]
        vgo, vtop, vtopi, vgi = b.verts(go), b.verts(top), b.verts(topi), b.verts(gi)
        for i in range(NS):
            b.face([vgo[i], vgo[i + 1], vtop[i + 1], vtop[i]], 'spar', out=(sd, .3, 0))
            b.face([vtop[i], vtop[i + 1], vtopi[i + 1], vtopi[i]], 'spar', out=(0, 1, 0))
            b.face([vtopi[i], vtopi[i + 1], vgi[i + 1], vgi[i]], 'spar', out=(-sd, .3, 0))
    # transom: outside and inside faces across the after station
    st0 = ST[0]
    half = [pt(st0, t) for t in [k / 6 for k in range(7)]]
    loop = [(-p[0], p[1], p[2] - .01) for p in half[::-1]] + [(p[0], p[1], p[2] - .01) for p in half[1:]]
    top = max(p[1] for p in loop) + .045
    poly = loop + [(loop[-1][0], top, loop[-1][2]), (loop[0][0], top, loop[0][2])]
    b.face(b.verts(poly), 'wood', [(p[0] / 1.6, p[1] / 1.6) for p in poly], out=(0, 0, -1))
    poly_i = [(p[0] * .97, p[1] + .02, p[2] + .05) for p in poly]
    b.face(b.verts(poly_i), 'deck', [(p[0] / 4, p[1] / 4) for p in poly_i], out=(0, 0, 1))
    # keel and stem: one timber under her from the transom round the forefoot up to the stem head
    kp = [(ST[i][1], ST[i][4]) for i in range(NS + 1)]
    kp += [(lerp(ST[-1][1], ST[-1][2], f), zs + .42 * f + .03) for f in (.35, .7, 1.0)]
    kp[-1] = (kp[-1][0] + .1, kp[-1][1] + .05)
    for i in range(len(kp) - 1):
        (ya, za_), (yc_, zc_) = kp[i], kp[i + 1]
        beam(b, (0, ya - .06, za_), (0, yc_ - .06, zc_), .12, .14, 'spar', up=(0, 0, 1) if i >= NS else (0, 1, 0))
    # thwarts, and the oars stowed along them
    for s in (.2, .36, .52, .68, .82):
        i = s * NS; i0 = int(i); f = i - i0
        st = tuple(lerp(ST[i0][k], ST[min(i0 + 1, NS)][k], f) for k in range(6))
        yt = ST[NS // 2][2] - .3
        box(b, (0, yt, st[4]), (2 * half_at(st, yt) - .04, .05, .24), 'spar')
    # chocks under her keel and bilges, on the deck (and the hatch grating)
    for s in (.22, .5, .74):
        i = s * NS; i0 = int(i); f = i - i0
        st = tuple(lerp(ST[i0][k], ST[min(i0 + 1, NS)][k], f) for k in range(6))
        dy = deck_y(st[4])
        box(b, (0, (dy + st[1] - .12) / 2, st[4]), (.36, st[1] - .12 - dy, .3), 'wood')
        for sd in (1, -1):
            xb_ = .55; yb_ = y_at(st, xb_)
            box(b, (sd * xb_, (dy + yb_) / 2, st[4]), (.3, yb_ - dy + .02, .3), 'wood')
    for xo in (-.35, -.12, .12, .35):
        yo = ST[NS // 2][2] - .255
        beam(b, (xo, yo, zt + 1.2), (xo, yo, zs - 1.4), .07, .04, 'spar')


# ---------------------------------------------------------------- rudder
def build_rudder():
    b = Builder('rudder')
    kb = -keel(Z0) + .05
    def zfa(y): return (zpost(min(y, TUCK)) if y <= TUCK else zT(TUCK)) - .33     # after face of the sternpost
    ytop = TUCK + .95
    prof_y = [kb, -3.0, -1.5, 0, 1.0, TUCK - .9, TUCK, ytop]
    back = {kb: 1.55, -3.0: 1.45, -1.5: 1.25, 0: 1.0, 1.0: .78, TUCK - .9: .55, TUCK: .52, ytop: .5}
    fore = [(zfa(y), y) for y in prof_y]
    aft = [(zfa(y) - back[y], y) for y in prof_y]
    # thickness: .2 a side at the fore edge, .1 at the after edge (two strips, closed)
    F = [b.verts([(s * .21, y, z) for z, y in fore]) for s in (1, -1)]
    A = [b.verts([(s * .1, y, z) for z, y in aft]) for s in (1, -1)]
    n = len(prof_y)
    for i in range(n - 1):
        for s in (0, 1):
            b.face([F[s][i], F[s][i + 1], A[s][i + 1], A[s][i]], 'hull_bottom' if prof_y[i + 1] <= .2 else 'hull_black')
        b.face([A[0][i], A[0][i + 1], A[1][i + 1], A[1][i]], 'hull_bottom' if prof_y[i + 1] <= .2 else 'hull_black')
        b.face([F[0][i], F[0][i + 1], F[1][i + 1], F[1][i]], 'hull_bottom' if prof_y[i + 1] <= .2 else 'hull_black')
    b.face([F[0][0], A[0][0], A[1][0], F[1][0]], 'hull_bottom')
    b.face([F[0][-1], A[0][-1], A[1][-1], F[1][-1]], 'hull_black')
    # pintles and gudgeons: iron straps round the fore part of the rudder and onto the post
    for y in (-3.4, -2.0, -.6, .8, 2.1):
        z = zfa(y)
        box(b, (0, y, z - .25), (.5, .1, .7), 'iron')
        box(b, (0, y + .12, z + .25), (.56, .1, .6), 'iron')
    return b.finish(sharp=30)


# ---------------------------------------------------------------- masts and yards
def mast_dims(name):
    """Radii: lower mast at the partners, topmast heel, topgallant heel (Miller: about an inch per yard of length)."""
    return {'main': (.44, .27, .14), 'fore': (.4, .25, .13), 'mizzen': (.28, .17, .1)}[name]


def build_masts():
    b = Builder('masts')
    for name in ('fore', 'main', 'mizzen'):
        m = MAST[name]; mz = m['z']; r0, rt, rg = mast_dims(name)
        heel = dseg(mz) - .1; top, cap, R0 = m['top'], m['cap'], m['topR']
        H = top - heel
        lathe(b, (0, heel, mz), (0, top, mz), [(0, r0), (.6, r0 * .96), (.9, r0 * .86), (1, r0 * .8)], 'spar', 14)
        # masthead (square-ish) from the top to the cap
        lathe(b, (0, top, mz), (0, cap, mz), [(0, r0 * .72), (1, r0 * .68)], 'spar', 8)
        # woolding: rope bands round the made mast
        y = heel + 1.6
        while y < top - 1.2:
            rr = r0 * (1 - .2 * (y - heel) / H) + .03
            cyl(b, (0, y - .08, mz), (0, y + .08, mz), rr, rr, 'dark', 12)
            y += 1.15
        # cheeks / hounds under the top, trestle trees and crosstrees
        for x in (-1, 1):
            box(b, (x * (r0 * .72 + .08), top - 1.0, mz), (.16, 1.8, .5), 'spar')
            box(b, (x * (r0 * .72 + .14), top - .14, mz + .15), (.2, .26, 2 * R0 * .85), 'spar')
        for dz in (-.6 * R0, .05, .7 * R0):
            box(b, (0, top - .03, mz + dz + .15), (2 * R0 * .92, .2, .22), 'spar')
        # the round top: platform with a rim
        zt = mz + .15
        cyl(b, (0, top + .1, zt), (0, top + .22, zt), R0, R0, 'wood', 20)
        ring(b, (0, top + .05, zt), R0 - .05, R0 + .02, .62, 'wood', 'wood', 22)
        # the lower-mast cap, and the topmast in front of the masthead
        tz0 = mz + r0 * .72 + rt * .9
        box(b, (0, cap - .18, mz + (tz0 - mz) / 2), (r0 * 1.6 + .1, .36, (tz0 - mz) + r0 * 1.5 + rt * 1.5), 'spar')
        tmh = m['topmast']; tlen = tmh - (top - .9)
        tz1 = mz + .12
        lathe(b, (0, top - .9, tz0), (0, tmh + .55, tz1), [(0, rt * .9), (.08, rt), (.7, rt * .82), (.92, rt * .7), (.93, rt * .6), (1, rt * .55)], 'spar', 10)
        if m['truck'] > tmh + .5:
            # topmast crosstrees and cap, topgallant mast to the truck
            yx = tmh - .9
            for x in (-1, 1): box(b, (x * (rt * .7 + .08), yx, tz1), (.12, .16, 1.4), 'spar')
            for dz in (-.4, .5): box(b, (0, yx + .1, tz1 + dz), (2.2 if name != 'mizzen' else 1.5, .12, .14), 'spar')
            gz0 = tz1 + rt * .55 + rg + .03
            box(b, (0, tmh + .45, (tz1 + gz0) / 2), (rt * 1.5, .25, gz0 - tz1 + rt * 1.3), 'spar')
            gz1 = mz + .2
            lathe(b, (0, yx - .7, gz0), (0, m['truck'], gz1), [(0, rg), (.6, rg * .8), (.9, rg * .62), (1, rg * .5)], 'spar', 8)
            cyl(b, (0, m['truck'] - .02, gz1), (0, m['truck'] + .12, gz1), rg * 1.6, rg * 1.5, 'spar', 10)
        else:
            cyl(b, (0, tmh + .5, tz1), (0, tmh + .62, tz1), rt * 1.4, rt * 1.3, 'spar', 10)
    # bowsprit, with its gammoning, the sprit top and sprit topmast
    bs = J['BOWSPRIT']; h, e = tuple(bs['heel']), tuple(bs['end'])
    lathe(b, h, e, [(0, bs['r0'] * .9), (.12, bs['r0']), (.5, bs['r0'] * .82), (.95, bs['r1'] * 1.05), (1, bs['r1'])], 'spar', 12)
    d = norm(sub(e, h))
    zg = stem_z(J['beakhead']['y']) + .2
    tg = (zg - h[2]) / (e[2] - h[2])
    for k in range(4):
        p = add(h, mul(sub(e, h), tg + k * .012))
        cyl(b, add(p, mul(d, -.06)), add(p, mul(d, .06)), bs['r0'] * .9 + .04, bs['r0'] * .9 + .04, 'dark', 10)
    gp = add(h, mul(sub(e, h), tg + .018))
    for xg in (-.12, .12):
        cyl(b, add(gp, (xg, 0, 0)), (xg, J['beakhead']['y'] + .05, zg + .25), .05, .05, 'dark', 5)
    st = bs['spritTopmast']; sh, sk = tuple(st['heel']), tuple(st['truck'])
    cyl(b, add(sh, (0, -.15, 0)), add(sh, (0, .02, 0)), .85, .85, 'wood', 14)
    ring(b, add(sh, (0, -.1, 0)), .8, .86, .35, 'wood', 'wood', 14)
    box(b, add(e, (0, .05, -.1)), (.55, .5, .7), 'spar')
    lathe(b, add(sh, (0, -.4, 0)), sk, [(0, .15), (.7, .12), (.95, .08), (1, .07)], 'spar', 8)
    cyl(b, add(sk, (0, -.02, 0)), add(sk, (0, .1, 0)), .14, .13, 'spar', 8)
    # the two sprit yards (static)
    for key, r in (('spritsail', .2), ('spritTopsail', .11)):
        q = bs[key]; zq = q['z']
        if key == 'spritTopsail':   # 0.6 m forward of the sprit topmast at its height (as rig.ts)
            zq = sh[2] + (sk[2] - sh[2]) * (q['y'] - sh[1]) / (sk[1] - sh[1]) + .6
        yard(b, q['y'], zq, q['hw'], r)
        if key == 'spritsail':
            t = (q['z'] - h[2]) / (e[2] - h[2]); pb = add(h, mul(sub(e, h), t))
            cyl(b, (0, q['y'] + r, q['z']), add(pb, (0, -bs['r0'] * .7, 0)), .07, .07, 'dark', 6)
    return b.finish(merge=0, sharp=35)


def ring(b, c, r_in, r_out, h, mat_out, mat_in, seg=20):
    """An open band (the rim of a round top): outer wall, inner wall, top edge."""
    pts = lambda r, y: [(c[0] + r * math.cos(2 * math.pi * k / seg), y, c[2] + r * math.sin(2 * math.pi * k / seg)) for k in range(seg)]
    ob, ot, ib, it = pts(r_out, c[1]), pts(r_out, c[1] + h), pts(r_in, c[1]), pts(r_in, c[1] + h)
    vob, vot, vib, vit = b.verts(ob), b.verts(ot), b.verts(ib), b.verts(it)
    for k in range(seg):
        k2 = (k + 1) % seg; a = 2 * math.pi * (k + .5) / seg
        o = (math.cos(a), 0, math.sin(a))
        b.face([vob[k], vob[k2], vot[k2], vot[k]], mat_out, [(k / seg * 4, 0), (k2 / seg * 4, 0), (k2 / seg * 4, h / 12), (k / seg * 4, h / 12)], out=o)
        b.face([vib[k], vib[k2], vit[k2], vit[k]], mat_in, out=mul(o, -1))
        b.face([vot[k], vot[k2], vit[k2], vit[k]], mat_in, out=(0, 1, 0))
        b.face([vob[k], vob[k2], vib[k2], vib[k]], mat_in, out=(0, -1, 0))


def yard(b, y, z, hw, r):
    """A yard across the ship (along x) at height y, station z: tapered to the yardarms, with slings and cleats."""
    lathe(b, (-hw, y, z), (hw, y, z), [(0, r * .38), (.05, r * .45), (.06, r * .55), (.25, r * .82), (.5, r), (.75, r * .82),
                                        (.94, r * .55), (.95, r * .45), (1, r * .38)], 'spar', 8)
    cyl(b, (-r * 1.5, y, z), (r * 1.5, y, z), r * 1.12, r * 1.12, 'dark', 8)     # slings
    for s in (-1, 1):
        cyl(b, (s * hw * .9, y, z), (s * hw * .92, y, z), r * .62, r * .62, 'dark', 6)


def build_yards(root):
    out = []
    for name in ('fore', 'main'):
        m = MAST[name]; mz = m['z']
        b = Builder('yard_' + name)
        for q, r in zip(m['yards'], (.25, .17, .1)):
            yard(b, q['y'], mz + .6, q['hw'], r * (1.05 if name == 'main' else 1))
            # parrel / truss holding the yard to the mast
            box(b, (0, q['y'], mz + .6 - r * 1.2), (r * 2.4, r * 1.2, .14), 'dark')
        out.append(b.finish(origin=(0, 0, mz), parent=root))
    m = MAST['mizzen']; mz = m['z']
    b = Builder('yard_mizzen')
    lat = m['lateen']; fa, pk = tuple(lat['fore']), tuple(lat['peak'])
    lathe(b, fa, pk, [(0, .07), (.15, .12), (.4, .2), (.6, .17), (.9, .1), (1, .07)], 'spar', 8)
    tl = (mz + .6 - fa[2]) / (pk[2] - fa[2])
    pp = add(fa, mul(sub(pk, fa), tl)); dl = norm(sub(pk, fa))
    cyl(b, add(pp, mul(dl, -.3)), add(pp, mul(dl, .3)), .24, .24, 'dark', 8)
    out.append(b.finish(origin=(0, 0, mz), parent=root))
    # the mizzen topsail yard and the crossjack brace square on their own pivot (rig.ts mizTopPivot)
    b = Builder('yard_miztop')
    for q in m['yards']:
        yard(b, q['y'], mz + .6, q['hw'], .12)
    cj = m.get('crossjack')
    if cj: yard(b, cj['y'], mz + .6, cj['hw'], .15)
    out.append(b.finish(origin=(0, 0, mz), parent=root))
    return out


# ---------------------------------------------------------------- guns
GUN_SPEC = {  # barrel length, breech radius, muzzle radius (m) by shot weight
    32: (3.0, .29, .21), 24: (2.9, .26, .19), 18: (2.8, .24, .17), 12: (2.7, .21, .15),
    9: (2.75, .2, .14), 6: (2.5, .17, .12), 5: (2.45, .16, .115), 4: (2.2, .14, .1), 3: (2.0, .13, .09)}


# how far each tier's muzzle face stands outside the planking (x minus C.sideX(z, y) at the port centre), run out
# (loaded): the game slides a whole side inboard by up to 0.9 m while it reloads
MUZZLE_OUT = {'lower': .8, 'upper': .8, 'quarterdeck': .5, 'poop': .5}


def build_guns(root):
    out = []
    for side, tag in ((1, 'S'), (-1, 'P')):
        b = Builder('guns_' + tag)
        for p in PORTS:
            L, rb, rm = GUN_SPEC.get(p['lb'], GUN_SPEC[min(GUN_SPEC, key=lambda k: abs(k - p['lb']))])
            y = p['y']
            z = p['z']
            xm = sideX(z, y) + MUZZLE_OUT.get(p['tier'], .6)
            xb = xm - L
            def P(lx, ly=0., lz=0.): return (side * lx, y + ly, z + lz)
            # barrel: breech to muzzle with reinforce rings and the swelling at the muzzle
            lathe(b, P(xb - .14), P(xm), [(0, 0), (.025, rb * .45), (.05, rb), (.3, rb * .96), (.31, rb * 1.05), (.33, rb * .9),
                                          (.9, rm * .95), (.96, rm * 1.15), (1, rm * 1.1)], 'iron', 10)
            cyl(b, P(xm - .02), P(xm + .006), rm * .55, rm * .55, 'dark', 8)        # the bore
            # truck carriage on the gun deck
            # run out: the fore end of the carriage hard up against the inside of the side (the side tumbles home, so
            # the inner face is measured at the top of the carriage)
            dk = p['deck']
            cl = L * .52; xc1 = sideX(z, y - .05) - T - .02; xc0 = xc1 - cl
            for sz in (-1, 1):
                prism_x = [(xc0, dk + .14), (xc1, dk + .14), (xc1, y - .05), (xc0 + cl * .55, y - .05), (xc0 + cl * .4, y - .2), (xc0, y - .28)]
                vs0 = b.verts([P(x, yy - y, sz * (rb + .02)) for x, yy in prism_x])
                vs1 = b.verts([P(x, yy - y, sz * (rb + .13)) for x, yy in prism_x])
                n = len(prism_x)
                b.face(vs0, 'wood'); b.face(vs1[::-1], 'wood')
                for i in range(n):
                    j = (i + 1) % n
                    b.face([vs0[i], vs0[j], vs1[j], vs1[i]], 'wood')
            for xa in (xc0 + .2, xc1 - .2):
                box(b, P(xa, dk + .2 - y), (.16, .14, 2 * rb + .5), 'wood')
                for sz in (-1, 1):
                    cyl(b, P(xa, dk + .16 - y, sz * (rb + .2)), P(xa, dk + .16 - y, sz * (rb + .3)), .16, .16, 'wood', 6)
        out.append(b.finish(parent=root, sharp=40))
    return out


# ---------------------------------------------------------------- main
def tri_count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons) if o.type == 'MESH' else 0


def main():
    out_glb = os.path.join(ROOT, 'public', 'models', 'manofwar.glb')
    out_blend = os.path.join(ROOT, 'models', 'manofwar.blend')
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    os.makedirs(os.path.dirname(out_blend), exist_ok=True)
    if os.environ.get('NOTEX') != '1':
        try:
            import textures_mow
            textures_mow.build(TEX)
        except ImportError:
            pass
        except Exception as ex:  # noqa: BLE001  (their failure must not stop the build)
            print('textures_mow failed:', repr(ex))

    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_materials()
    root = empty('manofwar', (0, 0, 0), None, 1)
    for f in (build_hull, build_wales, build_upperworks, build_deck_fittings, build_rudder, build_masts):
        ob = f(); ob.parent = root
    build_yards(root)
    build_guns(root)
    empty('flag_mast_head', tuple(J['FLAG']['at']), root, .3)
    if os.environ.get('NODECOR') != '1':
        try:
            import mow_decor
            for ob in mow_decor.build(root, J) or []:
                if ob.parent is None: ob.parent = root
        except ImportError:
            pass
        except Exception as ex:  # noqa: BLE001
            import traceback; traceback.print_exc()
            print('mow_decor failed:', repr(ex))
    bpy.context.view_layer.update()

    total = 0
    for o in sorted(bpy.data.objects, key=lambda o: o.name):
        if o.parent == root and o.type == 'MESH':
            t = tri_count(o) + sum(tri_count(c) for c in o.children_recursive)
            total += t
            print(f'  {o.name:16s} {t:7d} tris')
    print(f'objects: {len(bpy.data.objects)}  triangles: {total}')
    if ENTRY: print('entry port z', round(ENTRY['z'], 2))
    for name, lines, yc, foot in CHANNELS:
        print(f'  channel {name}: deadeyes z {lines[0][0]:.2f}..{lines[-1][0]:.2f}, channel y {yc:.2f}')

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=out_blend, compress=True)
    bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', export_yup=True, export_apply=True,
                              export_image_format='JPEG', export_image_quality=88, export_extras=False)
    print('wrote', out_glb, os.path.getsize(out_glb) // 1024, 'KB')
    print('wrote', out_blend, os.path.getsize(out_blend) // 1024, 'KB')


if __name__ == '__main__':
    main()
