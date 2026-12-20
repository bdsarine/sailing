#!/usr/bin/env python3
"""The raid ground's seven layers from ambientCG photo scans (CC0, ambientcg.com), toned to the art direction palette.

Each layer: <id>_1K-JPG_Color.jpg -> ground_<layer>.webp (colour), <id>_1K-JPG_Displacement.jpg -> ground_<layer>_h.webp
(height, which the shader uses to blend layers and to make normals). The colour keeps the scan's detail and variation but
is shifted to the layer's target mean colour (ART_DIRECTION.md palette, at the brightness the raid's lighting is tuned
for) and slightly desaturated, so the scans sit together and read painterly rather than photographic.

usage: python3 tools/map/textures_acg.py DIR_WITH_UNZIPPED_ASSETS [OUT=public/textures/land]
   DIR holds one folder per asset id (unzipped 1K-JPG downloads), e.g. DIR/Ground080/Ground080_1K-JPG_Color.jpg
   download: https://ambientcg.com/get?file=<id>_1K-JPG.zip
"""
import sys, os
import numpy as np
from PIL import Image

# layer: (ambientCG id, target mean colour sRGB, saturation kept)
LAYERS = {
    'wet':    ('Ground054', (128, 113, 90), .85),   # damp sand at the waterline (palette #A8977A, darker)
    'sand':   ('Ground080', (206, 190, 154), .8),   # dry beach sand (#E3D3AE)
    'earth':  ('Ground078', (146, 108, 76), .9),    # red-brown earth, tracks (#8E6A4C)
    'mud':    ('Ground100', (78, 68, 52), .85),     # mangrove and river mud
    'rock':   ('Rock051', (150, 140, 118), .7),     # coral limestone (#C9BBA0, at rock's tuned brightness)
    'litter': ('Ground106', (84, 72, 48), .85),     # jungle floor
    'grass':  ('Ground037', (112, 112, 70), .62),    # patchy scrub grass, olive, bare earth between (#7A8450)
}
SIZE = 1024

def srgb2lin(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def lin2srgb(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)

def tone(img, target, sat):
    a = srgb2lin(np.asarray(img.convert('RGB').resize((SIZE, SIZE), Image.LANCZOS), dtype=np.float32) / 255)
    lum = (a @ np.array([.2126, .7152, .0722], np.float32))[..., None]
    a = lum + (a - lum) * sat                                   # a little less saturated
    t = srgb2lin(np.array(target, np.float32) / 255)
    a = a * (t / np.maximum(a.reshape(-1, 3).mean(0), 1e-4))    # shift the mean to the target, keep the variation
    return Image.fromarray((lin2srgb(a) * 255 + .5).astype(np.uint8))

def main():
    src = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else 'public/textures/land'
    os.makedirs(out, exist_ok=True)
    for layer, (aid, target, sat) in LAYERS.items():
        d = os.path.join(src, aid)
        col = tone(Image.open(os.path.join(d, f'{aid}_1K-JPG_Color.jpg')), target, sat)
        col.save(os.path.join(out, f'ground_{layer}.webp'), quality=86, method=5)
        h = Image.open(os.path.join(d, f'{aid}_1K-JPG_Displacement.jpg')).convert('L').resize((SIZE, SIZE), Image.LANCZOS)
        hv = np.asarray(h, np.float32); hv = (hv - hv.min()) / max(1, hv.max() - hv.min()) * 255   # use the full range
        Image.fromarray(hv.astype(np.uint8)).convert('RGB').save(os.path.join(out, f'ground_{layer}_h.webp'), quality=88, method=5)
        print(layer, aid, 'mean', [round(v) for v in np.asarray(col, np.float32).reshape(-1, 3).mean(0)])

if __name__ == '__main__': main()
