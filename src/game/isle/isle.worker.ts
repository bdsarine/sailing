// @ts-nocheck
// The port island's data, worked out off the page's main thread (prepare.ts starts this at page load). The page sends the
// raid map's ground fields it already has (terrain.ts terrainFields), so terrain.ts takes them rather than building its
// own (seconds of erosion), or else sends back those built here; then each job (jobs.ts) runs in turn and is posted back as soon as it is done, its typed
// arrays handed over rather than copied.
self.onmessage = async ({ data }) => {
  const t0 = performance.now();
  globalThis.__terrainFields = data.fields;   // (read by terrain.ts as it loads)
  let JOBS;
  try { ({ JOBS } = await import('./jobs')); await (await import('./afar')).afarReady(); } catch (e) { self.postMessage({ error: 'load: ' + (e && e.stack || e), done: true }); return; }
  self.postMessage({ name: '_load', ms: Math.round(performance.now() - t0) });
  if (!data.fields) { const t = performance.now(), f = (await import('../../land/terrain')).terrainFields(), out = { HG: f.HG.slice(), DG: f.DG.slice(), KG: f.KG.slice() };
    self.postMessage({ name: 'land', out, ms: Math.round(performance.now() - t) }, buffers(out)); }
  for (const [name, job] of Object.entries(JOBS)) {
    const t = performance.now(); let out;
    try { out = job(data.opts); } catch (e) { self.postMessage({ name, error: String(e && e.stack || e) }); continue; }
    const ms = Math.round(performance.now() - t);
    try { self.postMessage({ name, out, ms }, buffers(out)); } catch (e) { self.postMessage({ name, error: 'post: ' + e }); }
  }
  self.postMessage({ done: true, ms: Math.round(performance.now() - t0) });
};
/** Every typed array's buffer in o (once each), to hand over with the message. Plain arrays of numbers are copied. */
function buffers(o, out = new Set(), depth = 0) {
  if (!o || typeof o !== 'object' || depth > 6) return [...out];
  if (ArrayBuffer.isView(o)) { if (o.buffer instanceof ArrayBuffer) out.add(o.buffer); return [...out]; }
  if (Array.isArray(o)) { if (o.length && typeof o[0] === 'number') return [...out]; for (const v of o) buffers(v, out, depth + 1); return [...out]; }
  for (const k in o) buffers(o[k], out, depth + 1);
  return [...out];
}
