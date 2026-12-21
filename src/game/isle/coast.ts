// @ts-nocheck
// The port island's coast: cliffs, sea caves, crags, turquoise shallows, beach sand, rolling surf, swash and the river,
// with the raid's own kit (land/kit/coast.ts), over the whole island's shore (land/kit/island.ts ISLE).
import { scene } from '../core';
import { ISLE } from '../../land/kit/island';
import { buildCoast } from '../../land/kit/coast';

export function drawCoast(ctx) {
  const coast = buildCoast(scene, ISLE, ctx.KM);
  return { meshes: coast.meshes, update: t => coast.update(t), coast };
}
