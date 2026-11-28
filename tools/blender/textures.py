"""Procedural textures for the sloop: plank albedo + normal maps, written as PNGs.
Values are kept light so the game can tint hull and wale colours per ship."""
import numpy as np
from PIL import Image

def _noise(h, w, scale, rng):
    """Smooth value noise by upscaling a small random grid."""
    g = rng.random((max(2, h // scale), max(2, w // scale))).astype(np.float32)
    return np.asarray(Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), np.float32) / 255

def planks(size=1024, n=20, seed=1, base=(1.0, 1.0, 1.0), var=.10, grain=.10, seam=.42, butt=4):
    """Planks run along u (horizontal rows). Returns albedo (RGB) and height map."""
    rng = np.random.default_rng(seed)
    h = w = size
    y = np.arange(h)[:, None]; x = np.arange(w)[None, :]
    pw = h / n
    row = (y // pw).astype(int)
    fy = (y % pw) / pw
    # butt joints: each row split into `butt` boards, staggered
    off = (row * 0.37 % 1.0) * w
    bx = ((x + off) % w) / (w / butt)
    board = row * 31 + np.floor(bx).astype(int)
    fx = bx % 1.0
    tone = (np.sin(board * 12.9898) * 43758.5453) % 1.0  # per board brightness
    lum = 1 - var * tone
    streak = _noise(h, w // 1, 6, rng)  # long grain: stretch along u
    streak = np.asarray(Image.fromarray((streak * 255).astype(np.uint8)).resize((w, h)), np.float32) / 255
    fine = _noise(h, w, 2, rng)
    g2 = np.asarray(Image.fromarray((rng.random((h, w // 64)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), np.float32) / 255
    lum = lum * (1 - grain * g2) * (1 - grain * .5 * fine) * (1 - .05 * streak)
    edge = np.minimum(fy, 1 - fy) * pw  # px from seam
    seamm = np.clip(edge / 1.6, 0, 1)
    buttm = np.clip(np.minimum(fx, 1 - fx) * (w / butt) / 1.4, 0, 1)
    m = np.minimum(seamm, buttm)
    lum = lum * (seam + (1 - seam) * m)
    # nail heads near butt ends
    alb = np.stack([lum * base[0], lum * base[1], lum * base[2]], -1)
    height = .6 * m + .4 * (1 - .5 * g2)
    return np.clip(alb, 0, 1), height

def normal_from_height(hm, strength=2.5):
    gy, gx = np.gradient(hm.astype(np.float32))
    nx, ny, nz = -gx * strength, gy * strength, np.ones_like(hm)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / l, ny / l, nz / l], -1)
    return (n * .5 + .5)

def save(arr, path):
    Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8)).save(path)

def build(out):
    import os
    os.makedirs(out, exist_ok=True)
    # hull planking: neutral light wood so diffuse tint shows through
    a, hgt = planks(1024, 22, 3, base=(.96, .93, .88), var=.06, grain=.10, seam=.62, butt=2)
    save(a, f'{out}/hull_albedo.png'); save(normal_from_height(hgt, 3), f'{out}/hull_normal.png')
    # deck: warm worn planks, narrower
    a, hgt = planks(1024, 28, 7, base=(.62, .48, .32), var=.12, grain=.14, seam=.45, butt=2)
    save(a, f'{out}/deck_albedo.png'); save(normal_from_height(hgt, 3), f'{out}/deck_normal.png')
    # bright work / rails / cabin: darker, finer
    a, hgt = planks(512, 10, 11, base=(.55, .38, .22), var=.15, grain=.18, seam=.55, butt=2)
    save(a, f'{out}/wood_albedo.png')
    # tallow bottom: off-white with grime
    rng = np.random.default_rng(5)
    n = _noise(512, 512, 8, rng) * .6 + _noise(512, 512, 2, rng) * .4
    t = .78 + .14 * n
    save(np.stack([t, t * .97, t * .88], -1), f'{out}/tallow_albedo.png')

if __name__ == '__main__':
    import sys
    build(sys.argv[1] if len(sys.argv) > 1 else 'tex')
