import asyncio, sys
from playwright.async_api import async_playwright
TAG = sys.argv[1]; Q = sys.argv[2] if len(sys.argv) > 2 else 'brig&day'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto(f'http://localhost:5173/?webgl&{Q}#battle')
        for i in range(60):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        await pg.wait_for_timeout(20000)
        await pg.evaluate("""(()=>{const g=__game,B=g.B; g.setView(3); const fc=new B.UniversalCamera('wc',new B.Vector3(0,0,0),g.scene); fc.fov=.8; fc.minZ=.3; fc.maxZ=8000; g.scene.activeCamera=fc;
          document.querySelectorAll('#hud,#panel,.hud,#gunpanel,#compass').forEach(e=>e.style.visibility='hidden');
          g.scene.onBeforeRenderObservable.add(()=>{const P=g.P,sx=Math.sin(P.hdg),sz=Math.cos(P.hdg), o=window.__wo||[ -45, 14, .35];
            const back=o[0], up=o[1], side=o[2]; fc.position=new B.Vector3(P.x+sx*back+sz*back*side, 0+up, P.z+sz*back-sx*back*side); fc.setTarget(new B.Vector3(P.x - sx*30, 0, P.z - sz*30)); });})()""")
        for name, o in [('astern', [-45, 14, .35]), ('high', [-70, 40, .2])]:
            await pg.evaluate(f"window.__wo={o}"); await pg.wait_for_timeout(3000)
            await pg.screenshot(path=f'/home/claude/mow/shots/{TAG}_{name}.png')
        print(TAG, 'spd', await pg.evaluate("__game.P.spd.toFixed(1)"), errs); await b.close()
asyncio.run(main())
