import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.on('pageerror', lambda e: errs.append('PE ' + str(e)[:400])); pg.on('console', lambda m: errs.append(m.type + ' ' + m.text[:300]) if m.type in ('error','warning') else None)
        pg.on('response', lambda r: errs.append(f'{r.status} {r.url[-60:]}') if r.status >= 400 else None)
        await pg.goto('http://localhost:4180/?webgl&storm#battle'); await pg.wait_for_timeout(90000)
        print(await pg.evaluate("document.getElementById('load') && document.getElementById('load').className"))
        await pg.screenshot(path='/home/claude/mow/shots/art.png'); print('\n'.join(errs[:12])); await b.close()
asyncio.run(main())
