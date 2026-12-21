import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { Scene } from '@babylonjs/core/scene';
import { Q } from './quality';
import { locked, seed } from './benchmark';

export function stats(values: number[]) {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const at = (p: number) => v[Math.ceil(v.length * p) - 1];
  const mean = (a: number[]) => a.reduce((s, n) => s + n, 0) / a.length;
  return { samples: v.length, mean: mean(v), median: at(.5), p95: at(.95), p99: at(.99), max: at(1) };
}

// Approximate visible triangles, excluding additional passes and counting instances once.
export function triangles(scene: Scene) {
  const active = scene.getActiveMeshes();
  let total = 0;
  for (let i = 0; i < active.length; i++) {
    const m: any = active.data[i];
    const copies = m.hasThinInstances ? m.thinInstanceCount : 1;
    total += (m.getTotalIndices() || m.getTotalVertices()) * copies / 3;
  }
  return Math.round(total);
}

type Samples = Record<string, number[]>;
function append(samples: Samples, key: string, value: number) {
  (samples[key] ??= []).push(value);
}

export function instrument(engine: AbstractEngine, active: () => Scene) {
  const e: any = engine;
  let gpu;
  try {
    if (e.getCaps().timerQuery && e.captureGPUFrameTime) {
      e.captureGPUFrameTime(true);
      gpu = e.getGPUFrameTimeCounter();
    }
  } catch { /* Some adapters expose no usable timestamps. */ }

  const config = () => ({
    seed, locked, quality: Q.name, scale: engine.getHardwareScalingLevel(),
    width: engine.getRenderWidth(true), height: engine.getRenderHeight(true), dpr: devicePixelRatio,
  });
  function resources() {
    const total = (fn: (s: Scene) => number) => engine.scenes.reduce((n, s) => n + fn(s), 0);
    return {
      scenes: engine.scenes.length, meshes: total(s => s.meshes.length),
      geometries: total(s => s.geometries.length), materials: total(s => s.materials.length),
      textures: total(s => s.textures.length), renderTargets: total(s => s.textures.filter(t => t.isRenderTarget).length),
      cachedTextures: engine.getLoadedTexturesCache().length,
      renderObservers: total(s => s.onBeforeRenderObservable.observers.length + s.onAfterRenderObservable.observers.length),
      frameObservers: engine.onBeginFrameObservable.observers.length + engine.onEndFrameObservable.observers.length,
      heapBytes: (performance as any).memory?.usedJSHeapSize ?? null,
    };
  }
  let running = false, last = 0, begin = 0, drawStart = 0, tick = 0, simulated = 0;
  let samples: Samples, pending: [string, number][], changes, previous, gpuCount = 0;
  const start = () => {
    samples = {}; pending = []; simulated = 0; last = performance.now();
    changes = [previous = config()]; gpuCount = gpu?.count ?? 0;
    (window as any).__tprof = {};
    running = true;
  };
  const input = (name: string, event: Event) => {
    if (running) pending.push([name, event.timeStamp]);
  };
  addEventListener('keydown', e => {
    if (!e.repeat && (e.code === 'KeyJ' || e.code === 'KeyL' || e.code === 'Space'))
      input(e.code, e);
  }, true);
  addEventListener('pointermove', e => { if (e.buttons) input('drag', e); }, true);
  addEventListener('pointerup', e => input('pointerUp', e), true);
  engine.onBeginFrameObservable.add(() => {
    if (!running) return;
    begin = performance.now(); tick = 0;
    drawStart = e._drawCalls?.current ?? 0;
  });
  engine.onEndFrameObservable.add(() => {
    if (!running) return;
    const end = performance.now();
    if (samples.tickMs) append(samples, 'frameMs', end - last);
    else simulated = 0; // align sim time to the first complete interval
    last = end;
    append(samples, 'tickMs', tick);
    append(samples, 'otherCpuMs', Math.max(0, end - begin - tick));
    append(samples, 'drawCalls', (e._drawCalls?.current ?? 0) - drawStart);
    if (gpu && gpu.count > gpuCount) {
      gpuCount = gpu.count;
      if (gpu.current > 0) append(samples, 'gpuMs', gpu.current / 1e6);
    }
    for (const [name, time] of pending) append(samples, name + 'ToFrameMs', end - time);
    pending.length = 0;
    const current = config();
    if (Object.keys(current).some(k => current[k] !== previous[k])) changes.push(previous = current);
  });
  function stop() {
    running = false;
    const frames = samples.frameMs || [];
    const worst = [...frames].sort((a, b) => b - a).slice(0, Math.ceil(frames.length / 100));
    const intervalMs = frames.reduce((a, b) => a + b, 0);
    const systems = (window as any).__tprof;
    delete (window as any).__tprof;
    return {
      fps: frames.length ? 1000 / stats(frames).mean : null,
      low1Fps: worst.length ? 1000 / stats(worst).mean : null,
      over50ms: frames.filter(n => n > 50).length, triangles: triangles(active()),
      metrics: Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, stats(v)])),
      gpuMs: stats(samples.gpuMs || []), systemsTotalMs: systems, simulatedMs: simulated,
      intervalMs, driftMs: intervalMs - simulated, resources: resources(), changes,
    };
  }
  return { start, stop, config, resources,
    step(started: number, dt: number) {
      if (running) { tick += performance.now() - started; simulated += dt * 1000; }
    },
    pick(ms: number) { if (running) append(samples, 'pickMs', ms); },
  };
}
