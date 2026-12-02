"""Build the Bermuda sloop, or the sixteen-gun brigantine, procedurally in Blender and export it for the game.

Run (no Blender UI needed, uses the `bpy` package):
    python tools/blender/build_sloop.py            # writes public/models/sloop.glb + models/sloop.blend
    CLASS=brigantine python tools/blender/build_sloop.py   # public/models/brigantine.glb + models/brigantine.blend

The brigantine is the sloop's hull scaled (longer, wider, higher-sided, deeper), with two masts: square sails on the
fore (course, topsail and topgallant yards), a gaff main, and eight guns a side. Her numbers match src/game/hulls.ts.

Or inside Blender:  blender -b -P tools/blender/build_sloop.py

All geometry is written in GAME coordinates (Babylon: y up, bow +z, starboard +x, metres)
using the same hull formulas as src/game/ship.ts, then mapped to Blender (z up, bow -y)
by G(). Babylon's glTF loader maps it back, so the model lands exactly on the game's
hit boxes, gun positions and sail corners.
"""
import math
import os
import sys

import bpy  # noqa: I001  (bpy must load before bmesh)
import bmesh

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
import textures  # noqa: E402

# ---------------------------------------------------------------- game constants (ship.ts)
CLASS = os.environ.get('CLASS', 'sloop')
ST, Z0, Z1, BEAM = 48, -8.0, 9.4, 3.05
MAST_Z = 3.6
GUN_Z = [3.0, .4, -2.2, -4.8]
DECK_DROP = .72          # deck sits this far below the rail top (ship.ts DECK_DROP)
H = D = 1.0              # freeboard and draught, as multiples of the sloop's
FORE_Z = MAST_Z
if CLASS == 'brigantine':   # hulls.ts BRIGANTINE
    ST, Z0, Z1, BEAM, H, D, DECK_DROP = 64, -12.2, 13.4, 3.7, 1.12, 1.25, .78
    MAST_Z, FORE_Z = -2.0, 6.2
    GUN_Z = [9.4, 6.9, 4.4, 1.9, -.6, -3.1, -5.6, -8.1]
SEC = [(-1, 'top'), (-.99, .35), (-.93, -.3), (-.8, -.6), (-.55, -.86), (-.28, -.97), (0, -1),
       (.28, -.97), (.55, -.86), (.8, -.6), (.93, -.3), (.99, .35), (1, 'top')]


def halfW(s): return BEAM * (1 - s ** 2.1) if s > 0 else BEAM * (1 - .3 * s * s)
def topY(s): return H * (1.75 + .5 * s * s + .35 * max(s, 0) ** 3)
def keel(s): return D * (1.5 - .6 * s)
def sAt(z): return (z - Z0) / (Z1 - Z0) * 2 - 1
def deckY(s): return topY(s) - DECK_DROP
def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)


def G(p):
    """Game (x, y, z) -> Blender (X, Y, Z). Mirrors once; the glTF loader mirrors back."""
    x, y, z = p
    return (-x, -z, y)


# ---------------------------------------------------------------- materials
TEX = os.path.join(HERE, 'tex')


def image(name):
    path = os.path.join(TEX, name + '.png')
    img = bpy.data.images.load(path, check_existing=True)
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
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(tex)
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
    # The game re-tints hull_side / wale / hull_inner per ship; colours here are for Blender only.
    MATS['hull_side'] = material('hull_side', (.24, .15, .09), 'hull_albedo', 'hull_normal')
    MATS['hull_black'] = material('hull_black', (.07, .06, .05), 'hull_albedo', 'hull_normal', .6)
    MATS['hull_bottom'] = material('hull_bottom', (1, 1, 1), 'tallow_albedo', None, .9)
    MATS['hull_inner'] = material('hull_inner', (.5, .16, .1), 'hull_albedo', 'hull_normal')
    MATS['wale'] = material('wale', (.62, .44, .16), 'hull_albedo', 'hull_normal', .6)
    MATS['deck'] = material('deck', (1, 1, 1), 'deck_albedo', 'deck_normal')
    MATS['wood'] = material('wood', (1, 1, 1), 'wood_albedo', None, .7)
    MATS['spar'] = material('spar', (.75, .6, .42), 'wood_albedo', None, .7)
    MATS['iron'] = material('iron', (.06, .06, .07), None, None, .45, .6)
    MATS['dark'] = material('dark', (.03, .025, .02), None, None, .9)


# ---------------------------------------------------------------- mesh helpers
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

    def face(self, vs, mat, uvs=None):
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


def V(a): return tuple(a)
def add(a, b): return (a[0] + b[0], a[1] + b[1], a[2] + b[2])
def sub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def mul(a, k): return (a[0] * k, a[1] * k, a[2] * k)
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def norm(a):
    l = math.sqrt(sum(x * x for x in a)) or 1; return mul(a, 1 / l)


def frame(d):
    d = norm(d)
    up = (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0)
    u = norm(cross(d, up)); v = cross(u, d)
    return d, u, v


def lathe(b, axis_a, axis_b, prof, mat, seg=12, cap=True):
    """Surface of revolution: prof = [(t 0..1 along a->b, radius)]."""
    d, u, v = frame(sub(axis_b, axis_a))
    L = math.dist(axis_a, axis_b)
    rings = []
    for t, r in prof:
        c = add(axis_a, mul(d, t * L))
        rings.append(b.verts([add(c, add(mul(u, r * math.cos(a)), mul(v, r * math.sin(a))))
                              for a in [2 * math.pi * k / seg for k in range(seg)]]))
    acc = [0]
    for i in range(1, len(prof)):
        dr = prof[i][1] - prof[i - 1][1]; dt = (prof[i][0] - prof[i - 1][0]) * L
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


def box(b, center, size, mat, rot_y=0.0):
    cx, cy, cz = center; sx, sy, sz = (s / 2 for s in size)
    cs, sn = math.cos(rot_y), math.sin(rot_y)
    pts = []
    for x, y, z in [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]:
        px, pz = x * sx, z * sz
        pts.append((cx + px * cs + pz * sn, cy + y * sy, cz - px * sn + pz * cs))
    vs = b.verts(pts)
    for f in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (0, 4, 7, 3)]:
        b.face([vs[i] for i in f], mat)


def prism(b, profile_zy, x0, x1, mat):
    """Extrude a (z, y) polygon across x from x0 to x1."""
    a = b.verts([(x0, y, z) for z, y in profile_zy]); c = b.verts([(x1, y, z) for z, y in profile_zy])
    n = len(profile_zy)
    b.face(a[::-1], mat); b.face(c, mat)
    for i in range(n):
        j = (i + 1) % n
        b.face([a[i], a[j], c[j], c[i]], mat)


# ---------------------------------------------------------------- hull
def catmull(pts, sub=2):
    out = []
    for i in range(len(pts) - 1):
        p0 = pts[max(0, i - 1)]; p1 = pts[i]; p2 = pts[i + 1]; p3 = pts[min(len(pts) - 1, i + 2)]
        for k in range(sub):
            t = k / sub; t2, t3 = t * t, t * t * t
            out.append(tuple(.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2
                                   + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3) for j in range(2)))
    out.append(pts[-1])
    return out


BANDS = (.32, -.08)  # boot-top band edges: above .32 = topsides, below -.08 = tallow


def outer_section(s):
    """Outer skin, port rail top -> keel -> starboard rail top, as (x, y), with rows at the band edges."""
    w, ty, d = halfW(s), topY(s), keel(s)
    raw = [(fx * w, ty if fy == 'top' else (fy * ty if fy > 0 else fy * d)) for fx, fy in SEC]
    pts = catmull(raw, 2)
    # run aft to a sternpost: pinch the underwater body toward the centreline
    k = smooth(-.45, -1.0, s)
    if k > 0:
        pts = [(x * (1 - k * .82 * smooth(.1, -d, y)), y) for x, y in pts]
    out = [pts[0]]
    for a, c in zip(pts, pts[1:]):
        for yb in (BANDS if a[1] > c[1] else BANDS[::-1]):
            if (a[1] - yb) * (c[1] - yb) < 0:
                t = (yb - a[1]) / (c[1] - a[1]); out.append((a[0] + t * (c[0] - a[0]), yb))
        out.append(c)
    return out


def rake(s, y):
    """Forward rake of the stem above the waterline (and a little cut-away below)."""
    return .24 * smooth(.55, 1, s) ** 2 * y


def hull_loop(s):
    """Closed station loop: deck centre -> starboard deck edge -> inner bulwark -> rail cap ->
    outer skin (starboard top -> keel -> port top) -> rail cap -> inner bulwark -> port deck edge.
    Returns list of (x, y, part)."""
    w, ty = halfW(s), topY(s)
    dy = deckY(s)
    t = min(.16, w * .45)
    outer = outer_section(s)[::-1]  # starboard top first
    L = []
    camber = .07 * (w / BEAM)
    L.append((0, dy + camber, 'deck'))
    L.append((w - t, dy, 'deck'))
    L.append((w - t + .01, ty + .02, 'inner'))
    L.append((w - t, ty + .07, 'cap'))
    L.append((w + .03, ty + .07, 'cap'))
    L.append((w + .03, ty - .02, 'cap'))
    for x, y in outer[1:-1]: L.append((x, y, 'skin'))
    L.append((-w - .03, ty - .02, 'skin'))
    L.append((-w - .03, ty + .07, 'cap'))
    L.append((-w + t, ty + .07, 'cap'))
    L.append((-w + t - .01, ty + .02, 'inner'))
    L.append((-w + t, dy, 'deck'))
    return L


def build_hull():
    b = Builder('hull')
    rows = []
    for i in range(ST + 1):
        tt = i / ST; z = Z0 + tt * (Z1 - Z0); s = tt * 2 - 1
        loop = hull_loop(s)
        pts = [(x, y, z + rake(s, y)) for x, y, _ in loop]
        rows.append((b.verts(pts), loop, pts))
    n = len(rows[0][1])
    for i in range(ST):
        (va, la, pa), (vb, lb, pb) = rows[i], rows[i + 1]
        arc_a = arc_b = 0.0
        for k in range(n):
            k2 = (k + 1) % n
            seg_a = math.dist(pa[k], pa[k2]); seg_b = math.dist(pb[k], pb[k2])
            part_a, part_b = la[k][2], la[k2][2]
            part = part_a if part_a == part_b else ('cap' if 'cap' in (part_a, part_b) else
                                                    'inner' if 'inner' in (part_a, part_b) else part_a)
            if part == 'skin':
                ymid = (pa[k][1] + pa[k2][1]) / 2
                mat = 'hull_side' if ymid > BANDS[0] else 'hull_black' if ymid > BANDS[1] else 'hull_bottom'
            else:
                mat = {'deck': 'deck', 'inner': 'hull_inner', 'cap': 'wood'}[part]
            if part == 'deck':
                uvs = [(pa[k][2] / 4, pa[k][0] / 4), (pa[k2][2] / 4, pa[k2][0] / 4),
                       (pb[k2][2] / 4, pb[k2][0] / 4), (pb[k][2] / 4, pb[k][0] / 4)]
            else:
                # planks follow the sheer: v from height
                uvs = [(pa[k][2] / 4, pa[k][1] / 4), (pa[k2][2] / 4, pa[k2][1] / 4),
                       (pb[k2][2] / 4, pb[k2][1] / 4), (pb[k][2] / 4, pb[k][1] / 4)]
            b.face([va[k], va[k2], vb[k2], vb[k]], mat, uvs)
            arc_a += seg_a; arc_b += seg_b
    # transom: flat panel closing the stern (fan from its centre)
    v0, l0, p0 = rows[0]
    cy = sum(p[1] for p in p0) / n
    c = b.verts([(0, cy, p0[0][2])])[0]
    for k in range(n):
        k2 = (k + 1) % n
        part = l0[k][2]
        mat = 'deck' if part == 'deck' else 'wood' if part in ('cap', 'inner') else 'hull_side'
        ymid = (p0[k][1] + p0[k2][1]) / 2
        if part == 'skin' and ymid < BANDS[1]: mat = 'hull_bottom'
        elif part == 'skin' and ymid < BANDS[0]: mat = 'hull_black'
        b.face([v0[k2], v0[k], c], mat, [(p0[k2][0] / 4, p0[k2][1] / 4), (p0[k][0] / 4, p0[k][1] / 4), (0, cy / 4)])
    return b.finish(merge=.004)


def build_wales():
    """Two heavy wales and a rubbing strake per side, following the sheer."""
    b = Builder('wales')
    for side in (-1, 1):
        for (top, bot, out) in [(-.30, -.56, .075), (-.82, -.98, .05)]:
            prof = []
            for i in range(ST + 1):
                tt = i / ST; z = Z0 + tt * (Z1 - Z0); s = tt * 2 - 1
                if s > .93: break
                w, ty = halfW(s), topY(s)
                y1, y2 = ty + top, ty + bot
                # skin x at those heights is ~w for the upper body
                xs = w * (1 if y2 > .35 * ty else .985)
                prof.append([(side * (xs - .01), y1, z + rake(s, y1)), (side * (xs + out), y1 - .015, z + rake(s, y1)),
                             (side * (xs + out), y2 + .015, z + rake(s, y2)), (side * (xs - .01), y2, z + rake(s, y2))])
            rings = [b.verts(p) for p in prof]
            for i in range(len(rings) - 1):
                for k in range(3):
                    za, zb = prof[i][k][2], prof[i + 1][k][2]
                    b.face([rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]], 'wale',
                           [(za / 4, k * .03), (za / 4, (k + 1) * .03), (zb / 4, (k + 1) * .03), (zb / 4, k * .03)])
            for ring in (rings[0], rings[-1]): b.face(ring, 'wale')
    return b.finish()


def build_keel():
    b = Builder('keel')
    rows = []
    for i in range(ST + 1):
        tt = i / ST; z = Z0 + tt * (Z1 - Z0); s = tt * 2 - 1
        if s > .9: break
        d = keel(s)
        rows.append(b.verts([(-.12, -d + .05, z), (.12, -d + .05, z), (.12, -d - .22, z), (-.12, -d - .22, z)]))
    for i in range(len(rows) - 1):
        for k in range(4):
            k2 = (k + 1) % 4
            b.face([rows[i][k], rows[i][k2], rows[i + 1][k2], rows[i + 1][k]], 'wood')
    for r in (rows[0], rows[-1]): b.face(r, 'wood')
    # stem: follows the raked bow from the keel forefoot to the stem head
    s = 1.0; pts = []
    for y in [-keel(.9) - .22, -.6, 0, .8, 1.6, topY(1) + .35]:
        z = Z1 + rake(s, y) + (.0 if y > -.6 else -.35)
        pts.append((y, z))
    ra = [b.verts([(-.11, y, z - .05), (.11, y, z - .05), (.11, y, z + .22), (-.11, y, z + .22)]) for y, z in pts]
    for i in range(len(ra) - 1):
        for k in range(4):
            k2 = (k + 1) % 4
            b.face([ra[i][k], ra[i][k2], ra[i + 1][k2], ra[i + 1][k]], 'wood')
    for r in (ra[0], ra[-1]): b.face(r, 'wood')
    return b.finish(sharp=30)


def build_rudder():
    b = Builder('rudder')
    d = keel(-1)
    prism(b, [(Z0 - .05, -d - .1), (Z0 - .95, -d), (Z0 - .95, .1), (Z0 - .45, 1.6), (Z0 - .3, topY(-1) + .3),
              (Z0 - .05, topY(-1) + .3)], -.09, .09, 'wood')
    # pintles
    for y in (-1.2, -.2, .8):
        box(b, (0, y, Z0 - .06), (.24, .08, .18), 'iron')
    return b.finish(sharp=30)


def build_tiller():
    b = Builder('tiller')
    head = (0, topY(-1) + .2, Z0 - .17)
    cyl(b, head, (0, deckY(sAt(Z0 + 2.0)) + .95, Z0 + 2.0), .07, .045, 'wood', 8)
    return b.finish()


def build_deck_fittings():
    b = Builder('deck_fittings')
    # cabin trunk (matches the old procedural cabin: centre (0, 1.6, -4.6), 3 x .7 x 2.6)
    cz, w, L = (-9.0, 3.6, 3.4) if CLASS == 'brigantine' else (-4.6, 3.0, 2.6)
    base = deckY(sAt(cz)) - .05
    top = base + (.9 if CLASS == 'brigantine' else .785)
    box(b, (0, (base + top) / 2, cz), (w, top - base, L), 'wood')
    box(b, (0, top + .04, cz), (w + .14, .08, L + .14), 'deck')
    box(b, (0, top + .2, cz + .2), (.8, .24, .9), 'wood')          # skylight
    for x in (-.2, .2):
        box(b, (x, top + .33, cz + .2), (.32, .03, .8), 'dark')
    for side in (-1, 1):                                            # cabin windows
        for z in (cz - .6, cz + .6):
            box(b, (side * (w / 2 + .005), (base + top) / 2 + .05, z), (.02, .22, .4), 'dark')
    box(b, (0, top - .15, cz + L / 2 + .3), (.9, .55, .6), 'wood')  # companion
    box(b, (0, top - .1, cz + L / 2 + .61), (.6, .4, .02), 'dark')
    # main hatch with grating
    for hz in ([2.0, -5.2] if CLASS == 'brigantine' else [1.6]):
        hy = deckY(sAt(hz))
        box(b, (0, hy + .14, hz), (1.5, .28, 1.7), 'wood')
        box(b, (0, hy + .285, hz), (1.3, .02, 1.5), 'dark')
        for i in range(6):
            box(b, (0, hy + .3, hz - .62 + i * .25), (1.3, .03, .06), 'wood')
        for i in range(5):
            box(b, (-.52 + i * .26, hy + .3, hz), (.06, .03, 1.5), 'wood')
    # bitts and windlass forward, the bowsprit heel rests on them
    wz = 10.4 if CLASS == 'brigantine' else 7.1; wy = deckY(sAt(wz))
    for x in (-.5, .5):
        box(b, (x, wy + .5, wz), (.26, 1.1, .26), 'wood')
    cyl(b, (-1.25, wy + .45, wz - .25), (1.25, wy + .45, wz - .25), .19, .19, 'wood', 10)
    for x in (-1.25, 1.25):
        box(b, (x, wy + .3, wz - .25), (.14, .6, .5), 'wood')
    # mast partners and pin rail
    for mz in ([FORE_Z, MAST_Z] if CLASS == 'brigantine' else [MAST_Z]):
        my = deckY(sAt(mz))
        cyl(b, (0, my - .02, mz), (0, my + .25, mz), .56, .5, 'wood', 12)
        box(b, (0, my + .75, mz - .65), (1.8, .1, .14), 'wood')
        for x in (-.6, -.2, .2, .6):
            cyl(b, (x, my + .6, mz - .65), (x, my + 1.0, mz - .65), .025, .025, 'dark', 6)
    # channels for the shrouds (outboard ledges with deadeyes), between the gunports
    CH = ([(4.8, 6.5, [5.2, 6.1]), (-2.75, -.95, [-2.4, -1.4])] if CLASS == 'brigantine'
          else [(.7, 2.9, [1.2, 2.4]), (-3.6, -2.4, [-3.0])])
    for side in (-1, 1):
        for z0, z1, dz in CH:
            zc = (z0 + z1) / 2; s = sAt(zc); w = halfW(s); yy = topY(s) - .25
            box(b, (side * (w + .22), yy, zc), (.42, .08, z1 - z0), 'wood')
            for zz in dz:
                cyl(b, (side * (w + .35), yy + .04, zz), (side * (w + .35), yy + .2, zz), .09, .09, 'dark', 8)
                cyl(b, (side * (w + .35), yy - .02, zz), (side * (w + .1), yy - 1.1, zz), .02, .02, 'iron', 4)
    # gunport openings around each gun (dark lining seen through the bulwark)
    for side in (-1, 1):
        for z in GUN_Z:
            s = sAt(z); w = halfW(s); y = topY(s) - .2
            box(b, (side * (w + .01), y, z), (.05, .4, .44), 'dark')
            box(b, (side * (w - .15), y, z), (.05, .4, .44), 'dark')
    return b.finish(recalc=False, sharp=30)


def build_guns(parent):
    guns = []
    for side, tag in ((1, 'S'), (-1, 'P')):
        for gi, z in enumerate(GUN_Z):
            s = sAt(z); w = halfW(s); bx = w + .35; y = topY(s) - .2
            o = (side * bx, y, z)
            b = Builder(f'gun_{tag}{gi + 1}')
            # barrel along local +x outward; local x from -1.25 (breech) to +.85 (muzzle)
            def X(lx, ly=0., lz=0.): return (o[0] + side * lx, o[1] + ly, o[2] + lz)
            lathe(b, X(-1.25), X(.85), [(0, .0), (.0, .13), (.04, .18), (.1, .19), (.3, .17), (.31, .185), (.34, .165),
                                       (.85, .13), (.92, .145), (.97, .15), (1, .12)], 'iron', 14)
            lathe(b, X(-1.42), X(-1.25), [(0, .0), (.05, .06), (.5, .075), (.9, .04), (1, .04)], 'iron', 10)  # cascabel
            cyl(b, X(-.62, 0, -.24), X(-.62, 0, .24), .05, .05, 'iron', 8)  # trunnions
            # truck carriage: two cheeks, axletrees and four trucks, on the deck
            dyl = deckY(s) - y  # deck relative to barrel axis (negative)
            for zz in (-.2, .2):
                pts = [(-1.5, dyl + .12), (-.45, dyl + .12), (-.45, -.06), (-.75, -.06), (-.85, -.12), (-1.5, -.18)]
                b2 = [X(lx, ly, zz - .06) for lx, ly in pts] + [X(lx, ly, zz + .06) for lx, ly in pts]
                vs = b.verts(b2); n = len(pts)
                b.face(vs[:n], 'wood'); b.face(vs[n:][::-1], 'wood')
                for i in range(n):
                    j = (i + 1) % n
                    b.face([vs[i], vs[j], vs[n + j], vs[n + i]], 'wood')
            for lx in (-1.32, -.6):
                cyl(b, X(lx, dyl + .14, -.32), X(lx, dyl + .14, .32), .05, .05, 'wood', 6)
                for zz in (-.29, .29):
                    cyl(b, X(lx, dyl + .14, zz - .05), X(lx, dyl + .14, zz + .05), .14, .14, 'wood', 12)
            box(b, X(-1.1, dyl + .2, 0), (.5, .12, .3), 'wood')  # quoin bed
            ob = b.finish(origin=o, parent=parent)
            empty(f'muzzle_{tag}{gi + 1}', (side * (bx + .85), y, z), ob, .15)
            guns.append(ob)
    return guns


def build_spars_brigantine(root):
    F, M = FORE_Z, MAST_Z
    b = Builder('foremast')   # lower mast with its top, topmast and topgallant mast
    lathe(b, (0, .9, F), (0, 27.6, F), [(0, .3), (.45, .28), (.55, .24), (.56, .2), (.8, .16), (.81, .12), (1, .09)], 'spar', 12)
    box(b, (0, 15.3, F - .1), (2.6, .12, 2.0), 'spar')                       # the fore top
    for x in (-.25, .25): box(b, (x, 15.1, F), (.14, .16, 2.0), 'spar')
    for z in (-.5, .5): box(b, (0, 22.1, F + z), (2.0, .1, .12), 'spar')    # topmast crosstrees
    box(b, (0, 15.9, F + .25), (.5, .25, 1.0), 'spar')                       # cap
    fore = b.finish(origin=(0, 0, F), parent=root)
    b = Builder('mainmast')
    lathe(b, (0, .9, M), (0, 29.6, M), [(0, .31), (.5, .28), (.58, .24), (.59, .2), (.84, .15), (1, .1)], 'spar', 12)
    for x in (-.22, .22): box(b, (x, 17.2, M), (.12, .15, 1.6), 'spar')    # trestle trees
    for z in (-.45, .5): box(b, (0, 17.32, M + z), (2.6, .1, .12), 'spar')
    box(b, (0, 18.1, M + .2), (.46, .22, .95), 'spar')
    cyl(b, (0, 29.6, M), (0, 29.72, M), .16, .16, 'spar', 10)
    main = b.finish(origin=(0, 0, M), parent=root)
    b = Builder('bowsprit')
    cyl(b, (0, 2.9, 10.9), (0, 4.7, 24.4), .25, .11, 'spar', 10)
    cyl(b, (0, 4.55, 23.4), (0, 4.65, 24.0), .14, .14, 'dark', 10)
    bs = b.finish(origin=(0, 2.9, 10.9), parent=root)
    main_pivot = empty('main_pivot', (0, 0, M), root, .6)
    top_pivot = empty('top_pivot', (0, 0, F), root, .6)
    b = Builder('boom')
    lathe(b, (0, 4.9, M - .35), (0, 4.9, M - 13.6), [(0, .17), (.05, .19), (.7, .17), (1, .13)], 'spar', 10)
    box(b, (-.2, 4.9, M - .08), (.08, .3, .6), 'spar'); box(b, (.2, 4.9, M - .08), (.08, .3, .6), 'spar')
    b.finish(origin=(0, 4.9, M - 6.975), parent=main_pivot)
    b = Builder('gaff')
    cyl(b, (0, 15.8, M - .35), (0, 20.2, M - 10.2), .17, .11, 'spar', 10)
    box(b, (-.2, 15.75, M - .08), (.08, .28, .55), 'spar'); box(b, (.2, 15.75, M - .08), (.08, .28, .55), 'spar')
    b.finish(origin=(0, 18.0, M - 5.275), parent=main_pivot)
    for name, y, hw, r in (('yard_course', 13.6, 7.4, .17), ('yard_topsail', 20.6, 5.6, .13), ('yard_tgallant', 25.6, 3.6, .09)):
        b = Builder(name)
        lathe(b, (-hw, y, F + .5), (hw, y, F + .5), [(0, r * .5), (.08, r * .55), (.5, r), (.92, r * .55), (1, r * .5)], 'spar', 10)
        b.finish(origin=(0, y, F + .5), parent=top_pivot)
    empty('flag_mast_head', (0, 30.2, M), root, .3)
    return main, bs


def build_spars(root):
    if CLASS == 'brigantine':
        return build_spars_brigantine(root)
    # mast, with partners, trestle/cross trees and cap
    b = Builder('mast')
    lathe(b, (0, .9, MAST_Z), (0, 24.5, MAST_Z), [(0, .25), (.5, .23), (.82, .17), (.83, .2), (.86, .2), (.87, .15), (1, .11)], 'spar', 12)
    for x in (-.2, .2):
        box(b, (x, 20.05, MAST_Z), (.12, .14, 1.6), 'spar')
    for z in (-.4, .45):
        box(b, (0, 20.17, MAST_Z + z), (2.6, .1, .12), 'spar')
    box(b, (0, 23.75, MAST_Z + .2), (.42, .2, .9), 'spar')
    cyl(b, (0, 24.5, MAST_Z), (0, 24.62, MAST_Z), .16, .16, 'spar', 10)
    mast = b.finish(origin=(0, 0, MAST_Z), parent=root)

    b = Builder('bowsprit')
    cyl(b, (0, 2.3, 7.6), (0, 3.7, 17.5), .19, .09, 'spar', 10)
    cyl(b, (0, 3.6, 16.8), (0, 3.68, 17.35), .12, .12, 'dark', 10)  # iron cap band
    bs = b.finish(origin=(0, 2.3, 7.6), parent=root)

    main_pivot = empty('main_pivot', (0, 0, MAST_Z), root, .6)
    top_pivot = empty('top_pivot', (0, 0, MAST_Z), root, .6)
    P = MAST_Z

    b = Builder('boom')
    lathe(b, (0, 4.1, P - .3), (0, 4.1, P - 15.2), [(0, .15), (.05, .17), (.7, .15), (1, .12)], 'spar', 10)
    # jaws around the mast
    box(b, (-.18, 4.1, P - .05), (.08, .28, .55), 'spar'); box(b, (.18, 4.1, P - .05), (.08, .28, .55), 'spar')
    b.finish(origin=(0, 4.1, P - 7.75), parent=main_pivot)

    b = Builder('gaff')
    cyl(b, (0, 14.6, P - .3), (0, 18.6, P - 10.2), .15, .1, 'spar', 10)
    box(b, (-.18, 14.55, P - .05), (.08, .26, .5), 'spar'); box(b, (.18, 14.55, P - .05), (.08, .26, .5), 'spar')
    b.finish(origin=(0, 16.6, P - 5.25), parent=main_pivot)

    b = Builder('topsail_yard')
    lathe(b, (-5.4, 21.4, P + .45), (5.4, 21.4, P + .45), [(0, .07), (.08, .075), (.5, .13), (.92, .075), (1, .07)], 'spar', 10)
    b.finish(origin=(0, 21.4, P + .45), parent=top_pivot)

    empty('flag_mast_head', (0, 24.4, MAST_Z), root, .3)
    return mast, bs


def main():
    out_glb = os.path.join(ROOT, 'public', 'models', CLASS + '.glb')
    out_blend = os.path.join(ROOT, 'models', CLASS + '.blend')
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    os.makedirs(os.path.dirname(out_blend), exist_ok=True)
    textures.build(TEX)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_materials()
    root = empty(CLASS, (0, 0, 0), None, 1)
    for ob in [build_hull(), build_wales(), build_keel(), build_rudder(), build_tiller(), build_deck_fittings()]:
        ob.parent = root
    build_guns(root)
    build_spars(root)
    bpy.context.view_layer.update()

    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print(f'objects: {len(bpy.data.objects)}  triangles: {tris}')

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=out_blend, compress=True)
    bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', export_yup=True, export_apply=True,
                              export_image_format='JPEG', export_image_quality=88, export_extras=False)
    print('wrote', out_glb, os.path.getsize(out_glb) // 1024, 'KB')
    print('wrote', out_blend, os.path.getsize(out_blend) // 1024, 'KB')


if __name__ == '__main__':
    main()
