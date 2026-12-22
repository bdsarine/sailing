// @ts-nocheck
// The port island's rocks, with the raid's own boulders (land/kit/rocks.ts scatterRocks, the raid's rock texture): heaped
// at the cliffs' feet, tumbled at the sea caves' mouths, strewn off the points and at the ends of the cliffs where a beach
// begins, and a few sea stacks standing off the headlands. Sized to read from a ship 200-800 m off (a raid's pebbles would
// not show), and kept to a few hundred boulders.
import { scene } from '../core';
import { ISLE } from '../../land/kit/island';
import { scatterRocks } from '../../land/kit/rocks';
import { rockSpots } from './rockSpots';
import { shade } from './shade';
export { rockSpots };

export function drawRocks(ctx) {
  const spots = ctx.prepared?.rocks || rockSpots();
  const RK = scatterRocks(scene, 'isleRocks', spots, { kinds: 4, seed: 7, col: [.72, .68, .58], tex: ctx.KM.textures.rock });
  RK.meshes.forEach(m => { m.receiveShadows = true; });
  return { meshes: RK.meshes, update: shade([RK.mat], { k: 1.9 }), spots: spots.length };
}
