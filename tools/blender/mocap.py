"""Recorded people for the raid's men: cuts clips out of the CMU motion capture library for build_men.py.

The Carnegie Mellon Graphics Lab library (mocap.cs.cmu.edu) is real performers filmed at 120 frames a second, free for any use,
commercial too (see public/models/MEN_CREDITS.md). $CMU_SRC (default /home/claude/mocap/cmu) is Bruce Hahne's BVH edition of it:
    git clone --depth 1 --filter=blob:none --no-checkout https://github.com/una-dinosauria/cmu-mocap $CMU_SRC
only the few takes named in MOCAP below are fetched from it.

Each clip comes out at 30 frames a second, facing the way build_men.py wants (toward -Y, Z up, metres):
  loop    one stride cut where the man comes back nearest to the pose he began in, what is left over spread along it, his travel
          taken out; it begins with the left foot furthest forward, so that walk, jog and run share one stride phase
  once    start, stop, stroke: as performed, turned so that he travels (or strikes) straight ahead
  turn    on the spot: his turning is taken out into a track, which the game gives back as he turns
A stroke is retimed so that the blade arrives when sim.ts says it does (STROKES), whatever the performer's own pace.
"""
import os, subprocess
import numpy as np

SRC = os.environ.get('CMU_SRC', '/home/claude/mocap/cmu')
UNIT = .0254 / .45          # the library's length unit, metres
FPS = 30
C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)     # the library's Y up, facing +Z -> Z up, facing -Y

# ours: how, take, from and to (s) and what else that way of cutting needs
MOCAP = {
    'idle': dict(how='hold', take='104_55', a=.06, b=1.40, dur=5.6),     # the same man as starts and stops, so his feet are where those leave them
    'walk': dict(how='loop', take='132_53', a=3.0, b=7.0),       # told to walk with his legs apart: a sailor's roll
    'trot': dict(how='loop', take='127_07', a=.1, b=1.2, even=.4, slow=1.24),    # an action performer's low, driving run, eased to a lope
    'jog': dict(how='loop', take='127_07', a=.1, b=1.2, even=.4, slow=1.1),
    'run': dict(how='loop', take='127_08', a=.1, b=1.1, even=.35),
    'charge': dict(how='loop', take='127_08', a=.1, b=1.1, even=.35),      # the same, the cutlass up
    'startL': dict(how='once', take='104_53', a=.86, b=2.40),
    'stopL': dict(how='once', take='104_56', a=.30, b=2.35),
    'turnL': dict(how='turn', take='69_16', a=.02, b=1.25),
    'turnR': dict(how='turn', take='69_18', a=1.15, b=2.55),
    # the fighting: one performer's swordplay, a short blade in the right hand, the left arm up in front. hit: when his blade
    # arrives in the take; ours: when it must in the game; rate: how briskly he recovers
    'guard': dict(how='hold', take='02_08', a=3.62, b=3.92, dur=2.4),
    'stab': dict(how='once', take='02_08', a=1.36, hit=1.93, ours=.38, b=3.45, rate=1.7),
    'cut1': dict(how='once', take='02_08', a=8.98, hit=9.66, ours=.38, b=11.05, rate=1.5),
    'cut2': dict(how='once', take='02_07', a=2.95, hit=3.46, ours=.42, b=4.50, rate=1.4, free=True),
    'cut3': dict(how='once', take='02_08', a=6.32, hit=6.98, ours=.65, b=8.40, rate=1.7),
    'cut4': dict(how='once', take='02_07', a=12.97, hit=13.31, ours=.25, b=14.60, rate=1.5, free=True),
}
# the King's soldiers, drilled: the same moves by men who hold themselves better
MOCAP.update({'dwalk': dict(how='loop', take='104_19', a=1.9, b=4.9), 'dtrot': dict(how='loop', take='09_06', a=.05, b=1.1), 'djog': dict(how='loop', take='09_06', a=.05, b=1.1),
              'drun': dict(how='loop', take='127_07', a=.1, b=1.2)})
# and other pirates: the heavy man (h...) rolls and plods, blade out wide or over his shoulder; the quick one (q...) saunters, and runs long and loose
MOCAP.update({'hwalk': dict(how='loop', take='91_33', a=2.6, b=5.2, even=.25, slow=.84), 'hjog': dict(how='loop', take='16_35', a=.1, b=1.3, slow=.93), 'hrun': dict(how='loop', take='78_12', a=0, b=.8, even=.3),
              'qwalk': dict(how='loop', take='91_12', a=11.5, b=14.1), 'qjog': dict(how='loop', take='35_22', a=.1, b=1.2), 'qrun': dict(how='loop', take='16_45', a=.1, b=1.1, slow=.88),
              'hidle': dict(MOCAP['idle']), 'qidle': dict(MOCAP['idle']),
              # the buccaneers, with their long guns (b...); gguard: a musket man facing his foe, the bayonet levelled
              'bidle': dict(MOCAP['idle']), 'bwalk': dict(how='loop', take='91_12', a=11.5, b=14.1), 'btrot': dict(how='loop', take='127_07', a=.1, b=1.2, even=.4, slow=1.24),
              'bjog': dict(how='loop', take='35_22', a=.1, b=1.2), 'brun': dict(how='loop', take='78_12', a=0, b=.8, even=.3), 'gguard': dict(MOCAP['idle']),
              # the townsfolk, running for it bent double with their arms over their heads
              'flee': dict(how='loop', take='16_35', a=.1, b=1.3, slow=.86)})
for k in ('idle', 'startL', 'stopL', 'turnL', 'turnR'):
    MOCAP['d' + k] = dict(MOCAP[k])
for k in ('start', 'stop', 'dstart', 'dstop'):
    MOCAP[k + 'R'] = dict(MOCAP[k + 'L'], mirror=True)

# How a man carries himself, over and above the performance. A pirate of the films goes low in the legs and loose in the arms, but his back
# is straight: he leans from the hips, and only a little. Degrees and metres:
#   lean the whole trunk's lean, one straight line from hips to neck whatever the performer's own back did; sway his hips over to the standing
#   foot, list his shoulders tipping with it, drop his hips lower, back his hips further back, wide each foot further out, narrow what is kept of
#   the performer's own spread and sway, fore his left foot ahead and his right behind as he stands, abd his arms away from his sides, roll the
#   shoulders forward; arm (where the sword arm is carried: upper arm, forearm as (ahead, left, up), and how firmly); left (the same for the other)
LOW = dict(drop=.05, wide=.02, sway=.02, list=4, abd=14, roll=3, arm=((-.45, -.62, -.70), (.62, -.55, -.42), .62), left=((-.1, .62, -.8), (.45, .35, -.55), .3))
# A long gun: on the shoulder standing and at the walk, slanted across the chest in both hands at the run, levelled with the bayonet to charge
SHOULDER = dict(arm=((-.05, -.22, -.97), (.93, .12, .05), .95))
PORT = dict(arm=((-.15, -.35, -.92), (.75, .35, -.25), .95), left=((.5, .1, -.86), (.35, -.8, .55), .95))
LEVEL = dict(arm=((-.45, -.3, -.84), (.85, .2, .1), .95), left=((.55, -.05, -.8), (.8, -.35, .25), .95))
POSTURE = {
    'bidle': dict(SHOULDER, lean=6, drop=.07, back=.045, wide=.05, fore=.10, sway=.06, list=6, abd=8, roll=2, left=((-.42, .72, -.55), (.28, -.80, -.42), .7)),
    'bwalk': dict(SHOULDER, lean=8, drop=.05, wide=.02, sway=.02, list=5, abd=9, roll=2),
    'btrot': dict(PORT, lean=12, drop=.055, wide=.02, sway=.02, list=3, roll=3), 'bjog': dict(PORT, lean=15, drop=.055, wide=.02, sway=.01, list=3, roll=3), 'brun': dict(PORT, lean=18, drop=.045, wide=.02, sway=.01, list=3, roll=3),
    'gguard': dict(LEVEL, lean=13, drop=.13, back=.02, wide=.06, fore=.24, sway=.03, list=3, roll=3),
    'idle': dict(lean=9, drop=.08, back=.055, wide=.05, fore=.10, sway=.05, list=5, abd=13, roll=3, arm=((-.15, -.45, -.88), (.6, -.3, -.6), .7), left=((-.2, .5, -.85), (.35, -.1, -.8), .5)),
    'walk': dict(lean=11, drop=.06, back=.01, wide=.02, narrow=.42, sway=.0, list=4, abd=8, roll=3, arm=((-.3, -.55, -.78), (.55, -.4, -.6), .55)),
    'trot': dict(LOW, lean=12, drop=.055), 'jog': dict(LOW, lean=14, drop=.055),
    'run': dict(LOW, lean=17, drop=.035), 'charge': dict(LOW, lean=16, drop=.035, arm=((.25, -.75, .35), (.05, -.25, .95), .8)),
    'hidle': dict(lean=8, drop=.05, back=.04, wide=.07, fore=.10, sway=.07, list=-6, abd=10, roll=2, arm=((.05, -.5, -.85), (.62, -.05, .70), .92), left=((-.2, .55, -.82), (.35, .1, -.8), .5)),
    'qidle': dict(lean=8, drop=.06, back=.045, wide=.04, fore=.10, sway=.06, list=8, abd=10, roll=2, arm=((-.1, -.4, -.9), (.35, -.35, -.85), .7), left=((-.42, .72, -.55), (.28, -.80, -.42), .92)),
    'hwalk': dict(lean=11, drop=.07, wide=.045, sway=.03, list=6, abd=16, roll=3, arm=((-.2, -.7, -.7), (.5, -.55, -.6), .5), left=((-.1, .7, -.72), (.4, .4, -.75), .4)),
    'hjog': dict(lean=14, drop=.075, wide=.045, sway=.03, list=6, abd=16, roll=3, arm=((-.3, -.75, -.6), (.5, -.75, -.3), .55), left=((-.1, .75, -.65), (.5, .4, -.5), .35)),
    'hrun': dict(lean=17, drop=.06, wide=.035, sway=.02, list=5, abd=14, roll=3, arm=((-.3, -.75, -.6), (.5, -.75, -.3), .5), left=((-.1, .75, -.65), (.5, .4, -.5), .3)),
    'qwalk': dict(lean=9, drop=.04, wide=.015, sway=.02, list=5, abd=9, roll=2, arm=((-.2, -.45, -.85), (.45, -.35, -.75), .4)),
    'qjog': dict(lean=16, drop=.045, wide=.01, sway=.01, list=3, abd=8, roll=2, arm=((-.35, -.5, -.8), (.75, -.3, .1), .35)),
    'qrun': dict(lean=19, drop=.04, wide=.01, sway=.01, list=3, abd=8, roll=2, arm=((-.35, -.5, -.8), (.75, -.3, .1), .3)),
    'flee': dict(lean=36, drop=.12, back=.06, wide=.02, sway=.02, list=4, roll=6, arm=((.62, -.45, .62), (.15, .78, .55), .9), left=((.62, .45, .62), (.15, -.78, .55), .9)),
    'didle': dict(SHOULDER, lean=2, drop=.03, back=.03, sway=.012, list=2), 'dwalk': dict(SHOULDER, lean=5, drop=.05), 'dtrot': dict(PORT, lean=9, drop=.04), 'djog': dict(PORT, lean=11, drop=.04), 'drun': dict(LEVEL, lean=14, drop=.03),
}
for k in ('startL', 'startR'): POSTURE[k] = ('idle', 'jog'); POSTURE['d' + k] = ('didle', 'djog')
for k in ('stopL', 'stopR'): POSTURE[k] = ('jog', 'idle'); POSTURE['d' + k] = ('djog', 'didle')
for k in ('turnL', 'turnR'): POSTURE[k] = ('idle', 'idle'); POSTURE['d' + k] = ('didle', 'didle')


def rot(ax, a):
    c, s = np.cos(a), np.sin(a); R = np.zeros(a.shape + (3, 3)); i, j, k = {'X': (0, 1, 2), 'Y': (1, 2, 0), 'Z': (2, 0, 1)}[ax]
    R[..., i, i] = 1; R[..., j, j] = c; R[..., k, k] = c; R[..., j, k] = -s; R[..., k, j] = s
    return R


def ortho(M):
    u, _, v = np.linalg.svd(M); return u @ v


def to_vec(R):      # rotation matrices -> rotation vectors
    a = np.arccos(np.clip((np.trace(R, axis1=-2, axis2=-1) - 1) / 2, -1, 1))[..., None]
    v = np.stack([R[..., 2, 1] - R[..., 1, 2], R[..., 0, 2] - R[..., 2, 0], R[..., 1, 0] - R[..., 0, 1]], -1)
    return v * np.where(a > 1e-6, a / (2 * np.sin(np.maximum(a, 1e-6))), .5)


def from_vec(v):
    a = np.linalg.norm(v, axis=-1)[..., None, None]; u = v / np.maximum(a[..., 0], 1e-9)
    K = np.zeros(v.shape[:-1] + (3, 3)); K[..., 0, 1], K[..., 0, 2], K[..., 1, 2] = -u[..., 2], u[..., 1], -u[..., 0]
    K = K - np.swapaxes(K, -1, -2); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * (K @ K)


class Take:
    """One take: hips' path (H) and every bone's turn away from the T-pose (R), both in our axes; bones hang by off."""
    cache = {}

    def __init__(s, name):
        f = f"data/{int(name.split('_')[0]):03d}/{name}.bvh"
        if not os.path.exists(f'{SRC}/{f}'):
            subprocess.run(['git', 'checkout', '-q', 'HEAD', '--', f], cwd=SRC, check=True)
        head, motion = open(f'{SRC}/{f}').read().split('MOTION')
        s.names, s.par, off, chans, stack, cur = [], [], [], [], [], None
        for line in head.splitlines():
            w = line.split()
            if not w: continue
            if w[0] in ('ROOT', 'JOINT'):
                s.par.append(stack[-1] if stack else -1); s.names.append(w[1]); cur = len(s.names) - 1
            elif w[0] == 'End': cur = -9
            elif w[0] == '{': stack.append(cur)
            elif w[0] == '}': stack.pop()
            elif w[0] == 'OFFSET' and stack[-1] != -9: off.append([float(x) for x in w[1:4]])
            elif w[0] == 'CHANNELS': chans.append(w[2:])
        lines = motion.strip().splitlines(); s.fps = 1 / float(lines[1].split()[-1])
        D = np.array([[float(x) for x in l.split()] for l in lines[2:]])[1:]     # the first frame is the T-pose
        s.off = np.array(off) * UNIT @ C.T; k = 0; R = np.zeros((len(D), len(s.names), 3, 3))
        for j, ch in enumerate(chans):
            d = D[:, k:k + len(ch)]; k += len(ch); L = np.tile(np.eye(3), (len(D), 1, 1))
            if len(ch) == 6: s.H = (d[:, :3] * UNIT) @ C.T
            for q, c in enumerate(ch):
                if c.endswith('rotation'): L = L @ rot(c[0], np.radians(d[:, q]))
            R[:, j] = L if s.par[j] < 0 else R[:, s.par[j]] @ L
        s.R = C @ R @ C.T; s.idx = {n: i for i, n in enumerate(s.names)}

    def cut(s, a, b):
        t = object.__new__(Take); t.__dict__.update(s.__dict__); i, j = int(a * s.fps), min(len(s.H), int(b * s.fps) + 1)
        t.H, t.R = s.H[i:j].copy(), s.R[i:j].copy(); return t

    def at(s, times):       # resampled at these times (s)
        t = object.__new__(Take); t.__dict__.update(s.__dict__); f = np.clip(np.asarray(times) * s.fps, 0, len(s.H) - 1.001)
        i = f.astype(int); u = (f - i); t.H = s.H[i] * (1 - u[:, None]) + s.H[i + 1] * u[:, None]
        t.R = ortho(s.R[i] * (1 - u[:, None, None, None]) + s.R[i + 1] * u[:, None, None, None]); t.fps = FPS; return t

    def mirrored(s):
        t = object.__new__(Take); t.__dict__.update(s.__dict__); S = np.diag([-1., 1, 1])
        sw = [s.idx.get(n.replace('Left', '#').replace('Right', 'Left').replace('#', 'Right') if 'Left' in n or 'Right' in n
                        else {'L': 'R', 'R': 'L'}[n[0]] + n[1:] if n in ('LHipJoint', 'RHipJoint', 'LThumb', 'RThumb') else n) for n in s.names]
        t.H = s.H @ S; t.R = S @ s.R[:, sw] @ S; return t

    def turned(s, yaw):     # yaw: per frame or one, about the hips' own place on the ground (the path turns too when it is one)
        t = object.__new__(Take); t.__dict__.update(s.__dict__); Y = rot('Z', np.broadcast_to(np.asarray(yaw, float), (len(s.H),)))
        t.R = Y[:, None] @ s.R; t.H = np.einsum('nij,nj->ni', Y, s.H) if np.ndim(yaw) == 0 else s.H.copy(); return t

    def points(s):          # every joint's place
        P = np.zeros((len(s.H), len(s.names), 3))
        for j, p in enumerate(s.par): P[:, j] = s.H if p < 0 else P[:, p] + s.R[:, p] @ s.off[j]
        return P

    def heading(s):         # which way the hips face: 0 is -Y, growing to the left (counter-clockwise from above)
        f = -s.R[:, 0, :, 1]; return np.unwrap(np.arctan2(f[:, 0], -f[:, 1]))


def smooth(x, n):
    k = np.hanning(n + 2)[1:-1]; k /= k.sum(); return np.convolve(np.pad(x, n // 2, mode='edge'), k, 'valid')[:len(x)]


def aim(t, d):              # turn a take so that direction d (on the ground) points to -Y
    return t.turned(-np.arctan2(d[0], -d[1]))


def loop(t, slow=1.):
    n = len(t.H); d = t.H[-1] - t.H[0]; t = aim(t, d); P = t.points(); fps = t.fps
    v = np.gradient(t.H, axis=0) * fps; Q = (P - P[:, :1])[:, ::2]; best = None
    for i in range(0, n - int(.5 * fps), 2):      # the stride whose last pose and pace are nearest its first
        for j in range(i + int(.5 * fps), min(n, i + int(1.6 * fps)), 1):
            e = np.abs(Q[i] - Q[j]).mean() + .02 * np.linalg.norm(v[i] - v[j])
            if best is None or e < best[0]: best = (e, i, j)
    e, i, j = best; m = max(8, round((j - i) / fps * FPS * slow)); t = t.cut(i / fps, (j + 1) / fps).at(np.linspace(0, (j - i) / fps, m + 1))
    t = aim(t, t.H[-1] - t.H[0]); w = np.linspace(0, 1, m + 1)
    pace = np.linalg.norm((t.H[-1] - t.H[0])[:2]) / (m / FPS)
    t.H = t.H - w[:, None] * (t.H[-1] - t.H[0]); t.H[:, :2] -= t.H[:-1, :2].mean(0)
    left = to_vec(np.swapaxes(t.R[-1], -1, -2) @ t.R[0]); t.R = t.R @ from_vec(w[:, None, None] * left)     # what is left over, spread along
    P = t.points()[:-1]; k = int(np.argmin(P[:, t.idx['LeftFoot'], 1] - P[:, 0, 1])); o = (np.arange(m + 1) + k) % m      # begin with the left foot furthest forward
    t.H, t.R = t.H[o], t.R[o]; t.pace = pace
    print(f'    stride {i / fps:.2f}..{j / fps:.2f} s, {m} frames, unlike itself by {100 * e:.1f} cm, pace {pace:.2f} m/s, {120 * FPS / m:.0f} steps a minute')
    return t


FRONT = {'02_07': 5, '02_08': -12}      # which way the fencer's foe stands in a take: degrees from -Y, to the left


def facing(t, m):
    return t.turned(-np.radians(FRONT[m['take']]) if m['take'] in FRONT else -t.heading().mean())


def free_left(t):
    """A stroke made with both hands on the hilt, turned into one for a cutlass: the left arm leaves the grip and is carried as
    in the guard, going with the chest and only half following the blow."""
    g = Take('02_08').cut(3.7, 3.8).at([0]).turned(-np.radians(FRONT['02_08'])); c = t.idx['Spine1']
    for n in ('LeftArm', 'LeftForeArm', 'LeftHand'):
        j = t.idx[n]; want = t.R[:, c] @ (g.R[0, c].T @ g.R[0, j]); d = to_vec(np.swapaxes(t.R[:, j], -1, -2) @ want); t.R[:, j] = t.R[:, j] @ from_vec(.72 * d)
    return t


def even(t, w):
    """One rough stride made whole: laid over its own mirror image half a stride later, w of it. The left and right steps grow alike and the seam goes."""
    m = t.mirrored(); n = len(t.H) - 1; o = (np.arange(n + 1) + n / 2) % n; i = o.astype(int); u = o - i; j = (i + 1) % n
    H = m.H[i] * (1 - u[:, None]) + m.H[j] * u[:, None]; R = ortho(m.R[i] * (1 - u[:, None, None, None]) + m.R[j] * u[:, None, None, None])
    t.H = t.H * (1 - w) + H * w; t.R = t.R @ from_vec(w * to_vec(np.swapaxes(t.R, -1, -2) @ R)); return t


def warp(t, hit, ours, rate):
    """Times in the take for each of our frames: the blow, at hit in the take, comes at ours; after it he goes on at rate times the
    performer's pace. The pace changes smoothly through the blow."""
    dur = (len(t.H) - 1) / t.fps; r0 = hit / ours; out = [0.]; T = 0
    # the pace: r0 on average up to the blow, easing to rate over a quarter of a second after it
    while out[-1] < dur - 1e-3:
        T += 1 / FPS; r = r0 if T <= ours else rate + (r0 - rate) * max(0, 1 - (T - ours) / .25); out.append(min(dur, out[-1] + r / FPS))
    return np.array(out)


def slerp(A, B, u):
    return from_vec(to_vec(B @ A.T) * u) @ A


TUCK = (-14, 34, 26, 26)


def heal(t, name=''):
    """Some takes slip as a leg swings through: for a few frames the shin turns over and the foot points backwards. Those frames of that leg
    are made again from the sound ones either side."""
    I = t.idx; n = len(t.H); pad = max(1, round(.034 * t.fps)); fw = -t.R[:, I['Hips'], :, 1]
    for side in ('Left', 'Right'):
        j = [I[side + q] for q in ('UpLeg', 'Leg', 'Foot', 'ToeBase')]; shin = -t.R[:, j[1], :, 2]; toes = -t.R[:, j[2], :, 1]
        bad = (shin * toes).sum(1) > np.cos(np.radians(38)); bad |= ((toes * fw).sum(1) < -.3) & (toes[:, 2] > -.45)
        bad = np.convolve(bad, np.ones(2 * pad + 1), 'same') > .5; i = 1
        while i < n:
            if not bad[i]: i += 1; continue
            e = i
            while e < n and bad[e]: e += 1
            if e < n:
                for k in range(i, e):
                    u = (k - i + 1) / (e - i + 1)
                    # (the heel tucked up under him and the knee lifted on the way, or the foot would brush the ground)
                    tuck = np.sin(np.pi * u) * t.R[k, I['Hips']][:, 0]
                    for q, deg in zip(j, TUCK): t.R[k, q] = from_vec(tuck * np.radians(deg)) @ slerp(t.R[i - 1, q], t.R[e, q], u)
                print('healed', name, side, '%.2f..%.2f s' % (i / t.fps, (e - 1) / t.fps))
            i = e
    return t


def clip(ours):
    m = MOCAP[ours]; t = Take.cache.get(m['take']) or heal(Take(m['take']), m['take']); Take.cache[m['take']] = t
    if m.get('mirror'): t = t.mirrored()
    t = t.cut(m['a'], m['b']); extra = {}; how = m['how']
    if how == 'loop':
        t = loop(t, m.get('slow', 1.)); t = even(t, m['even']) if 'even' in m else t
    elif how == 'turn':
        t = t.at(np.arange(0, (len(t.H) - 1) / t.fps, 1 / FPS)); h = smooth(t.heading(), 5); t = t.turned(-h)
        t.H[:, :2] -= smooth(t.H[:, 0], 9)[:, None] * [1, 0] + smooth(t.H[:, 1], 9)[:, None] * [0, 1]
        extra['yaw'] = [round(float(x - h[0]), 4) for x in h]
    elif how == 'hold':     # a stance: the few moments he stands in it, gone over slowly to and fro
        n = round(m['dur'] * FPS); d = (m['b'] - m['a']) / 2; t = t.at(d - d * np.cos(np.arange(n + 1) / n * 2 * np.pi))
        t.H[:, :2] -= t.H[:, :2].mean(0); t = facing(t, m)
    elif 'hit' in m:
        t = t.at(warp(t, m['hit'] - m['a'], m['ours'], m.get('rate', 1.))); i = round(m['ours'] * FPS); t = facing(t, m); extra['hit'] = m['ours']
        if m.get('free'): t = free_left(t)
    else:
        t = t.at(np.arange(0, (len(t.H) - 1) / t.fps, 1 / FPS)); d = t.H[-1] - t.H[0]; t = aim(t, d)
    if how == 'once': t.H[:, :2] -= t.H[0, :2]
    return t, extra


def posture(ours, t, P):
    """His bones' turns and the places of his hips, ankles and toes, with POSTURE laid over the performance."""
    spec = POSTURE.get(ours); n = len(P); I = t.idx
    if not spec:        # a stroke: he may throw himself into it, but from the hips, his back never folded double
        R = t.R.copy(); X = lambda q: rot('X', q); up = lambda k: np.arctan2(-R[:, I[k], 1, 2], R[:, I[k], 2, 2]); most = np.radians(20); trunk = (up('LowerBack') + up('Spine') + up('Spine1')) / 3
        want = np.where(trunk > most, most + .3 * (trunk - most), trunk); tip = want - trunk; bow = {k: up(k) - trunk for k in ('LowerBack', 'Spine', 'Spine1')}
        for k, w in (('Hips', .5), ('LowerBack', 1), ('Spine', 1), ('Spine1', 1), ('Neck', 1), ('Neck1', .8), ('LeftShoulder', 1), ('RightShoulder', 1), ('LeftArm', .4), ('RightArm', .4), ('LeftForeArm', .3), ('RightForeArm', .3)):
            R[:, I[k]] = X(tip * w - .5 * bow.get(k, 0)) @ R[:, I[k]]
        return R, P
    a, b = [POSTURE[k] for k in spec] if isinstance(spec, tuple) else (spec, spec); u = np.clip(np.linspace(0, 1, n) * (1.5 if ours.lstrip('d').startswith('start') else 1.15), 0, 1); u = u * u * (3 - 2 * u)
    g = lambda k, d=0.: a.get(k, d) + (b.get(k, d) - a.get(k, d)) * u; rad = lambda k: np.radians(g(k))
    # which foot he is on: a loop begins with the left one landing; standing, he shifts from one to the other
    beat = np.sin(np.arange(n) / max(1, n - 1) * 2 * np.pi) if MOCAP[ours]['how'] in ('loop', 'hold') else np.zeros(n)
    R, P = t.R.copy(), P.copy(); X, Y, Z = (lambda q: rot('X', q)), (lambda q: rot('Y', q)), (lambda q: rot('Z', q))
    li = rad('list') * beat; own = {k: np.arctan2(-R[:, I[k], 1, 2], R[:, I[k], 2, 2]) for k in ('Hips', 'LowerBack', 'Spine', 'Spine1', 'Neck', 'Neck1', 'Head')}
    trunk = (own['LowerBack'] + own['Spine'] + own['Spine1']) / 3; loop = MOCAP[ours]['how'] in ('loop', 'hold'); L = rad('lean')
    # what is left of the performer's own: some of his nod with each step, or of his throwing himself forward as he starts and back as he stops
    live = .45 * (trunk - trunk.mean()) if loop else np.clip(.4 * (trunk - L), np.radians(-4), np.radians(6)); want = L + live; p = want - own['Spine1']
    for name, kp, kl in (('Hips', .75, -.35), ('LowerBack', 1, .1), ('Spine', 1, .6), ('Spine1', 1, 1), ('Neck', 1, .6), ('Neck1', 1, .5), ('Head', 0, .2)):
        tip = -.85 * np.maximum(0, own['Head'] - np.radians(3)) if name == 'Head' else kp * ((want + (np.radians(6) if name[:4] == 'Neck' else 0)) - own[name])      # (his eyes are on where he is going, not on his feet)
        if name == 'Hips' and loop: tip = tip.mean() + .5 * (tip - tip.mean())
        R[:, I[name]] = X(tip) @ Y(li * kl) @ R[:, I[name]]
    for side, sg in (('Left', 1), ('Right', -1)):      # +X is his left: raising the left arm turns the other way about Y from the right
        R[:, I[side + 'Shoulder']] = Z(-sg * rad('roll')) @ X(p) @ Y(li - sg * rad('roll') * .35) @ R[:, I[side + 'Shoulder']]
        for name in ('Arm', 'ForeArm', 'Hand'):
            R[:, I[side + name]] = X(p * .35) @ Y(li * .5 - sg * rad('abd')) @ R[:, I[side + name]]
        key = 'left' if side == 'Left' else 'arm'
        if a.get(key) or b.get(key):       # carried so: the arm's own swing goes on, the less the firmer he holds it
            A, B = a.get(key) or b[key], b.get(key) or a[key]; w = (A[2] if a.get(key) else 0) * (1 - u) + (B[2] if b.get(key) else 0) * u
            for q, (name, child) in enumerate((('Arm', 'ForeArm'), ('ForeArm', 'Hand'))):
                j = I[side + name]; d = R[:, j] @ (t.off[I[side + child]] / np.linalg.norm(t.off[I[side + child]])); v = np.array(A[q])[None] * (1 - u)[:, None] + np.array(B[q])[None] * u[:, None]
                v = np.stack([v[:, 1], -v[:, 0], v[:, 2]], 1); v /= np.linalg.norm(v, axis=1)[:, None]; c = np.cross(d, v); sn = np.linalg.norm(c, axis=1); ang = np.arctan2(sn, (d * v).sum(1)) * w
                D = from_vec(c / np.maximum(sn, 1e-6)[:, None] * ang[:, None]); R[:, j] = D @ R[:, j]
                if name == 'ForeArm': R[:, I[side + 'Hand']] = D @ R[:, I[side + 'Hand']]
    keep = g('narrow', 1.); cx = P[:, 0, 0].mean()
    P[:, 0, 0] = cx + (P[:, 0, 0] - cx) * keep + g('sway') * beat; P[:, 0, 2] -= g('drop'); P[:, 0, 1] += g('back')     # stooping, he sits back over his feet
    for side, sg in (('Left', 1), ('Right', -1)):
        for name in ('Foot', 'ToeBase'): P[:, I[side + name], 0] = cx + (P[:, I[side + name], 0] - cx) * keep + sg * g('wide'); P[:, I[side + name], 1] -= sg * g('fore')
    return R, P


def nearest_phase(t, frame, gait):
    """The stride phase (0..1) of a gait whose pose is nearest this frame's."""
    P = t.points()[frame]; G = gait.points()[:-1]; a = P - P[0]; e = np.abs(G - G[:, :1] - a).mean((1, 2)); return float(np.argmin(e) / len(e)), float(e.min())


MAP = {'Hips': 'Hips', 'LowerBack': 'Abdomen', 'Spine': 'Torso', 'Spine1': 'Chest', 'Neck1': 'Neck', 'Head': 'Head'}
for l, s in (('Left', 'L'), ('Right', 'R')):
    MAP.update({f'{l}Shoulder': f'Shoulder.{s}', f'{l}Arm': f'UpperArm.{s}', f'{l}ForeArm': f'LowerArm.{s}', f'{l}Hand': f'Hand.{s}',
                f'{l}UpLeg': f'UpperLeg.{s}', f'{l}Leg': f'LowerLeg.{s}', f'{l}Foot': f'Foot.{s}'})

if __name__ == '__main__':
    for k in MOCAP: print(k, MOCAP[k]['take']); t, x = clip(k); print('   ', len(t.H), 'frames', {q: (v if q != 'yaw' else v[-1]) for q, v in x.items()}, 'travel', np.round(t.H[-1] - t.H[0], 2))
