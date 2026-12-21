import { raidGrid } from './kit/grid';
import { adoptFields } from './nav';

let pending: Worker | null = null, ready: ReturnType<typeof raidGrid> | null = null;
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
      ready = data.grid;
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
  return result || raidGrid(n);
}
