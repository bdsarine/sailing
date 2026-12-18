"""Reviewer close-ups. python3 rv.py TAG QUERY SHIP WAIT PLAN  (PLAN = comma list of steps)"""
import asyncio, sys, os, json
from playwright.async_api import async_playwright
tag, Q, SHIP, WAIT, PLAN = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5].split(',')
OUT = os.environ.get('OUT', '/home/claude/mow/review')
# name: (bearing rel. to ship bow deg, +90 = starboard; 'sun' adds sunlit side choice), dist, cam h, target h, target fwd offset
CAMS = {'far': (90, 140, 6, 14, 0), 'mid': (90, 65, 5, 10, 0), 'wl': (90, 24, 1.8, 2.5, 4), 'wlb': (90, 22, 2, 3, 13),
  'bowc': (25, 32, 5, 5, 16), 'sternc': (160, 30, 7, 8, -16), 'q': (130, 90, 10, 14, 0), 'head': (0, 70, 8, 14, 0),
  'aft': (180, 80, 8, 14, 0), 'rigc': (75, 45, 14, 22, 0), 'gunc': (90, 14, 4, 3.5, -2), 'smoke': (60, 110, 10, 8, 0)}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:400]))
        pg.on('console', lambda m: errs.append('console: ' + m.text[:300]) if m.type == 'error' else None)
        hashp = '#boarding' if 'board' in PLAN[0] else '#battle'
        await pg.goto(f'http://localhost:5173/?webgl&{Q}{hashp}', timeout=180000); await pg.wait_for_timeout(WAIT * 1000)
        await pg.evaluate("""(()=>{const g=window.__game, B=g.B; window.__ship='%s';
          const fc = new B.UniversalCamera('rvcam', new B.Vector3(0,0,0), g.scene); fc.fov = .7; fc.minZ = .2; fc.maxZ = 8000; window.__fc = fc;
          g.world.then(w => { window.__sun = w.sunDir; });
          window.__ft = []; g.scene.onAfterRenderObservable.add(()=>window.__ft.push(g.engine.getDeltaTime()));
          g.scene.onBeforeRenderObservable.add(() => { if (!window.__o || !window.__sun) return; const [brg, dist, hgt, th, fw] = window.__o, r = g[window.__ship].root;
            const f = r.getDirection(new B.Vector3(0,0,1)); f.y = 0; f.normalize(); const st = new B.Vector3(f.z, 0, -f.x);
            const sd = window.__sun; const sunSide = Math.sign((st.x*(-sd.x) + st.z*(-sd.z)) || 1) * (window.__flip||1);
            const a = brg * Math.PI/180; const dir = f.scale(Math.cos(a)).add(st.scale(Math.sin(a) * sunSide));
            const c = r.position.add(f.scale(fw)); fc.position = new B.Vector3(c.x + dir.x*dist, c.y + hgt, c.z + dir.z*dist); fc.setTarget(new B.Vector3(c.x, c.y + th, c.z)); });
          window.__info = () => { const s = g[window.__ship], r = s.root, f = r.getDirection(new B.Vector3(0,0,1)), st = new B.Vector3(f.z,0,-f.x), sd = window.__sun;
            return {sunSide: Math.sign(st.x*(-sd.x)+st.z*(-sd.z)), sun: [sd.x,sd.y,sd.z], sail: s.sail, spd: s.spd, hdg: s.hdg, kind: s.C.kind, guns: s.guns.length, gs: s.guns.slice(0,2).map(q=>Object.keys(q).join(' ')+' side '+q.side)}; };
          document.querySelectorAll('#hud, #panel, .hud, #gunpanel, #compass').forEach(e => e.style.visibility = 'hidden'); })()""" % SHIP)
        try: print('info', json.dumps(await pg.evaluate("(async()=>{await new Promise(r=>setTimeout(r,1500)); return __info()})()")))
        except Exception as e: print('info fail', str(e)[:300])
        for st in PLAN:
            if st.startswith('sail'):
                await pg.evaluate(f"window.__game.{SHIP}.sail = {int(st[4:])}"); await pg.wait_for_timeout(9000); continue
            if st == 'flip': await pg.evaluate("window.__flip = -1"); continue
            if st.startswith('fire'):  # fireS / fireP: fire the side facing the camera (S=+1)
                r = await pg.evaluate(f"(()=>{{const g=window.__game; g.{SHIP}.load=[1,1]; return g.fire(g.{SHIP}, {st[4:] or 1});}})()"); print('fire', r); continue
            if st.startswith('wait'): await pg.wait_for_timeout(int(st[4:]) * 1000); continue
            if st.startswith('view'):
                v = int(st[4:]); await pg.evaluate(f"(()=>{{window.__o=null; window.__game.setView({v}); document.querySelectorAll('#hud, #panel, .hud, #gunpanel, #compass').forEach(e => e.style.visibility = '');}})()")
                await pg.wait_for_timeout(5000); await pg.screenshot(path=f'{OUT}/{tag}_view{v}.png'); continue
            if st == 'noshadow':
                await pg.evaluate("window.__game.%s.root.getChildMeshes(false).forEach(m=>{ if (/hull|wale|black/.test(m.name+(m.material&&m.material.name))) m.receiveShadows=false; })" % SHIP); continue
            if st == 'pick':
                r = await pg.evaluate('''(()=>{const g=window.__game, sc=g.scene, out=[]; for (const [x,y] of [[300,520],[700,560],[800,400],[300,400],[1000,450],[600,250]]) {
                  const pr = sc.pick(x, y, m=>m.isEnabled() && m.isVisible); if (!pr.hit) { out.push([x,y,'miss']); continue; } const uv = pr.getTextureCoordinates(), p = pr.pickedPoint, l = g.B.Vector3.TransformCoordinates(p, g.%s.root.getWorldMatrix().clone().invert());
                  out.push([x,y,pr.pickedMesh.name, pr.pickedMesh.material&&pr.pickedMesh.material.name, uv&&[+uv.x.toFixed(3),+uv.y.toFixed(3)], [+l.x.toFixed(2),+l.y.toFixed(2),+l.z.toFixed(2)]]); } return out;})()''' % SHIP)
                for row in r: print('pick', row)
                continue
            if st == 'board':
                await pg.evaluate("(()=>{window.__o=null; document.querySelectorAll('#hud, #panel, .hud, #gunpanel, #compass').forEach(e => e.style.visibility = '');})()")
                await pg.wait_for_timeout(3000); await pg.screenshot(path=f'{OUT}/{tag}_board.png'); continue
            if st.startswith('shot'):
                await pg.wait_for_timeout(int(st[4:] or 1) * 1000); await pg.screenshot(path=f'{OUT}/{tag}_{st}.png'); continue
            await pg.evaluate(f"(()=>{{window.__game.scene.activeCamera = window.__fc; window.__o = {list(CAMS[st.rstrip("0123456789")])};}})()"); await pg.wait_for_timeout(2600)
            await pg.screenshot(path=f'{OUT}/{tag}_{st}.png')
        ft = await pg.evaluate("(()=>{const a=[...window.__ft].sort((x,y)=>x-y);return {n:a.length, med:a[a.length>>1], p90:a[Math.floor(a.length*.9)], max:a[a.length-1]}})()")
        print('ft', json.dumps(ft)); print(tag, 'errors:', errs[:8]); await b.close()
asyncio.run(main())
