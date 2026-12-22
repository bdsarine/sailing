"""Mutes the raid's photo textures, in place: the scans came in far stronger colours than the naval battle's.
Run it once on a fresh texture (foliage_atlas.py's output, or a new scan), not twice on the same one:
    python3 tools/map/mute_textures.py public/textures/land/foliage.webp ...
Each is drawn toward its own grey (keep = how much of the colour stays), then tinted."""
import sys, os
import numpy as np
from PIL import Image

#              keep  tint
MUTE = {
    'town_tiles':   (.7, (1.03, 1, .92)),   # worn clay, still red, less orange
    'ground_earth': (.6,  (1, 1.01, .92)),    # brown, not mauve, in the cool shade
    'ground_litter': (.7, (1, 1.01, .93)),
    'ground_grass': (.72, (1, 1, 1)),
    'foliage':      (.66, (1.1, 1.02, 1)),     # olive rather than emerald
    'foliage_lo':   (.66, (1.1, 1.02, 1)),
}
for path in sys.argv[1:]:
    keep, tint = MUTE[os.path.splitext(os.path.basename(path))[0]]
    im = Image.open(path); a = np.asarray(im).astype(np.float32); rgb = a[..., :3]
    grey = (rgb @ np.array([.3, .59, .11], np.float32))[..., None]
    a[..., :3] = np.clip((grey + (rgb - grey) * keep) * np.array(tint, np.float32), 0, 255)
    Image.fromarray(a.round().astype(np.uint8), im.mode).save(path, quality=88, method=6, exact=True)
    print(path, os.path.getsize(path))
