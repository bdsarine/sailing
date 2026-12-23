// The raid's ground grid, nav fields, town and coast (its cliffs above all), worked out off the main thread (prepare.ts). The page sends the map's
// ground fields it already has (terrain.ts terrainFields), so terrain.ts takes them rather than building its own (seconds
// of erosion): the modules that read the map are loaded only after they are set.
// Afterwards it stays, with a copy of the town, to work out what the cannon do to it (kit/damage.ts).
let broken = null;
self.onmessage = async ({ data }) => {
  if (data.wreck) {
    const r = broken(data.wreck), bufs = [];
    for (const parts of [r.parts, r.fell]) for (const d of Object.values(parts) as any[]) bufs.push(d.p.buffer, d.n.buffer, d.c.buffer, d.u.buffer);
    self.postMessage(r, { transfer: bufs }); return;
  }
  const { subdivisions, fields } = typeof data === 'number' ? { subdivisions: data, fields: null } : data;
  (globalThis as any).__terrainFields = fields;
  const [map, { townData }, { raidGrid }, { navFields, addSolids, NAV }, { coastData, coastPixels, packCoast }, { solve }] = await Promise.all([import('./terrain'), import('./kit/townData'), import('./kit/grid'), import('./nav'), import('./kit/coastData'), import('./kit/ruin')]);
  if (!subdivisions) {   // only what the cannon do is wanted: the page built the raid itself (prepare.ts wrecker)
    const town = townData(map); broken = job => solve(job, town.batches, town.ranges, map); self.postMessage({ up: true }); return;
  }
  const grid = raidGrid(subdivisions);
  const town = townData(map);
  addSolids(town.solids);   // the town first: its stalls, carts and walls go into the walkers' map
  const nav = navFields();
  const transfer = Object.values({ ...grid, ...nav }).map(a => a.buffer);
  for (const batch of Object.values(town.batches)) {
    for (const array of Object.values(batch)) transfer.push(array.buffer);
  }
  const own = Object.fromEntries(Object.entries(town.batches).map(([k, b]) => [k, Object.fromEntries(Object.entries(b).map(([c, a]) => [c, (a as any).slice()]))]));
  broken = job => solve(job, own, town.ranges, map);
  const [coast, coastBuffers] = packCoast(coastData(map)); transfer.push(...coastBuffers);
  const pixels = coastPixels(); for (const q of Object.values(pixels) as any[]) if (q?.d) transfer.push(q.d.buffer);   // (its rock, sand, surf and foam, drawn)
  self.postMessage({ grid, fields: nav, nav: { ...NAV }, town, coast, pixels }, { transfer });
};
