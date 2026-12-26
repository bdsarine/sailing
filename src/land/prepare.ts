import { raidGrid } from './kit/grid';
import { adoptFields } from './nav';
import { terrainFields } from './terrain';

import type { townData } from './kit/townData';
type Prepared = { grid: ReturnType<typeof raidGrid>; town: ReturnType<typeof townData>; coast: any; pixels: any };
let pending: Worker | null = null, ready: Prepared | null = null;
let requested = 0, finished = false;
function stop() {
  pending?.terminate();
  pending = null;
  ready = null;
}

// One static map, one resident scene. Don't queue retries every frame on blocked workers.
export function prepareRaid(n: number) {
  if (finished || requested === n || typeof Worker === 'undefined' || /[?&]noerode/.test(location.search)) return;
  stop();
  requested = n;
  try {
    const worker = pending = new Worker(new URL('./raid.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (pending !== worker) return;
      pending = null;   // (it goes on working for the town: kit/damage.ts)
      adoptFields(data.fields, data.nav);
      ready = { grid: data.grid, town: Object.assign(data.town, { worker }), coast: data.coast, pixels: data.pixels };
    };
    worker.onmessageerror = worker.onerror = () => { if (pending === worker) stop(); };
    // the map's ground fields, already built on this thread: copies, handed over, so the worker needn't build its own
    const f = terrainFields(), fields = { HG: f.HG.slice(), DG: f.DG.slice(), KG: f.KG.slice() };
    worker.postMessage({ subdivisions: n, fields }, [fields.HG.buffer, fields.DG.buffer, fields.KG.buffer]);
  } catch { stop(); }
}

/** The worker's answer is in (or there will be none). */
export const raidReady = () => finished || !!ready || !pending;

export function takeGrid(n: number) {
  const result = requested === n && ready;
  finished = true;
  stop();
  performance.mark('raid:grid:' + (result ? 'worker' : 'sync'));
  return result || { grid: raidGrid(n), town: null, coast: null, pixels: null };
}

/** The town was built here, not by the worker (the raid was opened before it was ready): start one just to work out what the cannon do to it.
 *  up(worker): it is ready. Until then, or if there can be none, the page does that itself (kit/damage.ts). */
export function wrecker(up: (w: Worker) => void) {
  if (typeof Worker === 'undefined' || /[?&]noerode/.test(location.search)) return;
  try {
    const worker = new Worker(new URL('./raid.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => { if (data.up) up(worker); };
    worker.onerror = () => worker.terminate();
    const f = terrainFields(), fields = { HG: f.HG.slice(), DG: f.DG.slice(), KG: f.KG.slice() };
    worker.postMessage({ subdivisions: 0, fields }, [fields.HG.buffer, fields.DG.buffer, fields.KG.buffer]);
  } catch { /* the page does it */ }
}
