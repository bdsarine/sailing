"""Build the c.1758 Marblehead topsail schooner (privateer fit) procedurally in Blender and export it for the game.

Run (no Blender UI needed, uses the `bpy` package):
    /home/claude/bvenv/bin/python tools/blender/build_schooner.py   # public/models/schooner.glb + models/schooner.blend

Every number comes from src/game/schooner.json, read live. The hull is the Bermuda sloop's lines (build_sloop.py,
ship.ts SEC, hulls.ts hullClass) scaled by Z0/Z1/BEAM/H/D/DECK_DROP, plus the short raised quarterdeck of hulls.ts SCHOONER
(abaft qd.z1 the deck and rail rise by qd.rise, ramped over 0.4 m), so the model sits on the game's hit boxes, deck and guns.

Period: upright stem with a rounded forefoot and a small billet head; square tuck with a narrow flat transom raked with the
sternpost, a small carved taffrail; low bulwarks pierced for five guns a side (ports cut down to the rail cap) with 4-pdrs on
truck carriages and half-pounder swivels on rail stocks; TILLER (no wheel); two raked masts with crosstrees (no tops), gaff
fore- and mainsail spars, a bare fore yard and a fore topsail yard; bowsprit and short jib-boom; small channels with deadeyes
and chainplates; windlass, hatches, pumps and a boat on deck. No wheel, flying jib-boom, fore topgallant, main topsail
yard, gaff topsails or copper.

All geometry is written in GAME coordinates (x starboard, y up, z to the bow, metres) and mapped to Blender by G().

Raked masts: a mast's axis passes through its game pivot (0, 0, Z) on the waterline and leans aft:
    axis(y) = (0, y, Z - y * tan(rake))          FORE: Z = FORE_Z, rake FORE_RAKE;  MAIN: Z = MAST_Z, rake MAIN_RAKE
The swinging parts (boom, gaff under main_pivot; fore_boom, fore_gaff under fore_pivot; yard_fore under top_pivot) have
their origins ON that axis (gooseneck, gaff throat, fore-yard sling height), so a pivot tilted aft by the rake about its
origin swings them true.
"""
import json
import math
import os
import sys
import tempfile

import subprocess

import bpy  # noqa: I001  (bpy must load before bmesh)
import bmesh

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))

J = json.load(open(os.path.join(ROOT, 'src', 'game', 'schooner.json')))
Z0, Z1, BEAM, H, D, DECK_DROP = J['Z0'], J['Z1'], J['BEAM'], J['H'], J['D'], J['DECK_DROP']
L = Z1 - Z0
QD = J['qd']
GUN_Z = J['GUN_Z']
PORT_W = J['port']['w']
FORE_Z, MAST_Z = J['FORE_Z'], J['MAST_Z']
FRAKE, MRAKE = math.radians(J['FORE_RAKE']), math.radians(J['MAIN_RAKE'])
SEC = [(-1, 'top'), (-.99, .35), (-.93, -.3), (-.8, -.6), (-.55, -.86), (-.28, -.97), (0, -1),
       (.28, -.97), (.55, -.86), (.8, -.6), (.93, -.3), (.99, .35), (1, 'top')]
BANDS = (.2, -.05)        # black band between: above .2 topsides, below -.05 white stuff (sloop textures; see main())
SILL = .25                # port sill above the deck (the ports are cut down to the rail cap)
YT = .25                  # height of the square tuck (lower edge of the transom)
STERN_RAKE = math.tan(math.radians(17))   # transom and sternpost raked together
STERN_PIV = 1.6           # height about which the stern outline rakes (outline at Z0 there)


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)


def sAt(z): return (z - Z0) / L * 2 - 1
def zAt(s): return Z0 + (s + 1) / 2 * L
def halfW(s): return BEAM * (1 - s ** 2.1) if s > 0 else BEAM * (1 - .3 * s * s)
def topY0(s): return H * (1.75 + .5 * s * s + .35 * max(s, 0) ** 3)
def keel(s): return D * (1.5 - .6 * s)
def keel_vis(s): return keel(s) * (1 - .6 * max(0, (s - .8) / .2) ** 2)   # rounded forefoot


def rise(z):
    q = QD
    return 0 if z > q['z1'] else q['rise'] * (q['z1'] - z) / .4 if z > q['z1'] - .4 else q['rise']


def topYz(z): return topY0(sAt(z)) + rise(z)        # hulls.ts SCHOONER C.topY
def deckZ(z): return topYz(z) - DECK_DROP           # C.deckAt


def shift(s, y):
    """z offset of a hull point: the stem's forward rake at the bow, the raked transom and sternpost aft."""
    bow = .24 * smooth(.55, 1, s) ** 2 * y
    a = (STERN_PIV - max(y, YT)) * STERN_RAKE           # transom (above the tuck)
    b = max(0, YT - y) * STERN_RAKE                     # sternpost / deadwood below it
    return bow + a * smooth(-.88, -1, s) + b * smooth(-.72, -1, s)


def mast_axis(Zm, rake, y): return (0., y, Zm - y * math.tan(rake))
def fore_axis(y): return mast_axis(FORE_Z, FRAKE, y)
def main_axis(y): return mast_axis(MAST_Z, MRAKE, y)


def G(p):
    """Game (x, y, z) -> Blender (X, Y, Z). Mirrors once; the glTF loader mirrors back."""
    x, y, z = p
    return (-x, -z, y)


# ---------------------------------------------------------------- materials
TEX = os.environ.get('SCHOONER_TEX') or os.path.join(tempfile.gettempdir(), 'schooner_tex')
SIDE_TEX = None      # schooner_side.png from textures_1760.py, if the texture painter's module is there
SV = 4               # hull_side / hull_inner v = y / SV (the sloop's mapping; textures_1760's schooner_side uses it too)


def skin_mat(ym):
    """Material of a face of the outer skin at mean height ym."""
    if SIDE_TEX:     # the painted side carries the white stuff to y .26 and wraps below: bottom only deeper down
        return 'hull_side' if ym > BANDS[1] else 'hull_bottom'
    return 'hull_side' if ym > BANDS[0] else 'hull_black' if ym > BANDS[1] else 'hull_bottom'


def image(name):
    img = bpy.data.images.load(os.path.join(TEX, name + '.png'), check_existing=True)
    img.name = name
    return img


def material(name, color=(1, 1, 1), tex=None, normal=None, rough=.8, metal=0.):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    m.diffuse_color = (*color, 1)
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(tex)
        if color != (1, 1, 1):
            mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
            mix.inputs['Factor'].default_value = 1
            nt.links.new(t.outputs['Color'], mix.inputs['A'])
            mix.inputs['B'].default_value = (*color, 1)
            nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
        else:
            nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    if normal:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(normal)
        t.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return m


MATS = {}


def make_materials():
    # The game re-tints hull_side / hull_inner per ship (model.ts LOOK); colours here are for Blender renders.
    if SIDE_TEX:     # textures_1760: final colour (white albedo colour)
        MATS['hull_side'] = material('hull_side', (1, 1, 1), 'schooner_side', 'schooner_side_n', .6)
        MATS['hull_inner'] = material('hull_inner', (1, 1, 1), 'schooner_inner', 'schooner_inner_n', .75)
        MATS['deck'] = material('deck', (1, 1, 1), 'schooner_deck', 'schooner_deck_n')
    else:            # the sloop's planking, natural oiled going to yellow ochre (the game tints it)
        MATS['hull_side'] = material('hull_side', (.72, .5, .22), 'hull_albedo', 'hull_normal', .6)
        MATS['hull_inner'] = material('hull_inner', (.55, .17, .1), 'hull_albedo', 'hull_normal', .75)
        MATS['deck'] = material('deck', (1, 1, 1), 'deck_albedo', 'deck_normal')
    MATS['hull_black'] = material('hull_black', (.07, .06, .05), 'hull_albedo', 'hull_normal', .55)
    MATS['hull_bottom'] = material('hull_bottom', (1, 1, 1), 'tallow_albedo', None, .9)
    MATS['wood'] = material('wood', (1, 1, 1), 'wood_albedo', None, .7)
    MATS['spar'] = material('spar', (.75, .6, .42), 'wood_albedo', None, .65)
    MATS['iron'] = material('iron', (.06, .06, .07), None, None, .45, .6)
    MATS['dark'] = material('dark', (.03, .025, .02), None, None, .9)
    MATS['gilt'] = material('gilt', (.55, .4, .17), None, None, .5, .45)
    MATS['port_red'] = material('port_red', (.5, .13, .08), None, None, .78)
    MATS['glass'] = material('glass', (.05, .06, .07), None, None, .3)


# ---------------------------------------------------------------- mesh helpers (after build_sloop.py)
def V(a): return tuple(a)
def add(a, b): return (a[0] + b[0], a[1] + b[1], a[2] + b[2])
def sub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def mul(a, k): return (a[0] * k, a[1] * k, a[2] * k)
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def norm(a):
    l = math.sqrt(sum(x * x for x in a)) or 1; return mul(a, 1 / l)
def lerp(a, b, t): return add(a, mul(sub(b, a), t))


class Builder:
    """Collects game-space polygons with a material and per-corner UVs, then makes one object."""

    def __init__(self, name):
        self.name, self.bm = name, bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')
        self.mats = []

    def mat_index(self, m):
        if m not in self.mats: self.mats.append(m)
        return self.mats.index(m)

    def verts(self, pts):
        return [self.bm.verts.new(G(p)) for p in pts]

    def face(self, vs, mat, uvs=None, out=None):
        """out: a game-space direction the face should look toward (it is flipped if it does not)."""
        try:
            f = self.bm.faces.new(vs)
        except ValueError:
            return None
        f.material_index = self.mat_index(mat)
        f.smooth = True
        if uvs:
            for loop, uv in zip(f.loops, uvs): loop[self.uv].uv = uv
        else:
            box_uv(f, self.uv)
        if out is not None:
            f.normal_update()
            if dot(tuple(f.normal), G(out)) < 0: f.normal_flip()
        return f

    def finish(self, origin=(0, 0, 0), parent=None, recalc=True, sharp=35, merge=0.0):
        bm = self.bm
        if merge: bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=merge)
        if recalc: bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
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
    bpy.context.view_layer.update()


def empty(name, origin, parent=None, size=.3):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = size
    bpy.context.collection.objects.link(e)
    place(e, origin, parent)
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
    """Surface of revolution: prof = [(t 0..1 along a->b, radius)]."""
    d, u, v = frame(sub(axis_b, axis_a))
    Ln = math.dist(axis_a, axis_b)
    rings = []
    for t, r in prof:
        c = add(axis_a, mul(d, t * Ln))
        rings.append(b.verts([add(c, add(mul(u, r * math.cos(a)), mul(v, r * math.sin(a))))
                              for a in [2 * math.pi * k / seg for k in range(seg)]]))
    acc = [0]
    for i in range(1, len(prof)):
        dr = prof[i][1] - prof[i - 1][1]; dt = (prof[i][0] - prof[i - 1][0]) * Ln
        acc.append(acc[-1] + math.hypot(dr, dt))
    for i in range(len(rings) - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            u0, u1 = k / seg, (k + 1) / seg
            b.face([rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]], mat,
                   [(u0, acc[i] / 2), (u1, acc[i] / 2), (u1, acc[i + 1] / 2), (u0, acc[i + 1] / 2)])
    if cap:
        for ring in (rings[0], rings[-1]):
            b.face(ring if ring is rings[-1] else ring[::-1], mat)


def cyl(b, a, c, r0, r1, mat, seg=10):
    lathe(b, a, c, [(0, r0), (1, r1)], mat, seg)


def obox(b, center, size, mat, ux=(1, 0, 0), uy=(0, 1, 0), uz=(0, 0, 1)):
    """Box with its own axes (game space)."""
    sx, sy, sz = (s / 2 for s in size)
    pts = [add(center, add(mul(ux, x * sx), add(mul(uy, y * sy), mul(uz, z * sz))))
           for x, y, z in [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]]
    vs = b.verts(pts)
    for f in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (0, 4, 7, 3)]:
        b.face([vs[i] for i in f], mat)


def box(b, center, size, mat, rot_y=0.0):
    c, s = math.cos(rot_y), math.sin(rot_y)
    obox(b, center, size, mat, (c, 0, -s), (0, 1, 0), (s, 0, c))


def raked(rake):
    """Axes of a frame leaning aft by `rake` (radians) about x: (ux, uy along the mast, uz forward)."""
    return (1, 0, 0), (0, math.cos(rake), -math.sin(rake)), (0, math.sin(rake), math.cos(rake))


def prism(b, profile_zy, x0, x1, mat):
    """Extrude a (z, y) polygon across x from x0 to x1."""
    a = b.verts([(x0, y, z) for z, y in profile_zy]); c = b.verts([(x1, y, z) for z, y in profile_zy])
    n = len(profile_zy)
    b.face(a[::-1], mat); b.face(c, mat)
    for i in range(n):
        j = (i + 1) % n
        b.face([a[i], a[j], c[j], c[i]], mat)


def tube(b, pts, r, mat, seg=8):
    """A rope-like or rod-like tube through a polyline (closed ends)."""
    rings = []
    for i, p in enumerate(pts):
        d = sub(pts[min(i + 1, len(pts) - 1)], pts[max(i - 1, 0)])
        _, u, v = frame(d)
        rings.append(b.verts([add(p, add(mul(u, r * math.cos(2 * math.pi * k / seg)), mul(v, r * math.sin(2 * math.pi * k / seg))))
                              for k in range(seg)]))
    for i in range(len(rings) - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            b.face([rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]], mat)
    b.face(rings[0][::-1], mat); b.face(rings[-1], mat)


def catmull(pts, sub_=2):
    out = []
    for i in range(len(pts) - 1):
        p0 = pts[max(0, i - 1)]; p1 = pts[i]; p2 = pts[i + 1]; p3 = pts[min(len(pts) - 1, i + 2)]
        for k in range(sub_):
            t = k / sub_; t2, t3 = t * t, t * t * t
            out.append(tuple(.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2
                                   + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3) for j in range(2)))
    out.append(pts[-1])
    return out


# ---------------------------------------------------------------- hull
def dense_half(z):
    """Starboard half of the outer skin at station z, top -> keel, dense (x, y), before the stern pinch."""
    s = sAt(z); w, ty0, ty, d = halfW(s), topY0(s), topYz(z), keel_vis(s)
    raw = [(fx * w, ty if fy == 'top' else (fy * ty0 if fy > 0 else fy * d)) for fx, fy in SEC]
    pts = catmull(raw, 6)
    half = pts[6 * 6:][::-1]          # keel centre is raw index 6
    return half


def pinch(s, z, x, y):
    """Run aft to the sternpost: the sloop's pinch of the underwater body, and the square tuck: at the transom the
    bottom planking sweeps in to the post just below the transom's lower edge (YT)."""
    d = keel_vis(s)
    k = smooth(-.45, -1.0, s)
    f = 1 - k * .82 * smooth(.2, -d, y) if k > 0 else 1
    kt = smooth(-.55, -1.0, s) ** 1.6
    f2 = 1 - kt * .96 * smooth(YT + .02, YT - .7, y)
    return x * min(f, f2)


def x_at(half, y):
    for (xa, ya), (xb, yb) in zip(half, half[1:]):
        if ya >= y >= yb:
            t = (y - ya) / (yb - ya) if yb != ya else 0
            return xa + t * (xb - xa)
    return half[0][0] if y > half[0][1] else half[-1][0]


def skin_samples(z):
    """Starboard skin, top (just under the rail cap) -> keel centre, at fixed rows: rail, port sill, the band edges,
    then the bottom by arc length. Same count at every station."""
    s = sAt(z); ty = topYz(z); dy = ty - DECK_DROP; d = keel_vis(s)
    half = dense_half(z)
    ytop, ysill = ty - .03, dy + SILL
    yb1 = max(BANDS[1], -.85 * d)            # (the forefoot is shallower than the band edge)
    ys = [ytop, ysill] + [ysill + (BANDS[0] - ysill) * k / 4 for k in (1, 2, 3, 4)] + [yb1]
    pts = [(x_at(half, y), y) for y in ys]
    low = [(x, y) for x, y in half if y < yb1]
    low = [pts[-1]] + low
    acc = [0]
    for a, c in zip(low, low[1:]): acc.append(acc[-1] + math.dist(a, c))
    M = 9
    for k in range(1, M + 1):
        tgt = acc[-1] * k / M
        for i in range(1, len(acc)):
            if acc[i] >= tgt - 1e-9:
                t = (tgt - acc[i - 1]) / max(1e-9, acc[i] - acc[i - 1])
                pts.append((low[i - 1][0] + t * (low[i][0] - low[i - 1][0]), low[i - 1][1] + t * (low[i][1] - low[i - 1][1])))
                break
    pts[-1] = (0., -d)
    return [(pinch(s, z, x, y), y) for x, y in pts]


def station(z):
    """Closed station loop (x, y) and per-segment labels. Loop: deck centre -> starboard deck edge -> inner bulwark ->
    rail cap -> skin -> keel -> port skin -> cap -> inner -> port deck edge."""
    s = sAt(z); w, ty = halfW(s), topYz(z); dy = ty - DECK_DROP
    t = min(.14, w * .45)
    camber = .07 * (w / BEAM)
    skin = skin_samples(z)
    S = [(w - t, dy), (w - t, dy + SILL), (w - t, ty), (w - t - .03, ty), (w - t - .03, ty + .08), (w + .05, ty + .08),
         (w + .05, ty - .03)] + skin[:-1]
    loop = [(0., dy + camber)] + S + [skin[-1]] + [(-x, y) for x, y in S[::-1]]
    labS = ['deck', 'inner', 'inner_cut', 'cap', 'cap', 'cap', 'cap', 'cap', 'skin_cut'] + ['skin'] * (len(skin) - 2)
    labels = labS + labS[::-1]
    return loop, labels, len(S)


def stations():
    req = [QD['z1'], QD['z1'] - .4, QD['z1'] - .2] + [q for gz in GUN_Z for q in (gz - PORT_W / 2, gz, gz + PORT_W / 2)]
    zs = [Z0 + L * i / 84 for i in range(85)] + [Z0 + L * (.85 + .15 * i / 12) for i in range(1, 12)]   # a finer bow
    zs = [z for z in zs if all(abs(z - r) > .07 for r in req)]
    return sorted(set(zs + req))


def in_port(z):
    return any(gz - PORT_W / 2 - 1e-6 <= z <= gz + PORT_W / 2 + 1e-6 for gz in GUN_Z)


def build_hull():
    b = Builder('hull')
    ZS = stations()
    rows = []
    for z in ZS:
        loop, labels, nS = station(z)
        s = sAt(z)
        pts = [(x, y, z + shift(s, y)) for x, y in loop]
        rows.append((b.verts(pts), pts, z))
    N = len(rows[0][1])
    ring = []
    for i in range(len(rows) - 1):
        (va, pa, za), (vb, pb, zb) = rows[i], rows[i + 1]
        zm = (za + zb) / 2
        port = in_port(zm)
        ramp = QD['z1'] - .4 < zm < QD['z1']
        for k in range(N):
            k2 = (k + 1) % N
            lab = labels[k]
            if lab.endswith('_cut') and port: continue
            if lab == 'deck':
                mat = 'hull_inner' if ramp else 'deck'
                uvs = [(p[2] / 4, p[0] / 4) for p in (pa[k], pa[k2], pb[k2], pb[k])]
            else:
                if lab.startswith('skin'):
                    mat = skin_mat((pa[k][1] + pa[k2][1]) / 2)
                else:
                    mat = {'inner': 'hull_inner', 'inner_cut': 'hull_inner', 'cap': 'hull_black'}[lab]
                uvs = [(p[2] / 4, p[1] / SV) for p in (pa[k], pa[k2], pb[k2], pb[k])]
            f = b.face([va[k], va[k2], vb[k2], vb[k]], mat, uvs)
            if f: ring.append(f)
    # orient the whole ring from one starboard skin face amidships (outward = +x)
    b.bm.normal_update()
    mid = [f for f in ring if f.calc_center_median().z > .8 and f.calc_center_median().x < -2.5]
    if mid and dot(tuple(mid[0].normal), G((1, 0, 0))) < 0:
        for f in ring: f.normal_flip()
    # gun ports: cheeks, sill and lintel, lined red
    idx = {'in_sill': 2, 'in_top': 3, 'sk_top': 8, 'sk_sill': 9}
    for side in (1, -1):
        def I(k): return idx[k] if side > 0 else N - idx[k]
        for gz in GUN_Z:
            ia = min(range(len(rows)), key=lambda i: abs(rows[i][2] - (gz - PORT_W / 2)))
            ib = min(range(len(rows)), key=lambda i: abs(rows[i][2] - (gz + PORT_W / 2)))
            for i, o in ((ia, 1), (ib, -1)):
                v = rows[i][0]
                b.face([v[I('sk_top')], v[I('sk_sill')], v[I('in_sill')], v[I('in_top')]], 'port_red', out=(0, 0, o))
            for i in range(ia, ib):
                va, vb = rows[i][0], rows[i + 1][0]
                b.face([va[I('sk_sill')], vb[I('sk_sill')], vb[I('in_sill')], va[I('in_sill')]], 'port_red', out=(0, 1, 0))
                b.face([va[I('sk_top')], vb[I('sk_top')], vb[I('in_top')], va[I('in_top')]], 'port_red', out=(0, -1, 0))
    # transom and the square tuck: strips across the stern between matching skin rows, the rail cap end on top
    v0, p0, _ = rows[0]
    _, _, nS = station(Z0)
    st = list(range(8, nS + 1))          # starboard skin rows (loop index), top -> last before the keel
    for a, c in zip(st, st[1:]):
        mat = skin_mat((p0[a][1] + p0[c][1]) / 2)
        b.face([v0[a], v0[c], v0[N - c], v0[N - a]], mat, [(p0[q][0] / 4, p0[q][1] / SV) for q in (a, c, N - c, N - a)], out=(0, 0, -1))
    b.face([v0[st[-1]], v0[nS + 1], v0[N - st[-1]]], 'hull_bottom', out=(0, 0, -1))
    b.face([v0[8], v0[7], v0[6], v0[N - 6], v0[N - 7], v0[N - 8]], 'hull_black', out=(0, 0, -1))
    # the bow: close the last (degenerate) station
    return b.finish(recalc=False, merge=.004)


def build_wales():
    """The main wale at the deck line and a rubbing wale below, black, following the sheer (not the quarterdeck step)."""
    b = Builder('wales')
    ZS = [z for z in stations() if sAt(z) < .965]
    for side in (-1, 1):
        for (top, bot, out) in [(-.62, -.9, .07), (-1.1, -1.24, .05)]:
            rings = []
            for z in ZS:
                s = sAt(z); ty0 = topY0(s); half = dense_half(z)
                y1, y2 = ty0 + top, ty0 + bot
                x1, x2 = pinch(s, z, x_at(half, y1), y1), pinch(s, z, x_at(half, y2), y2)
                pr = [(side * (x1 - .02), y1), (side * (x1 + out * .8), y1 - .01), (side * (x2 + out), y2 + .03),
                      (side * (x2 + out * .7), y2), (side * (x2 - .02), y2)]
                rings.append(b.verts([(x, y, z + shift(s, y)) for x, y in pr]))
            for i in range(len(rings) - 1):
                za, zb = ZS[i], ZS[i + 1]
                for k in range(len(rings[0]) - 1):
                    b.face([rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]], 'hull_black',
                           [(za / 4, k * .03), (za / 4, (k + 1) * .03), (zb / 4, (k + 1) * .03), (zb / 4, k * .03)])
                b.face([rings[i][-1], rings[i][0], rings[i + 1][0], rings[i + 1][-1]], 'hull_black')
            for ring in (rings[0], rings[-1]): b.face(ring, 'hull_black')
    return b.finish()


def keel_line():
    """Centreline profile (z, y) of the outer skin: top of the sternpost at the tuck -> heel -> keel -> forefoot -> stem head."""
    pts = []
    for y in [YT, -.5, -1.5, -keel_vis(-1) + .2]:
        pts.append((Z0 + shift(-1, y), y))
    for z in stations():
        s = sAt(z)
        if s < -.97: continue
        if s > .995: break
        y = -keel_vis(s)
        pts.append((z + shift(s, y), y))
    for y in [-keel_vis(1), -.25, .3, 1.0, 1.8, 2.4, 2.86]:
        pts.append((Z1 + shift(1, y), y))
    return pts


def build_keel():
    """Keel, sternpost and stem in one piece; the knee of the head with a small billet head, cheeks and trailboards."""
    b = Builder('keel')
    pts = keel_line()
    rings = []
    for i, (z, y) in enumerate(pts):
        za, ya = pts[max(0, i - 1)]; zc, yc = pts[min(len(pts) - 1, i + 1)]
        dz, dyy = zc - za, yc - ya; l = math.hypot(dz, dyy) or 1
        nz, ny = dyy / l, -dz / l                     # outward normal in (z, y)
        out = .24 if ny < -.7 else .16                 # the keel stands deeper than the stem and post
        hw = .12 if y < 2.0 else .1
        rings.append(b.verts([(-hw, y - ny * .05, z - nz * .05), (hw, y - ny * .05, z - nz * .05),
                              (hw * .85, y + ny * out, z + nz * out), (-hw * .85, y + ny * out, z + nz * out)]))
    for i in range(len(rings) - 1):
        for k in range(4):
            k2 = (k + 1) % 4
            b.face([rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]], 'wood')
    b.face(rings[0], 'wood'); b.face(rings[-1][::-1], 'wood')
    # knee of the head: from the stem at the waterline up and forward under the bowsprit, ending in the billet
    def zs(y): return Z1 + shift(1, y) + .16
    # (a light curved knee, its fore edge a smooth arc ending in the billet under the bowsprit)
    fr = [(.25, 0), (.8, .1), (1.3, .2), (1.8, .32), (2.15, .42), (2.38, .48), (2.5, .5)]
    knee = [(zs(y) + f, y) for y, f in fr] + [(zs(2.56) + .36, 2.58), (zs(2.6) + .05, 2.6), (zs(1.9), 1.9), (zs(1.0), 1.0)]
    prism(b, knee, -.07, .07, 'wood')
    # billet head: a small scroll turned at the top of the knee, its volute on each side
    by, bz = 2.47, zs(2.47) + .52
    cyl(b, (-.085, by, bz), (.085, by, bz), .085, .085, 'gilt', 12)
    for side in (-1, 1):
        cyl(b, (side * .085, by, bz), (side * .1, by, bz), .06, .03, 'gilt', 10)
    # trailboards: a thin board each side of the knee with a carved ochre vine moulding
    for side in (-1, 1):
        tb = [(zs(1.05) + .1, 1.05), (zs(2.3) + .42, 2.3), (zs(2.4) + .4, 2.42), (zs(1.25) + .02, 1.28)]
        prism(b, tb, side * .07, side * .095, 'hull_black')
        tube(b, [(side * .1, 1.22, zs(1.22) + .1), (side * .1, 1.75, zs(1.75) + .26), (side * .1, 2.3, zs(2.3) + .4)], .016, 'gilt', 6)
        # cheek of the head: a moulded rail from the knee round onto the bow, hugging the planking
        pts = [(side * .075, 2.02, zs(2.02) + .36), (side * .12, 2.05, zs(2.05) + .1)]
        for zz in (Z1 - .25, Z1 - .55, Z1 - .9):
            ss = sAt(zz); yy = 2.08 + .12 * (Z1 - zz)
            pts.append((side * (x_at(dense_half(zz), yy) + .04), yy, zz + shift(ss, yy)))
        tube(b, pts, .045, 'hull_black', 6)
    # gammoning: turns of rope lashing the bowsprit down to the knee
    gz = zs(2.6) + .14; d = norm(sub(J['BOWSPRIT'][1], J['BOWSPRIT'][0]))
    for k in range(4):
        z = gz + k * .06
        ybs = J['BOWSPRIT'][0][1] + (z - J['BOWSPRIT'][0][2]) * d[1] / d[2]
        obox(b, (0, (ybs + 2.55) / 2, z), (.26, ybs - 2.55 + .2, .035), 'dark', (1, 0, 0), (0, .96, -.27), (0, .27, .96))
    return b.finish(sharp=30)


def rudder_hinge(y):
    """Aft face of the sternpost (the rudder's hinge line) at height y; straight, raked like the transom."""
    return Z0 + (STERN_PIV - y) * STERN_RAKE - .16


def build_rudder():
    b = Builder('rudder')
    yb = -keel(-1) + .02; yh = topYz(Z0) + .5
    prof = [(rudder_hinge(yb), yb), (rudder_hinge(yb) - .95, yb + .05), (rudder_hinge(-.6) - .78, -.6),
            (rudder_hinge(YT) - .6, YT), (rudder_hinge(.9) - .3, .9), (rudder_hinge(1.4) - .24, 1.4),
            (rudder_hinge(yh) - .24, yh), (rudder_hinge(yh), yh)]
    prism(b, prof, -.08, .08, 'wood')
    for y in (-2.2, -1.2, -.2, .7):       # pintles and gudgeons
        z = rudder_hinge(y)
        obox(b, (0, y, z - .1), (.2, .07, .5), 'iron', (1, 0, 0), (0, .96, -.29), (0, .29, .96))
    obox(b, (0, yh - .12, rudder_hinge(yh) - .12), (.22, .26, .3), 'wood', (1, 0, 0), (0, .96, -.29), (0, .29, .96))
    return b.finish(sharp=30)


def build_tiller():
    b = Builder('tiller')
    yh = topYz(Z0) + .5 - .14
    head = (0, yh, rudder_hinge(yh) - .12)
    zt = -7.5
    mid = (0, yh + .02, Z0 + .3)
    end = (0, deckZ(zt) + .92, zt)
    cyl(b, head, mid, .065, .06, 'wood', 8)
    lathe(b, mid, end, [(0, .06), (.7, .048), (.9, .04), (1, .035)], 'wood', 8)
    box(b, head, (.16, .16, .16), 'iron')
    return b.finish()


def build_stern():
    """Taffrail with a little carving, the transom's mouldings and two small cabin lights, the inner face of the transom."""
    b = Builder('stern')
    s = -1.0; ty = topYz(Z0); w = halfW(s)
    def zt(y): return Z0 + shift(s, y)                  # the transom face
    ux, uy, uz = raked(-math.atan(STERN_RAKE))          # transom plane axes (leaning aft going up)
    uy = (0, math.cos(math.atan(STERN_RAKE)), -math.sin(math.atan(STERN_RAKE)))
    uz = (0, math.sin(math.atan(STERN_RAKE)), math.cos(math.atan(STERN_RAKE)))
    # taffrail: a low board on the rail across the stern, its top a gentle arch
    n = 13
    top = [(w * (2 * k / (n - 1) - 1), ty + .1 + .14 * (1 - (2 * k / (n - 1) - 1) ** 2)) for k in range(n)]
    fr, bk = [], []
    for x, y in top:                     # a swept board: front and back faces, top and bottom edges
        fr.append(b.verts([(x, ty + .02, zt(ty) - .06), (x, y, zt(y) - .06)]))
        bk.append(b.verts([(x, ty + .02, zt(ty) + .04), (x, y, zt(y) + .04)]))
    for i in range(n - 1):
        b.face([fr[i][0], fr[i + 1][0], fr[i + 1][1], fr[i][1]], 'hull_side',
               [(top[i][0] / 4, (ty + .02) / SV), (top[i + 1][0] / 4, (ty + .02) / SV), (top[i + 1][0] / 4, top[i + 1][1] / SV), (top[i][0] / 4, top[i][1] / SV)])
        b.face([bk[i][1], bk[i + 1][1], bk[i + 1][0], bk[i][0]], 'hull_inner')
        b.face([fr[i][1], fr[i + 1][1], bk[i + 1][1], bk[i][1]], 'hull_black')
        b.face([bk[i][0], bk[i + 1][0], fr[i + 1][0], fr[i][0]], 'hull_black')
    for i in (0, n - 1): b.face([fr[i][0], fr[i][1], bk[i][1], bk[i][0]], 'hull_black')
    tube(b, [(x, y + .015, zt(y) - .01) for x, y in top], .05, 'hull_black', 6)
    # carving: a small shell in the middle of the taffrail and a scroll each side of it (worn ochre gilt)
    yc_ = ty + .15
    lathe(b, (0, yc_, zt(yc_) - .06), (0, yc_, zt(yc_) - .13), [(0, .14), (.5, .12), (1, .02)], 'gilt', 10)
    for side in (-1, 1):
        pts = [(side * (.2 + w * .5 * t), ty + .1 + .08 * math.sin(math.pi * t) + .03, 0) for t in (0, .25, .5, .75, 1)]
        tube(b, [(x, y, zt(y) - .08) for x, y, _ in pts], .025, 'gilt', 6)
        # quarter pieces: plain upright mouldings at the transom's corners
        y0, y1 = YT + .25, ty
        tube(b, [(side * pinch(s, Z0, w * .99, y0) * 1.0, y0, zt(y0) - .03), (side * w * 1.0, (y0 + y1) / 2, zt((y0 + y1) / 2) - .03),
                 (side * (w + .02), y1, zt(y1) - .03)], .05, 'hull_black', 6)
    # transom mouldings: a black band at the tuck (wing transom) and one under the taffrail
    for y in (YT + .12, ty - .25):
        xh = pinch(s, Z0, w, y) * .98
        obox(b, (0, y, zt(y) - .03), (2 * xh, .1, .07), 'hull_black', ux, uy, uz)
    # two small cabin lights under the quarterdeck
    for side in (-1, 1):
        y = 1.55; x = side * .72
        obox(b, (x, y, zt(y) - .025), (.6, .5, .06), 'wood', ux, uy, uz)
        obox(b, (x, y, zt(y) - .05), (.46, .36, .04), 'glass', ux, uy, uz)
        for dx in (-.08, .08):
            obox(b, (x + dx, y, zt(y) - .075), (.025, .36, .02), 'wood', ux, uy, uz)
        obox(b, (x, y, zt(y) - .075), (.46, .025, .02), 'wood', ux, uy, uz)
        obox(b, (x, y + .3, zt(y + .3) - .05), (.7, .07, .1), 'hull_black', ux, uy, uz)   # little hood moulding
    # inner face of the transom above the quarterdeck (painted red like the bulwarks), slightly inboard
    dy = ty - DECK_DROP; wi = w - .14
    yc = (dy + ty) / 2
    obox(b, (0, yc, zt(yc) + .09), (2 * wi, ty - dy, .06), 'hull_inner', ux, uy, uz)
    return b.finish(sharp=30)


# ---------------------------------------------------------------- guns
def build_guns(parent):
    guns = []
    for side, tag in ((1, 'S'), (-1, 'P')):
        for gi, z in enumerate(GUN_Z):
            s = sAt(z); w = halfW(s); bx = w + .35; y = topYz(z) - .2        # ship.ts: bx, topY - .2
            o = (side * bx, y, z)
            b = Builder(f'gun_{tag}{gi + 1}')
            def X(lx, ly=0., lz=0.): return (o[0] + side * lx, o[1] + ly, o[2] + lz)
            # a 4-pounder of about 6.5 ft: muzzle at +.85 (the game's muzzle point), breech at -1.17
            lathe(b, X(-1.17), X(.85), [(0, .0), (.0, .11), (.03, .145), (.1, .15), (.32, .135), (.33, .145), (.36, .13),
                                       (.86, .1), (.93, .115), (.97, .118), (1, .095)], 'iron', 14)
            lathe(b, X(-1.3), X(-1.17), [(0, .0), (.05, .045), (.5, .06), (.9, .035), (1, .035)], 'iron', 10)  # cascabel
            cyl(b, X(-.42, 0, -.2), X(-.42, 0, .2), .042, .042, 'iron', 8)                                    # trunnions
            dyl = deckZ(z) - y            # deck relative to the barrel axis
            for zz in (-.16, .16):        # cheeks, stepped
                pts = [(-1.4, dyl + .1), (-.46, dyl + .1), (-.46, -.05), (-.66, -.05), (-.76, -.1), (-1.0, -.1), (-1.08, -.16), (-1.4, -.18)]
                b2 = [X(lx, ly, zz - .05) for lx, ly in pts] + [X(lx, ly, zz + .05) for lx, ly in pts]
                vs = b.verts(b2); n = len(pts)
                b.face(vs[:n], 'wood'); b.face(vs[n:][::-1], 'wood')
                for i in range(n):
                    j = (i + 1) % n
                    b.face([vs[i], vs[j], vs[n + j], vs[n + i]], 'wood')
            for lx in (-1.28, -.58):
                cyl(b, X(lx, dyl + .12, -.27), X(lx, dyl + .12, .27), .045, .045, 'wood', 6)
                for zz in (-.25, .25):
                    cyl(b, X(lx, dyl + .12, zz - .04), X(lx, dyl + .12, zz + .04), .12, .12, 'wood', 12)
            box(b, X(-1.0, dyl + .17, 0), (.42, .1, .26), 'wood')       # quoin bed
            for zz in (-.16, .16):                                        # cap squares over the trunnions
                box(b, X(-.42, .05, zz), (.14, .03, .1), 'iron')
            ob = b.finish(origin=o, parent=parent)
            empty(f'muzzle_{tag}{gi + 1}', (side * (bx + .85), y, z), ob, .15)
            guns.append(ob)
    return guns


# ---------------------------------------------------------------- deck fittings
def mast_deck_z(axis):
    # where a raked mast passes through the deck (iterate: deck height depends on z)
    y = 1.0
    for _ in range(6): y = deckZ(axis(y)[2])
    return y, axis(y)[2]


def build_deck_fittings():
    b = Builder('deck_fittings')
    cab = J['cabin']           # [x, y, z, width, height, length] of the game's placeholder cabin
    # low cabin trunk with a skylight on the quarterdeck (the tiller sweeps over it)
    cz, cw = -6.9, 2.0; cl = 2.6
    base = deckZ(cz) - .05; top = base + .42
    box(b, (0, (base + top) / 2, cz), (cw, top - base, cl), 'hull_inner')
    box(b, (0, top + .03, cz), (cw + .12, .06, cl + .12), 'wood')
    for side in (-1, 1):
        for z in (cz - .6, cz + .6):
            box(b, (side * (cw / 2 + .005), (base + top) / 2 + .03, z), (.02, .16, .36), 'glass')
    sk = (0, top + .16, cz + .55)
    box(b, sk, (.9, .22, .9), 'wood')                                     # skylight, its two sloping lids
    for side in (-1, 1):
        a = -.35 * side
        obox(b, (side * .22, top + .3, cz + .55), (.46, .03, .84), 'glass', (math.cos(a), math.sin(a), 0), (-math.sin(a), math.cos(a), 0), (0, 0, 1))
    zc = cz + cl / 2 + .45                                               # companion
    box(b, (0, deckZ(zc) + .3, zc), (.8, .6, .7), 'wood')
    box(b, (0, deckZ(zc) + .62, zc), (.86, .05, .76), 'wood')
    box(b, (0, deckZ(zc) + .28, zc + .355), (.5, .44, .02), 'dark')
    # breastwork at the break of the quarterdeck: a low rail with turned stanchions, a gap and two steps in the middle
    zb = QD['z1'] - .45; yq = deckZ(zb); wq = halfW(sAt(zb)) - .16
    for side in (-1, 1):
        box(b, (side * (wq + .5) / 2, yq + .62, zb), (wq - .5, .07, .1), 'wood')
        for k in range(5):
            x = side * (.5 + (wq - .55) * k / 4)
            cyl(b, (x, yq, zb), (x, yq + .6, zb), .035, .03, 'wood', 6)
    yw = deckZ(QD['z1'] + .4)
    for k, (dz, hy) in enumerate([(.55, yw + .17), (.25, yw + .34)]):
        box(b, (0, hy - .03, QD['z1'] + dz - .05), (.9, .06, .28), 'wood')
        for x in (-.48, .48):
            box(b, (x, (hy + yw) / 2, QD['z1'] + dz - .05), (.06, hy - yw, .3), 'wood')
    # hatches with gratings: main hatch (under the boat) and fore hatch
    for hz, hw, hl in ((1.25, 1.3, 1.4), (6.7, .9, .9)):
        hy = deckZ(hz)
        box(b, (0, hy + .14, hz), (hw + .2, .28, hl + .2), 'wood')
        box(b, (0, hy + .285, hz), (hw, .02, hl), 'dark')
        for i in range(int(hl / .22) + 1):
            box(b, (0, hy + .3, hz - hl / 2 + .05 + i * .22), (hw, .03, .05), 'wood')
        for i in range(int(hw / .22) + 1):
            box(b, (-hw / 2 + .05 + i * .22, hy + .3, hz), (.05, .03, hl), 'wood')
    # the boat, on chocks over the main hatch
    build_boat(b, (0, deckZ(3.4) + .86, 3.4))
    for z in (2.2, 4.6):
        box(b, (0, deckZ(z) + .17, z), (1.3, .34, .16), 'wood')
    # pumps abaft the mainmast
    for x in (-.32, .32):
        pz = -1.5; py = deckZ(pz)
        cyl(b, (x, py, pz), (x, py + .9, pz), .1, .09, 'wood', 10)
        box(b, (x, py + .72, pz + .14), (.06, .06, .3), 'wood')
        cyl(b, (x, py + .95, pz - .05), (x, py + 1.05, pz + .55), .022, .022, 'iron', 6)   # brake
    # galley chimney (the caboose below)
    cz2 = 5.85; cy2 = deckZ(cz2)
    box(b, (0, cy2 + .08, cz2), (.4, .16, .4), 'wood')
    cyl(b, (0, cy2 + .1, cz2), (0, cy2 + .75, cz2), .1, .09, 'iron', 8)
    # windlass forward, between carrick bitts, with a pawl bitt; bitts for the bowsprit heel
    wz = 9.25; wy = deckZ(wz); ww = halfW(sAt(wz)) - .2
    cyl(b, (-ww, wy + .4, wz), (ww, wy + .4, wz), .19, .19, 'wood', 8)
    for x in (-ww, ww):
        cyl(b, (x, wy + .4, wz), (x * 1.04, wy + .4, wz), .21, .21, 'iron', 8)
        box(b, (x * 1.06, wy + .35, wz), (.14, .7, .5), 'wood')
    box(b, (0, wy + .45, wz + .12), (.18, .9, .2), 'wood')                         # pawl bitt
    for i in range(6):                                                               # windlass bars' holes, dark
        a = i * math.pi / 3
        for x in (-ww * .6, ww * .6):
            box(b, (x, wy + .4 + .19 * math.sin(a), wz + .19 * math.cos(a)), (.06, .05, .05), 'dark')
    bz = J['BOWSPRIT'][0][2] - .15; by = deckZ(bz)
    for x in (-.28, .28):
        box(b, (x, (by + 2.6) / 2, bz), (.2, 2.6 - by, .22), 'wood')
    box(b, (0, 1.95, bz), (.76, .14, .2), 'wood')
    # hawse holes
    for side in (-1, 1):
        hz = Z1 - .85; s = sAt(hz); hy = 1.95
        x = x_at(dense_half(hz), hy)
        cyl(b, (side * (x - .05), hy, hz + shift(s, hy)), (side * (x + .03), hy, hz + shift(s, hy)), .1, .1, 'dark', 10)
        cyl(b, (side * (x + .0), hy, hz + shift(s, hy)), (side * (x + .05), hy, hz + shift(s, hy)), .15, .15, 'hull_black', 10)
    # mast coats and pin rails at both masts
    for axis, rake, rr in ((fore_axis, FRAKE, .23), (main_axis, MRAKE, .25)):
        my, mz = mast_deck_z(axis)
        ux, uy, uz = raked(rake)
        cyl(b, axis(my - .02), axis(my + .28), rr + .2, rr + .05, 'wood', 12)
        pz = mz - .75 if axis is fore_axis else mz + .7
        box(b, (0, deckZ(pz) + .75, pz), (1.7, .09, .13), 'wood')
        for x in (-.7, .7):
            box(b, (x, deckZ(pz) + .38, pz), (.12, .76, .12), 'wood')
        for x in (-.5, -.25, 0, .25, .5):
            cyl(b, (x, deckZ(pz) + .66, pz), (x, deckZ(pz) + 1.0, pz), .022, .022, 'dark', 6)
    # channels with deadeyes and chainplates (fore: 2 shrouds a side, main: 3)
    for side in (-1, 1):
        for z0, z1, dz in CHANNELS:
            zc = (z0 + z1) / 2; s = sAt(zc); w = halfW(s); yy = topYz(zc) - .28
            box(b, (side * (w + .2), yy, zc), (.4, .07, z1 - z0), 'wood')
            for zz in dz:          # lower deadeyes: discs standing on the channel's edge, faces outboard
                # at x = halfW(z) + .34, y = topY(z) - .14 for each deadeye's own z (schooner.json CHAINS: the shrouds end here)
                x = side * (halfW(sAt(zz)) + .34); yd = topYz(zz) - .14
                cyl(b, (x - .035, yd, zz), (x + .035, yd, zz), .1, .1, 'dark', 10)
                cyl(b, (x, yd - .11, zz), (side * (halfW(sAt(zz)) + .07), topY0(sAt(zz)) - .78, zz), .018, .018, 'iron', 4)
    # swivels on their rail stocks
    for side in (-1, 1):
        for z in J['swivels']:
            s = sAt(z); w = halfW(s); t = min(.14, w * .45); ty = topYz(z); dy = ty - DECK_DROP
            x = side * (w - t - .07)
            box(b, (x, (dy + ty + .32) / 2, z), (.12, ty + .32 - dy, .12), 'wood')
            cyl(b, (x, ty + .3, z), (x, ty + .45, z), .025, .025, 'iron', 6)
            box(b, (x, ty + .47, z), (.06, .1, .2), 'iron')                       # the yoke
            o = (x, ty + .5, z)
            lathe(b, (o[0] - side * .38, o[1], o[2]), (o[0] + side * .52, o[1], o[2]),
                  [(0, 0), (0, .05), (.1, .065), (.4, .058), (.92, .045), (.97, .052), (1, .04)], 'iron', 8)
            cyl(b, (o[0] - side * .38, o[1], o[2]), (o[0] - side * .72, o[1] - .06, o[2]), .018, .015, 'iron', 6)  # tiller
    # anchors catted on the bow rail (no catheads in a vessel this size)
    for side in (-1, 1):
        az = Z1 - 2.0; s = sAt(az); w = halfW(s); ty = topYz(az)
        ring = (side * (w + .14), ty + .12, az + .35 + shift(s, ty))
        crown = (side * (w + .28), ty - 1.5, az - .15 + shift(s, ty - 1.5))
        cyl(b, ring, crown, .05, .06, 'iron', 6)
        d = norm(sub(crown, ring)); fz = (0, 0, 1)
        for sgn in (-1, 1):
            arm_end = add(crown, add(mul(fz, sgn * .55), mul(d, -.42)))
            cyl(b, crown, arm_end, .055, .04, 'iron', 6)
            box(b, arm_end, (.1, .22, .2), 'iron')
        lathe(b, add(ring, (-.75, .04, 0)), add(ring, (.75, .04, 0)), [(0, .035), (.45, .06), (.55, .06), (1, .035)], 'wood', 8)   # stock
    return b.finish(sharp=30)


def build_boat(b, c):
    """A 14 ft jolly boat: skin (outside and inside), gunwale, thwarts."""
    cx, cy, cz = c
    Lb, Bb, Db = 4.2, 1.35, .55
    n = 12
    outer, inner = [], []
    for i in range(n + 1):
        t = i / n; u = t * 2 - 1                            # -1 stern .. 1 bow
        hw = Bb / 2 * (1 - abs(u) ** 2.4 if u > 0 else 1 - .45 * u * u)
        hw = max(hw, .03)
        dep = Db * (1 - .25 * u * u)
        sheer = .08 * u * u
        z = cz + u * Lb / 2
        ring_o, ring_i = [], []
        for k in range(9):
            a = math.pi * k / 8                              # 0 port gunwale .. pi starboard gunwale
            x = -math.cos(a) * hw; y = cy + sheer - math.sin(a) * dep * (1 - .25 * (1 - math.sin(a)))
            ring_o.append((x, y, z))
            ring_i.append((x * .9, cy + sheer - (cy + sheer - y) * .88 + .0, z))
        outer.append(b.verts(ring_o)); inner.append(b.verts(ring_i))
    for i in range(n):
        for k in range(8):
            b.face([outer[i][k], outer[i][k + 1], outer[i + 1][k + 1], outer[i + 1][k]], 'hull_black' if k in (0, 7) else 'wood')
            b.face([inner[i][k + 1], inner[i][k], inner[i + 1][k], inner[i + 1][k + 1]], 'hull_inner')
        for k in (0, 8):
            b.face([outer[i][k], outer[i + 1][k], inner[i + 1][k], inner[i][k]], 'wood')
    for ring_o, ring_i in ((outer[0], inner[0]), (outer[-1], inner[-1])):
        for k in range(8):
            b.face([ring_o[k], ring_o[k + 1], ring_i[k + 1], ring_i[k]], 'wood')
    for t in (.3, .5, .72):                                   # thwarts
        u = t * 2 - 1; hw = Bb / 2 * (1 - abs(u) ** 2.4 if u > 0 else 1 - .45 * u * u) * .9
        box(b, (cx, cy - .12, cz + u * Lb / 2), (2 * hw, .05, .22), 'wood')


# ---------------------------------------------------------------- spars
def build_mast(name, axis, rake, head, top, tt, r0, rtop, spread, parent, origin_z):
    """Lower mast to `head` (cap), trestle and cross trees at `tt`, topmast before it from below tt to `top`."""
    b = Builder(name)
    ux, uy, uz = raked(rake)
    ydeck, _ = mast_deck_z(axis)
    a0, a1 = axis(ydeck - 1.2), axis(head)
    Lm = math.dist(a0, a1)
    f_tt = math.dist(a0, axis(tt)) / Lm
    lathe(b, a0, a1, [(0, r0), (.3, r0 * 1.02), (f_tt - .02, r0 * .84), (f_tt, r0 * .76), (1, r0 * .7)], 'spar', 12)
    # masthead: trestle trees, cross trees, bolsters, cap
    c_tt = axis(tt)
    for x in (-.17, .17):
        obox(b, add(c_tt, mul(ux, x)), (.1, .14, 1.15), 'spar', ux, uy, uz)
    for f in (-.32, .4):
        obox(b, add(add(c_tt, mul(uz, f)), mul(uy, .1)), (2 * spread, .08, .1), 'spar', ux, uy, uz)
    off = r0 * .7 + rtop + .02                      # topmast stands before the lower masthead
    cap_c = add(axis(head), mul(uz, off / 2))
    obox(b, add(cap_c, mul(uy, -.09)), (.46, .18, off + .5), 'spar', ux, uy, uz)
    t0 = add(add(c_tt, mul(uy, -.45)), mul(uz, off))
    yt_top = top
    t1 = add(axis(yt_top), mul(uz, off))
    lathe(b, t0, t1, [(0, rtop * .95), (.04, rtop), (.75, rtop * .7), (.76, rtop * .62), (1, rtop * .45)], 'spar', 10)
    obox(b, add(t0, mul(uy, .3)), (.06, .06, rtop * 2.4), 'iron', ux, uy, uz)   # fid
    cyl(b, t1, add(t1, mul(uy, .1)), rtop * .9, rtop * .9, 'spar', 10)           # truck
    # mast hoops do not show from the game's distance; hounds cleats under the trestle trees
    for x in (-1, 1):
        obox(b, add(add(c_tt, mul(uy, -.35)), mul(ux, x * r0 * .78)), (.06, .5, .22), 'spar', ux, uy, uz)
    return b.finish(origin=(0, 0, origin_z), parent=parent), off


def spar_between(b, a, c, r0, rmid, r1, mat='spar', seg=10):
    lathe(b, a, c, [(0, r0), (.08, (r0 + rmid) / 2), (.5, rmid), (.92, (rmid + r1) / 2), (1, r1)], mat, seg)


def jaws(b, at, d, r, mat='spar'):
    """Boom or gaff jaws hugging the mast, opening forward. d: unit direction of the spar (aft)."""
    for x in (-1, 1):
        c = add(at, (x * (r + .04), 0, 0))
        dd = norm((0, d[1], d[2]))
        cyl(b, add(c, mul(dd, .3)), add(c, mul(dd, -(2 * r + .06))), .06, .045, mat, 6)


CHANNELS = []


def build_spars(root):
    out = {}
    # ---- masts
    fore, foff = build_mast('foremast', fore_axis, FRAKE, J['FORE_HEAD'], J['FORE_TOP'], J['FORE_HEAD'] - 1.6, .22, .13, 1.0, root, FORE_Z)
    main, moff = build_mast('mainmast', main_axis, MRAKE, J['MAIN_HEAD'], J['MAIN_TOP'], J['MAIN_HEAD'] - 1.6, .24, .135, 1.15, root, MAST_Z)
    out['foremast'], out['mainmast'] = fore, main
    # ---- bowsprit with its cap and the jib-boom on top of it
    b = Builder('bowsprit')
    p0, p1 = J['BOWSPRIT']; q0, q1 = J['JIBBOOM']
    spar_between(b, tuple(p0), tuple(p1), .21, .2, .13)
    d = norm(sub(p1, p0)); nup = norm(cross((1, 0, 0), d))
    if nup[1] < 0: nup = mul(nup, -1)
    obox(b, add(tuple(p1), mul(d, -.05)), (.34, .62, .2), 'spar', (1, 0, 0), add(mul(nup, 1), (0, 0, 0)), d)   # cap
    cyl(b, add(tuple(p1), mul(d, -.5)), add(tuple(p1), mul(d, -.3)), .145, .145, 'iron', 10)                     # iron band
    lift = .13 + .085 + .01
    jb0, jb1 = add(tuple(q0), mul(nup, lift)), add(tuple(q1), mul(nup, lift))
    spar_between(b, jb0, jb1, .1, .095, .06)
    cyl(b, add(jb0, mul(norm(sub(jb1, jb0)), .5)), add(jb0, mul(norm(sub(jb1, jb0)), .62)), .11, .11, 'iron', 8)  # heel band
    out['bowsprit'] = b.finish(origin=tuple(p0), parent=root)
    out['jibboom_line'] = (jb0, jb1)
    # ---- pivots (the game's: on the waterline at the mast's z)
    main_pivot = empty('main_pivot', (0, 0, MAST_Z), root, .6)
    fore_pivot = empty('fore_pivot', (0, 0, FORE_Z), root, .6)
    top_pivot = empty('top_pivot', (0, 0, FORE_Z), root, .6)
    # ---- main boom and gaff
    rm = .24
    for name, axis, rake, B_, Gf, piv, rb, rg in (('', main_axis, MRAKE, J['MAIN_BOOM'], J['MAIN_GAFF'], main_pivot, .15, .12),
                                                 ('fore_', fore_axis, FRAKE, J['FORE_BOOM'], J['FORE_GAFF'], fore_pivot, .11, .1)):
        rmast = .21 if name else .23
        o = axis(B_['y']); a = add(o, (0, 0, -rmast - .02)); e = (0, B_['y'], B_['z1'])
        b = Builder(name + 'boom')
        spar_between(b, a, e, rb * .9, rb, rb * .8)
        jaws(b, a, norm(sub(e, a)), rmast)
        if not name:
            cyl(b, add(e, (0, 0, .55)), add(e, (0, 0, .4)), rb * .95, rb * .95, 'iron', 8)          # sheave band
        out[name + 'boom'] = b.finish(origin=o, parent=piv)
        o = axis(Gf['y0']); a = add(o, (0, 0, -rmast - .02)); e = (0, Gf['y1'], Gf['z1'])
        b = Builder(name + 'gaff')
        spar_between(b, a, e, rg, rg * .95, rg * .65)
        jaws(b, a, norm(sub(e, a)), rmast)
        out[name + 'gaff'] = b.finish(origin=o, parent=piv)
    # ---- the fore yards (bare fore yard and the topsail yard), slung before the masthead / topmast
    b = Builder('yard_fore')
    ux, uy, uz = raked(FRAKE)
    yards = {}
    for q, r in zip(J['SQUARES'], (.135, .1)):
        y = q['y']
        on_top = y > J['FORE_HEAD'] - 1.6
        fwd = (foff + .13 + r + .03) if on_top and y > J['FORE_HEAD'] else (foff + .13 + r + .06)
        c = add(fore_axis(y), (0, 0, fwd))
        hw = q['hw']
        lathe(b, (-hw, y, c[2]), (hw, y, c[2]), [(0, r * .5), (.06, r * .6), (.5, r), (.94, r * .6), (1, r * .5)], 'spar', 10)
        for x in (-hw + .25, hw - .25):                     # yardarm cleats
            box(b, (x, y + r * .5, c[2]), (.06, .05, .08), 'spar')
        box(b, (0, y, c[2] - r - .03), (.3, .08, .1), 'iron')  # truss / parrel at the mast
        yards[q['name']] = c
    out['yard_fore'] = b.finish(origin=fore_axis(J['SQUARES'][0]['y']), parent=top_pivot)
    out['yards'] = yards
    mt = J['MAIN_TOP']
    out['flag'] = add(main_axis(J['flagY']), (0, 0, moff))
    empty('flag_mast_head', out['flag'], root, .3)
    return out


def set_channels():
    """Channel spans (z0, z1) and deadeye z's: abeam and abaft each mast, between the gun ports and clear of the step."""
    fy, fz = mast_deck_z(fore_axis); my, mz = mast_deck_z(main_axis)
    CHANNELS[:] = [(fz - 1.85, fz + .2, [fz - .05, fz - .8, fz - 1.55]),
                   (mz - 1.25, mz + .75, [mz + .5, mz - .25, mz - 1.0])]
    ch = J.get('CHAINS')
    if ch:                 # the JSON's deadeye z's (rig and model share them); the channel spans carry them
        CHANNELS[:] = [(min(ch[k]) - .3, max(ch[k]) + .25, sorted(ch[k], reverse=True)) for k in ('fore', 'main')]


def main():
    global SIDE_TEX, SV, BANDS
    out_glb = os.path.join(ROOT, 'public', 'models', 'schooner.glb')
    out_blend = os.path.join(ROOT, 'models', 'schooner.blend')
    if os.environ.get('SCHOONER_OUT'):        # test builds go to a scratch folder
        out_glb = os.path.join(os.environ['SCHOONER_OUT'], 'schooner.glb')
        out_blend = os.path.join(os.environ['SCHOONER_OUT'], 'schooner.blend')
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    os.makedirs(os.path.dirname(out_blend), exist_ok=True)
    # textures: the sloop's planks, deck and tallow (textures.py, read-only), and the 1760 painter's schooner side if
    # tools/blender/textures_1760.py has build_schooner(tex_dir). They need Pillow: run them in this interpreter if it has
    # it, otherwise in the system python3.
    os.makedirs(TEX, exist_ok=True)
    try:
        import PIL  # noqa: F401
        py = sys.executable
    except ImportError:
        py = 'python3'
    code = ('import sys; sys.path.insert(0, %r); import textures; textures.build(%r)\n'
            'try:\n import textures_1760\nexcept ImportError:\n textures_1760 = None\n'
            'if textures_1760 is not None and hasattr(textures_1760, "build_schooner"): textures_1760.build_schooner(%r)\n') % (HERE, TEX, TEX)
    r = subprocess.run([py, '-c', code], capture_output=True, text=True)
    if r.returncode: print('texture build:', r.stderr[-800:])
    if os.path.exists(os.path.join(TEX, 'schooner_side.png')) and os.path.exists(os.path.join(HERE, 'textures_1760.py')):
        SIDE_TEX, SV, BANDS = 'schooner_side', 4, (.26, -.6)
    print('hull_side texture:', SIDE_TEX or 'hull_albedo (game-tinted)', ' v = y /', SV)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_materials()
    set_channels()
    root = empty('schooner', (0, 0, 0), None, 1)
    for ob in [build_hull(), build_wales(), build_keel(), build_rudder(), build_tiller(), build_stern(), build_deck_fittings()]:
        ob.parent = root
    build_guns(root)
    sp = build_spars(root)
    bpy.context.view_layer.update()

    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print(f'objects: {len(bpy.data.objects)}  triangles: {tris}')
    for o in sorted(bpy.data.objects, key=lambda o: o.name):
        w = o.matrix_world.translation
        gp = (-w.x, w.z, -w.y)
        n = sum(len(p.vertices) - 2 for p in o.data.polygons) if o.type == 'MESH' else 0
        print(f'  {o.name:16s} parent={o.parent.name if o.parent else "-":12s} origin(game)=({gp[0]:.2f}, {gp[1]:.2f}, {gp[2]:.2f}) tris={n}')
    print('yards (game):', {k: tuple(round(c, 2) for c in v) for k, v in sp['yards'].items()})
    print('jib-boom line (game):', [tuple(round(c, 2) for c in p) for p in sp['jibboom_line']])
    print('channels:', [(round(a, 2), round(c, 2), [round(z, 2) for z in d]) for a, c, d in CHANNELS])

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=out_blend, compress=True)
    bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', export_yup=True, export_apply=True,
                              export_image_format='JPEG', export_image_quality=88, export_extras=False)
    print('wrote', out_glb, os.path.getsize(out_glb) // 1024, 'KB')
    print('wrote', out_blend, os.path.getsize(out_blend) // 1024, 'KB')


if __name__ == '__main__':
    main()
