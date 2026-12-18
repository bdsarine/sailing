import asyncio, sys
from playwright.async_api import async_playwright
TAG = sys.argv[1]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto('http://localhost:5173/?webgl&mow&day#battle')
        for i in range(60):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        await pg.evaluate("""(()=>{const g=__game,P=g.P; const c={x:P.x+18*Math.cos(P.hdg), z:P.z-18*Math.sin(P.hdg)}; let a=Math.atan2(P.x-c.x,P.z-c.z);
          window.__turn = g.scene.onBeforeRenderObservable.add(()=>{ a -= 1/18; P.x=c.x+18*Math.sin(a); P.z=c.z+18*Math.cos(a); P.hdg=a-Math.PI/2; P.spd=1.6; });})()""")
        await pg.wait_for_timeout(70000)
        await pg.evaluate("__game.scene.onBeforeRenderObservable.remove(window.__turn)")
        await pg.evaluate("""(()=>{const g=__game,B=g.B; g.setView(3); const fc=new B.UniversalCamera('wc',new B.Vector3(0,0,0),g.scene); fc.fov=.9; fc.minZ=.3; fc.maxZ=8000; g.scene.activeCamera=fc;
          document.querySelectorAll('#hud,#panel,.hud,#gunpanel,#compass').forEach(e=>e.style.visibility='hidden');
          g.scene.onBeforeRenderObservable.add(()=>{const P=g.P; fc.position=new B.Vector3(P.x+6, 120, P.z-6); fc.setTarget(new B.Vector3(P.x, 0, P.z)); });})()""")
        await pg.wait_for_timeout(4000); await pg.screenshot(path=f'/home/claude/mow/shots/{TAG}_top.png')
        print(TAG, 'spd', await pg.evaluate("__game.P.spd.toFixed(1)"), errs); await b.close()
asyncio.run(main())
