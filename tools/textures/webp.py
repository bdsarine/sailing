#!/usr/bin/env python3
"""The game's pictures as WebP: a fifth of the size of the PNGs that the makers beside this file (and tools/blender/textures*.py)
write into public/textures. Run it after any of them: python3 tools/textures/webp.py. Each PNG it knows is replaced."""
import os
from PIL import Image
DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/textures/')
# (smokeP holds numbers, not colours: kept to the last digit. exact: the colour under what is clear, which the edges are blended from)
LOSSY = ['smoke', 'smoke_lo', 'hull_albedo', 'seventyfour_frieze_red', 'frigate_frieze_red', 'mow_frieze_red']
for n in LOSSY + ['smokeP']:
    p = DIR + n + '.png'
    if not os.path.exists(p): continue
    im = Image.open(p); kw = dict(quality=92, alpha_quality=100, exact=True) if n in LOSSY else dict(lossless=True, exact=True)
    im.save(DIR + n + '.webp', 'WEBP', method=6, **kw); a, b = os.path.getsize(p), os.path.getsize(DIR + n + '.webp'); os.remove(p); print(f'{n}: {a // 1000} -> {b // 1000} KB')
