import * as map from './terrain';
import { townData } from './kit/townData';
import { raidGrid } from './kit/grid';
import { navFields, navWarm } from './nav';

self.onmessage = ({ data: subdivisions }) => {
  const grid = raidGrid(subdivisions);
  const ms = navWarm(), fields = navFields();
  const transfer = Object.values({ ...grid, ...fields }).map(a => a.buffer);
  const town = townData(map);
  for (const batch of Object.values(town.batches)) {
    for (const array of Object.values(batch)) transfer.push(array.buffer);
  }
  self.postMessage({ grid, fields, ms, town }, { transfer });
};
