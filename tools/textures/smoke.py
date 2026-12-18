"""Pre-lit powder-smoke sprite sheet for the game (public/textures/smoke.png).

8 x 4 cells of 256 px. Columns 0-3 are dense billows (the muzzle jet), columns 4-7 are thin,
torn wisps (the drifting bank); rows are four lighting
cases, from the sun behind the viewer (row 0, front-lit) to the sun behind the puff
(row 3, back-lit with a bright rim). In every cell the sun is toward the top of the cell;
the game rotates each sprite so "up" points at the sun on screen and picks the row from
the angle between the sun and the camera.

    python3 tools/textures/smoke.py        # needs numpy and pillow
"""
import os
import numpy as np
from PIL import Image, ImageFilter

C, N, COLS = 256, 4, 8
LIT = np.array([1.0, .96, .9])        # warm sunlit white
SHADE = np.array([.50, .55, .63])     # cool sky-lit shadow
ROWS_LZ = [.85, .35, -.2, -.7]        # light z (toward viewer) per row


def fbm(rng, size, octaves=5):
    out = np.zeros((size, size), np.float32); amp = 1.0; tot = 0
    for o in range(octaves):
        n = 4 * 2 ** o
        g = rng.random((n, n)).astype(np.float32)
        img = Image.fromarray((g * 255).astype(np.uint8)).resize((size, size), Image.BICUBIC)
        out += amp * (np.asarray(img, np.float32) / 255); tot += amp; amp *= .55
    return out / tot


def puff(seed):
    """Billowy density field: a cluster of soft blobs eroded by noise."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:C, 0:C].astype(np.float32) / C * 2 - 1
    d = np.zeros((C, C), np.float32)
    for _ in range(14):
        r = rng.uniform(.18, .38); cx, cy = rng.normal(0, .26, 2)
        d += np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (r * r))
    d /= d.max()
    n = fbm(rng, C, 6)
    d = d * (.35 + 1.1 * n) - .35 * (1 - n)                  # cauliflower edges
    d *= np.clip((1.0 - np.sqrt(x * x + y * y)) / .25, 0, 1)   # fade before the cell edge
    return np.clip(d / max(d.max(), 1e-6), 0, 1)


def warp_fbm(rng, size, sx=1.0):
    """fbm sampled through a second fbm (domain warp) for torn, streaky detail; sx stretches it horizontally."""
    a, b, c = fbm(rng, size, 6), fbm(rng, size, 5), fbm(rng, size, 5)
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    wx = ((x / sx + (b - .5) * 70) % size).astype(int); wy = ((y + (c - .5) * 70) % size).astype(int)
    return a[wy, wx]


def wisp(seed):
    """Thin, ragged smoke: low-density warped noise inside a broad soft envelope, full of gaps."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:C, 0:C].astype(np.float32) / C * 2 - 1
    env = np.zeros((C, C), np.float32)
    for _ in range(4):
        rx, ry = rng.uniform(.5, .8), rng.uniform(.35, .6); cx, cy = rng.normal(0, .15, 2)
        env += np.exp(-((x - cx) ** 2 / (rx * rx) + (y - cy) ** 2 / (ry * ry)))
    env = (env / env.max()) ** .7 * np.clip((1.0 - np.sqrt(x * x + y * y)) / .35, 0, 1)
    n = warp_fbm(rng, C, rng.uniform(1.4, 2.2))
    d = np.clip((n - .3) * 1.8, 0, 1) * env
    return np.clip(d / max(d.max(), 1e-6), 0, 1) * .72


def shade(d, lz, soft=False):
    a = np.clip((d - .06) / .4, 0, 1) ** 1.1 if not soft else np.clip(d * 1.1, 0, 1) ** 1.3  # opacity
    h = Image.fromarray((d * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2))
    h = np.asarray(h, np.float32) / 255
    gy, gx = np.gradient(h)
    nrm = np.stack([-gx * 30, gy * 30, np.ones_like(h)], -1)  # image y down -> flip for "up"
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    ly = np.sqrt(max(0, 1 - lz * lz))
    L = np.array([0, ly, lz]) / np.linalg.norm([0, ly, lz])
    diff = np.clip((nrm @ L) * .5 + .5, 0, 1)                   # wrapped diffuse
    # self-shadow: density accumulated toward the light (up the image)
    acc = np.zeros_like(h); s = h.copy()
    for k in range(1, 24):
        s = np.roll(s, 3, axis=0); s[:3] = 0; acc += s
    occl = np.exp(-acc * (.03 if soft else .10) * ly)
    light = diff * occl
    if lz < 0:  # sun behind the puff: dim core, glowing thin edges
        rim = (1 - a) ** 2 * a * 4 * (-lz)
        light = light * (1 + lz * .55) + rim * 1.6
    light = np.clip(light * (1.05 if lz > 0 else .9), 0, 1.3)
    if soft: light = .45 + .6 * light  # thin smoke scatters light through itself: little shadow
    rgb = SHADE[None, None] * (1 - np.clip(light, 0, 1)[..., None]) + LIT[None, None] * np.clip(light, 0, 1)[..., None]
    rgb *= (1 + .25 * np.clip(light - 1, 0, 1))[..., None]
    return np.concatenate([np.clip(rgb, 0, 1), a[..., None]], -1)


def main():
    out = np.zeros((C * N, C * COLS, 4), np.float32)
    shapes = [(puff(s_), False) for s_ in (11, 23, 37, 41)] + [(wisp(s_), True) for s_ in (5, 17, 29, 53)]
    for r, lz in enumerate(ROWS_LZ):
        for c, (d, soft) in enumerate(shapes):
            out[r * C:(r + 1) * C, c * C:(c + 1) * C] = shade(d, lz, soft)
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
    path = os.path.join(root, 'public', 'textures', 'smoke.png')
    Image.fromarray((out * 255).astype(np.uint8), 'RGBA').save(path, optimize=True)
    print('wrote', path, os.path.getsize(path) // 1024, 'KB')


if __name__ == '__main__':
    main()
