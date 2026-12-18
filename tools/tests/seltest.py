import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720})
        await pg.goto('http://localhost:5173/?webgl&brig#battle')
        for i in range(60):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        await pg.mouse.move(5, 60); await pg.mouse.down(); await pg.mouse.move(700, 690, steps=12); await pg.mouse.up()
        print('selected text:', repr(await pg.evaluate("getSelection().toString().slice(0,80)")))
        await pg.keyboard.press('Meta+a'); await pg.keyboard.press('Control+a')
        print('after select-all:', repr(await pg.evaluate("getSelection().toString().slice(0,80)"))); await b.close()
asyncio.run(main())
