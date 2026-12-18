import asyncio, sys, time
from playwright.async_api import async_playwright
Q = sys.argv[1]
INIT = """
(() => { const S = window.__gls = { n: {}, t: {} }; const now = () => performance.now();
  for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) for (const f of ['linkProgram','compileShader','getProgramParameter','getShaderParameter','readPixels','texImage2D','texSubImage2D','bufferData','drawElements','drawArrays','drawElementsInstanced','generateMipmap','getError','finish','clientWaitSync']) {
    const o = C.prototype[f]; if (!o) continue;
    C.prototype[f] = function(...a) { const t0 = now(); const r = o.apply(this, a); const d = now() - t0; S.n[f] = (S.n[f] || 0) + 1; S.t[f] = (S.t[f] || 0) + d; return r; }; }
  let last = now(), frames = 0, long = []; const tick = () => { const n = now(); frames++; if (n - last > 1500) long.push([Math.round(n/1000), Math.round(n - last)]); last = n; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  S.frames = () => frames; S.long = long;
})();
"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 960, 'height': 540}); await pg.add_init_script(INIT)
        t0 = time.time(); await pg.goto(f'http://localhost:5173/?webgl&{Q}#battle')
        for i in range(300):
            await pg.wait_for_timeout(2000)
            if 'gone' in await pg.evaluate("document.getElementById('load').className"): break
        print(Q, 'loaded', round(time.time() - t0), 's')
        r = await pg.evaluate("(()=>{const S=__gls; return {frames:S.frames(), long:S.long.slice(0,40), t:Object.fromEntries(Object.entries(S.t).map(([k,v])=>[k,Math.round(v)])), n:S.n}})()")
        print(r); await b.close()
asyncio.run(main())
