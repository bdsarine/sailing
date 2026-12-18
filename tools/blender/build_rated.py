"""Build the c.1760 rated ships procedurally in Blender and export them for the game: the 32-gun frigate (HMS Southampton,
1757) and the 74 (HMS Bellona, 1760).

Run (no Blender UI needed, uses the `bpy` package):
    SHIP=frigate     python tools/blender/build_rated.py   # public/models/frigate.glb + models/frigate.blend
    SHIP=seventyfour python tools/blender/build_rated.py   # public/models/seventyfour.glb + models/seventyfour.blend
    (OUT=/some/dir writes the glb/blend there instead: scratch tests; NOTEX=1 / NODECOR=1 skip the other agents' modules)

Every number comes from src/game/<SHIP>.json (the single source of truth, read live). The topsides are exactly hulls.ts
C.sideX(z, y) above maxBreadthY; below it the hull rounds down to the keel; a round tuck under the flat transom; a ROUND
BOW (the bow planking runs up to the forecastle rail, no beakhead bulkhead) with the knee of the head (cutwater) forward
of the stem. Adapted from build_manofwar.py (the table-driven 1660 two-decker), for c.1760: lidded ports red inside,
lidless barricade ports, sweep ports (frigate), black wales, blue upper strakes, channels ABOVE the upper-deck ports with
wood deadeyes, an open waist with gangways, a double wheel, D-shaped tops, jib-boom, spritsail (and sprit topsail) yards.

All geometry is written in GAME coordinates (x starboard, y up, z toward the bow, metres; waterline y = 0) and mapped to
Blender by G(p) = (-x, -z, y), so the glTF lands exactly in game space.

glb parts (directly under the root): hull, wales, upperworks, deck_fittings, rudder, masts, yard_fore, yard_main,
yard_mizzen (the lateen), yard_miztop (mizzen topsail yard + crossjack, rig.ts mizTopPivot; MIZTOP=0 merges them into
yard_mizzen), guns_S, guns_P, flag_mast_head (empty), plus `stern` and `decor` from rated_decor.py (if present).

---------------------------------------------------------------- ctx passed to rated_decor.build(root, J, ctx)
(full text: /home/claude/era/hull/CTX.md)
  kind, J, root, mod            ship kind, the JSON, the root empty, this module
  surf(zn, y, side) / surf_n    outer planking point / outward normal (game coords; side +1 starboard, -1 port)
  sideX(z, y)                   hulls.ts C.sideX;  RAIL(z) top of the side (rail cap RAIL-.10 .. RAIL+CAP, CAP=.07);  T=.3
  deck_t, dseg, upper_deck      deck heights;  BOUNDS (breaks), SEG_NAMES;  stem_z(y), STEM_TOP, Z0, Z1, ZSTEM
  TUCK, TTOP, zT(y), hwT(y), transom_n   the transom
  PORTS, ENTRY, wale_bands(z), blue_y(z), CHANNELS, SWIVELS, HEAD, GANGWAYS   features already built
  mat(name), MATS, Builder, lathe, cyl, box, obox, beam, tube, prism, bez, clip, G, add, sub, mul, dot, cross, norm, lerp, lt
Decor returns objects named `stern` and `decor`.
"""
import json
import math
import os
import random
import sys
import types

import bpy  # noqa: I001  (bpy must load before bmesh)
import bmesh

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
SHIP = os.environ.get('SHIP', 'frigate')
if SHIP not in ('frigate', 'seventyfour'): raise SystemExit('SHIP must be frigate or seventyfour')
J = json.load(open(os.path.join(ROOT, 'src', 'game', SHIP + '.json')))
TEX = os.path.join(HERE, 'tex')
BIG = SHIP == 'seventyfour'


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
YB = J.get('maxBreadthY', 2.0)
XK = .24 if BIG else .19      # half-width of keel, stem and sternpost at the rabbet
KH = .5 if BIG else .4        # depth of the keel below the rabbet
T = .3                        # thickness of the side (bulwarks, port linings)
CAP = .07                     # the rail cap stands this far above RAIL(z)
STN = J['stern']; TUCK = STN['tuckY']
ZSTEM = Z1 + .3               # the stem column: both sides close onto the stem timber
EXT = 1.0                     # nominal length of the counter columns (aft of Z0)
GUNS = {k: v for k, v in J['GUNS'].items() if not k.startswith('_')}
HEAD = J['head']
MAST = J['MASTS']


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


ZBOW = J['plan'][-4][0]       # from here forward the bow runs in to the stem along a smooth curve through the tables


def pchip(pts):
    """Monotone cubic (Fritsch-Carlson) through [(x, y)]: the bow's waterlines and rail line come out fair, without
    the kinks of the piecewise-linear tables (the tables' points are kept exactly)."""
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]; n = len(pts)
    d = [(ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]) for i in range(n - 1)]
    m = [d[0]] + [0. if d[i - 1] * d[i] <= 0 else 2 / (1 / d[i - 1] + 1 / d[i]) for i in range(1, n - 1)] + [d[-1]]
    def f(x):
        if x <= xs[0]: return ys[0]
        if x >= xs[-1]: return ys[-1]
        i = max(k for k in range(n - 1) if xs[k] <= x)
        h = xs[i + 1] - xs[i]; t = (x - xs[i]) / h
        return ((2 * t ** 3 - 3 * t * t + 1) * ys[i] + (t ** 3 - 2 * t * t + t) * h * m[i] +
                (-2 * t ** 3 + 3 * t * t) * ys[i + 1] + (t ** 3 - t * t) * h * m[i + 1])
    return f


def _bow_curve(tab):
    pts = [(z, v) for z, v in tab if ZBOW <= z < ZSTEM - .05] + [(ZSTEM, XK)]
    return pchip(pts)


_BOW_W, _BOW_RW = _bow_curve(J['plan']), _bow_curve(J['railHW'])


def W(z): return plan(z) if z <= ZBOW else max(XK, _BOW_W(z))
def RW(z): return railHW(z) if z <= ZBOW else max(XK, min(_BOW_RW(z), W(z) - .05))


def RAIL(zn):
    if zn < Z0: return lerp(lt(J['rail'], Z0), TTOP, clamp01((Z0 - zn) / EXT))
    return lt(J['rail'], zn)


def side_top(z, y):
    pw, rw, ry = W(z), RW(z), RAIL(z)
    return pw - (pw - rw) * min(1, (y - YB) / max(.5, ry - YB)) ** 1.4


# deck segments (poop, quarterdeck, waist, forecastle): found from the steps in the deck table. The last step of the
# table (down to the head grating, forward of the stem) is not a break of the hull: the round bow runs up to the
# forecastle rail and the forecastle deck runs to the stem.
def _segments():
    d = J['deck']; cuts, head_cut = [], None
    for (za, ya), (zb, yb) in zip(d, d[1:]):
        if zb - za <= .6 and abs(yb - ya) > .8:
            if za > J['MASTS']['fore']['z'] and yb < ya:      # the drop to the head grating, forward of the foremast
                if head_cut is None: head_cut = za
                continue
            cuts.append((za, zb))
    segs, lo = [], -99.
    for za, zb in cuts:
        segs.append((lo, za, (za + zb) / 2)); lo = zb
    segs.append((lo, head_cut if head_cut is not None else 99., 99.))
    return segs, [(a + b) / 2 for a, b in cuts]


SEGS, BOUNDS = _segments()         # SEGS: (plateau lo, plateau hi, segment end); BOUNDS: z of the bulkheads
WAIST = min(range(len(SEGS)), key=lambda i: deck_t((max(SEGS[i][0], Z0) + min(SEGS[i][1], Z1)) / 2))
SEG_NAMES = ['poop', 'quarterdeck'][2 - WAIST:] + ['waist'] + ['forecastle'] * (len(SEGS) - WAIST - 1)


def seg_of(z):
    for i, b in enumerate(BOUNDS):
        if z < b: return i
    return len(BOUNDS)


def dseg(zn, i=None):
    """The weather deck height at zn (flat across the steps; the bulkheads stand at BOUNDS)."""
    if i is None: i = seg_of(zn)
    lo, hi, _ = SEGS[i]
    return deck_t(min(max(zn, lo, Z0), hi))


def upper_deck(z):
    """The upper (gun) deck: the waist deck, carried on fore and aft under the quarterdeck and forecastle."""
    lo, hi, _ = SEGS[WAIST]
    return deck_t(min(max(z, lo), hi)) + .012 * (max(0, lo - z) + max(0, z - hi))


# ---------------------------------------------------------------- ports (needed by the lines: the run aft)
TIER_NAMES = [t for t in ('lower', 'upper') if t in GUNS]           # the lidded gun decks, lowest first


def port_list():
    """Every port on one side: dict(tier, z, y, w, h, lids, open, deck)."""
    out = []
    for tier, g in GUNS.items():
        w, h = g.get('w', .78), g.get('h', .78)
        for z in g['z']:
            if tier == 'lower': gd, opn = J.get('lowerDeck', 1.0), False
            elif tier == 'upper':
                gd = upper_deck(z); opn = abs(dseg(z) - gd) < .3
            else:
                gd, opn = dseg(z), True
                # a barricade gun under a higher deck (the 74's aftmost quarterdeck guns under the poop) stands on the
                # deck it fires from: the next segment forward, carried aft under the higher one
                if gd > g['y'] - h / 2 - .05:
                    i = seg_of(z)
                    gd = min(dseg(z, j) for j in (max(0, i - 1), min(len(SEGS) - 1, i + 1)))
            out.append(dict(tier=tier, z=z, y=g['y'], w=w, h=h, lids=g.get('lids', tier in ('lower', 'upper')),
                            open=opn, deck=gd, lb=g['lb'], z0=z - w / 2, z1=z + w / 2, y0=g['y'] - h / 2, y1=g['y'] + h / 2))
    sw = J.get('sweeps')
    if sw:
        for z in sw['z']:
            out.append(dict(tier='sweep', z=z, y=sw['y'], w=sw['w'], h=sw['h'], lids=True, open=False, deck=None, lb=0,
                            z0=z - sw['w'] / 2, z1=z + sw['w'] / 2, y0=sw['y'] - sw['h'] / 2, y1=sw['y'] + sw['h'] / 2))
    return out


PORTS = port_list()
GUN_PORTS = [p for p in PORTS if p['tier'] != 'sweep']
AFT_PORT = min(p['z0'] for p in PORTS if p['y0'] < TUCK) - .1


# ---------------------------------------------------------------- hull lines
def nbilge(z): return 2.7 - .35 * smooth(.38 * Z1, .86 * Z1, z) - .45 * smooth(.39 * Z0, .93 * Z0, z)
def rabbet(z): return -keel(z) + KH


def Hb(z, y):
    if y >= YB: return side_top(z, y)
    r = rabbet(z); t = clamp01((YB - y) / (YB - r)); n = nbilge(z)
    return XK + (W(z) - XK) * (1 - t ** n) ** (1 / n)


def x_end(y):
    """Half-breadth of the aftmost station below the tuck: the round tuck narrowing into the sternpost."""
    u = clamp01((y + 1.0) / (TUCK + 1.0))
    return XK + (hwT(TUCK) - XK) * u ** 3.0


SC = TUCK / 2.9


def blendW(z, y):
    zs = lerp(.37 * Z0, AFT_PORT, clamp01((y + 2 * SC) / (3.4 * SC)))
    return smooth(zs, Z0, z) ** 1.3


def X(z, y):
    h = Hb(z, y)
    if y < TUCK and z < .25 * Z0:
        w = blendW(z, y)
        if w > 0: h += (min(h, x_end(y)) - h) * w
    return h


def zpost(y):
    """The sternpost (the after end of the planking below the tuck)."""
    k = keel(Z0)
    return Z0 + (zT(TUCK) - Z0) * clamp01((y + k) / (TUCK + k))


def R(y):
    yf = keel(Z1)
    return J['stemRake'] * clamp01((y + yf) / (HEAD['y'] + yf)) ** 1.5


RAKE_Z = max(GUNS[TIER_NAMES[0]]['z']) - .2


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
def lerp_v(a, c, t): return (lerp(a[0], c[0], t), lerp(a[1], c[1], t), lerp(a[2], c[2], t))


def G(p):
    """Game (x, y, z) -> Blender (X, Y, Z). Mirrors once; the glTF loader mirrors back."""
    return (-p[0], -p[2], p[1])


BS = J['BOWSPRIT']


def on_line(a, c, z):
    """Point of the line a->c at station z."""
    t = (z - a[2]) / (c[2] - a[2]); return add(a, mul(sub(c, a), t))


def bowsprit_y(z): return on_line(tuple(BS['heel']), tuple(BS['end']), z)[1]


# the stem head: a little above the forecastle rail, under the bowsprit
STEM_TOP = min(RAIL(ZSTEM) + .16, bowsprit_y(stem_z(RAIL(ZSTEM))) - BS['r0'] * .9 - .05)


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
# flat period colours (linear; textures_1760.py's palette): used as they are without a texture. A texture made for this
# ship by textures_1760.py (tex/<kind>_<file>.png, + _n normal, + _mr metallic-roughness) carries its final colour.
PERIOD = {  # name: (colour, roughness, metallic, texture file)
    'hull_side': ((.26, .17, .085), .75, 0., 'topside'),     # natural oiled oak, honey/ochre
    'hull_black': ((.035, .03, .025), .6, 0., None),          # tar
    'hull_bottom': ((.6, .57, .46), .85, 0., 'bottom'),       # white stuff
    'hull_inner': ((.2, .035, .015), .75, 0., 'inner'),       # red ochre inboard
    'deck': ((.36, .3, .22), .8, 0., 'deck'),
    'wood': ((.22, .14, .07), .75, 0., None),
    'spar': ((.3, .2, .1), .6, 0., None),
    'iron': ((.025, .025, .028), .45, .7, None),
    'dark': ((.012, .01, .008), .9, 0., None),
    'gilt': ((.42, .27, .07), .45, .5, 'gilt'),               # worn gold leaf over yellow ochre
    'frieze': ((.045, .09, .15), .7, 0., 'frieze'),
    'port_red': ((.22, .03, .015), .8, 0., None),
    'glass': ((.02, .025, .03), .15, .2, None),
    'netting': ((.4, .36, .27), .9, 0., 'netting'),           # canvas-covered hammocks, buff/grey
    'blue': ((.045, .09, .15), .7, 0., None),                 # blue upper strakes (Prussian, chalky)
}
TEXSIDE = False


def make_materials():
    global TEXSIDE
    for name, (col, rough, metal, fn) in PERIOD.items():
        own = tex_path(f'{SHIP}_{fn}', f'{SHIP}_{name}_albedo') if fn else tex_path(f'{SHIP}_{name}_albedo')
        nrm = tex_path(f'{SHIP}_{fn}_n', f'{SHIP}_{name}_normal') if fn else None
        mr = tex_path(f'{SHIP}_{fn}_mr', f'{SHIP}_{name}_mr') if fn else None
        MATS[name] = material(name, (1, 1, 1) if own else col, own, nrm if own else None, rough, metal, mr if own and name in ('gilt', 'glass') else None)   # (the game reads an mr map on gilt and glass only)
        if name == 'hull_side': TEXSIDE = bool(own) and os.environ.get('ZONES') != '1'


def mat(name):
    if name not in MATS:
        MATS[name] = material(name, (.5, .5, .5))
    return MATS[name]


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
        # UVs go by vertex, not by loop position: normal_flip() reverses the loop order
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
        for m in self.mats: me.materials.append(mat(m))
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


def tube(b, pts, r, mat, seg=6, closed=False):
    """A rope or rail along a polyline (closed ends; closed=True makes a ring)."""
    rings = []
    n = len(pts)
    for i, p in enumerate(pts):
        if closed: d = norm(sub(pts[(i + 1) % n], pts[(i - 1) % n]))
        else: d = norm(sub(pts[min(i + 1, n - 1)], pts[max(i - 1, 0)]))
        _, u, v = frame(d)
        rings.append(b.verts([add(p, add(mul(u, r * math.cos(2 * math.pi * k / seg)), mul(v, r * math.sin(2 * math.pi * k / seg))))
                              for k in range(seg)]))
    for i in range(n if closed else n - 1):
        i2 = (i + 1) % n
        for k in range(seg):
            k2 = (k + 1) % seg
            b.face([rings[i][k], rings[i][k2], rings[i2][k2], rings[i2][k]], mat)
    if not closed:
        b.face(rings[0], mat); b.face(rings[-1], mat)


def bez(p0, p1, p2, p3, n):
    out = []
    for i in range(n + 1):
        t = i / n; s = 1 - t
        out.append(tuple(s * s * s * p0[k] + 3 * s * s * t * p1[k] + 3 * s * t * t * p2[k] + t * t * t * p3[k] for k in range(len(p0))))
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


# ---------------------------------------------------------------- wales (heights along the side)
def sheer(z, aft, fwd):
    zm = MAST['main']['z']
    return aft * ((zm - z) / (zm - Z0)) ** 2 if z < zm else fwd * ((z - zm) / (Z1 - zm)) ** 2


MT, TT = GUNS[TIER_NAMES[0]], GUNS[TIER_NAMES[-1]]
M_SILL, M_HEAD = MT['y'] - MT['h'] / 2, MT['y'] + MT['h'] / 2      # the lowest lidded tier (main wales under it)
T_SILL, T_HEAD = TT['y'] - TT['h'] / 2, TT['y'] + TT['h'] / 2      # the upper lidded tier (sheer rail over it)
MPORTS = [p for p in PORTS if p['tier'] == TIER_NAMES[0]]
TPORTS = [p for p in PORTS if p['tier'] == TIER_NAMES[-1]]
TWO = len(TIER_NAMES) == 2


def dip_under(z, top, sill, ports, clear=.06):
    """Step a wale down where it would run into a port: the top stays `clear` under the sill, with short ramps."""
    lim = top
    for p in ports:
        d = abs(z - p['z']) - p['w'] / 2 - .1
        lim = min(lim, sill - clear + max(0, d) / .35 * 1.0)
    return lim


# The bands are level (the port tiers are level in the JSON), at the heights textures_1760.py paints them on the
# topsides (rated_layout), so the projecting wales sit exactly on the painted black.
_MTOP = M_SILL - .10; _MBOT = _MTOP - .80
_MID = (M_HEAD + .22, T_SILL - .22) if TWO else None
_C0 = T_HEAD + .07
_C1 = max(_C0 + (.36 if TWO else .30), J.get('channels', {}).get('y', 0))


def wale_bands(z):
    """(bottom, top, projection) of each black band at station z, bottom to top: the broad main wales (two strakes, the
    thick stuff between them tarred too) under the lowest gun tier; on the 74 the middle wales (two strakes) between the
    tiers; the channel wale over the upper ports, on which the channels sit (the blue upper strakes run from its top)."""
    out = [(_MBOT, _MBOT + .32, .17), (_MBOT + .45, _MTOP, .2)]
    if TWO: out += [(_MID[0], _MID[0] + .24, .14), (_MID[1] - .24, _MID[1], .15)]
    y1 = max(_C0 + .06, min(_C1, RAIL(z) - .02))
    out.append((_C0, y1, .1))
    return out


def black_zones(z):
    """The heights painted black (wales and the stuff between them) at station z."""
    zs = [(_MBOT, _MTOP)]
    if TWO: zs.append(_MID)
    zs.append((_C0, min(_C1, RAIL(z))))
    return zs


NBANDS = len(wale_bands(0))


def blue_y(z): return _C1 + .045


def chain_foot(z):
    """Where the chains of the channels end: on the top of the black band under the upper ports."""
    return wale_bands(z)[-2][1]


# ---------------------------------------------------------------- entering port / steps
def choose_entry():
    """74: an entering port cut in the waist side at upper-deck level between two upper ports, battens down the side.
    Frigate: battens only, up the side to the gangway in the waist (no port). Steps clear every port they pass."""
    lo, hi, _ = SEGS[WAIST]
    zm = MAST['main']['z']; chm = J['channels']['main']
    target = chm[1] + 1.4
    best = None
    if TWO:
        up = sorted([p for p in TPORTS if lo + 1 < p['z'] < hi - 1], key=lambda p: p['z'])
        w = .9
        for a, c in zip(up, up[1:]):
            for kk in range(41):
                zc = lerp(a['z1'] + .1 + w / 2, c['z0'] - .1 - w / 2, kk / 40)
                if zc - w / 2 < chm[1] + .2 and zc + w / 2 > chm[0] - .2: continue
                for off in (0, .15, -.15, .25, -.25, .32, -.32):
                    zs = zc + off
                    if any(abs(zs - p['z']) < p['w'] / 2 + .33 for p in MPORTS): continue
                    sc = abs(zc - target) + abs(off)
                    if best is None or sc < best[0]: best = (sc, zc, zs)
        if best is None: return None
        _, zc, zs = best
        dk = dseg(zc); bands = wale_bands(zc)
        y0 = dk + .05; y1 = min(bands[-1][0] - .03, y0 + 1.5)
        return dict(z=zc, zs=zs, z0=zc - w / 2, z1=zc + w / 2, y0=y0, y1=y1, hole=True)
    for kk in range(int((hi - lo) / .05)):
        zs = lo + .5 + kk * .05
        if zs > hi - .5: break
        if zs < chm[1] + .5 and zs > chm[0] - .5: continue
        if any(abs(zs - p['z']) < p['w'] / 2 + .26 for p in PORTS): continue
        sc = abs(zs - target)
        if best is None or sc < best[0]: best = (sc, zs)
    if best is None: return None
    zs = best[1]
    return dict(z=zs, zs=zs, z0=None, z1=None, y0=None, y1=RAIL(zs), hole=False)


ENTRY = choose_entry()
HOLES = PORTS + ([dict(ENTRY, tier='entry', open=True, lids=False)] if ENTRY and ENTRY['hole'] else [])


def columns():
    imp = set()
    for p in HOLES: imp.update([round(p['z0'], 4), round(p['z1'], 4)])
    for key in ('plan', 'railHW', 'rail', 'deck', 'keel'):
        for z, _ in J[key]:
            if Z0 <= z <= Z1: imp.add(round(z, 4))
    for b in BOUNDS: imp.add(round(b, 4))
    imp.update([Z0, Z1, ZSTEM])
    cols = sorted(imp)
    n = int((Z1 - Z0) / (.4 if BIG else .34))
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
    for y0, y1 in black_zones(0): imp.update([round(y0, 4), round(y1, 4)])
    imp.add(round(blue_y(0), 4))
    for p in HOLES: imp.update([round(p['y0'], 4), round(p['y1'], 4)])
    spans = [(p['y0'], p['y1']) for p in HOLES]
    ys = [y for y in ys if not any(a + .02 < y < c - .02 for a, c in spans) and min(abs(y - i) for i in imp) > .07]
    return sorted(set(ys) | imp)


COLS, ROWS = columns(), rows()


# ---------------------------------------------------------------- hull
def hole_at(zc, yc):
    for p in HOLES:
        if p['z0'] < zc < p['z1'] and p['y0'] < yc < p['y1']: return p
    return None


def side_mat(zn, yc):
    """The topsides' material: with the ship's own painted topsides texture (textures_1760.py: white stuff, wales, blue
    strakes painted in) everything above the water is hull_side; without it the bands are zoned by material."""
    if yc < (0 if TEXSIDE else .15): return 'hull_bottom'
    if TEXSIDE: return 'hull_side'
    z = min(max(zn, Z0), Z1)
    for y0, y1 in black_zones(z):
        if y0 - .01 <= yc <= y1 + .01: return 'hull_black'
    if yc > blue_y(z): return 'blue'
    return 'hull_side'


def build_hull():
    b = Builder('hull')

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
                b.face([v for v, _ in vp], side_mat((za + zc) / 2, ym), [uvh(p) for _, p in vp], out=(ctr[0], ctr[1] - 1.5, 0))
        # ---- inner side of the bulwarks (red ochre), from each deck up to the rail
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
                b.face([v for v, _ in vp], 'hull_inner', [(p[2] / 4, p[1] / 4) for _, p in vp], out=(-side, 0, 0))
        # ---- port linings (red); the dark inside of the closed ones; the sweep ports' closed lids just inside
        for p in HOLES:
            zs = [z for z in COLS if p['z0'] - 1e-4 <= z <= p['z1'] + 1e-4]
            ys = [y for y in ROWS if p['y0'] - 1e-4 <= y <= p['y1'] + 1e-4]
            loop = [(z, ys[0]) for z in zs] + [(zs[-1], y) for y in ys[1:]] + [(z, ys[-1]) for z in zs[::-1][1:]] + \
                   [(zs[0], y) for y in ys[::-1][1:-1]]
            c = surf(p['z'], (p['y0'] + p['y1']) / 2, side); c = (c[0] - side * T / 2, c[1], c[2])
            sweep = p['tier'] == 'sweep'
            depth = .035 if sweep else T if p['open'] else T - .03
            for k in range(len(loop)):
                (z1, y1), (z2, y2) = loop[k], loop[(k + 1) % len(loop)]
                a1 = surf(z1, y1, side); a2 = surf(z2, y2, side)
                i1 = (a1[0] - side * depth, a1[1], a1[2]); i2 = (a2[0] - side * depth, a2[1], a2[2])
                mid = mul(add(a1, i2), .5)
                m_ = 'deck' if (p['tier'] == 'entry' and k < len(zs) - 1) else 'dark' if sweep else 'port_red'
                b.face([hv(side, z1, y1)[0], hv(side, z2, y2)[0]] + b.verts([i2, i1]), m_,
                       [(0, 0), (1, 0), (1, .3), (0, .3)], out=sub(c, mid))
            if not p['open']:
                inner = [surf(z, y, side) for z, y in loop]
                inner = [(q[0] - side * depth, q[1], q[2]) for q in inner]
                b.face(b.verts(inner), 'hull_side' if sweep else 'dark', [(q[2] / 4, q[1] / 12) for q in inner], out=(side, 0, 0))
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
        m_ = 'blue' if ym >= TUCK - .01 else side_mat(Z0, ym)
        b.face(va + vc, m_, [(-pa[0] / 4, ya / 12), (pa[0] / 4, ya / 12), (pc[0] / 4, yc / 12), (-pc[0] / 4, yc / 12)],
               out=(0, -.3 if ym < TUCK else 0, -1))
    # inner face of the transom above the aftmost deck
    dk = dseg(Z0 - EXT, 0)
    yi = [dk] + [y for y in ys if dk < y < TTOP] + [TTOP]
    for ya, yc in zip(yi, yi[1:]):
        za_, zc_ = zT(ya) + T * .8, zT(yc) + T * .8
        xa, xc = surf(zl, ya)[0] - T, surf(zl, yc)[0] - T
        b.face(b.verts([(-xa, ya, za_), (xa, ya, za_), (xc, yc, zc_), (-xc, yc, zc_)]), 'hull_inner',
               [(-xa / 4, ya / 12), (xa / 4, ya / 12), (xc / 4, yc / 12), (-xc / 4, yc / 12)], out=(0, 0, 1))
    # ---- decks (with camber), one per segment; the forecastle deck runs to the stem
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
    # the inner end of the bow under the forecastle rail (the bulwarks end short of the stem)
    zb = ZSTEM - .4; dk = dseg(zb)
    yy = [dk] + [y for y in ROWS if dk < y < RAIL(zb)] + [RAIL(zb)]
    for ya, yc in zip(yy, yy[1:]):
        xa, xc = surf(zb, ya)[0] - T + .02, surf(zb, yc)[0] - T + .02
        za_, zc_ = surf(zb, ya)[2], surf(zb, yc)[2]
        pts = [(-xa, ya, za_), (xa, ya, za_), (xc, yc, zc_), (-xc, yc, zc_)]
        b.face(b.verts(pts), 'hull_inner', [(p[0] / 4, p[1] / 12) for p in pts], out=(0, 0, -1))
    # ---- bulkheads at the breaks: from the lower deck up to the higher deck (a breastwork rail stands above)
    for bi, zb in enumerate(BOUNDS):
        dl, dh = dseg(zb, bi), dseg(zb, bi + 1)
        lo, hi = min(dl, dh), max(dl, dh)
        face_fwd = dl > dh       # the higher deck is aft: the bulkhead faces forward
        yy = [lo] + [y for y in ROWS if lo < y < hi] + [hi]
        zf = zb + (.02 if face_fwd else -.02)
        for ya, yc in zip(yy, yy[1:]):
            xa, xc = surf(zb, ya)[0] - T + .01, surf(zb, yc)[0] - T + .01
            za_, zc_ = surf(zb, ya)[2] + (zf - zb), surf(zb, yc)[2] + (zf - zb)
            pts = [(-xa, ya, za_), (xa, ya, za_), (xc, yc, zc_), (-xc, yc, zc_)]
            b.face(b.verts(pts), 'wood', [(p[0] / 4, p[1] / 12) for p in pts], out=(0, 0, 1 if face_fwd else -1))
    # ---- rail cap along the sheer, both sides, and across the taffrail
    for side in (1, -1):
        prof = []
        for zn in COLS:
            if zn > ZSTEM - .3: break
            y = RAIL(zn); q = surf(zn, y, side)
            xo, xi = q[0] + side * .07, q[0] - side * (T + .06)
            prof.append([(xo, y - .1, q[2]), (xo, y + CAP, q[2]), (xi, y + CAP, q[2]), (xi, y - .1, q[2])])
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
    # the cap over the bow between the rail caps and the stem head (the breasthook)
    zs_ = [ZSTEM - .45 + .45 * k / 5 for k in range(6)]
    pts = [surf(z, RAIL(z), 1) for z in zs_] + [surf(z, RAIL(z), -1) for z in zs_[::-1]]
    pts = [(p[0] + (.07 if p[0] > 0 else -.07), RAIL(ZSTEM) + CAP, p[2]) for p in pts]
    b.face(b.verts(pts), 'wood', out=(0, 1, 0))
    # ---- keel, sternpost, stem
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
    # stem: from the forefoot up the raking stem to the stem head over the forecastle rail
    yk = rabbet(Z1)
    ys_st = [yk + (STEM_TOP - yk) * (i / 16) for i in range(17)]
    sp = [(y, stem_z(y)) for y in ys_st]
    ff = bez((0, -keel(Z1 - 1.2), Z1 - 1.2), (0, -keel(Z1), Z1 - .2), (0, yk - .3, ZSTEM + .1), (0, yk + .4, stem_z(yk + .4)), 5)
    path = [(p[1], p[2]) for p in ff] + [(y, z) for y, z in sp if y > yk + .45]
    wtop = wale_bands(Z1)[1][1]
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
        m_ = 'hull_bottom' if ym < .12 else 'hull_black' if ym < wtop else 'hull_side'
        for k in range(4):
            k2 = (k + 1) % 4
            o = [(0, -.5, -1), (1, 0, 0), (0, .5, 1), (-1, 0, 0)][k]
            b.face([va[k], va[k2], vc[k2], vc[k]], m_, [(q[2] / 4, q[1] / 12) for q in (A[k], A[k2], C[k2], C[k])], out=o)
    top = path[-1]
    box(b, (0, top[0] + .02, top[1] + .1), (2 * XK + .08, .06, .6), 'wood')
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
        m_ = 'hull_bottom' if (ya + yc) / 2 < .12 else 'hull_black'
        for k in range(4):
            k2 = (k + 1) % 4
            o = [(0, 0, 1), (1, 0, 0), (0, 0, -1), (-1, 0, 0)][k]
            b.face([va[k], va[k2], vc[k2], vc[k]], m_, out=o)
    # ---- knee of the head (cutwater) forward of the stem, carrying the head grating
    kn = HEAD_KNEE
    kw = .26 if BIG else .2
    a = b.verts([(-kw, y, z) for z, y in kn]); c = b.verts([(kw, y, z) for z, y in kn])
    for s_ in (-1, 1):
        # each side: n-gons (Blender's polyfill triangulates the concave outline), black below the wale top, bright above
        for part, m_ in ((clip(kn, lambda z, y: y - wtop), 'hull_black'), (clip(kn, lambda z, y: wtop - y), 'hull_side')):
            if len(part) < 3: continue
            b.face(b.verts([(s_ * (kw + .002), y, z) for z, y in part]), m_, [(z / 4, y / 12) for z, y in part], out=(s_, 0, 0))
    nk = len(kn)
    for i in range(nk):
        j = (i + 1) % nk
        (za_, ya), (zc_, yc) = kn[i], kn[j]
        o = (0, -(zc_ - za_), (yc - ya))
        b.face([a[i], a[j], c[j], c[i]], knee_mat((ya + yc) / 2, wtop), [(za_ / 4, ya / 12), (zc_ / 4, yc / 12), (zc_ / 4, yc / 12 + .02), (za_ / 4, ya / 12 + .02)], out=o)
    # the head grating from the stem forward to the knee's head
    hy = HEAD['y']; zp0 = stem_z(hy) - .25; hz = HEAD_TOP[0] - .5
    hw0 = surf(Z1 - .3, hy)[0] * .8
    plat = [(zp0, hw0), (lerp(zp0, hz, .45), hw0 * .62), (lerp(zp0, hz, .8), hw0 * .32), (hz, kw + .05)]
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
    # grating bars on it
    for i in range(int((hz - zp0) / .3)):
        z = zp0 + .15 + i * .3
        w = lt([(pz, pw) for pz, pw in plat], z) - .05
        box(b, (0, hy + .07, z), (2 * w, .05, .07), 'wood')
    # ---- gunport lids, hinged at the head of the port, hauled up (80 degrees) so the run-out muzzles clear them
    for side in (1, -1):
        for p in GUN_PORTS:
            if not p['lids']: continue
            za_, zc_, yh = p['z0'] - .04, p['z1'] + .04, p['y1'] + .04
            ang = math.radians(80)
            # under a channel the lid is hauled up only to the level, so it lies just under the channel's plank
            if any(c['z0'] - .1 < p['z'] < c['z1'] + .1 and c['y'] - .15 - yh < (p['h'] + .08) * math.cos(ang) + .12 for c in CHANNELS):
                ang = math.radians(90)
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
            outm = side_mat(p['z'], p['y'])          # the hull's own colour outside
            luv = [(c0[0][2] / 4, yh / 12), (c0[1][2] / 4, yh / 12), (c0[1][2] / 4, (yh - L) / 12), (c0[0][2] / 4, (yh - L) / 12)]
            b.face(v1, outm, luv, out=n2)          # UVs of the lid as it lies when closed: the side's own planking
            b.face(v0, 'port_red', luv, out=mul(n2, -1))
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
    # sweep ports: an iron ring bolt on each closed lid
    for side in (1, -1):
        for p in PORTS:
            if p['tier'] != 'sweep': continue
            q = surf(p['z'], p['y'], side); n = surf_n(p['z'], p['y'], side)
            q = add(q, mul(n, -.03))
            cyl(b, q, add(q, mul(n, .05)), .035, .035, 'iron', 6)
    return b.finish(merge=.003, sharp=40)


def knee_mat(y, wtop):
    return 'hull_bottom' if y < .12 else 'hull_black' if y < wtop else 'hull_side'


def _knee():
    """Outline (z, y) of the knee of the head, clockwise from the foot at the stem: the fore edge curving forward and up
    to the knee's head under the figurehead, back along the top to the stem at the head grating, down the stem."""
    hy, hz1, fz = HEAD['y'], KNEE_Z1, HEAD_FZ
    s0 = stem_z(-.3) - .05
    fore = bez((s0, -.3), (s0 + .12 * (hz1 - s0), hy * .3), (hz1 - .55, hy * .55), (hz1 - .05, hy - .45), 10)
    top = [(fz - .15, hy - .2), (fz + .05, hy + .02), (fz - .2, hy + .25), (lerp(stem_z(hy), fz, .55), hy + .2),
           (stem_z(hy) + .25, hy + .15)]
    back = [(stem_z(y) + .2, y) for y in (hy * .7, hy * .4, hy * .1)]
    pts = [(z, y) for z, y in fore] + top + back
    return pts            # anticlockwise in (z right, y up), starting at the foot (the fan's origin)


# the knee's head: at head.z1, but never less than KNEE_MIN forward of the stem's face at the head (with the stem's
# forward rake the JSON's z1 can fall nearly on the stem; reported to the lead)
KNEE_MIN = 2.5 if BIG else 2.0
KNEE_Z1 = max(HEAD['z1'], stem_z(HEAD['y']) + .42 + KNEE_MIN - .25)
HEAD_FZ = max(HEAD.get('figurehead', [0, 0, HEAD['z1'] + .2])[2], KNEE_Z1 + .2)
HEAD_KNEE = _knee()
HEAD_TOP = (HEAD_FZ + .05, HEAD['y'] + .02)


# ---------------------------------------------------------------- wales
def build_wales():
    b = Builder('wales')
    hole = ENTRY if ENTRY and ENTRY['hole'] else None
    for side in (1, -1):
        for wi in range(NBANDS):
            runs, prof = [], []
            for zn in COLS:
                if zn > ZSTEM - .05: continue
                y0, y1, out = wale_bands(min(max(zn, Z0), Z1))[wi]
                if hole and hole['z0'] - .03 <= zn <= hole['z1'] + .03 and y0 < hole['y1'] and y1 > hole['y0']:
                    if prof: runs.append(prof); prof = []
                    continue
                if zn > Z1 - 1.0: out *= clamp01((ZSTEM - zn) / 1.2) * .6 + .4
                if zn < Z0 and y0 < TUCK + .02: continue
                pa, pc = surf(zn, y0, side), surf(zn, y1, side)
                na, nc = surf_n(zn, y0, side), surf_n(zn, y1, side)
                nm = norm(add(na, nc))
                bev = min(.05, (y1 - y0) * .25)
                prof.append([pa, add(add(pa, mul(nm, out)), (0, bev, 0)), add(add(pc, mul(nm, out)), (0, -bev, 0)), pc])
            if prof: runs.append(prof)
            for prof in runs:
                rings = [b.verts(p) for p in prof]
                for i in range(len(rings) - 1):
                    pa, pc = prof[i], prof[i + 1]
                    for k in range(3):
                        ou = [(0, -1, 0), None, (0, 1, 0)][k]
                        if ou is None: ou = norm(add(sub(pa[1], pa[0]), sub(pa[2], pa[3])))
                        b.face([rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]], 'hull_black',
                               [(pa[k][2] / 4, pa[k][1] / 12), (pa[k][2] / 4, pa[k + 1][1] / 12),
                                (pc[k][2] / 4, pc[k + 1][1] / 12), (pc[k][2] / 4, pc[k][1] / 12)], out=ou)
                for ri, oz in ((0, -1), (len(rings) - 1, 1)):
                    b.face(rings[ri], 'hull_black', out=(0, 0, oz))
    return b.finish(sharp=40)


# ---------------------------------------------------------------- channels, deadeyes and chains
CH = J['channels']
SHROUDS_N = {'frigate': {'fore': 6, 'main': 7, 'mizzen': 4}, 'seventyfour': {'fore': 8, 'main': 9, 'mizzen': 5}}[SHIP]
BACKSTAYS_N = {'fore': 3, 'main': 3, 'mizzen': 0}
DE_R, DE_T = (.15, .065) if BIG else (.125, .055)     # deadeye radius, half thickness
CH_OUT, CH_UP = .62, .55                              # rope ends (the upper deadeye) out from sideX and up from CH.y
CHAIN_SLANT = .75                                     # the most a chain's foot may stand fore or aft of its deadeye
PORT_CLEAR = .07                                      # a chain passes at least this far fore or aft of a port opening


def shroud_hi(name, k, nshroud):
    """The upper end (at the masthead) of rope k of a channel (shrouds first, then backstays), starboard side."""
    m = MAST[name]; mz = m['z']
    if k < nshroud: return (.42, m['top'] - .4, mz - .05 * k)
    kb = k - nshroud
    top = m['topmast'] - .5 if kb < 2 else (m['truck'] - 1.6 if m['truck'] > m['topmast'] + .5 else m['topmast'] - .3)
    return (.25, top, mz)


def rope_lo(z, y): return (sideX(z, y) + CH_OUT, y + CH_UP, z)


def chain_line(z, y, hi, maxs=CHAIN_SLANT):
    """The chain under the deadeye at z: (top, foot z, crossed ports). It runs straight from the strap under the lower
    deadeye down to its plate on the black band under the upper ports, carrying on the line of the shroud; its foot is
    moved fore or aft (at most CHAIN_SLANT) until the whole line passes clear of every port opening it would cross, as
    real chains were led between the ports. crossed is [] when clear, else the ports it could not avoid."""
    lo = rope_lo(z, y)
    d = norm(sub(hi, lo))
    low = sub(lo, mul(d, (lo[1] - (y + .13)) / d[1]))
    top = sub(low, mul(d, .12))
    near = [tp for tp in HOLES if tp['y0'] < top[1] and tp['y1'] > chain_foot(z) - .05]

    def hits(zf_):
        ft = chain_foot(zf_); out = []
        for tp in near:
            ya, yb = max(tp['y0'] - .05, ft), min(tp['y1'] + .08, top[1])
            if ya >= yb: continue
            za_ = lerp(zf_, top[2], (ya - ft) / (top[1] - ft))
            zb_ = lerp(zf_, top[2], (yb - ft) / (top[1] - ft))
            if max(za_, zb_) > tp['z0'] - PORT_CLEAR and min(za_, zb_) < tp['z1'] + PORT_CLEAR: out.append(tp)
        return out
    # the natural foot: the shroud's line carried on down to the band
    ft = chain_foot(z)
    znat = top[2] - d[2] * (top[1] - ft) / d[1]
    znat = min(max(znat, z - .25), z + .25)
    first = hits(znat)
    if not first: return top, znat, []
    for k in range(1, int(2 * CHAIN_SLANT / .03) + 1):
        for c in (znat + k * .03, znat - k * .03):
            if abs(c - z) <= maxs and not hits(c): return top, c, []
    return top, znat, first


def _free(z0, z1, forbid):
    ivs = [(z0, z1)]
    for a, c in forbid:
        nv = []
        for p, q in ivs:
            if c <= p or a >= q: nv.append((p, q)); continue
            if a > p: nv.append((p, a))
            if c < q: nv.append((c, q))
        ivs = nv
    return [(p, q) for p, q in ivs if q - p > 1e-3]


def _spread(ivs, n):
    L = sum(q - p for p, q in ivs); out = []
    for k in range(n):
        s = (k + .5) / n * L
        for p, q in reversed(ivs):                    # fore to aft
            if s <= q - p + 1e-9: out.append(q - s); break
            s -= q - p
    return out, (L / n if n else 9)


def auto_deadeyes(name):
    """Deadeye z (fore to aft: shrouds then backstays), clear of (a) the barricade ports above the channel (the shrouds
    must not stand in front of a quarterdeck or forecastle gun) and (b) the upper-deck ports under it, so every chain is
    led down between two ports. The shrouds are spread evenly along the channel's free length (a generous margin round
    the ports first, then less); the backstays follow abaft the aftmost shroud, packed at the first clear places (on
    the channel carried aft, as the backstay stools were), so the shrouds keep their room."""
    y = CH['y']; z0, z1 = CH[name]
    ns, nb = SHROUDS_N[name], BACKSTAYS_N[name]
    above = [(p['z0'] - .2, p['z1'] + .2) for p in GUN_PORTS if p['y1'] > y and p['y0'] < y + 1.8]
    below = [p for p in HOLES if p['y0'] < y and p['y1'] > chain_foot(p['z']) - .05]
    mind = 2 * DE_R + .05
    def ok_at(z, k, maxs=.4): return not chain_line(z, y, shroud_hi(name, k, ns), maxs)[2] and not any(a < z < c for a, c in above)
    shrouds = None
    for m in (.12, .08, .04, 0, -.04, -.08, -.12):
        fb = above + [(p['z0'] - m, p['z1'] + m) for p in below]
        zs, gap = _spread(_free(z0 + .18, z1 - .18, fb), ns)
        if gap >= mind and all(ok_at(z, k) for k, z in enumerate(zs)): shrouds = zs; break
    if shrouds is None: shrouds, _ = _spread([(z0 + .18, z1 - .18)], ns)      # will fail the check, loudly
    back = []; z = shrouds[-1] if shrouds else z1
    sp = mind + .04
    for k in range(nb):
        z -= sp
        for _ in range(200):
            if ok_at(z, ns + k, .3): break
            z -= .02
        back.append(z)
    return [round(v, 3) for v in shrouds + back]


def deadeye_source():
    """Where the deadeye z lists come from: DEADEYES=<file> (a channels.deadeyes-style JSON, a scratch override),
    DEADEYES=auto (computed here), else the JSON's channels.deadeyes, else computed."""
    env = os.environ.get('DEADEYES')
    if env and env != 'auto':
        d = json.load(open(env)); d = d.get(SHIP, d); return d.get('deadeyes', d), 'file ' + env
    if env != 'auto' and CH.get('deadeyes'): return CH['deadeyes'], 'json channels.deadeyes'
    return None, 'auto'


def channel_spec():
    out = []; bad = []
    y = CH['y']
    src, how = deadeye_source()
    for name in ('fore', 'main', 'mizzen'):
        z0, z1 = CH[name]
        ns = SHROUDS_N[name]
        if src and name in src:
            zs = list(src[name].get('shrouds', [])) + list(src[name].get('backstays', []))
            ns = len(src[name].get('shrouds', []))
        else:
            zs = auto_deadeyes(name)
        shrouds, back = zs[:ns], zs[ns:]
        above = [p for p in GUN_PORTS if p['y1'] > y and p['y0'] < y + 1.8]
        lines = []; clear = True
        for k, z in enumerate(zs):
            hi = shroud_hi(name, k, ns)
            top, zf, crossed = chain_line(z, y, hi)
            blocks = [p for p in above if p['z0'] - .2 < z < p['z1'] + .2]
            if crossed or blocks:
                clear = False
                bad.append(f"{name} deadeye z {z}: chain crosses ports {[p['z'] for p in crossed]}, "
                           f"stands before barricade ports {[p['z'] for p in blocks]}")
            for a in zs[:k]:
                if abs(a - z) < 2 * DE_R + .02: clear = False; bad.append(f'{name} deadeyes {a} and {z} overlap')
            lines.append((z, rope_lo(z, y), hi, top, zf))
        if zs: z0, z1 = min(z0, min(zs) - .25), max(z1, max(zs) + .25)          # the plank carries every deadeye
        out.append(dict(name=name, z0=z0, z1=z1, y=y, w=CH['w'], deadeyes=[round(z, 3) for z in shrouds],
                        backstays=[round(z, 3) for z in back], lines=lines, clear=clear))
    print('deadeyes from', how)
    if os.environ.get('DEADEYES_WRITE'):
        dd = {c['name']: {'shrouds': c['deadeyes'], 'backstays': c['backstays']} for c in out}
        p = os.environ['DEADEYES_WRITE']
        allv = json.load(open(p)) if os.path.exists(p) else {}
        allv[SHIP] = dd
        json.dump(allv, open(p, 'w'), indent=1)
        print('wrote deadeyes to', p)
    if bad and os.environ.get('ALLOW_PORT_CLASH') != '1':
        raise SystemExit('build_rated: CHANNELS NOT PORT-CLEAR (' + how + '):\n  ' + '\n  '.join(bad) +
                         '\n  (DEADEYES=auto computes clear positions; DEADEYES_WRITE=<file> writes them out)')
    return out


CHANNELS = channel_spec()
SWIVELS = J.get('swivels', {}).get('z', [])
GW = J.get('gangways')
GANGWAYS = dict(y=GW['y'], z0=GW['z'][0], z1=GW['z'][1], w=GW['w']) if GW else None


def build_upperworks():
    b = Builder('upperworks')
    for side in (1, -1):
        # ---- channels (above the upper-deck ports), deadeyes, lanyards and chains
        for ch in CHANNELS:
            chy, wout = ch['y'], ch['w']
            pairs = []
            for z, lo, hi, ctop, czf in ch['lines']:
                lo = (side * lo[0], lo[1], lo[2]); hi = (side * hi[0], hi[1], hi[2])
                d = norm(sub(hi, lo))
                ylo = chy + .13                                         # the lower deadeye just above the channel
                low = sub(lo, mul(d, (lo[1] - ylo) / d[1]))
                upp = add(lo, mul(d, (max(lo[1], ylo + .45) - lo[1]) / d[1]))
                nx = norm(cross(d, (0, 0, 1)))
                if nx[0] * side < 0: nx = mul(nx, -1)                   # the disc's face, out of the plane of the shroud
                za = norm(cross(nx, d))
                pairs.append((z, low, upp, d, nx, za, (side * ctop[0], ctop[1], ctop[2]), czf))
            z0, z1 = ch['z0'], ch['z1']
            prof = []
            for k in range(9):
                zn = lerp(z0, z1, k / 8)
                p = surf(zn, chy - .08, side); n = surf_n(zn, chy - .08, side); n = norm((n[0], 0, n[2]))
                p = (p[0], chy, p[2])
                prof.append([p, add(p, mul(n, wout)), add(add(p, mul(n, wout)), (0, -.15, 0)), add(add(p, mul(n, -.03)), (0, -.15, 0))])
            rings = [b.verts(q) for q in prof]
            for i in range(8):
                for k in range(4):
                    k2 = (k + 1) % 4
                    o = [(0, 1, 0), (side, 0, 0), (0, -1, 0), (-side, 0, 0)][k]
                    b.face([rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]], 'wood', out=o)
            b.face(rings[0], 'wood', out=(0, 0, -1)); b.face(rings[-1], 'wood', out=(0, 0, 1))
            # a few standards (knees) under the channel
            for zk in (lerp(z0, z1, .15), lerp(z0, z1, .5), lerp(z0, z1, .85)):
                p = surf(zk, chy - .15, side); n = surf_n(zk, chy - .15, side); n = norm((n[0], 0, n[2]))
                q = surf(zk, chy - .65, side)
                prism_pts = [add(p, mul(n, wout * .8)), add(p, mul(n, -.02)), add(q, mul(n, -.02))]
                beam(b, lerp_v(prism_pts[0], prism_pts[2], .0), add(prism_pts[2], mul(n, .02)), .1, .08, 'wood', up=(0, 0, 1))
            for z, low, upp, d, nx, za, top, zf in pairs:
                # deadeyes: flat elm discs (0.31 m across, 0.12 thick, rounded rims), wood brown, in the plane of the shroud
                for c in (low, upp):
                    lathe(b, add(c, mul(nx, -DE_T)), add(c, mul(nx, DE_T)), [(0, DE_R * .78), (.5, DE_R), (1, DE_R * .78)], 'hull_black', 12)
                # lanyards: three parts rove between the deadeyes
                for o in (-.065, 0, .065):
                    e = .035 if o == 0 else -.02
                    tube(b, [add(add(upp, mul(za, o)), mul(d, -.06 + e)), add(add(low, mul(za, o)), mul(d, .06 - e))], .016, 'dark', 3)
                # chain: from the strap under the lower deadeye past the channel down to its plate on the black band
                # under the upper ports, led between the ports (channel_spec checked every one; chain_line)
                foot = chain_foot(zf)
                pf = surf(zf, foot, side); nf = surf_n(zf, foot, side)
                bot = add(pf, mul(nf, .08))
                beam(b, top, bot, .045, .06, 'iron', up=nx)
                box(b, add(pf, mul(nf, .05)), (.1, .1, .1), 'iron')
        # ---- steps (battens) up the side to the entering port (74) or the gangway (frigate), with side ropes
        if ENTRY:
            ze = ENTRY['zs']
            ytop = ENTRY['y0'] if ENTRY['hole'] else RAIL(ze) - .15
            y = .35
            while y < ytop - .1:
                p = surf(ze, y, side); n = surf_n(ze, y, side)
                o = max(.1, max((wb[2] for wb in wale_bands(ze) if wb[0] - .05 < y < wb[1] + .05), default=0) + .08)
                beam(b, add(add(p, mul(n, o * .5)), (0, 0, -.24)), add(add(p, mul(n, o * .5)), (0, 0, .24)), o, .09, 'wood')
                y += .36
            for dz in (-.36, .36):
                pts = [add(surf(ze + dz, y, side), mul(surf_n(ze + dz, y, side), .1)) for y in (.3, ytop * .4, ytop * .75, ytop + .3)]
                tube(b, pts, .022, 'dark', 5)
        # ---- hawse holes on the bow, either side of the stem, above the main wales
        for zz in (Z1 - 1.85, Z1 - 1.1):
            hy = wale_bands(zz)[1][1] + .38
            p = surf(zz, hy, side); n = surf_n(zz, hy, side)
            cyl(b, add(p, mul(n, -.02)), add(p, mul(n, .09)), .24 if BIG else .19, .24 if BIG else .19, 'iron', 10)
            cyl(b, add(p, mul(n, .02)), add(p, mul(n, .095)), .16 if BIG else .12, .16 if BIG else .12, 'dark', 10)
        # ---- swivel guns on their stocks on the rail
        for z in SWIVELS:
            y = RAIL(z) + CAP
            q = surf(z, RAIL(z), side); xin = q[0] - side * T / 2
            post_top = y + (J.get('nettings', {}).get('h', .6)) + .12
            cyl(b, (xin, y - .05, q[2]), (xin, post_top, q[2]), .07, .06, 'wood', 6)
            cyl(b, (xin, post_top, q[2]), (xin, post_top + .14, q[2]), .03, .03, 'iron', 5)          # the pivot of the yoke
            yk = post_top + .18
            box(b, (xin, yk - .02, q[2]), (.04, .1, .22), 'iron')
            a = (xin - side * .55, yk + .04, q[2]); c = (xin + side * .5, yk - .02, q[2])
            lathe(b, a, c, [(0, 0), (.04, .05), (.12, .065), (.5, .055), (.92, .045), (.95, .055), (1, .05)], 'iron', 8)
            cyl(b, a, add(a, (-side * .45, .08, 0)), .015, .012, 'iron', 4)                         # the tiller of the swivel
        # ---- gangways along the open waist: planked walkways on knees, a rail on stanchions where the side is low
        if GANGWAYS:
            gy, gz0, gz1, gw = GANGWAYS['y'], GANGWAYS['z0'], GANGWAYS['z1'], GANGWAYS['w']
            zs = [z for z in COLS if gz0 <= z <= gz1]
            zs = [gz0] + [z for z in zs if gz0 + .05 < z < gz1 - .05] + [gz1]
            def xo_(z): return surf(z, min(gy, RAIL(z) - .1))[0] - T + .02
            def gang_pts(z):
                xo = xo_(z)
                return [(side * xo, gy, z), (side * (xo - gw), gy, z), (side * (xo - gw), gy - .14, z), (side * xo, gy - .14, z)]
            rings = [b.verts(gang_pts(z)) for z in zs]
            for i in range(len(zs) - 1):
                pa, pc = gang_pts(zs[i]), gang_pts(zs[i + 1])
                b.face([rings[i][0], rings[i][1], rings[i + 1][1], rings[i + 1][0]], 'deck',
                       [(pa[0][2] / 4, pa[0][0] / 4), (pa[1][2] / 4, pa[1][0] / 4), (pc[1][2] / 4, pc[1][0] / 4), (pc[0][2] / 4, pc[0][0] / 4)], out=(0, 1, 0))
                b.face([rings[i][1], rings[i][2], rings[i + 1][2], rings[i + 1][1]], 'wood', out=(-side, 0, 0))
                b.face([rings[i][2], rings[i][3], rings[i + 1][3], rings[i + 1][2]], 'wood', out=(0, -1, 0))
            # the inner edge: a low coaming
            for i in range(len(zs) - 1):
                a_, c_ = gang_pts(zs[i])[1], gang_pts(zs[i + 1])[1]
                beam(b, add(a_, (side * .05, .06, 0)), add(c_, (side * .05, .06, 0)), .1, .12, 'wood')
            # knees under it, at the waist beams
            n_k = max(2, int((gz1 - gz0) / 2.4))
            for k in range(n_k + 1):
                z = lerp(gz0 + .3, gz1 - .3, k / n_k)
                if any(abs(z - p['z']) < p['w'] / 2 + .1 for p in TPORTS): z += 1.0 if z < gz1 - 1.5 else -1.0
                xo = xo_(z)
                beam(b, (side * (xo - gw + .1), gy - .2, z), (side * (xo - .05), gy - .2, z), .16, .14, 'wood')
                beam(b, (side * (xo - .05), gy - .9, z), (side * (xo - gw * .7), gy - .25, z), .12, .12, 'wood', up=(0, 0, 1))
            # a rail on stanchions along the outer edge where the side stands lower than a man's waist above it
            if RAIL((gz0 + gz1) / 2) + CAP < gy + .6:
                n_s = int((gz1 - gz0) / 1.25)
                tops = []
                for k in range(n_s + 1):
                    z = lerp(gz0 + .15, gz1 - .15, k / n_s)
                    xo = xo_(z) - .12
                    cyl(b, (side * xo, gy - .02, z), (side * xo, gy + .95, z), .045, .04, 'wood', 6)
                    tops.append((side * xo, gy + .95, z))
                for i in range(len(tops) - 1):
                    beam(b, tops[i], tops[i + 1], .09, .07, 'wood')
    # ---- breastwork rails with balusters at the fore edge of the quarterdeck / poop and the after edge of the
    # forecastle, with ladders down to the waist
    for bi, zb_ in enumerate(BOUNDS):
        hi_seg = bi if dseg(zb_, bi) > dseg(zb_, bi + 1) else bi + 1
        dy = dseg(zb_, hi_seg)
        zr = zb_ + (.12 if hi_seg == bi + 1 else -.12)
        xw = surf(zb_, dy + .5)[0] - T - .02
        # stop short of a barricade gun's carriage beside the break (the frigate's forecastle 6-pdr)
        for p in GUN_PORTS:
            if p['tier'] in ('quarterdeck', 'forecastle') and abs(p['z'] - zr) < .65:
                L_ = GUN_SPEC.get(p['lb'], (2.4,))[0]
                xw = min(xw, sideX(p['z'], p['y'] - .05) - T - .02 - L_ * .52 - .12)
        hr = .95
        box(b, (0, dy + hr, zr), (2 * xw, .1, .2), 'wood')
        box(b, (0, dy + .08, zr), (2 * xw, .1, .2), 'wood')
        nb = int(2 * xw / .32)
        for k in range(nb + 1):
            x = -xw + 2 * xw * k / nb
            if abs(x) < .75: continue        # the ladder way
            lathe(b, (x, dy + .13, zr), (x, dy + hr - .05, zr), [(0, .045), (.2, .075), (.35, .04), (.8, .05), (1, .04)], 'wood', 6)
        dl = dseg(zb_, bi + (1 if hi_seg == bi else 0))
        sgn = 1 if hi_seg == bi else -1
        for xs in (-.6, .6):
            beam(b, (xs, dl, zb_ + sgn * 1.2), (xs, dy + .02, zb_ + sgn * .05), .08, .2, 'wood')
        nst = int((dy - dl) / .3)
        for k in range(1, nst + 1):
            t = k / (nst + 1)
            box(b, (0, lerp(dl, dy, t), lerp(zb_ + sgn * 1.2, zb_ + sgn * .05, t)), (1.15, .05, .26), 'wood')
    # (no ensign staff here: rig.ts makes it at J.FLAG.ensign, with the ensign on it; rated_decor keeps the lanterns
    # clear of it)
    return b.finish(merge=0, sharp=35)


# ---------------------------------------------------------------- deck fittings
def build_deck_fittings():
    b = Builder('deck_fittings')
    wlo, whi, _ = SEGS[WAIST]
    MZ, FZ, ZZ = MAST['main']['z'], MAST['fore']['z'], MAST['mizzen']['z']
    QD = SEG_NAMES.index('quarterdeck'); FC = len(SEGS) - 1

    def grating(zc, w, L, si=None):
        y = dseg(zc, si)
        box(b, (0, y + .14, zc), (w + .2, .28, L + .2), 'wood')
        box(b, (0, y + .27, zc), (w - .05, .02, L - .05), 'dark')
        for i in range(int(L / .3) + 1):
            box(b, (0, y + .3, zc - L / 2 + .1 + i * .3), (w - .1, .05, .07), 'wood')
        for i in range(int(w / .3) + 1):
            box(b, (-w / 2 + .1 + i * .3, y + .3, zc), (.07, .05, L - .1), 'wood')

    def capstan(cz, si=None, s=1.):
        cy = dseg(cz, si)
        lathe(b, (0, cy, cz), (0, cy + 1.1 * s, cz), [(0, .55 * s), (.08, .5 * s), (.12, .36 * s), (.75, .3 * s), (.8, .45 * s),
                                                       (.88, .62 * s), (1, .6 * s)], 'wood', 12)
        for k in range(8):
            a = 2 * math.pi * k / 8
            box(b, (math.cos(a) * .36 * s, cy + .48 * s, cz + math.sin(a) * .36 * s), (.1, .7 * s, .1), 'wood', rot_y=-a)
        cyl(b, (0, cy + 1.1 * s, cz), (0, cy + 1.14 * s, cz), .3 * s, .3 * s, 'iron', 12)

    # ---- the boats on the booms in the waist, between the main and fore masts: skid beams across from gangway to
    # gangway, spare spars along them, the boat upright on chocks. Kept modest so the waist stays open.
    gy = GANGWAYS['y'] if GANGWAYS else dseg(0) + 1.5
    bz0 = MZ + (2.6 if BIG else 2.2)
    bz1 = min(whi - 1.2, FZ - 2.4)
    L = min(bz1 - bz0, 9.6 if BIG else 7.2)
    bzc = (bz0 + bz1) / 2 + (bz1 - bz0 - L) / 2 * .0
    sy = gy - .12                                 # top of the skids
    xs_ = (surf(bzc, gy)[0] - T) if GANGWAYS else 3
    for zk in (bzc - L * .3, bzc + L * .28):
        box(b, (0, sy - .1, zk), (2 * xs_, .2, .24), 'wood')
    for x in (-.9, -.45, .45, .9):                # spare topmasts and yards stowed on the skids
        cyl(b, (x, sy + .1, bzc - L * .48), (x, sy + .1, bzc + L * .5), .1, .09, 'spar', 7)
    boat(b, bzc, L, sy + .35, lambda z: sy + .2)
    # hatch gratings: main hatch under the boats, fore hatch at the fore end of the waist
    grating(MZ + 2.0, 1.8 if BIG else 1.5, 2.0 if BIG else 1.6)
    grating(whi - .9, 1.6 if BIG else 1.3, 1.2)
    # capstans: the frigate's in the waist abaft the main mast; the 74's jeer capstan forward of the main mast
    if BIG: capstan(MZ + 1.35, None, 1.08)
    else: capstan(max(wlo + .9, MZ - 2.0), None, .9)
    # topsail sheet bitts abaft the fore and main masts, the knightheads at the bowsprit heel
    for mz, sgz in ((MZ, -.95), (FZ, -1.0)):
        y = dseg(mz + sgz)
        for x in (-.75, .75): box(b, (x, y + .6, mz + sgz), (.28, 1.2, .28), 'wood')
        box(b, (0, y + .95, mz + sgz - .17), (1.9, .18, .14), 'wood')
    hz = BS['heel'][2]
    y = dseg(hz + .4)
    for x in (-.55, .55): box(b, (x, y + .55, hz + .45), (.3, 1.1, .3), 'wood')
    # mast partners (coats) where each mast goes through its deck
    for name in ('fore', 'main', 'mizzen'):
        mz = MAST[name]['z']; y = dseg(mz); r0 = mast_dims(name)[0]
        cyl(b, (0, y - .02, mz), (0, y + .22, mz), r0 * 1.65, r0 * 1.35, 'wood', 12)
    # chain pumps beside the main mast
    for x in (-1.1, 1.1):
        zp = MZ - .9 if not BIG else MZ + .1
        y = dseg(zp)
        box(b, (x, y + .45, zp), (.45, .9, .6), 'wood')
        cyl(b, (x, y + .8, zp - .35), (x, y + .8, zp + .4), .05, .05, 'iron', 6)
    # ---- the double steering wheel (two wheels on one spindle, the barrel between, on two standards)
    wh = J['wheel']; wx, wy, wz = wh['at']; wr = wh['r']
    ay = wy + wr + .3                              # the spindle
    for dz in (-.42, .42):                         # standards
        beam(b, (wx - .25, wy, wz + dz), (wx, ay + .08, wz + dz), .12, .1, 'wood', up=(0, 0, 1))
        beam(b, (wx + .25, wy, wz + dz), (wx, ay + .08, wz + dz), .12, .1, 'wood', up=(0, 0, 1))
        box(b, (wx, wy + .05, wz + dz), (.7, .1, .14), 'wood')
    cyl(b, (wx, ay, wz - .38), (wx, ay, wz + .38), .19, .19, 'wood', 10)        # the barrel
    cyl(b, (wx, ay, wz - .7), (wx, ay, wz + .7), .04, .04, 'iron', 6)
    for dz in ((-.58, .58) if wh.get('double', True) else (.58,)):
        zc = wz + dz
        ring_pts = [(wx + wr * math.cos(2 * math.pi * k / 24), ay + wr * math.sin(2 * math.pi * k / 24), zc) for k in range(24)]
        tube(b, ring_pts, .045, 'wood', 5, closed=True)
        cyl(b, (wx, ay, zc - .08), (wx, ay, zc + .08), .13, .13, 'wood', 10)       # the nave
        for k in range(10):
            a = 2 * math.pi * k / 10 + .1
            d = (math.cos(a), math.sin(a), 0)
            lathe(b, (wx + d[0] * .1, ay + d[1] * .1, zc), (wx + d[0] * (wr + .2), ay + d[1] * (wr + .2), zc),
                  [(0, .03), (.75, .025), (.8, .04), (.9, .03), (1, .025)], 'wood', 5)
    # ---- companions (hooded hatchways), a skylight and a grating on the quarterdeck (and poop)
    qlo, qhi, _ = SEGS[QD]
    zc = lerp(max(qlo, Z0), qhi, .62)
    if abs(zc - ZZ) < 1.4: zc = ZZ + 1.6
    if abs(zc - wz) < 1.4: zc = wz + 1.7 if wz + 1.7 < qhi - .8 else wz - 1.7
    y = dseg(zc, QD)
    box(b, (0, y + .35, zc), (1.1, .7, 1.2), 'wood')
    prism(b, [(zc - .62, y + .7), (zc + .62, y + .7), (zc + .62, y + .95), (zc - .62, y + 1.05)], -.6, .6, 'wood')
    box(b, (0, y + .4, zc + .61), (.7, .6, .03), 'dark')
    # the skylight over the captain's cabin, abaft the wheel (or the mizzen)
    zs_ = min(wz, ZZ) - 1.6 if not BIG else wz - 1.6
    if zs_ < Z0 + 1.5: zs_ = Z0 + 1.5
    si_ = seg_of(zs_); y = dseg(zs_, si_)
    box(b, (0, y + .25, zs_), (1.3, .5, 1.1), 'wood')
    for sx in (-1, 1):
        q = [(sx * .62, y + .5, zs_ - .5), (sx * .62, y + .5, zs_ + .5), (sx * .05, y + .78, zs_ + .5), (sx * .05, y + .78, zs_ - .5)]
        b.face(b.verts(q), 'glass', out=(sx, 1, 0))
        for zz in (-.25, 0, .25):
            beam(b, (sx * .62, y + .52, zs_ + zz), (sx * .05, y + .8, zs_ + zz), .03, .03, 'wood')
    for zz in (-.52, .52):
        prism(b, [(zs_ + zz - .02, y + .5), (zs_ + zz + .02, y + .5), (zs_ + zz + .02, y + .8), (zs_ + zz - .02, y + .8)], -.64, .64, 'wood')
    if BIG:
        p0, p1, _ = SEGS[0]
        zc = lerp(max(p0, Z0), p1, .55); y = dseg(zc, 0)
        box(b, (0, y + .3, zc), (1.0, .6, 1.0), 'wood')
        prism(b, [(zc - .52, y + .6), (zc + .52, y + .6), (zc + .52, y + .82), (zc - .52, y + .9)], -.55, .55, 'wood')
        grating(lerp(qlo, qhi, .1), 1.3, 1.2, QD)
    # ---- the galley chimney on the forecastle, the belfry at its after edge
    flo = SEGS[FC][0]
    zc = lerp(flo, FZ, .5); y = dseg(zc)
    box(b, (.7, y + .5, zc), (.45, 1.0, .45), 'iron')
    box(b, (.7, y + 1.02, zc), (.55, .06, .55), 'iron')
    zbf = BOUNDS[-1] + .45; y = dseg(zbf)
    for x in (-.4, .4):
        for dz in (-.22, .22): box(b, (x, y + .8, zbf + dz), (.1, 1.6, .1), 'wood')
    box(b, (0, y + 1.62, zbf), (1.0, .08, .6), 'wood')
    prism(b, [(zbf - .38, y + 1.66), (zbf + .38, y + 1.66), (zbf, y + 2.0)], -.5, .5, 'wood')
    lathe(b, (0, y + 1.15, zbf), (0, y + 1.5, zbf), [(0, .19), (.6, .13), (1, .05)], 'gilt', 10)
    cyl(b, (-.45, y + 1.52, zbf), (.45, y + 1.52, zbf), .035, .035, 'iron', 6)
    # riding bitts' heads on the forecastle abaft the bowsprit heel
    zr = hz - 1.4; y = dseg(zr)
    for x in (-.8, .8): box(b, (x, y + .45, zr), (.32, .9, .32), 'wood')
    box(b, (0, y + .75, zr - .2), (2.0, .2, .16), 'wood')
    return b.finish(merge=0, sharp=35)


def boat(b, zc, L, y0, deck_y):
    """A ship's boat, upright on chocks: a clinker-built open hull with a raked stem, a small transom, sheer, thwarts,
    in bare oiled wood with a black sheer strake. y0: the underside of her keel amidships."""
    hw, D = .125 * L, .118 * L                    # half-beam at the gunwale, depth amidships
    NS, NSTR, LAP = 12, 6, .022
    zt, zs = zc - L / 2, zc + L / 2               # transom, stem head
    def sta(s):
        if s < .42: w = hw * (1 - .42 * ((.42 - s) / .42) ** 2)
        else: w = hw * max(0, 1 - ((s - .42) / .58) ** 2.2) ** .55
        yk = y0 + .1 * ((s - .45) / .55) ** 2 + (.18 * (s - .8) / .2 if s > .8 else 0)
        yg = y0 + D + .2 * (s - .5) ** 2 * 4 * (.55 if s < .5 else 1)
        n = lerp(2.6, 1.3, smooth(.55, 1, s))
        z = lerp(zt, zs, s)
        return max(w, .05), yk, yg, n, z, s
    def pt(st, t, off=0.):
        w, yk, yg, n, z, s = st
        th = t * math.pi / 2
        x = .05 + (w - .05) * math.sin(th) ** (2 / n)
        y = yk + (yg - yk) * (1 - math.cos(th) ** (2 / n))
        f = (y - yk) / (yg - yk)
        z += f * (.42 * smooth(.6, 1, s) - .22 * (1 - smooth(0, .25, s)))
        return (x + off * math.sin(th) ** .5, y - off * math.cos(th) ** .5, z)
    def half_at(st, y):
        w, yk, yg, n, z, _ = st
        q = clamp01(1 - (y - yk) / (yg - yk))
        th = math.acos(q ** (n / 2))
        return .05 + (w - .05) * math.sin(th) ** (2 / n)
    def y_at(st, x):
        w, yk, yg, n, z, _ = st
        q = clamp01((x - .05) / (w - .05))
        th = math.asin(q ** (n / 2))
        return yk + (yg - yk) * (1 - math.cos(th) ** (2 / n))
    S = [i / NS for i in range(NS + 1)]
    ST = [sta(s) for s in S]
    ts = [k / NSTR for k in range(NSTR + 1)]
    outer_t = [(ts[0], 0.)]
    for k in range(1, NSTR + 1):
        outer_t.append((ts[k], 0.))
        if k < NSTR: outer_t.append((ts[k], LAP))
    for sd in (1, -1):
        rows_ = [[pt(st, t, o) for t, o in outer_t] for st in ST]
        rows_ = [[(sd * p[0], p[1], p[2]) for p in r] for r in rows_]
        vr = [b.verts(r) for r in rows_]
        vv = [(j // 2) * .1 + (j % 2) * .098 for j in range(len(outer_t))]
        for i in range(NS):
            for k in range(len(outer_t) - 1):
                pa = rows_[i][k]
                ctr = (0, y0 + D * .9, ST[i][4])
                ua, uc = rows_[i][k][2] / 2.4, rows_[i + 1][k][2] / 2.4
                b.face([vr[i][k], vr[i + 1][k], vr[i + 1][k + 1], vr[i][k + 1]], 'hull_black' if k >= len(outer_t) - 2 else 'wood',
                       [(ua, vv[k]), (uc, vv[k]), (uc, vv[k + 1]), (ua, vv[k + 1])], out=sub(pa, ctr))
        inner_t = [k / 4 for k in range(5)]
        ri = [[pt(st, t, -.035) for t in inner_t] for st in ST]
        ri = [[(sd * p[0], p[1] + (.035 if j == 0 else 0), p[2]) for j, p in enumerate(r)] for r in ri]
        vi = [b.verts(r) for r in ri]
        for i in range(NS):
            for k in range(4):
                q = [ri[i][k], ri[i + 1][k], ri[i + 1][k + 1], ri[i][k + 1]]
                b.face([vi[i][k], vi[i + 1][k], vi[i + 1][k + 1], vi[i][k + 1]], 'hull_inner',
                       [(p[2] / 4, k * .12) for p in q], out=(-sd * .4, 1, 0))
        go = [rows_[i][-1] for i in range(NS + 1)]; gi = [ri[i][-1] for i in range(NS + 1)]
        top = [add(p, (sd * .03, .045, 0)) for p in go]; topi = [add(p, (-sd * .02, .045, 0)) for p in gi]
        vgo, vtop, vtopi, vgi = b.verts(go), b.verts(top), b.verts(topi), b.verts(gi)
        for i in range(NS):
            b.face([vgo[i], vgo[i + 1], vtop[i + 1], vtop[i]], 'spar', out=(sd, .3, 0))
            b.face([vtop[i], vtop[i + 1], vtopi[i + 1], vtopi[i]], 'spar', out=(0, 1, 0))
            b.face([vtopi[i], vtopi[i + 1], vgi[i + 1], vgi[i]], 'spar', out=(-sd, .3, 0))
    st0 = ST[0]
    half = [pt(st0, t) for t in [k / 6 for k in range(7)]]
    loop = [(-p[0], p[1], p[2] - .01) for p in half[::-1]] + [(p[0], p[1], p[2] - .01) for p in half[1:]]
    top = max(p[1] for p in loop) + .045
    poly = loop + [(loop[-1][0], top, loop[-1][2]), (loop[0][0], top, loop[0][2])]
    b.face(b.verts(poly), 'wood', [(p[0] / 1.6, p[1] / 1.6) for p in poly], out=(0, 0, -1))
    poly_i = [(p[0] * .97, p[1] + .02, p[2] + .05) for p in poly]
    b.face(b.verts(poly_i), 'hull_inner', [(p[0] / 4, p[1] / 4) for p in poly_i], out=(0, 0, 1))
    kp = [(ST[i][1], ST[i][4]) for i in range(NS + 1)]
    kp += [(lerp(ST[-1][1], ST[-1][2], f), zs + .42 * f + .03) for f in (.35, .7, 1.0)]
    kp[-1] = (kp[-1][0] + .1, kp[-1][1] + .05)
    for i in range(len(kp) - 1):
        (ya, za_), (yc_, zc_) = kp[i], kp[i + 1]
        beam(b, (0, ya - .06, za_), (0, yc_ - .06, zc_), .12, .14, 'spar', up=(0, 0, 1) if i >= NS else (0, 1, 0))
    for s in (.2, .36, .52, .68, .82):
        i = s * NS; i0 = int(i); f = i - i0
        st = tuple(lerp(ST[i0][k], ST[min(i0 + 1, NS)][k], f) for k in range(6))
        yt = ST[NS // 2][2] - .3
        box(b, (0, yt, st[4]), (2 * half_at(st, yt) - .04, .05, .24), 'spar')
    for s in (.22, .5, .74):
        i = s * NS; i0 = int(i); f = i - i0
        st = tuple(lerp(ST[i0][k], ST[min(i0 + 1, NS)][k], f) for k in range(6))
        dy = deck_y(st[4])
        box(b, (0, (dy + st[1] - .12) / 2, st[4]), (.36, max(.04, st[1] - .12 - dy), .3), 'wood')
        for sd in (1, -1):
            xb_ = .55; yb_ = y_at(st, xb_)
            box(b, (sd * xb_, (dy + yb_) / 2, st[4]), (.3, max(.04, yb_ - dy + .02), .3), 'wood')
    for xo in (-.35, -.12, .12, .35):
        yo = ST[NS // 2][2] - .255
        beam(b, (xo, yo, zt + 1.0), (xo, yo, zs - 1.2), .07, .04, 'spar')


# ---------------------------------------------------------------- rudder
def build_rudder():
    b = Builder('rudder')
    kb = -keel(Z0) + .05; s = keel(Z0) / 4.9
    def zfa(y): return (zpost(min(y, TUCK)) if y <= TUCK else zT(TUCK)) - .33     # after face of the sternpost
    ytop = TUCK + .95
    prof_y = [kb, kb * .62, kb * .3, 0, TUCK * .35, TUCK - .6, TUCK, ytop]
    back = [1.55 * s, 1.45 * s, 1.25 * s, 1.0 * s, .78 * s, .55 * s, .52 * s, .5 * s]
    fore = [(zfa(y), y) for y in prof_y]
    aft = [(zfa(y) - bk, y) for y, bk in zip(prof_y, back)]
    tf, ta = .21 * s ** .5, .1 * s ** .5
    F = [b.verts([(sd * tf, y, z) for z, y in fore]) for sd in (1, -1)]
    A = [b.verts([(sd * ta, y, z) for z, y in aft]) for sd in (1, -1)]
    n = len(prof_y)
    for i in range(n - 1):
        m_ = 'hull_bottom' if prof_y[i + 1] <= .2 else 'hull_black'
        for sd in (0, 1):
            b.face([F[sd][i], F[sd][i + 1], A[sd][i + 1], A[sd][i]], m_)
        b.face([A[0][i], A[0][i + 1], A[1][i + 1], A[1][i]], m_)
        b.face([F[0][i], F[0][i + 1], F[1][i + 1], F[1][i]], m_)
    b.face([F[0][0], A[0][0], A[1][0], F[1][0]], 'hull_bottom')
    b.face([F[0][-1], A[0][-1], A[1][-1], F[1][-1]], 'hull_black')
    for k in range(5):
        y = lerp(kb * .85, TUCK - .3, k / 4)
        z = zfa(y)
        box(b, (0, y, z - .25), (2 * tf + .08, .1, .7), 'iron')
        box(b, (0, y + .12, z + .25), (2 * tf + .14, .1, .6), 'iron')
    return b.finish(sharp=30)


# ---------------------------------------------------------------- masts and yards
def mast_dims(name):
    """Radii: lower mast at the partners, topmast heel, topgallant heel (about an inch of diameter per yard of length)."""
    if BIG: return {'main': (.48, .29, .15), 'fore': (.44, .27, .14), 'mizzen': (.3, .18, .1)}[name]
    return {'main': (.33, .2, .1), 'fore': (.3, .185, .095), 'mizzen': (.21, .13, .07)}[name]


def top_outline(mz, R, n=10):
    """The top of c.1760: rounded in front, flat behind (x, z), anticlockwise seen from above."""
    zc = mz + .1 * R; zb = mz - .55 * R; rc = .22 * R
    pts = [(R * math.cos(a), zc + .85 * R * math.sin(a)) for a in [math.pi * k / n for k in range(n + 1)]]
    pts += [(-R, zb + rc)] + [(-R + rc - rc * math.cos(a), zb + rc - rc * math.sin(a)) for a in (math.pi / 4,)]
    pts += [(-R + rc, zb), (R - rc, zb)] + [(R - rc + rc * math.cos(a), zb + rc - rc * math.sin(a)) for a in (math.pi / 4,)]
    pts += [(R, zb + rc)]
    return pts


def build_masts():
    b = Builder('masts')
    for name in ('fore', 'main', 'mizzen'):
        m = MAST[name]; mz = m['z']; r0, rt, rg = mast_dims(name)
        heel = dseg(mz) - .1; top, cap, R0 = m['top'], m['cap'], m['topR']
        H = top - heel
        lathe(b, (0, heel, mz), (0, top, mz), [(0, r0), (.6, r0 * .96), (.9, r0 * .86), (1, r0 * .8)], 'spar', 14)
        lathe(b, (0, top, mz), (0, cap, mz), [(0, r0 * .72), (1, r0 * .68)], 'spar', 8)          # masthead
        y = heel + 1.6
        while y < top - 1.2:                                                                       # wooldings
            rr = r0 * (1 - .2 * (y - heel) / H) + .025
            cyl(b, (0, y - .07, mz), (0, y + .07, mz), rr, rr, 'dark', 12)
            y += 1.15
        # cheeks under the top, trestle trees and crosstrees
        for x in (-1, 1):
            box(b, (x * (r0 * .72 + .08), top - 1.0, mz), (.16, 1.8, .5), 'spar')
            box(b, (x * (r0 * .72 + .14), top - .14, mz + .15 * R0), (.2, .26, 1.45 * R0), 'spar')
        for dz in (-.45 * R0, .1 * R0, .7 * R0):
            box(b, (0, top - .03, mz + dz), (2 * R0 * .92, .2, .22), 'spar')
        # the top: rounded in front, flat behind, a low rim round the front
        ol = top_outline(mz, R0)
        lo_ = b.verts([(x, top + .1, z) for x, z in ol]); hi_ = b.verts([(x, top + .22, z) for x, z in ol])
        b.face(hi_, 'wood', [(x / 2, z / 2) for x, z in ol], out=(0, 1, 0))
        b.face(lo_, 'wood', [(x / 2, z / 2) for x, z in ol], out=(0, -1, 0))
        cx = sum(z for _, z in ol) / len(ol)
        for i in range(len(ol)):
            j = (i + 1) % len(ol)
            mid = ((ol[i][0] + ol[j][0]) / 2, 0, (ol[i][1] + ol[j][1]) / 2 - cx)
            b.face([lo_[i], lo_[j], hi_[j], hi_[i]], 'wood', out=mid)
        rim = [(x, z) for x, z in ol if z >= mz - .1 * R0]
        rim_in = [(x * .95, mz + .1 * R0 + (z - mz - .1 * R0) * .94) for x, z in rim]
        ro_b = b.verts([(x, top + .22, z) for x, z in rim]); ro_t = b.verts([(x, top + .5, z) for x, z in rim])
        ri_t = b.verts([(x, top + .5, z) for x, z in rim_in]); ri_b = b.verts([(x, top + .22, z) for x, z in rim_in])
        for i in range(len(rim) - 1):
            mid = ((rim[i][0] + rim[i + 1][0]) / 2, 0, (rim[i][1] + rim[i + 1][1]) / 2 - mz)
            b.face([ro_b[i], ro_b[i + 1], ro_t[i + 1], ro_t[i]], 'wood', out=mid)
            b.face([ri_b[i], ri_b[i + 1], ri_t[i + 1], ri_t[i]], 'wood', out=mul(mid, -1))
            b.face([ro_t[i], ro_t[i + 1], ri_t[i + 1], ri_t[i]], 'wood', out=(0, 1, 0))
        # the lower-mast cap, and the topmast in front of the masthead
        tz0 = mz + r0 * .72 + rt * .9
        box(b, (0, cap - .18, mz + (tz0 - mz) / 2), (r0 * 1.6 + .1, .36, (tz0 - mz) + r0 * 1.5 + rt * 1.5), 'spar')
        tmh = m['topmast']
        tz1 = mz + .12
        lathe(b, (0, top - .9, tz0), (0, tmh + .55, tz1), [(0, rt * .9), (.08, rt), (.7, rt * .82), (.92, rt * .7), (.93, rt * .6), (1, rt * .55)], 'spar', 10)
        if m['truck'] > tmh + .5:
            # topmast crosstrees and cap, topgallant mast to the truck
            yx = tmh - .9
            for x in (-1, 1): box(b, (x * (rt * .7 + .07), yx, tz1), (.11, .15, 1.2 if BIG else .95), 'spar')
            for dz in (-.35, .45): box(b, (0, yx + .1, tz1 + dz), (R0 * 1.1, .11, .13), 'spar')
            gz0 = tz1 + rt * .55 + rg + .03
            box(b, (0, tmh + .45, (tz1 + gz0) / 2), (rt * 1.5, .22, gz0 - tz1 + rt * 1.3), 'spar')
            gz1 = mz + .2
            lathe(b, (0, yx - .7, gz0), (0, m['truck'], gz1), [(0, rg), (.6, rg * .8), (.9, rg * .62), (1, rg * .5)], 'spar', 8)
            cyl(b, (0, m['truck'] - .02, gz1), (0, m['truck'] + .12, gz1), rg * 1.6, rg * 1.5, 'spar', 10)
        else:
            cyl(b, (0, tmh + .5, tz1), (0, tmh + .62, tz1), rt * 1.4, rt * 1.3, 'spar', 10)
    # bowsprit with its gammoning and cap, the jib-boom on top of it
    h, e = tuple(BS['heel']), tuple(BS['end'])
    lathe(b, h, e, [(0, BS['r0'] * .9), (.12, BS['r0']), (.5, BS['r0'] * .85), (.95, BS['r1'] * 1.05), (1, BS['r1'])], 'spar', 12)
    d = norm(sub(e, h))
    zg = HEAD_TOP[0] - .9
    gp = on_line(h, e, zg)
    for k in range(3):
        p = add(gp, mul(d, k * .14 - .14))
        cyl(b, add(p, mul(d, -.05)), add(p, mul(d, .05)), BS['r0'] * .9 + .04, BS['r0'] * .9 + .04, 'dark', 10)
    for xg in (-.1, .1):
        cyl(b, add(gp, (xg, 0, 0)), (xg, HEAD['y'] + .2, zg - .1), .045, .045, 'dark', 5)
    jb = BS.get('jibboom')
    if jb:
        jh, je = tuple(jb['heel']), tuple(jb['end'])
        lathe(b, jh, je, [(0, jb['r0'] * .9), (.1, jb['r0']), (.6, jb['r0'] * .85), (.97, jb['r1']), (1, jb['r1'] * .8)], 'spar', 10)
        jy = on_line(jh, je, e[2])[1]
        # the bowsprit cap: a block on the bowsprit's end with the jib-boom through its upper hole
        top_y = max(jy + jb['r0'] + .08, e[1] + BS['r1'] + .12)
        bot_y = e[1] - BS['r1'] - .08
        box(b, (0, (top_y + bot_y) / 2, e[2] + .02), (BS['r1'] * 2.6, top_y - bot_y, .3), 'spar')
        # the jib-boom heel lashed to the bowsprit
        for k in range(2):
            p = add(jh, mul(norm(sub(je, jh)), .25 + k * .12))
            cyl(b, add(p, (0, -.02, -.03)), add(p, (0, .02, .03)), jb['r0'] + .03, jb['r0'] + .03, 'dark', 8)
    else:
        box(b, add(e, (0, .05, .05)), (.5, .45, .3), 'spar')
    # the spritsail yard (and the 74's sprit topsail yard under the jib-boom), static, slung under their spars
    for key, k_ in (('spritsail', .024), ('spritTopsail', .02)):
        q = BS.get(key)
        if not q: continue
        r = q['hw'] * k_
        yard(b, q['y'], q['z'], q['hw'], r)
        host = (h, e) if key == 'spritsail' else (tuple(jb['heel']), tuple(jb['end']))
        pb = on_line(host[0], host[1], q['z'])
        cyl(b, (0, q['y'] + r, q['z']), pb, .05, .05, 'dark', 6)
    return b.finish(merge=0, sharp=35)


def yard(b, y, z, hw, r):
    """A yard across the ship (along x) at height y, station z: tapered to the yardarms, with slings and cleats."""
    lathe(b, (-hw, y, z), (hw, y, z), [(0, r * .38), (.05, r * .45), (.06, r * .55), (.25, r * .82), (.5, r), (.75, r * .82),
                                        (.94, r * .55), (.95, r * .45), (1, r * .38)], 'spar', 8)
    cyl(b, (-r * 1.5, y, z), (r * 1.5, y, z), r * 1.12, r * 1.12, 'dark', 8)     # slings
    for s in (-1, 1):
        cyl(b, (s * hw * .9, y, z), (s * hw * .92, y, z), r * .62, r * .62, 'dark', 6)


YARD_K = (.024, .021, .019)


def build_yards(root):
    out = []
    for name in ('fore', 'main'):
        m = MAST[name]; mz = m['z']
        b = Builder('yard_' + name)
        for q, kk in zip(m['yards'], YARD_K):
            r = q['hw'] * kk
            yard(b, q['y'], mz + .6, q['hw'], r)
            box(b, (0, q['y'], mz + .6 - r * 1.2), (r * 2.4, r * 1.2, .14), 'dark')     # parrel / truss
        out.append(b.finish(origin=(0, 0, mz), parent=root))
    m = MAST['mizzen']; mz = m['z']
    b = Builder('yard_mizzen')
    lat = m['lateen']; fa, pk = tuple(lat['fore']), tuple(lat['peak'])
    rl = math.dist(fa, pk) * .0085
    lathe(b, fa, pk, [(0, rl * .4), (.15, rl * .7), (.4, rl), (.6, rl * .85), (.9, rl * .55), (1, rl * .4)], 'spar', 8)
    tl = (mz + .6 - fa[2]) / (pk[2] - fa[2])
    pp = add(fa, mul(sub(pk, fa), tl)); dl = norm(sub(pk, fa))
    cyl(b, add(pp, mul(dl, -.3)), add(pp, mul(dl, .3)), rl * 1.2, rl * 1.2, 'dark', 8)
    split = os.environ.get('MIZTOP', '1') != '0'
    if split:
        out.append(b.finish(origin=(0, 0, mz), parent=root))
        b = Builder('yard_miztop')       # the mizzen topsail yard and the crossjack brace square (rig.ts mizTopPivot)
    for q in m['yards']:
        yard(b, q['y'], mz + .6, q['hw'], q['hw'] * .02)
    cj = m.get('crossjack')
    if cj: yard(b, cj['y'], mz + .6, cj['hw'], cj['hw'] * .021)
    out.append(b.finish(origin=(0, 0, mz), parent=root))
    return out


# ---------------------------------------------------------------- guns
GUN_SPEC = {  # barrel length, breech radius, muzzle radius (m) by shot weight
    32: (3.0, .29, .21), 24: (2.9, .26, .19), 18: (2.8, .24, .17), 12: (2.7, .21, .15),
    9: (2.6, .19, .135), 6: (2.4, .165, .115), 4: (2.2, .14, .1), 3: (2.0, .13, .09)}
# how far each tier's muzzle face stands outside the planking (x minus C.sideX(z, y) at the port centre), run out
# (loaded): the game slides a whole side inboard by up to 0.9 m while it reloads
MUZZLE_OUT = {'lower': .8, 'upper': .8, 'quarterdeck': .65, 'forecastle': .65}


def build_guns(root):
    out = []
    for side, tag in ((1, 'S'), (-1, 'P')):
        b = Builder('guns_' + tag)
        for p in GUN_PORTS:
            L, rb, rm = GUN_SPEC.get(p['lb'], GUN_SPEC[min(GUN_SPEC, key=lambda k: abs(k - p['lb']))])
            y = p['y']; z = p['z']
            xm = sideX(z, y) + MUZZLE_OUT.get(p['tier'], .65)
            xb = xm - L
            def P(lx, ly=0., lz=0.): return (side * lx, y + ly, z + lz)
            lathe(b, P(xb - .14), P(xm), [(0, 0), (.025, rb * .45), (.05, rb), (.3, rb * .96), (.31, rb * 1.05), (.33, rb * .9),
                                          (.9, rm * .95), (.96, rm * 1.15), (1, rm * 1.1)], 'iron', 12)
            cyl(b, P(xm - .02), P(xm + .006), rm * .55, rm * .55, 'dark', 12)       # the bore
            # truck carriage (red ochre) run out hard against the inside of the side
            dk = p['deck']
            cl = L * .52; xc1 = sideX(z, y - .05) - T - .02; xc0 = xc1 - cl
            for sz in (-1, 1):
                prism_x = [(xc0, dk + .14), (xc1, dk + .14), (xc1, y - .05), (xc0 + cl * .55, y - .05), (xc0 + cl * .4, y - .2), (xc0, y - .28)]
                vs0 = b.verts([P(x, yy - y, sz * (rb + .02)) for x, yy in prism_x])
                vs1 = b.verts([P(x, yy - y, sz * (rb + .13)) for x, yy in prism_x])
                n = len(prism_x)
                b.face(vs0, 'hull_inner'); b.face(vs1[::-1], 'hull_inner')
                for i in range(n):
                    j = (i + 1) % n
                    b.face([vs0[i], vs0[j], vs1[j], vs1[i]], 'hull_inner')
            for xa in (xc0 + .2, xc1 - .2):
                box(b, P(xa, dk + .2 - y), (.16, .14, 2 * rb + .5), 'hull_inner')
                for sz in (-1, 1):
                    cyl(b, P(xa, dk + .16 - y, sz * (rb + .2)), P(xa, dk + .16 - y, sz * (rb + .3)), .16, .16, 'wood', 6)
        out.append(b.finish(parent=root, sharp=40))
    return out


# ---------------------------------------------------------------- main
def tri_count(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons) if o.type == 'MESH' else 0


def make_ctx(root):
    return types.SimpleNamespace(
        kind=SHIP, J=J, root=root, mod=sys.modules[__name__],
        surf=surf, surf_n=surf_n, sideX=sideX, RAIL=RAIL, CAP=CAP, T=T,
        deck_t=deck_t, dseg=dseg, upper_deck=upper_deck, BOUNDS=list(BOUNDS), SEG_NAMES=list(SEG_NAMES),
        stem_z=stem_z, STEM_TOP=STEM_TOP, Z0=Z0, Z1=Z1, ZSTEM=ZSTEM,
        TUCK=TUCK, TTOP=TTOP, zT=zT, hwT=hwT, transom_n=norm((0, (STN['transom'][-1][1] - STN['transom'][0][1]) / (TTOP - TUCK), -1)),
        PORTS=[dict(p) for p in PORTS], ENTRY=dict(ENTRY) if ENTRY else None, wale_bands=wale_bands, blue_y=blue_y,
        CHANNELS=[{k: v for k, v in c.items() if k != 'lines'} for c in CHANNELS], SWIVELS=list(SWIVELS),
        HEAD=dict(knee=list(HEAD_KNEE), top=HEAD_TOP, platform_y=HEAD['y'], z0=HEAD['z0'], z1=KNEE_Z1,
                  figurehead=(0, HEAD.get('figurehead', [0, HEAD['y'] + .7])[1], HEAD_FZ)),
        GANGWAYS=dict(GANGWAYS) if GANGWAYS else None,
        mat=mat, MATS=MATS, Builder=Builder, lathe=lathe, cyl=cyl, box=box, obox=obox, beam=beam, tube=tube, prism=prism,
        bez=bez, clip=clip, G=G, add=add, sub=sub, mul=mul, dot=dot, cross=cross, norm=norm, lerp=lerp, lt=lt)


def main():
    out_dir = os.environ.get('OUT')
    out_glb = os.path.join(out_dir or os.path.join(ROOT, 'public', 'models'), SHIP + '.glb')
    out_blend = os.path.join(out_dir or os.path.join(ROOT, 'models'), SHIP + '.blend')
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    os.makedirs(os.path.dirname(out_blend), exist_ok=True)
    if os.environ.get('NOTEX') != '1':
        try:
            import textures_1760
            textures_1760.build(TEX, SHIP)
        except ImportError:
            pass
        except Exception as ex:  # noqa: BLE001  (their failure must not stop the build)
            import traceback; traceback.print_exc()
            print('textures_1760 failed:', repr(ex))

    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_materials()
    root = empty(SHIP, (0, 0, 0), None, 1)
    for f in (build_hull, build_wales, build_upperworks, build_deck_fittings, build_rudder, build_masts):
        ob = f(); ob.parent = root
    build_yards(root)
    build_guns(root)
    empty('flag_mast_head', tuple(J['FLAG']['at']), root, .3)
    if os.environ.get('NODECOR') != '1':
        try:
            import rated_decor
            for ob in rated_decor.build(root, J, make_ctx(root)) or []:
                if ob.parent is None: ob.parent = root
        except ImportError as ex:
            if 'rated_decor' not in str(ex): raise
        except Exception as ex:  # noqa: BLE001
            import traceback; traceback.print_exc()
            print('rated_decor failed:', repr(ex))
    bpy.context.view_layer.update()

    total = 0
    for o in sorted(bpy.data.objects, key=lambda o: o.name):
        if o.parent == root and o.type == 'MESH':
            t = tri_count(o) + sum(tri_count(c) for c in o.children_recursive)
            total += t
            print(f'  {o.name:16s} {t:7d} tris  {[m.name for m in o.data.materials]}')
    print(f'objects: {len(bpy.data.objects)}  triangles: {total}')
    print('segments', SEG_NAMES, 'bounds', [round(x, 2) for x in BOUNDS])
    if ENTRY: print('entry', {k: (round(v, 2) if isinstance(v, float) else v) for k, v in ENTRY.items()})
    for c in CHANNELS:
        print(f"  channel {c['name']}: y {c['y']}  shrouds {c['deadeyes']}  backstays {c['backstays']}  ports clear: {c['clear']}")
    print('  wale bands at z=0:', [tuple(round(v, 2) for v in w) for w in wale_bands(0)])

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=out_blend, compress=True)
    bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', export_yup=True, export_apply=True,
                              export_image_format='JPEG', export_image_quality=88, export_extras=False)
    print('wrote', out_glb, os.path.getsize(out_glb) // 1024, 'KB')
    print('wrote', out_blend, os.path.getsize(out_blend) // 1024, 'KB')


if __name__ == '__main__':
    main()
