// The raid's ground grid, nav fields, town and coast (its cliffs above all), worked out off the main thread (prepare.ts). The page sends the map's
// ground fields it already has (terrain.ts terrainFields), so terrain.ts takes them rather than building its own (seconds
// of erosion): the modules that read the map are loaded only after they are set.
self.onmessage = async ({ data }) => {
  const { subdivisions, fields } = typeof data === 'number' ? { subdivisions: data, fields: null } : data;
  (globalThis as any).__terrainFields = fields;
  const [map, { townData }, { raidGrid }, { navFields, addSolids, NAV }, { coastData, packCoast }] = await Promise.all([import('./terrain'), import('./kit/townData'), import('./kit/grid'), import('./nav'), import('./kit/coastData')]);
  const grid = raidGrid(subdivisions);
  const town = townData(map);
  addSolids(town.solids);   // the town first: its stalls, carts and walls go into the walkers' map
  const nav = navFields();
  const transfer = Object.values({ ...grid, ...nav }).map(a => a.buffer);
  for (const batch of Object.values(town.batches)) {
    for (const array of Object.values(batch)) transfer.push(array.buffer);
  }
  const [coast, coastBuffers] = packCoast(coastData(map)); transfer.push(...coastBuffers);
  self.postMessage({ grid, fields: nav, nav: { ...NAV }, town, coast }, { transfer });
};
