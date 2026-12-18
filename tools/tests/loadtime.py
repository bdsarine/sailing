import asyncio, sys, time
from playwright.async_api import async_playwright
Q = sys.argv[1] if len(sys.argv) > 1 else 'mow'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        pg.on('console', lambda m: errs.append(m.type + ': ' + m.text[:200]) if m.type in ('error', 'warning') else None)
        pg.on('response', lambda r: errs.append('404 ' + r.url) if r.status == 404 else None)
        t0 = time.time(); await pg.goto(f'http://localhost:5173/?webgl&{Q}#battle')
        for i in range(120):
            await pg.wait_for_timeout(2000)
            vis = await pg.evaluate("document.getElementById('load').className")
            if i % 5 == 0: print(round(time.time()-t0), vis, flush=True)
            if 'gone' in vis: break
        print('loaded after', round(time.time() - t0), 's'); print(errs[:8]); await b.close()
asyncio.run(main())
