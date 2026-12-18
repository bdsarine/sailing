#!/usr/bin/env python3
"""Package the vite artifact build (/tmp/artdist) into the artifact folder (default /home/claude/art).
Ship models load with the page; the crew and plants are fetched only when the land raid opens."""
import base64, glob, os, shutil, sys
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/art'
SHIPS = ['sloop', 'brigantine', 'manofwar', 'schooner', 'frigate', 'seventyfour']   # needed for every battle
LAZY = ['men', 'plants']                                                             # land raid only
os.makedirs(OUT + '/models', exist_ok=True); os.makedirs(OUT + '/assets', exist_ok=True)
for n in SHIPS + LAZY:
    d = open(f'{REPO}/public/models/{n}.glb', 'rb').read()
    open(f'{OUT}/models/{n}.js', 'w').write('export default "data:model/gltf-binary;base64,' + base64.b64encode(d).decode() + '";')
shutil.copy(f'{REPO}/public/models/men.json', f'{OUT}/models/men.json')
for sub in ['sounds', 'textures']:
    os.makedirs(f'{OUT}/{sub}', exist_ok=True)
    for f in glob.glob(f'{REPO}/public/{sub}/*'):
        if not f.endswith('.md'): shutil.copy(f, f'{OUT}/{sub}/')
for f in glob.glob(OUT + '/assets/*'): os.remove(f)
for f in glob.glob('/tmp/artdist/assets/*'): shutil.copy(f, OUT + '/assets/')
imp = ' '.join(f'import m_{n} from "./models/{n}.js";' for n in SHIPS)
setw = ' '.join(f'window.{n.upper()}_URL = m_{n};' for n in SHIPS)
lazy = ' '.join(f'window.{n.upper()}_LOAD = () => import("./models/{n}.js").then(m => m.default);' for n in LAZY)
loader = f'<script type="module">{imp} {setw} {lazy} window.MEN_META_URL = "./models/men.json";</script>'
html = open('/tmp/artdist/index.html').read().replace('<script type="module" crossorigin', loader + '\n<script type="module" crossorigin', 1)
open(OUT + '/index.html', 'w').write(html)
print('assets:', os.listdir(OUT + '/assets'))
