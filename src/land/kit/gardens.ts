// Town planting shares the existing instance batches and their wind, shadows and LOD.
type Site = { x: number, z: number, s?: number, kind: string, height?: number };
type Fixture = { x: number, z: number, radius: number };
type MapData = typeof import('../terrain');

export function plantTown(M: MapData, town: { plants: Site[], fixtures: Fixture[] },
  trees: ReturnType<typeof import('./trees').treeKit>, put: (...args: any[]) => void) {
  let seed = 779;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const choose = <T>(a: T[]) => a[Math.floor(random() * a.length)];
  const crowns: Fixture[] = [];
  const tints = [[1.29,1.06,.86,1], [1.04,1.03,1.13,1], [1.21,1.11,1.06,1], [1.36,1.12,.93,1]];
  const low = (x: number, z: number, s: number, lift = 0) => {
    const fan = random() < .56;
    put(choose(fan ? trees.under : trees.bush), x, z, s, s * (.73 + random() * .46), .1, choose(tints), lift - .06);
  };
  const tree = (x: number, z: number, s: number, kind: string) => {
    const palm = kind === 'plaza' || kind === 'palm';
    const shape = palm ? choose(trees.palm) : trees.broad[kind === 'fruit' ? 3 : 0];
    put(shape, x, z, s, s * (palm ? 1 : 1.16), palm ? .16 : .07, choose(tints));
    crowns.push({ x, z, radius: (palm ? 2.25 : kind === 'fruit' ? 2 : 3.3) * s });
  };
  for (const { x, z, s, kind, height } of town.plants) {
    if (kind === 'window') {
      put(choose(trees.bush), x, z, .54, .48, 0, choose(tints), height - M.hAt(x,z) - .15);
      continue;
    }
    // Raise fruit canopies above patio walls so the gardens still read
    // from the overhead camera. Keep a tighter crown in these small lots.
    if (kind === 'fruit') {
      put(trees.broad[0], x, z, .85*s, 1.18*s, .05, choose(tints));
      crowns.push({x,z,radius: 2.7*s});
    } else tree(x, z, kind === 'palm' ? s*1.17 : s, kind);
    const bed = kind === 'plaza' || kind === 'shade';
    for (let j = 0; j < (bed ? 9 : 4); j++) {
      const a = j * 2.4, d = .54 + random() * .48;
      low(x + Math.cos(a) * d, z + Math.sin(a) * d, (bed ? .87 : .52) + random() * .48, bed ? .65 : 0);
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
      if (Math.abs(along) < 3 && !axis && side === f.dz) continue;
      if (M.coastD(x,z) > 3 && Math.abs(M.hAt(x,z) - M.hAt(f.x,f.z)) < 4 && M.streetD(x,z) > 0)
        low(x,z,.86 + random() * 1.12);
    }
  }

  // Keep trunks out of roads, loot approaches, the battery and pier heads.
  const piers = [M.QUAY, ...M.PIERS];
  const available = (x: number, z: number, pad: number, curb = false) =>
    M.streetD(x,z) > (curb ? -1.55 : pad * .4) && Math.hypot(x - M.PLAZA.x, z - M.PLAZA.z) > M.PLAZA.r + 2
    && M.coastD(x,z) > 2 && M.hAt(x,z) > .65
    && !piers.some(p => z < p.z1 + 7 && Math.abs(x - p.x) < p.w / 2 + 2)
    && !town.fixtures.some(p => Math.hypot(x - p.x, z - p.z) < p.radius + pad)
    && !M.BUILDINGS.some(b => {
      const d = b.kind === 'fort' ? 9 : pad;
      return (Math.abs(x - b.x) < b.w / 2 + d && Math.abs(z - b.z) < b.d / 2 + d)
        || Math.hypot(x - b.doorX, z - b.doorZ) < 2.4 + pad;
    });
  // A broken fringe of coconut palms on the waterfront, fruit and shade
  // trees in the gaps between blocks, deeper groves behind the outskirts.
  const cap = crowns.length + 145;
  for (let i = 0; i < 2500 && crowns.length < cap; i++) {
    const x = random() * 238 - 119, z = i < 400 ? -57 + random() * 16 : -50 + random() * 150;
    const palm = random() < (z < -39 ? .83 : .36);
    const kind = palm ? 'palm' : random() < .43 ? 'fruit' : 'shade';
    const s = .8 + random() * .42;
    if (!available(x, z, palm ? 1.35 : kind === 'fruit' ? 1.8 : 2.8)) continue;
    if (crowns.some(p => Math.hypot(x - p.x,z - p.z) < p.radius + (palm ? 2.6 : 3.1))) continue;
    tree(x,z,s,kind);
    for (let j = 0; j < 6; j++) {
      const a = random() * Math.PI * 2, d = .6 + random() * 2.5;
      const u = x + Math.cos(a) * d, v = z + Math.sin(a) * d;
      if (available(u,v,.6)) low(u,v,.7 + random() * .85);
    }
  }

  // Break up the old grid with occasional trees at the edge of wide
  // streets. A second road at a crossing, a door or a stall takes priority.
  for (const road of M.STREETS) {
    if (road.w < 6) continue;
    const [a,b] = road.pts, dx = b.x-a.x, dz = b.z-a.z, L = Math.hypot(dx,dz);
    let last = -20;
    for (let d = 6; d < L-5; d += 3.1) {
      if (d-last < 12 || random() < .3) continue;
      const off = (random() < .5 ? -1 : 1) * (road.w/2 - .93);
      const x = a.x+(dx*d - dz*off)/L, z = a.z+(dz*d + dx*off)/L;
      if (!available(x,z,1.6,true) || crowns.some(c => Math.hypot(c.x-x,c.z-z) < c.radius+3)) continue;
      if (M.STREETS.some(s => s !== road && Math.abs(x - (s.pts[0].x+s.pts[1].x)/2) < (Math.abs(s.pts[1].x-s.pts[0].x)+s.w)/2+1
        && Math.abs(z - (s.pts[0].z+s.pts[1].z)/2) < (Math.abs(s.pts[1].z-s.pts[0].z)+s.w)/2+1)) continue;
      tree(x,z,.93 + .27*random(),random() < .58 ? 'palm' : 'shade');
      for (const k of [-1,1]) low(x + k*.69*dx/L,z + k*.69*dz/L,.84,.09);
      last = d;
    }
  }
}
