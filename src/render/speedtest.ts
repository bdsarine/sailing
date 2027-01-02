// @ts-nocheck
// The speed test (settings menu): how long this machine takes over a frame of the battle, and over each part of it.
// The screen shows no more than 60 frames a second however quickly they are drawn, so frames are timed without it: a handful are
// drawn one on another, and the clock stops when the graphics card has finished them all. The battle stands still meanwhile, and each
// part is left out in turn: what the frame gains by it is what that part costs.
const FRAMES = 8, SETTLE = 3;
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
const turn = () => new Promise(r => requestAnimationFrame(r));

/** When the graphics card has done all it was given. (On WebGL only a picture read back makes it say so truthfully.) */
async function finished(engine) {
  if (engine.isWebGPU) { await engine._device.queue.onSubmittedWorkDone(); return; }
  const gl = engine._gl; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }

/** o: engine, scene, Q, hold(on): stop or go on with the battle; ships, sea (meshes), pipe (the finishing of the picture). */
export async function speedTest(o, tell) {
  const { engine, scene, Q, pipe } = o, rows = [];
  const draw = () => { engine.beginFrame(); scene.render(); engine.endFrame(); };
  const time = async () => { await turn();
    for (let i = 0; i < SETTLE; i++) draw(); await finished(engine);
    const whole = [], script = [];
    for (let k = 0; k < 3; k++) { const a = performance.now(); let js = 0;
      for (let i = 0; i < FRAMES; i++) { const b = performance.now(); draw(); js += performance.now() - b; }
      await finished(engine); whole.push((performance.now() - a) / FRAMES); script.push(js / FRAMES); await turn(); }
    return { ms: median(whole), js: median(script) }; };
  const row = async (name, off, on) => { tell(name); off?.();
    try { await turn(); await turn(); const r = { name, ...await time(), w: engine.getRenderWidth(), h: engine.getRenderHeight() }; rows.push(r); return r; } finally { on?.(); } };
  const shown = list => list.filter(m => m.isEnabled(false)), put = (list, v) => { for (const m of list) m.setEnabled(v); };
  const ships = shown(o.ships), sea = shown(o.sea), samples = pipe.samples;
  o.hold(true);
  try {
    await row('Low', () => Q.test(0)); await row('Medium', () => Q.test(1)); await row('High', () => Q.test(2));
    const sharp = engine.getHardwareScalingLevel();
    await row('no shadows drawn', () => { scene.renderTargetsEnabled = false; }, () => { scene.renderTargetsEnabled = true; });
    await row('no ships', () => put(ships, false), () => put(ships, true));
    await row('no sea', () => put(sea, false), () => put(sea, true));
    await row('no edge smoothing', () => { pipe.samples = 1; }, () => { pipe.samples = samples; });
    await row('no finishing', () => { scene.postProcessesEnabled = false; }, () => { scene.postProcessesEnabled = true; });
    await row('a quarter of the dots', () => engine.setHardwareScalingLevel(sharp * 2), () => engine.setHardwareScalingLevel(sharp));
    await row('High again');   // (slower than the first time: the machine is getting hot, and slows itself)
    o.hold(false); await row('High, battle going on');
  } finally { Q.test(null); o.hold(false); }
  return rows;
}

const CSS = 'position:fixed;inset:0;margin:auto;width:min(340px,92vw);height:max-content;max-height:92vh;overflow:auto;z-index:99;background:rgba(8,18,28,.94);color:#f3ead6;border-radius:10px;padding:8px 12px;font:12px/1.3 system-ui,sans-serif';
/** Run it, and lay the figures out to be photographed. */
export async function showSpeedTest(o) {
  if (document.getElementById('speed')) return;
  const el = document.createElement('div'); el.id = 'speed'; el.style.cssText = CSS; el.setAttribute('role', 'status'); document.body.appendChild(el);
  const say = t => { el.textContent = t; };
  say('Speed test…');
  try {
    const rows = await speedTest(o, n => say('Speed test: ' + n + '…')), high = rows.find(r => r.name === 'High');
    const line = (a, b, c) => `<tr><td>${a}</td><td align="right">${b}</td><td align="right">${c}</td></tr>`;
    el.innerHTML = `<b>Speed test</b> · ${o.engine.isWebGPU ? 'WebGPU' : 'WebGL'} · ${o.ships.filter(s => s.isEnabled(false)).length} ships · ${high.w}×${high.h} · was on ${o.Q.name}
      <table style="width:100%;clear:both;border-spacing:0;font-variant-numeric:tabular-nums;margin:6px 0">${line('<i>ms a frame (16.7 is smooth)</i>', '<i>whole</i>', '<i>script</i>')}${rows.map(r => line(r.name, r.ms.toFixed(1), r.js.toFixed(1))).join('')}</table>`;
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Close'; b.style.cssText = 'float:right;padding:3px 12px'; b.addEventListener('click', () => el.remove()); el.prepend(b);
    return rows;
  } catch (e) { console.warn('speed test:', e); say('The speed test failed: ' + (e?.message || e)); setTimeout(() => el.remove(), 8000); }
}
