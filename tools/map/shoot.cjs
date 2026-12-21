// Headless looks at the raid map, for building and reviewing land and towns (the map-* skills use it).
// Runs the game in Electron with software rendering (SwiftShader), so no graphics card is needed.
//   npx electron tools/map/shoot.cjs OUT_DIR [VIEWS] [--url=...] [--wait=40] [--perf] [--w=1280 --h=720]
// VIEWS is a comma list of preset names (default: all) or "x,y,z:alpha,beta,radius" custom views separated by ';'.
// Writes OUT_DIR/<view>.png, OUT_DIR/stats.json (draw calls, meshes, triangles, frame times) and prints page errors.
// Needs the dev server: npx vite --port 5199 --host 127.0.0.1
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
const ARGV = process.argv.slice(process.argv.findIndex(a => /shoot\.cjs$/.test(a)) + 1);
const args = ARGV.filter(a => !a.startsWith('--')), opt = Object.fromEntries(ARGV.filter(a => a.startsWith('--')).map(a => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const OUT = path.resolve(args[0] || 'shots'), W = +(opt.w || 1280), H = +(opt.h || 720), WAIT = +(opt.wait || 40) * 1000;
const URL = opt.url || 'http://127.0.0.1:5199/?webgl&nossao&freecam#land';   // ?freecam: the review views go lower than the player's camera may
// name: [target x, y, z, alpha, beta, radius] for the raid's ArcRotateCamera (alpha around y from +x, beta from straight down)
const PRESETS = {
  overview: [-150, 10, -150, -1.9, .95, 560],
  town: [0, 8, -10, -1.75, 1.0, 150],
  waterfront: [5, 3, -55, -1.5, 1.22, 70],
  street: [17, 2.5, -10, -1.57, 1.33, 40],
  church: [0, 8, -30, -1.2, 1.2, 55],
  fort: [-108, 6, -84, -2.4, 1.05, 70],
  castle: [-256, 10, -376, -2.2, 1.0, 110],
  headland: [-300, 10, -420, -2.6, 1.25, 230],
  cliffs_w: [-660, 8, -300, -2.0, 1.25, 160],
  cove: [-552, 2, -278, -1.9, 1.15, 90],
  bridge: [17.6, 4, 131, -.3, .9, 60],
  trailbridge: [-116, 3, -2, -1.2, 1.15, 45],
  beach: [-160, 1, -150, -2.7, 1.3, 55],
  crag: [-400, 20, 60, -.4, 1.15, 90],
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
  console.log('page size', await win.webContents.executeJavaScript('[innerWidth, innerHeight, devicePixelRatio]'));
  const t0 = Date.now();
  while (Date.now() - t0 < WAIT) { await new Promise(r => setTimeout(r, 1000)); const ok = await win.webContents.executeJavaScript('!!(window.__land && window.__land.V && window.__land.V.scene)').catch(() => false); if (ok && Date.now() - t0 > WAIT * .6) break; }
  await win.webContents.executeJavaScript(`(()=>{ if (!${!!opt.ui}) document.body.querySelectorAll('*').forEach(e => { if (e.tagName !== 'CANVAS' && !e.querySelector('canvas')) e.style.visibility = 'hidden'; }); const c = window.__land.V.cam; c.inertia = 0; c.panningInertia = 0; return 1; })()`);
  const views = (args[1] && args[1] !== 'all') ? args[1].split(';').map(v => v.includes(':') ? (() => { const [p, q] = v.split(':'); return ['custom_' + p.replace(/[^\d,-]/g, ''), [...p.split(',').map(Number), ...q.split(',').map(Number)]]; })() : [v, PRESETS[v]]).filter(v => v[1]) : Object.entries(PRESETS);
  for (const [name, [x, y, z, a, b, rr]] of views) {
    await win.webContents.executeJavaScript(`(()=>{ const c = window.__land.V.cam; c.target.set(${x}, ${y}, ${z}); c.alpha = ${a}; c.beta = ${b}; c.radius = ${rr}; return 1; })()`);
    // wait until the scene has drawn a few frames from the new place (software rendering is slow: ~1 frame in 2-5 s)
    await win.webContents.executeJavaScript(`new Promise(r => { const s = window.__land.V.scene; let n = 0; const o = s.onAfterRenderObservable.add(() => { if (++n >= ${+(opt.frames || 3)}) { s.onAfterRenderObservable.remove(o); r(1); } }); })`);
    const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG()); console.log('shot', name);
  }
  if (opt.perf) {
    const st = await win.webContents.executeJavaScript(`(async()=>{ const V = window.__land.V, s = V.scene, e = s.getEngine(), gl = e._gl;
      // count real draw calls by wrapping the WebGL draw functions
      let calls = 0; const wrap = k => { const f = gl[k]; if (!f) return () => {}; gl[k] = function () { calls++; return f.apply(this, arguments); }; return () => { gl[k] = f; }; };
      const un = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'].map(wrap);
      const times = []; let last = performance.now(); const o2 = s.onAfterRenderObservable.add(() => { const t = performance.now(); times.push(t - last); last = t; });
      await new Promise(r => setTimeout(r, ${+(opt.perfs || 30)} * 1000)); s.onAfterRenderObservable.remove(o2); un.forEach(f => f());
      let tris = 0, verts = 0; for (const m of s.getActiveMeshes().data.slice(0, s.getActiveMeshes().length)) { const k = m.hasThinInstances ? m.thinInstanceCount : 1; tris += (m.getTotalIndices() / 3) * k; verts += m.getTotalVertices() * k; }
      const top = s.getActiveMeshes().data.slice(0, s.getActiveMeshes().length).map(m => [m.name, Math.round((m.getTotalIndices() / 3) * (m.hasThinInstances ? m.thinInstanceCount : 1))]).sort((a, b) => b[1] - a[1]).slice(0, 14);
      times.sort((a, b) => a - b); return { top, frames: times.length, medianMs: Math.round(times[times.length >> 1]), drawCallsPerFrame: times.length ? Math.round(calls / times.length) : null, activeMeshes: s.getActiveMeshes().length, meshes: s.meshes.length, materials: s.materials.length, activeTris: Math.round(tris), activeVerts: Math.round(verts) }; })()`);
    fs.writeFileSync(path.join(OUT, 'stats.json'), JSON.stringify(st, null, 1)); console.log('stats', JSON.stringify(st));
  }
  console.log('errors', JSON.stringify(errs.slice(0, 20)));
  app.quit();
});
