#!/usr/bin/env python3
"""The town's textures from ambientCG photo scans (CC0, ambientcg.com), in the layout kit/materials.ts expects
(see tools/map/textures_town.py, which drew them before: same sizes, same metres per tile, normals +y up the image).

Each scan's colour keeps its detail but is shifted to the brightness the town's lighting is tuned for and toward the art
direction palette, a little desaturated; its NormalGL map becomes the normal map. Plaster is special: the drawn wall
(tools/map/textures_town.py: damp foot, rain streaks under the eaves, fallen patches) stays, and the scan's stains and
texture are laid over it, so the wall still reads foot to eaves.
Roof tiles and thatch stay drawn: ambientCG has flat clay tiles, not the Spanish barrel tiles the town needs, and its
thatch has no hanging courses (the drawn palm thatch reads better from the raid camera).

usage: python3 tools/map/textures_town_acg.py DIR [OUT=public/textures/land]   (DIR: unzipped 1K-JPG downloads, one folder per id)
"""
import sys, os
import numpy as np
from PIL import Image

# name: (ambientCG id, size px, repeats across the texture, target mean sRGB, saturation kept)
MATS = {
    'ashlar': ('Bricks113A', 1024, 1, (190, 178, 152), .6),        # coral-limestone ashlar (#C9BBA0)
    'rubble': ('Bricks100', 512, 1, (166, 155, 134), .55),          # rubble stone in lime mortar
    'planks': ('WoodSiding005', 512, 1, (150, 140, 126), .35),      # salt-bleached boards, grey-brown (tinted by vertex colour)
    'cobble': ('PavingStones141', 512, 1, (182, 175, 162), .5),     # rounded river stones and coral in sandy joints (kit/materials.ts spreads it over 6 m)
}
PLASTER = ('Plaster007', 2)   # the scan, repeated 2 x 2 over the 6 m wall

def srgb2lin(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def lin2srgb(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
def load(path, size, rep):
    im = Image.open(path).convert('RGB')
    im = im.resize((size // rep, size // rep), Image.LANCZOS)
    a = np.asarray(im, np.float32) / 255
    return np.tile(a, (rep, rep, 1))
def tone(a, target, sat):
    a = srgb2lin(a); lum = (a @ np.array([.2126, .7152, .0722], np.float32))[..., None]
    a = lum + (a - lum) * sat; t = srgb2lin(np.array(target, np.float32) / 255)
    return lin2srgb(a * (t / np.maximum(a.reshape(-1, 3).mean(0), 1e-4)))
def save(a, path, q): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(path, quality=q, method=6)

def main():
    src = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else 'public/textures/land'
    f = lambda aid, kind: os.path.join(src, aid, f'{aid}_1K-JPG_{kind}.jpg')
    for name, (aid, size, rep, target, sat) in MATS.items():
        save(tone(load(f(aid, 'Color'), size, rep), target, sat), os.path.join(out, f'town_{name}.webp'), 82)
        n = load(f(aid, 'NormalGL'), size, rep); n = np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((min(size, 512),) * 2, Image.LANCZOS), np.float32) / 255
        save(n, os.path.join(out, f'town_{name}_n.webp'), 82); print(name, aid)
    # plaster: the drawn wall times the scan's own variation (its brightness around its mean), plus a little of its stains' colour
    aid, rep = PLASTER; base = np.asarray(Image.open(os.path.join(out, 'town_plaster_drawn.webp')).convert('RGB'), np.float32) / 255
    sc = load(f(aid, 'Color'), base.shape[0], rep); lum = sc @ np.array([.2126, .7152, .0722], np.float32)
    var = (lum / lum.mean())[..., None]; tint = sc / np.maximum(lum[..., None], 1e-3)
    wall = base * (.55 + .45 * var) * (1 + (tint - 1) * .35)
    wall = wall * (np.array([231, 228, 218], np.float32) / 255 / wall.reshape(-1, 3).mean(0))   # keep it near white: the houses tint it
    save(wall, os.path.join(out, 'town_plaster.webp'), 84)
    dn = np.asarray(Image.open(os.path.join(out, 'town_plaster_drawn_n.webp')).convert('RGB'), np.float32) / 255
    sn = load(f(aid, 'NormalGL'), dn.shape[0], rep); n = dn + (sn - .5) * .8
    save(n, os.path.join(out, 'town_plaster_n.webp'), 84); print('plaster', aid)

if __name__ == '__main__': main()
