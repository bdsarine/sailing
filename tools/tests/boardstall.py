import asyncio, sys, json
from playwright.async_api import async_playwright
Q = sys.argv[1] if len(sys.argv) > 1 else 'mow'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 640, 'height': 360}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto(f'http://localhost:5173/?webgl&{Q}#battle')
        for i in range(80):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        r = await pg.evaluate("""(()=>{const g=__game,P=g.P,E=g.E; E.x=P.x+Math.cos(P.hdg)*28; E.z=P.z-Math.sin(P.hdg)*28; E.hdg=P.hdg; E.vel.copyFrom(P.vel);
          g.startBoard(true); const log=[]; const log0=document.getElementById('log');
          const C=(team,zi,st='fight')=>g.board?g.board.men.filter(m=>m.team===team&&m.zone===zi&&m.st===st).length:-1;
          for(let s=0;s<150;s++){ g.sim(1); const b=g.board; if(!b){ log.push(s+': board over/null'); break; }
            if(s%5===0) log.push(s+': '+b.phase+' z0 '+C(0,0)+'v'+C(1,0)+' z1 '+C(0,1)+'v'+C(1,1)+' z2 '+C(0,2)+'v'+C(1,2)+' deck '+C(0,3)+'v'+C(1,3)+' cross '+C(1,3,'cross')+' waves '+b.waves+' reserve '+(b.men.filter(m=>m.team===0&&m.st==='reserve').length)); }
          return {log, msgs: log0 ? log0.textContent.slice(-600) : ''};})()""")
        print('\n'.join(r['log'])); print('MSGS:', r['msgs']); print(errs[:4]); await b.close()
asyncio.run(main())
