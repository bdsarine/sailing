import asyncio
from playwright.async_api import async_playwright
ERR = "(()=>{const g=__game,P=g.P,E=g.E,w=a=>Math.atan2(Math.sin(a),Math.cos(a)); return +w(Math.atan2(-(E.z-P.z),-(E.x-P.x))-g.cam.alpha).toFixed(2)})()"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 960, 'height': 540}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto('http://localhost:5173/?webgl&brig#battle')
        for i in range(60):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        # 1: one enemy, camera turned away: it should swing round
        await pg.evaluate("(()=>{const g=__game; g.setView(3); g.SHIPS.forEach(s=>{if(s.team!==g.P.team&&s!==g.E){s.x=g.P.x+3000;s.z=g.P.z+3000;}}); g.cam.alpha+=Math.PI;})()")
        for k in range(5): print('track', await pg.evaluate(ERR)); await pg.wait_for_timeout(3000)
        # 2: enemies close on both sides: camera must stay put
        await pg.evaluate("""(()=>{const g=__game,P=g.P,f=g.SHIPS.filter(s=>s.team!==P.team&&!s.gone); const r=a=>({x:P.x+Math.sin(P.hdg+a)*200,z:P.z+Math.cos(P.hdg+a)*200});
          Object.assign(f[0], r(Math.PI/2)); if (f[1]) Object.assign(f[1], r(-Math.PI/2)); g.setTarget? 0:0; g.cam.alpha+=Math.PI;})()""")
        a0 = await pg.evaluate("__game.cam.alpha"); await pg.wait_for_timeout(8000); a1 = await pg.evaluate("__game.cam.alpha")
        print('both sides: alpha moved', round(abs(a1 - a0), 3), 'enemies', await pg.evaluate("__game.SHIPS.filter(s=>s.team!==__game.P.team&&!s.gone).length"))
        print(errs); await b.close()
asyncio.run(main())
