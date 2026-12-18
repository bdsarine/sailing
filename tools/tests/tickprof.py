import asyncio, sys, json
from playwright.async_api import async_playwright
Q = sys.argv[1] if len(sys.argv) > 1 else 'mow&fleet'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'])
        pg = await b.new_page(viewport={'width': 960, 'height': 540})
        await pg.goto(f'http://localhost:5173/?webgl&{Q}#battle')
        for i in range(80):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        await pg.wait_for_timeout(5000)
        r = await pg.evaluate("""(()=>{const g=__game; g.sim(5); window.__tprof={}; gc && gc(); const m0=performance.memory.usedJSHeapSize, t0=performance.now(); const N=400; for(let i=0;i<N;i++) g.sim(.05);
          const dt=performance.now()-t0, m1=performance.memory.usedJSHeapSize; const P_=window.__tprof; window.__tprof=null;
          const out={ms_per_tick:+(dt/N).toFixed(2), heap_MB_per_s_of_play: +((m1-m0)/1e6/(N*.05)).toFixed(2), ships:g.SHIPS.filter(s=>!s.gone&&!s.benched).length};
          for (const k in P_) out[k]=+(P_[k]/N).toFixed(3); return out;})()""")
        print(Q, json.dumps(r))
        # render-side CPU work (particles, mesh selection) via Babylon instrumentation over real frames
        r2 = await pg.evaluate("""new Promise(res=>{const g=__game,B=g.B; const ins=new B.SceneInstrumentation(g.scene); ins.captureActiveMeshesEvaluationTime=true; ins.captureParticlesRenderTime=true; ins.captureRenderTime=true; ins.captureFrameTime=true;
          let n=0; const o=g.scene.onAfterRenderObservable.add(()=>{ if(++n>=12){ g.scene.onAfterRenderObservable.remove(o);
            res({activeMeshesEval:+ins.activeMeshesEvaluationTimeCounter.average.toFixed(2), particles:+ins.particlesRenderTimeCounter.average.toFixed(2), drawCalls:ins.drawCallsCounter.current, activeMeshes:g.scene.getActiveMeshes().length, particlesAlive:g.scene.particleSystems.reduce((a,p)=>a+p.particles.length,0), systems:g.scene.particleSystems.length});}});})""")
        print(json.dumps(r2)); await b.close()
asyncio.run(main())
