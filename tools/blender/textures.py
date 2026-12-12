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

def hull_weathered(size=1024, n=22, seed=3):
    """Topside planking as a painter sees it, for the game to tint per ship (values stay light).
    Each strake is rounded so it catches a highlight along its upper edge with a dark seam below; every board has its
    own tone and temperature; rain and salt run down in streaks; a grimy wet band lies along the waterline; the paint is
    worn pale near the rail where hands and ropes rub; chips and treenails. The hull's v is height/4 m, so v .08 is the
    top of the black boot-top band (y .32 m) and the rail is near v .6."""
    rng = np.random.default_rng(seed)
    h = w = size
    y = np.arange(h)[:, None].astype(np.float32); x = np.arange(w)[None, :].astype(np.float32)
    pw = h / n
    row = (y // pw).astype(int); fy = (y % pw) / pw
    off = (row * 0.37 % 1.0) * w; bx = ((x + off) % w) / (w / 2)
    board = row * 31 + np.floor(bx).astype(int); fx = bx % 1.0
    tone = (np.sin(board * 12.9898) * 43758.5453) % 1.0
    warm = (np.sin(board * 78.233) * 12345.678) % 1.0
    lum = 1 - .14 * tone
    g2 = np.asarray(Image.fromarray((rng.random((h // 2, w // 64)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), np.float32) / 255
    fine = _noise(h, w, 2, rng)
    lum = lum * (1 - .07 * g2) * (1 - .05 * fine)
    # rain and salt running down: long vertical streaks, dark grime and pale salt
    sx = (np.asarray(Image.fromarray((rng.random((6, w // 40)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), np.float32) / 255 * .7
          + np.asarray(Image.fromarray((rng.random((10, w // 14)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), np.float32) / 255 * .3)
    streak = np.clip((sx - .55) * 3, 0, 1); salt = np.clip((.38 - sx) * 3, 0, 1)
    v = 1 - y / h                          # Blender v: 0 at the bottom of the image
    lum = lum * (1 - .16 * streak * np.clip(1.3 - v * 1.4, 0, 1)) + .08 * salt * np.clip(v * 2 - .3, 0, 1)
    # the wet, grimy band along the waterline, fading up the side
    wl = np.clip(1 - (v - .08) / .14, 0, 1) * (v > .02)
    blot = _noise(h, w, 24, rng)
    lum = lum * (1 - .32 * wl * (.7 + .3 * blot))
    # worn pale near the rail
    rail = np.clip((v - .44) / .14, 0, 1) * np.clip((.66 - v) / .06, 0, 1)
    lum = lum * (1 + .1 * rail * blot)
    # seams and butts: the rounded strake, its lit upper edge and its shadowed underside
    edge = np.minimum(fy, 1 - fy) * pw
    seam = np.clip(edge / 1.4, 0, 1); butt = np.clip(np.minimum(fx, 1 - fx) * (w / 2) / 1.3, 0, 1)
    m = np.minimum(seam, butt)
    lum = lum * (.5 + .5 * m) * (1 + .07 * np.clip(1 - fy * 5, 0, 1) - .09 * np.clip(fy * 4 - 3, 0, 1))
    # chips of paint gone, showing paler wood; treenails in pairs near the butts
    chips = (rng.random((h, w)) < .0016).astype(np.float32)
    chips = np.asarray(Image.fromarray((chips * 255).astype(np.uint8)).filter(__import__('PIL.ImageFilter', fromlist=['x']).MaxFilter(3)), np.float32) / 255
    nails = ((np.abs(fx - .06) < .004) | (np.abs(fx - .94) < .004)) & ((np.abs(fy - .3) < .06) | (np.abs(fy - .7) < .06))
    r_ = lum * (.97 + .05 * warm) + .12 * chips; g_ = lum * (.95 + .02 * warm) + .1 * chips; b_ = lum * (.93 - .05 * warm) + .07 * chips
    alb = np.stack([r_, g_, b_], -1) * .97
    alb[nails] *= .72
    # height: each strake rounded (convex), seams sunk, chips slightly sunk
    height = np.sqrt(np.clip(np.sin(np.pi * fy), 0, 1)) * .8 * butt + .2 * m - .1 * chips + .05 * g2
    return np.clip(alb, 0, 1), height


def build(out):
    import os
    os.makedirs(out, exist_ok=True)
    # hull planking: neutral light wood so diffuse tint shows through
    a, hgt = hull_weathered(1024, 22, 3)
    save(a, f'{out}/hull_albedo.png'); save(normal_from_height(hgt, 5), f'{out}/hull_normal.png')
    # deck: warm worn planks, narrower
    a, hgt = planks(1024, 28, 7, base=(.66, .55, .42), var=.16, grain=.16, seam=.45, butt=2)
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
