// @ts-nocheck
// The port island's town and forts: the raid's own buildings (land/kit/buildings.ts buildTown), plastered and tiled
// houses, the church, the governor's house, the waterfront and quay, the castle, the east fort and the battery.
import { scene } from '../core';
import * as MAP from '../../land/terrain';
import { buildTown } from '../../land/kit/buildings';

export function drawTown(ctx) {
  const town = buildTown(scene, MAP, ctx.KM, ctx.prepared?.town || null);
  return { meshes: town.meshes, town };
}
