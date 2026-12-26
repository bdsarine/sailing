"""Puts a head measured from photographs (fit and colours: see human_head.py, Man 'measured') into its small file: the points of the head,
and the colour of the skin at each point of the finer head, with how far each is to be trusted. No photograph is kept.
  python tools/men/measured_head.py FIT.npz COLOURS.npz tools/men/head_NAME.npz"""
import sys
import numpy as np
from human_head import REST, SKIN, finer, fine_region, cKDTree

fit, col, dst = sys.argv[1:4]; X = np.load(fit)['X']; c = np.load(col)
# the skull under his hair, which no picture shows: what was measured there evened out over the plain head's own roundness
E = np.unique(np.sort(np.concatenate([SKIN[:, [0, 1]], SKIN[:, [1, 2]], SKIN[:, [2, 0]]]), 1), axis=0); k = np.clip((REST[:, 1] - 8.75 + .3 * np.clip(.6 - REST[:, 2], 0, 1)) / .3, 0, 1)[:, None] * .5; D = X - REST
for _ in range(150):
    s, n = np.zeros_like(D), np.zeros(len(D))
    for a, b in (E.T, E.T[::-1]): np.add.at(s, a, D[b]); np.add.at(n, a, 1)
    D = D + (s / np.maximum(n, 1)[:, None] - D) * k * (n > 0)[:, None]
X = REST + D; t = np.clip((REST[:, 1] - 8.7) / .6, 0, 1); X[:, 1] -= .10 * t * t * (3 - 2 * t)          # (and no higher than the outline of his hair allows)
R, I = finer(REST, SKIN, fine_region(SKIN)); d, i = cKDTree(c['R']).query(R); assert d.max() < 1e-6, d.max()
C = np.clip(c['C'][i], 0, 1); K = np.concatenate([C, np.clip(c['conf'][i] * 4, 0, 1)[:, None]], 1)
K[(np.abs(R[:, 0]) > .55) & (C[:, 2] > .55 * C[:, 0]) & (C[:, 0] > .25) | (np.abs(R[:, 0]) > .64) & (np.abs(R[:, 1] - 8.03) < .26) & (R[:, 2] < .64), 3] = 0          # (white things in his ears)
np.savez_compressed(dst, head=np.round(X * 5000).astype('i2' if np.abs(X).max() < 6.5 else 'i4'), colour=np.round(K * 255).astype('u1') if 0 else np.round(K * 65535).astype('u2')); print(dst, len(X), 'points', len(R), 'of skin')
