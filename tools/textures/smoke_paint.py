"""Painted powder-smoke textures for the game's smoke shader (src/game/smokePaint.ts).

public/textures/smokeP.png: 4 x 4 cells of 256 px, sixteen puff shapes. Each puff is a cluster of round lobes
(a cauliflower billow, the way a painter blocks in gun smoke), stored as data rather than colour:
    R  density (how thick the smoke is; the shader erodes it from the edges as the puff thins)
    G  surface normal x, B  surface normal y (0.5 = flat; +y is the top of the cell)
Cells 0-9 are dense billows for the muzzle blast; 10-15 are flatter, torn veils for the drifting bank.

public/textures/smokeN.png: 256 px seamless noise for the brushy edges and the boil:
    R  soft clouds, G  brush streaks, B  mid-size churn

    python3 tools/textures/smoke_paint.py      # needs numpy and pillow
"""
import os
import numpy as np
from PIL import Image

C, GRID = 256, 4
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'textures')


def puff(rng, veil):
    """One cell: lobes as sphere caps, merged with a smooth max so the creases between them stay soft."""
    y, x = np.mgrid[0:C, 0:C].astype(np.float32) / C * 2 - 1   # -1..1, y down
    lobes = []
    n = rng.integers(12, 19) if not veil else rng.integers(12, 18)
    # a main mass, then lobes budding off it, smaller toward the edges
    for i in range(n):
        if i == 0:
            cx, cy, r = rng.normal(0, .05), rng.normal(.05, .05), (.42 if not veil else .3)
        else:
            px, py, pr = lobes[rng.integers(0, len(lobes))]
            a = rng.uniform(0, 2 * np.pi)
            if veil:
                a = rng.choice([0, np.pi]) + rng.normal(0, .5)          # veils spread sideways
            d = pr * rng.uniform(.6, .95)
            cx, cy = px + np.cos(a) * d, py + np.sin(a) * d * (.6 if veil else 1)
            r = pr * rng.uniform(.62, .92)
        lobes.append((cx, cy, r))
    # fit the cluster to the cell, leaving a margin so the shader's wobble never samples a neighbour
    L = np.array(lobes); x0, x1 = (L[:, 0] - L[:, 2]).min(), (L[:, 0] + L[:, 2]).max(); y0, y1 = (L[:, 1] - L[:, 2]).min(), (L[:, 1] + L[:, 2]).max()
    sc = 1.7 / max(x1 - x0, y1 - y0); mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    lobes = [((cx - mx) * sc, (cy - my) * sc, r * sc) for cx, cy, r in lobes]
    k = 9.0
    acc = np.zeros_like(x)
    for cx, cy, r in lobes:
        d2 = (x - cx) ** 2 + (y - cy) ** 2
        h = np.sqrt(np.clip(r * r - d2, 0, None)) * (.55 if veil else 1.0)
        acc += np.exp(k * h) - 1
    h = np.log1p(acc) / k
    # small bumps on the surface so lit edges break up like brushwork
    bump = np.zeros_like(x)
    for _ in range(90):
        cx, cy, r = rng.uniform(-.85, .85), rng.uniform(-.85, .85), rng.uniform(.025, .06)
        d2 = (x - cx) ** 2 + (y - cy) ** 2
        bump += np.sqrt(np.clip(r * r - d2, 0, None))
    h = h + bump * .12 * (h > .02)
    hmax = h.max() or 1
    dens = np.clip(h / hmax, 0, 1) ** (.6 if veil else .5)
    # normal from the height field (image y is down; store +y = up)
    gy, gx = np.gradient(h * C * .5 / hmax * (.6 if veil else 1))
    nx, ny, nz = -gx, gy, np.ones_like(h) * 1.0
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny = nx / ln, ny / ln
    edge = np.clip(dens * 6, 0, 1)                 # fall back to flat where there is no smoke
    return dens, nx * edge, ny * edge


def sheet(seed=3):
    rng = np.random.default_rng(seed)
    img = np.zeros((C * GRID, C * GRID, 3), np.uint8)
    for i in range(GRID * GRID):
        d, nx, ny = puff(rng, veil=i >= 10)
        r, c = divmod(i, GRID)
        cell = np.stack([d, nx * .5 + .5, ny * .5 + .5], -1)
        img[r * C:(r + 1) * C, c * C:(c + 1) * C] = np.round(np.clip(cell, 0, 1) * 255).astype(np.uint8)
    Image.fromarray(img, 'RGB').save(os.path.join(OUT, 'smokeP.png'))


def tile_noise(rng, n, fx, fy, power):
    """Seamless noise: random phases shaped in frequency space (fx, fy stretch it into streaks)."""
    ky, kx = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n, indexing='ij')
    f = np.sqrt((kx / fx) ** 2 + (ky / fy) ** 2) + 1e-6
    amp = f ** -power
    amp[0, 0] = 0
    spec = amp * np.exp(2j * np.pi * rng.random((n, n)))
    v = np.real(np.fft.ifft2(spec))
    v = (v - v.mean()) / (v.std() * 4) + .5
    return np.clip(v, 0, 1)


def noise(seed=5, n=256):
    rng = np.random.default_rng(seed)
    r = tile_noise(rng, n, 1, 1, 1.6)
    g = tile_noise(rng, n, 3, .6, 1.3)            # streaks: long in x, like strokes of a flat brush
    b = tile_noise(rng, n, 1, 1, 1.1)
    img = np.round(np.stack([r, g, b], -1) * 255).astype(np.uint8)
    Image.fromarray(img, 'RGB').save(os.path.join(OUT, 'smokeN.png'))


if __name__ == '__main__':
    sheet(); noise()
    print('wrote smokeP.png and smokeN.png')
