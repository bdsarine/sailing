// @ts-nocheck
// The port island's coast options, and its data worked out ahead (game/isle/jobs.ts runs prepCoast in the worker):
// free of Babylon's scene and the DOM.
import { ISLE } from '../../land/kit/island';
import * as MAP from '../../land/terrain';
import { coastData, coastPixels } from '../../land/kit/coastData';

// The bay's floor is the raid's own, so that its bars and shoals show the same from the sea and once you are in; it runs into the island's
// (which has it a little deeper in places) at the edges of the raid's map.
const IN = MAP.BOUNDS, edge = v => { const u = Math.max(0, Math.min(1, v / 60)); return u * u * (3 - 2 * u); };
const floor = (x, z) => { const k = edge(Math.min(x - IN.x0, IN.x1 - x) + 60) * edge(z - IN.z0 + 160), h = ISLE.hAt(x, z); return k <= 0 ? h : h + (MAP.hAt(x, z) - h) * k; };
/** The island's coast options (kit/coast.ts coastData and coastPixels). */
export const COAST_OPTS = { colStep: 2.8, caveStep: 1.1, cragStep: 1.8, rowScale: 2.3, relief: 2.2, topBack: 7, shoreStep: 3.5, shallowStep: 6, texN: 128, stoneTexN: 64, floor,
  bounds: { x0: ISLE.BOX.x0 + 20, x1: ISLE.BOX.x1 - 20, z0: ISLE.BOX.z0 + 20, z1: ISLE.BOX.z1 - 20 } };
/** What a worker can work out ahead (plain arrays): ctx.prepared.coast = prepCoast() (needs ISLE's ground, as the ground's grid does). */
export const prepCoast = () => ({ data: coastData(ISLE, COAST_OPTS), pixels: coastPixels(COAST_OPTS) });
