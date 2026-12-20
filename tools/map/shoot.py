#!/usr/bin/env python3
"""Headless looks at the raid map with Playwright + the installed Chrome (software rendering), same views and options
as shoot.cjs (which needs Electron):  python3 tools/map/shoot.py OUT_DIR [VIEWS] [--url=..] [--wait=60] [--perf]
VIEWS: comma list of preset names (default all) or 'x,y,z:alpha,beta,radius' custom views separated by ';'."""
import asyncio, json, os, re, sys
from playwright.async_api import async_playwright
argv = sys.argv[1:]; args = [a for a in argv if not a.startswith('--')]
opt = dict((a[2:].split('=', 1) + ['1'])[:2] for a in argv if a.startswith('--'))
OUT = os.path.abspath(args[0] if args else 'shots'); W, H = int(opt.get('w', 1280)), int(opt.get('h', 720))
WAIT = float(opt.get('wait', 60)); URL = opt.get('url', 'http://127.0.0.1:5199/?webgl&nossao#land')
PRESETS = {
  'overview': [-150, 10, -150, -1.9, .95, 560], 'town': [0, 8, -10, -1.75, 1.0, 150], 'waterfront': [5, 3, -55, -1.5, 1.22, 70],
  'street': [17, 2.5, -10, -1.57, 1.33, 40], 'church': [0, 8, -30, -1.2, 1.2, 55], 'fort': [-108, 6, -84, -2.4, 1.05, 70],
  'castle': [-256, 10, -376, -2.2, 1.0, 110], 'headland': [-300, 10, -420, -2.6, 1.25, 230], 'cliffs_w': [-660, 8, -300, -2.0, 1.25, 160],
  'cove': [-552, 2, -278, -1.9, 1.15, 90], 'bridge': [17.6, 4, 131, -.3, .9, 60], 'trailbridge': [-116, 3, -2, -1.2, 1.15, 45],
  'beach': [-160, 1, -150, -2.7, 1.3, 55], 'crag': [-400, 20, 60, -.4, 1.15, 90],
  'ground': [-300, 1, -200, -2.2, 1.35, 22], 'scrub': [-260, 4, -60, -1.6, 1.25, 35],
}
def views():
    if len(args) < 2 or args[1] == 'all': return list(PRESETS.items())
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
