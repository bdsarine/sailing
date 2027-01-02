// @ts-nocheck
// The port island's heavy data (the back country's ground, the ground mesh's arrays, the town's batches, the plants'
// placings: jobs.ts) worked out in a worker (isle.worker.ts) started once per page, as early as port.ts asks for it (the
// first battle placed at page load), so neither the page's start nor a battle's waits on seconds of number-crunching.
// whenIsle(cb) calls back with the prepared data (index.ts drawIsland's `prepared`) once the worker is done, or with null
// when there is no worker (no module workers, the headless lab, a worker that failed or stalled): the parts then work
// their data out on the main thread as they always did.
import { terrainFields, haveTerrain, adoptTerrain } from '../../land/terrain';
import { adoptBake } from '../../land/kit/island';
import { Q } from '../../render/quality';
import { groundN } from './ground';
import { TOWN_OPT } from './town';

/** The options the jobs take (jobs.ts): what each part would otherwise work out for itself at the quality level. */
export const isleOpts = () => ({ groundN: groundN(), town: TOWN_OPT, plants: { density: [.6, .8, 1][Q.madeLevel] ?? 1 } });
/** Timings: ms per job in the worker, the worker's whole run, and the main thread's share (copying the fields over). */
export const ISLE_PREP = { state: 'idle', jobs: {}, workerMs: 0, mainMs: 0, wallMs: 0, errors: [] };
const got = {}, waiters = [], forLand = [];
/** cb() once the raid map's ground is here (the worker sends it first), or there will be none from the worker. Until then, asking terrain.ts for it builds
 *  it on the page's own thread: seconds in which nothing else happens. */
export function whenLand(cb) { if (globalThis.__HEADLESS || haveTerrain() || ISLE_PREP.state === 'off') cb(); else forLand.push(cb); }
const landed = () => { for (const cb of forLand.splice(0)) try { cb(); } catch (e) { console.warn(e); } };
let worker = null, timer = 0, t0 = 0;
function finish(ok) {
  if (ISLE_PREP.state === 'done' || ISLE_PREP.state === 'off') return;
  ISLE_PREP.state = ok ? 'done' : 'off'; ISLE_PREP.wallMs = Math.round(performance.now() - t0);
  clearTimeout(timer); try { worker?.terminate(); } catch (e) { /* gone already */ } worker = null;
  landed(); const pre = ok ? got : null; for (const cb of waiters.splice(0)) cb(pre);
}
/** The island stands: what the worker sent for it (some 40 MB) is let go. */
export const freeIsle = () => { for (const k in got) delete got[k]; };
/** Start the worker (once per page; later calls do nothing). */
export function prepareIsle() {
  if (ISLE_PREP.state !== 'idle') return;
  ISLE_PREP.state = 'busy'; t0 = performance.now();
  if (globalThis.__HEADLESS || typeof Worker === 'undefined') { finish(false); return; }
  try {
    const w = worker = new Worker(new URL('./isle.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => {
      if (w !== worker) return;
      if (data.error) ISLE_PREP.errors.push((data.name || '') + ' ' + String(data.error).slice(0, 300));
      if (data.name) ISLE_PREP.jobs[data.name] = data.ms;
      if (data.name === 'land') { adoptTerrain(data.out); landed(); }   // the raid map's ground: seconds of erosion this thread is spared
      else if (data.name === 'bake' && data.out) adoptBake(data.out);   // the page's own lookups (port.ts ground()) need no bake now
      else if (data.name && data.out) got[data.name] = data.out;
      if (data.done) { ISLE_PREP.workerMs = data.ms || 0; if (ISLE_PREP.errors.length) console.warn('port island worker: ' + ISLE_PREP.errors.join(' | ')); finish(!/^load/.test(data.error || '')); }
    };
    w.onerror = w.onmessageerror = e => { if (w !== worker) return; ISLE_PREP.errors.push('worker: ' + (e && e.message || 'failed')); finish(false); };
    // a worker that never answers (a browser that will not run module workers but does not say so): work it out here
    timer = setTimeout(() => { ISLE_PREP.errors.push('worker: timed out'); finish(false); }, 90000);
    // the raid map's ground fields if this thread has built them already: copies, handed over. If not (as the page loads) the
    // worker builds them, and hands copies back
    const f = haveTerrain() ? terrainFields() : null, fields = f && { HG: f.HG.slice(), DG: f.DG.slice(), KG: f.KG.slice() };
    w.postMessage({ fields, opts: isleOpts() }, f ? [fields.HG.buffer, fields.DG.buffer, fields.KG.buffer] : []);
  } catch (e) { ISLE_PREP.errors.push('start: ' + e); finish(false); }
  ISLE_PREP.mainMs = Math.round(performance.now() - t0);
}
/** cb(prepared) once the worker is done (prepared: { grid, town, plants, ... }), or cb(null): work it out on this thread. */
export function whenIsle(cb) {
  if (ISLE_PREP.state === 'idle') prepareIsle();
  if (ISLE_PREP.state === 'done') cb(got); else if (ISLE_PREP.state === 'off') cb(null); else waiters.push(cb);
}
