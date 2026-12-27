// @ts-nocheck
// On-screen performance readout: frames per second, frame time, draw calls and triangles per frame, and the quality
// level and what the script takes. On with ?perf in the address, or Shift+P at any time. Triangles count the main view (thin instances included);
// draw calls count every pass (shadows and contact shadows too).
import { Q } from './quality';
import { stats, triangles } from './metrics';
import { PHONE } from './device';
import { TRIAL } from './trial';
export function perfHud(engine, currentScene) {
  const intervals = [];
  let last = 0;
  let on = /[?&]perf\b/.test(location.search) || TRIAL.on, el = null, calls = 0, c0 = 0, t = 0, frames = 0, ms = 0;
  const show = v => { on = v; frames = ms = calls = last = intervals.length = 0; t = performance.now(); if (on && !el) { el = document.createElement('div'); el.id = 'perfhud';
      el.style.cssText = 'position:fixed;left:8px;' + (PHONE ? 'top:104px' : 'bottom:8px') + ';z-index:98;background:rgba(8,18,28,.72);color:#f3ead6;font:' + (PHONE ? 10 : 12) + 'px/1.35 ui-monospace,Menlo,monospace;padding:' + (PHONE ? '3px 6px' : '6px 9px') + ';border-radius:6px;pointer-events:none;white-space:pre';
      document.body.appendChild(el); } if (el) el.style.display = on ? '' : 'none'; };
  show(on);
  addEventListener('keydown', e => { if (e.code === 'KeyP' && e.shiftKey && !e.metaKey && !e.ctrlKey) show(!on); });
  const dc = engine._drawCalls;
  let js = 0, b0 = 0;   // (the script's own part of a frame: near the whole of it, the processor is what holds the game up; far below it, the graphics card)
  engine.onBeginFrameObservable.add(() => { if (dc) c0 = dc.current; b0 = performance.now(); });
  engine.onEndFrameObservable.add(() => { if (!on) return; if (dc) calls += dc.current - c0;
    frames++; ms += engine.getDeltaTime(); const now = performance.now(); js += now - b0; if (last) intervals.push(now - last);
    last = now;
    if (now - t < 500 || !intervals.length) return;
    const tris = triangles(currentScene()), timing = stats(intervals);
    const fps = frames * 1000 / Math.max(1, now - t), f = frames;
    const sea = TRIAL.on ? engine.isWebGPU ? 'Full sea' : 'Simple sea' : engine.isWebGPU ? 'WebGPU' : 'WebGL';
    if (PHONE) el.textContent = `${sea}  ${fps.toFixed(0)} fps${TRIAL.last ? '\nlast time stopped: ' + TRIAL.last : ''}\nscript ${(js / f).toFixed(1)} ms  max ${timing.max.toFixed(0)} ms\n${Math.round(calls / f)} draws  ${engine.getRenderWidth()}×${engine.getRenderHeight()}`;
    else el.textContent = `${fps.toFixed(0).padStart(3)} fps  ${(ms / f).toFixed(1)} ms\nscript ${(js / f).toFixed(1)} ms\np99 ${timing.p99.toFixed(1)} ms  max ${timing.max.toFixed(1)} ms\n${Math.round(calls / f)} draw calls\n${(tris / 1e6).toFixed(2)} M triangles\n${sea}  Quality: ${Q.name}${Q.locked ? " (locked)" : ""}  ${engine.getRenderWidth()}×${engine.getRenderHeight()}`;
    intervals.length = 0; t = now; frames = 0; ms = 0; calls = 0; js = 0; });
}
