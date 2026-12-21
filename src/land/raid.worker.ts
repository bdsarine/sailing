import { raidGrid } from './kit/grid';
import { navFields, navWarm } from './nav';

self.onmessage = ({ data: subdivisions }) => {
  const grid = raidGrid(subdivisions);
  const ms = navWarm(), fields = navFields();
  const transfer = Object.values({ ...grid, ...fields }).map(a => a.buffer);
  self.postMessage({ grid, fields, ms }, { transfer });
};
