import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'])
        pg = await b.new_page(viewport={'width': 960, 'height': 540}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300])); pg.on('console', lambda m: errs.append(m.text[:200]) if m.type == 'error' else None)
        await pg.goto('http://localhost:5173/?webgl&mow#battle')
        for i in range(60):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        await pg.keyboard.press('ArrowLeft')   # first interaction starts audio
        await pg.wait_for_timeout(4000)
        print('sea playing:', await pg.evaluate("[...document.querySelectorAll('audio')].length + ' ' + (performance.getEntriesByType('resource').filter(r=>/sea_ambience|explosion_distant/.test(r.name)).map(r=>r.name.split('/').pop()).join(','))"))
        # put the enemy alongside at 70 m on our starboard beam and fire broadsides into her
        for k in range(6):
            await pg.evaluate("""(()=>{const g=__game,P=g.P,E=g.E; E.x=P.x+Math.cos(P.hdg)*70; E.z=P.z-Math.sin(P.hdg)*70; E.hdg=P.hdg; E.hull=Math.max(E.hull,60); P.load=[1,1];
               const side = ((E.x-P.x)*Math.cos(P.hdg)-(E.z-P.z)*Math.sin(P.hdg))>0?1:-1; P.elev=0; g.fire(P, side);})()""")
            await pg.wait_for_timeout(15000)
            print(k, await pg.evaluate("(()=>{const E=__game.E; return {hull:Math.round(E.hull), booms:E.booms, max:E.boomMax, run:+(E.hitRun||0).toFixed(1)}})()"))
        await pg.screenshot(path='/home/claude/mow/shots/boom.png'); print(errs[:5]); await b.close()
asyncio.run(main())
