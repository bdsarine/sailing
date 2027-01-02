#!/usr/bin/env python3
"""A battle under way, frame by frame on a clock of its own: what each frame asks of the processor and of the graphics card.

Every frame is a sixtieth of a second of battle however long it takes to draw, so two builds are given the same work. The time is the
main thread's own, and the counts are exact. Nothing is really drawn unless --draw is given: every command is given
but the drawing itself, so a machine without a card can measure what the script spends.

  npx vite build --mode benchmark --minify false --outDir tools/lab/browser-dist
  python3 tools/lab/naval.py --case fight --backend webgpu --out fight.json --profile fight.cpuprofile
"""
import argparse, functools, http.server, json, os, threading, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

BIG = 'ours=seventyfour.manofwar.frigate.seventyfour&foes=seventyfour.manofwar.frigate.frigate.brigantine.sloop'
CASES = {  # query, seconds of battle fought before the first frame, camera
    'pair': ('ours=sloop&foes=brigantine&day', 45, None),
    'fight': (BIG + '&day', 75, None),                       # ten ships, at the range they fight at
    'far': (BIG + '&day', 75, 900),                          # the same, all of it in view
    'dusk': (BIG + '&dusk', 75, None),
    'storm': (BIG + '&storm&night', 75, None),
}
DRY = '''(() => { const none = (P, L) => { if (P) for (const k of L) P.prototype[k] = function () {}; };
  for (const P of [self.GPURenderPassEncoder, self.GPURenderBundleEncoder]) none(P, ['draw', 'drawIndexed']); none(self.GPUComputePassEncoder, ['dispatchWorkgroups']);
  none(WebGL2RenderingContext, ['drawElements', 'drawElementsInstanced', 'drawArrays', 'drawArraysInstanced']); })()'''
PAGE = r"""(() => {
  const real = performance.now.bind(performance); let vt = null;
  performance.now = () => vt ?? real(); window.realNow = real;
  window.NP = {
    async begin(secs, radius) {
      const g = __game, e = g.engine; e.stopRenderLoop(); vt = real();
      g.resetSeed(); window.__autoP = true; await 0;
      for (let i = 0; i < secs * 30; i++) { vt += 1000 / 30; g.tick(1 / 30); }
      if (radius) { g.cam.upperRadiusLimit = null; g.cam.radius = radius; }
    },
    async frame() { const g = __game, e = g.engine; vt += 1000 / 60; const a = real(); e.beginFrame(); g.scene.render(); e.endFrame(); const ms = real() - a;
      if (e.isWebGPU) await e._device.queue.onSubmittedWorkDone(); else { const gl = e._gl; gl.finish(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }
      return ms; },
    async run(n) { const t = []; for (let i = 0; i < n; i++) { t.push(await this.frame()); if (i % 4 === 3) await new Promise(r => setTimeout(r)); } return t; },
    /** What is asked of the graphics interface in n frames, a frame. */
    async count(n) { const e = __game.engine, c = {}, add = (k, v = 1) => c[k] = (c[k] || 0) + v, undo = [];
      const wrap = (o, k, f) => { const was = o[k]; if (!was) return; o[k] = function (...a) { f.apply(this, a); return was.apply(this, a); }; undo.push(() => { delete o[k]; if (o[k] !== was) o[k] = was; }); };
      if (e.isWebGPU) { const d = e._device, q = d.queue;
        wrap(q, 'writeBuffer', (b, o, s, so, n) => { add('uploads'); add('uploadBytes', n ?? s.byteLength); });
        for (const k of ['createBindGroup', 'createBuffer', 'createTexture', 'createRenderPipeline', 'createCommandEncoder']) wrap(d, k, () => add(k));
        for (const P of [GPURenderPassEncoder.prototype, GPURenderBundleEncoder.prototype]) { const w = P === GPURenderPassEncoder.prototype ? 'pass.' : 'bundle.';
          wrap(P, 'drawIndexed', (n, i = 1) => { add('draws'); add('tris', n * i / 3); }); wrap(P, 'draw', (n, i = 1) => { add('draws'); add('tris', n * i / 3); });
          for (const k of ['setPipeline', 'setBindGroup', 'setVertexBuffer', 'setIndexBuffer', 'setStencilReference', 'setViewport']) wrap(P, k, () => add(w + k)); }
        wrap(GPUCommandEncoder.prototype, 'beginRenderPass', () => add('passes')); wrap(GPUCommandEncoder.prototype, 'beginComputePass', () => add('computePasses'));
      } else { const gl = e._gl; for (const k in gl) if (typeof gl[k] === 'function') { const u = /^(uniform|bufferData|bufferSub|texSub|texImage)/.test(k);
          wrap(gl, k, (...a) => { add('glCalls'); add(u ? k.replace(/[0-9].*$/, '') : k); if (/^draw(Elements|Arrays)/.test(k)) { const n = k.startsWith('drawE') ? a[1] : a[2], i = /Instanced/.test(k) ? a[k.startsWith('drawE') ? 4 : 3] : 1; add('draws'); add('tris', n * i / 3); }
            if (/^buffer(Sub)?Data$/.test(k)) add('uploadBytes', (k === 'bufferData' ? a[1] : a[2])?.byteLength || 0); }); } }
      await this.run(n); undo.forEach(f => f()); for (const k in c) c[k] = +(c[k] / n).toFixed(1); return c; },
    /** Draws and triangles of each picture the frame is made of. */
    passes() { const s = __game.scene, e = __game.engine, rows = {}; let cur = 'scene'; const u = [], d0 = () => e._drawCalls.current;
      const t = (name, on, off) => { let a = 0, b = 0; u.push([on, on.add(() => { b = realNow(); a = d0(); })]); u.push([off, off.add(() => { const r = rows[name] ??= { draws: 0, ms: 0 }; r.draws += d0() - a; r.ms += realNow() - b; })]); };
      const all = new Set([...s.customRenderTargets, ...s.textures.filter(x => x.isRenderTarget)]); for (const x of all) if (x.onBeforeRenderObservable) t('rt:' + x.name, x.onBeforeBindObservable || x.onBeforeRenderObservable, x.onAfterUnbindObservable || x.onAfterRenderObservable);
      t('main', s.onBeforeDrawPhaseObservable, s.onAfterDrawPhaseObservable);
      this.unpass = () => { for (const [o, h] of u) o.remove(h); return rows; }; },
    state() { const s = __game.scene, a = s.getActiveMeshes(), k = {}; for (let i = 0; i < a.length; i++) { const m = a.data[i], n = m.name.replace(/[0-9]+/g, '#'); k[n] = (k[n] || 0) + 1; }
      return { meshes: s.meshes.length, active: a.length, particleSystems: s.particleSystems.length, particles: s.particleSystems.reduce((n, p) => n + (p.getActiveCount?.() ?? p.particles?.length ?? 0), 0), kinds: Object.entries(k).sort((x, y) => y[1] - x[1]).slice(0, 60),
        ships: __game.SHIPS.filter(s => !s.benched).map(s => [s.C.kind, s.team, Math.round(s.x), Math.round(s.z), Math.round(s.hull), Math.round(s.rig), s.sinking ? 'sinking' : s.struck ? 'struck' : ''].join(' ')) }; },
  };
})()"""

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_): pass

def pct(v, p): v = sorted(v); return round(v[min(len(v) - 1, int(len(v) * p))], 2)

def main():
    a = argparse.ArgumentParser(); a.add_argument('--case', choices=CASES, default='fight'); a.add_argument('--backend', choices=('webgl', 'webgpu'), default='webgpu')
    a.add_argument('--frames', type=int, default=240); a.add_argument('--quality', default='high'); a.add_argument('--size', default='480x300'); a.add_argument('--seed', default='12345')
    a.add_argument('--dist', default=str(Path(__file__).parent / 'browser-dist')); a.add_argument('--out'); a.add_argument('--profile'); a.add_argument('--heap', action='store_true'); a.add_argument('--shot'); a.add_argument('--eval'); a.add_argument('--query', default=''); a.add_argument('--draw', action='store_true')
    o = a.parse_args(); q, secs, radius = CASES[o.case]; w, h = map(int, o.size.split('x')); errs = []
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=o.dist)) as srv, sync_playwright() as p:
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        fl = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--expose-gc', '--disable-background-networking']
        if o.backend == 'webgpu': fl += ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-webgpu-adapter=swiftshader']
        b = p.chromium.launch(executable_path=os.getenv('CHROME_BIN', '/usr/bin/google-chrome'), args=fl); g = b.new_page(viewport=dict(width=w, height=h)); g.set_default_timeout(600000)
        g.on('requestfailed', lambda q: errs.append('failed ' + q.url)); g.on('pageerror', lambda e: errs.append((e.stack or str(e))[:600])); g.on('console', lambda m: errs.append(m.text[:300]) if m.type in ('error', 'warning') and '404' not in m.text else None)
        g.route('https://**/*', lambda r: r.abort()); g.add_init_script(PAGE); o.draw or g.add_init_script(DRY)
        g.goto(f"http://127.0.0.1:{srv.server_port}/?benchmark&seed={o.seed}&quality={o.quality}&{'webgl&' if o.backend == 'webgl' else ''}{q}{o.query}#battle", wait_until='domcontentloaded')
        g.wait_for_function("window.__game?.port&&!document.body.classList.contains('making')&&!document.querySelector('#load')&&__game.mode==='battle'", polling=500)
        g.evaluate('([s,r])=>NP.begin(s,r)', [secs, radius]); g.evaluate('()=>NP.run(40)')
        r = dict(case=o.case, backend=o.backend, size=o.size, quality=o.quality, state=g.evaluate('()=>NP.state()'))
        if o.eval: r['eval'] = g.evaluate(open(o.eval).read()); 
        c = g.context.new_cdp_session(g)
        if o.profile: c.send('Profiler.enable'); c.send('Profiler.setSamplingInterval', dict(interval=200)); c.send('Profiler.start')
        if o.heap: g.evaluate('()=>gc()'); c.send('HeapProfiler.enable'); c.send('HeapProfiler.startSampling', dict(samplingInterval=4096, includeObjectsCollectedByMajorGC=True, includeObjectsCollectedByMinorGC=True))
        t = g.evaluate('n=>NP.run(n)', o.frames)
        if o.profile: Path(o.profile).write_text(json.dumps(c.send('Profiler.stop')['profile']))
        if o.heap: Path((o.profile or o.out or 'heap') + '.heap').write_text(json.dumps(c.send('HeapProfiler.stopSampling')['profile']))
        r['scriptMs'] = dict(mean=round(sum(t) / len(t), 2), median=pct(t, .5), p95=pct(t, .95), max=pct(t, 1)); r['count'] = g.evaluate('()=>NP.count(20)')
        r['passes'] = g.evaluate('async()=>{NP.passes();await NP.run(20);const r=NP.unpass();for(const k in r){r[k].draws/=20;r[k].ms=+(r[k].ms/20).toFixed(2)}return r}')
        if o.shot: g.screenshot(path=o.shot)
        b.close(); srv.shutdown()
    r['errors'] = list(dict.fromkeys(errs)); s = json.dumps(r, indent=1); Path(o.out).write_text(s) if o.out else print(s)
    print(o.case, o.backend, r['scriptMs'], {k: r['count'].get(k) for k in ('draws', 'tris', 'glCalls', 'uploads', 'uploadBytes')}, r['errors'][:2])
if __name__ == '__main__': sys.exit(main())
