#!/usr/bin/env python3
"""Pictures of the guns' powder smoke at fixed moments after a broadside, on a clock the script steps itself (the same
every time, however slow the machine).

  python3 tools/smoke/shoot.py OUTDIR [--ship sloop|brigantine|frigate|manofwar|seventyfour] [--light day,dusk,...]
      [--view side,close,far,...] [--t .15,.5,1.5,4,10,25] [--port 5199] [--q high] [--webgpu] [--size 960x540]
      [--quality-query 'extra=1&foo'] [--sheet NAME] [--perf] [--blast] [--second S]

lights: day golden dusk afterglow night    views: see VIEWS (angle from the line of fire, distance, heights)
--sheet NAME  also tiles everything into OUTDIR/NAME.jpg, one row per light+view, one column per time
--second S    fires the other broadside too, S seconds after the first     --blast  a powder explosion instead of a broadside
--perf        prints particles alive, the CPU cost of their update, and an overdraw estimate, at each time
"""
import argparse, os, sys
from playwright.sync_api import sync_playwright
A = argparse.ArgumentParser(); a = A.add_argument
a('out'); a('--ship', default='brigantine'); a('--light', default='day'); a('--view', default='side'); a('--t', default='.15,.5,1.5,4,10,25')
a('--port', type=int, default=5199); a('--q', default='medium'); a('--webgpu', action='store_true'); a('--size', default='960x540')
a('--query', default=''); a('--sheet'); a('--perf', action='store_true'); a('--blast', action='store_true'); a('--second', type=float)
o = A.parse_args(); W, H = map(int, o.size.split('x')); os.makedirs(o.out, exist_ok=True)
# name: angle (deg) of the camera from the line of fire (0 = looking back at the muzzles, 90 = abeam of the jet, 180 = from behind
# the ship), distance from the ship (m), camera height, look-at height, how far out along the line of fire it looks, fov
VIEWS = dict(side=(75, 75, 9, 8, 14, .6), close=(55, 40, 6, 6, 10, .7), far=(70, 300, 26, 14, 20, .45), front=(12, 105, 8, 9, 10, .6),
             behind=(165, 70, 22, 8, 25, .85), high=(100, 150, 110, 0, 20, .75), chase=(180, 60, 26, 6, 40, .73), in_it=(20, 26, 5, 6, 0, 1),
             # these follow the smoke, at an angle from the sun: 0 front-lit, 90 side-lit, 180 back-lit
             t0=(0, 85, 8, 11, 0, .65, 1), t60=(60, 85, 8, 11, 0, .65, 1), t90=(90, 85, 8, 11, 0, .65, 1), t180=(180, 85, 8, 11, 0, .65, 1))
ts = [float(x) for x in o.t.split(',')]
JS = r"""async ([W,H]) => {
  const g = window.__game, B = g.B, e = g.engine, s = g.scene; e.stopRenderLoop();
  let clock = performance.now(); performance.now = () => clock; const DT = .05;
  e.getDeltaTime = () => DT * 1000; s.getAnimationRatio = () => DT * 60;
  const w = await g.world, fxm = await g.fx, L = window.__light || {};
  const fc = new B.UniversalCamera('smokecam', new B.Vector3(0, 0, 0), s); fc.minZ = .3; fc.maxZ = 9000;
  document.querySelectorAll('#hud,#panel,.hud,#gunpanel,#compass').forEach(x => x.style.visibility = 'hidden');
  document.querySelectorAll('body > *:not(canvas)').forEach(x => { if (!x.querySelector('canvas')) x.style.visibility = 'hidden'; });
  const others = () => { for (const x of g.SHIPS) if (x !== g.P) { x.load = [0, 0]; x.pending.length = 0; } };
  let shipAt = null;
  const place = v => { if (v[6]) return follow(v); const [ang, d, h, lh, off, fov] = v, m = g.P.root.getWorldMatrix(), R = B.Vector3.TransformNormal(new B.Vector3(1, 0, 0), m); R.y = 0; R.normalize();
    const c = shipAt || g.P.root.position, a = Math.atan2(R.x, R.z) + ang * Math.PI / 180;
    fc.fov = fov; fc.position.set(c.x + Math.sin(a) * d, h, c.z + Math.cos(a) * d); fc.setTarget(new B.Vector3(c.x + R.x * off, lh, c.z + R.z * off)); };
  // follow the smoke: ang from the sun's bearing (0: the sun behind the viewer, 180: behind the smoke)
  const follow = ([ang, d, h, lh, off, fov]) => { let n = 0, x = 0, z = 0, k; for (const p of s.particleSystems) if (p.name === 'smoke') for (const q of p.particles) { if (q.size < 1) continue; k = q.size; n += k; x += q.position.x * k; z += q.position.z * k; }
    const c = n ? { x: x / n, z: z / n } : g.P.root.position, a = Math.atan2(w.sunDir.x, w.sunDir.z) + ang * Math.PI / 180;
    fc.fov = fov; fc.position.set(c.x + Math.sin(a) * d, h, c.z + Math.cos(a) * d); fc.setTarget(new B.Vector3(c.x, lh, c.z)); };
  let cpu = 0;
  const step = () => { clock += DT * 1000; others(); g.tick(DT); for (const c of s.activeCameras || []) ; s.activeCamera = fc; fc.computeWorldMatrix();
    s.incrementRenderId(); s._frameId++; const sys = s.particleSystems.filter(p => /^(smoke|gun|dust|hitDust)/i.test(p.name)); const a = Date.now(); const t0 = window.__pn();
    for (const p of sys) p.animate(); s.onAfterParticlesRenderingObservable.notifyObservers(s); cpu += window.__pn() - t0;
    for (const p of s.particleSystems) if (!sys.includes(p)) p.animate(); };
  const draw = view => { place(view); s.activeCamera = fc; const gt = s.getAnimationRatio; s.getAnimationRatio = () => 0; const gd = e.getDeltaTime; e.getDeltaTime = () => 0; const adv = g.advanceFrame;
    // draw only: no game step (the clock stands still, so frame() sees no time pass)
    s.render(); s.activeCamera = fc; place(view); s.render(); s.getAnimationRatio = gt; e.getDeltaTime = gd; };
  // cameras are set by the game each frame: hold ours
  s.onBeforeRenderObservable.add(() => { s.activeCamera = fc; });
  window.__sm = { step, draw, g, fxm, clear() { fxm.clearBursts(); cpu = 0; },
    fire(side) { const P = g.P; P.load = [1, 1]; P.pending.length = 0; g.fire(P, side); shipAt = P.root.position.clone(); },
    blast() { g.ammoBlast(g.P); shipAt = g.P.root.position.clone(); },
    perf(steps) { const c = cpu / Math.max(1, steps); cpu = 0; let n = 0, area = 0; const cp = fc.globalPosition, f = 1 / Math.tan(fc.fov / 2);
      for (const p of s.particleSystems) if (/^(smoke|gun)/i.test(p.name)) for (const q of p.particles) { n++; const d = Math.max(1, B.Vector3.Distance(q.position, cp)); const r = q.size / d * f / 2; area += Math.min(1, r * r / (W / H)); }
      return { alive: n, cpuMs: +c.toFixed(3), screensOfOverdraw: +area.toFixed(2) }; } };
}"""
rows = []
with sync_playwright() as p:
    args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    if o.webgpu: args = ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=swiftshader', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist']
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=args)
    pg = b.new_page(viewport=dict(width=W, height=H)); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:400])); pg.on('console', lambda m: errs.append(m.text[:400]) if m.type == 'error' or 'validation' in m.text else None)
    pg.add_init_script("window.__pn = performance.now.bind(performance); localStorage.clear();")
    pg.goto(f"http://127.0.0.1:{o.port}/?{'' if o.webgpu else 'webgl&'}benchmark&seed=7&quality={o.q}&ship={o.ship}&{o.query}#battle")
    pg.wait_for_function("window.__game && !document.getElementById('load')", timeout=420000, polling=1000)
    print('renderer', pg.evaluate("__game.engine.isWebGPU ? 'WebGPU' : 'WebGL'"))
    pg.evaluate(JS, [W, H])
    for light in o.light.split(','):
        pg.evaluate("async l => { (await import('/src/game/light.ts')).setLight(l); }", light)
        pg.evaluate("() => { __sm.clear(); for (let i = 0; i < 6; i++) __sm.step(); __sm.draw([75,75,9,8,14,.6]); }")
        for i in range(8): pg.wait_for_timeout(150); pg.evaluate("() => __sm.draw([75,75,9,8,14,.6])") if i % 4 == 0 else None
        pg.evaluate("b => { __sm.clear(); b ? __sm.blast() : __sm.fire(1); }", o.blast)
        now, second, got = 0, o.second, {}
        for t in ts:
            n = 0
            while now < t - 1e-6:
                k = min(20, max(1, round((t - now) / .05)))
                if second is not None and now >= second: pg.evaluate("() => __sm.fire(-1)"); second = None
                pg.evaluate("k => { for (let i = 0; i < k; i++) __sm.step(); }", k); now += k * .05; n += k
            for v in o.view.split(','):
                pg.evaluate("v => __sm.draw(v)", list(VIEWS[v]))
                f = os.path.join(o.out, f'{light}_{v}_{t:g}.png'); pg.screenshot(path=f); got.setdefault(v, []).append(f)
                if o.perf: print(light, v, f'{t:g}s', pg.evaluate("n => __sm.perf(n)", n), flush=True)
        rows += [(f'{light} {v}', got[v]) for v in got]
    b.close()
if o.sheet:
    from PIL import Image, ImageDraw
    cw = min(W, 640); ch = round(cw * H / W); S = Image.new('RGB', (cw * len(ts), ch * len(rows)))
    for r, (nm, fs) in enumerate(rows):
        for c, f in enumerate(fs):
            im = Image.open(f).convert('RGB').resize((cw, ch), Image.LANCZOS); ImageDraw.Draw(im).text((8, 6), f'{nm}  {ts[c]:g}s', fill='white', stroke_width=2, stroke_fill='black'); S.paste(im, (c * cw, r * ch))
    S.save(os.path.join(o.out, o.sheet + '.jpg'), quality=90)
print('errors:', errs[:6])
