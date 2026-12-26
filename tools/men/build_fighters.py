#!/usr/bin/env python3
"""The five fighters (B-Stylez, Bill, Chefry, Chaz and D-Pop, from the TKA Fightz and Street Brawl games) as pirates: five more looks
in public/models/men.glb and men.json. Only how they look came over: they move, fight and die by the raid's own clips.

  python tools/men/build_fighters.py          after build_men.py has made a new men.glb, and before tools/crew/build_hands.mjs
                                              (needs numpy and scipy; run it again as often as you like: it takes its old figures out first)

A figure is put together from two things:
  - clothes: parts of the looks already in men.glb (a coat's skirts, boots, a sash: every separate piece of a look is one connected
    piece of its mesh), painted again in the fighter's own colours, with crisp edges cut into the mesh where one cloth meets another;
  - a head of his own (human_head.py): MakeHuman's human head pushed into his shape, painted, with eyes, and hair and a beard in locks.
FIGHTERS at the end says who has what. Metres; x to his left, y up, z the way he faces. Colours as they look on a screen ('#rrggbb').
finish.ts leaves the heads of these looks as they are made here (it reworks the other men's).
"""
import json, os, struct, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'blender'))
from quantize_glb import accessor_array, read
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from human_head import Man, REST, EAR, browline, hairline, beardline, lipline, D as HEAD_FILE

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
EYES = HEAD_FILE['I_eye'].astype(int); REST_X = lambda T: REST[T][:, 0, 0]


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


# ---------------------------------------------------------------- the head (human_head.py)
def solid(M, f, thick, col, down=0., seed=0):
    """What the locks lie on: his own skin where f > 0 (the plain head's places), stood off it and hung `down` metres."""
    ok = ~EAR[M.I].any(1) & ~M.inside()[M.I].any(1); m = Mesh(M.P, M.I[ok], 0, HEAD, M.N); m = m.pick(np.ones(len(m.I), bool)); m, _ = m.split(f(REST_OF(M, m.P))); r = REST_OF(M, m.P); e = f(r); t = step(-.01, .16, e); m.P = m.P + m.N * (.0008 + thick * t)[:, None]
    if np.any(down): m.P[:, 1] -= down * t * step(7.45, 6.95, r[:, 1])
    m.N = m.normals(); m.C = np.clip(lin(col) * (1 + .3 * noise(m.P * [3, 1, 3], 60, seed))[:, None], 0, 1); return m


def REST_OF(M, p):
    return M.rest(p)[0]


def neckw(y):
    """How the bones of head, neck and chest share the skin at height y."""
    wn = step(1.575, 1.50, y)[:, None]; wc = step(1.50, 1.455, y)[:, None]; return bone(Head=1) * (1 - wn) + bone(Neck=1) * wn * (1 - .5 * wc) + bone(Chest=1) * wn * .5 * wc


def bandana(H, col, seed=3):
    """A kerchief tied about his head: tight over the skull, rolled along his brow, knotted behind his left ear with two ends hanging."""
    from human_head import finer
    ang = lambda R: np.arctan2(np.abs(R[:, 0]), R[:, 2] - .45); edge = lambda R: R[:, 1] - np.interp(ang(R), [0, .5, .95, 1.4, 1.9, 2.5, 3.15], [8.70, 8.69, 8.62, 8.50, 8.30, 8.02, 7.92])
    m = Mesh(H.P, H.I[~EAR[H.I].any(1)], 0, HEAD, H.N); m = m.pick(np.ones(len(m.I), bool)); A = np.concatenate([m.P, REST_OF(H, m.P)], 1); I = m.I
    for _ in range(2): A, I = finer(A, I, (A[I][:, :, 4] > 7.8).any(1) & ((A[I][:, :, 5] < .9) | (A[I][:, :, 4] > 8.4)).all(1))
    m = Mesh(A[:, :3], I, 0, HEAD); m, _ = m.split(edge(A[:, 3:])); m.C[:] = 0; R = REST_OF(H, m.P); e = edge(R); th = ang(R) * np.sign(R[:, 0] + 1e-9)
    roll = bell(e, .055, .05); pull = np.sin(e * 34 + 2.2 * np.sin(th * 1.5) + noise(R, 5, seed) * 1.2) * step(.10, .22, e) * step(1.2, .5, R[:, 2] * -1 + .6)          # the roll on his brow; the folds drawn back from it to the knot
    m.P = m.P + m.N * (.0065 + .0050 * roll + .0013 * pull * (.4 + .6 * step(.2, 2.2, np.abs(th))) + .0008 * noise(R, 30, seed + 1))[:, None]; m.P[:, 1] += .004 * step(8.9, 9.25, R[:, 1])
    m.N = m.normals(); m.C = np.clip(lin(col) * (1 + .20 * pull + .10 * noise(R, 12, seed) - .30 * bell(e, .12, .03) - .25 * bell(e, .0, .02))[:, None], 0, 1); L = [m, Mesh(m.P - m.N * .003, m.I[:, ::-1], m.C * .5, HEAD)]
    k = H.sP[np.argmin(np.linalg.norm(H.sR - [.42, 8.10, -.42], axis=1))] + [.004, .002, -.012]; L.append(ball(k, .0135, lin(col, .85), HEAD, 10, 7))
    for dx, dz, ln, tw in ((.020, -.030, .105, .3), (-.022, -.036, .080, -.5)):          # its two ends
        t = np.linspace(0, 1, 8)[:, None]; mid = k + np.array([dx, 0, dz]) * np.sin(t * 1.6) + np.array([0, -1, 0]) * ln * t ** 1.25; w = .007 + .019 * t ** .8; a = tw + .5 * np.sin(t * 3); side = np.concatenate([np.cos(a), 0 * a, np.sin(a)], 1); mid = mid + [0, 0, -.004]
        q = grid(np.stack([mid - side * w, mid - side * w * .3 + [.002, 0, -.003], mid + side * w * .4 - [.002, 0, -.002], mid + side * w], 1), np.repeat(lin(col) * (.9 + .15 * np.sin(t * 9)), 4, 0).reshape(-1, 3), HEAD); L.append(both(q, .0016))
    return L


def swept_hair(M, hf, o):
    """Cut close at the sides and nape, long on top: up off his brow, over to one side (to: -1 his right) and back, the front standing a little forward of his brow."""
    q = o['comb']; to = q.get('to', -1); ang = lambda R: np.arctan2(np.abs(R[:, 0]), R[:, 2] - .45); hair, hl = o['hair'], o['hair_light']
    edge = lambda R: R[:, 1] - np.interp(ang(R), [0, .95, 1.3, 1.8, 2.4, 3.15], [8.6, 8.66, 8.70, 8.72, 8.62, 8.55])          # above it: long
    front = lambda R: step(.35, 1.1, R[:, 2]); over = lambda R: step(-.1, .55, to * R[:, 0])          # how near his brow; how far over on the side it is combed to
    wavy = lambda R: .035 * np.sin(R[:, 0] * 21 + 1) + .02 * np.sin(R[:, 0] * 47); hf0 = hf; hf = lambda R: hf0(R) - wavy(R) * (R[:, 2] > .3)      # (no straight edge to it)
    thick = lambda R: q.get('high', .018) * step(-.02, .40, edge(R)) * step(-.02, .13, hf(R)) * (.62 + .55 * front(R) + .10 * over(R) * front(R)) * (1 - .65 * step(.34, .72, np.abs(R[:, 0]))) + .0025
    lid = o.get('hat') or o.get('wrap'); long_ = not lid
    # the body of it: his skull stood off, a lock's furrows in it
    ok = ~EAR[M.I].any(1); m = Mesh(M.P, M.I[ok], 0, HEAD, M.N); m = m.pick(np.ones(len(m.I), bool)); A = np.concatenate([m.P, REST_OF(M, m.P)], 1)
    from human_head import finer
    A, I = finer(A, m.I, (A[m.I][:, :, 4] > 8.5).any(1)); m = Mesh(A[:, :3], I, 0, HEAD); m, _ = m.split(np.minimum(hf(A[:, 3:]), edge(A[:, 3:]) + .10)); R = REST_OF(M, m.P); th = thick(R)
    m.N = m.normals(); m.P = m.P + m.N * (th * .80)[:, None] + np.stack([to * .003 * front(R), .0 * th, .004 * front(R)], 1) * step(.004, .020, th)[:, None]; m.N = m.normals(); m.C = np.clip(mix(hair, hl, .35) * (.8 + .3 * noise(m.P * [2, 5, 2], 60, 3))[:, None], 0, 1); L = [m] if long_ else []
    add = lambda k: L.append(Mesh(k[0], k[1], k[2], HEAD, k[3]))

    def way(R, N):
        f, v = front(R), step(.42, .72, to * R[:, 0]); return np.stack([to * (.30 + .75 * f) * (1 - .6 * v), .30 * f * step(.2, -.3, to * R[:, 0]) - .9 * v - .2 * (1 - f), -1.0 * (1 - f) - .12 * f + .25 * f * step(.3, -.2, to * R[:, 0])], 1)

    def lf(t, R): return thick(R) * (.80 + .28 * np.sin(np.pi * min(1, .15 + .8 * t)))
    lf.here = 1
    tf = lambda R: np.minimum(hf(R) - .015, edge(R))
    if long_: add(M.locks(M.seeds(tf, q.get('n', 420), 5), way, lambda R: q.get('long', .06) * (.6 + .4 * front(R)) * (1 - .45 * step(.35, .7, to * R[:, 0])), q.get('wide', .0085), lf, M.tint(hair, hl, o.get('grey', 0), 4), 5, wild=q.get('wild', .10), thick=.30, taper=2.2))
    # a few loose ones over his brow, on the side it goes to
    if o.get('hat') and not o.get('wrap'): thick = lambda R: .004 + 0 * R[:, 0]
    r = M.seeds(lambda R: np.where((R[:, 2] > .9) & (to * R[:, 0] > .05) & (to * R[:, 0] < .62), .10 - np.abs(hf(R) - .10), -1), q.get('loose', 14), 8)
    if not o.get('wrap'): add(M.locks(r, lambda R, N: np.stack([to * .85 + 0 * R[:, 0], -.55 + 0 * R[:, 0], .1 + 0 * R[:, 0]], 1), .036, .0042, lambda t, R: thick(R) * (1 - .75 * t) + .002, M.tint(hair, hl, 0, 5), 5, wild=.38, taper=1.4))
    # the sides and the nape: short, in the colours measured there
    sf = lambda R: np.minimum(hf(R) + .02, .06 - edge(R)) if long_ else np.minimum(hf(R) + .02, 8.70 - R[:, 1]); r = M.seeds(sf, q.get('m', 700), 15); add(M.locks(r, lambda R, N: np.stack([0 * R[:, 0], -1 + 0 * R[:, 0], -.75 + .5 * step(.6, .9, R[:, 2])], 1), lambda R: .0075 + .010 * step(8.2, 8.75, R[:, 1]), lambda R: .0020 + .0026 * step(8.2, 8.75, R[:, 1]), lambda t, R: .0006 + (.0006 + .0060 * step(8.35, 8.75, R[:, 1])) * (.4 + .6 * t), shades(M, r, .55, hair), 2, wild=.12))
    return L


def shades(M, r, dark, col=None, grey=0., seed=3, k=.55):
    """Hairs in the colour measured where they grow, darker and lighter among themselves (and toward col, by k)."""
    c = M.colour_at(r); g = np.random.default_rng(seed).uniform(0, 1, len(r)) < grey
    if col is not None: c = c + (lin(col) - c) * k
    return lambda t, odd: np.where(g[:, None], np.maximum(c, .16) * (1.0 + .5 * odd[:, None]), c * (dark + (1.25 - dark) * odd[:, None] ** 1.3) * (.85 + .25 * t))


def head(o):
    """The whole head and his neck: skin, eyes, hair, hat."""
    M = Man(o); L = []; add = lambda q: L.append(Mesh(q[0], q[1], q[2], HEAD, q[3]) if len(q[1]) else None)
    P_, I_, C_, N_ = M.fine_skin() if o.get('measured') else (M.P, M.I, M.skin(), M.N); L.append(Mesh(P_, I_, C_, neckw(P_[:, 1]), N_).pick(np.ones(len(I_), bool)))
    for q in M.eyes(): add(q)
    sg = lambda R: np.where(R[:, 0] >= 0, 1., -1.); hair, hl = o['hair'], o['hair_light']
    # brows: short hairs, out and a little up, then down
    B = o.get('brow', {}); by = lambda x: browline(x, B); bt = lambda x: B.get('thick', .045) * (.35 + .75 * np.sin(np.pi * np.clip((x - .05) / .55, .08, .85)))
    bf = lambda R: np.where(R[:, 2] > .8, np.minimum(bt(np.abs(R[:, 0])) - np.abs(R[:, 1] - by(np.abs(R[:, 0]))), np.minimum(np.abs(R[:, 0]) - B.get('gap', .09), B.get('out', .56) - np.abs(R[:, 0]))), -1)
    r_ = M.seeds(bf, B.get('n', 170), 11); add(M.locks(r_, lambda R, N: np.stack([sg(R), .55 - 1.5 * step(.15, .45, np.abs(R[:, 0])), 0 * R[:, 0]], 1), B.get('hair', .0095), B.get('w', .0024), B.get('lift', .0012), shades(M, r_, .6, B.get('col', hair), k=.55) if o.get('measured') else M.tint(B.get('col', hair), hl, 0, 3, .1), 2, wild=.10, thick=.45))
    # his hair
    hf = lambda R: hairline(R, o.get('line', {})); hat = o.get('hat'); under = o.get('under', 8.98); hh = (lambda R: np.minimum(hf(R), under - R[:, 1])) if hat else hf
    fade = o.get('comb', {}).get('fade'); swept = o.get('comb', {}).get('swept')
    if swept: L += swept_hair(M, hf, o)
    else: L.append(solid(M, (lambda R: np.minimum(hh(R), R[:, 1] - np.interp(np.arctan2(np.abs(R[:, 0]), R[:, 2] - .45), [0, 1.0, 1.4, 2.1, 2.6], [8.8, 8.72, 8.66, 7.3, 7.0]))) if fade else hh, .004 if hat else o.get('comb', {}).get('under', .007), lin(hair) * .55))
    if hat and not swept:
        add(M.locks(M.seeds(hh, 190, 5), lambda R, N: np.stack([.2 * sg(R), -1 + 0 * R[:, 0], -.75 + 1.0 * step(.35, .75, R[:, 2])], 1), .022, .0065, .006, M.tint(hair, hl, o.get('grey', 0), 4), 3))
        if o.get('fringe'):      # what shows on his brow under the hat
            add(M.locks(M.seeds(lambda R: np.where(R[:, 2] > .95, np.minimum(R[:, 1] - 8.74, 8.98 - R[:, 1]), -1), 80, 6), lambda R, N: np.stack([.75 + 0 * R[:, 0], -.75 + 0 * R[:, 0], 0 * R[:, 0]], 1), .026, .008, .005, M.tint(hair, hl, 0, 5), 4, wild=.2))
    elif not swept:
        top = lambda R: step(8.72, 9.08, R[:, 1]) * step(-.5, .1, R[:, 2]); q = o.get('comb', {}); to, hi = q.get('to', 1), q.get('high', .02)
        if q.get('crop'):        # long on top, combed up off his brow and over to one side; the sides cut close
            front = lambda R: step(.55, 1.15, R[:, 2]); up = lambda R: step(8.62, 8.86, R[:, 1])
            way = lambda R, N: np.stack([to * (.95 - .35 * front(R)) + 0 * R[:, 0], .75 * front(R), .25 - .75 * front(R)], 1); lf = lambda t, R: .006 + q.get('high', .016) * (.35 + .65 * front(R)) * np.sin(np.pi * min(1, .12 + .62 * t))
            tf = lambda R: np.minimum(hf(R), R[:, 1] - np.interp(np.arctan2(np.abs(R[:, 0]), R[:, 2] - .45), [0, 1.0, 1.5, 2.2, 3.2], [8.8, 8.72, 8.80, 8.75, 8.6])); add(M.locks(M.seeds(tf, q.get('n', 420), 5), way, q.get('long', .07), q.get('wide', .010), lf, M.tint(hair, hl, 0, 4), 5, wild=q.get('wild', .08)))
            sf = lambda R: np.minimum.reduce([hf(R), .02 - tf(R), np.arctan2(np.abs(R[:, 0]), R[:, 2] - .45) - 1.0]); add(M.locks(M.seeds(sf, q.get('m', 520), 15), lambda R, N: np.stack([0 * R[:, 0], -1 + 0 * R[:, 0], -.55 + .5 * step(.5, .8, R[:, 2])], 1), lambda R: .008 + .012 * step(8.2, 8.8, R[:, 1]), lambda R: .0020 + .0030 * step(8.2, 8.8, R[:, 1]), lambda t, R: .0012 + .005 * step(8.3, 8.85, R[:, 1]), M.tint(hair, hl, 0, 14), 2, wild=.12))
        else:
            way = lambda R, N: np.stack([to * .95 * top(R) + .12 * sg(R) * (1 - top(R)), .15 * top(R) - .85 * (1 - top(R)), q.get('on', .55) * top(R) * step(0, .7, R[:, 2]) - .45 * (1 - top(R)) + .7 * (1 - top(R)) * step(.55, .8, R[:, 2])], 1)
            sd = q.get('sides', .024); lf = lambda t, R: .004 * sd / .024 + (hi * top(R) * (.55 + .45 * step(-.1, .9, R[:, 2]) + q.get('front', 0) * step(.7, 1.2, R[:, 2]))) * np.sin(np.pi * min(1, .25 + .62 * t)) + .003 * (1 - top(R)) * sd / .024
            add(M.locks(M.seeds(hf, q.get('n', 520), 5), way, lambda R: sd + (q.get('long', .054) - sd) * top(R), lambda R: .0060 * min(1, .45 + .55 * sd / .024) + q.get('wide', .0030) * top(R), lf, M.tint(hair, hl, o.get('grey', 0), 4), 5 if q.get('long') else 4, wild=q.get('wild', .16)))
        if q.get('fall'):        # a few locks let down on his brow
            add(M.locks(M.seeds(lambda R: np.where((R[:, 2] > 1.0) & (np.abs(R[:, 0] + .12 * to) < .30), np.minimum(R[:, 1] - 8.84, 9.02 - R[:, 1]), -1), q['fall'], 8), lambda R, N: np.stack([to * .55 + 0 * R[:, 0], -.8 + 0 * R[:, 0], 0 * R[:, 0]], 1), .034, .0075, lambda t, R: np.full(len(R), .012 * (1 - t) + .002), M.tint(hair, hl, 0, 5), 5, wild=.22))
    # beard, goatee, moustache
    bc, bl = o.get('beard_col', hair), o.get('beard_light', hl); g = o.get('grey_beard', 0); down = lambda R, N: np.stack([.18 * sg(R) * step(.2, .6, np.abs(R[:, 0])), -1 + 0 * R[:, 0], .35 * step(1.2, .4, R[:, 2])], 1)
    if o.get('beard'):
        q = o['beard']; f = lambda R: np.where(M_LIPS(M, R), -1, beardline(R, q)); lo = lambda R: step(7.5, 7.0, R[:, 1]) * step(.35, 1.15, R[:, 2]); n = q.get('n', 700); ln = q.get('long', .02)
        if q.get('solid', .006): L.append(solid(M, f, q.get('solid', .006), lin(bc) * .6, q.get('drop', 0), 7))
        r_ = M.seeds(f, n, 9); add(M.locks(r_, down, lambda R: q.get('short', .012) + (ln - q.get('short', .012)) * lo(R), lambda R: q.get('w', .006) * (1 + .5 * lo(R)), lambda t, R: q.get('solid', .006) * (1 - .3 * t) + q.get('off', .006) * (.25 + .75 * t) * (.4 + .9 * lo(R)), shades(M, r_, .62, None, g) if o.get('measured') else M.tint(bc, bl, g, 6, q.get('tips', .25)), q.get('seg', 4), hang=q.get('hang', .5), wild=q.get('wild', .16), taper=q.get('taper', 1.6)))
        for (dz, dy, m, k) in q.get('mass', ()):      # a long one: more of them under the first, hung lower
            r = M.seeds(lambda R: np.where(R[:, 2] > .75, np.minimum(f(R), 7.32 - R[:, 1]), -1), m, 20 + m); r = r * [1 + dy * 3, 1, 1] + [0, dy, dz]; add(M.locks(r, down, lambda R: ln * k * (1.15 - .75 * (np.abs(R[:, 0]) / .6).clip(0, 1) ** 1.5), q.get('w', .006) * 1.15, lambda t, R: np.full(len(R), .004), M.tint(bc, bl, g, 21 + m, q.get('tips', .25)), 5, hang=1.5, wild=q.get('wild', .16) * 1.1, taper=1.7, rough=.55, thick=.5))
    if o.get('goatee'):
        q = o['goatee']; L.append(solid(M, M.goat, .005, lin(bc) * .6)); add(M.locks(M.seeds(M.goat, q.get('n', 190), 9), lambda R, N: np.stack([-.35 * R[:, 0] / .2, -1 + 0 * R[:, 0], 0 * R[:, 0]], 1), q.get('long', .017), .0055, lambda t, R: np.full(len(R), .003 + .005 * t), M.tint(bc, bl, g, 6), 4, hang=.6, wild=.12))
    if o.get('stache'):
        q = o['stache']; f = lambda R: np.where(M_LIPS(M, R), -1, lipline(R, q)); full = q.get('full', 1); L.append(solid(M, f, .004 * full, lin(bc) * .6)) if full > .5 else None
        r_ = M.seeds(f, q.get('n', 170), 10); add(M.locks(r_, lambda R, N: np.stack([sg(R) * (.35 + 1.5 * step(0, .16, np.abs(R[:, 0]))), -.95 - .9 * step(.18, .36, np.abs(R[:, 0])), 0 * R[:, 0]], 1), q.get('long', .017), q.get('w', .0045), lambda t, R: np.full(len(R), (.003 + .0045 * np.sin(np.pi * min(1, .2 + .7 * t))) * full), shades(M, r_, .75, None, q.get('grey', 0)) if o.get('measured') else M.tint(q.get('col', bc), q.get('light', bl), q.get('grey', g), 6), 4, wild=.10))
    if o.get('earring'): e = M.sP[M.sE & (np.sign(M.sP[:, 0]) == o['earring'])]; lobe = e[e[:, 1].argmin()]; a = np.linspace(0, 2 * np.pi, 14, endpoint=False); L.append(tube(lobe + [o['earring'] * .001, -.0055, 0] + np.stack([0 * a, np.sin(a) * .0085, np.cos(a) * .0085], 1), .0014, lin('#d8a83a'), HEAD, 5, closed=True))
    if o.get('specs'): L += spectacles(M, o['specs'])
    if o.get('wrap'): L += o['wrap'](M)
    if hat:                  # set back a little, clear of his eyes
        t = -np.radians(o.get('tip', 5)); c, s_ = np.cos(t), np.sin(t); q0 = np.array([0, M.at[1] + 8.62 * M.size, M.at[2] + .1 * M.size]); R = np.array([[1, 0, 0], [0, c, -s_], [0, s_, c]]).T
        for h in hat(M): h.P = (h.P - q0) @ R + q0; h.N = h.N @ R; L.append(h)
    return L


def M_LIPS(M, R):
    x, y = np.abs(R[:, 0]), R[:, 1]; return (x < .25) & (y < 7.605 - .35 * x * x) & (y > 7.36 + 1.2 * x * x) & (R[:, 2] > 1.2)


def spectacles(M, g):
    """Round ones, in a thin frame: before his eyes, their arms to his ears."""
    L = []; T = EYES; fr = lin(g['frame']); c = [M.P[np.unique(T[REST_X(T) * s > 0])].mean(0) for s in (1, -1)]; w, h = g.get('w', .0265), g.get('h', .0215); f = max(M.sP[(np.abs(M.sR[:, 0]) < .5) & (np.abs(M.sR[:, 1] - 8.2) < .2)][:, 2].max(), c[0][2] + .02) - .004; Y = c[0][1] + g.get('up', -.002)
    bow = lambda x: f - 3.2 * x * x
    for s, e in zip((1, -1), c):
        X = e[0] + s * .0035; a = np.linspace(0, 2 * np.pi, 24, endpoint=False); x = X + np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .85 * w; y = Y + np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .9 * h; L.append(tube(np.stack([x, y, bow(x)], 1), .0013, fr, HEAD, 5, closed=True))
        o = X + s * w; r = M.sP[M.sE & (M.sP[:, 0] * s > 0)]; ear = r[(r[:, 1] > np.quantile(r[:, 1], .75))].mean(0); side = M.sP[~M.sE & (M.sP[:, 0] * s > 0) & (np.abs(M.sP[:, 1] - Y - .004) < .01)][:, 0]; wx = np.abs(side).max() + .004; p0 = np.array([o, Y + .005, bow(np.array([o]))[0]]); k = np.linspace(0, 1, 6); L.append(tube(np.stack([s * (abs(o) + (wx - abs(o)) * np.sin(k * np.pi / 2) ** .8), p0[1] + (ear[1] + .006 - p0[1]) * k, p0[2] + (ear[2] - p0[2]) * k], 1), .0013, fr, HEAD, 5))
    i = c[0][0] + .0035 - w; xs = np.linspace(-i, i, 7); L.append(tube(np.stack([xs, Y + .004 + .004 * (1 - (xs / i) ** 2), bow(xs) + .001], 1), .0013, fr, HEAD, 5)); return L


# ---------------------------------------------------------------- hats: felt round the skull
def ring(H, y, k, n=36, dz=0., a0=0.):
    """A ring round the skull at height y (0 his chin, 1 his crown, more: over it), k metres off it."""
    a = a0 + np.arange(n) / n * 2 * np.pi; s, c = np.sin(a), np.cos(a); h = 7.0 + 2.32 * y; z0 = H.at[2] + .45 * H.size; q = (np.abs(H.sR[:, 1] - min(h, 8.98)) < .07) & ~H.sE; p = H.sP[q]
    b = np.arctan2(p[:, 0], p[:, 2] - z0); r = np.hypot(p[:, 0], p[:, 2] - z0); R = np.array([r[np.abs((b - t + np.pi) % (2 * np.pi) - np.pi) < .16].max(initial=0) for t in a]); R = np.interp(a, a[R > 0], R[R > 0], period=2 * np.pi); R = (np.roll(R, 1) + 2 * R + np.roll(R, -1)) / 4 + .002 + (k if np.isscalar(k) else k)
    R = np.maximum(R, 1e-4); return np.stack([s * R, 0 * a + H.at[1] + h * H.size + dz, z0 + c * R], 1), a


def crown(H, felt, y0, y1, top=.006, band=None, taper=0.):
    R = [ring(H, y, k)[0] for y, k in ((y0, .009), (y0 + .1, .011), (y0 + .2, .010 - taper * .5), (y1 - .11, .006 - taper), (y1 - .04, -.004 - taper), (y1, -.020 - taper), (y1 + .025, -.045), (y1 + .035, -.3))]
    C = np.concatenate([np.tile(lin(band) if band and i < 2 else lin(felt), (len(r), 1)) for i, r in enumerate(R)]); m = grid(R, C, HEAD, True, True); return m if (m.N * (m.P - m.P.mean(0))).sum() > 0 else Mesh(m.P, m.I[:, ::-1], m.C, HEAD)


def sheet(rows, felt, edge=None, w=.006):
    """A brim: a sheet with a back, and a trim along its rim."""
    m = grid(rows, lin(felt), HEAD, True); back = Mesh(m.P - m.N * .004, m.I[:, ::-1], lin(felt, .75), HEAD); L = [m, back]; r = np.asarray(rows[-1])
    L.append(tube(r, .0034 if edge is None else .0045, lin(edge) if edge else lin(felt, .9), HEAD, 5, closed=True)); return join(*L)


def tricorne(H, felt, trim, y0=.70, turn=0.):
    a = ring(H, y0, 0)[1]; cr = np.max([np.cos(a - c - turn) for c in (0, 2.23, -2.23)], 0).clip(0) ** 5; r = lambda k, z: ring(H, y0, k)[0] + np.stack([0 * a, z, 0 * a], 1)
    return [crown(H, felt, y0, 1.06), sheet([r(.008 + 0 * a, -.002 + 0 * a), r(.03 + .055 * cr, -.004 + .004 * cr), r(.037 + .085 * cr, .035 - .025 * cr), r(.034 + .10 * cr, .088 - .066 * cr)], felt, trim)]


def slouch(H, felt, band, crown_col, y0=.70, side=1):
    a = ring(H, y0, 0)[1]; s, c = np.sin(a), np.cos(a); up = (s * side).clip(0) ** 2; r = lambda k, z: ring(H, y0, k)[0] + np.stack([0 * a, z, 0 * a], 1); wv = .006 * np.sin(3 * a + 1)
    return [crown(H, crown_col, y0, 1.09, band=band), sheet([r(.007 + 0 * a, -.002 + 0 * a), r(.045 - .018 * up, -.006 + .02 * up + wv * .4), r(.09 - .045 * up, -.02 + .085 * up + wv + .006 * (c < 0))], felt, None)]


def bicorne(H, felt, trim, y0=.71):
    """Worn athwart: a broad face to the front, its points over his shoulders."""
    a = ring(H, y0, 0)[1]; s, c = np.sin(a), np.cos(a); pt = np.abs(s) ** 6; r = lambda k, z: ring(H, y0, k)[0] + np.stack([0 * a, z, 0 * a], 1); hi = np.abs(c) ** .7
    return [crown(H, felt, y0, 1.08), sheet([r(.008 + 0 * a, -.002 + 0 * a), r(.018 + .045 * pt, .002 + .0 * a), r(.024 + .085 * pt, .05 * hi + .004), r(.022 + .115 * pt, .128 * hi - .012 * pt)], felt, trim)]


def cap(H, wool, y0=.655, dark=.6):
    """A sailor's knitted cap, turned up at the edge."""
    n = 60; rib = lambda k: .0014 * np.cos(np.arange(n) * np.pi) * k; up = lambda y, k, r=1.: ring(H, y, k + rib(r), n)[0]
    R = [up(y0 + .01, .006), up(y0, .013), up(y0 + .03, .018), up(y0 + .11, .017), up(y0 + .135, .012), up(y0 + .13, .008), up(.90, .010), up(.98, .003), up(1.04, -.014), up(1.075, -.036), up(1.09, -.062, .5), up(1.094, -.3, 0)]
    C = np.concatenate([lin(wool) * (dark + (1 - dark) * (np.arange(n) % 2 == 0))[:, None] * (.62 if i in (4, 5) else 1) for i in range(len(R))]); m = grid(R, C, HEAD, True, True)
    m = m if (m.N * (m.P - m.P.mean(0))).sum() > 0 else Mesh(m.P, m.I[:, ::-1], m.C, HEAD); m.C = np.clip(m.C * (1 + .22 * noise(m.P, 150, 4) + .1 * noise(m.P, 400, 5))[:, None], 0, 1); return [m]


def straw(H, felt, band, y0=.695, wide=.10):
    """A broad planter's hat, its brim a little waved."""
    a = ring(H, y0, 0)[1]; c = np.cos(a); r = lambda k, z: ring(H, y0, k)[0] + np.stack([0 * a, z, 0 * a], 1); wv = .010 * np.sin(2 * a + .6) + .004 * np.sin(5 * a); return [crown(H, felt, y0, 1.07, band=band), sheet([r(.007 + 0 * a, 0 * a), r(wide * .5 + 0 * a, .002 + wv * .5), r(wide + .012 * np.sin(a) ** 2, .006 + wv + .010 * np.sin(a) ** 2)], felt, None)]


# ---------------------------------------------------------------- the five
def neckcloth(body, col, spots, drop=.13, side=0., seed=0):
    """A neckerchief: a cloth rolled round his neck, its point on his chest. spots: the pale pattern printed on it."""
    a = np.linspace(-np.pi, np.pi, 49)[:-1]; s, c = np.sin(a), np.cos(a); f = np.exp(-((a - side) / .62) ** 2); b = np.exp(-((np.abs(a) - np.pi) / .5) ** 2); fold = lambda k, q: .0035 * np.sin(a * k + q); rows = []
    for t in np.linspace(0, 1, 9):
        roll = np.sin(np.pi * min(1, t * 1.6)); y = NECK_Y + .018 + .012 * b - t * (.020 + (drop + .02) * f) - .012 * f; r = .062 + .017 * roll + (.010 + .012 * f) * t + fold(5, t * 5) * (1 + t) + fold(9, 2 - t * 7) * .8; p = np.stack([s * r, y, .038 + c * r * 1.04], 1)
        g = np.array([np.hypot(*(surface(body, 0, y[i], s[i], c[i]) - [0, 0, .04])[[0, 2]]) if y[i] < NECK_Y - .015 else 0 for i in range(len(a))]); g = np.maximum.reduce([np.roll(g, k) for k in (-1, 0, 1)]); g = sum(np.roll(g, k) for k in (-2, -1, 0, 1, 2)) / 5 + .008; r = np.maximum(r, np.minimum(g, .092 + .06 * f)); p = np.stack([s * r, y, .04 + c * r], 1)
        rows.append(p)
    m = grid(rows, lin(col), 0, True); m = m if (m.N[:, 2] * (m.P[:, 2] - .04)).sum() > 0 else Mesh(m.P, m.I[:, ::-1], m.C); m = Mesh(m.P, m.I, m.C, near(m.P, body))
    n = noise(m.P, 170, seed + 1); m.C = np.clip(m.C * (1 + .25 * noise(m.P, 45, seed))[:, None], 0, 1); m.C += (lin(spots) - m.C) * (step(.35, .55, n) * .6)[:, None]; return both(m, .002)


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
            *booted(part('pirate_locs', 'legs'), '#2b3140', '#3a2517'), cloth(part('pirate_locs', 'feet'), '#3a2517'), cloth(part('pirate_locs', 'boot'), '#4d3220'), cloth(fill(part('pirate_locs', 'sash'), **f), '#9a4a24', .15, 0).push(.010),
            strap(join(full, vest), ((-38, 1.46), (-10, 1.27), (28, 1.07), (75, 1.0), (140, 1.1), (200, 1.3), (232, 1.46)), .05, '#4a2e1b', .012), part('pirate_locs', 'sword')]


def bill():
    f = dict(arms=.86, chest=.94, legs=.9); T = fill(part('militia_a', 'torso'), **f); skin, shirt = dress(T, SK['w'], '#26304a', (.06, .26), .36, wear=.16)
    legs = fill(part('militia_a', 'legs'), **f); y, z, ax = legs.P[:, 1], legs.P[:, 2], np.abs(legs.P[:, 0]); shorts, shin = legs.split(y - .50 - .008 * np.sin(z * 90)); shorts.N = shorts.normals(); shorts.push(.008 + .022 * step(.8, .5, shorts.P[:, 1])); shorts.N = shorts.normals(); st, sh = shorts.split(np.minimum(.021 - np.abs(shorts.P[:, 2] - .055), np.abs(shorts.P[:, 0]) - .15)); band, sh = sh.split(.525 - sh.P[:, 1])
    c = np.stack([np.sign(shin.P[:, 0]) * .121, shin.P[:, 1], .072 - .05 * step(.45, .12, shin.P[:, 1])], 1); y = shin.P[:, 1]; shin.P = c + (shin.P - c) * (.86 - .30 * step(.40, .15, y) + .1 * bell(y, .36, .08))[:, None]; shin.N = shin.normals(); feet = fill(part('militia_a', 'feet'), **f); beads = [ball(surface(T, 0, NECK_Y - .03 - .075 * np.cos(a) ** 2, np.sin(a) * .75, np.cos(a)) + [0, 0, .004], .0062, lin('#e2a13a' if i % 3 else '#d8d2c0'), bone(Chest=.8, Neck=.2), 6, 5) for i, a in enumerate(np.linspace(-1.35, 1.35, 15))]
    return [skin, shirt, collar('#2c3854', .036, .62, .035), *beads, cloth(sh, '#3d6a68', .14, .1), cloth(st, '#a86a3a', .1, .1), cloth(band, '#2f5452', .1, 0), cloth(shin, SK['w'], .04, 0), cloth(feet, SK['w'], .04, 0), cloth(fill(part('militia_a', 'sash'), **f), '#a5562a', .14, 0).push(.006), part('pirate_locs', 'sword')]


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
    s = fill(part('militia_c', 'sash'), **{**f, 'belly': .085}); s = cloth(s, '#8e2a22', .12, 0).push(.006); h = surface(join(s, body), 0, 1.0, .62, .8); w = bone(Hips=.6, Abdomen=.4); u = np.array([.32, 1, .1]); n = np.array([.62, 0, .8]); d = np.cross(u, n)
    knife = [box(h + n * .02 + np.array([.03, .09, 0]), d, u, n, (.02, .1, .016), lin('#2a1c14'), w), box(h + n * .02 + np.array([-.012, -.045, 0]), d, u, n, (.05, .17, .003), lin((.72, .74, .78)), w)]
    return [skin, coat, flap, apron, ker, *knot, buttons(body, (-.065, .062), np.arange(1.10, 1.44, .068), '#17171b', .0105), cloth(legs, '#2a2a30'), cloth(fill(part('militia_c', 'feet'), **f), '#1b1a1e'), s, *knife, part('pirate_locs', 'sword')]


def chaz():
    f = dict(arms=1.0, chest=1.02); T = fill(part('pirate_lanky', 'torso'), **f); skin, shirt = dress(T, SK['c'], '#1e1e24', (.045, .15), .42, wear=.2); x = lambda P: np.abs(P[:, 0]); legs = part('pirate_frog', 'legs'); body = join(skin, shirt)
    jerkin = shell(shirt, lambda P: np.minimum.reduce([np.where(P[:, 2] > .04, x(P) - .078 - .03 * step(1.25, 1.45, P[:, 1]), .05), .165 - x(P) - .035 * step(1.36, 1.5, P[:, 1]), P[:, 1] - 1.03, NECK_Y - .012 - P[:, 1]]), .009, '#54483a', 7)
    # a corked flask at his belt
    h = surface(join(body, legs), 0, .95, -.75, .66) + [-.034, -.02, .026]; w = bone(Hips=.55, UpperLeg_R=.45); a = np.arange(12) / 12 * 2 * np.pi; R = [np.stack([np.sin(a) * r, 0 * a + y, np.cos(a) * r], 1) + h for r, y in ((1e-4, -.055), (.036, -.055), (.039, -.047), (.012, .012), (.010, .034), (.014, .037), (.014, .042), (1e-4, .042))]; C = np.concatenate([np.tile(lin(k), (12, 1)) for k in ('#4f8f3f', '#4f8f3f', '#6fc25a', '#b9d8c4', '#cfe0d6', '#cfe0d6', '#8a6a44', '#8a6a44')])
    b = grid(R, C, w, True, True); b = b if (b.N[:, 0] * (b.P[:, 0] - h[0])).sum() > 0 else Mesh(b.P, b.I[:, ::-1], b.C, b.W); cord = tube([h + [0, .03, 0], h + [.02, .085, -.018]], .0035, lin('#6a4a2c'), w, 5)
    return [skin, shirt, jerkin, neckcloth(body, '#4b3478', '#cfc6de', .12, .25, 3), b, cord, cloth(legs, '#46587a', .16, .2), cloth(part('pirate_lanky', 'feet'), '#e2ddce', .1, .12), cloth(part('militia_a', 'sash'), '#5b6b3f', .14, 0).push(.005), part('pirate_lanky', 'sword')]


def d_pop():
    f = dict(arms=1.06, chest=1.05); T = fill(part('pirate_long', 'torso'), **f); x = np.abs(T.P[:, 0]); skin, coat = dress(T, SK['d'], '#26262c', (.05, .17), None, wear=.16); y, z, x = coat.P[:, 1], coat.P[:, 2], np.abs(coat.P[:, 0]); shirt, coat = coat.split(np.where(z > .05, .062 + .035 * step(1.25, 1.5, y) - x, -1)); shirt.paint('#6d6f78').worn(.1, 9)
    seat, under = part('pirate_long', 'legs').split(np.minimum(part('pirate_long', 'legs').P[:, 1] - .90, .10 - part('pirate_long', 'legs').P[:, 2])); edge = shell(coat, lambda P: np.minimum.reduce([.035 - np.abs(np.abs(P[:, 0]) - .092 - .035 * step(1.25, 1.5, P[:, 1])), P[:, 2] - .05, NECK_Y - P[:, 1]]), .008, '#4d4456', 8); body = join(coat, shirt, edge)
    return [skin, shirt, coat, edge, buttons(body, (-.098, .098), np.arange(1.06, 1.36, .06), '#c9b272'), neckcloth(body, '#26262b', '#b9b4aa', .10, -.2, 5), cloth(part('pirate_long', 'skirts'), '#24242a', .14, .2), cloth(part('pirate_long', 'cuffs'), '#4d4456', .1, 0), *booted(under, '#5a6644', '#18181b'), cloth(seat, '#24242a'), cloth(part('pirate_long', 'feet'), '#18181b'), cloth(part('pirate_long', 'boot'), '#2b2a2e'), part('pirate_long', 'belt').push(.004),
            *[Mesh(m.P, m.I, m.C, m.W, m.N) for m in [part('pirate_jerkin', 'pistols')]], part('pirate_long', 'sword')]


SK = dict(b='#d3a087', w='#dca688', j='#e4b196', c='#dfab8a', d='#d3a080')
# who: his body and clothes; his face, after his own photograph ('shape' in MakeHuman's words, the rest in human_head.py's); his height and breadth
FIGHTERS = {
    'fighter_bstylez': (b_stylez, dict(measured='head_bstylez.npz', shape={'mouth-corner-puller': .25, 'jaw-narrow': .35, 'head-scale-horiz-decr': .5, 'skull-narrow': .1}, skin='#d6a288', hair='#1c1511', hair_light='#4a392d', beard_col='#4a4039', beard_light='#7a6c62', grey_beard=.18, iris='#22140d', white=.72, glint=.6, lids=dict(wide=1.13, open=1.24, hood=.014), bright=1.36, ruddy=.95, close=.40, rested=.75, lips=.95, brow=dict(col='#2a1d16', thick=.040, arch=.03, y=8.375, w=.0016, hair=.0075, lift=.0004, n=230),
        line=dict(at=[(0, 8.92), (.3, 8.91), (.55, 8.87), (.75, 8.79), (.92, 8.63), (1.0, 8.52), (1.08, 8.2), (1.14, 7.95), (1.42, 7.95), (1.5, 8.25), (1.75, 8.22), (2.0, 7.95), (2.15, 7.65), (2.4, 7.4), (3.15, 7.25)]), comb=dict(swept=1, to=-1, high=.0185, long=.060, wide=.0072, wild=.07, loose=16, n=560, m=680),
        beard=dict(long=.0050, short=.0036, n=900, w=.0014, off=.0016, solid=0, hang=.12, seg=1, cheek=-.03, neck=6.95), stache=dict(wide=.33, long=.0065, w=.0015, n=220, full=.25, droop=.8), earring=1, teeth=0,
        hat=lambda H: tricorne(H, '#1d1b1c', '#a5813a', y0=.735), wrap=lambda H: bandana(H, '#8c2f27')), 1.04, 1.0),
    'fighter_bill': (bill, dict(skin=SK['w'], hair='#1c130e', hair_light='#40291d', iris='#33201a', shape={'head-oval': .5, 'head-scale-vert-incr': .15, 'head-scale-horiz-decr': .22, 'cheek-bones-incr': .3, 'nose-scale-vert-incr': .15, 'nose-point-width-incr': .4, 'chin-width-decr': .15,
        'mouth-corner-puller': .75, 'mouth-upward-retraction': .5, 'mouth-scale-horiz-incr': .3, 'eye-slit': .10, 'age': .06},
        brow=dict(thick=.054, arch=.055), stubble=.16, goatee=dict(long=.017), stache=dict(wide=.40, droop=1.15, long=.019, n=210), neck=.95, specs=dict(frame='#a88a52'), tip=2, hat=lambda H: cap(H, '#66676b')), 1.03, .93),
    'fighter_chefry': (chefry, dict(skin=SK['j'], hair='#4a3122', hair_light='#7d5638', beard_col='#4a2e1c', beard_light='#9a6238', grey_beard=.07, iris='#38241a', blush=.8, shape={'head-round': .5, 'head-fat-incr': .55, 'cheek-volume-incr': .5, 'nose-scale-vert-decr': .1, 'nose-point-width-incr': .65, 'nose-volume-incr': .3,
        'mouth-corner-puller': .75, 'mouth-upward-retraction': .5, 'eye-slit': .16, 'mouth-open': .10},
        brow=dict(thick=.040, arch=.05, col='#6b4a30'), beard=dict(long=.070, short=.021, n=470, w=.0070, hang=.7, off=.016, solid=.005, neck=6.95, cheek=.02, tips=.1, taper=1.7, seg=4, mass=((.006, -.020, 130, 1.0), (.016, -.045, 140, 1.05), (.024, -.034, 95, 1.0))), stache=dict(wide=.40, droop=1.1, long=.022, n=220, col='#7a4a2a'), neck=1.08,
        hat=lambda H: tricorne(H, '#1f2a45', '#8e3328')), .97, 1.08),
    'fighter_chaz': (chaz, dict(skin=SK['c'], hair='#5a402c', hair_light='#8c6a4a', beard_col='#6e4f36', beard_light='#a5825e', iris='#6c8fa3', blush=.3, shape={'head-square': .25, 'chin-width-incr': .25, 'nose-point-width-incr': .35, 'nose-point-up': .2, 'ear-wing-incr': .6, 'ear-scale-incr': .15,
        'mouth-corner-puller': .7, 'mouth-upward-retraction': .55, 'mouth-scale-horiz-incr': .4, 'eye-slit': .10, 'mouth-lowerlip-volume-decr': .5},
        brow=dict(thick=.036, arch=.035, col='#5e432e'), stubble=.30, beard=dict(long=.0075, short=.0055, n=640, w=.0028, off=.0015, solid=0, hang=.15, cheek=-.05, neck=6.95, seg=2), stache=dict(wide=.34, long=.007, n=120, full=.35), hat=lambda H: slouch(H, '#4b4844', '#2e2a27', '#524f4a')), 1.01, .97),
    'fighter_dpop': (d_pop, dict(skin=SK['d'], hair='#1a120e', hair_light='#38271d', beard_col='#221813', beard_light='#4c382b', grey_beard=.16, iris='#2e1c13', blush=.5, shape={'head-round': .3, 'head-fat-incr': .3, 'nose-point-width-incr': .4, 'nose-scale-vert-incr': .1, 'mouth-corner-puller': .35, 'mouth-upperlip-volume-decr': .3, 'age': .08},
        brow=dict(thick=.050, arch=.035), beard=dict(long=.026, short=.018, n=600, w=.0051, seg=3, off=.008, hang=.4, solid=.004, neck=6.95, cheek=.05), stache=dict(wide=.38, long=.018, n=200), fringe=1, line=dict(line=8.76), neck=1.04, hat=lambda H: straw(H, '#b7a27c', '#4a4038')), 1.0, 1.0),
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
