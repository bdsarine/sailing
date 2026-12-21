// @ts-nocheck
// The port island's coast options, and its data worked out ahead (game/isle/jobs.ts runs prepCoast in the worker):
// free of Babylon's scene and the DOM.
import { ISLE } from '../../land/kit/island';
import { coastData, coastPixels } from '../../land/kit/coastData';

/** The island's coast options (kit/coast.ts coastData and coastPixels). */
export const COAST_OPTS = { colStep: 2.4, caveStep: 1.1, cragStep: 1.8, rowScale: 2, relief: 2.2, bays: 3, lean: .035, topBack: 10, shoreStep: 3.5, shallowStep: 6, texN: 128, stoneTexN: 64,
  bounds: { x0: ISLE.BOX.x0 + 20, x1: ISLE.BOX.x1 - 20, z0: ISLE.BOX.z0 + 20, z1: ISLE.BOX.z1 - 20 } };
/** What a worker can work out ahead (plain arrays): ctx.prepared.coast = prepCoast() (needs ISLE's ground, as the ground's grid does). */
export const prepCoast = () => ({ data: coastData(ISLE, COAST_OPTS), pixels: coastPixels(COAST_OPTS) });
