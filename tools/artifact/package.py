#!/usr/bin/env python3
"""Package the vite artifact build (/tmp/artdist) into the artifact folder (default /home/claude/art).
Ship models load with the page; the crew is fetched only when the land raid opens."""
import base64, glob, os, re, shutil, sys
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FULL = '--full-sea' in sys.argv   # a trial page: the WebGPU sea on an iPhone too, with a readout of how it does (src/render/trial.ts)
ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
OUT = ARGS[0] if ARGS else '/home/claude/art'
SHIPS = ['sloop', 'brigantine', 'manofwar', 'schooner', 'frigate', 'seventyfour']   # needed for every battle
LAZY = ['men', 'hands']                                                                       # the raid's men; the ships' crews, which a battle fetches once it is under way (the plants are built in code: src/land/kit/trees.ts)
os.makedirs(OUT + '/models', exist_ok=True); os.makedirs(OUT + '/assets', exist_ok=True)
# each model as <name>.js, compressed (meshopt geometry and animation, WebP textures; decoded by src/render/meshopt.ts)
import subprocess
GT = os.path.join(REPO, 'node_modules', '.bin', 'gltf-transform')
TMP = '/tmp/artmodels'; os.makedirs(TMP, exist_ok=True)
def js(path, out): open(out, 'w').write('export default "data:model/gltf-binary;base64,' + base64.b64encode(open(path, 'rb').read()).decode() + '";')
for n in SHIPS + LAZY:
    src = f'{REPO}/public/models/{n}.glb'; m, w = f'{TMP}/{n}.w.glb', f'{TMP}/{n}.glb'
    subprocess.run([GT, 'webp', src, m], check=True, capture_output=True)      # textures first: meshopt must be the last step
    subprocess.run([GT, 'meshopt', m, w], check=True, capture_output=True)
    js(w, f'{OUT}/models/{n}.js')
    if n in SHIPS:   # and for a phone (<name>.lo.js): the same ship, her pictures half the size (render/device.ts PHONE)
        a, b, c = f'{TMP}/{n}.a.glb', f'{TMP}/{n}.b.glb', f'{TMP}/{n}.lo.glb'
        subprocess.run([GT, 'resize', src, a, '--width', '1024', '--height', '1024'], check=True, capture_output=True)
        subprocess.run([GT, 'resize', a, b, '--width', '512', '--height', '512', '--pattern', '!(*hull_side*|*topside*)'], check=True, capture_output=True)
        subprocess.run([GT, 'webp', b, a], check=True, capture_output=True); subprocess.run([GT, 'meshopt', a, c], check=True, capture_output=True)
        js(c, f'{OUT}/models/{n}.lo.js')
    print(f'{n:12s} {os.path.getsize(src)/1e6:6.2f} MB -> {os.path.getsize(w)/1e6:6.2f} MB')
for n in LAZY: shutil.copy(f'{REPO}/public/models/{n}.json', f'{OUT}/models/{n}.json')
for sub in ['sounds', 'textures']:
    os.makedirs(f'{OUT}/{sub}', exist_ok=True)
    for f in glob.glob(f'{REPO}/public/{sub}/*'):
        if os.path.isdir(f): shutil.copytree(f, f'{OUT}/{sub}/{os.path.basename(f)}', dirs_exist_ok=True)   # e.g. textures/land
        elif not f.endswith('.md'): shutil.copy(f, f'{OUT}/{sub}/')
for f in glob.glob(OUT + '/assets/*'): os.remove(f)
for f in glob.glob('/tmp/artdist/assets/*'): shutil.copy(f, OUT + '/assets/')
# every model loads when it is first needed; a phone's copy of a ship on a phone (render/device.ts PHONE)
phone = 'const Y = /iPhone|iPod/.test(navigator.userAgent) || Math.min(screen.width, screen.height) < 500 && navigator.maxTouchPoints > 1 ? ".lo" : "";'
lazy = ' '.join(f'window.{n.upper()}_LOAD = () => import("./models/{n}"{" + Y + " if n in SHIPS else " + "}".js").then(m => m.default);' for n in SHIPS + LAZY)
loader = f'<script>{phone} {lazy} window.MEN_META_URL = "./models/men.json"; window.HANDS_META_URL = "./models/hands.json";</script>'
html = re.sub(r'<script>/\* the ships.*?</script>\n?', '', open('/tmp/artdist/index.html').read(), flags=re.S).replace('<script type="module" crossorigin', loader + '\n<script type="module" crossorigin', 1)
if FULL: html = html.replace('<head>', '<head>\n<script>window.__FULLSEA = true</script>', 1)
open(OUT + '/index.html', 'w').write(html)
print('assets:', os.listdir(OUT + '/assets'))
