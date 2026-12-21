// The raid's ground grid, nav fields and town, worked out off the main thread (prepare.ts). The page sends the map's
// ground fields it already has (terrain.ts terrainFields), so terrain.ts takes them rather than building its own (seconds
// of erosion): the modules that read the map are loaded only after they are set.
self.onmessage = async ({ data }) => {
  const { subdivisions, fields } = typeof data === 'number' ? { subdivisions: data, fields: null } : data;
  (globalThis as any).__terrainFields = fields;
  const [map, { townData }, { raidGrid }, { navFields, navWarm }] = await Promise.all([import('./terrain'), import('./kit/townData'), import('./kit/grid'), import('./nav')]);
  const grid = raidGrid(subdivisions);
  const ms = navWarm(), fields2 = navFields();
  const transfer = Object.values({ ...grid, ...fields2 }).map(a => a.buffer);
  const town = townData(map);
  for (const batch of Object.values(town.batches)) {
    for (const array of Object.values(batch)) transfer.push(array.buffer);
  }
  self.postMessage({ grid, fields: fields2, ms, town }, { transfer });
};
