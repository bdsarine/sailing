// @ts-nocheck
// The port island's coast: cliffs, sea caves, crags, turquoise shallows, beach sand, rolling surf, swash and the river,
// with the raid's own kit (land/kit/coast.ts), over the whole island's shore (land/kit/island.ts ISLE: the raid's coast
// and the back shore's own cliffs, caves, coves and crags).
// The island is only ever seen from the sea, 150 m to 2.5 km off, so its coast is built a little coarser than the raid's
// (columns of rock 2.8 m apart, not 1.4, and its rows over twice as far; the shore walked every 3.5 m, not 2.5; the shallows on a 6 m grid; textures at half
// size, the drawn limestone at a quarter: the photo-scanned rock covers it once loaded), which no one can tell from a deck.
// Its cliffs have the raid's own shape (kit/cliffShape.ts), the back shore's too: large enough forms to read from far off;
// shade.ts lights them so that they do.
import { scene } from '../core';
import { GLOW } from '../../render/palette';
import { ISLE } from '../../land/kit/island';
import { buildCoast } from '../../land/kit/coast';
import { COAST_OPTS } from './coastOpts';
import { shade } from './shade';
import { farther } from './farther';
export { COAST_OPTS, prepCoast } from './coastOpts';

export function drawCoast(ctx) {
  const P = ctx.prepared?.coast;
  const coast = buildCoast(scene, ISLE, ctx.KM, { ...COAST_OPTS, lite: true, prepared: P?.data, pixels: P?.pixels, frame: ctx.root });
  for (const [k, name] of [['RF', 'kCliffs'], ['SH', 'kShallows'], ['SD', 'kSand'], ['WS', 'kWetSand']]) farther(coast.meshes.find(m => m.name === name), P?.data?.[k]?.far);
  // the white water is drawn self-lit (emissive), so it would blaze at dusk and at night: it takes the battle's light
  // (light.ts sets GLOW for the time of day, as it does for the ships' wakes)
  const lit = coast.meshes.filter(m => m.material && /kWave|kSwash|kCliffFoam/.test(m.name)).map(m => ({ m: m.material, e: m.material.emissiveColor.clone(), d: m.material.diffuseColor.clone() }));
  const rock = shade([coast.cliffs?.material], { k: 1.9 }); let last = '';
  const update = t => { coast.update(t); rock(); const k = GLOW.r + ',' + GLOW.g + ',' + GLOW.b; if (k === last) return; last = k;
    for (const { m, e, d } of lit) { m.emissiveColor.set(e.r * GLOW.r, e.g * GLOW.g, e.b * GLOW.b); m.diffuseColor.set(d.r * GLOW.r, d.g * GLOW.g, d.b * GLOW.b); } };
  return { meshes: coast.meshes, update, coast, ms: coast.ms };
}
