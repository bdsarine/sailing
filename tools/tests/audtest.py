import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'])
        pg = await b.new_page(viewport={'width': 960, 'height': 540}); reqs = []
        pg.on('request', lambda r: reqs.append(r.url.split('/')[-1]) if 'sounds/' in r.url else None)
        pg.on('response', lambda r: reqs.append(f'{r.status} {r.url}') if r.status >= 400 else None)
        await pg.goto('http://localhost:5173/?webgl&mow#battle')
        for i in range(60):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        await pg.keyboard.press('ArrowLeft'); await pg.wait_for_timeout(6000)
        print(reqs); await b.close()
asyncio.run(main())
