"""A man's head for build_fighters.py: MakeHuman's own human head (human_head.npz, cut out by extract_human_head.py; CC0), pushed into his
shape by MakeHuman's own shapes ('nose-hump-incr': .5), then painted, and given eyes, and hair and a beard in locks that lie along the skin.

Places on a face are given on the head as it is before it is shaped, so 'the corner of the mouth' is one place for every man. Its units
are decimetres: the lips meet at 7.51, the nose ends at 7.82, the eyes are at 8.22, the crown at 9.30; x to his left, z forward.
"""
import os
import numpy as np
from scipy.spatial import cKDTree

D = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'human_head.npz')); NAMES = {str(n): i for i, n in enumerate(D['names'])}
REST = D['P'].astype(float); D_ = D; SKIN = D['I_skin'].astype(int); SIZE, CHIN = .106, 1.560
lin = lambda h: np.array([(int(h.lstrip('#')[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)]) if isinstance(h, str) else np.asarray(h, float)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def bell(x, c, s):
    return np.exp(-((x - c) / s) ** 2)


def noise(p, f, seed=0):
    r = np.random.default_rng(seed); return sum(np.sin(p @ (r.normal(size=3) * f) + r.uniform(0, 7)) for _ in range(6)) / 3.2


x_, y_, z_ = REST.T; only = lambda x=0, y=0, z=0: np.stack([x + 0 * x_, y + 0 * x_, z + 0 * x_], 1)
# a few that MakeHuman has not, for the skull above the brow (his hats and hair hide it, but his hairline is there)
MORE = {'skull-wide': lambda: only(x=x_ * .30 * bell(y_, 8.95, .28)), 'skull-narrow': lambda: only(x=-x_ * .30 * bell(y_, 8.95, .28)), 'crown-wide': lambda: only(x=x_ * .35 * step(8.85, 9.2, y_)), 'crown-up': lambda: only(y=.25 * step(8.6, 9.25, y_)), 'crown-down': lambda: only(y=-.25 * step(8.6, 9.25, y_)),
        'jaw-wide': lambda: only(x=x_ * .20 * bell(y_, 7.3, .28) * step(-.2, .5, z_)), 'jaw-narrow': lambda: only(x=-x_ * .20 * bell(y_, 7.3, .28) * step(-.2, .5, z_))}


def push(n):
    """One of MakeHuman's shapes, for every point."""
    if n in MORE: return MORE[n]()
    o = np.zeros_like(REST)
    for k in ([n] if n in NAMES else [n.replace('eye-', 'eye-%s-' % s, 1) for s in ('left', 'right')] if n.replace('eye-', 'eye-left-', 1) in NAMES else ['l-' + n, 'r-' + n]):
        i = NAMES[k]; a, b = D['at'][i], D['at'][i + 1]; o[D['idx'][a:b]] += D['val'][a:b] * float(D['k'])
    return o


def normals(P, I):
    f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); o = np.zeros_like(P)
    for k in range(3): np.add.at(o, I[:, k], f)
    return o / np.maximum(1e-12, np.linalg.norm(o, axis=1, keepdims=True))


REST_N = normals(REST, SKIN)
much = lambda *n: np.clip(sum(np.linalg.norm(push(k), axis=1) / np.linalg.norm(push(k), axis=1).max() for k in n), 0, 1)
EAR = (much('ear-scale-incr') > .2) & (np.abs(REST[:, 0]) > np.interp(REST[:, 1], [8.28, 8.38], [.735, .80])) & (REST[:, 1] < 8.40); LIPS = much('mouth-lowerlip-volume-incr', 'mouth-upperlip-volume-incr')
round_ = lambda p: np.arctan2(np.abs(p[:, 0]), p[:, 2] - .45)          # how far round his head from the front, 0 to pi


def hairline(p, o):
    """Above 0 where hair grows. o: line (its height over the brow), burn (how far down the sideburns come), temple (how far it goes back there)."""
    if 'at' in o: return p[:, 1] - np.interp(round_(p), *zip(*o['at'])) - .02 * noise(p, 22, 1)
    a, h, b, t = round_(p), o.get('line', 8.93), o.get('burn', 7.9), o.get('temple', .0)
    return p[:, 1] - np.interp(a, [0, .35, .62, .88, 1.04, 1.13, 1.2, 1.42, 1.5, 1.75, 2.0, 2.15, 2.4, 3.15], [h, h + .01, h - .06 + t, 8.62 + t, 8.45, 8.1, b, b, 8.25, 8.40, 8.05, 7.65, 7.40, 7.25]) - .02 * noise(p, 22, 1)


def beardline(p, o):
    """Above 0 where a beard grows. o: cheek (how high up the cheek), neck (how far down the throat)."""
    a, x, y, c = round_(p), np.abs(p[:, 0]), p[:, 1], o.get('cheek', 0)
    top = np.interp(a, [0, .2, .27, .36, .5, .7, .9, 1.08, 1.4, 1.52, 1.7, 1.9], [7.31, 7.33, 7.44, 7.58, 7.56 + c, 7.62 + c, 7.76 + c, 8.05, 8.1, 7.7, 7.25, 6.6]); top = np.maximum(top, np.where(x < .07, 7.385, 0))
    return np.minimum(top - y, y - o.get('neck', 6.86) - np.interp(a, [.8, 1.2, 1.5, 1.7], [0, .10, .34, .5])) - .02 * noise(p, 25, 2)


def lipline(p, o):
    """Above 0 where a moustache grows."""
    x, y = np.abs(p[:, 0]), p[:, 1]; w = o.get('wide', .36); mid = 7.665 - .22 * np.clip(x / .36, 0, 1.2) ** 2.2 * o.get('droop', 1)
    return np.where(p[:, 2] > 1.05, np.minimum(np.interp(x, [0, .1, w], [.055, .085, .055]) - np.abs(y - mid), w - x), -1)


def browline(x, o):
    return o.get('y', 8.365) + o.get('arch', .045) * np.sin(np.pi * np.clip((x - .06) / .52, 0, 1)) - o.get('low', .015) * step(.2, .08, x) - .05 * step(.40, .58, x)


FACE = (REST[SKIN][:, :, 2] > .85).any(1) & (REST[SKIN][:, :, 1] > 7.2).all(1) & (REST[SKIN][:, :, 1] < 8.6).all(1) & ~EAR[SKIN].any(1)


def fine_region(I):
    """The part of a measured head whose skin is drawn finer: his face, beard and temples."""
    q = REST[I]; return (q[:, :, 2] > -.1).all(1) & (q[:, :, 1] > 6.85).all(1) & (q[:, :, 1] < 8.95).all(1) & ~EAR[I].any(1) & (q[:, :, 1] - 6.9 > (.7 - q[:, :, 2]) * .9).all(1)


def finer(A, I, pick):
    """Every edge of the triangles picked cut in two, the values A of its points with it."""
    at, P, out = {}, [*A], []

    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in at: at[k] = len(P); P.append((A[a] + A[b]) / 2)
        return at[k]
    for (a, b, c), p in zip(I, pick):
        if p: x, y, z = mid(a, b), mid(b, c), mid(c, a); out += [[a, x, z], [x, b, y], [z, y, c], [x, y, z]]
        else: out.append([a, b, c])
    return np.array(P), np.array(out)


class Man:
    def __init__(s, o):
        if o.get('measured'): s.file = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), o['measured']))      # (measured_head.py)
        s.o = o; P = s.file['head'] / 5000. if o.get('measured') else REST.copy(); s.size = SIZE * o.get('size', 1)
        for n, k in o['shape'].items(): P += push(n) * k
        if o.get('lids'): P = s.lids(P, o['lids'])
        chin = P[(np.abs(REST[:, 0]) < .1) & (REST[:, 1] > 6.95) & (REST[:, 1] < 7.2) & (REST[:, 2] > 1.2), 1].min(); s.at = np.array([0, CHIN - chin * s.size, .036 - .32 * s.size])
        # the neck goes down into his collar, no wider than that, and stops
        y = REST[:, 1]; k = np.maximum(step(6.98, 6.7, y), step(7.3, 6.95, y) * step(.75, .35, REST[:, 2])); c = np.array([0, 0, .30]); r = np.hypot(P[:, 0], P[:, 2] - c[2]); lim = .56 * o.get('neck', 1); f = np.where(r > lim, lim / np.maximum(r, 1e-6), 1); f = 1 + (f - 1) * k
        P[:, 0] *= f; P[:, 2] = c[2] + (P[:, 2] - c[2]) * f
        s.P = P * s.size + s.at; I = SKIN[(REST[SKIN][:, :, 1] > 6.12).all(1)]; s.I = I; s.N = normals(s.P, I)
        # many points over the skin, to lay things on it by
        a = np.linalg.norm(np.cross(s.P[I[:, 1]] - s.P[I[:, 0]], s.P[I[:, 2]] - s.P[I[:, 0]]), axis=1); rg = np.random.default_rng(5); deep = s.inside(); ok = ~deep[I].any(1); t = rg.choice(len(I), 90000, p=a * ok / (a * ok).sum()); u = rg.dirichlet((1, 1, 1), len(t))
        mixd = lambda A: (A[I[t]] * u[:, :, None]).sum(1); s.sP, s.sR, s.sN = mixd(s.P), mixd(REST), mixd(s.N); s.sN /= np.linalg.norm(s.sN, axis=1, keepdims=True); s.sE = EAR[I[t]].any(1); s.tree = cKDTree(s.sP)

    def lids(s, P, o):
        """A measured head's eyelids: the plain head's own, which close cleanly on the ball, put where his corners are; wide and open are how long and how
        far open they are beside those, hood how far the skin over the outer half comes down on them. The ball, lashes and lids move as one."""
        sk = np.unique(SKIN); T = cKDTree(REST[sk]); P = P.copy(); at = {}
        for n, p in dict(inner=(.145, 8.171, 1.443), outer=(.452, 8.203, 1.287)).items():
            d = []
            for g in (1, -1): _, i = T.query(np.array(p) * [g, 1, 1], 8); d.append((P[sk[i]] - REST[sk[i]]).mean(0) * [g, 1, 1])
            at[n] = np.mean(d, 0)
        x, y = np.abs(REST[:, 0]), REST[:, 1]; g = np.where(REST[:, 0] < 0, -1., 1.); u = np.clip((x - .145) / .307, -.3, 1.3)[:, None]; D = at['inner'] * (1 - u) + at['outer'] * u + [0, o.get('up', 0), 0]
        line = 8.186 + .010 * np.clip((x - .2035) / .229, 0, 1); v = y - line; q = np.unique(D_['I_lash'].astype(int)); top = .046 * np.sin(np.pi * np.clip((x[q] - .19) / .26, .02, .98)) ** .6; v[q] = np.where(v[q] > top, top + (v[q] - top) * .42, v[q])          # (the lashes short: a fine dark line)
        c = .318; Q = np.stack([c + (x - c) * o.get('wide', 1), line + v * np.where(v > 0, o.get('open', 1), o.get('open', 1) ** .5), REST[:, 2]], 1); Q[:, 1] -= o.get('tilt', 0) * (x - c); Q += D
        d = np.hypot((x - c) / .20, (y - 8.198) / np.where(y > 8.198, .085, .080)); w = step(2.05, 1.05, d) * (REST[:, 2] > .95)
        for k in ('I_eye', 'I_lash'): w[np.setdiff1d(np.unique(D_[k].astype(int)), sk)] = 1.
        i = np.setdiff1d(np.unique(D_['I_eye'].astype(int)), sk); m = (D[i] * 1.).mean(0); Q[i] = np.stack([x[i], y[i], REST[i, 2]], 1) + m
        Q[:, 1] -= o.get('hood', 0) * bell(x, .42, .10) * bell(y, 8.27, .035); Q[:, 0] *= g; P = P + (Q - P) * w[:, None]
        # between the lids and the cheek, brow and temple: what moved them evened out, so that no fold is left
        m = (step(1.0, 1.25, d) * step(3.4, 2.4, d) * (REST[:, 2] > .7) * .5)[:, None]; m[np.setdiff1d(np.arange(len(m)), sk)] = 0; a, b = np.concatenate([SKIN[:, [0, 1]], SKIN[:, [1, 2]], SKIN[:, [2, 0]], SKIN[:, [1, 0]], SKIN[:, [2, 1]], SKIN[:, [0, 2]]]).T; n = np.maximum(np.bincount(a, minlength=len(P)), 1)[:, None]; V = P - REST
        for _ in range(80): t = np.zeros_like(V); np.add.at(t, a, V[b]); V = V + (t / n - V) * m
        return REST + V

    def world(s, r):
        """A point given on the plain head, on his."""
        return np.asarray(r, float) * s.size + s.at

    def inside(s):
        """The inside of the mouth and the nostrils: behind the face that is seen."""
        near = (REST[:, 2] > .6) & (np.abs(REST[:, 0]) < .36) & (REST[:, 1] > 7.15) & (REST[:, 1] < 8.05); q = np.flatnonzero(near); T = cKDTree(REST[q][:, :2]); o = np.zeros(len(REST), bool)
        for i in q: o[i] = REST[q[T.query_ball_point(REST[i, :2], .045)], 2].max() - REST[i, 2] > .085 + .25 * max(0, abs(REST[i, 0]) - .2)
        return o & ((REST[:, 1] < 7.66) | (REST_N[:, 1] < -.35))          # (the sides of the nose slope away as fast, but are seen)

    # ------------------------------------------------ skin
    def skin(s):
        o, p = s.o, REST; x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; sk = lin(o['skin']); C = np.tile(sk, (len(p), 1)); front = step(.5, 1.0, z)

        def add(col, k): C[:] = C + (np.asarray(col) - C) * np.clip(k, 0, 1)[:, None]
        red = 1 + o.get('blush', 0); add(sk * [1.06, 1.04, .94], .6 * bell(y, 8.75, .25) * front); add(sk * [1.05, .66, .56], .38 * red * bell(x, .42, .17) * bell(y, 7.88, .15) * front)
        add(sk * [1.04, .62, .52], .42 * red * bell(x, 0, .13) * bell(y, 7.84, .11) * (z > 1.45)); add(sk * [1.0, .62, .52], .5 * EAR)
        add(sk * [.66, .50, .46], .55 * bell(x, .32, .15) * bell(y, 8.335, .05) * front); add(sk * [.74, .56, .52], .42 * bell(x, .30, .14) * bell(y, 8.06, .055) * front)      # the lids, and under the eyes
        add(sk * [.72, .58, .54], .45 * bell(x, .10, .06) * bell(y, 8.24, .10) * front)
        add(np.asarray(sk * [.66, .42, .38]) * o.get('lips', 1), 1.25 * step(.12, .5, LIPS) * (z > 1.38)); add(sk * [.42, .24, .22], .8 * bell(y, 7.515, .012) * (LIPS > .1))
        if o.get('lids'): add(sk * [.62, .38, .33], .85 * bell(y, 8.162, .012) * step(.18, .21, x) * step(.46, .42, x) * front)          # (the wet rim of the lower lid)
        L = [[] for _ in p]                                              # hollows a little darker, ridges a little lighter
        for a, b in np.concatenate([s.I[:, [0, 1]], s.I[:, [1, 2]], s.I[:, [2, 0]]]): L[a].append(b); L[b].append(a)
        m = np.array([s.P[q].mean(0) if q else s.P[i] for i, q in enumerate(L)]); e = np.array([np.linalg.norm(s.P[q] - s.P[i], axis=1).mean() if q else 1 for i, q in enumerate(L)]); cav = ((m - s.P) * s.N).sum(1) / e
        for _ in range(2): cav = np.array([.5 * cav[i] + .5 * cav[q].mean() if q else 0 for i, q in enumerate(L)])
        C *= (1 - 1.5 * np.clip(cav, -.10, .30))[:, None]
        q = o.get('brow', {}); xb = np.clip((x - .08) / .48, 0, 1); add(lin(q.get('col', o['hair'])) * .9 + sk * .08, .8 * step(-.035, .02, q.get('thick', .045) * (.45 + .6 * np.sin(np.pi * np.clip(xb, .1, .85))) - np.abs(y - browline(x, q))) * step(.05, .11, x) * step(.60, .52, x) * (z > .8))
        g = lin(o.get('beard_col', o['hair'])); d = o.get('stubble', 0); f = np.maximum(beardline(p, dict(o.get('beard', {}), neck=6.75)), lipline(p, {}))
        if d: add(sk * .20 + g * .62, d * step(-.10, .09, f) * (1 + .10 * noise(p, 60, 9)) * (LIPS < .12))
        for q, k in ((o.get('beard') and beardline(p, o['beard']), .85), (o.get('stache') and lipline(p, o['stache']), .85), (o.get('goatee') and s.goat(p), .85)):
            if q is not None and q is not False: add(g * .8 + sk * .05, k * step(-.03, .05, q) * (LIPS < .2))
        if not o.get('hat_only'): add(lin(o['hair']) * .8, .95 * step(-.02, .04, hairline(p, o.get('line', {}))) * ~EAR)
        add(sk * .55, .55 * step(7.0, 6.75, y) * step(1.4, .9, z)); C *= (1 + .03 * noise(p, 14, 3) + .02 * noise(p, 45, 4))[:, None]; C[s.inside()] = lin('#2a0f0c')
        return np.clip(C, 0, 1)

    def fine_skin(s):
        """The skin of a measured head, finer over the face, in the colours measured from him; where they are not to be trusted (ears, neck, under the hair) as painted."""
        C = s.skin(); w = np.concatenate([s.P, C, REST, s.inside()[:, None], EAR[:, None]], 1); ok = (REST[SKIN][:, :, 1] > 6.12).all(1); A, I = finer(w, SKIN, fine_region(SKIN)); I = I[(A[I][:, :, 7] > 6.12).all(1)]
        P, C, R, bad = A[:, :3], A[:, 3:6], A[:, 6:9], np.maximum(A[:, 9], A[:, 10]); K = s.file['colour'].astype(float) / 65535; k = K[:, 3] * (1 - np.clip(bad * 2, 0, 1)) * step(6.80, 7.0, R[:, 1]) * step(8.98, 8.9, R[:, 1])
        k *= 1 - .8 * bell(np.abs(R[:, 0]), .31, .17) * bell(R[:, 1], 8.2, .045) * (R[:, 2] > 1); m = K[:, :3] * s.o.get('bright', 1); g = m @ [.3, .6, .1]; m = np.clip(g[:, None] + (m - g[:, None]) * s.o.get('ruddy', 1), 0, 1)
        if s.o.get('close'): hair = step(-.04, .06, np.maximum(beardline(R, dict(s.o.get('beard', {}), neck=6.75)), lipline(R, {}))); m = m + (lin(s.o['skin']) - m) * (s.o['close'] * hair)[:, None] * (m < lin(s.o['skin']))      # (cut closer than on the day: more of the skin through it)
        if s.o.get('lids'): k = k * (1 - .75 * bell(np.abs(R[:, 0]), .32, .24) * bell(R[:, 1], 8.17, .10) * (R[:, 2] > .95))          # (his lids are not where they were measured)
        if s.o.get('rested'):          # (tired on the day: the dark about his eyes and beside his nose taken back toward his skin)
            x, y = np.abs(R[:, 0]), R[:, 1]; q = np.maximum(np.maximum(bell(x, .33, .24) * bell(y, 8.06, .10), .9 * bell(x, .34, .24) * bell(y, 8.30, .055)), np.maximum(.9 * bell(x, .13, .08) * bell(y, 8.18, .13), .7 * bell(x, .26, .10) * bell(y, 7.85, .16))) * (R[:, 2] > 1) * (y > 7.70); m = m + np.maximum(lin(s.o['skin']) * [.97, .93, .92] - m, 0) * (s.o['rested'] * q)[:, None]; m = m + np.maximum(lin(s.o['skin']) * .55 - m, 0) * (.8 * bell(x, 0, .26) * bell(y, 7.30, .10) * (R[:, 2] > 1.2))[:, None]          # (and the shadow under his lip)
        C = C + (m - C) * k[:, None]; s.fine = cKDTree(P[k > .5]), C[k > .5]
        # his cheeks and brow: the room's shadows left in the colours, and the small dents of the measuring, evened out; not his eyes, nose, mouth, or where hair grows
        x, y, z = np.abs(R[:, 0]), R[:, 1], R[:, 2]; plain = np.maximum(step(8.46, 8.54, y) * step(8.86, 8.78, y) * step(.62, .5, x), step(.24, .34, x) * step(.80, .70, x) * step(8.06, 7.98, y) * step(7.62, 7.74, y)) * (z > .5)
        L = [np.concatenate([I[:, a], I[:, b]]) for a, b in ((0, 1), (1, 2), (2, 0))]; M_ = [np.concatenate([I[:, b], I[:, a]]) for a, b in ((0, 1), (1, 2), (2, 0))]; a, b = np.concatenate(L), np.concatenate(M_); n = np.maximum(np.bincount(a, minlength=len(P)), 1)[:, None]

        def even(v, w, times):
            for _ in range(times): q = np.zeros_like(v); np.add.at(q, a, v[b]); v = v + (q / n - v) * w
            return v
        C = even(C, plain[:, None] * .8, 40); face = (z > .35) & (y > 6.95); Q = even(P, .5 * face[:, None] * np.maximum(plain, .12)[:, None], 25); return P, I, C, normals(Q, I)

    def colour_at(s, p):
        """The measured colour of his skin, or of the hair on it, about places on it."""
        _, i = s.fine[0].query(p, 3); return s.fine[1][i].mean(1)

    # ------------------------------------------------ eyes
    def eyes(s):
        """Each a ball with its iris, pupil and a light in it; and the lashes."""
        o = s.o; T = D['I_eye'].astype(int); out = []; iris = lin(o.get('iris', '#3a2416'))
        for g in (1, -1):
            q = np.unique(T[REST[T][:, 0, 0] * g > 0]); c = s.P[q].mean(0); r = np.linalg.norm(s.P[q] - c, axis=1).mean() * o.get('ball', 1)
            th = np.array([1e-3, .19, .19, .30, .45, .50, .50, .8, 1.2, 1.7]); wh = lin('#e3dacd') * o.get('white', 1); cols = [lin('#050405')] * 2 + [iris * .75, iris * 1.35, iris * .9, iris * .22, wh * .86, wh, wh * .82, wh * .6]; n = 18; a = np.arange(n + 1) / n * 2 * np.pi; turn = o.get('look', 0) - g * .02
            P, C = [], []
            for t, k in zip(th, cols):
                v = np.stack([np.sin(t) * np.cos(a), np.sin(t) * np.sin(a), np.full(n + 1, np.cos(t))], 1); v = np.stack([v[:, 0] * np.cos(turn) + v[:, 2] * np.sin(turn), v[:, 1], v[:, 2] * np.cos(turn) - v[:, 0] * np.sin(turn)], 1); P.append(c + v * r); C.append(np.tile(k, (n + 1, 1)))
            w = n + 1; I = np.array([[i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1] for i in range(len(th) - 1) for j in range(n)] + [[i * w + j, (i + 1) * w + j + 1, i * w + j + 1] for i in range(len(th) - 1) for j in range(n)]); P, C = np.concatenate(P), np.concatenate(C); C *= (1 - .45 * step(.05, .75, (P[:, 1] - c[1]) / r))[:, None]      # the lid's shadow on it
            out.append((P, I, C, (P - c) / r)); v = np.array([.17, .24, 1.]); v /= np.linalg.norm(v); u = np.array([1., 0, -.17]); w_ = np.cross(v, u); a = np.arange(7) / 7 * 2 * np.pi; q = c + v * r * 1.015 + (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w_) * r * .075; out.append((q, np.array([[0, i, i + 1] for i in range(1, 6)]), np.ones((7, 3)) * o.get('glint', 1), np.tile(v, (7, 1))))
        I = D['I_lash'].astype(int); I = I[(REST[I][:, :, 1] > 8.185).all(1)] if o.get('lids') else I; u, i = np.unique(I, return_inverse=True); out.append((s.P[u], i.reshape(-1, 3), np.where(REST[u, 1:2] > 8.185, lin('#140c09') * 1.2, lin(o['skin']) * [.13, .10, .09]), s.N[u] + [0, .3, 1])); I = np.concatenate([D['I_up'], D['I_low']]).astype(int) if o.get('teeth', 1) else np.zeros((0, 3), int)
        if len(I):
            u, i = np.unique(I, return_inverse=True); N = normals(s.P[u], i.reshape(-1, 3)); C = np.tile(lin('#e6dcc6'), (len(u), 1)) * (1 - .35 * step(.16, .32, np.abs(REST[u, 0])))[:, None]; out.append((s.P[u], i.reshape(-1, 3), C, N))
        return out

    # ------------------------------------------------ hair
    def rest(s, p):
        """Where on the plain head points near his skin are, and which way it faces there."""
        _, i = s.tree.query(p); return s.sR[i], s.sN[i], s.sP[i]

    def seeds(s, f, n, seed=1, least=0.):
        """n places where f (of the plain head's places) is above 0, evenly spread."""
        ok = np.flatnonzero((f(s.sR) > least) & ~s.sE); r = np.random.default_rng(seed); ok = r.permutation(ok)[:n * 12]; Q = s.sP[ok]; keep = [0]; d = np.linalg.norm(Q - Q[0], axis=1)      # farthest first
        for _ in range(min(n, len(ok)) - 1): i = int(d.argmax()); keep.append(i); d = np.minimum(d, np.linalg.norm(Q - Q[i], axis=1))
        return Q[keep]

    def locks(s, roots, way, length, width, lift, col, seg=4, hang=0., thick=.35, wild=.12, seed=2, taper=1.6, rough=.25):
        """Tapering locks from roots. way(place, facing) which way they lie; length, width (m) and lift (off the skin, of how far along 0..1 and the place) each a
        number or a function of the place; hang: how soon they leave the skin and drop (0: never). col(how far along, a number for each lock) -> colour."""
        rg = np.random.default_rng(seed); n = len(roots); R, N, _ = s.rest(roots); v_ = lambda f, *a: np.broadcast_to(f(R, *a) if callable(f) else f, (n,)); ln, wd = v_(length) * rg.uniform(1 - rough, 1.2, n), v_(width) * rg.uniform(.75, 1.25, n); odd = rg.uniform(0, 1, n); bend = rg.normal(0, wild, (n, 3)); lf = lift if callable(lift) else (lambda t, r: np.full(n, lift * (.35 + .65 * np.sin(np.pi * min(t, .8)))))
        p = roots + N * lf(0, R)[:, None]; rows = [(p, N)]; d = None; R0 = R
        for k in range(1, seg + 1):
            t = k / seg; R, N, S = s.rest(p); w = np.asarray(way(R, N), float) + bend * (1 + t); w = w - N * (w * N).sum(1, keepdims=True) * (1 - min(1, hang * t * 1.5)); w /= np.maximum(1e-9, np.linalg.norm(w, axis=1, keepdims=True))
            if hang and k > 1: h = np.clip(hang * t, 0, 1); w = w * (1 - h) + np.array([0, -1, 0]) * h + bend * h * .8; w /= np.linalg.norm(w, axis=1, keepdims=True)
            d = w if d is None else d * .35 + w * .65; p = p + d * (ln / seg)[:, None]; R, N, S = s.rest(p); off = ((p - S) * N).sum(1); want = lf(t, R if getattr(lift, 'here', 0) else R0); g = np.where(off < want, want - off, 0) if hang else want - off; p = p + N * g[:, None]; rows.append((p, N))
        P, C, NN, I = [], [], [], []
        for k, (p, N) in enumerate(rows):
            t = k / seg; q0, q1 = rows[max(k - 1, 0)][0], rows[min(k + 1, seg)][0]; f = q1 - q0; f /= np.maximum(1e-9, np.linalg.norm(f, axis=1, keepdims=True)); a = np.cross(f, N); a /= np.maximum(1e-9, np.linalg.norm(a, axis=1, keepdims=True)); up = np.cross(a, f); w = (wd * (.55 + .45 * np.sin(np.pi * min(1, t * 1.3 + .15)) if t < .6 else wd * 1.) * (1 - t ** taper * .97))[:, None]
            P += [p - a * w / 2 - up * w * thick * .4, p + up * w * thick, p + a * w / 2 - up * w * thick * .4]; c = np.clip(col(t, odd), 0, 1); C += [c * .72, c, c * .80]; NN += [N * .6 - a * .75, N * .7 + up * .5, N * .6 + a * .75]
        P = np.stack(P, 1); C = np.stack(C, 1); NN = np.stack(NN, 1); m = P.shape[1]; q = []
        for k in range(seg):
            for j in range(2): a, b, c, d_ = k * 3 + j, k * 3 + j + 1, k * 3 + 3 + j, k * 3 + 4 + j; q += [[a, b, d_], [a, d_, c]]
        I = (np.array(q)[None] + (np.arange(n) * m)[:, None, None]).reshape(-1, 3); P = P.reshape(-1, 3); NN = NN.reshape(-1, 3); flip = (np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]) * NN[I[:, 0]]).sum() < 0
        return P, I[:, ::-1] if flip else I, C.reshape(-1, 3), NN

    def tint(s, col, light, grey=0., seed=0, tips=.25):
        """The colour of locks: each its own shade between two, lighter to its end, some of them grey."""
        a, b, g = lin(col), lin(light), lin('#a8a29a'); rg = np.random.default_rng(seed); pick = None

        def f(t, odd):
            c = a + (b - a) * np.clip(odd ** 1.5 * .9 + tips * t, 0, 1)[:, None]; gr = np.modf(odd * 37.7)[0] < grey; c = np.where(gr[:, None], c + (g - c) * .24, c); return c * (.55 + .45 * step(0, .35, t))
        return f

    @staticmethod
    def goat(p):
        x, y = np.abs(p[:, 0]), p[:, 1]; return np.where(p[:, 2] > 1.0, np.minimum.reduce([np.interp(y, [6.9, 7.05, 7.2, 7.32, 7.40], [.10, .20, .20, .10, .07]) - x, 7.395 - y, y - 6.98]), -1)
