#!/usr/bin/env python3
"""The five fighters (B-Stylez, Bill, Chefry, Chaz and D-Pop, from the TKA Fightz and Street Brawl games) as pirates: five more looks
in public/models/men.glb and men.json. Only how they look came over: they move, fight and die by the raid's own clips.

  python tools/men/build_fighters.py          after build_men.py has made a new men.glb, and before tools/crew/build_hands.mjs
                                              (needs numpy; run it again as often as you like: it takes its old figures out first)

A figure is put together from three things:
  - clothes: parts of the looks already in men.glb (a coat's skirts, boots, a sash: every separate piece of a look is one connected
    piece of its mesh), painted again in the fighter's own colours, with crisp edges cut into the mesh where one cloth meets another;
  - a head of his own: the head shape of Street Brawl (a sphere pushed into a skull, a brow, a nose, a jaw), in his own proportions;
  - his features, each a thin piece laid on that head and following it: eyes, brows, lips, teeth, spectacles, moustache, beard, hair.
FIGHTERS at the end says who has what. Metres; x to his left, y up, z the way he faces. Colours as they look on a screen ('#rrggbb').
finish.ts leaves the heads of these looks as they are made here (it reworks the other men's).
"""
import json, os, struct, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'blender'))
from quantize_glb import accessor_array, read

GLB, META = (os.path.join(ROOT, 'public/models', f) for f in ('men.glb', 'men.json'))
J, BIN = read(GLB)
BONES = [J['nodes'][i]['name'] for i in J['skins'][0]['joints']]
NB = len(BONES)
MESH = {n['name']: n['mesh'] for n in J['nodes'] if 'mesh' in n}


def lin(h, k=1.0):
    """'#rrggbb' to the linear colour the vertices hold, k times as bright."""
    if not isinstance(h, str):
        return np.asarray(h, float) * k
    h = h.lstrip('#')
    return np.array([(int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)]) * k


def mix(a, b, t):
    return lin(a) + (lin(b) - lin(a)) * t


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bell(x, c, s):
    return np.exp(-((x - c) / s) ** 2)


def noise(p, f, seed=0):
    """Smooth noise about 0, within about 1: a few waves crossing at odd angles."""
    r = np.random.default_rng(seed); o = 0
    for _ in range(6):
        o = o + np.sin(p @ (r.normal(size=3) * f) + r.uniform(0, 7))
    return o / 3.2


# ---------------------------------------------------------------- meshes
class Mesh:
    """P points, N normals, C linear colours, W a weight for every bone; I triangles."""

    def __init__(s, P, I, C=None, W=None, N=None):
        s.P = np.asarray(P, float).reshape(-1, 3); s.I = np.asarray(I, int).reshape(-1, 3); n = len(s.P)
        s.C = np.zeros((n, 3)) if C is None else np.broadcast_to(np.asarray(C, float), (n, 3)).copy()
        s.W = np.zeros((n, NB)) if W is None else np.broadcast_to(np.asarray(W, float), (n, NB)).copy()
        s.N = s.normals() if N is None else np.asarray(N, float)

    def normals(s):
        """Smooth across points that stand in the same place."""
        a, b, c = (s.P[s.I[:, k]] for k in range(3)); f = np.cross(b - a, c - a)
        _, key = np.unique(np.round(s.P * 2e4).astype(int), axis=0, return_inverse=True); key = key.ravel()
        o = np.zeros((key.max() + 1 if len(key) else 0, 3))
        for k in range(3):
            np.add.at(o, key[s.I[:, k]], f)
        o = o[key]
        return o / np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-12)

    def pick(s, tri):
        """Only these triangles, and the points they use."""
        I = s.I[tri]; u, inv = np.unique(I, return_inverse=True)
        return Mesh(s.P[u], inv.reshape(-1, 3), s.C[u], s.W[u], s.N[u])

    def paint(s, col):
        s.C = np.broadcast_to(lin(col) if isinstance(col, str) else np.asarray(col, float), s.C.shape).copy(); return s

    def worn(s, k=.12, seed=0, dirt=.0):
        """Sun, salt and wear: broad lighter and darker places, darker to the hem."""
        s.C = s.C * (1 + k * noise(s.P, 9, seed) + k * .5 * noise(s.P, 40, seed + 1))[:, None] * (1 - dirt * step(1.0, .1, s.P[:, 1]))[:, None]
        s.C = np.clip(s.C, 0, 1); return s

    def split(s, f):
        """Cut along f = 0 (a value for every point): the part where f > 0, and the rest."""
        f = np.where(np.abs(f) < 1e-9, 1e-9, f); D = np.concatenate([s.P, s.N, s.C, s.W], 1); add, new = [], {}; n = len(s.P); parts = ([], [])

        def cut(a, b):
            k = (min(a, b), max(a, b))
            if k not in new:
                t = f[a] / (f[a] - f[b]); new[k] = n + len(add); add.append(D[a] + (D[b] - D[a]) * t)
            return new[k]
        for t in s.I:
            up = f[t] > 0; c = up.sum()
            if c in (0, 3):
                parts[0 if c else 1].append(t); continue
            i = int(np.argmax(up if c == 1 else ~up)); a, b, d = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; p, q = cut(a, b), cut(a, d); one = 0 if c == 1 else 1
            parts[one].append([a, p, q]); parts[1 - one].extend([[p, b, d], [p, d, q]])
        D = np.concatenate([D, np.array(add).reshape(-1, D.shape[1])]) if add else D
        full = Mesh(D[:, :3], np.zeros((0, 3), int), D[:, 6:9], D[:, 9:], D[:, 3:6]); out = []
        for tri in parts:
            full.I = np.asarray(tri, int).reshape(-1, 3); out.append(full.pick(np.ones(len(full.I), bool)))
        return out

    def push(s, d):
        s.P = s.P + s.N * (d if np.isscalar(d) else d[:, None]); return s


def join(*L):
    L = [m for m in L if m is not None and len(m.I)]; o = np.cumsum([0] + [len(m.P) for m in L])
    return Mesh(np.concatenate([m.P for m in L]), np.concatenate([m.I + k for m, k in zip(L, o)]), np.concatenate([m.C for m in L]), np.concatenate([m.W for m in L]), np.concatenate([m.N for m in L]))


def bone(**k):
    """bone(Head=1), bone(Hand_L=.5, LowerArm_L=.5)."""
    w = np.zeros(NB)
    for n, v in k.items():
        w[BONES.index(n.replace('_', '.'))] = v
    return w


HEAD = bone(Head=1)


def grid(rows, col, w, closed=False, flip=False):
    """A sheet through rows of points."""
    R = np.asarray(rows, float); a, b = R.shape[:2]; I = []
    for i in range(a - 1):
        for j in range(b if closed else b - 1):
            p, q, r, t = i * b + j, i * b + (j + 1) % b, (i + 1) * b + (j + 1) % b, (i + 1) * b + j; I += [[p, q, r], [p, r, t]]
    I = np.array(I)
    return Mesh(R.reshape(-1, 3), I[:, ::-1] if flip else I, col, w)


def both(m, thick=.003):
    """A sheet with a back to it."""
    b = Mesh(m.P - m.N * thick, m.I[:, ::-1], m.C * .6, m.W); return join(m, b)


def tube(pts, r, col, w, n=6, cap=True, up=(0, 1, 0), closed=False):
    """A tube along points; r a number or one for each point, or (across, along up)."""
    pts = np.asarray(pts, float); k = len(pts); rows = []; r = np.broadcast_to(np.asarray(r, float), (k,)) if np.ndim(r) < 2 else r
    for i, p in enumerate(pts):
        d = pts[(i + 1) % k] - pts[i - 1] if closed else pts[min(i + 1, k - 1)] - pts[max(i - 1, 0)]; d = d / np.linalg.norm(d)
        u = np.cross(d, up); u = u / max(1e-9, np.linalg.norm(u)) if np.linalg.norm(u) > .05 else np.array([1., 0, 0]); v = np.cross(u, d); a = np.arange(n) / n * 2 * np.pi
        rows.append(p + (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v) * r[i])
    if closed:
        rows.append(rows[0])
    m = grid(rows, col, w, True)
    if cap and not closed:
        for e, f in ((rows[0], False), (rows[-1], True)):
            I = np.array([[0, i, i + 1] for i in range(1, n - 1)]); m = join(m, Mesh(e, I if f else I[:, ::-1], col, w))
    return m


def box(c, x, y, z, size, col, w):
    x, y, z = (np.asarray(v, float) / np.linalg.norm(v) for v in (x, y, z)); s = np.asarray(size) / 2; L = []
    for n, u, v, a, b, d in ((x, y, z, s[1], s[2], s[0]), (y, z, x, s[2], s[0], s[1]), (z, x, y, s[0], s[1], s[2])):
        for g in (1, -1):
            q = [np.asarray(c) + n * d * g + u * a * i + v * b * k * g for i, k in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; L.append(Mesh(q, [[0, 1, 2], [0, 2, 3]], col, w))
    return join(*L)


def ball(c, r, col, w, a=10, b=7):
    th = np.linspace(0, np.pi, b); ph = np.arange(a) / a * 2 * np.pi
    return grid([[np.asarray(c) + np.asarray(r) * [np.sin(t) * np.cos(p), np.cos(t), -np.sin(t) * np.sin(p)] for p in ph] for t in th], col, w, True, True)


# ---------------------------------------------------------------- the clothes: pieces of the looks in men.glb
LOOK = {}


def pieces(look):
    """A look's separate pieces, biggest first."""
    if look in LOOK:
        return LOOK[look]
    p = J['meshes'][MESH[look]]['primitives'][0]; a = p['attributes']; P, N, C, Jn, W = (accessor_array(J, BIN, a[k]).astype(float) for k in ('POSITION', 'NORMAL', 'COLOR_0', 'JOINTS_0', 'WEIGHTS_0'))
    I = accessor_array(J, BIN, p['indices']).reshape(-1, 3).astype(int); D = np.zeros((len(P), NB))
    for k in range(4):
        np.add.at(D, (np.arange(len(P)), Jn[:, k].astype(int)), W[:, k])
    m = Mesh(P, I, C[:, :3], D / D.sum(1, keepdims=True), N[:, :3])
    _, w = np.unique(np.round(P * 2e4).astype(int), axis=0, return_inverse=True); w = w.ravel(); par = np.arange(w.max() + 1); T = w[I]
    while True:
        q = par.copy(); lo = par[T].min(1)
        for c in range(3):
            np.minimum.at(q, T[:, c], lo)
        q = q[q]
        if (q == par).all():
            break
        par = q
    c = par[T[:, 0]]; ids, cnt = np.unique(c, return_counts=True)
    L = [m.pick(c == i) for i in ids[np.argsort(-cnt, kind='stable')]]
    for q in L:
        q.b = BONES[int(q.W.sum(0).argmax())]; q.lo, q.hi = q.P.min(0), q.P.max(0); q.n = len(q.I)
    LOOK[look] = L
    return L


def part(look, what):
    """torso (with the arms and hands), legs, feet, boot (their folded tops), skirts, sash, belt, cuffs, sword, pistols: copies."""
    L = pieces(look); on = lambda *k: [q for q in L if q.b.split('.')[0] in k]
    if what == 'torso': r = [L[0]]
    elif what == 'legs': r = [q for q in L if q.n > 700 and q.hi[1] < 1.1]
    elif what == 'feet': r = [q for q in on('Foot', 'LowerLeg') if q.n > 150]
    elif what == 'boot': r = [q for q in on('LowerLeg', 'UpperLeg') if q.n in (40, 80)]
    elif what == 'skirts': r = [q for q in L if q.n == 176]
    elif what == 'sash': r = [q for q in L if q.b in ('Abdomen', 'UpperLeg.L', 'UpperLeg.R', 'Hips') and (q.n == 40 and q.lo[1] > .9 or q.n in (12, 20) and q.lo[0] > .08 and q.hi[1] < 1.05)]
    elif what == 'belt': r = [q for q in L if q.n in (48, 12) and .9 < q.lo[1] and q.hi[1] < 1.04 and abs(q.lo[0] + q.hi[0]) < .03]
    elif what == 'rolled': r = [q for q in on('LowerArm') if q.n == 20 and min(abs(q.lo[0]), abs(q.hi[0])) < .36]
    elif what == 'cuffs': r = [q for q in on('LowerArm') if q.n == 20 and min(abs(q.lo[0]), abs(q.hi[0])) > .4]
    elif what == 'sword': r = [q for q in on('Hand') if q.n == 12]
    elif what == 'pistols': r = [q for q in L if q.n == 12 and q.b.split('.')[0] in ('Abdomen', 'Hips', 'UpperLeg') and abs(q.lo[0] + q.hi[0]) > .05 and q.lo[1] > .8 and q.hi[1] < 1.35]
    if not r:
        raise SystemExit(f'{look} has no {what}')
    m = join(*r); return Mesh(m.P.copy(), m.I, m.C, m.W, m.normals() if what in ('torso', 'legs', 'sash') else m.N)


def limb(m, *names):
    """How much of each point hangs on these bones."""
    return m.W[:, [BONES.index(b) for n in names for b in ([n] if n in BONES else [n + '.L', n + '.R'])]].sum(1)


def fill(m, arms=1., chest=1., belly=0., legs=1.):
    """Fuller or slighter: every point moved away from its own bone. m may be any piece, so that clothes go with the body."""
    P = m.P; x = np.abs(P[:, 0]); aw = np.clip(limb(m, 'UpperArm', 'LowerArm') + limb(m, 'Shoulder') * step(.14, .2, x), 0, 1); lw = np.clip(limb(m, 'UpperLeg', 'LowerLeg'), 0, 1) * step(.95, .85, P[:, 1]); tw = np.clip(1 - aw - lw - limb(m, 'Hand', 'Foot', 'Head', 'Neck'), 0, 1)
    c = np.stack([P[:, 0], np.full(len(P), 1.432), np.full(len(P), .06)], 1); d = (P - c) * (arms - 1) * aw[:, None]
    c = np.stack([np.sign(P[:, 0]) * .121, P[:, 1], np.full(len(P), .06)], 1); d += (P - c) * (legs - 1) * lw[:, None]
    c = np.stack([P[:, 0] * 0, P[:, 1], np.full(len(P), .04)], 1); d += (P - c) * (chest - 1) * tw[:, None]
    g = np.exp(-((P[:, 1] - 1.09) / .15) ** 2) * np.clip(1 - limb(m, 'UpperArm', 'LowerArm', 'Hand'), 0, 1); f = P[:, 2] - .04
    d[:, 2] += belly * g * step(-.02, .1, f) * (1 - np.clip(x / .24, 0, 1) ** 2); d[:, 0] += np.sign(P[:, 0]) * belly * .45 * g * step(.05, .16, x)
    m.P = P + d; return m


NECK_Y = 1.535


def dress(m, skin, cloth, neck=(.045, .2), sleeve=None, seed=1, wear=.12):
    """Paint a torso: cloth down to the wrists (or to `sleeve`, how far out along the arm in metres), bare hands and forearms, and an open
    neck neck[0] half as wide and neck[1] deep."""
    x, y, z = np.abs(m.P[:, 0]), m.P[:, 1], m.P[:, 2]; a, dep = neck
    bare = np.maximum(x - (sleeve or .575), -1)
    v = a * (1 + .35 * step(NECK_Y - .05, NECK_Y + .02, y)) * np.clip((y - (NECK_Y - dep)) / (dep * .75), -1, 1) ** 1 - x      # the open V at his throat
    v = np.where(z > .05, v, -1.); top = np.minimum(y - (NECK_Y - .004), .068 - np.hypot(m.P[:, 0], z - .036))
    skinned, rest = m.split(np.maximum.reduce([bare, v, top]))
    skinned.paint(skin); skinned.C *= (1 + .05 * noise(skinned.P, 12, 4))[:, None]
    # knuckles and the crook of the arm a little darker and redder
    return skinned, rest.paint(cloth).worn(wear, seed)


def shell(m, keep, thick, col, seed=2, wear=.12):
    """A garment over another: the part of m where keep > 0, stood off from it, its edges lying down on it."""
    f = keep(m.P); a, _ = m.split(f); f = keep(a.P); a.N = a.normals(); a.push(.003 + thick * step(0, .02, f)); a.N = a.normals(); a.paint(col).worn(wear, seed); return both(a, .002)


def near(P, src):
    """Bone weights for new points, from the nearest points of the body."""
    P = np.asarray(P, float).reshape(-1, 3); o = np.zeros((len(P), NB))
    for i, p in enumerate(P):
        d = ((src.P - p) ** 2).sum(1); k = np.argpartition(d, 6)[:6]; g = 1 / (np.sqrt(d[k]) + .004) ** 2; o[i] = (src.W[k] * g[:, None]).sum(0) / g.sum()
    return o


def hung(m, src):
    m.W = near(m.P, src); return m


def surface(m, x, y, dx=0., dz=1.):
    """Where a line coming in from the front (or from the side dx, dz) at height y meets the body."""
    d = np.array([dx, 0, dz]); d /= np.linalg.norm(d); o = np.array([x, y, .04]) if dx == 0 else np.array([0, y, .04]); a, b, c = (m.P[m.I[:, k]] for k in range(3)); e1, e2 = b - a, c - a; h = np.cross(d, e2); det = (e1 * h).sum(1); ok = np.abs(det) > 1e-12; det = np.where(ok, det, 1); s = o - a
    u = (s * h).sum(1) / det; q = np.cross(s, e1); v = (q @ d) / det; t = (e2 * q).sum(1) / det; ok &= (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (t > 0)
    return o + d * (t[ok].max() if ok.any() else .12)


def strap(body, ctrl, width, col, off=.012, steps=22):
    """A belt over the shoulder: ctrl are (angle round him from the front, + to his left, and height)."""
    c = np.asarray(ctrl, float); t = np.linspace(0, len(c) - 1, steps); ang = np.radians(np.interp(t, np.arange(len(c)), c[:, 0])); ys = np.interp(t, np.arange(len(c)), c[:, 1])
    torso = body.pick(limb(body, 'UpperArm', 'LowerArm', 'Hand')[body.I].max(1) < .5)
    pts = []
    for a, y in zip(ang, ys):
        p = surface(torso, 0, y, np.sin(a) if abs(np.sin(a)) > 1e-6 else 1e-6, np.cos(a)); n = p - [0, y, .04]; pts.append((p + n / np.linalg.norm(n) * off, n / np.linalg.norm(n)))
    A, B = [], []
    for i, (p, n) in enumerate(pts):
        d = pts[min(i + 1, len(pts) - 1)][0] - pts[max(i - 1, 0)][0]; s = np.cross(d, n); s /= np.linalg.norm(s); A.append(p - s * width / 2); B.append(p + s * width / 2)
    m = both(grid([A, B], lin(col), 0)); f = m.N[:len(m.N) // 2]
    if (f * np.array([n for _, n in pts] * 2)).sum() < 0:
        m.I = m.I[:, ::-1]; m.N = -m.N; m.C = np.roll(m.C, len(m.C) // 2, 0)
    return hung(m.worn(.08, 3), body)


def collar(col, spread=.03, gap=.45, point=.05, h=.05, col2=None):
    """A shirt's collar, turned down, open at the front."""
    a = np.linspace(gap, 2 * np.pi - gap, 25); f = np.minimum(a - gap, 2 * np.pi - gap - a); tip = np.exp(-(f / .35) ** 2); s, c = np.sin(a), np.cos(a); z0 = .036; w = bone(Neck=.45, Chest=.55)
    ring = lambda r, y: np.stack([s * r, y, z0 + c * r * 1.02], 1)
    rows = [ring(.058, NECK_Y - .018 + 0 * a), ring(.063, NECK_Y + .02 - .012 * tip), ring(.07, NECK_Y + .018 - .014 * tip), ring(.076 + spread * (.6 + .5 * tip), NECK_Y - h * .55 - point * tip)]
    return both(grid(rows, lin(col), w, flip=True), .002).worn(.06, 5)


# ---------------------------------------------------------------- the head, after Street Brawl's (face.js)
# Its own units: the chin at 0, the crown about 1, half as wide as .33. blob: where (x on both sides), how far it reaches, how much, which way.
BLOBS = [((.095, .585, .40), (.085, .028, .10), .058, 'F'), ((0, .570, .41), (.040, .030, .08), .021, 'F'), ((.095, .740, .36), (.090, .080, .12), .012, 'R'), ((.300, .630, .14), (.050, .060, .07), -.022, 'X'),
         ((.112, .505, .40), (.062, .040, .10), -.036, 'F'), ((.175, .445, .33), (.065, .035, .10), .018, 'R'), ((.290, .440, .10), (.050, .022, .12), .012, 'X'), ((.200, .330, .30), (.050, .045, .10), -.010, 'R'),
         ((.042, .300, .43), (.025, .022, .04), .028, 'F'), ((0, .205, .41), (.05, .014, .05), .006, 'F'), ((0, .172, .40), (.045, .012, .05), .007, 'F'), ((.060, .188, .37), (.015, .015, .05), -.010, 'F'),
         ((0, .135, .39), (.050, .014, .06), -.014, 'F'), ((.025, .07, .38), (.05, .04, .08), .034, 'F'), ((.270, .160, -.03), (.050, .050, .07), .03, 'X'), ((.255, .250, .05), (.040, .070, .07), .012, 'X'), ((0, .480, -.45), (.150, .080, .06), .015, 'B')]
SC = np.array([.82, .77, .70]) / .77      # its units' own proportions


class Head:
    """One man's head. o: wide, jaw, chin, nose, tip (a round end to the nose), cheeks (full), long (the lower face), size (chin to crown, m)."""

    def __init__(s, o):
        s.o = dict(wide=1., jaw=.18, chin=1., nose=1., tip=0., cheeks=0., long=1., size=.25); s.o.update(o); s.k = s.o['size'] * SC; s.at = np.array([0, 1.560, .05])

    def ref(s, d):
        """Points of the unit sphere to points of the head, in its own units."""
        o = s.o; x, y, z = d[:, 0].copy(), d[:, 1].copy(), d[:, 2].copy(); CY = .571; up = y > 0
        x = x * np.where(up, .33, .315) * o['wide']; y = CY + y * np.where(up, .44, .571); z = z * np.where(z > 0, .43, .48) - .02
        x = x * (1 + o['jaw'] * .45 * step(.42, .15, y)); z = np.where(z < 0, z + (np.maximum(z, -.12) - z) * step(.32, .12, y), z)
        q = np.stack([x, y, z], 1); sg = np.where(x >= 0, 1, -1); rl = np.maximum(1e-6, np.hypot(np.hypot(x, y - CY), z)); L = BLOBS + ([((.17, .33, .30), (.10, .10, .14), .03 * o['cheeks'], 'R'), ((.22, .2, .16), (.09, .1, .16), .03 * o['cheeks'], 'R')] if o['cheeks'] else [])
        for i, (c, r, a, w) in enumerate(L):
            a = a * (o['chin'] if i == 13 else o['jaw'] / .18 if i == 14 else 1); g = np.exp(-(((np.abs(q[:, 0]) - c[0]) / r[0]) ** 2 + ((q[:, 1] - c[1]) / r[1]) ** 2 + ((q[:, 2] - c[2]) / r[2]) ** 2)) * a
            if w == 'F': z = z + g
            elif w == 'B': z = z - g
            elif w == 'X': x = x + sg * g
            else: x, y, z = x + g * q[:, 0] / rl, y + g * (q[:, 1] - CY) / rl, z + g * q[:, 2] / rl
        t = np.clip((.55 - y) / .26, 0, 1); h = (.015 + .085 * o['nose'] * t ** 1.3) * step(.275, .31, y) * 1.2; w = .022 + .03 * t * (1 + .5 * o['tip']); k = np.minimum(1, np.abs(x) / w)      # the nose
        z = z + np.where((q[:, 2] > .2) & (y > .27) & (y < .56), h * (1 - k * k) ** 1.5, 0)
        z = z + .035 * o['tip'] * np.exp(-((x / .045) ** 2 + ((y - .325) / .035) ** 2)) * (q[:, 2] > .2)
        z = z + np.where(q[:, 2] > .1, .05 * step(.06, .14, y) * step(.36, .27, y) * np.maximum(0, 1 - (x / .16) ** 2), 0)      # the round of the mouth
        jaw = .12 * np.clip((.38 - z) / .41, 0, 1) + .05 * (np.abs(x) / .27) ** 2; hh = np.maximum(.02 - np.abs(y - jaw), 0) / .02; y = np.where(y < .24, np.maximum(y, jaw) + hh * hh * .005, y)
        y = np.where(y < .55, .55 - (.55 - y) * o['long'], y)
        return np.stack([x, y, z], 1)

    def world(s, r):
        return np.asarray(r) * s.k + s.at

    def ball(s, a=48, b=34):
        """The sphere the head is pushed out of, closer set over the face."""
        ph = np.linspace(-np.pi, np.pi, a + 1); ph = ph - .55 * np.sin(ph); th = np.linspace(0, np.pi, b + 1); th = th + .16 * np.sin(2 * th)
        D = np.array([[np.sin(t) * np.sin(p), np.cos(t), np.sin(t) * np.cos(p)] for t in th for p in ph]); w = a + 1
        I = np.array([[i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1] for i in range(1, b + 0) for j in range(a) if i < b] + [[i * w + j, (i + 1) * w + j + 1, i * w + j + 1] for i in range(b) for j in range(a) if i > 0] + [[j, w + j, w + j + 1] for j in range(a)])
        return D, I

    def on(s, x, y):
        """The point of the face straight behind (x, y), its own units, and which way the face looks there."""
        x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float)); sh = x.shape; x, y = x.ravel(), y.ravel(); u, v = x / .34, np.clip((y - .571) / .5, -.93, .9); e = 1e-4

        def at(u, v):
            z = np.sqrt(np.maximum(1e-4, 1 - u * u - v * v)); return s.ref(np.stack([u, v, z], 1))
        for _ in range(16):
            p = at(u, v); pu, pv = at(u + e, v), at(u, v + e); a, b, c, d = (pu[:, 0] - p[:, 0]) / e, (pv[:, 0] - p[:, 0]) / e, (pu[:, 1] - p[:, 1]) / e, (pv[:, 1] - p[:, 1]) / e
            det = a * d - b * c; det = np.where(np.abs(det) < 1e-4, 1e-4, det); ex, ey = x - p[:, 0], y - p[:, 1]; u = np.clip(u + np.clip((d * ex - b * ey) / det, -.1, .1), -.97, .97); v = np.clip(v + np.clip((a * ey - c * ex) / det, -.1, .1), -.97, .97); q = np.hypot(u, v); f = np.where(q > .985, .985 / q, 1); u, v = u * f, v * f
        p = at(u, v); h = 3e-3; n = np.cross(at(u + h, v) - at(u - h, v), at(u, v + h) - at(u, v - h)); n = n / s.k; n /= np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))
        return p.reshape(sh + (3,)), n.reshape(sh + (3,))

    def lay(s, x0, x1, top, bot, col, lift=.0012, n=12, m=2, dome=0.):
        """A thin piece on the face between two curves: col a colour, or a function of (across 0..1, down 0..1). dome: how much its middle stands out (m)."""
        xs = np.linspace(x0, x1, n + 1); t = np.linspace(0, 1, m + 1)[:, None]; T, B = np.broadcast_to(top(xs), xs.shape), np.broadcast_to(bot(xs), xs.shape); Y = T + (B - T) * t; X = np.broadcast_to(xs, Y.shape)
        p, nn = s.on(X, Y); u = np.broadcast_to(np.linspace(0, 1, n + 1), Y.shape); P = s.world(p) + nn * (lift + dome * np.sin(np.pi * t) * np.sin(np.pi * np.clip(u, .02, .98)) ** .6)[..., None]
        C = lin(col) if isinstance(col, str) or np.ndim(col) == 1 else np.array([[col(a, b) for a in np.linspace(0, 1, n + 1)] for b in np.linspace(0, 1, m + 1)]).reshape(-1, 3)
        g = grid(P, C, HEAD, flip=x1 > x0); g.N = (nn + (g.N.reshape(nn.shape) - nn) * (.8 if dome else 0)).reshape(-1, 3); return g

    def oval(s, x, y, rx, ry, col, lift=.0012, n=10, m=2, rot=0.):
        a = np.linspace(0, 2 * np.pi, n * 2, endpoint=False); rows = []
        for r in np.linspace(0, 1, m + 1):
            r = max(r, 1e-3); u, v = np.cos(a) * rx * r, np.sin(a) * ry * r; p, nn = s.on(x + u * np.cos(rot) - v * np.sin(rot), y + u * np.sin(rot) + v * np.cos(rot)); rows.append(s.world(p) + nn * lift)
        g = grid(rows, lin(col), HEAD, True, True); return g

    def shell(s, region, thick, col, a=72, b=50):
        """Hair or a beard: the head's own skin where region > 0, stood off by thick (its own units), with a clean edge. Both functions of points in its units."""
        D, I = s.ball(a, b); R = s.ref(D); base = Mesh(s.world(R), I); m = Mesh(R, I, 0, HEAD, base.normals()); m, _ = m.split(region(R)); m.N /= np.maximum(1e-9, np.linalg.norm(m.N, axis=1, keepdims=True)); R = m.P.copy(); f = region(R)
        t = thick(R); d = t[1] if isinstance(t, tuple) else 0; t = t[0] if isinstance(t, tuple) else t; m.P = s.world(R + d) + m.N * (.0015 + t * s.k[1] * step(-.004, .035, f))[:, None]; m.N = m.normals(); m.C = np.clip(col(R, m.N), 0, 1); return m


# ---------------------------------------------------------------- faces
def hairline(o):
    """Where hair grows: low at the nape, up round the ears to the brow. o: line (the height of it at the front), side (sideburns down to), peak."""
    def f(p):
        zn = np.clip(p[:, 2] / .45, -1, 1); ax = np.abs(p[:, 0]); line = .30 + (o.get('line', .80) - .30) * step(-.15, .74, zn) + .04 * bell(ax, .19, .06) * (zn > .5) - o.get('peak', .0) * bell(ax, 0, .06) * (zn > .5)
        v = p[:, 1] - line; burn = np.minimum.reduce([ax - .235, .155 - p[:, 2], p[:, 2] - .055, p[:, 1] - o.get('side', .42)]); v = np.maximum(v, burn)      # sideburns
        ear = np.maximum.reduce([.055 - np.hypot((p[:, 2] + .035) * .85, p[:, 1] - .47) + .055]); return np.where(ax > .22, np.minimum(v, -ear * 1.0), v)
    return f


def skin_paint(o):
    """The colours of a face: warmer cheeks, nose and ears, a cooler jaw, shade under the brow, the nose and the lip, and stubble."""
    sk = lin(o['skin']); st = lin(o.get('stubble', o['hair']))

    def f(p, n):
        x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; front = step(.0, .2, z); C = np.tile(sk, (len(p), 1))
        add = lambda col, k: C.__iadd__((np.asarray(col) - C) * np.clip(k, 0, 1)[:, None])
        add(sk * [1.05, 1.03, .92], .5 * bell(y, .72, .12) * front); add(sk * [1.12, .66, .58], (.32 + .6 * o.get('blush', 0)) * bell(x, .17, .075) * bell(y, .37, .065) * front)
        add(sk * [1.08, .68, .6], (.35 + .3 * o.get('tip', 0)) * bell(x, 0, .05) * bell(y, .33, .06) * front); add(sk * .62, .75 * bell(x, .115, .062) * bell(y, .525, .034) * front)
        add(sk * .55, .8 * bell(x, 0, .05) * bell(y, .283, .016) * front); add(sk * .62, .55 * bell(x, 0, .06) * bell(y, .137, .016) * front); add(sk * .72, .4 * bell(x, .13 + (.3 - y) * .25, .018) * bell(y, .27, .06) * front)      # the fold from the nose to the mouth
        add(sk * .6, .7 * step(.12, .02, y) * step(.34, .1, z))
        k = o.get('shadow', 0)
        if k:
            jaw = step(.31 - .0 * x, .25, y - .35 * np.maximum(0, x - .12)) * step(-.12, .02, z) * (1 - .75 * bell(x, 0, .05) * bell(y, .165, .03)); add(sk * .25 + st * .75, k * jaw * (1 + .18 * noise(p, 130, 9)))
        return np.clip(C * (1 + .025 * noise(p, 25, 3))[:, None], 0, 1)
    return f


def hair_paint(h, hl, along=(1., .2, .5), f=55, k=.5, seed=6):
    """Hair in locks: streaks running one way, some lighter."""
    a = np.asarray(along, float); a /= np.linalg.norm(a)

    def c(p, n):
        q = p - (p @ a)[:, None] * a * .93; s = noise(q, f, seed); t = np.clip(.18 + k * s + .25 * np.clip(n[:, 1], 0, 1), 0, 1); return mix(h, hl, 0) + (lin(hl) - lin(h)) * t[:, None]
    return c


def eyes(H, o):
    sk, L = lin(o['skin']), []; X, Y = .122 * o.get('apart', 1), .5 + o.get('eye_y', 0); w, h = .052 * o.get('eye', 1), .021 * o.get('open', 1); lid = lin('#1a0f0c')
    for s in (1, -1):
        up = lambda x, k=1.: Y + h * k * np.sqrt(np.maximum(0, 1 - ((x - s * X) / w) ** 2)) + .004 * (s * x - X) / w; dn = lambda x, k=1.: Y - h * .72 * k * np.sqrt(np.maximum(0, 1 - ((x - s * X) / w) ** 2)) + .004 * (s * x - X) / w
        L.append(H.lay(s * X - w, s * X + w, up, dn, '#e9e2d6', .0010, 10, 2)); r = .0235 * o.get('eye', 1)
        ir = lambda q, k: (lambda x: np.clip(Y + .001 + k * q * np.sqrt(np.maximum(0, 1 - ((x - s * X) / q) ** 2)), dn(x), up(x)))
        L.append(H.lay(s * X - r, s * X + r, ir(r, 1), ir(r, -1), o.get('iris', '#3a2416'), .0018, 8, 2)); L.append(H.lay(s * X - r * .5, s * X + r * .5, ir(r * .5, 1), ir(r * .5, -1), '#080506', .0024, 6, 1))
        L.append(H.oval(s * X + .007, Y + .008 * min(1, o.get('open', 1)), .0055, .0055, '#ffffff', .0030, 4, 1))
        L.append(H.lay(s * X - w * 1.08, s * X + w * 1.12, lambda x: up(x) + .0085, lambda x: up(x, .9) - .001, lid, .0026, 10, 1))      # the upper lid and its lashes, the strongest line on a face
        L.append(H.lay(s * X - w * .85, s * X + w * .95, lambda x: dn(x) + .001, lambda x: dn(x) - .0045, sk * [.62, .42, .38], .0016, 8, 1))
        L.append(H.lay(s * X - w * .95, s * X + w * 1.1, lambda x: up(x) + .024, lambda x: up(x) + .0185, sk * .52, .0010, 8, 1))      # the fold over it
    return L


def brows(H, o):
    L = []; Y, t = .588 + o.get('brow_y', 0), .016 * o.get('brow', 1); a = o.get('brow_in', 0); c = lin(o.get('brow_col', o['hair']), .85)
    for s in (1, -1):
        m = lambda x: Y + .018 * np.sin(np.pi * np.clip((s * x - .035) / .17, 0, 1)) - a * step(.12, .03, s * x); w = lambda x: t * (.55 + .6 * np.sin(np.pi * np.clip((s * x - .02) / .22, 0, 1)))
        L.append(H.lay(s * .036, s * .205, lambda x: m(x) + w(x), lambda x: m(x) - w(x), c, .0016, 10, 2, .0025))
    return [Mesh(m.P, m.I, m.C, m.W) if False else m for m in L]


def mouth(H, o):
    """smile: how far the corners go up; open: how far the lips are parted; teeth."""
    sk, L = lin(o['skin']), []; Y, w, u, op = .192 + o.get('mouth_y', 0), .082 * o.get('mouth', 1), o.get('smile', 0) * .05, o.get('open_mouth', .1) * .05; k = lambda x: np.clip(1 - (x / w) ** 2, 0, 1); c = lambda x: Y + u * (x / w) ** 2 - u * .45
    lu, ll = mix(sk * [.7, .45, .42], '#8a3a34', .35), mix(sk * [.98, .66, .6], '#b8605a', .3)
    if not o.get('no_lips'):
        L.append(H.lay(-w * 1.03, w * 1.03, lambda x: c(x) + op * .35 * k(x) + (.021 - .006 * bell(x, 0, .012)) * k(x) ** .6 + .001, lambda x: c(x) + op * .35 * k(x), lu, .0012, 14, 2, .0012))
        L.append(H.lay(-w * .9, w * .9, lambda x: c(x) - op * k(x) + .002, lambda x: c(x) - op * k(x) - .026 * k(x / .95) ** .7, lambda a, b: ll * (1.12 - .35 * b), .0012, 14, 2, .0022))
    L.append(H.lay(-w, w, lambda x: c(x) + op * .35 * k(x) + .0035, lambda x: c(x) - op * k(x) - .0035, '#2a0d0c', .0022, 14, 2))
    if o.get('teeth'):
        q = w * .86; kk = lambda x: np.clip(1 - (x / q) ** 2, 0, 1) ** .5
        L.append(H.lay(-q, q, lambda x: c(x) + op * .35 * k(x) - .001, lambda x: c(x) + op * .35 * k(x) - .001 - (op * 1.05) * kk(x), lambda a, b: lin('#fbf5ea') * (1.15 - .1 * b), .0030, 14, 1)); L[-1].N[:] = [0, .35, .94]
        for x in np.linspace(-.52, .52, 5) * q:
            L.append(H.lay(x - .0008, x + .0008, lambda v: c(v) + op * .35 * k(v) - .003, lambda v: c(v) + op * .35 * k(v) - op * .7 * kk(v), '#cfc3b0', .0034, 1, 1))
    for s in (1, -1):
        L.append(H.oval(s * (w + .004), c(w) - .001, .008, .008, sk * [.5, .36, .33], .0014, 4, 1)); L.append(H.oval(s * .028, .29, .015, .008, '#2c100d', .0010, 5, 1, s * .3))      # its corners; the nostrils
    return L


def whiskers(H, o):
    h = o.get('beard_col', o['hair']); hl = o.get('beard_light', mix(h, '#c8a888', .12)); L = []; paint = hair_paint(h, hl, (.15, 1, .1), 90, .45, 8); k = o.get('beard')
    if k == 'full':
        d = o.get('beard_len', .06)

        def reg(p):
            x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; side = np.minimum(.262 + .20 * step(.15, .33, x) - y, z + .10)
            chin = np.where(x < .13, np.minimum(side, np.maximum(.150 - y - .1 * x, x - .098)), side); return np.where((z < .05) & (y < .06), np.minimum(chin, z + .10), chin)
        # below the chin it hangs forward and down
        L.append(H.shell(reg, lambda p: (.026 + .03 * step(.26, .02, p[:, 1]), np.stack([-p[:, 0] * .10 * step(.14, 0, p[:, 1]), -d * step(.16, .02, p[:, 1]) * step(-.05, .2, p[:, 2]), .25 * d * step(.16, .02, p[:, 1])], 1)), paint, 56, 40))
    if k in ('goatee',):
        L.append(H.shell(lambda p: np.where(p[:, 2] > .2, np.minimum(.072 + .25 * (.1 - p[:, 1]).clip(-.05, .1) - np.abs(p[:, 0]), .118 - p[:, 1]), -1), lambda p: (.022 + 0 * p[:, 0], np.stack([-p[:, 0] * .2 * step(.1, 0, p[:, 1]), -.03 * step(.1, 0, p[:, 1]), .0 * p[:, 0]], 1)), paint, 96, 72)); L.append(H.lay(-.014, .014, lambda x: .142 - 60 * x * x * .3, lambda x: .108 + 0 * x, h, .003, 4, 2, .001))
    if o.get('stache'):
        w, t, dr = .125 * o.get('stache_w', 1), .024 * o['stache'], o.get('droop', .03); Y = .252 + o.get('stache_y', 0); mid = lambda x: Y - dr * (np.abs(x) / w) ** 1.8; pr = lambda x: (1 - np.clip(np.abs(x) / w, 0, 1) ** 2.4) * (1 - .22 * bell(x, 0, .016)) + .1; up = lambda x: mid(x) + t * pr(x); dn = lambda x: mid(x) - t * .8 * pr(x)
        r = np.random.default_rng(3).uniform(0, 1, 64); L.append(H.lay(-w, w, up, dn, lambda a, b: mix(h, hl, .5 * r[int(a * 26)] * (1 - b)), .0025, 26, 4, .0075))
    return L


def ears(H, o):
    sk = lin(o['skin']); L = []
    for s in (1, -1):
        c = H.world([s * .322 * H.o['wide'], .455, -.035]); q = o.get('ears', 1); w = HEAD; e = ball(c, np.array([.0085, .0315, .019]) * q, sk * [1.0, .8, .74], w, 12, 8); e.P[:, 0] += s * .35 * (.012 - (e.P[:, 2] - c[2])).clip(0, .05); L.append(e)
        i = ball(c + [s * .0062, .002, .002], np.array([.005, .02, .0105]) * q, sk * [.62, .42, .38], w, 8, 6); i.P[:, 0] += s * .35 * (.012 - (i.P[:, 2] - c[2])).clip(0, .05); L.append(i)
        if o.get('earring') == s:
            a = np.linspace(0, 2 * np.pi, 12, endpoint=False); L.append(tube(c + [s * .006, -.036 * q, .002] + np.stack([0 * a, np.sin(a) * .0085, np.cos(a) * .0085], 1), .0016, lin('#d8a83a'), w, 5, closed=True))
    return L


def spectacles(H, o):
    """Square or round, as in the fighting games: the frame in front of the brow, its arms to the ears. lens None: clear."""
    g = o['specs']; L = []; X, Y, w, h, r, t = g.get('x', .124), g.get('y', .505), g.get('w', .098), g.get('h', .062), g.get('round', .02), g.get('t', .0032); fr = lin(g['frame']); zf = max(H.on(x, y)[0][2] for x in (.03, X, .19) for y in (Y - .05, Y, Y + h)) + .035

    def pt(x, y, dz=0):      # the plane of the glasses, bowed a little round the face
        return H.world(np.stack([x, y, zf - .55 * np.abs(x) ** 1.0 * np.abs(x) + dz + 0 * x], -1))
    for s in (1, -1):
        rr = g['round']; ex, ey = np.array([(cx * (w - rr) + rr * np.cos(np.radians(b + e)), cy * (h - rr) + rr * np.sin(np.radians(b + e))) for cx, cy, b in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for e in (0, 30, 60, 90)]).T; ex = ex * (1 + g.get('taper', 0) * ey / h); x, y = s * X + s * ex, Y + ey
        L.append(tube(pt(x, y), t, fr, HEAD, 6, closed=True))
        if g.get('lens'):
            C = lambda u, v: None; rows = [];  cols = []; a1, b1 = lin(g['lens'][0]), lin(g['lens'][1])
            for k in (1e-3, .5, 1):
                xx, yy = s * X + s * ex * k, Y + ey * k; rows.append(pt(xx, yy, .002)); cols.append(np.array([b1 + (a1 - b1) * np.clip(.45 + .5 * (yy_ - Y) / h - .28 * (xx_ - s * X) / w, 0, 1) for xx_, yy_ in zip(xx, yy)]))
            m = grid(rows, np.concatenate(cols), HEAD, True, s > 0); m = m if m.N[:, 2].mean() > 0 else Mesh(m.P, m.I[:, ::-1], m.C, m.W); L.append(m)
            for x0, ww, k in ((-.45, .30, .55), (.02, .12, .4)):      # the light on the glass: two slanting bars
                y0, y1 = Y + h * .74, Y - h * .66; x0 = s * X + x0 * w; q = pt(np.array([x0 + .28 * w, x0 + (.28 + ww) * w, x0 + ww * w - .1 * w, x0 - .1 * w]), np.array([y0, y0, y1, y1]), .006); L.append(Mesh(q, [[0, 2, 1], [0, 3, 2]] if np.cross(q[2] - q[0], q[1] - q[0])[2] > 0 else [[0, 1, 2], [0, 2, 3]], mix(g['lens'][0], '#e8f2f6', k), HEAD))
        e = H.world([s * .335 * H.o['wide'], .49, -.03]); p0 = pt(np.array([s * (X + w)]), np.array([Y + h * .45]))[0]; side = H.world([s * .322 * H.o['wide'] + s * .02, .505, .12]); L.append(tube([p0, p0 + (side - p0) * [.75, .6, .35], side, e + [s * .002, .004, 0]], [t, t * .9, t * .8, t * .7], fr, HEAD, 5))
    xs = np.linspace(-(X - w), X - w, 5); L.append(tube(pt(xs, Y + h * .28 + .02 * (1 - (xs / (X - w)) ** 2)), t * .95, fr, HEAD, 5)); return L


def quiff(o):
    """Hair combed up and over from a parting: how high, which way it falls (+ his left), how it curls."""
    hi, to, peak, fwd = o.get('high', .2), o.get('to', 1), o.get('peak_x', .05), o.get('fwd', .03)

    def t(p):
        x, y, z = p[:, 0] * to, p[:, 1], p[:, 2]; top = step(.72, .98, y); fr = step(-.50, .26, z); w = np.exp(-(np.maximum(0, np.abs(x - peak) - .15) / .15) ** 2); part = 1 - .55 * bell(x, -.185, .028) * step(.8, .9, y); lift = hi * top * fr * w
        lock = .010 * np.sin((x * .6 + z) * 42 + 3 * np.sin(x * 9)) * top; th = (.028 + .012 * step(.45, .8, y)) * part + lock; d = np.stack([to * lift * .22, lift * .5, lift * fwd / .1 * .7], 1); return th, d
    return t


# ---------------------------------------------------------------- hats: felt round the skull
def ring(H, y, k, n=36, dz=0., a0=0.):
    """A ring round the skull at height y (its own units), k metres off it."""
    a = a0 + np.arange(n) / n * 2 * np.pi; s, c = np.sin(a), np.cos(a); rx, rz = .335 * H.o['wide'], np.where(c > 0, .425, .475); p = np.stack([s * rx, 0 * a + y, c * rz - .02], 1); o = H.world(p); d = np.stack([s, 0 * a, c], 1); return o + d * (k if np.isscalar(k) else k[:, None]) + [0, dz, 0], a


def crown(H, felt, y0, y1, top=.006, band=None, taper=0.):
    R = [ring(H, y, k)[0] for y, k in ((y0, .009), (y0 + .1, .010), ((y0 + y1) / 2, .010 - taper * .5), (y1 - .06, .006 - taper), (y1, -.008 - taper), (y1 + .02, -.05), (y1 + .025, -.13))]
    C = np.concatenate([np.tile(lin(band) if band and i < 2 else lin(felt), (len(r), 1)) for i, r in enumerate(R)]); m = grid(R, C, HEAD, True, True); return m if (m.N * (m.P - m.P.mean(0))).sum() > 0 else Mesh(m.P, m.I[:, ::-1], m.C, HEAD)


def sheet(rows, felt, edge=None, w=.006):
    """A brim: a sheet with a back, and a trim along its rim."""
    m = grid(rows, lin(felt), HEAD, True); back = Mesh(m.P - m.N * .004, m.I[:, ::-1], lin(felt, .75), HEAD); L = [m, back]; r = np.asarray(rows[-1])
    L.append(tube(r, .0034 if edge is None else .0045, lin(edge) if edge else lin(felt, .9), HEAD, 5, closed=True)); return join(*L)


def tricorne(H, felt, trim, y0=.71, turn=0.):
    a = ring(H, y0, 0)[1]; cr = np.max([np.cos(a - c - turn) for c in (0, 2.23, -2.23)], 0).clip(0) ** 5; r = lambda k, z: ring(H, y0, k)[0] + np.stack([0 * a, z, 0 * a], 1)
    return [crown(H, felt, y0, 1.12), sheet([r(.008 + 0 * a, -.002 + 0 * a), r(.03 + .055 * cr, -.004 + .004 * cr), r(.037 + .085 * cr, .035 - .025 * cr), r(.034 + .10 * cr, .088 - .066 * cr)], felt, trim)]


def slouch(H, felt, band, crown_col, y0=.70, side=1):
    a = ring(H, y0, 0)[1]; s, c = np.sin(a), np.cos(a); up = (s * side).clip(0) ** 2; r = lambda k, z: ring(H, y0, k)[0] + np.stack([0 * a, z, 0 * a], 1); wv = .006 * np.sin(3 * a + 1)
    return [crown(H, crown_col, y0, 1.13, band=band), sheet([r(.007 + 0 * a, -.002 + 0 * a), r(.045 - .018 * up, -.006 + .02 * up + wv * .4), r(.09 - .045 * up, -.02 + .085 * up + wv + .006 * (c < 0))], felt, None)]


def bicorne(H, felt, trim, y0=.71):
    """Worn athwart: a broad face to the front, its points over his shoulders."""
    a = ring(H, y0, 0)[1]; s, c = np.sin(a), np.cos(a); pt = np.abs(s) ** 6; r = lambda k, z: ring(H, y0, k)[0] + np.stack([0 * a, z, 0 * a], 1); hi = np.abs(c) ** .7
    return [crown(H, felt, y0, 1.08), sheet([r(.008 + 0 * a, -.002 + 0 * a), r(.018 + .045 * pt, .002 + .0 * a), r(.024 + .085 * pt, .05 * hi + .004), r(.022 + .115 * pt, .128 * hi - .012 * pt)], felt, trim)]


def badge(H, y, h, w, cols, front=.0):
    """A patch on the front of a hat: rows of (colour, x0, x1, y0, y1), each within -1..1."""
    z = H.world([0, y, .405])[2] + front; c = np.array([0, H.world([0, y, 0])[1], z]); L = []
    for i, (col, x0, x1, y0, y1) in enumerate(cols):
        xs = np.linspace(x0, x1, 7) * w; rows = [[c + [x, v * h, -x * x * 5.2 + .0012 * (i + 1)] for x in xs] for v in (y1, y0)]; m = grid(rows, lin(col), HEAD); L.append(m if m.N[:, 2].mean() > 0 else Mesh(m.P, m.I[:, ::-1], m.C, HEAD))
    return L


FONT = dict(B=('110', '101', '110', '101', '110'), R=('110', '101', '110', '101', '101'), E=('111', '100', '110', '100', '111'), W=('10001', '10001', '10101', '10101', '01010'))


def letters(H, word, y, w, front, col='#33363d'):
    """A word on a badge."""
    n = sum(len(FONT[c][0]) + 1 for c in word) - 1; u = 1.72 * w / n; z = H.world([0, y, .405])[2] + front; c = np.array([0, H.world([0, y, 0])[1], z]); x = -n * u / 2; P, I = [], []
    for ch in word:
        for r, row in enumerate(FONT[ch]):
            for k, on in enumerate(row):
                if on == '1':
                    q = [(x + (k + i) * u, (2.5 - r - j) * u * 1.35) for i, j in ((0, 1), (1, 1), (1, 0), (0, 0))]; b = len(P); P += [c + [a, b_, -a * a * 5.2 + .0042] for a, b_ in q]; I += [[b, b + 1, b + 2], [b, b + 2, b + 3]]
        x += (len(FONT[ch][0]) + 1) * u
    return [Mesh(P, I, lin(col), HEAD)]


def head(o):
    """The whole head: skin, hair, features, hat; and the neck it stands on."""
    H = Head(o.get('shape', {})); o = {**o, 'tip': H.o['tip']}; D, I = H.ball(); R = H.ref(D); m = Mesh(H.world(R), I, 0, HEAD); m.C = skin_paint(o)(R, m.N); L = []; hair = hairline(o.get('line', {}))
    hid = hair(R) if o.get('hat') is None or True else None; m = m.pick(((hid[m.I] < .06) | (R[m.I][:, :, 2] > -.02) & (hid[m.I] < .2)).any(1)); L.append(m)      # no skin where the hair hides it
    if not o.get('hat'): L.append(H.shell(hair, quiff(o['quiff']), hair_paint(o['hair'], o['hair_light'], (o['quiff'].get('to', 1), .5, -.25), 60, .8), 66, 46))
    else: L.append(H.shell(lambda p: np.minimum(hair(p), .80 - p[:, 1]), lambda p: .026 + .01 * noise(p, 40, 5) * 0, hair_paint(o['hair'], o['hair_light'], (.1, 1, .1), 70, .4), 48, 32))
    L += ears(H, o) + brows(H, o) + mouth(H, o) + whiskers(H, o)
    if not o.get('no_eyes'): L += eyes(H, o)
    if o.get('specs'): L += spectacles(H, o)
    if o.get('hat'): L += o['hat'](H)
    sk = lin(o['skin']); rows, W = [], []
    for y, rx, rz, z, wt in ((1.47, .066, .056, .036, bone(Chest=.6, Neck=.4)), (1.52, .056, .052, .038, bone(Neck=.9, Chest=.1)), (1.555, .051, .051, .043, bone(Neck=.75, Head=.25)), (1.59, .051, .053, .047, bone(Neck=.35, Head=.65)), (1.625, .052, .055, .046, HEAD)):
        a = np.arange(16) / 16 * 2 * np.pi; g = o.get('neck', 1); rows.append(np.stack([np.sin(a) * rx * g, 0 * a + y, z + np.cos(a) * rz * g], 1)); W += [wt] * 16
    n = grid(rows, sk, np.array(W), True, True); n = n if (n.N[:, 2] * (n.P[:, 2] - .04)).sum() > 0 else Mesh(n.P, n.I[:, ::-1], n.C, n.W); n.C = np.tile(sk, (len(n.P), 1)) * (1 - .38 * step(1.55, 1.6, n.P[:, 1]))[:, None] * (1 + .04 * noise(n.P, 20, 2))[:, None]; L.append(n); return L


# ---------------------------------------------------------------- the five
def buttons(body, xs, ys, col, r=.0085, off=.004):
    L = []
    for x in xs:
        for y in ys:
            p = surface(body, x, y); q = surface(body, x + .01, y); t = q - p; n = np.array([-t[2], 0, t[0]]); n /= np.linalg.norm(n); n = n if n[2] > 0 else -n; a = np.arange(8) / 8 * 2 * np.pi; u = np.cross([0, 1, 0], n)
            rows = [p + n * (off + dz) + (np.cos(a)[:, None] * u + np.sin(a)[:, None] * [0, 1, 0]) * k for k, dz in ((r, 0), (r * .8, .003), (1e-4, .004))]; m = grid(rows, lin(col), 0, True); m = m if (m.N @ n).mean() > 0 else Mesh(m.P, m.I[:, ::-1], m.C); L.append(m)
    return hung(join(*L), body)


def cloth(m, col, wear=.12, dirt=.25, seed=3):
    return m.paint(col).worn(wear, seed, dirt)


def booted(legs, col, boot, y=.45):
    a, b = legs.split(legs.P[:, 1] - y); return [cloth(a, col, .14, .15), cloth(b, boot)]


def b_stylez():
    f = dict(arms=1.08, chest=1.04); T = fill(part('pirate_locs', 'torso'), **f); skin, shirt = dress(T, SK['b'], '#9db8d8', (.05, .19), .345); full = join(skin, shirt)
    x = lambda P: np.abs(P[:, 0])
    vest = shell(shirt, lambda P: np.minimum.reduce([np.where(P[:, 2] > .04, x(P) - .052 - .02 * step(1.25, 1.45, P[:, 1]), .05), .158 - x(P) - .035 * step(1.36, 1.5, P[:, 1]), P[:, 1] - 1.045, NECK_Y - .012 - P[:, 1]]), .008, '#232a3a', 4)
    return [skin, shirt, vest, buttons(vest, (-.072, .072), np.arange(1.08, 1.36, .055), '#c79a3a'), collar('#a9c3e2', .034, .42, .05), cloth(fill(part('pirate_locs', 'rolled'), **f), '#b4cbe6', .06, 0),
            *booted(part('pirate_locs', 'legs'), '#2b3140', '#3a2517'), cloth(part('pirate_locs', 'feet'), '#3a2517'), cloth(part('pirate_locs', 'boot'), '#4d3220'), cloth(fill(part('pirate_locs', 'sash'), **f), '#c4571c', .15, 0).push(.010),
            strap(join(full, vest), ((-38, 1.46), (-10, 1.27), (28, 1.07), (75, 1.0), (140, 1.1), (200, 1.3), (232, 1.46)), .05, '#4a2e1b', .012), part('pirate_locs', 'sword')]


def bill():
    f = dict(arms=.86, chest=.94, legs=.9); T = fill(part('militia_a', 'torso'), **f); skin, shirt = dress(T, SK['w'], '#26304a', (.06, .26), .36, wear=.16)
    legs = fill(part('militia_a', 'legs'), **f); y, z, ax = legs.P[:, 1], legs.P[:, 2], np.abs(legs.P[:, 0]); shorts, shin = legs.split(y - .50 - .008 * np.sin(z * 90)); shorts.N = shorts.normals(); shorts.push(.008 + .022 * step(.8, .5, shorts.P[:, 1])); shorts.N = shorts.normals(); st, sh = shorts.split(np.minimum(.021 - np.abs(shorts.P[:, 2] - .055), np.abs(shorts.P[:, 0]) - .15)); band, sh = sh.split(.525 - sh.P[:, 1])
    c = np.stack([np.sign(shin.P[:, 0]) * .121, shin.P[:, 1], .072 - .05 * step(.45, .12, shin.P[:, 1])], 1); y = shin.P[:, 1]; shin.P = c + (shin.P - c) * (.86 - .30 * step(.40, .15, y) + .1 * bell(y, .36, .08))[:, None]; shin.N = shin.normals(); feet = fill(part('militia_a', 'feet'), **f); beads = [ball(surface(T, 0, NECK_Y - .03 - .075 * np.cos(a) ** 2, np.sin(a) * .75, np.cos(a)) + [0, 0, .004], .0062, lin('#e2a13a' if i % 3 else '#d8d2c0'), bone(Chest=.8, Neck=.2), 6, 5) for i, a in enumerate(np.linspace(-1.35, 1.35, 15))]
    return [skin, shirt, collar('#2c3854', .036, .62, .035), *beads, cloth(sh, '#12807f', .14, .1), cloth(st, '#e8762a', .1, .1), cloth(band, '#0d6263', .1, 0), cloth(shin, SK['w'], .04, 0), cloth(feet, SK['w'], .04, 0), cloth(fill(part('militia_a', 'sash'), **f), '#d9702a', .14, 0).push(.006), part('pirate_locs', 'sword')]


def chefry():
    f = dict(arms=1.16, chest=1.13, belly=.075, legs=1.1); T = fill(part('militia_a', 'torso'), **f); skin, coat = dress(T, SK['j'], '#e9e4d8', (.03, .05), None, wear=.07)
    legs = fill(part('militia_c', 'legs'), **f); x = lambda P: P[:, 0]; flap = shell(coat, lambda P: np.minimum.reduce([x(P) + .085, .105 - x(P) + .03 * step(1.2, 1.45, P[:, 1]), NECK_Y - .03 - P[:, 1], P[:, 2] - .06, P[:, 1] - 1.04]), .006, '#f1ede2', 5, .05)
    # his apron: a cloth hung from the sash, that goes with his legs
    rows, W = [], []
    for y in np.linspace(1.0, .47, 9):
        near_ = legs.P[(np.abs(legs.P[:, 1] - y) < .06)]; xs = np.linspace(-1, 1, 11) * (.15 + .035 * (1 - y)); t = np.clip((1.0 - y) / .5, 0, 1)
        for x_ in xs:
            q = near_[np.abs(near_[:, 0] - x_) < .05]; z = max(q[:, 2].max() if len(q) else 0, .128 + .022 * (1 - t) + .012 * t - 1.6 * x_ * x_) + .012 + .024 * np.sqrt(t)
            # each side goes with the front of its own leg, so no knee comes through it
            on = [legs.W[np.argmin(((legs.P - [e * max(abs(x_), .07), y, .1]) ** 2).sum(1))] for e in (1, -1)]; side = np.clip(.5 + x_ / .13, 0, 1); rows.append([x_, y + .015 * np.sin(x_ * 40) * t, z]); k = np.clip((.99 - y) / .1, 0, 1); W.append((on[0] * side + on[1] * (1 - side)) * k + bone(Hips=1) * (1 - k))
    apron = grid(np.array(rows).reshape(9, 11, 3), lin('#d9d2c0'), np.array(W)); apron = apron if apron.N[:, 2].mean() > 0 else Mesh(apron.P, apron.I[:, ::-1], apron.C, apron.W); apron = both(apron.worn(.14, 6, .35)); body = join(coat, flap)
    ker = tube([[np.sin(a) * .066, NECK_Y - .004 - .012 * np.cos(a), .038 + np.cos(a) * .067] for a in np.linspace(0, 2 * np.pi, 18, endpoint=False)], .013, lin('#a8261f'), bone(Neck=.5, Chest=.5), 6, closed=True); k = surface(body, 0, NECK_Y - .06); knot = [ball([0, NECK_Y - .022, .118], [.016, .013, .011], lin('#8f1f1a'), bone(Neck=.4, Chest=.6), 8, 6), box([-.014, NECK_Y - .058, k[2] + .014], [1, .25, 0], [-.25, 1, 0], [0, 0, 1], [.022, .06, .006], lin('#a8261f'), bone(Chest=1)), box([.016, NECK_Y - .054, k[2] + .014], [1, -.3, 0], [.3, 1, 0], [0, 0, 1], [.022, .052, .006], lin('#982019'), bone(Chest=1))]
    s = fill(part('militia_c', 'sash'), **{**f, 'belly': .085}); s = cloth(s, '#a8261f', .12, 0).push(.006); h = surface(join(s, body), 0, 1.0, .62, .8); w = bone(Hips=.6, Abdomen=.4); u = np.array([.32, 1, .1]); n = np.array([.62, 0, .8]); d = np.cross(u, n)
    knife = [box(h + n * .02 + np.array([.03, .09, 0]), d, u, n, (.02, .1, .016), lin('#2a1c14'), w), box(h + n * .02 + np.array([-.012, -.045, 0]), d, u, n, (.05, .17, .003), lin((.72, .74, .78)), w)]
    return [skin, coat, flap, apron, ker, *knot, buttons(body, (-.065, .062), np.arange(1.10, 1.44, .068), '#17171b', .0105), cloth(legs, '#2a2a30'), cloth(fill(part('militia_c', 'feet'), **f), '#1b1a1e'), s, *knife, part('pirate_locs', 'sword')]


def chaz():
    f = dict(arms=1.0, chest=1.02); T = fill(part('pirate_lanky', 'torso'), **f); skin, shirt = dress(T, SK['c'], '#1e1e24', (.045, .15), .42, wear=.2); x = lambda P: np.abs(P[:, 0]); legs = part('pirate_frog', 'legs'); body = join(skin, shirt)
    jerkin = shell(shirt, lambda P: np.minimum.reduce([np.where(P[:, 2] > .04, x(P) - .078 - .03 * step(1.25, 1.45, P[:, 1]), .05), .165 - x(P) - .035 * step(1.36, 1.5, P[:, 1]), P[:, 1] - 1.03, NECK_Y - .012 - P[:, 1]]), .009, '#54483a', 7)
    # the flask of the print on his shirt, in chalk on the black; and a real one, corked, at his belt
    c = surface(body, 0, 1.285); W = near([c], body)[0]; F = lambda pts, col='#e8e2d2', dz=.004: Mesh([c + [x_, y_, dz - 3.2 * x_ * x_] for x_, y_ in pts], [[0, i, i + 1] for i in range(1, len(pts) - 1)], lin(col), W); flask = [F([(-.032, -.04), (.032, -.04), (.009, .008), (-.009, .008)]), F([(-.009, .006), (.009, .006), (.009, .034), (-.009, .034)]), F([(-.015, .032), (.015, .032), (.015, .04), (-.015, .04)]), F([(-.022, -.031), (.022, -.031), (.0145, -.014), (-.0145, -.014)], '#5fa04e', .006)]
    h = surface(join(body, legs), 0, .95, -.75, .66) + [-.034, -.02, .026]; w = bone(Hips=.55, UpperLeg_R=.45); a = np.arange(12) / 12 * 2 * np.pi; R = [np.stack([np.sin(a) * r, 0 * a + y, np.cos(a) * r], 1) + h for r, y in ((1e-4, -.055), (.036, -.055), (.039, -.047), (.012, .012), (.010, .034), (.014, .037), (.014, .042), (1e-4, .042))]; C = np.concatenate([np.tile(lin(k), (12, 1)) for k in ('#4f8f3f', '#4f8f3f', '#6fc25a', '#b9d8c4', '#cfe0d6', '#cfe0d6', '#8a6a44', '#8a6a44')])
    b = grid(R, C, w, True, True); b = b if (b.N[:, 0] * (b.P[:, 0] - h[0])).sum() > 0 else Mesh(b.P, b.I[:, ::-1], b.C, b.W); cord = tube([h + [0, .03, 0], h + [.02, .085, -.018]], .0035, lin('#6a4a2c'), w, 5)
    return [skin, shirt, jerkin, collar('#24242b', .032, .5, .03), *flask, b, cord, cloth(legs, '#3f5f92', .16, .2), cloth(part('pirate_lanky', 'feet'), '#e2ddce', .1, .12), cloth(part('militia_a', 'sash'), '#4f8f42', .14, 0).push(.005), part('pirate_lanky', 'sword')]


def d_pop():
    f = dict(arms=1.06, chest=1.05); T = fill(part('pirate_long', 'torso'), **f); x = np.abs(T.P[:, 0]); skin, coat = dress(T, SK['d'], '#26262c', (.05, .17), None, wear=.16); y, z, x = coat.P[:, 1], coat.P[:, 2], np.abs(coat.P[:, 0]); shirt, coat = coat.split(np.where(z > .05, .062 + .035 * step(1.25, 1.5, y) - x, -1)); shirt.paint('#6d6f78').worn(.1, 9)
    seat, under = part('pirate_long', 'legs').split(np.minimum(part('pirate_long', 'legs').P[:, 1] - .90, .10 - part('pirate_long', 'legs').P[:, 2])); edge = shell(coat, lambda P: np.minimum.reduce([.035 - np.abs(np.abs(P[:, 0]) - .092 - .035 * step(1.25, 1.5, P[:, 1])), P[:, 2] - .05, NECK_Y - P[:, 1]]), .008, '#5b4a86', 8); body = join(coat, shirt, edge)
    return [skin, shirt, coat, edge, buttons(body, (-.098, .098), np.arange(1.06, 1.36, .06), '#c9b272'), collar('#5b4a86', .03, .55, .02, .055), cloth(part('pirate_long', 'skirts'), '#24242a', .14, .2), cloth(part('pirate_long', 'cuffs'), '#5b4a86', .1, 0), *booted(under, '#5a6644', '#18181b'), cloth(seat, '#24242a'), cloth(part('pirate_long', 'feet'), '#18181b'), cloth(part('pirate_long', 'boot'), '#2b2a2e'), part('pirate_long', 'belt').push(.004),
            *[Mesh(m.P, m.I, m.C, m.W, m.N) for m in [part('pirate_jerkin', 'pistols')]], part('pirate_long', 'sword')]


SK = dict(b='#d79c74', w='#e6b090', j='#efc0a0', c='#efc09c', d='#dba782')
RED_C = lambda H: [tube([[np.sin(a) * .024, H.world([0, .93, 0])[1] + np.cos(a) * .029, H.world([0, .9, .425])[2] + .036 - 5 * (np.sin(a) * .024) ** 2 - .10 * np.cos(a) * .029] for a in np.radians(np.linspace(130, 410, 15))], .0058, lin('#e0402f'), HEAD, 6, up=(0, 0, 1))]
# who: his body and clothes, his face (see the functions above for what each word does), and his height, breadth
FIGHTERS = {
    'fighter_bstylez': (b_stylez, dict(skin=SK['b'], hair='#1b110c', hair_light='#432b1e', shape=dict(wide=.98, jaw=.2, chin=1.1, nose=1.1), line=dict(line=.79, side=.36), quiff=dict(high=.15, to=1, peak_x=.05, fwd=.03),
        shadow=1., stubble='#23150f', brow=1.25, brow_y=.012, stache=1.6, stache_w=1.05, droop=.03, mouth=.72, smile=.1, open_mouth=.03, no_eyes=True, earring=1,
        specs=dict(frame='#0c0c10', lens=('#38586a', '#070b10'), w=.108, h=.066, round=.022, taper=.10, t=.0056, y=.512)), 1.04, 1.0),
    'fighter_bill': (bill, dict(skin=SK['w'], hair='#1c120d', hair_light='#40291d', shape=dict(wide=.92, jaw=.12, chin=.9, nose=1.12, long=1.06, size=.252), line=dict(line=.82, side=.44), quiff=dict(high=.19, to=1, peak_x=.03, fwd=.02),
        shadow=.16, brow=1.05, brow_y=.03, eye=.95, open=.55, iris='#2c1a10', stache=1.35, stache_w=1.12, droop=.022, beard='goatee', mouth=1.05, smile=1., open_mouth=.62, teeth=True, ears=1.05, neck=.93,
        specs=dict(frame='#2a1a14', w=.094, h=.070, round=.040, t=.0048, y=.505)), 1.03, .93),
    'fighter_chefry': (chefry, dict(skin=SK['j'], hair='#5b3c27', hair_light='#8a6244', beard_col='#6a4830', beard_light='#96704e', shape=dict(wide=1.1, jaw=.24, chin=.9, nose=.92, tip=1., cheeks=1., long=.95, size=.252), line=dict(side=.40), blush=1.,
        brow=1.1, brow_in=-.006, brow_col='#6a4830', eye=.98, open=1.05, iris='#3a2214', stache=1.45, stache_w=1.05, droop=.03, beard='full', beard_len=.035, mouth=.8, smile=.85, open_mouth=.45, teeth=True, no_lips=True, neck=1.12,
        hat=lambda H: bicorne(H, '#1f2a48', '#c23a2c') + RED_C(H)), .97, 1.08),
    'fighter_chaz': (chaz, dict(skin=SK['c'], hair='#6b4a32', hair_light='#94704e', shape=dict(wide=1.0, jaw=.17, chin=1.0, nose=1.0, long=1.05, size=.254), line=dict(side=.42), shadow=.34, stubble='#6a4a30', brow=.85, brow_y=-.004, brow_col='#5e412c',
        eye=1.08, open=1.12, iris='#5f8fb0', stache=.75, stache_w=.95, droop=.02, beard_col='#8a6547', mouth=1.18, smile=1.1, open_mouth=.85, teeth=True, ears=1.12,
        hat=lambda H: slouch(H, '#33363d', '#24262b', '#4a4d55') + badge(H, .885, .021, .044, [('#2c2e35', -1.06, 1.06, -1.12, 1.12), ('#e8dcc0', -1, 1, -1, 1)], .010) + letters(H, 'BREW', .885, .044, .010)), 1.01, .97),
    'fighter_dpop': (d_pop, dict(skin=SK['d'], hair='#271910', hair_light='#4a3222', beard_col='#38241a', beard_light='#5c4030', shape=dict(wide=1.04, jaw=.22, chin=1.0, nose=1.05, size=.252), line=dict(side=.36),
        brow=1.15, brow_y=.004, no_eyes=True, stache=1.5, stache_w=1.1, droop=.032, beard='full', beard_len=.10, mouth=.92, smile=.95, open_mouth=.5, teeth=True, no_lips=True,
        specs=dict(frame='#0e0e10', lens=('#4f97d8', '#0b2550'), w=.110, h=.064, round=.020, taper=.09, t=.0056, y=.505),
        hat=lambda H: tricorne(H, '#17181c', '#8a8d96') + badge(H, .90, .017, .040, [('#f2efe8', -1, 1, -1, 1), ('#141518', -.72, .72, -.28, .28)], .012)), 1.0, 1.0),
}


# ---------------------------------------------------------------- into the file
def write():
    """The looks that were there, as they were; then the fighters."""
    old = {n for n in MESH if n.startswith('fighter_')}; out = bytearray(); views, accs = [], []; ids = {}

    def put(raw, target=None, stride=None):
        while len(out) % 4: out.append(0)
        v = dict(buffer=0, byteOffset=len(out), byteLength=len(raw)); v.update({'target': target} if target else {}); v.update({'byteStride': stride} if stride else {}); out.extend(raw); views.append(v); return len(views) - 1

    def keep(i):
        if i not in ids:
            a = dict(J['accessors'][i]); v = J['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0); a['bufferView'] = put(BIN[o:o + v['byteLength']], v.get('target'), v.get('byteStride')); accs.append(a); ids[i] = len(accs) - 1
        return ids[i]
    meshes, at = [], {}
    for n in J['nodes']:
        if 'mesh' in n and n['name'] not in old:
            m = json.loads(json.dumps(J['meshes'][n['mesh']]))
            for p in m['primitives']:
                p['attributes'] = {k: keep(i) for k, i in p['attributes'].items()}; p['indices'] = keep(p['indices'])
            at[n['name']] = len(meshes); meshes.append(m)
    for a in J['animations']:
        for s in a['samplers']: s['input'], s['output'] = keep(s['input']), keep(s['output'])
    J['skins'][0]['inverseBindMatrices'] = keep(J['skins'][0]['inverseBindMatrices'])

    def acc(arr, ct, ty, norm=False, target=34962, box=False):
        raw = arr.tobytes(); a = dict(bufferView=put(raw, target, arr.itemsize * arr.shape[1] if arr.ndim > 1 and ty != 'SCALAR' and arr.itemsize < 4 else None), componentType=ct, count=len(arr), type=ty)
        if norm: a['normalized'] = True
        if box: a.update(min=arr.min(0).tolist(), max=arr.max(0).tolist())
        accs.append(a); return len(accs) - 1
    nodes = [n for n in J['nodes']]; men = next(i for i, n in enumerate(nodes) if n.get('name') == 'Men'); mat = None
    for n in nodes:
        if 'mesh' in n and n['name'] in at: n['mesh'] = at[n['name']]
    meta = json.load(open(META)); meta['looks'] = {k: v for k, v in meta['looks'].items() if not k.startswith('fighter_')}
    drop = [i for i, n in enumerate(nodes) if n.get('name') in old]
    assert not drop or min(drop) > men or all(i > men for i in drop), 'fighters are the last nodes'
    nodes = [n for i, n in enumerate(nodes) if i not in drop]; nodes[men]['children'] = [i for i in nodes[men]['children'] if i not in drop]
    skin = next(n['skin'] for n in nodes if 'mesh' in n)
    for name, (body, face, h, w) in FIGHTERS.items():
        m = join(*body(), *head(face)); W = m.W.copy(); W[W < np.sort(W, 1)[:, [-4]]] = 0; W /= W.sum(1, keepdims=True); jn = np.argsort(-W, 1, kind='stable')[:, :4]; ww = np.take_along_axis(W, jn, 1); q = np.round(ww * 255).astype(int); q[:, 0] += 255 - q.sum(1); jn = np.where(q > 0, jn, 0)
        N = m.N / np.maximum(1e-9, np.linalg.norm(m.N, axis=1, keepdims=True)); V = np.concatenate([m.P.astype('f4').view('i4').reshape(-1, 3), np.round(N * 127).astype(int), np.round(np.clip(m.C, 0, 1) * 65535).astype(int), jn, q], 1)
        u, first, inv = np.unique(V, axis=0, return_index=True, return_inverse=True); I = inv.ravel()[m.I]; I = I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])]; z = np.zeros((len(u), 1), int)
        at_ = dict(POSITION=acc(m.P[first].astype('<f4'), 5126, 'VEC3', box=True), NORMAL=acc(np.hstack([u[:, 3:6], z]).astype('i1')[:, :4].copy(), 5120, 'VEC3', True), COLOR_0=acc(np.hstack([u[:, 6:9], z + 65535]).astype('<u2'), 5123, 'VEC4', True), JOINTS_0=acc(u[:, 9:13].astype('u1'), 5121, 'VEC4'), WEIGHTS_0=acc(u[:, 13:17].astype('u1'), 5121, 'VEC4', True))
        meshes.append(dict(name=name, primitives=[dict(attributes=at_, indices=acc(I.ravel().astype('<u2' if len(u) < 65536 else '<u4'), 5123 if len(u) < 65536 else 5125, 'SCALAR', target=34963))])); nodes.append(dict(name=name, mesh=len(meshes) - 1, skin=skin)); nodes[men]['children'].append(len(nodes) - 1)
        meta['looks'][name] = dict(h=h, w=w, group='fighter'); print(name.ljust(17), len(I), 'triangles', len(u), 'corners', np.round(m.P.min(0), 2), np.round(m.P.max(0), 2))
    J.update(nodes=nodes, meshes=meshes, accessors=accs, bufferViews=views); J['buffers'] = [dict(byteLength=len(out) + -len(out) % 4)]
    while len(out) % 4: out.append(0)
    js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    dst = os.environ.get('FIGHTERS_OUT', GLB)
    with open(dst, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(out)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(out), b'BIN\0') + bytes(out))
    json.dump(meta, open(META if dst == GLB else dst.replace('.glb', '.json'), 'w'), indent=1); print(os.path.basename(dst), round(os.path.getsize(dst) / 1e6, 2), 'MB')


if __name__ == '__main__':
    write()
