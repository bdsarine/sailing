import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720})
        await pg.goto('http://localhost:5173/?webgl&mow&day#battle')
        for i in range(60):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        await pg.wait_for_timeout(20000)
        await pg.evaluate("""(()=>{const g=__game,B=g.B; g.setView(3); const fc=new B.UniversalCamera('wc',new B.Vector3(0,0,0),g.scene); fc.fov=.8; fc.minZ=.3; fc.maxZ=8000; g.scene.activeCamera=fc;
          document.querySelectorAll('#hud,#panel,.hud,#gunpanel,#compass').forEach(e=>e.style.visibility='hidden');
          g.scene.onBeforeRenderObservable.add(()=>{const P=g.P,sx=Math.sin(P.hdg),sz=Math.cos(P.hdg), back=-45, up=14, side=.35;
            fc.position=new B.Vector3(P.x+sx*back+sz*back*side, up, P.z+sz*back-sx*back*side); fc.setTarget(new B.Vector3(P.x - sx*30, 0, P.z - sz*30)); });})()""")
        await pg.wait_for_timeout(2500); await pg.screenshot(path='/home/claude/mow/shots/wd_all.png')
        await pg.evaluate("__game.scene.meshes.filter(m=>m.name==='wake').forEach(m=>m.setEnabled(false))")
        await pg.wait_for_timeout(2500); await pg.screenshot(path='/home/claude/mow/shots/wd_noribbon.png')
        await pg.evaluate("__game.scene.particleSystems.forEach(ps=>{ if(/wake$/.test(ps.name)) ps.layerMask=0 })")
        await pg.wait_for_timeout(2500); await pg.screenshot(path='/home/claude/mow/shots/wd_noparticles.png')
        await b.close()
asyncio.run(main())
