// @ts-nocheck
// Where the port island's boulders go (game/isle/rocks.ts draws them; game/isle/jobs.ts works the spots out in the
// worker): free of Babylon's scene and the DOM.
import { ISLE } from '../../land/kit/island';
import { footRocks } from '../../land/kit/cliffFoot';

const { RING, hAt, coastD } = ISLE;

/** Where the boulders go: plain { x, y, z, s, sy, tilt, tint } spots in the map's frame (a worker can work them out). */
export function rockSpots() {
  const spots = []; let s4 = 4111; const q = () => (s4 = (s4 * 16807) % 2147483647) / 2147483647;
  // at the cliffs' feet, the caves' mouths and the cliffs' ends: the raid's own heaps (land/kit/cliffFoot.ts), fewer and larger
  spots.push(...footRocks(ISLE, { dens: .32, big: 1.5 }));
  /* off the points: wherever the shore juts out to sea (little land in a ring round it), a scatter of rocks in the shallows */
  let acc = 0;
  for (let i = 0; i < RING.length; i++) { const A = RING[i], B = RING[(i + 1) % RING.length], L = Math.hypot(B.x - A.x, B.z - A.z);
    for (let s = (acc % 22); s < L; s += 22) { const x = A.x + (B.x - A.x) * s / L, z = A.z + (B.z - A.z) * s / L;
      let land = 0; for (let a = 0; a < 12; a++) if (coastD(x + Math.cos(a * .5236) * 45, z + Math.sin(a * .5236) * 45) > 0) land++;
      if (land > 4 || q() > .7) continue;
      const nx = (B.z - A.z) / L, nz = -(B.x - A.x) / L;   // (outward: the land is on the right going round)
      for (let k = 0; k < 3; k++) { const o = -2 + q() * 18, t = (q() - .5) * 16, px = x + nx * o - nz * t, pz = z + nz * o + nx * t, sc = 1 + q() * 2.2, h = hAt(px, pz);
        if (h < -3.5) continue; spots.push({ x: px, y: Math.max(h, -1.3) - .3 * sc, z: pz, s: sc, sy: sc * (.55 + q() * .45), tilt: .6 }); } }
    acc += L; }
  return spots;
}
