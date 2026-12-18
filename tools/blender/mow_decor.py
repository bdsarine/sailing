"""Carved and gilded work of the man-of-war (an English third rate of about 1660): the stern and the hull decoration.

Called by tools/blender/build_manofwar.py after the materials and the hull exist:

    import mow_decor
    parts = mow_decor.build(root, J)      # -> [stern, decor]

Two objects, parented to `root`, both multi-material, written in GAME coordinates (x starboard, y up, z bow; metres)
mapped to Blender by G(p) = (-x, -z, y) like build_sloop.py, so the glTF lands in game space:

  stern  the flat upper transom above stern.tuckY dressed as a Restoration stern: carved lower counter with the hood over
         the rudder head, three tiers of windows (glass + glazing bars + gilt pilasters), two open stern walks with
         turned balusters, carved terms carrying the walk above, a carved upper counter, an arched taffrail bearing the
         royal arms (crowned quartered shield in the Garter, lion and unicorn supporters), great carved quarter pieces at
         the corners, three stern lanterns on iron stanchions and scroll brackets, and a two-stage windowed quarter
         gallery on each quarter with a domed turret top, a finial and a pendant drop.
  decor  crowned gilded lion figurehead on the head of the knee, head rails and head timbers, carved trailboards, lion
         masks on the cathead ends, carved laurel wreaths round the ports of tiers marked "wreaths" (quarterdeck, poop),
         square carved gilt frames round the upper-deck ports, a gilt moulding along the sheer and its steps, carved
         hancing scrolls at the breaks of the sheer, and the decorated entering port in the waist.

When build_manofwar.py is the caller, its entering port (ENTRY), catheads and beakhead platform are read from it so the
carving lands exactly on them (hull_module()); standalone, the JSON and fallbacks are used.

Every piece is placed on the hull surface of manofwar.json: the topsides through sideX (hulls.ts C.sideX), the stern
through the transom plane (stern.transom / stern.halfW). Low-poly relief: bevelled, raised outlines that catch the
light, no dense spikes. Materials are looked up by contract name (gilt, frieze, glass, wood, hull_side, hull_inner,
port_red, dark, iron, spar); a missing one gets a plain placeholder so the module can be tested on its own.
"""
import math

import bpy  # noqa: I001
from mathutils import Vector

# ---------------------------------------------------------------- tables / surfaces


def lerp_table(tab, z):
    if z <= tab[0][0]: return tab[0][1]
    for i in range(1, len(tab)):
        if z <= tab[i][0]:
            z0, v0 = tab[i - 1]; z1, v1 = tab[i]
            return v0 + (v1 - v0) * (z - z0) / (z1 - z0)
    return tab[-1][1]


def hull_module():
    """build_manofwar.py, if it is the caller (run as a script it is __main__): used to match its entering port,
    catheads and beakhead platform exactly."""
    import sys
    for name in ('build_manofwar', '__main__'):
        mod = sys.modules.get(name)
        if mod is not None and hasattr(mod, 'BOUNDS') and hasattr(mod, 'surf'): return mod
    return None


def V(*a):
    return Vector(a[0]) if len(a) == 1 else Vector(a)


class Hull:
    """The surfaces of manofwar.json that the carving sits on."""

    def __init__(self, J):
        self.J = J
        st = J['stern']
        self.tuckY = st['tuckY']
        (y0, z0), (y1, z1) = st['transom'][0], st['transom'][-1]
        self.ty0, self.tz0, self.tk = y0, z0, (z1 - z0) / (y1 - y0)   # transom centre line z(y) (extrapolated)
        self.tn = V(0, self.tk, -1).normalized()                     # transom outward normal (aft, a little down)

    # topsides ---------------------------------------------------------
    def sideX(self, z, y):
        J = self.J
        pw, rw, ry = lerp_table(J['plan'], z), lerp_table(J['railHW'], z), lerp_table(J['rail'], z)
        mb = J.get('maxBreadthY', 2.6)
        if y <= mb: return pw
        return pw - (pw - rw) * min(1, (y - mb) / max(.5, ry - mb)) ** 1.4

    def rail(self, z): return lerp_table(self.J['rail'], z)
    def deck(self, z): return lerp_table(self.J['deck'], z)

    def side_n(self, z, y):
        e = .02
        dy = (self.sideX(z, y + e) - self.sideX(z, y - e)) / (2 * e)
        dz = (self.sideX(z + e, y) - self.sideX(z - e, y)) / (2 * e)
        return V(1, -dy, -dz).normalized()

    def SP(self, z, y, h=0.0):
        """Starboard topside point at (z, y), lifted h along the surface normal."""
        return V(self.sideX(z, y), y, z) + self.side_n(z, y) * h

    # transom ----------------------------------------------------------
    def zT(self, y): return self.tz0 + (y - self.ty0) * self.tk
    def hwT(self, y): return lerp_table(self.J['stern']['halfW'], y)

    def TP(self, u, y, h=0.0):
        """Transom point: u = x across the stern, y height, h out (aft) from the plane."""
        return V(u, y, self.zT(y)) + self.tn * h


# ---------------------------------------------------------------- mesh accumulator


class Mesh:
    """Game-space vertices and faces (right-handed, CCW = outward). Converted to Blender with G at the end."""

    def __init__(self, name):
        self.name, self.V, self.F = name, [], []

    def v(self, p):
        self.V.append((float(p[0]), float(p[1]), float(p[2]))); return len(self.V) - 1

    def vs(self, pts): return [self.v(p) for p in pts]

    def f(self, idx, mat):
        idx = [i for k, i in enumerate(idx) if i != idx[k - 1]] if len(idx) > 3 else list(idx)
        if len(idx) >= 3: self.F.append((tuple(idx), mat))

    def f_out(self, idx, mat, centre):
        """Face oriented away from `centre`."""
        n = newell([self.V[i] for i in idx])
        c = sum((V(self.V[i]) for i in idx), Vector()) / len(idx)
        if n.dot(c - V(centre)) < 0: idx = idx[::-1]
        self.f(idx, mat)

    def mark(self): return len(self.V), len(self.F)

    def mirror(self, mk):
        """Append the port-side mirror image (x -> -x) of everything added since mark `mk`."""
        v0, f0 = mk; n = len(self.V); off = n - v0; fs = self.F[f0:]
        for i in range(v0, n):
            x, y, z = self.V[i]; self.V.append((-x, y, z))
        for idx, mat in fs: self.F.append((tuple(i + off for i in reversed(idx)), mat))

    def tris(self): return sum(len(f) - 2 for f, _ in self.F)


def newell(pts):
    n = Vector((0, 0, 0))
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]
        n.x += (a[1] - b[1]) * (a[2] + b[2]); n.y += (a[2] - b[2]) * (a[0] + b[0]); n.z += (a[0] - b[0]) * (a[1] + b[1])
    return n


# ---------------------------------------------------------------- primitives


def perp(d, ref=None):
    d = d.normalized()
    ref = V(ref) if ref is not None else (V(1, 0, 0) if abs(d.x) < .9 else V(0, 1, 0))
    u = (ref - d * ref.dot(d))
    if u.length < 1e-6: u = perp(d)
    u.normalize()
    return u, d.cross(u)


def lathe(m, a, b, prof, seg, mat, ref=None, sx=1.0, sy=1.0, cap0=True, cap1=True, phase=0.0):
    """Surface of revolution along a->b; prof = [(t, r)], r = 0 collapses to a point. sx/sy scale the section."""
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


def area2(pts):
    return sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))


def inset(pts, d):
    """Miter-inset a CCW polygon by d."""
    n = len(pts); out = []
    for i in range(n):
        p0, p1, p2 = V(*pts[i - 1], 0), V(*pts[i], 0), V(*pts[(i + 1) % n], 0)
        e1 = (p1 - p0); e2 = (p2 - p1)
        if e1.length < 1e-9 or e2.length < 1e-9: out.append(pts[i]); continue
        e1.normalize(); e2.normalize()
        n1 = V(-e1.y, e1.x, 0); n2 = V(-e2.y, e2.x, 0)
        b = n1 + n2
        k = 1 + n1.dot(n2)
        off = b * (d / k) if k > .25 else (n1 + n2).normalized() * d * 2
        if off.length > 2.5 * d: off = off.normalized() * 2.5 * d
        out.append((p1.x + off.x, p1.y + off.y))
    return out


def relief(m, outline, place, depth, mat, bevel=None, side_mat=None, back=False):
    """Raised carving: outline [(u, v)] on a surface given by place(u, v, h) -> point; straight sides to
    depth - bevel, then a chamfer to the inset front face. back=True also closes the back (free-standing pieces)."""
    pts = list(outline)
    if area2(pts) < 0: pts = pts[::-1]
    o = place(0, 0, 0)
    nrm = place(0, 0, 1) - o
    if (place(1, 0, 0) - o).cross(place(0, 1, 0) - o).dot(nrm) < 0:
        pts = [(-u, v) for u, v in pts][::-1]
        flip = True
    else:
        flip = False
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


def plane_place(O, eu, ev, n):
    O, eu, ev, n = V(O), V(eu), V(ev), V(n)
    return lambda u, v, h: O + eu * u + ev * v + n * h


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


# ---------------------------------------------------------------- 2D motifs (outlines in metres-ish units)


def volute(r0=.25, turns=1.15, w0=.1, w1=.035, tail=.35, n=12):
    """C-scroll: a spiral band curling inward, with a straight tapering tail running off along -u."""
    th1 = 2 * math.pi * turns
    b = math.log(3.2) / th1
    cen, wid = [], []
    # tail: from (-tail, -r0) toward the spiral start (0, -r0)
    for i in range(3):
        t = i / 3
        cen.append((-tail * (1 - t), -r0)); wid.append(w1 * .8 + (w0 - w1 * .8) * t)
    for i in range(n + 1):
        th = th1 * i / n
        r = r0 * math.exp(-b * th)
        a = -math.pi / 2 + th                       # start at the bottom, curl anticlockwise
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
    """Pointed acanthus/laurel leaf along +u from the origin, slightly bent."""
    top, bot = [], []
    for i in range(n + 1):
        t = i / n
        c = (L * t, bend * math.sin(math.pi * t) * t)
        hw = w / 2 * math.sin(math.pi * min(1, t * 1.15)) ** .7 if t < 1 else 0
        top.append((c[0], c[1] + hw)); bot.append((c[0], c[1] - hw))
    return bot + top[::-1][1:-1]


def oval(rx, ry, n=12, cx=0, cy=0):
    return [(cx + rx * math.cos(2 * math.pi * i / n), cy + ry * math.sin(2 * math.pi * i / n)) for i in range(n)]


def shield_outline(w=.6, h=.7):
    hw = w / 2; pts = [(-hw, h), (hw, h)]
    for i in range(7):
        a = i / 6
        pts.append((hw * math.cos(a * math.pi / 2) ** .6, h * .45 * (1 - a) - .0))
    pts += [(0, -.02)]
    pts += [(-x, y) for x, y in reversed(pts[2:-1])]
    return pts[::-1]


def crown_outline(w=.5, h=.32):
    hw = w / 2
    return [(-hw, 0), (hw, 0), (hw, h * .35), (hw * .95, h * .75), (hw * .62, h * .5), (hw * .35, h * .95),
            (hw * .12, h * .62), (0, h * 1.12), (-hw * .12, h * .62), (-hw * .35, h * .95), (-hw * .62, h * .5),
            (-hw * .95, h * .75), (-hw, h * .35)]


# Lion rampant facing +u, in a 1 x 1 box (feet at v = 0).
LION = [(.20, .30), (.30, .47), (.40, .62), (.44, .76), (.48, .88), (.56, .97), (.66, .99), (.72, 1.0), (.78, .94),
        (.86, .88), (.84, .83), (.78, .80), (.74, .77), (.86, .80), (.97, .83), (.99, .77), (.88, .73), (.74, .69),
        (.86, .64), (.93, .60), (.88, .55), (.70, .56), (.60, .48), (.55, .38), (.60, .30), (.66, .22), (.55, .12),
        (.60, .02), (.42, 0), (.40, .07), (.43, .17), (.34, .24), (.24, .20), (.20, .06), (.26, 0), (.08, 0),
        (.10, .08), (.14, .24), (.10, .30), (.03, .38), (.01, .52), (.05, .66), (.02, .78), (.07, .80), (.10, .68),
        (.07, .52), (.10, .40)]
# Unicorn: the same body with a horse's head and a horn.
UNICORN = LION[:4] + [(.47, .86), (.55, .92), (.62, .95), (.72, 1.12), (.70, .95), (.80, .90), (.90, .82), (.88, .78),
                      (.78, .78)] + LION[13:]


# ---------------------------------------------------------------- materials


PLACEHOLDER = {  # name: (rgb, roughness, metallic)
    'gilt': ((.78, .58, .24), .38, .75), 'frieze': ((.10, .17, .38), .7, 0), 'glass': ((.16, .22, .26), .08, .2),
    'wood': ((.36, .24, .13), .7, 0), 'hull_side': ((.55, .40, .22), .75, 0), 'hull_inner': ((.48, .15, .09), .8, 0),
    'port_red': ((.52, .10, .06), .8, 0), 'dark': ((.03, .025, .02), .9, 0), 'iron': ((.06, .06, .07), .45, .6),
    'spar': ((.6, .47, .3), .7, 0)}


def get_mat(name):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name)
    col, rough, metal = PLACEHOLDER.get(name, ((.5, .5, .5), .8, 0))
    try: m.use_nodes = True
    except Exception: pass
    b = m.node_tree.nodes.get('Principled BSDF') if m.node_tree else None
    if b:
        b.inputs['Base Color'].default_value = (*col, 1)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
    m.diffuse_color = (*col, 1)
    return m


UV_SCALE = {'frieze': 2.0, 'glass': 1.0}   # metres per texture repeat
# centres (UV) of mostly-gold patches of mow_gilt_albedo (512 px; ~80 % gold within 40 px), and a darker one
GILT_PATCHES = [(116 / 512, 1 - 396 / 512), (372 / 512, 1 - 44 / 512), (124 / 512, 1 - 404 / 512)]
GILT_SHADOW = (180 / 512, 1 - 420 / 512)


def G(p):
    x, y, z = p
    return (-x, -z, y)


def to_object(mesh, root):
    """Make a Blender object from game-space geometry. G mirrors, so every face is reversed to stay outward."""
    names = []
    for _, mt in mesh.F:
        if mt not in names: names.append(mt)
    me = bpy.data.meshes.new(mesh.name)
    me.from_pydata([G(p) for p in mesh.V], [], [tuple(reversed(f)) for f, _ in mesh.F])
    for nm in names: me.materials.append(get_mat(nm))
    me.polygons.foreach_set('material_index', [names.index(mt) for _, mt in mesh.F])
    me.polygons.foreach_set('use_smooth', [True] * len(mesh.F))
    # box-projected UVs in game metres (u along the longest in-plane axis), for textured materials
    uvl = me.uv_layers.new(name='UVMap')
    sc = [UV_SCALE.get(nm, 1.5) for nm in names]
    gi = names.index('gilt') if 'gilt' in names else -1
    for poly in me.polygons:
        n = poly.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        if poly.material_index == gi:
            # The contract gilt texture is painted ornament (gold scrolls on a dark ground) made for flat panels. The
            # carving here is real relief, so each face samples a small, mostly-gold patch of it: worn leaf with
            # variation; faces turned downward take a patch with more dark ground (grime in the undercuts).
            cu, cv = GILT_SHADOW if n.z < -.35 else GILT_PATCHES[poly.index % len(GILT_PATCHES)]
            pts = [me.vertices[me.loops[li].vertex_index].co for li in poly.loop_indices]
            uvs = [[(c.y, c.z), (c.x, c.z), (c.x, c.y)][ax] for c in pts]
            mu = sum(p[0] for p in uvs) / len(uvs); mv = sum(p[1] for p in uvs) / len(uvs)
            ext = max(max(abs(p[0] - mu), abs(p[1] - mv)) for p in uvs) or 1
            k = min(.12, .022 / ext)
            for li, (u, v) in zip(poly.loop_indices, uvs):
                uvl.data[li].uv = (cu + (u - mu) * k, cv + (v - mv) * k)
            continue
        k = sc[poly.material_index]
        for li in poly.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            u, v = [(c.y, c.z), (c.x, c.z), (c.x, c.y)][ax]
            uvl.data[li].uv = (u / k, v / k)
    me.validate(); me.update()
    if hasattr(me, 'set_sharp_from_angle'): me.set_sharp_from_angle(angle=math.radians(38))
    ob = bpy.data.objects.new(mesh.name, me)
    (root.users_collection[0] if root and root.users_collection else bpy.context.collection).objects.link(ob)
    if root is not None:
        ob.parent = root
        ob.matrix_parent_inverse = root.matrix_world.inverted()
    return ob


# ================================================================ STERN


class Stern:
    def __init__(self, H, J):
        self.H, self.J, self.m = H, J, Mesh('stern')
        st = J['stern']
        self.st = st
        self.gal = st['galleries']               # walk floor heights
        self.win = st['windowsY']
        self.ytop = st['transom'][-1][0]          # top of the flat transom (the taffrail stands on it)
        # taffrail height: as high as the lanterns standing on it allow (their bodies' feet less a bowl)
        lan = st['lanterns']
        hwt = H.hwT(self.ytop)
        mid = min((p for p in lan if abs(p[0]) < .1), default=None, key=lambda p: p[1])
        side = min((p for p in lan if abs(p[0]) >= .1), default=None, key=lambda p: p[1])
        top_mid = (mid[1] - .3 - .18 - self.ytop) if mid else .9
        self.a0 = .22
        self.a1 = max(.25, min(.6, top_mid - self.a0))
        if side:   # keep the side lanterns' feet clear too
            f = 1 - (side[0] / hwt) ** 2
            room = side[1] - .25 - .1 - self.ytop
            if self.a0 + self.a1 * f > room: self.a0 = max(.12, room - self.a1 * f)
        self.walk = [(self.gal[0], .85, self.gal[1] - .2), (self.gal[1], .66, self.win[2][1] + .08)]  # floor, depth, roof

    # helpers ---------------------------------------------------------
    def TPl(self, u0, y0):
        H = self.H
        return lambda u, v, h: H.TP(u0 + u, y0 + v, h)

    def carve_T(self, outline, at, s=1.0, depth=.06, mat='gilt', mirror_too=True, rot=0.0, sy=None, bevel=None):
        """Carving on the transom (u = x, v = y), placed at `at`; mirror_too adds the port-side twin."""
        pl = self.TPl(0, 0)
        relief(self.m, xf(outline, s, at, rot, sy=sy), pl, depth, mat, bevel)
        if mirror_too and abs(at[0]) > 1e-3:
            relief(self.m, xf(outline, s, (-at[0], at[1]), -rot, mirror=True, sy=sy), pl, depth, mat, bevel)

    def band(self, y0, y1, mat, h=.025, margin=0.0, back=0):
        """Flat panel on the transom across its full width between y0 and y1."""
        H = self.H; n = 6
        ys = [y0 + (y1 - y0) * i / n for i in range(n + 1)]
        left = [(-(H.hwT(y) - margin), y) for y in ys]; right = [(H.hwT(y) - margin, y) for y in ys[::-1]]
        relief(self.m, left + right, lambda u, v, hh: H.TP(u, v, hh + back), h, mat, 0)

    def moulding_T(self, y, hgt=.09, out=.07, mat='gilt', margin=0.0, back=0.0):
        """Gilt moulding (rounded profile) straight across the transom at height y."""
        H = self.H; hw = H.hwT(y) - margin
        pts = [H.TP(-hw + 2 * hw * i / 4, y, back) for i in range(5)]
        prof = [(0, -hgt / 2), (out * .7, -hgt / 2), (out, -hgt * .15), (out * .8, hgt * .3), (out * .3, hgt / 2), (0, hgt / 2)]
        sweep(self.m, pts, [H.tn] * len(pts), prof, mat)

    # parts -----------------------------------------------------------
    def build(self):
        m = self.m
        self.counters()
        self.windows()
        self.walks()
        self.taffrail()
        self.quarter_pieces()
        self.lanterns()
        mk = m.mark(); self.quarter_gallery(); m.mirror(mk)
        return m

    def counters(self):
        """Lower counter (tuck to the first windows) with the hood over the rudder head, and the upper counter."""
        H, m = self.H, self.m
        ty = H.tuckY; w0, w1, w2 = self.win; yt = self.ytop
        roof = self.walk[1][2] + .18                   # top of the upper walk's cornice
        # frieze grounds
        self.band(ty + .02, w0[0] - .04, 'frieze')
        self.band(w2[1] + .1, yt, 'frieze')
        # tuck rail, sills, heads
        self.moulding_T(ty + .05, .12, .09)
        self.moulding_T(w0[0] - .06, .1, .08)
        self.moulding_T(w0[1] + .05, .09, .07)
        self.moulding_T(yt - .02, .12, .1)
        # lower counter carving: hood over the rudder head, a cartouche above it, C-scrolls and leaves outward
        hc = w0[0] - ty                                  # height of the lower counter
        sc = min(1.0, hc / .95)
        hood = [(math.cos(a) * r, math.sin(a) * r) for r, rng in ((.46, range(0, 9)), (.34, range(8, -1, -1)))
                for a in [math.pi * i / 8 for i in rng]]
        self.carve_T(hood, (0, ty + .02), sc, .08, mirror_too=False)
        self.carve_T(oval(.24, .15, 12), (0, ty + .7 * hc), sc, .07, mirror_too=False)              # cartouche
        self.carve_T(oval(.15, .09, 10), (0, ty + .7 * hc), sc, .11, mat='frieze', mirror_too=False, bevel=.03)
        yc = ty + hc / 2
        hw = H.hwT(yc)
        for i, f in enumerate([.27, .52, .76]):
            u = hw * f
            s = (.8 - .1 * i) * sc
            self.carve_T(volute(), (u, yc + .03 * sc), s, .07, rot=0)
            self.carve_T(leaf(.45, .13, .06), (u - .05, yc - .19 * s), s, .05, rot=math.pi * .97)
        # upper counter (between the upper walk's cornice and the taffrail): swags between cherub-head bosses
        sc = max(.45, min(1.0, (yt - roof) / .8))
        yu = (roof + yt) / 2
        hw = H.hwT(yu)
        us = [hw * .5, hw * .74, hw * .96]
        for u in us[:2]:
            self.carve_T(oval(.13, .15, 10), (u, yu + .05 * sc), sc, .1)                                     # head
            self.carve_T(leaf(.32, .12, -.05), (u + .1 * sc, yu + .06 * sc), sc, .05, rot=.25)                 # wing
            self.carve_T(leaf(.32, .12, -.05), (u - .1 * sc, yu + .06 * sc), sc, .05, rot=math.pi - .25, sy=-sc)
        for a, b in [(us[0], us[1])]:
            for sgn in (1, -1):
                pts = []
                for i in range(9):
                    t = i / 8; u = (a + .22 * sc + (b - a - .44 * sc) * t) * sgn
                    pts.append(H.TP(u, yu + .14 * sc - .3 * sc * math.sin(math.pi * t), .07))
                rad = [(.035 + .05 * math.sin(math.pi * i / 8) * (.75 + .25 * math.cos(i * 2.2))) * (.5 + .5 * sc) for i in range(9)]
                tube(m, pts, rad, 6, 'gilt')

    def windows(self):
        """Three tiers of lights across the transom: glass, glazing bars, gilt pilasters with caps and bases."""
        H = self.H
        for row, (y0, y1) in enumerate(self.win):
            hw = H.hwT((y0 + y1) / 2) - .3
            nb = 8 if row else 6
            bay = 2 * hw / nb
            pil = .2
            for i in range(nb):
                ua, ub = -hw + bay * i + pil / 2, -hw + bay * (i + 1) - pil / 2
                if row == 0 and i in (2, 3):  # the rudder-head / counter timbers: the middle pair stay solid
                    self.carve_T([(ua, y0), (ub, y0), (ub, y1), (ua, y1)], (0, 0), 1, .03, 'frieze', False, bevel=0)
                    self.carve_T(oval((ub - ua) * .32, (y1 - y0) * .32, 10), ((ua + ub) / 2, (y0 + y1) / 2), 1, .07, mirror_too=False)
                    continue
                self.light(ua, ub, y0, y1, cols=2, rows=3)
            for i in range(nb + 1):
                u = -hw + bay * i
                self.pilaster(u, y0 - .05, y1 + .05, pil, term=(row == 0))

    def light(self, ua, ub, y0, y1, cols=2, rows=3, place=None):
        """A window light: glass pane, and wooden glazing bars + frame standing on it."""
        m = self.m
        pl = place or self.TPl(0, 0)
        relief(m, [(ua, y0), (ub, y0), (ub, y1), (ua, y1)], pl, .015, 'glass', 0, side_mat='wood')
        b = .035
        bars = [[(ua, y0), (ub, y0), (ub, y0 + b), (ua, y0 + b)], [(ua, y1 - b), (ub, y1 - b), (ub, y1), (ua, y1)],
                [(ua, y0 + b), (ua + b, y0 + b), (ua + b, y1 - b), (ua, y1 - b)],
                [(ub - b, y0 + b), (ub, y0 + b), (ub, y1 - b), (ub - b, y1 - b)]]
        for c in range(1, cols):
            u = ua + (ub - ua) * c / cols
            bars.append([(u - .015, y0 + b), (u + .015, y0 + b), (u + .015, y1 - b), (u - .015, y1 - b)])
        for r in range(1, rows):
            y = y0 + (y1 - y0) * r / rows
            bars.append([(ua + b, y - .015), (ub - b, y - .015), (ub - b, y + .015), (ua + b, y + .015)])
        for q in bars:
            relief(m, q, lambda u, v, h: pl(u, v, h + .015), .02, 'wood', 0)

    def pilaster(self, u, y0, y1, w, term=False, place=None, depth=.07):
        m = self.m
        pl = place or self.TPl(0, 0)
        relief(m, [(u - w / 2, y0 + .1), (u + w / 2, y0 + .1), (u + w / 2, y1 - .1), (u - w / 2, y1 - .1)], pl, depth, 'gilt', .025)
        relief(m, [(u - w * .7, y0), (u + w * .7, y0), (u + w * .7, y0 + .1), (u - w * .7, y0 + .1)], pl, depth + .03, 'gilt', .03)
        relief(m, [(u - w * .7, y1 - .1), (u + w * .7, y1 - .1), (u + w * .7, y1), (u - w * .7, y1)], pl, depth + .03, 'gilt', .03)
        if term:   # a carved head and shoulders on the upper half of the pilaster
            yh = y1 - .3
            relief(m, oval(w * .42, .13, 10, u, yh), pl, depth + .07, 'gilt', .04)
            relief(m, [(u - w * .6, yh - .3), (u + w * .6, yh - .3), (u + w * .45, yh - .13), (u - w * .45, yh - .13)], pl,
                   depth + .05, 'gilt', .03)

    def walks(self):
        """The two open stern walks: floor with gilt fascia and blue soffit, turned balusters with plinth and handrail,
        carved terms carrying the walk (or cornice) above, carved consoles under the lower walk."""
        H, m = self.H, self.m
        N = 24
        for tier, (yf, D, yroof) in enumerate(self.walk):
            hw = H.hwT(yf)
            def dep(u, D=D, hw=hw): return max(.04, D * max(0, 1 - (abs(u) / hw) ** 4) ** .5)
            us = [-hw + 2 * hw * i / N for i in range(N + 1)]
            # floor slab
            self.slab(us, yf, dep, .2, 'wood', 'gilt', 'frieze')
            # balustrade line, inset from the front edge
            line = lambda u, k=.09: V(u, 0, H.zT(yf) - max(.03, dep(u) - k))
            hand = .9 if tier == 0 else .85
            pts = [line(u) + V(0, yf, 0) for u in us]
            # plinth and handrail follow the front
            outs = [V(0, 1, 0)] * len(us)
            sweep(m, [p + V(0, .05, 0) for p in pts], outs, [(-.05, -.06), (-.05, .06), (.05, .07), (.05, -.07)], 'gilt')
            sweep(m, [p + V(0, hand, 0) for p in pts], outs,
                  [(-.04, -.06), (-.04, .07), (.02, .075), (.05, .04), (.05, -.06)], 'gilt')
            # terms / columns
            w1 = self.win[1]; hwr = H.hwT((w1[0] + w1[1]) / 2) - .3     # over the window pilasters behind
            cols = [0, hwr / 2, -hwr / 2, hwr, -hwr]
            top = (self.walk[1][0] - .2) if tier == 0 else yroof
            for u in cols:
                p = line(u, .12)
                base = V(u, yf, p.z)
                self.term(base, top - yf)
            if tier == 0:   # carved consoles under the lower walk, over the pilasters of the lowest windows
                w0 = self.win[0]; hw0 = H.hwT((w0[0] + w0[1]) / 2) - .3
                for u in [hw0 * f for f in (-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1)]:
                    d = dep(u) - .02
                    prof = [(0, -.02), (d, -.02), (d * .85, -.16), (d * .35, -.3), (d * .14, -.5), (0, -.52)]
                    relief(m, prof, lambda a, b, h, u=u: V(u - .07 + h, yf + b, H.zT(yf + b) - a), .14, 'gilt', .03, back=True)
            # balusters, skipping the terms
            L = sum((line(us[i + 1]) - line(us[i])).length for i in range(N))
            nbal = int(L / .26)
            acc = [0]
            for i in range(N): acc.append(acc[-1] + (line(us[i + 1]) - line(us[i])).length)
            for k in range(nbal):
                s = (k + .5) / nbal * L
                j = max(0, min(N - 1, next((i for i in range(N) if acc[i + 1] >= s), N - 1)))
                f = (s - acc[j]) / max(1e-6, acc[j + 1] - acc[j])
                u = us[j] + (us[j + 1] - us[j]) * f
                if min(abs(u - c) for c in cols) < .2: continue
                p = line(u) + V(0, yf + .11, 0)
                h = hand - .15
                lathe(m, p, p + V(0, h, 0), [(0, .035), (.12, .045), (.32, .075), (.48, .06), (.62, .03), (.8, .03),
                                              (.9, .045), (1, .04)], 6, 'gilt', cap0=False, cap1=False)
            # roof / cornice of the upper walk
            if tier == 1:
                self.slab(us, yroof + .18, dep, .18, 'wood', 'gilt', 'frieze', D2=.08)

    def slab(self, us, ytop, dep, th, top_mat, edge_mat, soffit_mat, D2=0.0):
        """Horizontal slab from the transom out to the walk's front curve (depth dep(u) + D2)."""
        H, m = self.H, self.m
        zt = H.zT(ytop)
        F_t = [V(u, ytop, zt - dep(u) - D2) for u in us]; B_t = [H.TP(u, ytop, -.05) for u in us]
        F_b = [V(u, ytop - th, zt - dep(u) - D2) for u in us]; B_b = [H.TP(u, ytop - th, -.05) for u in us]
        ft, bt, fb, bb = m.vs(F_t), m.vs(B_t), m.vs(F_b), m.vs(B_b)
        for i in range(len(us) - 1):
            m.f([bt[i], bt[i + 1], ft[i + 1], ft[i]], top_mat)
            m.f([bb[i], fb[i], fb[i + 1], bb[i + 1]], soffit_mat)
            m.f([fb[i], ft[i], ft[i + 1], fb[i + 1]], edge_mat)
        for e in (0, len(us) - 1):
            q = [bb[e], fb[e], ft[e], bt[e]]
            m.f_out(q, edge_mat, V(0, ytop - th / 2, zt - .3))

    def term(self, base, h):
        """Carved term: moulded base, tapering pedestal widening upward, a bust and head, an abacus carrying the load."""
        prof = [(0, .13), (.04, .13), (.06, .1), (.1, .07), (.45, .1), (.5, .13), (.53, .1), (.6, .14), (.68, .15),
                (.74, .1), (.77, .07), (.8, .085), (.86, .08), (.89, .04), (.92, .1), (.96, .13), (1, .13)]
        lathe(self.m, base, base + V(0, h, 0), prof, 8, 'gilt', sx=1, sy=.85)

    def arch(self, u):
        """Top edge of the taffrail: rises from the corners to the middle, kept under the lanterns."""
        yt = self.ytop; hw = self.H.hwT(yt)
        return yt + self.a0 + self.a1 * (1 - min(1, (u / hw) ** 2))

    def taffrail(self):
        """Arched taffrail above the transom top, with the royal arms of Charles II: the quartered shield inside the
        blue Garter, the crown over it, the lion and the unicorn as supporters; scroll ends."""
        H, m = self.H, self.m
        ytop = self.ytop; hw = H.hwT(ytop)
        us = [-hw + 2 * hw * i / 16 for i in range(17)]
        outline = [(-hw, ytop - .02), (hw, ytop - .02)] + [(u, self.arch(u)) for u in us[::-1]]
        # the board itself (free-standing above the poop): front frieze, gilt edges and back
        relief(m, outline, lambda u, v, h: H.TP(u, v, h - .16), .16, 'frieze', 0, side_mat='gilt', back=True)
        # gilt moulding along the arch
        pts = [H.TP(u, self.arch(u) - .02, 0) for u in us]
        sweep(m, pts, [H.tn] * len(pts), [(-.16, -.07), (.04, -.07), (.06, 0), (.03, .06), (-.16, .06)], 'gilt')
        # scroll ends
        k = self.a1 + self.a0
        self.carve_T(volute(.2, 1.1, .09, .035, .1), (hw - .25, ytop + .3 * k / .88), k / .88, .07, rot=math.pi)
        # the arms, standing on the upper walk's cornice and rising into the taffrail
        roof = self.walk[1][2] + .18
        s = max(.6, min(1.5, (ytop + self.a0 + self.a1 - .2 - roof) / .75))
        self.arms_s = s
        yc = roof + .06
        def A(outline, at, depth, mat, bevel, sc=1.0, mirror=False):
            self.carve_T(xf(outline, sc * s, (at[0] * s, at[1] * s), mirror=mirror), (0, yc), 1, depth, mat, False, bevel=bevel)
        A(oval(.42, .45, 16), (0, .3), .04, 'frieze', .015)          # the Garter
        A(oval(.42, .45, 16), (0, .3), .015, 'gilt', 0)
        A(shield_outline(.52, .6), (0, .02), .07, 'gilt', .02)
        q = [((-.22, .3), (-.02, .58)), ((.02, .3), (.22, .58)), ((-.2, .07), (-.02, .28)), ((.02, .07), (.2, .28))]
        for kq, ((qa, qb), (qc, qd)) in enumerate(q):
            A([(qa, qb), (qc, qb), (qc, qd), (qa, qd)], (0, 0), .085 + .01 * (kq % 2), 'frieze' if kq in (1, 2) else 'gilt', .012)
        A(crown_outline(.42, .28), (0, .62), .08, 'gilt', .03)
        A(LION, (-.98, -.02), .09, 'gilt', .035, sc=.66)
        A(UNICORN, (.98, -.02), .09, 'gilt', .035, sc=.66, mirror=True)
        # scrolls and leaves beyond the supporters
        k = min(1, k / .7)
        for f in (.58, .78):
            u = hw * f
            self.carve_T(volute(.17, 1.1, .08, .03, .2), (u, ytop + .22 * k), k, .06, rot=math.pi * .5 if f < .7 else 0)
            self.carve_T(leaf(.5, .14, .08), (u - .25 * k, ytop + .06 * k), k, .05, rot=.25)

    def quarter_pieces(self):
        """Great carved figures at the corners of the stern, from the lower walk to the taffrail."""
        H, m = self.H, self.m
        mk = m.mark()
        y0, y1 = self.gal[0] - .25, self.ytop + .05
        u0, u1 = H.hwT(y0) + .02, H.hwT(y1) + .02
        b, t = H.TP(u0, y0, .1), H.TP(u1, y1, .1)
        prof = [(0, .05), (.03, .2), (.08, .16), (.15, .13), (.45, .2), (.5, .25), (.54, .2), (.62, .24), (.7, .25),
                (.76, .18), (.8, .12), (.83, .14), (.88, .15), (.92, .12), (.95, .15), (1, .05)]
        lathe(m, b, t, prof, 8, 'gilt', sx=1.0, sy=.8)
        ellipsoid(m, t + V(0, .08, 0), (.2, .2, .14), 'gilt', seg=8, rings=4)
        m.mirror(mk)

    def lanterns(self):
        """Three great stern lanterns on iron stanchions and scroll brackets standing on the taffrail."""
        H, m = self.H, self.m
        for k, (x, y, z) in enumerate(self.st['lanterns']):
            big = abs(x) < .1
            r, hb = (.34, .6) if big else (.28, .5)
            c = V(x, y, z)
            bot, top = c - V(0, hb * .5, 0), c + V(0, hb * .5, 0)
            ytaf = self.arch(x) + .04
            bl = max(.1, min(.32, bot.y - ytaf - .04))      # the bowl under the body, down toward the taffrail
            lathe(m, bot - V(0, bl, 0), bot, [(0, 0), (.2, .07), (.55, r * .55), (.85, r * .95), (1, r * 1.05)],
                  8, 'gilt', cap0=False, cap1=True, phase=math.pi / 8)
            lathe(m, bot, top, [(0, r), (1, r * 1.12)], 8, 'glass', cap0=False, cap1=False, phase=math.pi / 8)
            lathe(m, top, top + V(0, .42, 0), [(0, r * 1.18), (.12, r * 1.18), (.2, r * .95), (.55, r * .6),
                                              (.8, r * .25), (.9, .05), (.94, .07), (1, 0)], 8, 'gilt', cap0=True, phase=math.pi / 8)
            for i in range(8):
                a = 2 * math.pi * i / 8 + math.pi / 8
                d = V(math.cos(a), 0, math.sin(a))
                tube(m, [bot + d * (r * 1.02), top + d * (r * 1.14)], .022, 4, 'gilt', caps=False)
            # stanchion down into the taffrail and a scroll bracket from the taffrail's face
            foot = V(x, ytaf - .25, H.zT(ytaf) + .08)
            if bot.y - bl > foot.y + .05:
                tube(m, [foot, bot - V(0, bl * .9, 0)], .045, 6, 'iron')
            fz = H.zT(ytaf - .3) + .18            # on the inboard face of the taffrail
            s = [V(x, ytaf - .35, fz)]
            for i in range(1, 7):
                t = i / 6
                s.append(V(x, ytaf - .35 + (bot.y - bl * .4 - ytaf + .35) * t, fz + .3 * math.sin(math.pi * t * .9) - .2 * t))
            tube(m, s, .028, 5, 'iron')

    def quarter_gallery(self):
        """Starboard quarter gallery: two windowed stages, gilt sill / mid / cornice mouldings, bell top with a
        finial, and a pendant drop below. Built against sideX; mirrored for the larboard side by the caller."""
        H, m = self.H, self.m
        qg = self.st['quarterGallery']
        za, zf = qg['z']; ya, yt = qg['y']; out = qg['out']
        zs = [za, za + .7, zf - .7, zf]; ps = [0, 1, 1, 0]
        w0, w1 = self.win[1], self.win[2]
        zc = (zs[1] + zs[2]) / 2
        def P(i, y, extra=0.0, k=1.0, kz=1.0):
            z = zc + (zs[i] - zc) * kz
            return V(H.sideX(z, y) - .03 + (out * ps[i] + extra * (1 if ps[i] else .4)) * k, y, z)
        def row(y, extra=0.0, k=1.0, kz=1.0): return [P(i, y, extra, k, kz) for i in range(4)]
        def loft(rows, mats, close_back=False):
            R = [m.vs(r) for r in rows]
            for j in range(len(R) - 1):
                for i in range(3):
                    mt = mats[j] if isinstance(mats, list) else mats
                    m.f([R[j][i], R[j + 1][i], R[j + 1][i + 1], R[j][i + 1]], mt)
            return R
        ymid = (w0[1] + w1[0]) / 2 + .05
        # walls
        loft([row(ya + .2), row(ymid - .1)], 'frieze')
        loft([row(ymid + .1), row(yt - .2)], 'frieze')
        # mouldings (stand proud)
        for y0, y1, e in [(ya, ya + .2, .1), (ymid - .1, ymid + .1, .07), (yt - .2, yt, .12)]:
            loft([row(y0, 0), row(y0, e), row(y0 + (y1 - y0) * .5, e * 1.15), row(y1, e), row(y1, 0)], 'gilt')
        # domed turret top: a quarter dome against the side (with a waist below it), and its finial
        ks = [(0, 1.0, 1.0), (.1, .86, .9), (.18, .9, .92), (.4, .82, .82), (.62, .62, .64), (.8, .4, .42), (.93, .2, .22), (1, .06, .08)]
        tops = [row(yt + .8 * t, .12 * kk, kk, kz) for t, kk, kz in ks]
        R = loft(tops, 'gilt')
        apex = sum(tops[-1], Vector()) / 4
        tip = m.v(apex + V(0, .02, 0))
        for i in range(3): m.f([R[-1][i], R[-1][i + 1], tip], 'gilt')
        fx = apex.x
        lathe(m, V(fx, yt + .76, zc), V(fx, yt + 1.4, zc), [(0, .1), (.2, .14), (.35, .08), (.5, .12), (.65, .06),
                                                            (.8, .08), (1, 0)], 8, 'gilt')
        # pendant: rows converging to a drop point toward the after end, clear of the port below
        zd = za + .95; yd = ya - .55
        rows = []
        for t in [0, .25, .5, .75, 1]:
            k = 1 - t ** .8
            y = ya - (ya - yd) * t ** 1.2
            r = []
            for i in range(4):
                p = P(i, ya, .1 * (1 - t))
                q = V(H.sideX(zd, y) + .3, y, zd)
                r.append(q + (V(p.x, y, p.z) - q) * k)
            rows.append(r)
        loft(rows[::-1], 'gilt')
        dp = sum(rows[-1], Vector()) / 4
        lathe(m, dp - V(0, .4, 0), dp + V(0, .02, 0), [(0, 0), (.2, .07), (.45, .05), (.7, .1), (1, .12)], 8, 'gilt')
        # windows on each face of each stage, with gilt columns at the outer corners
        for (y0, y1) in (w0, w1):
            for i in range(3):
                nl = 3 if i == 1 else 1
                def place(s, y, h, i=i):
                    a, b = P(i, y), P(i + 1, y)
                    e = (b - a); L = e.length
                    nrm = V(e.z, 0, -e.x).normalized()
                    if nrm.x < 0: nrm = -nrm
                    return a + e * (s / L) + nrm * (h + .005)
                L = (P(i + 1, (y0 + y1) / 2) - P(i, (y0 + y1) / 2)).length
                mg = .14
                wl = (L - 2 * mg - (nl - 1) * .16) / nl
                for j in range(nl):
                    sa = mg + j * (wl + .16)
                    self.light(sa, sa + wl, y0, y1, 2, 3, place=place)
                    if j:
                        self.pilaster(sa - .08, y0 - .05, y1 + .05, .12, place=place, depth=.05)
            for i in (1, 2):
                p0 = P(i, y0 - .3, .04); p1 = P(i, y1 + .3, .04)
                lathe(m, p0, p1, [(0, .07), (.06, .09), (.12, .06), (.88, .06), (.94, .09), (1, .07)], 6, 'gilt')
        # close the back above the rail (visible from inboard) with the hull side
        back = [P(0, y) for y in [ya, yt]] + [apex] + [P(3, y) for y in [yt, ya]] + [dp]
        idx = m.vs([V(p.x - .01, p.y, p.z) for p in back])
        m.f_out(idx, 'hull_side', V(10, (ya + yt) / 2, zc))


# ================================================================ DECOR


class Decor:
    def __init__(self, H, J):
        self.H, self.J, self.m = H, J, Mesh('decor')
        self.bh = J['beakhead']

    def build(self):
        m = self.m
        self.lion()
        mk = m.mark()
        self.wreaths()
        self.sheer_moulding()
        self.hancing()
        self.entry_port()
        self.head()
        self.cathead_face()
        m.mirror(mk)
        return m

    # ------------------------------------------------------------ carving on the topsides (starboard)
    def SPl(self, z0, y0):
        H = self.H
        return lambda u, v, h: H.SP(z0 + u, y0 + v, h)

    def wreath(self, z, y, rx=.56, ry=.5, tube_r=.07, n=20, mat='gilt'):
        """Laurel wreath round a port: a half-round garland hugging the side, bound into leaf bunches, with
        ribbon ties at top and bottom."""
        H, m = self.H, self.m
        sec = [math.pi * j / 4 for j in range(5)]   # half section from the surface (0) over the top to the surface (pi)
        rings, cores = [], []
        for i in range(n):
            a = 2 * math.pi * i / n
            bunch = .7 + .5 * abs(math.sin(n / 4 * a)) ** .5     # leaf bunches
            rr = tube_r * bunch
            cz, cy = z + rx * math.cos(a), y + ry * math.sin(a)
            rad = V(0, ry * math.sin(a), rx * math.cos(a)).normalized()   # radial direction in the side plane
            ring = []
            for j, sct in enumerate(sec):
                r2 = rr * (1 + .28 * math.cos(2 * sct + 3 * a * n / 8))     # leaves overlapping along a spiral
                dz, dy = -math.cos(sct) * r2 * rad.z, -math.cos(sct) * r2 * rad.y
                h = math.sin(sct) * r2 * 1.15
                ring.append(H.SP(cz + dz, cy + dy, h - .01))
            rings.append(m.vs(ring)); cores.append(H.SP(cz, cy, -.01))
        for i in range(n):
            i2 = (i + 1) % n
            A, B = rings[i], rings[i2]
            c = (cores[i] + cores[i2]) / 2
            for j in range(4):
                m.f_out([A[j], B[j], B[j + 1], A[j + 1]], mat, c)
        # ties
        for a in (math.pi / 2, -math.pi / 2):
            cz, cy = z + rx * math.cos(a), y + ry * math.sin(a)
            relief(m, oval(tube_r * 1.1, tube_r * .8, 8), self.SPl(cz, cy), tube_r * 1.6, mat, tube_r * .4)

    def port_frame(self, z, y, w, h, bw=.07):
        """Square carved frame round a waist port: bevelled gilt bars, a small shell over it and a drop under it."""
        m = self.m
        pl = self.SPl(z, y)
        a, b = w / 2 + .01, h / 2 + .01
        for q in ([(-a - bw, -b - bw), (a + bw, -b - bw), (a + bw, -b), (-a - bw, -b)],
                  [(-a - bw, b), (a + bw, b), (a + bw, b + bw), (-a - bw, b + bw)],
                  [(-a - bw, -b), (-a, -b), (-a, b), (-a - bw, b)],
                  [(a, -b), (a + bw, -b), (a + bw, b), (a, b)]):
            relief(m, q, pl, .045, 'gilt', .018)
        sh = [(.13 * math.cos(t) * (1 + .1 * math.cos(9 * t)), b + bw + .09 * math.sin(t) * (1 + .1 * math.cos(9 * t)))
              for t in [math.pi * i / 10 for i in range(11)]]
        relief(m, sh, pl, .05, 'gilt', .02)
        relief(m, xf(leaf(.16, .09, 0), 1, (0, -b - bw + .005), rot=-math.pi / 2), pl, .045, 'gilt', .02)

    def wreaths(self):
        G_ = self.J['GUNS']
        for tier, g in G_.items():
            if tier.startswith('_'): continue
            w, h = g.get('w', .78), g.get('h', .78)
            if g.get('wreaths'):
                rx, ry = w / 2 * 1.42 + .07, h / 2 * 1.42 + .07
                for z in g['z']: self.wreath(z, g['y'], rx, ry, .085 if w < .6 else .095, 24)
            elif tier == 'upper':
                for z in g['z']: self.port_frame(z, g['y'], w, h)

    def sheer_moulding(self):
        """Gilt moulding just under the rail cap, along the whole sheer and down/up every step."""
        H, m = self.H, self.m
        J = self.J
        z0, z1 = J['Z0'] + .05, self.bh['z0'] - .45
        zs = []
        z = z0
        knots = [p[0] for p in J['rail']]
        while z < z1:
            zs.append(z); z += .6
        zs += [k for k in knots if z0 < k < z1]
        zs = sorted(set(round(v, 3) for v in zs + [z1]))
        pts, outs = [], []
        for z in zs:
            y = H.rail(z) - .11
            pts.append(H.SP(z, y, 0)); outs.append(H.side_n(z, y))
        sweep(m, pts, outs, [(-.01, -.045), (.04, -.045), (.055, -.01), (.04, .03), (-.01, .045)], 'gilt')

    def hancing(self):
        """Carved scroll pieces softening each break of the sheer (poop, quarterdeck, forecastle)."""
        H, m = self.H, self.m
        r = self.J['rail']
        for i in range(len(r) - 1):
            (za, ya), (zb, yb) = r[i], r[i + 1]
            if abs(ya - yb) < 1 or zb - za > .8 or zb > self.bh['z0'] - .2: continue
            hi_aft = ya > yb
            zh = za if hi_aft else zb                  # end of the high rail
            d = 1 if hi_aft else -1                    # direction from the high side toward the low side
            yh, yl = max(ya, yb), min(ya, yb)
            L = .75 + .2 * (yh - yl)
            prof = [(-d * .06, yh + .02)]
            for k in range(1, 10):
                t = k / 9
                prof.append((d * L * t, yl + .05 + (yh - yl - .05) * math.cos(t * math.pi / 2) ** 1.3))
            prof += [(d * (L + .08), yl - .03), (-d * .06, yl - .03)]
            prof2 = [(zh + a, b) for a, b in prof]
            xs = H.sideX(zh + d * .1, yh - .3)
            relief(m, prof2, lambda u, v, h: V(xs - .09 + h, v, u), .16, 'gilt', .04, back=True)
            # a great volute at the foot, a small one at the head, and a leaf running down the scroll
            pl = lambda u, v, h: V(xs + .07 + h, v, u)
            relief(m, xf(volute(.2, 1.15, .09, .035, .05), 1, (zh + d * (L - .12), yl + .26), rot=math.pi / 2 if hi_aft else -math.pi / 2,
                         mirror=not hi_aft), pl, .08, 'gilt', .03)
            relief(m, oval(.09, .09, 8, zh + d * .1, yh - .14), pl, .07, 'gilt', .03)
            ang = -math.atan2((yh - yl) * .75, L * .8)
            relief(m, xf(leaf(L * .75, .17, .05), 1, (zh + d * .18, yh - .25), rot=ang if hi_aft else math.pi - ang, sy=1 if hi_aft else -1),
                   pl, .06, 'gilt', .03)

    def entry_port(self):
        """Decorated entering port in the waist: doors in the bulwark between two upper-deck ports, gilt pilasters,
        and a segmental pediment with a shell standing up above the rail."""
        H, m = self.H, self.m
        BM = hull_module()
        ep = self.J.get('entryPort') or (getattr(BM, 'ENTRY', None) if BM else None)
        hole = bool(ep and 'z0' in ep)                 # the hull build cuts the opening itself
        zc = ep['z'] if ep else 4.4
        hw = (ep['z1'] - ep['z0']) / 2 if hole else .36
        yd = (ep['y0'] if hole else H.deck(zc) + .05); yr = H.rail(zc)
        ytop = yr - .1
        pl = self.SPl(zc, 0)
        if not hole:   # closed doors
            relief(m, [(-hw, yd), (hw, yd), (hw, ytop - .05), (-hw, ytop - .05)], pl, .03, 'wood', 0)
            relief(m, [(-.015, yd + .05), (.015, yd + .05), (.015, ytop - .1), (-.015, ytop - .1)], pl, .045, 'dark', 0)
        else:          # a gilt head over the opening
            relief(m, [(-hw - .06, ep['y1']), (hw + .06, ep['y1']), (hw + .06, ytop), (-hw - .06, ytop)], pl, .05, 'gilt', .02)
        px = hw + .1
        for s in (-1, 1):
            relief(m, [(s * px - .07, yd), (s * px + .07, yd), (s * px + .07, ytop), (s * px - .07, ytop)], pl, .07, 'gilt', .025)
            relief(m, [(s * px - .1, yd - .06), (s * px + .1, yd - .06), (s * px + .1, yd + .04), (s * px - .1, yd + .04)], pl, .09, 'gilt', .03)
        # entablature and segmental pediment, free-standing above the rail cap
        x = H.sideX(zc, yr)
        fp = lambda u, v, h: V(x - .08 + h, v, zc + u)
        we = px + .12
        relief(m, [(-we, ytop), (we, ytop), (we, ytop + .16), (-we, ytop + .16)], fp, .2, 'gilt', .04, back=True)
        y0 = ytop + .16
        arc = [((we - .02) * math.cos(t), y0 + .32 * math.sin(t)) for t in [math.pi * i / 10 for i in range(11)]]
        relief(m, arc, fp, .16, 'gilt', .04, back=True)
        sh = [(.2 * math.cos(t) * (1 + .12 * math.cos(9 * t)), y0 + .02 + .2 * math.sin(t) * (1 + .12 * math.cos(9 * t)))
              for t in [math.pi * i / 18 for i in range(19)]]
        relief(m, sh, lambda u, v, h: fp(u, v, h + .2), .05, 'gilt', .02)
        ellipsoid(m, V(x + .02, y0 + .38, zc), (.07, .07, .07), 'gilt', seg=6, rings=4)

    # ------------------------------------------------------------ the head
    def platform(self):
        """The beakhead platform's plan [(z, half-width)] as the hull build makes it (build_manofwar.py), else a guess."""
        bh = self.bh; hz1 = bh['z1']
        BM = hull_module()
        zp0 = (BM.stem_z(bh['y']) - .2) if BM and hasattr(BM, 'stem_z') else self.J['Z1'] + .3
        return [(zp0, 1.5), ((zp0 + hz1) / 2, 1.0), (hz1 - .2, .45), (hz1, .25)]

    def head_hw(self, z):
        """Half-width of the head rails' plan: from the beakhead bulkhead corners in to the platform's edge, then
        along it to the back of the figurehead."""
        H = self.H
        z0 = self.bh['z0']
        pl = self.platform()
        if z <= pl[0][0]:
            w0 = H.sideX(z0 - .05, 5.0)
            t = (z - z0) / max(.1, pl[0][0] - z0)
            return pl[0][1] + (w0 - pl[0][1]) * (1 - t) ** 1.2
        return max(.3, lerp_table(pl, z))

    def head(self):
        """Head rails (three a side) sweeping from the bow up to the back of the figurehead, head timbers, and
        carved trailboards on the knee."""
        H, m = self.H, self.m
        bh = self.bh
        z0, yb = bh['z0'], bh['y']
        fz = bh['figurehead'][2] - .7
        rails = [  # (y at the bulkhead, y at the figurehead end, radius)
            (yb + 2.2, bh['figurehead'][1] + .55, .075), (yb + 1.3, bh['figurehead'][1] + .2, .065), (yb + .3, bh['y'] + .2, .06)]
        for k, (ya, yf, r) in enumerate(rails):
            pts = []
            for i in range(13):
                t = i / 12
                z = z0 + .02 + (fz - z0) * t
                y = ya + (yf - ya) * (1 - (1 - t) ** 1.6) - .35 * math.sin(math.pi * t) * (k < 2)
                pts.append(V(self.head_hw(z), y, z))
            tube(m, pts, r, 6, 'gilt' if k == 0 else 'wood')
            if k == 1:
                tube(m, [p + V(.04, -.1, 0) for p in pts], .045, 5, 'gilt')
        # head timbers (vertical, standing on the beakhead platform edge)
        zp0 = self.platform()[0][0]
        for t in [((zp0 + .25) + (fz - .4 - zp0 - .25) * k / 2 - z0) / (fz - z0) for k in range(3)]:
            z = z0 + (fz - z0) * t
            x = self.head_hw(z)
            ya = yb + 2.2 + (rails[0][1] - yb - 2.2) * (1 - (1 - t) ** 1.6) - .35 * math.sin(math.pi * t)
            tube(m, [V(x - .02, yb - .02, z), V(x, ya, z)], .06, 5, 'wood')
            relief(m, oval(.07, .1, 8), lambda u, v, h, x=x, z=z, y=(yb + ya) / 2: V(x + .06 + h, y + v, z + u), .05, 'gilt', .02)
        # trailboards: carved boards on the knee of the head below the beakhead
        kx = .23
        zs0 = self.J['Z1'] + .3; L = (bh['z1'] - .4) - zs0
        tb = [(0, 0), (L, .2), (L + .15, .5), (L - .1, .62), (0, .62)]
        pl = lambda u, v, h: V(kx + h, bh['y'] - .85 + v + .06 * u, zs0 + u)
        relief(m, tb, pl, .04, 'frieze', 0)
        for i in range(int(L / .8)):
            u = .35 + i * .8
            relief(m, xf(volute(.13, 1.1, .06, .025, .25), 1, (u, .3)), pl, .05, 'gilt', .02)
            relief(m, xf(leaf(.42, .12, .05), 1, (u + .12, .4), rot=.15), pl, .045, 'gilt', .02)
        sweep(m, [pl(u, .66, 0) for u in (0, L * .35, L * .7, L)], [V(1, 0, 0)] * 4, [(0, -.04), (.06, -.03), (.06, .03), (0, .04)], 'gilt')

    def cathead_face(self):
        """Lion mask on the end of the cathead (starboard; mirrored)."""
        H, m = self.H, self.m
        c = self.cat_end()
        if c is None: return
        p, d = c
        u = d.cross(V(0, 1, 0)).normalized(); w = u.cross(d).normalized()
        pl = lambda a, b, h: p + u * a + w * b + d * h
        relief(m, oval(.22, .22, 12), lambda a, b, h: pl(a, b, h - .14), .19, 'gilt', .03, back=True)   # mane disc
        relief(m, oval(.14, .13, 10, 0, .01), pl, .1, 'gilt', .04)                                       # face
        relief(m, [(-.06, -.12), (.06, -.12), (.03, -.02), (-.03, -.02)], pl, .13, 'gilt', .03)          # muzzle
        for s in (-1, 1):
            relief(m, oval(.05, .06, 6, s * .13, .13), pl, .07, 'gilt', .02)                                # ears

    def cat_end(self):
        """Where the cathead ends (starboard), and its direction. Override via J['cathead'] = [x, y, z, dx, dz]."""
        ch = self.J.get('cathead')
        if ch:
            return V(ch[0], ch[1], ch[2]), V(ch[3], 0, ch[4]).normalized()
        BM = hull_module()
        if BM and hasattr(BM, 'BOUNDS') and hasattr(BM, 'surf'):     # build_manofwar.py's catheads
            zb = BM.BOUNDS[-1]; zc0 = zb - 1.0; y0 = BM.RAIL(zc0) - .35
            p_in = V(BM.surf(zc0, y0)[0] - .9, y0, zc0)
            p_out = V(BM.surf(zb, y0)[0] + 1.25, y0 + .35, zb + 1.0)
            d = (p_out - p_in).normalized()
            return p_out + d * .3, d
        z = self.bh['z0'] - 1.4; y = self.H.rail(z) - .5
        x0 = self.H.sideX(z, y)
        d = V(math.cos(math.radians(30)), 0, math.sin(math.radians(30)))
        return V(x0, y, z) + d * 1.25, d

    def lion(self):
        """Crowned lion rampant on the head of the knee, leaping forward over the cutwater (English convention):
        body leaning forward, forepaws raised, a great mane, crown on the head, tail curled over the back."""
        m = self.m
        fx, fy, fz = self.bh['figurehead']
        o = V(0, fy, fz)
        lean = math.radians(38)
        ax = V(0, math.sin(lean), math.cos(lean))            # body axis, rising forward
        hip = o + V(0, .12, -.45)
        chest = hip + ax * 1.15
        # torso: deep chest, narrower loins
        lathe(m, hip - ax * .2, chest + ax * .12, [(0, .06), (.08, .25), (.3, .27), (.55, .3), (.8, .37), (.93, .33), (1, .18)],
              10, 'gilt', ref=(1, 0, 0), sx=.78, sy=1.0)
        # mane: a ruffled collar of locks round the neck, facing along the body
        mc = chest + ax * .12 + V(0, .06, 0)
        u, v = perp(ax, (1, 0, 0))
        seg = 18; rings = []
        for t, rin, rout, tw in [(-.3, .26, .26, 0), (-.14, .36, .52, 0), (.02, .34, .5, .17), (.14, .3, .4, .34), (.24, .2, .2, .34)]:
            ring = []
            for k in range(seg):
                a = 2 * math.pi * k / seg + tw
                rr = rout if k % 2 == 0 else rin
                ring.append(mc + ax * t + u * (math.cos(a) * rr * .9) + v * (math.sin(a) * rr))
            rings.append(m.vs(ring))
        for i in range(len(rings) - 1):
            for k in range(seg):
                k2 = (k + 1) % seg
                m.f([rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]], 'gilt')
        m.f(rings[0][::-1], 'gilt'); m.f(rings[-1], 'gilt')
        # head (looking forward, a little up), muzzle, jaw, ears, eyes
        hd = (ax + V(0, -.25, .35)).normalized()
        hc = mc + ax * .26 + V(0, .05, 0)
        ellipsoid(m, hc, (.21, .22, .23), 'gilt', d=hd, seg=10, rings=6)
        ellipsoid(m, hc + hd * .2 + V(0, -.06, 0), (.13, .11, .12), 'gilt', d=hd, seg=8, rings=4)
        ellipsoid(m, hc + hd * .14 + V(0, -.19, 0), (.1, .06, .1), 'gilt', d=hd, seg=6, rings=3)
        for s in (-1, 1):
            ellipsoid(m, hc + V(s * .14, .17, -.06), (.05, .07, .04), 'gilt', d=(0, 1, 0), seg=6, rings=3)
            ellipsoid(m, hc + hd * .17 + V(s * .08, .06, 0), (.035, .03, .03), 'dark', d=hd, seg=5, rings=2)
        # crown: a band with five fleurons (rounded, not spikes) and an arched cap
        cb = hc + V(0, .17, -.03)
        lathe(m, cb, cb + V(0, .1, 0), [(0, .17), (.5, .185), (1, .18)], 10, 'gilt')
        for k in range(5):
            a = 2 * math.pi * k / 5 + .3
            ellipsoid(m, cb + V(.17 * math.cos(a), .15, .17 * math.sin(a)), (.045, .07, .03), 'gilt',
                      d=(0, 1, 0), ref=(-math.sin(a), 0, math.cos(a)), seg=5, rings=3)
        ellipsoid(m, cb + V(0, .12, 0), (.14, .09, .14), 'gilt', d=(0, 1, 0), seg=8, rings=3)
        ellipsoid(m, cb + V(0, .25, 0), (.045, .045, .045), 'gilt', seg=5, rings=3)
        # forelegs raised forward (rampant), paws with a hint of claws
        sh_ = chest - ax * .05 + V(0, -.12, 0)
        for s, lift in ((1, .3), (-1, .08)):
            a = sh_ + V(s * .2, 0, 0)
            b = a + V(s * .04, .02 + lift * .5, .38)
            c = b + V(0, .2 + lift, .2)
            tube(m, [a, b, c], [.13, .1, .085], 7, 'gilt')
            ellipsoid(m, c + V(0, .05, .05), (.1, .09, .11), 'gilt', d=(0, .5, 1), seg=7, rings=4)
        # haunches and hind legs braced on the head of the knee
        for s in (-1, 1):
            th = hip + V(s * .19, .02, .02)
            ellipsoid(m, th, (.15, .27, .24), 'gilt', d=(0, .8, .6), seg=8, rings=5)
            knee = th + V(s * .04, -.12, .26)
            hock = th + V(s * .05, -.32, -.12)
            foot = V(s * .2, self.bh['y'] + .08, hock.z + .12)
            tube(m, [th + V(0, .05, .05), knee, hock, foot], [.13, .1, .075, .065], 6, 'gilt')
            ellipsoid(m, foot + V(0, .0, .09), (.075, .06, .13), 'gilt', d=(0, 0, 1), seg=6, rings=3)
        # tail curled up over the back, with a tuft
        t0 = hip - ax * .18 + V(0, .05, 0)
        path = [t0, t0 + V(0, -.12, -.18), t0 + V(0, .1, -.38), t0 + V(0, .45, -.36), t0 + V(0, .68, -.14), t0 + V(0, .74, .06)]
        tube(m, path, [.06, .055, .05, .045, .04, .035], 5, 'gilt')
        ellipsoid(m, path[-1] + V(0, .03, .09), (.08, .07, .13), 'gilt', d=(0, .3, 1), seg=6, rings=4)
        # the carved console it stands on (head of the knee), down to the beakhead
        top = V(0, self.bh['y'] + .08, hip.z + .05)
        lathe(m, top + V(0, -.45, -.5), top + V(0, .02, .15), [(0, .1), (.3, .2), (.75, .26), (1, .22)], 8, 'gilt', sx=1.0, sy=.6)


# ================================================================ entry point


def build(root, J):
    """Make the `stern` and `decor` objects (multi-material, game coordinates via G) parented to `root`."""
    H = Hull(J)
    sm = Stern(H, J).build()
    dm = Decor(H, J).build()
    out = [to_object(sm, root), to_object(dm, root)]
    print(f'mow_decor: stern {sm.tris()} tris, decor {dm.tris()} tris')
    return out
