import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 960, 'height': 540}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto('http://localhost:5173/?webgl&mow#battle')
        for i in range(60):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        for v in (3, 2, 0):
            await pg.evaluate(f"(()=>{{const g=__game; g.setView({v}); g.cam.beta=2.6; g.cam.radius=60;}})()")
            await pg.wait_for_timeout(4000)
            r = await pg.evaluate("(()=>{const c=__game.cam; return {view:%d, beta:+c.beta.toFixed(2), camY:+c.position.y.toFixed(1), active:__game.scene.activeCamera.name}})()" % v)
            print(r)
        await pg.screenshot(path='/home/claude/mow/shots/camtest.png'); print(errs); await b.close()
asyncio.run(main())
