// Headless looks at the port island on a sea battle's horizon (game/port.ts), from the battle camera, for building and
// reviewing it against the raid map. Runs the game in Electron with software rendering (SwiftShader).
//   electron tools/map/shoot_port.cjs OUT_DIR [VIEWS] [--url=...] [--wait=60] [--perf] [--perfs=30] [--w=1280 --h=720]
//   [--light=day|dusk|night] [--frames=3]
// VIEWS: a comma list of preset names (default all). Views are placed relative to the port: H, her harbour (the point
// you stand in toward), f the way she faces (out to sea), r to the right of f, C her middle. Each preset:
//   [target from: 'H' | 'C', along f, along r, y,  camera bearing from f (radians, + toward r), beta, radius]
// The battle itself is frozen (the ships stopped, the raid trigger off) while shooting.
// Writes OUT_DIR/<view>.png and stats.json (draw calls, active meshes and triangles, frame times); prints page errors.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
const ARGV = process.argv.slice(process.argv.findIndex(a => /shoot_port\.cjs$/.test(a)) + 1);
const args = ARGV.filter(a => !a.startsWith('--')), opt = Object.fromEntries(ARGV.filter(a => a.startsWith('--')).map(a => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const OUT = path.resolve(args[0] || 'shots'), W = +(opt.w || 1280), H = +(opt.h || 720), WAIT = +(opt.wait || 60) * 1000;
const URL = opt.url || 'http://127.0.0.1:5199/?webgl&port#battle';
const PRESETS = {
  far: ['H', -250, 0, 20, .5, 1.42, 2200],          // first sight, from well out at sea
  approach: ['H', -250, 0, 10, .3, 1.38, 1100],     // standing in, the usual battle distance
  harbour: ['H', -150, 0, 6, -.25, 1.25, 520],      // off the harbour mouth
  town: ['H', -300, 0, 8, .15, 1.18, 300],          // the town across the water
  fortL: ['H', -120, -260, 10, -.6, 1.2, 330],       // the headland to the left of the harbour
  fortR: ['H', -120, 260, 10, .6, 1.2, 330],         // and to the right
  side: ['C', 0, 0, 20, 1.57, 1.35, 1700],           // her flank
  back: ['C', 0, 0, 20, 3.14, 1.35, 1700],           // her far side
  top: ['C', 0, 0, 0, .3, .55, 2300],                // the whole island from high up
  close: ['H', -380, 0, 4, .1, 1.42, 160],           // low and close over the water at the waterfront
};
// With the island drawn from the raid map (port.ts fromMap), views in the map's own frame (x east, z south, the sea north):
//   [map x, y, map z, camera bearing (0: out to sea, north; + toward east), beta, radius]
const MAP_PRESETS = {
  far: [-20, 20, -100, .4, 1.42, 2400],
  approach: [-20, 10, -150, .25, 1.36, 1100],
  harbour: [-20, 8, -250, -.15, 1.28, 560],
  town: [0, 10, -20, .1, 1.2, 330],
  waterfront: [20, 5, -60, 0, 1.35, 170],
  castle: [-226, 15, -462, -.6, 1.2, 280],
  eastfort: [170, 15, -512, .6, 1.2, 280],
  west: [-500, 20, -250, -1.0, 1.3, 700],
  back: [-20, 20, 300, 3.14, 1.3, 1500],
  top: [-20, 0, 100, 0, .5, 2200],
  east: [400, 20, 150, 1.45, 1.3, 1000],
  nehead: [690, 15, -420, .75, 1.32, 450],
  southpt: [-150, 12, 790, 3.0, 1.33, 480],
};
app.commandLine.appendSwitch('ozone-platform', 'headless');
app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({ width: W, height: H, useContentSize: true, show: true, paintWhenInitiallyHidden: true, webPreferences: { backgroundThrottling: false } });
  win.setContentSize(W, H); const errs = [];
  win.webContents.on('console-message', (e, level, msg) => { const m = typeof e?.message === 'string' ? e.message : msg; const lv = e?.level ?? level; if (lv === 'error' || lv === 3 || /error|warn/i.test(String(lv))) errs.push(String(m).slice(0, 300)); });
  win.webContents.on('render-process-gone', (e, d) => { errs.push('renderer gone: ' + JSON.stringify(d)); });
  await win.loadURL(URL);
  const t0 = Date.now();
  while (Date.now() - t0 < WAIT) { await new Promise(r => setTimeout(r, 1000));
    const ok = await win.webContents.executeJavaScript('!!(window.__game && window.__game.mode === "battle" && window.__game.port && window.__game.port.PORT.on && window.__game.port.PORT.root)').catch(() => false);
    if (ok) { await new Promise(r => setTimeout(r, 4000)); break; } }
  const light = JSON.stringify(opt.light || 'day');
  const info = await win.webContents.executeJavaScript(`(async ()=>{ const G = window.__game, PM = G.port, P = PM.PORT;
    if (!${!!opt.ui}) document.body.querySelectorAll('*').forEach(e => { if (e.tagName !== 'CANVAS' && !e.querySelector('canvas')) e.style.visibility = 'hidden'; });
    P.raided = true;   // no raid while we look
    for (const s of G.SHIPS) { s.spd = 0; }
    G.setView(3);
    const c = G.cam; c.inertia = 0; c.panningInertia = 0;
    { const L = await import('/src/game/light.ts'); L.setLight(${light}); }
    window.__shot = null;
    // force the camera just before each render, after the battle's own camera logic
    G.scene.onBeforeCameraRenderObservable.add(() => { const v = window.__shot; if (!v) return; G.camTarget.position.set(v[0], v[1], v[2]); G.camTarget.computeWorldMatrix(true); c.target.copyFromFloats(v[0], v[1], v[2]); if (G.scene.activeCamera !== c) G.setView(3); c.alpha = v[3]; c.beta = v[4]; c.radius = v[5]; });
    G.scene.onBeforeRenderObservable.add(() => { for (const s of G.SHIPS) s.spd = 0; });
    const m = PM.fromMap ? [PM.fromMap(0, 0), PM.fromMap(1, 0), PM.fromMap(0, 1)] : null;
    return { x: P.x, z: P.z, hx: P.hx, hz: P.hz, fx: P.fx, fz: P.fz, m }; })()`);
  console.log('port', JSON.stringify({ ...info, m: !!info.m }));
  const SET = info.m && !opt.rel ? MAP_PRESETS : PRESETS;
  const views = (args[1] && args[1] !== 'all') ? args[1].split(',').map(v => [v, SET[v]]).filter(v => v[1]) : Object.entries(SET);
  const { fx, fz } = info, rx = fz, rz = -fx;   // r: to the right of f
  let first = true;
  if (views.length) views.unshift(['_warm', views[0][1]]);   // (the first frames after the page settles can still show the battle's own camera)
  const getInfo = () => win.webContents.executeJavaScript(`(()=>{ const PM = window.__game.port, P = PM.PORT, m = PM.fromMap ? [PM.fromMap(0, 0), PM.fromMap(1, 0), PM.fromMap(0, 1)] : null; return { x: P.x, z: P.z, hx: P.hx, hz: P.hz, fx: P.fx, fz: P.fz, m }; })()`);
  for (const [name, V] of views) {
    Object.assign(info, await getInfo()); const { fx, fz } = info, rx = fz, rz = -fx;
    let tx, tz, y, alpha, beta, rad;
    if (SET === MAP_PRESETS) { const [mx, my, mz, brg, bb, rr] = V, [o, ex, ez] = info.m, w = (a, b) => [o.x + (ex.x - o.x) * a + (ez.x - o.x) * b, o.z + (ex.z - o.z) * a + (ez.z - o.z) * b];
      [tx, tz] = w(mx, mz); y = my; const d = w(Math.sin(brg), -Math.cos(brg)); alpha = Math.atan2(d[1] - o.z, d[0] - o.x); beta = bb; rad = rr; }
    else { const [from, a, b, yy, brg, bb, rr] = V; const o = from === 'H' ? [info.hx, info.hz] : [info.x, info.z];
      tx = o[0] + fx * a + rx * b; tz = o[1] + fz * a + rz * b; y = yy; beta = bb; rad = rr;
      const dx = fx * Math.cos(brg) + rx * Math.sin(brg), dz = fz * Math.cos(brg) + rz * Math.sin(brg); alpha = Math.atan2(dz, dx); }
    await win.webContents.executeJavaScript(`window.__shot = [${tx}, ${y}, ${tz}, ${alpha}, ${beta}, ${rad}]; 1`);
    await win.webContents.executeJavaScript(`new Promise(r => { const s = window.__game.scene; let n = 0; const o = s.onAfterRenderObservable.add(() => { if (++n >= ${(+(opt.frames || 4)) + (first ? 8 : 0)}) { s.onAfterRenderObservable.remove(o); r(1); } }); })`);
    if (opt.dbg) await win.webContents.executeJavaScript(`window.P0 = () => { const G = window.__game, R = G.port.PORT.root, g = R.getChildMeshes()[0]; g.computeWorldMatrix(true); const b = g.getBoundingInfo().boundingBox; return { rp: R.position, rr: R.rotation.y, n: R.getChildMeshes().length, gname: g.name, c: b.centerWorld, mc: G.port.fromMap(-20, 0), frozen: g.isWorldMatrixFrozen, par: g.parent && g.parent.name }; }; 1`);
    if (opt.dbg) console.log('dbg', name, await win.webContents.executeJavaScript(`JSON.stringify((()=>{ const G = window.__game, c = G.scene.activeCamera, PM = G.port; return { cam: c.name, pos: c.position, tgt: G.camTarget.position, h: PM.islandH ? PM.islandH(${tx}, ${tz}) : null, root: P0(),  want: [${tx}, ${tz}] }; })())`));
    first = false; if (name === '_warm') continue;
    const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG()); console.log('shot', name);
  }
  if (opt.perf) {
    const st = await win.webContents.executeJavaScript(`(async()=>{ const s = window.__game.scene, e = s.getEngine(), gl = e._gl;
      let calls = 0; const wrap = k => { const f = gl && gl[k]; if (!f) return () => {}; gl[k] = function () { calls++; return f.apply(this, arguments); }; return () => { gl[k] = f; }; };
      const un = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'].map(wrap);
      const times = []; let last = performance.now(); const o2 = s.onAfterRenderObservable.add(() => { const t = performance.now(); times.push(t - last); last = t; });
      await new Promise(r => setTimeout(r, ${+(opt.perfs || 30)} * 1000)); s.onAfterRenderObservable.remove(o2); un.forEach(f => f());
      let tris = 0, port = 0; const am = s.getActiveMeshes(); for (let i = 0; i < am.length; i++) { const m = am.data[i]; const k = m.hasThinInstances ? m.thinInstanceCount : 1, t = (m.getTotalIndices() / 3) * k; tris += t;
        let p = m; while (p && p.name !== 'port') p = p.parent; if (p) port += t; }
      times.sort((a, b) => a - b);
      const IP = (await import('/src/game/isle/prepare.ts').catch(() => ({})))?.ISLE_PREP; return { prep: IP && { jobs: IP.jobs, errors: IP.errors }, buildMs: window.__game.port.PORT.buildMs, buildMsBy: window.__game.port.PORT.buildMsBy, frames: times.length, medianMs: times[times.length >> 1], drawCallsPerFrame: calls / Math.max(1, times.length), activeMeshes: am.length, activeTris: Math.round(tris), portTris: Math.round(port), meshes: s.meshes.length }; })()`);
    console.log('perf', JSON.stringify(st)); fs.writeFileSync(path.join(OUT, 'stats.json'), JSON.stringify(st, null, 1));
  }
  console.log('errors', JSON.stringify(errs.slice(0, 20)));
  app.quit();
});
