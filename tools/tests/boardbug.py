from chrome import launch
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await launch(p)
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('console', lambda m: errs.append(m.text[:200]) if m.type == 'error' and '404' not in m.text else None)
        await pg.goto('http://localhost:5173/?webgl&brig#boarding')
        for i in range(60):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        for i in range(30):
            await pg.wait_for_timeout(2000)
            ph = await pg.evaluate("__game.board && __game.board.phase")
            if ph == 'fight': break
        print('phase', ph)
        initial = await pg.evaluate("__game.board.sel")
        await pg.click('#zone3', force=True); print('sel after clicking Our deck:', await pg.evaluate("__game.board.sel"))
        assert await pg.evaluate("__game.board.sel") == initial
        await pg.click('#zone2', force=True); print('sel after quarterdeck:', await pg.evaluate("__game.board.sel"))
        assert await pg.evaluate("__game.board.sel") == 2
        await pg.keyboard.press("Space")
        assert await pg.evaluate("__game.board.waves") == 1
        print('errors:', errs[:5]); await b.close()
asyncio.run(main())
