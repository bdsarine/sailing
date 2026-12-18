import asyncio, sys, time
from playwright.async_api import async_playwright
Q = sys.argv[1]; LIM = int(sys.argv[2]) if len(sys.argv) > 2 else 240
INIT = """(() => { let last = performance.now(), frames = 0, long = []; const tick = () => { const n = performance.now(); frames++; if (n - last > 1200) long.push([Math.round(n/1000), Math.round(n - last)]); last = n; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  window.__tl = () => ({ f: frames, long: long.slice(-6), g: !!window.__game, procP: window.__game ? window.__game.P.proc.length : -1, meshes: window.__game ? window.__game.scene.meshes.length : 0, mats: window.__game ? window.__game.scene.materials.length : 0 }); })();"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 960, 'height': 540}); await pg.add_init_script(INIT)
        reqs = []; pg.on('requestfinished', lambda r: reqs.append((round(time.time() - t0), r.url.split('/')[-1][:50])))
        pg.on('response', lambda r: print('404', r.url) if r.status >= 400 else None)
        t0 = time.time(); await pg.goto(f'http://localhost:4180/?webgl&{Q}#battle'); print('goto done', round(time.time()-t0), flush=True)
        while time.time() - t0 < LIM:
            await pg.wait_for_timeout(8000)
            c = await pg.evaluate("document.getElementById('load').className"); s = await pg.evaluate("window.__tl()")
            print(round(time.time() - t0), c, s, [r for r in reqs if 'glb' in r[1] or 'png' in r[1] or 'jpg' in r[1]][-3:], flush=True)
            if 'gone' in c: break
        await b.close()
asyncio.run(main())
