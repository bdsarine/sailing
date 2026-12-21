// @ts-nocheck
// The port island's rocks, with the raid's own boulders (land/kit/rocks.ts scatterRocks, the raid's rock texture): heaped
// at the cliffs' feet, tumbled at the sea caves' mouths, strewn off the points and at the ends of the cliffs where a beach
// begins, and a few sea stacks standing off the headlands. Sized to read from a ship 200-800 m off (a raid's pebbles would
// not show), and kept to a few hundred boulders.
import { scene } from '../core';
import { ISLE } from '../../land/kit/island';
import { scatterRocks } from '../../land/kit/rocks';

const { CLIFFS, RING, CLIFF_SET, cliffH, hAt, coastD } = ISLE;

/** Where the boulders go: plain { x, y, z, s, sy, tilt, tint } spots in the map's frame (a worker can work them out). */
export function rockSpots() {
  const spots = []; let s4 = 4111; const q = () => (s4 = (s4 * 16807) % 2147483647) / 2147483647;
  // a point s metres along a cliff's line, with the outward normal (toward the sea)
  const along = (c, s) => { let i = 0; while (i < c.len.length - 2 && c.len[i + 1] < s) i++;
    const A = c.line[i], B = c.line[i + 1], L = Math.hypot(B.x - A.x, B.z - A.z), t = Math.min(1, (s - c.len[i]) / L), x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t;
    let nx = -(B.z - A.z) / L, nz = (B.x - A.x) / L; if (coastD(x + nx * 4, z + nz * 4) > coastD(x - nx * 4, z - nz * 4)) { nx = -nx; nz = -nz; } return { x, z, nx, nz }; };
  for (const c of CLIFFS) {
    /* heaped at the cliff's foot: fallen blocks, half in the water, bigger under the high stretches */
    for (let s = 4; s < c.L - 4; s += 10 + q() * 7) { const H = cliffH(c, s); if (H < 3) continue; const p = along(c, s);
      for (let k = q() < .25 ? 2 : 1; k > 0; k--) { const o = -CLIFF_SET + 1.5 + q() * 7, sc = (1.4 + q() * 2.2) * (.7 + .3 * Math.min(1, H / 20)), t = (q() - .5) * 5;
        spots.push({ x: p.x + p.nx * o - p.nz * t, y: -1 + q() * .7, z: p.z + p.nz * o + p.nx * t, s: sc, sy: sc * (.6 + q() * .5), tilt: .5 }); } }
    /* tumbled blocks at the sea caves' mouths */
    for (const cv of c.caves || []) { const p = along(c, cv.at);
      for (let k = 0; k < 4; k++) { const t = (q() - .5) * cv.w * 1.4, o = 2 + q() * 6, sc = 1.2 + q() * 2.2;
        spots.push({ x: p.x - p.nz * t + p.nx * o, y: -.9 + q() * .6, z: p.z + p.nx * t + p.nz * o, s: sc, sy: sc * (.5 + q() * .5), tilt: .6 }); } }
    /* each end of the cliff, where the rock gives way to the beach: a spill of boulders onto the sand and into the shallows */
    for (const s0 of [c.taper * .6, c.L - c.taper * .6]) { const p = along(c, s0);
      for (let k = 0; k < 6; k++) { const o = -4 + q() * 12, t = (q() - .5) * 26, x = p.x + p.nx * o - p.nz * t, z = p.z + p.nz * o + p.nx * t, sc = .9 + q() * 1.8;
        spots.push({ x, y: Math.max(hAt(x, z), -1.4) - .25 * sc, z, s: sc, sy: sc * (.55 + q() * .4), tilt: .5 }); } }
    /* a sea stack or two off the highest stretch, standing in the white water */
    if (c.L > 160) { let best = 0, bs = 0; for (let s = 0; s < c.L; s += 10) { const H = cliffH(c, s); if (H > best) { best = H; bs = s; } }
      const p = along(c, bs + (q() - .5) * 40), n = 1 + (q() < .5 ? 1 : 0);
      for (let k = 0; k < n; k++) { const o = 14 + q() * 16 + k * 9, t = (q() - .5) * 20, sc = 3 + q() * 2.5;
        spots.push({ x: p.x + p.nx * o - p.nz * t, y: -1.6, z: p.z + p.nz * o + p.nx * t, s: sc, sy: sc * (1.6 + q() * .9), tilt: .25, tint: .8 + q() * .15 });
        spots.push({ x: p.x + p.nx * (o + 4) - p.nz * (t + 5), y: -1.2, z: p.z + p.nz * (o + 4) + p.nx * (t + 5), s: 1.6 + q(), sy: 1.4 + q(), tilt: .5 }); } }
  }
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

export function drawRocks(ctx) {
  const spots = ctx.prepared?.rocks || rockSpots();
  const RK = scatterRocks(scene, 'isleRocks', spots, { kinds: 4, seed: 7, col: [.72, .68, .58], tex: ctx.KM.textures.rock });
  RK.meshes.forEach(m => { m.receiveShadows = true; });
  return { meshes: RK.meshes, spots: spots.length };
}
