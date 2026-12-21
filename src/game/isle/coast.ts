// @ts-nocheck
// The port island's coast: cliffs, sea caves, crags, turquoise shallows, beach sand, rolling surf, swash and the river,
// with the raid's own kit (land/kit/coast.ts), over the whole island's shore (land/kit/island.ts ISLE: the raid's coast
// and the back shore's own cliffs, caves, coves and crags).
// The island is only ever seen from the sea, 150 m to 2.5 km off, so its coast is built a little coarser than the raid's
// (columns of rock 2.4 m apart, not 1.4, rows 1.3 m, two to a bed; the shore walked every 3.5 m, not 2.5; the shallows on a 6 m grid; textures at half
// size, the drawn limestone at a quarter: the photo-scanned rock covers it once loaded), which no one can tell from a deck.
// Its cliffs are bolder (deeper buttresses and bays, leaning back more), to read as rock, not a wall, from far off.
import { scene } from '../core';
import { GLOW } from '../../render/palette';
import { ISLE } from '../../land/kit/island';
import { buildCoast } from '../../land/kit/coast';
import { COAST_OPTS } from './coastOpts';
export { COAST_OPTS, prepCoast } from './coastOpts';

export function drawCoast(ctx) {
  const P = ctx.prepared?.coast;
  const coast = buildCoast(scene, ISLE, ctx.KM, { ...COAST_OPTS, prepared: P?.data, pixels: P?.pixels, frame: ctx.root });
  // the white water is drawn self-lit (emissive), so it would blaze at dusk and at night: it takes the battle's light
  // (light.ts sets GLOW for the time of day, as it does for the ships' wakes)
  const lit = coast.meshes.filter(m => m.material && /kWave|kSwash|kCliffFoam/.test(m.name)).map(m => ({ m: m.material, e: m.material.emissiveColor.clone(), d: m.material.diffuseColor.clone() }));
  let last = '';
  const update = t => { coast.update(t); const k = GLOW.r + ',' + GLOW.g + ',' + GLOW.b; if (k === last) return; last = k;
    for (const { m, e, d } of lit) { m.emissiveColor.set(e.r * GLOW.r, e.g * GLOW.g, e.b * GLOW.b); m.diffuseColor.set(d.r * GLOW.r, d.g * GLOW.g, d.b * GLOW.b); } };
  return { meshes: coast.meshes, update, coast, ms: coast.ms };
}
