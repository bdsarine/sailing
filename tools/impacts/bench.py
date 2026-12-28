#!/usr/bin/env python3
"""Look at any shot, moment by moment, without a graphics card (Chrome's software drawing).

  python3 tools/impacts/bench.py SPEC.json OUT.jpg [--port 5199]

SPEC.json: { "query": "ours=sloop&foes=brigantine&day", "land": false, "size": [620, 380], "quality": "high",
  "setup": "JS run once (await is fine)",
  "rows": [ { "name": "a heavy ball amidships", "do": "BX.clean(); BX.watch(T, 4, 1.4, 0); BX.hit(T, 4, 1.4, 0, { lb: 12, seed: 3 })",
              "times": [0.05, 0.2, 0.5, 1.2, 3], "whole": false } ] }
Each row's `do` runs, then a picture is taken at each time (s after it). OUT.jpg is the sheet, a row to a row; every picture is also kept at full size
in OUT_frames/. In the JS: G = window.__game, L = window.__land, T = the first enemy ship, P = your ship, and all of page.js (BX). A row may
give "crop": [x, y, w, h] (0..1) and `js`, run after the row, whose value is printed. Needs the dev server: npx vite --port 5199 --host 127.0.0.1.
"webgpu": true draws it the way a Mac does (WebGPU, at low quality unless told, a smaller picture, about a minute): its shaders are written apart, so look at it too.
Drawing is slow (a second or two a picture) and the machine is small, so only one bench draws at a time: the others wait their turn (a lock file)."""
import base64, json, sys, os, io, time, fcntl
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont
args = [a for a in sys.argv[1:] if not a.startswith('--')]; port = next((a.split('=')[1] for a in sys.argv if a.startswith('--port=')), None) or (sys.argv[sys.argv.index('--port') + 1] if '--port' in sys.argv else '5199')
if '--port' in sys.argv: args.remove(port)
spec = json.load(open(args[0])); out = args[1]; W, H = spec.get('size', [620, 380]); land = spec.get('land', False); gpu = spec.get('webgpu', False)
lock = open('/tmp/impacts-bench.lock', 'w'); t0 = time.time(); fcntl.flock(lock, fcntl.LOCK_EX); waited = time.time() - t0
if waited > 1: print(f'(waited {waited:.0f}s for the other bench)')
frames = os.path.splitext(out)[0] + '_frames'; os.makedirs(frames, exist_ok=True); font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 14)
bad = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] + (['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-webgpu-adapter=swiftshader'] if gpu else []))
    g = b.new_page(viewport=dict(width=W, height=H)); g.set_default_timeout(420000 if gpu else 240000)
    if gpu: g.add_init_script("{const C=GPUCanvasContext.prototype,c=C.configure;C.configure=function(o){return c.call(this,{...o,usage:(o.usage??16)|1})}}")
    g.on('pageerror', lambda e: bad.append('ERROR ' + str(e)[:400])); g.on('console', lambda m: bad.append(m.type + ' ' + m.text[:300]) if m.type in ('error', 'warning') and not any(k in m.text for k in ('GPU stall', 'GL Driver', 'ReadPixels', '404')) else None)
    t = time.time(); g.goto(f"http://127.0.0.1:{port}/?{'' if gpu else 'webgl&'}nossao{'' if gpu else '&benchmark'}&quality={spec.get('quality', 'low' if gpu else 'high')}&{spec.get('query', 'day')}#{'land' if land else 'battle'}")
    try: g.wait_for_function("window.__land&&__land.V&&__land.V.scene&&__game.mode==='land'&&!document.querySelector('#load')" if land else "window.__game&&!document.body.classList.contains('making')&&!document.querySelector('#load')&&__game.mode==='battle'", polling=500)
    except Exception: print('\n'.join(bad[:10])); raise
    if land: g.wait_for_timeout(6000)
    g.add_script_tag(content=open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'page.js')).read())
    run = lambda js: g.evaluate("async()=>{const G=window.__game,L=window.__land,BX=window.BX,P=G.P,T=G.SHIPS.find(s=>s.team===1&&!s.benched);" + js + "}")
    run('await BX.freeze(); BX.go(.2); BX.draw(2);'); print(f'loaded in {time.time() - t:.0f}s', flush=True)
    shot = (lambda: base64.b64decode(run('return await BX.grab();').split(',')[1])) if gpu else g.screenshot
    if spec.get('setup'): run(spec['setup'])
    rows = []
    for ri, r in enumerate(spec['rows']):
        run(r['do']); at = 0; ims = []; whole = 'true' if r.get('whole') else 'false'
        for i, s in enumerate(r['times']):
            run(f'BX.go({s - at},{whole}); BX.draw();'); at = s; im = Image.open(io.BytesIO(shot())).convert('RGB')
            if r.get('crop'): x, y, w, h = r['crop']; im = im.crop((int(x * W), int(y * H), int((x + w) * W), int((y + h) * H)))
            im.save(f'{frames}/{ri}_{i}.png'); d = ImageDraw.Draw(im); d.text((8, 6), f"{r.get('name', '')}  {s:g}s" if i == 0 else f'{s:g}s', font=font, fill='white', stroke_width=2, stroke_fill='black'); ims.append(im)
        rows.append(ims)
        if r.get('js'): print(r.get('name'), '->', run('return ' + r['js']), flush=True)
    b.close()
cols = max(map(len, rows)); hs = [max(i.height for i in r) for r in rows]; w = max(i.width for r in rows for i in r); S = Image.new('RGB', (w * cols, sum(hs)), '#111'); y = 0
for r, h in zip(rows, hs):
    for i, im in enumerate(r): S.paste(im, (i * w, y))
    y += h
if S.width > 2400: S = S.resize((2400, int(S.height * 2400 / S.width)), Image.LANCZOS)
S.save(out, quality=90); print(f'{out} {S.size}, {time.time() - t:.0f}s'); print('\n'.join(dict.fromkeys(bad)) or 'no errors')
