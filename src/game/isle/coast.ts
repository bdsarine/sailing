// @ts-nocheck
// The port island's coast: cliffs, sea caves, crags, turquoise shallows, beach sand, rolling surf, swash and the river,
// with the raid's own kit (land/kit/coast.ts), over the whole island's shore (land/kit/island.ts ISLE: the raid's coast
// and the back shore's own cliffs, caves, coves and crags).
// The island is only ever seen from the sea, 150 m to 2.5 km off, so its coast is built a little coarser than the raid's
// (columns of rock 2.4 m apart, not 1.4, rows 1.3 m, two to a bed; the shore walked every 3.5 m, not 2.5; the shallows on a 6 m grid; textures at half
// size, the drawn limestone at a quarter: the photo-scanned rock covers it once loaded), which no one can tell from a deck.
// Its cliffs are bolder (deeper buttresses and bays, leaning back more), to read as rock, not a wall, from far off.
import { scene } from '../core';
import { ISLE } from '../../land/kit/island';
import { buildCoast, coastData, coastPixels } from '../../land/kit/coast';

/** The island's coast options (kit/coast.ts coastData and coastPixels). */
export const COAST_OPTS = { colStep: 2.4, caveStep: 1.1, cragStep: 1.8, rowScale: 2, relief: 2.2, bays: 3, lean: .035, topBack: 10, shoreStep: 3.5, shallowStep: 6, texN: 128, stoneTexN: 64,
  bounds: { x0: ISLE.BOX.x0 + 20, x1: ISLE.BOX.x1 - 20, z0: ISLE.BOX.z0 + 20, z1: ISLE.BOX.z1 - 20 } };
/** What a worker can work out ahead (plain arrays): ctx.prepared.coast = prepCoast() (needs ISLE's ground, as the ground's grid does). */
export const prepCoast = () => ({ data: coastData(ISLE, COAST_OPTS), pixels: coastPixels(COAST_OPTS) });

export function drawCoast(ctx) {
  const P = ctx.prepared?.coast;
  const coast = buildCoast(scene, ISLE, ctx.KM, { ...COAST_OPTS, prepared: P?.data, pixels: P?.pixels, frame: ctx.root });
  return { meshes: coast.meshes, update: t => coast.update(t), coast, ms: coast.ms };
}
