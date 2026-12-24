#!/usr/bin/env python3
"""The human head the fighters' faces are shaped from, and the ways it can be shaped, cut out of MakeHuman's own figure into
tools/men/human_head.npz. Only needed again to take more shapes from it; build_fighters.py reads the npz.

  python tools/men/extract_human_head.py PATH/TO/makehuman      a clone of github.com/makehumancommunity/makehuman

MakeHuman's base mesh and targets are CC0 1.0 (its LICENSE.ASSETS.md). Its units (decimetres), y up, z forward, x to his left.
"""
import glob, os, sys
import numpy as np

D = os.path.join(sys.argv[1], 'makehuman/data'); V, F, g = [], {}, None
for l in open(D + '/3dobjs/base.obj'):
    if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
    elif l.startswith('g '): g = l.split()[1]
    elif l.startswith('f '): F.setdefault(g, []).append([int(t.split('/')[0]) - 1 for t in l.split()[1:]])
V = np.array(V)


def target(f):
    o = np.zeros_like(V)
    for l in open(f):
        if l.strip() and l[0] != '#':
            a = l.split(); o[int(a[0])] = [float(x) for x in a[1:4]]
    return o


M = D + '/targets/'; P = V + target(M + 'macrodetails/caucasian-male-young.target') + target(M + 'macrodetails/universal-male-young-averagemuscle-averageweight.target')
tri = lambda q: np.concatenate([np.array(q)[:, [0, 1, 2]], np.array(q)[:, [0, 2, 3]]])
skin = tri(F['body']); skin = skin[(P[skin][:, :, 1] > 6.0).all(1) & (np.abs(P[skin][:, :, 0]) < 1.25).all(1)]
parts = dict(skin=skin, lash=tri([q for s in 'lr' for k in '12' for q in F[f'helper-{s}-eyelashes-{k}']]), up=tri(F['helper-upper-teeth']), low=tri(F['helper-lower-teeth']), eye=tri(F['helper-l-eye'] + F['helper-r-eye']))
use = np.unique(np.concatenate([p.ravel() for p in parts.values()])); new = np.full(len(V), -1); new[use] = np.arange(len(use)); out = {'P': P[use].astype('f4')}; out.update({'I_' + k: new[p].astype('i2') for k, p in parts.items()})
names, at, idx, val = [], [0], [], []
for d in ('cheek', 'chin', 'ears', 'eyebrows', 'eyes', 'forehead', 'head', 'mouth', 'neck', 'nose', 'expression/units/caucasian'):
    for f in sorted(glob.glob(M + d + '/*.target')):
        t = target(f)[use]; k = np.flatnonzero(np.abs(t).max(1) > 1e-4)
        if len(k): names.append(os.path.basename(f)[:-7]); idx.append(k); val.append(t[k]); at.append(at[-1] + len(k))
t = (target(M + 'macrodetails/caucasian-male-old.target') - target(M + 'macrodetails/caucasian-male-young.target'))[use]; names.append('age'); idx.append(np.arange(len(use))); val.append(t); at.append(at[-1] + len(use))
v = np.concatenate(val); k = np.abs(v).max() / 32767; out.update(names=np.array(names), at=np.array(at), idx=np.concatenate(idx).astype('u2'), val=np.round(v / k).astype('i2'), k=k)
o = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'human_head.npz'); np.savez_compressed(o, **out); print(len(use), 'points', {k: len(p) for k, p in parts.items()}, len(names), 'shapes', os.path.getsize(o) // 1024, 'KB')
