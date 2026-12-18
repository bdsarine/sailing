import asyncio, sys, json
from playwright.async_api import async_playwright
Q = sys.argv[1] if len(sys.argv) > 1 else 'mow'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 640, 'height': 360})
        await pg.goto(f'http://localhost:5173/?webgl&{Q}#battle')
        for i in range(80):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        r = await pg.evaluate("""(()=>{const g=__game, foes=g.SHIPS.filter(s=>s.team!==g.P.team&&!s.benched&&!s.gone); const st={}; foes.forEach(s=>st[s.Name||s.o.id]={vol:0,minD:1e9,beamS:0,inRange:0,loadedS:0});
          foes.forEach((s,i)=>{const a=g.P.hdg+(i-1)*.9; s.x=g.P.x+Math.sin(a)*350; s.z=g.P.z+Math.cos(a)*350; s.hdg=a+Math.PI;}); window.__aiWhy={}; const prev=foes.map(s=>[...s.load]); const W=a=>Math.atan2(Math.sin(a),Math.cos(a));
          for(let k=0;k<4000;k++){ g.sim(.05); foes.forEach((s,i)=>{ const o=st[s.Name||s.o.id]; for(let j=0;j<2;j++){ if(prev[i][j]>=1&&s.load[j]<1) o.vol++; prev[i][j]=s.load[j]; }
              const dx=g.P.x-s.x,dz=g.P.z-s.z,d=Math.hypot(dx,dz); o.minD=Math.min(o.minD,d); const rb=W(Math.atan2(dx,dz)-s.hdg)*57.3, err=Math.abs(Math.abs(rb)-90);
              if(err<16) o.beamS+=.05; if(d<200) o.inRange+=.05; if(err<16&&d<200) o.loadedS+=.05*(s.load[rb>0?1:0]>=1?1:0); }); }
          for (const k in st){ const o=st[k]; o.minD=Math.round(o.minD); o.beamS=+o.beamS.toFixed(0); o.inRange=+o.inRange.toFixed(0); o.loadedS=+o.loadedS.toFixed(0);} return {P_hull:Math.round(g.P.hull), st, why:window.__aiWhy, miss:window.__aiMiss};})()""")
        print(Q, '200 s of play:', json.dumps(r)); await b.close()
asyncio.run(main())
