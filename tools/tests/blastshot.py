import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto('http://localhost:5173/?webgl&brig&day#battle')
        for i in range(60):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        await pg.evaluate("""(()=>{const g=__game,B=g.B,E=g.E; g.setView(3); const fc=new B.UniversalCamera('bc',new B.Vector3(0,0,0),g.scene); fc.fov=.7; fc.minZ=.3; fc.maxZ=8000; g.scene.activeCamera=fc;
          document.querySelectorAll('#hud,#panel,.hud,#gunpanel,#compass').forEach(e=>e.style.visibility='hidden');
          g.scene.onBeforeRenderObservable.add(()=>{const sx=Math.sin(E.hdg),sz=Math.cos(E.hdg); fc.position=new B.Vector3(E.x+sz*60+sx*15, 12, E.z-sx*60+sz*15); fc.setTarget(new B.Vector3(E.x, 5, E.z)); });
          E.hull = 35; g.ammoBlast(E);})()""")
        for k, w in enumerate([1500, 6000, 15000]):
            await pg.wait_for_timeout(w); await pg.screenshot(path=f'/home/claude/mow/shots/blast_{k}.png')
        print(errs, await pg.evaluate("({hull:__game.E.hull, booms:__game.E.booms})")); await b.close()
asyncio.run(main())
