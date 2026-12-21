from chrome import launch
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await launch(p)
        pg = await b.new_page(viewport={'width': 800, 'height': 450}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300])); pg.on('console', lambda m: errs.append(m.text[:300]) if m.type in ('error','warning') and ('WGSL' in m.text or 'shader' in m.text.lower() or 'error' in m.type) else None)
        await pg.goto('http://localhost:5173/?brig#battle')
        for i in range(120):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        print('loaded', i*2, 's; engine', await pg.evaluate("__game.engine.isWebGPU ? 'webgpu' : 'webgl'")); await pg.wait_for_timeout(10000)
        print('Actual adapter', await pg.evaluate('__game.engine.getInfo()'))
        assert await pg.evaluate('__game.engine.isWebGPU'), 'WebGPU unavailable, fell back to WebGL'
        print([e for e in errs if '404' not in e][:6]); await b.close()
asyncio.run(main())
