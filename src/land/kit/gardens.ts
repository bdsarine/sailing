// Town planting shares the existing instance batches and their wind, shadows and LOD.
// planTown decides where everything grows (townData runs it with the houses, in the worker, and hands the trunks to the
// walkers' map); plantTown then only sets the copies out. Trees stand in yards, in gardens and along the town's edge:
// none on the paving or in the square, none before a door, and no crown through a roof.
type Site = { x: number, z: number, s?: number, kind: string, height?: number };
type Fixture = { x: number, z: number, radius: number };
type MapData = typeof import('../terrain');
/** One plant: its set in the tree kit (k, and v 0..1 for which of the set), place, width and height scale, lean, tint, lift. */
export type Plant = { k: 'palm' | 'round' | 'small' | 'under' | 'bush', v: number, x: number, z: number, s: number, h: number, tilt: number, tint: number, lift?: number };

const TINTS = [[1.29,1.06,.86,1], [1.04,1.03,1.13,1], [1.21,1.11,1.06,1], [1.36,1.12,.93,1]];
/** The crowns at scale 1 (kit/trees.ts): how far they reach, their underside at the rim and in the middle, the trunk. */
const CROWN = {
  palm: { r: 4, rim: 7.4, mid: 9.9, trunk: .5 }, round: { r: 4, rim: 5.4, mid: 3, trunk: .7 }, small: { r: 2.8, rim: 3.1, mid: 1.6, trunk: .4 },
};
/** The square, wall to wall: open ground, nothing growing in it or hanging over it. */
const SQUARE = 24;

/** roof(x, z): the height of the roof over a point (-1e9 where there is none). solid: tells the walkers about a trunk. */
export function planTown(M: MapData, sites: Site[], fixtures: Fixture[], roof: (x: number, z: number) => number, solid: (x: number, z: number, w: number) => void): Plant[] {
  let seed = 779;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const tint = () => Math.floor(random() * TINTS.length);
  const out: Plant[] = [], crowns: Fixture[] = [];
  const onSquare = (x: number, z: number, pad: number) => Math.abs(x - M.PLAZA.x) < SQUARE + pad && Math.abs(z - M.PLAZA.z) < SQUARE + pad;
  const tracks = [M.LANE, M.ROAD, M.TRAIL];
  const trackD = (x: number, z: number) => Math.min(...tracks.map(L => Math.min(...L.slice(1).map((b, i) => {
    const a = L[i], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
  }))));
  const walled = (x: number, z: number, pad: number) => M.BUILDINGS.some(b => Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad);
  // the paving runs 1.2 m out past a street's edge
  const low = (x: number, z: number, s: number, lift = 0) => {
    const fan = random() < .56, v = random(), h = s * (.73 + random() * .46), c = tint();
    if (M.streetD(x, z) < 1.2 + .5 * s || onSquare(x, z, .5) || roof(x, z) > -1e8) return;
    out.push({ k: fan ? 'under' : 'bush', v, x, z, s, h, tilt: .1, tint: c, lift: lift - .06 });
  };
  // does a crown this size stand clear of every roof about it, and of the square?
  const fits = (k: 'palm' | 'round' | 'small', x: number, z: number, s: number, h: number) => {
    const C = CROWN[k], g = M.hAt(x, z);
    if (onSquare(x, z, C.r * s) || roof(x, z) > g) return false;
    for (const f of [.4, .7, .95]) for (let j = 0; j < 12; j++) {
      const a = j * Math.PI / 6, R = C.r * s * f;
      if (roof(x + Math.cos(a) * R, z + Math.sin(a) * R) > g + (C.mid + (C.rim - C.mid) * f * f) * h) return false;
    }
    return true;
  };
  const grow = (k: 'palm' | 'round' | 'small', x: number, z: number, s: number, h: number) => {
    out.push({ k, v: random(), x, z, s, h, tilt: k === 'palm' ? .06 : .07, tint: tint() });
    crowns.push({ x, z, radius: CROWN[k].r * s * .8 });
    solid(x, z, CROWN[k].trunk * s);
  };

  // the trees of the walled yards and courtyards the houses asked for: the biggest that has room under the open sky
  for (const { x, z, s = 1, kind, height = 0 } of sites) {
    if (kind === 'window') {
      out.push({ k: 'bush', v: random(), x, z, s: .54, h: .48, tilt: 0, tint: tint(), lift: height - M.hAt(x,z) - .15 });
      continue;
    }
    // Fruit canopies raised above the patio walls, so the gardens still read from the overhead camera.
    const sizes: ['palm' | 'round' | 'small', number, number][] = [['round', .85, 1.18], ['round', .68, 1.05], ['small', 1.05, 1.35], ['small', .85, 1.15], ['small', .65, .9]];
    if (kind === 'palm') sizes.unshift(['palm', 1.12, 1.12], ['palm', .95, 1.08], ['palm', .8, 1]);
    const size = sizes.find(([k, w, h]) => fits(k, x, z, s * w, s * h));
    if (size) grow(size[0], x, z, s * size[1], s * size[2]);
    for (let j = 0; j < 4; j++) {
      const a = j * 2.4, d = .54 + random() * .48;
      low(x + Math.cos(a) * d, z + Math.sin(a) * d, .52 + random() * .48);
    }
  }

  // Scrub gathers along sheltered fort walls, leaving the gate ramps and
  // main faces of the bastions exposed. Reject positions on cliff edges.
  for (const f of M.FORTS) {
    for (let j = 0; j < 70; j++) {
      const axis = j % 2, side = random() < .5 ? -1 : 1;
      const along = (random() - .5) * ((axis ? f.d : f.w) - 8);
      const margin = 1.9 + random() * 2.2;
      const x = f.x + (axis ? side * (f.w / 2 + margin) : along);
      const z = f.z + (axis ? along : side * (f.d / 2 + margin));
      if (Math.abs(along) < 4 && side === (axis ? f.dx : f.dz)) continue;
      if (M.coastD(x,z) > 3 && Math.abs(M.hAt(x,z) - M.hAt(f.x,f.z)) < 4)
        low(x,z,.86 + random() * 1.12);
    }
  }

  // Keep trunks out of roads, off the ground before doors, loot approaches, the battery and pier heads.
  const piers = [M.QUAY, ...M.PIERS];
  const available = (x: number, z: number, pad: number) =>
    M.kindAt(x,z) === 5 && M.streetD(x,z) > 1.3 + pad && trackD(x,z) > 3 + pad
    && M.coastD(x,z) > 2.5 && M.hAt(x,z) > .65 && M.riverAt(x,z).d > M.riverAt(x,z).hw + 3
    && !M.BRIDGES.some(b => Math.hypot(x - b.x, z - b.z) < b.len / 2 + 6)
    && !piers.some(p => z < p.z1 + 7 && Math.abs(x - p.x) < p.w / 2 + 2)
    && !fixtures.some(p => Math.hypot(x - p.x, z - p.z) < p.radius + pad)
    && !walled(x, z, pad) && !M.FORTS.some(f => Math.abs(x - f.x) < f.w / 2 + 9 && Math.abs(z - f.z) < f.d / 2 + 9)
    && !M.BUILDINGS.some(b => b.kind !== 'row' && Math.abs((x - b.x) * b.dz - (z - b.z) * b.dx) < 2 + pad   // the way up to a door
      && (o => o > 0 && o < 9 + pad)((x - b.x) * b.dx + (z - b.z) * b.dz - (b.dx ? b.w : b.d) / 2));
  // A broken fringe of coconut palms on the waterfront, fruit and shade
  // trees in the gaps between blocks, deeper groves behind the outskirts.
  const cap = crowns.length + 250;
  for (let i = 0; i < 6500 && crowns.length < cap; i++) {
    const x = random() * 300 - 150, z = i < 700 ? -60 + random() * 18 : -52 + random() * 176;
    const palm = random() < (z < -39 ? .83 : .3), kind = palm ? 'palm' : random() < .5 ? 'small' : 'round';
    const s = (palm ? .86 : .8) + random() * .42, h = s * (palm ? 1 : 1.12);
    if (!available(x, z, kind === 'round' ? 1.2 : .8) || !fits(kind, x, z, s, h)) continue;
    if (crowns.some(p => Math.hypot(x - p.x,z - p.z) < p.radius + CROWN[kind].r * s * .7)) continue;
    grow(kind,x,z,s,h);
    for (let j = 0; j < 5; j++) {
      const a = random() * Math.PI * 2, d = .6 + random() * 2.5;
      const u = x + Math.cos(a) * d, v = z + Math.sin(a) * d;
      if (available(u,v,.3)) low(u,v,.7 + random() * .85);
    }
  }
  return out;
}

export function plantTown(M: MapData, town: { plants: Plant[] },
  trees: ReturnType<typeof import('./trees').treeKit>, put: (...args: any[]) => void) {
  const from = <T>(a: T[], v: number) => a[Math.floor(v * a.length)];
  for (const p of town.plants) {
    const shape = p.k === 'round' ? trees.broad[0] : p.k === 'small' ? trees.broad[3] : from(trees[p.k], p.v);
    put(shape, p.x, p.z, p.s, p.h, p.tilt, TINTS[p.tint], p.lift);
  }
}
