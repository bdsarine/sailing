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

import { STUTTER, stutters } from './stutter';

/** How often the screen takes a picture, n times over, ms. Some show 30 a second and no more: a phone saving its battery, a page inside another app. */
async function pace(n, each = null) { const a = []; let last = await turn(); for (let i = 0; i < n; i++) { const t = await turn(); each?.(); a.push(t - last); last = t; } return median(a); }

/** o: engine, scene, Q, hold(on): stop or go on with the battle; pipe (the finishing of the picture); ships, sea (meshes; the battle's only);
 *  volley(): every gun's smoke (the same). */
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
    try { draw(); await turn(); await turn();   // (a change of sharpness is made at a frame's end: quality.ts)
      const r = { name, ...await time(), w: engine.getRenderWidth(), h: engine.getRenderHeight() }; rows.push(r); return r; } finally { on?.(); } };
  const shown = list => list.filter(m => m.isEnabled(false)), put = (list, v) => { for (const m of list) m.setEnabled(v); };
  const ships = shown(o.ships), sea = shown(o.sea), samples = pipe.samples;
  const told = {}; let loops = [];
  try {
    tell('as it is played'); told.played = await pace(90); o.hold(true);
    loops = [...engine.activeRenderLoops]; engine.stopRenderLoop();   // (from here on only the test draws: on WebGPU the game would go on ordering frames while one is waited for)
    await finished(engine); tell('the screen'); told.screen = await pace(40);
    await row('Low', () => Q.test(0)); await row('Medium', () => Q.test(1)); await row('High', () => Q.test(2));
    const sharp = engine.getHardwareScalingLevel();
    await row('no shadows drawn', () => { scene.renderTargetsEnabled = false; }, () => { scene.renderTargetsEnabled = true; });
    if (ships.length) await row('no ships', () => put(ships, false), () => put(ships, true));
    if (sea.length) await row('no sea', () => put(sea, false), () => put(sea, true));
    if (!engine.isWebGPU) {   // (Babylon can't change these two between frames on WebGPU: the graphics device is lost)
      await row('no edge smoothing', () => { pipe.samples = 1; }, () => { pipe.samples = samples; });
      await row('no finishing', () => { scene.postProcessesEnabled = false; }, () => { scene.postProcessesEnabled = true; }); }
    await row('a quarter of the dots', () => engine.setHardwareScalingLevel(sharp * 2), () => engine.setHardwareScalingLevel(sharp));
    await row('High again');   // (slower than the first time: the machine is getting hot, and slows itself)
    o.hold(false); await row('High, going on');
    if (o.volley) { o.volley(); await pace(50, draw); await row('High, every gun fired'); }
  } finally { STUTTER.rest?.(); Q.test(null); o.hold(false); if (!engine.activeRenderLoops.length) for (const f of loops) engine.runRenderLoop(f); }
  return Object.assign(rows, told);
}

const CSS = 'position:fixed;inset:0;margin:auto;width:min(340px,92vw);height:max-content;max-height:92vh;overflow:auto;z-index:99;background:rgba(8,18,28,.94);color:#f3ead6;border-radius:10px;padding:8px 12px;font:12px/1.3 system-ui,sans-serif';
/** Run it, and lay the figures out to be photographed. */
export async function showSpeedTest(o) {
  if (document.getElementById('speed')) return;
  const el = document.createElement('div'); el.id = 'speed'; el.style.cssText = CSS; el.setAttribute('role', 'status'); document.body.appendChild(el);
  const say = t => { el.textContent = t; };
  const S = STUTTER.on ? stutters() : null; say('Speed test…');
  try {
    const rows = await speedTest(o, n => say('Speed test: ' + n + '…')), high = rows.find(r => r.name === 'High');
    const line = (a, b, c) => `<tr><td>${a}</td><td align="right">${b}</td><td align="right">${c}</td></tr>`;
    el.innerHTML = `<b>Speed test</b> · ${o.engine.isWebGPU ? 'WebGPU' : 'WebGL'} · ${o.ships.length ? o.ships.filter(s => s.isEnabled(false)).length + ' ships' : 'raid'} · ${high.w}×${high.h} · was on ${o.Q.name}
      <table style="width:100%;clear:both;border-spacing:0;font-variant-numeric:tabular-nums;margin:6px 0">${line('<i>ms a frame (16.7 is smooth)</i>', '<i>whole</i>', '<i>script</i>')}${line('<i>as it was played</i>', '<i>' + rows.played.toFixed(1) + '</i>', '')}${line('<i>the screen, with nothing to draw</i>', '<i>' + rows.screen.toFixed(1) + '</i>', '')}${rows.map(r => line(r.name, r.ms.toFixed(1), r.js.toFixed(1))).join('')}</table>${S ? `<b>${S.n} late frames in ${S.secs} s of play</b>${S.by.map(q => `<br>${q.n} × up to ${q.worst} ms: ${q.eg}`).join('')}` : ''}`;
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Close'; b.style.cssText = 'float:right;padding:3px 12px'; b.addEventListener('click', () => el.remove()); el.prepend(b);
    return rows;
  } catch (e) { console.warn('speed test:', e); say('The speed test failed: ' + (e?.message || e)); setTimeout(() => el.remove(), 8000); }
}
