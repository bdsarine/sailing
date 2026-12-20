// @ts-nocheck
// On-screen performance readout: frames per second, frame time, draw calls and triangles per frame, and the quality
// level. On with ?perf in the address, or Shift+P at any time. Triangles count the main view (thin instances included);
// draw calls count every pass (shadows and contact shadows too).
import { Q } from './quality';
export function perfHud(engine) {
  let on = /[?&]perf\b/.test(location.search), el = null, calls = 0, c0 = 0, t = 0, frames = 0, ms = 0;
  const show = v => { on = v; if (on && !el) { el = document.createElement('div'); el.id = 'perfhud';
      el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:98;background:rgba(8,18,28,.72);color:#f3ead6;font:12px/1.35 ui-monospace,Menlo,monospace;padding:6px 9px;border-radius:6px;pointer-events:none;white-space:pre';
      document.body.appendChild(el); } if (el) el.style.display = on ? '' : 'none'; };
  show(on);
  addEventListener('keydown', e => { if (e.code === 'KeyP' && e.shiftKey && !e.metaKey && !e.ctrlKey) show(!on); });
  const dc = engine._drawCalls;
  engine.onBeginFrameObservable.add(() => { if (dc) c0 = dc.current; });
  engine.onEndFrameObservable.add(() => { if (!on) return; if (dc) { calls += dc.current - c0; dc.fetchNewFrame && dc.fetchNewFrame(); }
    frames++; ms += engine.getDeltaTime(); const now = performance.now(); if (now - t < 500) return;
    const sc = engine.scenes.filter(s => s.activeCamera && s.getActiveMeshes().length).sort((a, b) => b.getRenderId() - a.getRenderId())[0];
    let tris = 0; if (sc) { const A = sc.getActiveMeshes(); for (let i = 0; i < A.length; i++) { const m = A.data[i]; if (!m.getTotalIndices || m.sourceMesh) continue;
      const n = m._thinInstanceDataStorage && m._thinInstanceDataStorage.instancesCount ? m.thinInstanceCount : m.hasThinInstances ? 0 : 1 + (m.instances ? m.instances.length : 0);
      tris += (m.getTotalIndices() || m.getTotalVertices()) / 3 * n; } }
    const fps = frames * 1000 / Math.max(1, now - t), f = frames;
    el.textContent = `${fps.toFixed(0).padStart(3)} fps  ${(ms / f).toFixed(1)} ms\n${Math.round(calls / f)} draw calls\n${(tris / 1e6).toFixed(2)} M triangles\nQuality: ${Q.name}`;
    t = now; frames = 0; ms = 0; calls = 0; });
}
