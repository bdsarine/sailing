"""Costumes for the raid's men: bodies of different builds, and what they wear. Used by build_men.py.

Every look shares one skeleton, so every animation plays on every man. A look starts from Quaternius's modular body parts
and is changed in three ways, all cheap at run time:
  - its build: each part of the body is pushed in or out from its own bone (thick arms, a barrel chest, a belly, thin legs),
    which keeps the skinning sound because nothing moves along a bone, only away from it;
  - its colours: every face is repainted by where it is on the body (shirt, coat, sleeves, breeches, stockings, skin, beard
    shadow), with a little wear and grime, so a coat is the body's own torso and arms repainted, not a second layer;
  - what is added on top, kept low in polygons: coat skirts, cuffs, collars, belts, sashes, baldrics and cross-belts,
    boots with folded tops, hats, hair, beards, pistols in the belt. Each added piece takes its bone weights from the body
    beneath it, so it moves with the body; hats, beards and the like follow the head rigidly.
Heights and breadth vary per man in the game (the instance matrix), see src/land/men.ts.

Everything here is modelled in this script and original: the designs borrow the period's general dress (long coats, wide
belts, folded boots, tricornes, a regiment's white coats and coloured cuffs), no particular costume or person.
"""
import bpy, bmesh, math, re
from mathutils import Vector, Matrix
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree

ARM = None      # the shared armature
SCN = None
FRONT = Vector((0, -1, 0))   # the figures face -Y
UP = Vector((0, 0, 1))
BONE = {}       # name -> world head position at rest


def setup(scene, armature):
    global ARM, SCN
    ARM, SCN = armature, scene
    for b in armature.data.bones:
        BONE[b.name] = (armature.matrix_world @ b.matrix_local).translation.copy()


def base(name):
    return re.sub(r'\.\d+$', '', name)


def hexc(h):
    """'#rrggbb' (as it should look) to the linear colour the vertex colours hold."""
    h = h.lstrip('#'); return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))


def hash01(*a):
    x = 0
    for v in a:
        x = (x * 1000003) ^ int(v * 1000 + 7919)
    x = (x ^ (x >> 13)) * 0x5bd1e995 & 0xffffffff
    return ((x ^ (x >> 15)) & 0xffff) / 0xffff


def shade(c, k):
    return tuple(max(0., min(1., v * k)) for v in c)


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


# ---------------------------------------------------------------- bone segments (rest pose, world)
SEGS = {'Hips': 'Abdomen', 'Abdomen': 'Torso', 'Torso': 'Chest', 'Chest': 'Neck', 'Neck': 'Head',
        'Shoulder.L': 'UpperArm.L', 'UpperArm.L': 'LowerArm.L', 'LowerArm.L': 'Hand.L',
        'Shoulder.R': 'UpperArm.R', 'UpperArm.R': 'LowerArm.R', 'LowerArm.R': 'Hand.R',
        'UpperLeg.L': 'LowerLeg.L', 'LowerLeg.L': 'Foot.L', 'UpperLeg.R': 'LowerLeg.R', 'LowerLeg.R': 'Foot.R'}


def seg(b):
    a = BONE[b]
    if b in SEGS:
        return a, BONE[SEGS[b]]
    if b.startswith('Hand'):
        s = b[-1]; d = (BONE[b] - BONE['LowerArm.' + s]).normalized(); return a, a + d * .12
    if b == 'Head':
        return a, a + UP * .28
    if b.startswith('Foot'):
        return a, a + FRONT * .15
    return a, a + UP * .1


def closest_on(p, a, b):
    d = b - a; t = max(0., min(1., (p - a).dot(d) / max(1e-9, d.length_squared)))
    return a + d * t


def region(bone):
    if bone in ('Head', 'Neck'): return 'head' if bone == 'Head' else 'neck'
    if bone.startswith('Hand'): return 'hand'
    if bone.startswith('LowerArm'): return 'forearm'
    if bone.startswith('UpperArm'): return 'upperarm'
    if bone.startswith('Shoulder') or bone in ('Chest', 'Torso', 'Abdomen'): return 'torso'
    if bone in ('Hips', 'Root'): return 'hips'
    if bone.startswith('UpperLeg'): return 'thigh'
    if bone.startswith('LowerLeg'): return 'shin'
    if bone.startswith('Foot'): return 'foot'
    return 'torso'


# ---------------------------------------------------------------- the body: parts joined, built, painted
PART_IDS = {'Body': 0, 'Legs': 1, 'Feet': 2, 'Head': 3}


class Body:
    """One look's body in world space at rest: its mesh object and what the garments need to know about it."""

    def __init__(self, obj):
        self.o = obj; me = obj.data
        self.Mw = obj.matrix_world.copy(); self.Mi = self.Mw.inverted()
        gn = {g.index: g.name for g in obj.vertex_groups}
        self.vw = [{gn[g.group]: g.weight for g in v.groups if g.weight > 0 and g.group in gn} for v in me.vertices]
        self.part = [0] * len(me.polygons)
        if 'part' in me.attributes:
            a = me.attributes['part'].data
            self.part = [a[i].value for i in range(len(me.polygons))]
        self.refresh()

    def refresh(self):
        me = self.o.data
        self.P = [self.Mw @ v.co for v in me.vertices]
        bm = bmesh.new(); bm.from_mesh(me); bm.transform(self.Mw)
        bm.faces.ensure_lookup_table()
        self.bvh = BVHTree.FromBMesh(bm)
        hb = bmesh.new(); hb.from_mesh(me); hb.transform(self.Mw); hb.faces.ensure_lookup_table()
        bmesh.ops.delete(hb, geom=[f for f in hb.faces if self.part[f.index] != 3], context='FACES')
        self.hbvh = BVHTree.FromBMesh(hb)
        self.hverts = [v.co.copy() for v in hb.verts]
        bm.free(); hb.free()
        self._kd = {}
        # the head: where its eyes, crown, brow and chin are
        mats = [base(m.name) if m else '' for m in me.materials]
        eyes = [p for p in me.polygons if self.part[p.index] == 3 and mats[p.material_index].startswith('Eye') and not mats[p.material_index].startswith('Eyebrow')]
        ec = [self.Mw @ p.center for p in eyes]
        hv = self.hverts
        self.head_top = max(v.z for v in hv)
        self.head_c = Vector((0, sum(v.y for v in hv) / len(hv), 0))
        self.eye_z = sum(c.z for c in ec) / len(ec) if ec else BONE['Head'].z + .1
        self.eye_y = sum(c.y for c in ec) / len(ec) if ec else self.head_c.y - .09
        self.eyes = {'L': [c for c in ec if c.x > 0], 'R': [c for c in ec if c.x < 0]}
        front = [v for v in hv if (v - self.head_c).dot(FRONT) > .05 and v.z < self.eye_z]
        self.chin_z = min(v.z for v in front) if front else self.eye_z - .12

    def kd(self, allow=None):
        key = tuple(sorted(allow)) if allow else None
        if key not in self._kd:
            ids = [i for i, w in enumerate(self.vw) if w and (not allow or max(w, key=w.get) in allow)]
            t = KDTree(len(ids))
            for j, i in enumerate(ids):
                t.insert(self.P[i], i)
            t.balance(); self._kd[key] = t
        return self._kd[key]

    def weights_at(self, p, allow=None, k=6):
        acc = {}
        for (_, i, d) in self.kd(allow).find_n(p, k):
            f = 1 / (d + .004) ** 2
            for g, w in self.vw[i].items():
                acc[g] = acc.get(g, 0) + w * f
        return acc

    def cast(self, origin, d, head=False, dist=.6, out=False):
        """The outermost surface met coming in from `dist` out along direction d (unit) from origin: (point, normal) or None.
        out: instead the first surface met going out from origin (a limb's own skin, not the limb beside it)."""
        t = self.hbvh if head else self.bvh
        hit = t.ray_cast(origin, d, dist) if out else t.ray_cast(origin + d * dist, -d, dist)
        if hit[0] is None:
            return None
        n = hit[1] if hit[1].dot(d) > 0 else -hit[1]
        return (hit[0], n)

    def radius(self, origin, d, head=False, dist=.6, fallback=None, out=False):
        h = self.cast(origin, d, head, dist, out)
        return (h[0] - origin).length if h else fallback


def make_body(parts, look):
    """Copy and join the chosen parts: parts = {part: source object}."""
    objs = []
    for part, src in parts.items():
        o = src.copy(); o.data = src.data.copy(); SCN.collection.objects.link(o)
        a = o.data.attributes.new('part', 'INT', 'FACE')
        for i in range(len(o.data.polygons)):
            a.data[i].value = PART_IDS[part]
        objs.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = look + '_body'
    return Body(o)


def build(body, b):
    """Push each part of the body in or out from its bone. b: arms, legs, neck (radial factors), chest=(kx, ky) about the
    spine, belly (metres forward at the waist), hips (kx)."""
    if not b:
        return
    me = body.o.data
    arms, legs, neck = b.get('arms', 1), b.get('legs', 1), b.get('neck', 1)
    kx, ky = b.get('chest', (1, 1)); belly = b.get('belly', 0); hipx = b.get('hips', 1)
    spine = [BONE[n] for n in ('Hips', 'Abdomen', 'Torso', 'Chest', 'Neck')]

    def spine_at(z):
        for a, c in zip(spine, spine[1:]):
            if z <= c.z:
                t = max(0, min(1, (z - a.z) / max(1e-6, c.z - a.z))); return a + (c - a) * t
        return spine[-1]

    for i, v in enumerate(me.vertices):
        w = body.vw[i]
        if not w:
            continue
        p = body.P[i]; tot = sum(w.values()); acc = Vector((0, 0, 0))
        for g, wt in w.items():
            r = region(g)
            if r in ('upperarm', 'forearm', 'hand') or g.startswith('Shoulder') and abs(p.x) > .13:
                k = arms if r != 'hand' else 1 + (arms - 1) * .3
                a, c = seg(g); q = closest_on(p, a, c); n = q + (p - q) * k
            elif r in ('thigh', 'shin'):
                k = legs if r == 'thigh' else 1 + (legs - 1) * .8
                a, c = seg(g); q = closest_on(p, a, c); n = q + (p - q) * k
            elif r in ('torso', 'hips'):
                s = spine_at(p.z); d = p - s
                fx = kx if r == 'torso' else 1 + (hipx - 1)
                fy = ky if r == 'torso' else 1 + (ky - 1) * .5
                # the chest's breadth fades out towards the waist, where the hips' own takes over
                if r == 'torso' and p.z < 1.1:
                    t = max(0, (p.z - .98) / .12); fx = 1 + (fx - 1) * t + (hipx - 1) * (1 - t)
                n = Vector((s.x + d.x * fx, s.y + d.y * fy, p.z))
                if belly and d.dot(FRONT) > 0:
                    g2 = math.exp(-((p.z - 1.08) / .13) ** 2) * min(1, d.dot(FRONT) / .06) * (1 - min(1, abs(d.x) / .2) ** 2)
                    n += FRONT * belly * g2
            elif r == 'neck':
                a, c = seg(g); q = closest_on(p, a, c); n = q + (p - q) * neck
            else:
                n = p.copy()
            acc += n * (wt / tot)
        v.co = body.Mi @ acc
    me.update(); body.refresh()


# ---- painting
def face_info(body):
    me = body.o.data; mats = [base(m.name) if m else '' for m in me.materials]
    out = []
    for p in me.polygons:
        acc = {}
        for vi in p.vertices:
            for g, w in body.vw[vi].items():
                acc[g] = acc.get(g, 0) + w
        bone = max(acc, key=acc.get) if acc else 'Hips'
        out.append((p, body.Mw @ p.center, bone, mats[p.material_index] if p.material_index < len(mats) else '', body.part[p.index]))
    return out


def flatten_hair(body, keep=.03):
    """Press the source head's modelled hair down onto the skull, so a hat sits low and no tufts poke through it."""
    me = body.o.data; mats = [base(m.name) if m else '' for m in me.materials]
    vs = set()
    for p in me.polygons:
        if body.part[p.index] == 3 and mats[p.material_index].startswith('Hair'):
            vs.update(p.vertices)
    z0 = body.eye_z + .02; c = body.head_c
    for i in vs:
        q = body.P[i].copy()
        if q.z <= z0:
            continue
        t = min(1., (q.z - z0) / .08)
        h = Vector((q.x - c.x, q.y - c.y, 0))
        q = Vector((c.x, c.y, 0)) + h * (1 - .3 * t) + Vector((0, 0, z0 + (q.z - z0) * .55))
        me.vertices[i].co = body.Mi @ q
    me.update(); body.refresh()


def paint(body, fn):
    """fn(centre, bone, material, part, face index) -> linear colour, for every face."""
    me = body.o.data
    attr = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for p, c, bone, mat, part in face_info(body):
        col = fn(c, bone, mat, part, p.index)
        for li in p.loop_indices:
            attr.data[li].color = (*col, 1)
    me.color_attributes.active_color = attr


# ---------------------------------------------------------------- added pieces
class Piece:
    """A mesh built in world space: vertices, faces with colours, and per vertex either fixed weights or 'take them from
    the body'. Finished into an object bound to the armature."""

    def __init__(self, name):
        self.name = name; self.V = []; self.F = []; self.C = []; self.W = []

    def v(self, p, w=None):
        self.V.append(Vector(p)); self.W.append(w); return len(self.V) - 1

    def f(self, idx, col):
        self.F.append(tuple(idx)); self.C.append(col)

    def grid(self, rows, col, closed=True, both=False, lining=None, w=None):
        """Quads between consecutive rows of points (each row a list of Vectors, all the same length). col(i, j) or a colour.
        both: also the inside, facing in, in the lining colour (or darker)."""
        ids = [[self.v(p, w(i, j, p) if callable(w) else w) for j, p in enumerate(r)] for i, r in enumerate(rows)]
        if both:   # the inside: its own vertices, a few millimetres in (towards each row's middle), so the two never fight
            inner = []
            for i, r in enumerate(rows):
                c = sum(r, Vector()) / len(r)
                inner.append([self.v(p + (c - p).normalized() * .004, self.W[ids[i][j]]) for j, p in enumerate(r)])
        n = len(rows[0]); m = n if closed else n - 1
        for i in range(len(rows) - 1):
            for j in range(m):
                a, b, c, d = ids[i][j], ids[i][(j + 1) % n], ids[i + 1][(j + 1) % n], ids[i + 1][j]
                cc = col(i, j) if callable(col) else col
                self.f((a, b, c, d), cc)
                if both:
                    a, b, c, d = inner[i][j], inner[i][(j + 1) % n], inner[i + 1][(j + 1) % n], inner[i + 1][j]
                    self.f((d, c, b, a), lining or shade(cc, .55))
        return ids

    def box(self, centre, x, y, z, size, col, w=None):
        """An oriented box: centre, unit axes x, y, z, size (sx, sy, sz)."""
        sx, sy, sz = (s / 2 for s in size)
        c = [self.v(centre + x * a * sx + y * b * sy + z * e * sz, w) for e in (-1, 1) for b in (-1, 1) for a in (-1, 1)]
        for q in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
            self.f([c[i] for i in q], col)

    def tube(self, pts, radius, col, n=6, w=None, cap=True):
        """A tube along a polyline; radius a number or a function of t (0..1)."""
        rows = []
        for i, p in enumerate(pts):
            t = i / max(1, len(pts) - 1)
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            u = d.cross(UP if abs(d.z) < .9 else FRONT).normalized(); v = d.cross(u)
            r = radius(t) if callable(radius) else radius
            rows.append([p + (u * math.cos(a) + v * math.sin(a)) * r for a in (2 * math.pi * k / n for k in range(n))])
        ids = self.grid(rows, col, w=w)
        if cap:
            self.f(list(reversed(ids[0])), col if not callable(col) else col(0, 0)); self.f(ids[-1], col if not callable(col) else col(0, 0))

    def finish(self, body, allow=None):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([tuple(p) for p in self.V], [], self.F); me.validate(clean_customdata=False)
        o = bpy.data.objects.new(self.name, me); SCN.collection.objects.link(o)
        attr = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        for p in me.polygons:
            c = self.C[p.index] if p.index < len(self.C) else (1, 0, 1)
            for li in p.loop_indices:
                attr.data[li].color = (*c, 1)
        me.color_attributes.active_color = attr
        groups = {}
        for i, (p, w) in enumerate(zip(self.V, self.W)):
            if w is None:
                w = body.weights_at(p, allow)
            elif isinstance(w, str):
                w = {w: 1.}
            top = sorted(w.items(), key=lambda kv: -kv[1])[:4]; s = sum(x for _, x in top) or 1
            for g, x in top:
                if x / s < .01:
                    continue
                vg = groups.get(g) or o.vertex_groups.new(name=g); groups[g] = vg
                vg.add([i], x / s, 'REPLACE')
        o.parent = ARM; o.matrix_parent_inverse = ARM.matrix_world.inverted()
        o.matrix_world = Matrix.Identity(4)
        md = o.modifiers.new('arm', 'ARMATURE'); md.object = ARM
        return o


# ---- measuring the body for a ring of cloth
def ring_around(body, centre, u, v, n, margin, head=False, fallback=.1, dist=.6, span=None, out=False):
    """Points round the body's cross-section through `centre` in the plane of u, v: each the outermost surface plus a margin.
    span: (a0, a1) radians for an open ring; else the whole way round."""
    pts, rs = [], []
    a0, a1 = span if span else (0, 2 * math.pi)
    cnt = n if not span else n + 1
    for k in range(cnt):
        a = a0 + (a1 - a0) * k / (n if not span else n)
        d = (u * math.cos(a) + v * math.sin(a)).normalized()
        r = body.radius(centre, d, head, dist, out=out)
        rs.append(r)
    known = [r for r in rs if r is not None] or [fallback]
    for k, r in enumerate(rs):
        if r is None:   # a gap (between the legs): the nearest known radius either side
            r = min(known) if not known else sorted(known)[len(known) // 2]
        a = a0 + (a1 - a0) * k / (n if not span else n)
        d = (u * math.cos(a) + v * math.sin(a)).normalized()
        pts.append(centre + d * (r + margin))
    return pts


X, Y = Vector((1, 0, 0)), Vector((0, 1, 0))


def neck_ring(body, z, margin, n=12, span=None, rmax=.075):
    fa = front_angle(); a0, a1 = span if span else (0, 2 * math.pi); cnt = n + 1 if span else n
    c = Vector((0, BONE['Neck'].y, BONE['Neck'].z)); out = []
    for k in range(cnt):
        a = fa + a0 + (a1 - a0) * k / n; d = Vector((math.cos(a), math.sin(a), 0))
        r = body.radius(c, d, dist=.12, fallback=.055) or .055
        out.append(Vector((0, c.y, z)) + d * (min(max(r, .045), rmax) + margin))
    return out


def front_angle():
    return math.atan2(FRONT.y, FRONT.x)   # in the X, Y plane


def spine_point(z):
    pts = [BONE[n] for n in ('Hips', 'Abdomen', 'Torso', 'Chest', 'Neck')]
    for a, c in zip(pts, pts[1:]):
        if z <= c.z:
            t = max(0, min(1, (z - a.z) / max(1e-6, c.z - a.z))); return Vector((0, a.y + (c.y - a.y) * t, z))
    return Vector((0, pts[-1].y, z))


def band(body, z, h, col, margin=.012, n=20, span=None, w=None, trim=None):
    """A belt or sash round the trunk at height z (centre), h tall."""
    rows = [ring_around(body, spine_point(zz), X, Y, n, margin + (.002 if zz > z else 0), span=span) for zz in (z - h / 2, z + h / 2)]
    p = Piece('band')
    p.grid(rows, col, closed=span is None, w=w)
    return p


def limb_band(body, bone, t, h, col, margin=.01, flare=0., n=10, out=None):
    """A ring round a limb at fraction t along its bone (cuff, bracer, boot top). flare widens the far edge."""
    a, c = seg(bone); d = (c - a).normalized(); centre = a + (c - a) * t
    u = d.cross(UP if abs(d.z) < .9 else FRONT).normalized(); v = d.cross(u)
    rows = []
    for k, off in enumerate((-h / 2, h / 2)):
        cc = centre + d * off
        rows.append(ring_around(body, cc, u, v, n, margin + (flare if k == 1 else 0), dist=.2, out=True))
    p = out or Piece('limb')
    p.grid(rows, col, both=True)
    return p


def skirt(body, z_top, z_bot, col, lining, flare=.35, n=22, open_front=.5, open_hem=1.0, margin=.02, rows=5, trim=None, grime=.0):
    """The skirts of a coat, from the waist down; open at the front (radians either side), the opening widening to the hem."""
    fa = front_angle()
    c0 = spine_point(z_top)

    def angles_at(t):
        o = open_front + (open_hem - open_front) * t ** 1.2
        return [fa + o + (2 * math.pi - 2 * o) * k / n for k in range(n + 1)]

    def r_top(a):
        d = Vector((math.cos(a), math.sin(a), 0))
        return (body.radius(c0, d, fallback=.16) or .16) + margin
    # down the legs: wide enough to clear the thighs at every height, flaring towards the hem
    R = []
    for i in range(rows):
        t = i / (rows - 1); z = z_top + (z_bot - z_top) * t
        c = spine_point(min(z, BONE['Hips'].z)); c.z = z
        ring = []
        for a in angles_at(t):
            r0 = r_top(a)
            d = Vector((math.cos(a), math.sin(a), 0))
            need = body.radius(c, d, fallback=0) or 0
            r = max(r0 * (1 + flare * t ** 1.3), need + margin)
            # the skirts hang a little back from the hips
            ring.append(c + d * r + Vector((0, -FRONT.y * .02 * t, 0)))
        R.append(ring)
    kneez = BONE['LowerLeg.L'].z

    def wts(i, j, p):
        t = i / (rows - 1)
        side = max(-1, min(1, p.x / .12)); l = .5 + .5 * side
        hip = max(.25, 1 - .85 * t ** .9) if t > 0 else 1.
        legw = 1 - hip
        w = {'Hips': hip, 'UpperLeg.L': legw * l, 'UpperLeg.R': legw * (1 - l)}
        if p.z < kneez + .08:   # below the knee the hem moves a little with the shin
            s = min(1, (kneez + .08 - p.z) / .2) * .3
            for sd, share in (('L', l), ('R', 1 - l)):
                w['LowerLeg.' + sd] = legw * share * s; w['UpperLeg.' + sd] *= (1 - s)
        return w

    def colr(i, j):
        t = i / (rows - 1); c = shade(col, 1 - grime * t)
        return shade(c, .92 + .16 * hash01(i, j, 3))

    pc = Piece('skirt')
    pc.grid(R, colr, closed=False, both=True, lining=lining, w=wts)
    if trim:   # a darker or coloured hem
        hem = [p + Vector((0, 0, -.025)) for p in R[-1]]
        hem2 = [p + (p - spine_point(p.z)).normalized() * .004 for p in R[-1]]
        pc.grid([hem2, hem], trim, closed=False, both=True, w=lambda i, j, p: wts(rows - 1, j, p))
    return pc


def strap(body, ctrl, width, col, margin=.012, steps=24, buckle=None, both_sides=False):
    """A strap laid over the body along control points (each projected onto the surface from the spine): a baldric,
    cross-belt or bandolier. buckle: (t, colour) a square plate at fraction t."""
    pts = []
    for i in range(steps + 1):
        t = i / steps * (len(ctrl) - 1); k = min(int(t), len(ctrl) - 2); u = t - k
        p = ctrl[k] + (ctrl[k + 1] - ctrl[k]) * u
        s = spine_point(p.z); d = Vector((p.x - s.x, p.y - s.y, 0))
        if d.length < 1e-4:
            continue
        hit = body.cast(s, d.normalized(), dist=.5)
        q = hit[0] + hit[1] * margin if hit else p
        pts.append((q, hit[1] if hit else d.normalized()))
    pc = Piece('strap'); rows = [[], []]
    for i, (q, n) in enumerate(pts):
        tan = (pts[min(i + 1, len(pts) - 1)][0] - pts[max(i - 1, 0)][0]).normalized()
        side = tan.cross(n).normalized()
        rows[0].append(q - side * width / 2); rows[1].append(q + side * width / 2)
    pc.grid([rows[0], rows[1]], col, closed=False)
    if buckle:
        t, bc = buckle; i = int(t * (len(pts) - 1)); q, n = pts[i]
        tan = (pts[min(i + 1, len(pts) - 1)][0] - pts[max(i - 1, 0)][0]).normalized()
        pc.box(q + n * .006, tan, tan.cross(n).normalized(), n, (width * 1.3, width * 1.3, .012), bc)
    return pc


# ---- the head
def head_rows(body, z_levels, span, n, margin, push=None):
    """Rows round the head at heights z (horizontal rays from the head's axis), over an angle span about the front."""
    fa = front_angle(); rows = []
    for z in z_levels:
        row = []
        for k in range(n + 1):
            a = fa + span[0] + (span[1] - span[0]) * k / n
            c = Vector((0, body.head_c.y, z(a - fa) if callable(z) else z))
            d = Vector((math.cos(a), math.sin(a), 0))
            r = body.radius(c, d, head=True, dist=.4)
            row.append((c, d, r, a))
        known = [r for *_, r, _ in row if r]
        med = sorted(known)[len(known) // 2] if known else .09
        out = []
        for c, d, r, a in row:
            rr = (r if r else med) + margin
            p = c + d * rr
            if push:
                p = push(p, z, a)
            out.append(p)
        rows.append(out)
    return rows


def dome(body, n=14, margin=.012, brow=.035, back_drop=.06, lift=0., squash=1.):
    """A cap of cloth over the skull: from a line round the brow (lower at the back) up to the crown."""
    fa = front_angle(); top = body.head_top; c = Vector((0, body.head_c.y, (body.eye_z + top) / 2))
    rows = []
    for e in range(5):
        row = []
        for k in range(n):
            a = fa + 2 * math.pi * k / n
            back = (1 - math.cos(a - fa)) / 2   # 0 at the front, 1 at the back
            z0 = body.eye_z + brow - back_drop * back
            el = e / 4
            # point on a ray from the centre: elevation from the brow line up to straight up
            zz = z0 + (top + .02 - z0) * el
            d = Vector((math.cos(a) * (1 - el ** 2) ** .5, math.sin(a) * (1 - el ** 2) ** .5, 0))
            if e == 4:
                row.append(Vector((0, c.y, top + margin + lift)))
                continue
            cc = Vector((0, c.y, zz))
            r = body.radius(cc, d.normalized(), head=True, dist=.4) or .09
            p = cc + d.normalized() * (r + margin) * (1 - .05 * el)
            p.z += lift * el
            row.append(p)
        rows.append(row)
    return rows


def crown_rows(body, levels, n):
    """Rings for a hat's crown: (z, radius) levels, each widened where the head (hair and all) is wider."""
    fa = front_angle(); rows = []
    for zz, rr in levels:
        row = []
        for k in range(n):
            a = fa + 2 * math.pi * k / n; d = Vector((math.cos(a), math.sin(a), 0)); c = Vector((0, body.head_c.y, zz))
            r = body.radius(Vector((0, body.head_c.y, min(zz, body.head_top - .01))), d, head=True, dist=.3) or 0
            row.append(c + d * max(rr, r + .01))
        rows.append(row)
    return rows


def hat_tricorne(body, felt, trim=None, scale=1., cockade=None):
    pc = Piece('tricorne'); fa = front_angle()
    z0 = body.eye_z + .05; r0 = .104 * scale; n = 30
    crown_top = body.head_top + .035
    rows = crown_rows(body, ((z0, r0 + .004), (crown_top - .02, r0 * .96), (crown_top, r0 * .8)), n)
    pc.grid(rows, felt, w='Head')
    cap = [pc.v(p, 'Head') for p in rows[-1]]; pc.f(cap, shade(felt, 1.05))
    # the brim, cocked up on three sides: its corners stick out at the front and back corners, the sides between rise as walls
    corners = [fa, fa + math.radians(128), fa - math.radians(128)]
    inner, mid, outer = [], [], []
    for k in range(n):
        a = fa + 2 * math.pi * k / n
        cr = max(math.cos(a - c) for c in corners); cr = max(0, cr) ** 5
        d = Vector((math.cos(a), math.sin(a), 0)); c = Vector((0, body.head_c.y, z0))
        inner.append(c + d * (r0 + .002) + Vector((0, 0, -.004)))
        mid.append(c + d * (r0 + (.035 + .06 * cr) * scale) + Vector((0, 0, -.006)))
        # walls stand nearly upright against the crown; the three corners jut out low
        outer.append(c + d * (r0 + (.05 + .1 * cr) * scale) + Vector((0, 0, (.105 - .085 * cr) * scale)))
    pc.grid([inner, mid, outer], felt, both=True, lining=shade(felt, .7), w='Head')
    if trim:
        edge = [p + Vector((0, 0, .012)) for p in outer]
        pc.grid([outer, edge], trim, both=True, w='Head')
    if cockade:
        d = Vector((math.cos(fa - .9), math.sin(fa - .9), 0)); p = Vector((0, body.head_c.y, z0 + .045)) + d * (r0 + .06)
        pc.box(p, d.cross(UP).normalized(), UP, d, (.04, .04, .012), cockade, w='Head')
    return pc


def hat_slouch(body, felt, band_col=None, scale=1., pinned=1, feather=None, droop=.03):
    """A broad soft hat; one side pinned up (pinned=+1 left, -1 right, 0 none), and perhaps a plume."""
    pc = Piece('slouch'); fa = front_angle(); n = 24
    z0 = body.eye_z + .045; r0 = .106 * scale; top = body.head_top + .03
    rows = crown_rows(body, ((z0, r0 + .004), (top - .035, r0 * .97), (top, r0 * .72)), n)
    pc.grid(rows, lambda i, j: band_col if (band_col and i == 0) else felt, w='Head')
    pc.f([pc.v(p, 'Head') for p in rows[-1]], shade(felt, 1.05))
    inner, outer = [], []
    for k in range(n):
        a = fa + 2 * math.pi * k / n; d = Vector((math.cos(a), math.sin(a), 0)); c = Vector((0, body.head_c.y, z0))
        side = d.x * pinned
        up = max(0, side) ** 2 * .17 * scale if pinned else 0
        R = r0 + .13 * scale * (1 - .45 * max(0, side) ** 2 if pinned else 1)
        inner.append(c + d * (r0 + .002) + Vector((0, 0, -.004)))
        dr = -droop * (1 - max(0, side)) * (1 + .4 * max(0, -d.dot(FRONT)))
        outer.append(c + d * R + Vector((0, 0, dr + up)))
    pc.grid([inner, outer], felt, both=True, lining=shade(felt, .7), w='Head')
    if feather:
        base_p = Vector((pinned * (r0 + .02), body.head_c.y + .02, z0 + .05))
        pts = [base_p + Vector((pinned * .02 * t, .16 * t, .08 * t - .1 * t * t)) for t in (0, .33, .66, 1)]
        pc.tube(pts, lambda t: .022 * (1 - t * .7), feather, n=4, w='Head')
    return pc


def hat_cap(body, col, flop=.07):
    """A knitted cap pulled down, its top flopped over to one side."""
    rows = dome(body, n=14, margin=.014, brow=.03, back_drop=.035, lift=.035)
    pc = Piece('cap'); pc.grid(rows[:-1], col, w='Head')
    tip = rows[-1][0] + Vector((.05, .04, flop * .3))
    for j in range(len(rows[-2])):
        a, b = rows[-2][j], rows[-2][(j + 1) % len(rows[-2])]
        pc.f([pc.v(a, 'Head'), pc.v(b, 'Head'), pc.v(tip, 'Head')], shade(col, .95))
    # turned-up edge
    edge = [p + (p - Vector((0, body.head_c.y, p.z))).normalized() * .01 for p in rows[0]]
    pc.grid([rows[0], edge, [p + Vector((0, 0, .03)) for p in edge]], shade(col, .85), w='Head')
    return pc


def hat_scarf(body, col, tails=True, wrap=False):
    """A head-scarf tied at the back, its ends hanging; wrap: a fuller wrapped cloth."""
    m = .028 if wrap else .011
    rows = dome(body, n=14, margin=m, brow=.035 if not wrap else .05, back_drop=.075, lift=-.01 if wrap else 0)
    pc = Piece('scarf')

    def cl(i, j):
        return shade(col, .9 + .2 * hash01(i, j, 9))
    pc.grid(rows[:-1], cl, w='Head')
    tip = rows[-1][0]
    for j in range(len(rows[-2])):
        a, b = rows[-2][j], rows[-2][(j + 1) % len(rows[-2])]
        pc.f([pc.v(a, 'Head'), pc.v(b, 'Head'), pc.v(tip, 'Head')], col)
    if wrap:   # a roll round the brow
        roll = [p + (p - Vector((0, body.head_c.y, p.z))).normalized() * .012 for p in rows[0]]
        pc.grid([rows[0], [p + Vector((0, 0, -.01)) for p in roll], [p + Vector((0, 0, .035)) for p in roll], rows[1]], shade(col, .85), w='Head')
    if tails:   # the knot and two ends down the nape
        back = -FRONT; k = Vector((0, body.head_c.y, body.eye_z - .02)) + back * (.1 + m)
        pc.box(k, X, UP, back, (.05, .04, .03), shade(col, .9), w='Head')
        for s in (-1, 1):
            pts = [k + X * s * .01, k + X * s * .025 + back * .02 + UP * -.06, k + X * s * .03 + back * .035 + UP * -.13]
            pc.tube(pts, .013, shade(col, .9), n=4, w=lambda i, j, p: {'Head': .7, 'Neck': .3} if p.z < body.chin_z else 'Head')
    return pc


def hair_long(body, col, length=.2, n=14, tie=False, locs=0):
    """Hair to the shoulders (or tied back in a queue): a fall of hair from the crown down the back and sides."""
    pc = Piece('hair'); fa = front_angle()
    rows = dome(body, n=n, margin=.008, brow=.05, back_drop=.0)
    # keep the forehead clear: the front of each row is cut away below the crown
    pc.grid(rows[1:-1], lambda i, j: shade(col, .9 + .2 * hash01(i, j, 5)), w='Head')
    tip = rows[-1][0]
    for j in range(n):
        a, b = rows[-2][j], rows[-2][(j + 1) % n]
        pc.f([pc.v(a, 'Head'), pc.v(b, 'Head'), pc.v(tip, 'Head')], col)
    z1 = BONE['Neck'].z + .02
    if locs:
        for k in range(locs):
            a = fa + math.radians(70) + math.radians(220) * k / (locs - 1)
            d = Vector((math.cos(a), math.sin(a), 0))
            s = Vector((0, body.head_c.y, body.eye_z + .02)) + d * .085
            L = length * (.8 + .4 * hash01(k, 3))
            pts = [s + d * .015 * t + Vector((0, 0, -L * t)) for t in (0, .35, .7, 1)]
            pc.tube(pts, .012, shade(col, .9 + .2 * hash01(k, 1)), n=4,
                    w=lambda i, j, p: 'Head' if p.z > z1 + .05 else {'Head': .5, 'Neck': .3, 'Chest': .2})
        return pc
    if tie:   # a queue: a short tube down the nape, bound
        back = -FRONT; s = Vector((0, body.head_c.y, body.eye_z - .02)) + back * .1
        pts = [s, s + back * .02 + UP * -.07, s + back * .03 + UP * -.15]
        pc.tube(pts, lambda t: .018 * (1 - .4 * t), col, n=5, w=lambda i, j, p: 'Head' if i == 0 else {'Head': .5, 'Neck': .3, 'Chest': .2})
        pc.box(s + UP * -.04 + back * .01, X, UP, back, (.03, .02, .03), hexc('#3a2a1c'), w='Head')
        return pc
    # a curtain from the brow line at the sides and back, falling to the shoulders, open over the face
    span = (math.radians(80), math.radians(280))
    zs = [body.eye_z + .02, body.eye_z - .05, body.chin_z, BONE['Neck'].z, BONE['Neck'].z - length * .5]
    hr = head_rows(body, zs[:3], span, 12, .012)
    lower = []
    for z in zs[3:]:
        c = Vector((0, body.head_c.y + .01, z)); row = []
        for k in range(13):
            a = fa + span[0] + (span[1] - span[0]) * k / 12; d = Vector((math.cos(a), math.sin(a), 0))
            r = body.radius(c, d, dist=.15, fallback=.07) or .07
            row.append(c + d * (min(max(r, .075), .1) + .014))
        lower.append(row)
    rows2 = hr + lower

    def w(i, j, p):
        if p.z > BONE['Neck'].z + .06:
            return 'Head'
        return body.weights_at(p, ('Head', 'Neck', 'Chest', 'Shoulder.L', 'Shoulder.R'))
    pc.grid(rows2, lambda i, j: shade(col, .85 + .25 * hash01(i, j, 7)), closed=False, both=True, w=w)
    return pc


def beard(body, col, kind='full', length=.05):
    """full: cheeks, jaw and chin down onto the throat; goatee: the chin; short: a close beard; braided: full with a plait."""
    fa = front_angle(); pc = Piece('beard')
    if kind == 'moustache':
        z = body.eye_z - .075
        rows = head_rows(body, [z + .008, z - .008], (-.55, .55), 6, .006)
        pc.grid(rows, col, closed=False, both=True, w='Head')
        return pc
    span = (-1.25, 1.25) if kind in ('full', 'braided', 'short') else (-.5, .5)
    top = body.eye_z - (.035 if kind != 'goatee' else .1)
    dip = lambda a: max(0., math.cos(a)) ** 2
    mouth = body.eye_z - .1                       # the bottom lip: the beard's top edge comes down to it at the front
    zs = [lambda a: top + (mouth - top) * dip(a), lambda a: (top + (mouth - top) * dip(a) + body.chin_z) / 2, body.chin_z + .005]
    thick = .008 if kind == 'short' else .014
    rows = head_rows(body, zs, span, 10, thick)
    # below the chin: the beard hangs, narrowing
    last = rows[-1]; L = length if kind != 'short' else .015
    for s in (1, 2):
        t = s / 2
        cen = sum(last, Vector()) / len(last)
        rows.append([cen + (p - cen) * (1 - .45 * t) + FRONT * .015 * t + Vector((0, 0, -L * t)) for p in last])
    pc.grid(rows, lambda i, j: shade(col, .85 + .25 * hash01(i, j, 11)), closed=False, both=True, w='Head')
    if kind != 'goatee':   # a moustache over the lip
        z = body.eye_z - .072
        m = head_rows(body, [lambda a: z + .006 - .012 * abs(a), lambda a: z - .01 - .03 * abs(a) ** 1.5], (-.62, .62), 6, .009)
        pc.grid(m, col, closed=False, both=True, w='Head')
    if kind == 'braided':
        tip = sum(rows[-1], Vector()) / len(rows[-1])
        pts = [tip, tip + Vector((0, 0, -.05)), tip + Vector((0, -.005, -.1))]
        pc.tube(pts, .012, shade(col, .9), n=4, w='Head')
        pc.box(pts[-1] + Vector((0, 0, .01)), X, Y, UP, (.022, .022, .015), hexc('#8a6a2a'), w='Head')
    return pc


# ---- weapons and kit about the waist
def pistol(pc, at, d, col_wood, col_iron, w=None):
    """A flintlock pistol, barrel along d, butt down."""
    s = d.cross(UP).normalized(); up = s.cross(d).normalized()
    pc.box(at + d * .1, d, s, up, (.2, .022, .024), col_iron, w=w)
    pc.box(at - d * .02 - up * .04, (d - up).normalized(), s, (d + up).normalized(), (.1, .03, .045), col_wood, w=w)


# ---------------------------------------------------------------- dressing one look
def skin_tone(s):
    return hexc({'fair': '#e0b38f', 'ruddy': '#d49a7a', 'olive': '#b98a62', 'tan': '#a8744c', 'brown': '#7a4e32', 'dark': '#4f3122'}.get(s, s))


def dress(look, spec, parts):
    """Build one look: returns the list of objects to join (the body first)."""
    body = make_body(parts, look)
    build(body, spec.get('build'))
    S = dict(spec)
    skin = skin_tone(S.get('skin', 'tan'))
    hair = hexc(S.get('hair', '#2a1d14'))
    shirt = hexc(S.get('shirt', '#d8cfb8'))
    coat = hexc(S['coat']) if S.get('coat') else None
    vest = hexc(S['vest']) if S.get('vest') else None
    facing = hexc(S['facing']) if S.get('facing') else None
    pants = hexc(S.get('pants', '#4a4034'))
    stock = hexc(S['stockings']) if S.get('stockings') else None
    boots = hexc(S['boots']) if S.get('boots') else None
    shoes = hexc(S.get('shoes', '#2e231b'))
    sleeves = S.get('sleeves', 'shirt')        # shirt, rolled, bare, coat
    grime = S.get('grime', .15)
    opening = S.get('opening', .055)            # half width of the coat's open front at the chest
    collar_open = S.get('neck', .045)           # the shirt's open neck
    frog = hexc(S['frogging']) if S.get('frogging') else None
    stubble = S.get('stubble', 0)
    patch = S.get('eyepatch')
    bald = S.get('bald', False)
    kneez = BONE['LowerLeg.L'].z

    def wear(c, p, i):
        n = hash01(round(p.x * 40), round(p.y * 40), round(p.z * 40), i % 3)
        k = 1 - grime * (.5 * n + .5 * max(0, (1.0 - p.z) / 1.0))
        return shade(c, k * (.96 + .08 * hash01(i)))

    def col(c, bone, mat, part, i):
        r = region(bone); d = c - spine_point(c.z); fr = d.dot(FRONT)
        if part == 3 and r != 'head' and c.z < BONE['Neck'].z - .01:
            part = 0   # the source head reaches down over the collarbones: that is shirt
        if r == 'neck' and part != 3 and (c.z < BONE['Neck'].z - .01 or abs(d.x) > .07):
            r = 'torso'   # the base of the neck and the top of the shoulders are clothes
        if part == 3 or r == 'head':
            if mat.startswith('Eyebrow'):
                return shade(hair, .8)
            if mat.startswith('Eye'):
                return (.02, .02, .02) if patch else hexc('#2e2620')
            if mat.startswith('Hair') or mat.startswith('Moustache'):
                return shade(hair, .9 + .15 * hash01(i)) if not bald else mix(skin, hair, .35)
            if mat.startswith('Earring'):
                return hexc('#b8902e')
            if mat in ('Beige', 'Red', 'Worker_Yellow'):   # a modelled hat on the source head: hair now
                return shade(hair, .9)
            k = skin
            if stubble and c.z < S.get('_eye_z', 9) - .045 and (c - body.head_c).dot(FRONT) > -.02:
                k = mix(skin, hair, stubble)
            if patch:
                ex = [e for e in body.eyes[patch]]
                if ex:
                    e = sum(ex, Vector()) / len(ex)
                    if (c - e).length < .028:
                        return hexc('#141210')
                    # the strap: a band round the head through the eye, rising to the back
                    side = 1 if patch == 'L' else -1
                    zl = e.z + (c.x * side) * .25 + max(0, -(c - body.head_c).dot(FRONT)) * .25
                    if abs(c.z - zl) < .007 and (c - e).length > .02:
                        return hexc('#1c1814')
            return shade(k, .95 + .1 * hash01(i))
        if r == 'neck':
            if S.get('cravat'):
                return hexc(S['cravat'])
            return skin
        if r == 'hand':
            return shade(skin, .95)
        if r in ('torso',):
            op = opening + max(0., c.z - 1.26) * .2
            if coat and abs(d.x) > op or coat and fr < .02:
                if facing and abs(d.x) < op + .035 and fr > 0:
                    return wear(facing, c, i)
                if frog and fr > 0 and abs(d.x) < op + .08 and 1.05 < c.z < 1.4 and (c.z * 16) % 1 < .4:
                    return wear(frog, c, i)
                return wear(coat, c, i)
            if vest and (abs(d.x) > .012 or fr < .02):
                return wear(vest, c, i)
            if fr > 0 and c.z > 1.28 and abs(d.x) < collar_open * min(1., (c.z - 1.28) / .18):
                return skin
            if S.get('striped') and (c.z * 14) % 1 < .5:
                return wear(hexc(S['striped']), c, i)
            return wear(shirt, c, i)
        if r in ('upperarm', 'forearm'):
            if sleeves == 'coat' and coat:
                return wear(coat, c, i)
            if sleeves == 'bare' or sleeves == 'rolled' and r == 'forearm':
                return shade(skin, .97)
            if S.get('striped'):
                return wear(hexc(S['striped']) if (abs(c.x) * 14) % 1 < .5 else shirt, c, i)
            return wear(shirt, c, i)
        if r == 'hips':
            if coat and fr < .0:
                return wear(coat, c, i)
            return wear(pants, c, i)
        if r == 'thigh':
            return wear(pants, c, i)
        if r == 'shin':
            if boots:
                return wear(boots, c, i)
            if stock and c.z < kneez + .02:
                return wear(stock, c, i)
            if S.get('barefoot') and c.z < kneez - .12:
                return skin
            return wear(pants, c, i)
        if r == 'foot':
            if S.get('barefoot'):
                return skin
            return wear(boots or shoes, c, i)
        return wear(shirt, c, i)

    S['_eye_z'] = body.eye_z
    if S.get('hat') or S.get('bald'):
        flatten_hair(body)
    paint(body, col)
    objs = [body.o]
    add = lambda pc, allow=None: objs.append(pc.finish(body, allow))
    fa = front_angle()

    # the coat's skirts, collar and cuffs
    if coat:
        z_top = BONE['Hips'].z + .1
        add(skirt(body, z_top, S.get('hem', .42), wear(coat, Vector((0, 0, .8)), 0), shade(coat, .5), flare=S.get('flare', .35),
                  open_front=S.get('skirt_open', .4), open_hem=S.get('skirt_hem_open', 1.3), trim=hexc(S['trim']) if S.get('trim') else None, grime=grime))
        if sleeves == 'coat':
            cuff = facing or shade(coat, .85)
            for s in 'LR':
                add(limb_band(body, 'LowerArm.' + s, .84, .07, cuff, margin=.012, flare=.022))
        if S.get('collar', True):
            n = Piece('collar')
            rows = [neck_ring(body, z, .014 + k * .01, span=(.7, 2 * math.pi - .7)) for k, z in enumerate((BONE['Neck'].z - .05, BONE['Neck'].z + .005))]
            n.grid(rows, shade(facing or coat, .95), closed=False, both=True)
            add(n)
        if S.get('buttons', True):   # brass buttons down the coat's front edges
            pc = Piece('buttons'); bc = hexc(S.get('button', '#a88a3e'))
            for s in (-1, 1):
                for k in range(6):
                    z = 1.38 - k * .065; c = spine_point(z); dd = Vector((s * (opening + .022), -1, 0)).normalized()
                    hit = body.cast(c, dd, dist=.4)
                    if hit:
                        pc.box(hit[0] + hit[1] * .006, X, UP, hit[1], (.016, .016, .01), bc)
            add(pc)
    elif vest:
        pc = Piece('vbuttons'); bc = hexc(S.get('button', '#8a7a5a'))
        for k in range(5):
            z = 1.3 - k * .06; hit = body.cast(spine_point(z), FRONT, dist=.4)
            if hit:
                pc.box(hit[0] + hit[1] * .004, X, UP, hit[1], (.012, .012, .008), bc)
        add(pc)
    if sleeves == 'rolled':
        for s in 'LR':
            add(limb_band(body, 'LowerArm.' + s, .12, .05, wear(shirt, Vector((0, 0, 1.3)), 1), margin=.012, flare=.006))
    if S.get('bracers'):
        for s in 'LR':
            add(limb_band(body, 'LowerArm.' + s, .72, .09, hexc(S['bracers']), margin=.008, flare=.004))
    if S.get('neckerchief'):
        pc = Piece('kerchief'); nc = hexc(S['neckerchief'])
        rows = [neck_ring(body, z, .01 + k * .004) for k, z in enumerate((BONE['Neck'].z - .05, BONE['Neck'].z - .005))]
        pc.grid(rows, nc)
        hit = body.cast(spine_point(BONE['Neck'].z - .045), FRONT, dist=.4)
        if hit:   # the knot, and its ends on the chest
            q = hit[0] + hit[1] * .01
            pc.box(q + UP * .02, X, UP, hit[1], (.035, .03, .02), shade(nc, .9))
            pc.box(q - UP * .03 + X * .012, X, UP, hit[1], (.025, .06, .01), nc)
        add(pc)

    # the belts and what hangs from them
    bz = S.get('belt_z', 1.0)
    if S.get('sash'):
        sc = hexc(S['sash']); pc = band(body, bz + .03, .09, lambda i, j: shade(sc, .9 + .2 * hash01(i, j, 2)), margin=.014)
        k = body.cast(spine_point(bz), Vector((.9, -.4, 0)).normalized(), dist=.4)
        if k:   # its knot at the hip and the ends hanging
            q = k[0] + k[1] * .02
            pc.box(q, X, UP, k[1], (.06, .06, .04), shade(sc, .9))
            for o in (-.012, .015):
                pc.tube([q + X * o, q + X * o + Vector((0, 0, -.13)), q + X * o * 1.3 + Vector((0, .01, -.24))], .016, shade(sc, .85), n=4)
        add(pc)
    if S.get('belt'):
        bcol = hexc(S['belt']); span = None
        if coat:   # under the open coat only the front shows
            span = (fa - S.get('skirt_open', .55) - .45, fa + S.get('skirt_open', .55) + .45)
        pc = band(body, bz - .02, S.get('belt_w', .06), bcol, margin=.016, span=span, n=24)
        hit = body.cast(spine_point(bz - .02), FRONT, dist=.4)
        if hit:
            q = hit[0] + hit[1] * .022
            buck = hexc(S.get('buckle', '#b08c3a'))
            pc.box(q, X, UP, hit[1], (.065, .055, .01), buck)
            pc.box(q + hit[1] * .004, X, UP, hit[1], (.035, .03, .008), shade(bcol, .8))
        add(pc)
    if S.get('pistols'):
        pc = Piece('pistols')
        for s in ([1] if S['pistols'] == 1 else [1, -1]):
            hit = body.cast(spine_point(bz), Vector((s * .55, -1, 0)).normalized(), dist=.4)
            if hit:
                d = (Vector((s * -.4, 0, 1)) + hit[1] * .2).normalized()
                pistol(pc, hit[0] + hit[1] * .03, d, hexc('#4a2e1a'), hexc('#3a3a3c'))
        add(pc, ('Hips', 'Abdomen'))
    if S.get('baldric'):
        bcol = hexc(S['baldric']); sh = BONE['Shoulder.R']
        ctrl = [Vector((-.12, sh.y - .1, 1.47)), Vector((0, sh.y - .3, 1.24)), Vector((.12, sh.y - .3, 1.02)), Vector((.17, sh.y, .94)),
                Vector((.12, sh.y + .3, 1.05)), Vector((0, sh.y + .3, 1.25)), Vector((-.12, sh.y + .1, 1.47))]
        add(strap(body, ctrl, .055, bcol, margin=.016 if coat is None else .02, buckle=(.22, hexc(S.get('buckle', '#b08c3a')))))
    if S.get('crossbelts'):
        bcol = hexc(S['crossbelts']); sh = BONE['Shoulder.R']
        for s in (1, -1):
            ctrl = [Vector((s * .12, sh.y - .1, 1.47)), Vector((0, sh.y - .3, 1.24)), Vector((-s * .12, sh.y - .3, 1.02)), Vector((-s * .17, sh.y, .94)),
                    Vector((-s * .12, sh.y + .3, 1.05)), Vector((0, sh.y + .3, 1.25)), Vector((s * .12, sh.y + .1, 1.47))]
            add(strap(body, ctrl, .045, bcol, margin=.02 + (.003 if s > 0 else 0)))
        pc = Piece('pouch')   # the cartridge box at the back
        hit = body.cast(spine_point(1.0), -FRONT, dist=.4)
        if hit:
            pc.box(hit[0] + hit[1] * .05, X, UP, hit[1], (.16, .1, .06), hexc('#2a2018'))
        add(pc, ('Hips', 'Abdomen'))
    if S.get('bandolier'):   # powder flasks on a strap
        bcol = hexc(S['bandolier']); sh = BONE['Shoulder.L']
        ctrl = [Vector((.12, sh.y - .1, 1.47)), Vector((0, sh.y - .3, 1.24)), Vector((-.12, sh.y - .3, 1.02)), Vector((-.17, sh.y, .94)),
                Vector((-.12, sh.y + .3, 1.05)), Vector((0, sh.y + .3, 1.25)), Vector((.12, sh.y + .1, 1.47))]
        pc = strap(body, ctrl, .04, bcol, margin=.02)
        for k in range(5):
            t = .12 + k * .06; z = 1.43 - t * 1.6; x = .1 - t * 1.0
            hit = body.cast(spine_point(z), Vector((x, -1, 0)).normalized(), dist=.4)
            if hit:
                pc.tube([hit[0] + hit[1] * .035, hit[0] + hit[1] * .035 - UP * .06], .013, hexc('#6a5434'), n=5)
        add(pc)
    if S.get('scabbard'):   # an empty scabbard at the left hip, hanging back
        pc = Piece('scabbard'); hit = body.cast(spine_point(bz - .04), Vector((1, .1, 0)).normalized(), dist=.4)
        if hit:
            top = hit[0] + hit[1] * .04
            pc.tube([top, top + Vector((.03, .25, -.55))], .016, hexc(S['scabbard']), n=5)
        add(pc, ('Hips',))

    # boots with turned-down tops
    if boots and S.get('tall_boots', True):
        for s in 'LR':
            pc = Piece('boot')
            a, c = seg('LowerLeg.' + s); d = (c - a).normalized()
            u = d.cross(FRONT).normalized(); v = d.cross(u)
            rows = []
            top_t = S.get('boot_top', .2)
            for t in (top_t, .5, .85):
                rows.append(ring_around(body, a + (c - a) * t, u, v, 10, .012, dist=.2, out=True))
            pc.grid(rows, lambda i, j: shade(boots, .9 + .15 * hash01(i, j, 4)))
            cuff_t = top_t - .03
            ring = ring_around(body, a + (c - a) * cuff_t, u, v, 10, .03, dist=.2, out=True)
            low = [p - d * .11 + (p - (a + (c - a) * cuff_t)).normalized() * .004 for p in ring]
            pc.grid([[p + d * .0 for p in rows[0]], ring, low], shade(boots, 1.12), both=True)
            add(pc)

    # the head
    S_head = S.get('hat')
    if S.get('hair_long'):
        add(hair_long(body, hair, length=S.get('hair_len', .2)))
    if S.get('queue'):
        add(hair_long(body, hair, tie=True))
    if S.get('locs'):
        add(hair_long(body, hair, length=S.get('hair_len', .26), locs=S['locs']))
    if S.get('beard'):
        add(beard(body, hexc(S.get('beard_col', S.get('hair', '#2a1d14'))), S['beard'], S.get('beard_len', .05)))
    if S_head:
        kind = S_head[0]; c1 = hexc(S_head[1])
        if kind == 'tricorne':
            add(hat_tricorne(body, c1, trim=hexc(S_head[2]) if len(S_head) > 2 and S_head[2] else None,
                             cockade=hexc(S_head[3]) if len(S_head) > 3 else None))
        elif kind == 'slouch':
            add(hat_slouch(body, c1, band_col=hexc(S_head[2]) if len(S_head) > 2 and S_head[2] else None, pinned=S_head[3] if len(S_head) > 3 else 1,
                           feather=hexc(S_head[4]) if len(S_head) > 4 else None))
        elif kind == 'straw':
            add(hat_slouch(body, c1, band_col=hexc(S_head[2]) if len(S_head) > 2 else None, pinned=0, droop=.015, scale=1.08))
        elif kind == 'cap':
            add(hat_cap(body, c1))
        elif kind == 'scarf':
            add(hat_scarf(body, c1))
        elif kind == 'wrap':
            add(hat_scarf(body, c1, tails=False, wrap=True))
    for o in objs:
        if 'part' in o.data.attributes:
            o.data.attributes.remove(o.data.attributes['part'])
    return objs
