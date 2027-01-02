// @ts-nocheck
// The port island's ground: one heightfield over the whole island (land/kit/island.ts islandGrid) wearing the raid's
// photo-scanned splat material (land/kit/ground.ts).
import { scene } from '../core';
import { Q } from '../../render/quality';
import { islandGrid } from '../../land/kit/island';
import { buildGround } from '../../land/kit/ground';
import { shade } from './shade';
import { farther } from './farther';

/** The island ground's grid size for the quality level (the raid's own ground is finer: it is seen from a few metres). */
export const groundN = () => [200, 300, 360][Q.madeLevel] || 300;
export function drawGround(ctx) {
  const { mesh, mat } = buildGround(scene, { prepared: ctx.prepared?.grid || islandGrid(groundN()), lite: Q.madeLevel === 0 });
  farther(mesh, ctx.prepared?.grid?.far);
  return { meshes: [mesh], update: shade([mat], { top: 1.9, k: 1.1 }) };
}
