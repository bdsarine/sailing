import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        for q in ('mow', 'brig'):
            pg = await b.new_page(viewport={'width': 640, 'height': 360}); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
            await pg.goto(f'http://localhost:5173/?webgl&{q}#battle')
            for i in range(60):
                await pg.wait_for_timeout(2000)
                if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
            r = await pg.evaluate("""(()=>{const g=__game, P=g.P, out=[];
              for (let k=0;k<3;k++){ P.load=[1,1]; P.pending.length=0; g.fire(P,1); const ts=P.pending.map(p=>p.at).sort((a,b)=>a-b), t0=ts[0];
                out.push({n:ts.length, dud:P.pending.filter(p=>p.dud).length, span:+(ts[ts.length-1]-t0).toFixed(2), times:ts.map(x=>+(x-t0).toFixed(1)).join(' ')}); P.pending.length=0; }
              return {reload:P.C.reload||15, out}})()""")
            print(q, r['reload'], *r['out'], sep='\n  '); print(errs); await pg.close()
        await b.close()
asyncio.run(main())
