// @ts-nocheck
// The port island's data that a worker works out ahead (isle.worker.ts, started by prepare.ts at page load): plain arrays
// and objects only, so this module and everything it imports must stay free of Babylon scenes and the DOM (no game/core).
// Each job takes the options the page sent (prepare.ts isleOpts) and returns that part's ctx.prepared entry (index.ts
// drawIsland: the part uses it when it is there, and works its data out itself when it is not). They run in this order.
// A part whose data-maker lives in a module free of game/core can add its job here.
import * as MAP from '../../land/terrain';
import { bakeData, islandGrid } from '../../land/kit/island';
import { townData } from '../../land/kit/townData';
import { islandPlants } from '../../land/kit/plants';
import { prepCoast } from './coastOpts';
import { rockSpots } from './rockSpots';
import { afar } from './afar';

export const JOBS = {
  /** the back country's baked ground (kit/island.ts), first, for the page's own lookups (port.ts ground()); copies, since
   *  the jobs after read it here too */
  bake: () => { const b = bakeData(); return { BH: b.BH.slice(), BD: b.BD.slice() }; },
  /** ground.ts: the heightfield mesh's arrays */
  grid: o => { const g = islandGrid(o.groundN); g.far = afar({ p: g.p, n: g.nm, i: g.indices }, .3, true); return g; },
  /** town.ts: the town's batches, in the kit's far version */
  town: o => townData(MAP, o.town),
  /** plants.ts: every plant's matrix and tint, by cell */
  plants: o => islandPlants(o.plants),
  /** coast.ts: the rock faces, shallows, sand, surf and river as arrays, and the coast textures' pixels */
  coast: () => { const c = prepCoast(); for (const k of ['RF', 'SH', 'SD', 'WS']) if (c.data[k]) c.data[k].far = afar(c.data[k], k === 'RF' ? .35 : .7); return c; },
  /** rocks.ts: where the boulders go */
  rocks: () => rockSpots(),
};
