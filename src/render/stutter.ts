// @ts-nocheck
// What held the game up, on a phone (where it can't be watched from outside): each frame of a battle or a raid that came late, and what was going
// on in it. The speed test (speedtest.ts) shows the sum of it. It counts a few numbers a frame and keeps nothing else.
import { PHONE } from './device';
import { Q } from './quality';
const LATE = 45;   // ms: three of the screen's turns or so
export const STUTTER = { on: PHONE, frames: 0, ms: 0, late: [] as any[], since: 0 };
let built = 0, js0 = 0, js = 0, was = { built: 0, pics: 0, look: '' };
const look = () => Q.name + ' ' + Q.scale;
export function recordStutter(engine, puffs: () => number) {
  if (!STUTTER.on) return;
  const count = (o, k) => { const f = o?.[k]; if (f) o[k] = function (...a) { built++; return f.apply(this, a); }; };
  if (engine.isWebGPU) { count(engine._device, 'createRenderPipeline'); count(engine._device, 'createRenderPipelineAsync'); } else count(engine._gl, 'linkProgram');
  const now = () => ({ built, pics: engine._internalTexturesCache?.length || 0, look: look() });
  engine.onBeginFrameObservable.add(() => { js0 = performance.now(); });
  engine.onEndFrameObservable.add(() => { js = performance.now() - js0; });
  let skip = 30, lastJs = 0;
  /** ms: how long since the frame before. (What made this one late was done in the frame before, or asked of the graphics card then.) */
  STUTTER.step = ms => { const n = now();
    if (skip > 0) { skip--; was = n; lastJs = js; return; }
    STUTTER.frames++; STUTTER.ms += ms;
    if (ms > LATE && ms < 5000) { const why = [];
      if (n.look !== was.look) why.push('graphics to ' + n.look); if (n.built > was.built) why.push((n.built - was.built) + ' built'); if (n.pics > was.pics) why.push((n.pics - was.pics) + ' pictures made');
      if (Math.max(js, lastJs) > ms * .5) why.push('script ' + Math.round(Math.max(js, lastJs)));
      STUTTER.late.push({ ms: Math.round(ms), why: why.join(', ') || 'drawing, ' + puffs() + ' puffs' }); if (STUTTER.late.length > 400) STUTTER.late.shift(); }
    was = n; lastJs = js; };
  /** After a pause or a change of scene: the next frames say nothing. */
  STUTTER.rest = () => { skip = 30; };
}
/** The sum of it: how many came late, for what, and the worst. */
export function stutters() {
  const L = STUTTER.late, by = new Map(); for (const l of L) { const k = l.why.replace(/[\d.]+ ?/g, '').replace(/graphics to.*?(?=,|$)/, 'graphics changed').trim(), q = by.get(k) || { n: 0, worst: 0, eg: '' }; q.n++; if (l.ms > q.worst) { q.worst = l.ms; q.eg = l.why; } by.set(k, q); }
  return { secs: Math.round(STUTTER.ms / 1000), n: L.length, by: [...by.values()].sort((a, b) => b.n * b.worst - a.n * a.worst).slice(0, 5) };
}
