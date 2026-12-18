import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720})
        await pg.goto('http://localhost:5173/?webgl&brig&day#battle')
        for i in range(60):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        await pg.evaluate("""(()=>{const g=__game,B=g.B,E=g.E; g.setView(3); const fc=new B.UniversalCamera('bc',new B.Vector3(0,0,0),g.scene); fc.fov=.7; fc.minZ=.3; fc.maxZ=8000; g.scene.activeCamera=fc;
          g.scene.onBeforeRenderObservable.add(()=>{const sx=Math.sin(E.hdg),sz=Math.cos(E.hdg); fc.position=new B.Vector3(E.x+sz*60+sx*15, 12, E.z-sx*60+sz*15); fc.setTarget(new B.Vector3(E.x, 5, E.z)); });
          E.hull = 50; g.ammoBlast(E);})()""")
        await pg.wait_for_timeout(2500)
        print(await pg.evaluate("g=__game, g.scene.particleSystems.filter(ps=>ps.particles.length>0).map(ps=>ps.name+':'+ps.particles.length+':'+ps.particles.slice(0,3).map(p=>p.color.a.toFixed(2)+'/'+p.size.toFixed(1)).join(' '))"))
        for name in ['dust', 'smoke']:
            await pg.evaluate(f"__game.scene.particleSystems.forEach(ps=>ps.layerMask = ps.name==='{name}' ? 0 : 0x0FFFFFFF)")
            await pg.wait_for_timeout(1500); await pg.screenshot(path=f'/home/claude/mow/shots/dbg_no_{name}.png')
        await b.close()
asyncio.run(main())
