import asyncio, statistics
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300])); pg.on('console', lambda m: errs.append(m.text[:300]) if m.type == 'error' and '404' not in m.text else None)
        await pg.goto('http://localhost:5173/?webgl&mow&storm#battle')
        for i in range(60):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        await pg.evaluate("(async()=>{__game.setStorm(true,true); (await __game.rain)._test.force(1); __game.setView(1);})()")
        await pg.wait_for_timeout(8000)
        for on in (1, 0, 1):
            await pg.evaluate(f"(async()=>{{(await __game.rain)._test.seaRain({on})}})()"); await pg.wait_for_timeout(3000)
            ts = await pg.evaluate("new Promise(r=>{const a=[];let l=performance.now();(function f(){const n=performance.now();a.push(n-l);l=n;a.length<12?requestAnimationFrame(f):r(a.slice(2))})()})")
            print('rings', on, round(statistics.median(ts)))
        await pg.screenshot(path='/home/claude/mow/shots/rings.png'); print(errs[:5]); await b.close()
asyncio.run(main())
