import { raidGrid } from './kit/grid';
import { adoptFields } from './nav';

import type { townData } from './kit/townData';
type Prepared = { grid: ReturnType<typeof raidGrid>; town: ReturnType<typeof townData> };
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
      stop();
      adoptFields(data.fields, data.ms);
      ready = { grid: data.grid, town: data.town };
    };
    worker.onmessageerror = worker.onerror = () => { if (pending === worker) stop(); };
    worker.postMessage(n);
  } catch { stop(); }
}

export function takeGrid(n: number) {
  const result = requested === n && ready;
  finished = true;
  stop();
  performance.mark('raid:grid:' + (result ? 'worker' : 'sync'));
  return result || { grid: raidGrid(n), town: null };
}
