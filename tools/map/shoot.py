#!/usr/bin/env python3
"""Headless looks at the raid map with Playwright + the installed Chrome (software rendering), same views and options
as shoot.cjs (which needs Electron):  python3 tools/map/shoot.py OUT_DIR [VIEWS] [--url=..] [--wait=60] [--perf] [--full: SSAO on]
VIEWS: 'review' (the six review cameras), comma list of preset names (default all) or 'x,y,z:alpha,beta,radius' custom views separated by ';'."""
import asyncio, json, os, re, sys
from playwright.async_api import async_playwright
argv = sys.argv[1:]; args = [a for a in argv if not a.startswith('--')]
opt = dict((a[2:].split('=', 1) + ['1'])[:2] for a in argv if a.startswith('--'))
OUT = os.path.abspath(args[0] if args else 'shots'); W, H = int(opt.get('w', 1280)), int(opt.get('h', 720))
WAIT = float(opt.get('wait', 60)); URL = opt.get('url', 'http://127.0.0.1:5199/?webgl&freecam' + ('' if 'full' in opt else '&nossao') + '#land')   # freecam: the review views go lower than the player's camera may
# The six review cameras (ART_DIRECTION.md) come first: every stage is judged from them, with --full lighting.
# [target x, y, z, alpha, beta, radius]; alpha is the side the camera stands on (-1.57 = north, 1.57 = south), beta from straight down.
REVIEW = {
  'r1_bay': [0, 0, -270, -1.57, .96, 560], 'r2_raid': [-560, 2, -298, 1.2, .9, 190], 'r3_waterfront': [0, 2, -60, -.8, 1.22, 75],
  'r4_plaza': [0, 6, -20, .8, 1.31, 60], 'r5_landing': [-552, 1, -276, 1.57, 1.31, 70], 'r6_hills': [0, 0, -170, 1.87, 1.13, 320],
}
PRESETS = {**REVIEW,
  'overview': [-120, 10, -180, -1.9, .7, 900], 'town': [0, 8, -10, -1.75, 1.0, 150], 'street': [17, 2.5, -10, -1.57, 1.33, 40],
  'church': [0, 8, -30, -1.2, 1.2, 55], 'castle': [-226, 10, -462, -2.2, 1.0, 120], 'fort_e': [196, 10, -502, -.9, 1.0, 120],
  'channel': [0, 0, -505, -1.57, 1.1, 220], 'rivermouth': [196, 2, -130, -.3, 1.1, 120], 'bridge': [189, 4, 17, -.3, 1.05, 60],
  'cove': [-552, 2, -278, -1.9, 1.15, 90], 'wall_w': [-80, 1, -80, -1.2, 1.2, 55], 'wall_e': [95, 1, -68, -1.9, 1.2, 55], 'wall_mid': [-10, 1, -58, -1.0, 1.25, 40], 'wall_land': [40, 1, -62, 1.4, 1.05, 70], 'wall_land2': [-60, 1, -72, 1.75, 1.05, 70], 'shore_w': [-224, 2, -330, 0, 1.2, 120], 'ground': [-300, 1, -200, -2.2, 1.35, 22], 'trees_near': [-300, 6, -232, -1.3, 1.38, 32], 'trees_mid': [-250, 4, -300, -1.9, 1.25, 90], 'palms_near': [-552, 3, -262, 1.3, 1.42, 26],
}
def views():
    if len(args) < 2 or args[1] == 'all': return list(PRESETS.items())
    if args[1] == 'review': return list(REVIEW.items())
    out = []
    for v in re.split('[;,]' if ':' not in args[1] else ';', args[1]):
        if ':' in v: p, q = v.split(':'); out.append(('custom_' + re.sub(r'[^\d,-]', '', p), [*map(float, p.split(',')), *map(float, q.split(','))]))
        else: out.append((v, PRESETS[v]))
    return out
async def main():
    os.makedirs(OUT, exist_ok=True); errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': W, 'height': H})
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        pg.on('console', lambda m: errs.append(m.text[:300]) if m.type == 'error' and '404' not in m.text and 'favicon' not in m.text else None)
        await pg.goto(URL)
        await pg.wait_for_function('!!(window.__land && window.__land.V && window.__land.V.scene)', timeout=WAIT * 1000 + 120000)
        await pg.wait_for_timeout(int(float(opt.get('settle', 8)) * 1000))
        if 'ui' not in opt: await pg.evaluate("document.body.querySelectorAll('*').forEach(e=>{ if(e.tagName!=='CANVAS' && !e.querySelector('canvas')) e.style.visibility='hidden'; })")
        for name, (x, y, z, a, bb, r) in views():
            await pg.evaluate(f"(()=>{{const c=window.__land.V.cam; c.target.set({x},{y},{z}); c.alpha={a}; c.beta={bb}; c.radius={r};}})()")
            await pg.evaluate(f"new Promise(r=>{{const s=window.__land.V.scene; let n=0; const o=s.onAfterRenderObservable.add(()=>{{ if(++n>={int(opt.get('frames',3))}){{s.onAfterRenderObservable.remove(o); r();}} }});}})")
            await pg.screenshot(path=os.path.join(OUT, name + '.png'), timeout=240000); print('shot', name, flush=True)
        if 'perf' in opt:
            st = await pg.evaluate("""(async(secs)=>{const s=window.__land.V.scene, gl=s.getEngine()._gl; let calls=0; const un=['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'].map(k=>{const f=gl[k]; if(!f) return ()=>{}; gl[k]=function(){calls++; return f.apply(this,arguments)}; return ()=>{gl[k]=f}});
              const t=[]; let last=performance.now(); const o=s.onAfterRenderObservable.add(()=>{const n=performance.now(); t.push(n-last); last=n;}); await new Promise(r=>setTimeout(r,secs*1000)); s.onAfterRenderObservable.remove(o); un.forEach(f=>f());
              const act=s.getActiveMeshes().data.slice(0,s.getActiveMeshes().length); let tris=0; for(const m of act) tris+=(m.getTotalIndices()/3)*(m.hasThinInstances?m.thinInstanceCount:1);
              t.sort((a,b)=>a-b); return {frames:t.length, medianMs:Math.round(t[t.length>>1]), drawCallsPerFrame:t.length?Math.round(calls/t.length):null, activeMeshes:act.length, triangles:Math.round(tris), materials:s.materials.length, textures:s.textures.length};})(""" + str(float(opt.get('perfs', 20))) + ")")
            json.dump(st, open(os.path.join(OUT, 'stats.json'), 'w'), indent=1); print('stats', json.dumps(st))
        await b.close()
    print('errors', json.dumps(errs[:20]))
asyncio.run(main())
