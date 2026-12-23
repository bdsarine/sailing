// @ts-nocheck
import { buildDoors } from './doors';
import { toMesh } from './mesh';
import { tiles } from './tiles';
import { townData } from './townData';

/** opt.far: the town as a ship sees it (townData's far version); prepared data must have been made with the same opt. */
export function buildTown(scene, M, mats, prepared = null, opt = undefined) {
  const { batches, posts, flags, towers, patios, plants, fixtures, entrances, ranges, solids } = prepared || townData(M, opt);
  const { PL, TL, WD, ST, RB, CB, TH, IR, DK, GL, CL, GW, GI } = batches;
  for (const post of posts) post.fort = M.FORTS[post.fort];
  for (const flag of flags) flag.f = M.FORTS[flag.f];
  const meshes = [], add = (T, name, mat) => { const m = toMesh(T, name, scene, mat, !opt?.far); if (m) { m.receiveShadows = true; meshes.push(...(!opt?.far && T.i.length > 60000 ? tiles(m, 90) : [m])); } return m; };
  const whole: any = {};   // (updatable ashore: a building the cannon break is taken out of them, kit/damage.ts)
  whole.PL = add(PL, 'kTownPlaster', mats.plaster); whole.TL = add(TL, 'kTownTiles', mats.tiles); whole.WD = add(WD, 'kTownWood', mats.wood); whole.ST = add(ST, 'kTownStone', mats.stone); whole.RB = add(RB, 'kTownRubble', mats.rubble);
  const cob = add(CB, 'kTownCobbles', mats.cobble); if (cob) { cob.material.zOffset = -1; }
  whole.TH = add(TH, 'kTownThatch', mats.thatch); whole.IR = add(IR, 'kTownIron', mats.iron); whole.DK = add(DK, 'kTownDark', mats.dark); whole.GL = add(GL, 'kTownGlow', mats.glow); whole.CL = add(CL, 'kTownCloth', mats.cloth);
  // the forts' guns: two small meshes whose points can be moved, a gun at a time, as each runs in with its recoil
  const gw = GW && toMesh(GW, 'kTownGunWood', scene, mats.wood, true), gi = GI && toMesh(GI, 'kTownGunIron', scene, mats.iron, true);
  for (const m of [gw, gi]) if (m) { m.receiveShadows = true; meshes.push(m); }
  const parts = [[gw, GW, 'vw'], [gi, GI, 'vi']].filter(q => q[0]).map(([m, T, k]) => ({ m, k, home: T.p, now: T.p.slice() }));
  /** Stand these guns (of towers[].guns) back k metres from where they are run out. */
  const recoil = (guns, k) => { let moved = false; for (const g of guns) { if (g.down || (g.back || 0) === k) continue; g.back = k; moved = true;
      for (const { k: key, home, now } of parts) for (let i = g[key][0]; i < g[key][1]; i += 3) { now[i] = home[i] - g.nx * k; now[i + 2] = home[i + 2] - g.nz * k; } }
    if (moved) for (const { m, now } of parts) m.updateVerticesData('position', now); };
  /** A gun whose rampart has gone from under it: k 0..1 of its fall, muzzle first, down the front of the wall to y. k 0: back in its place. */
  const topple = (g, k, y) => { g.down = k > 0; g.back = 0; const a = k * (1.1 + (g.x * 7 % 1)), c = Math.cos(a), s = Math.sin(a), out = k * 3.4;
    let y0 = 1e9; for (const { k: key, home } of parts) for (let i = g[key][0]; i < g[key][1]; i += 3) y0 = Math.min(y0, home[i + 1]);
    const fall = Math.max(0, y0 - y) * k * k;
    for (const { k: key, home, now } of parts) for (let i = g[key][0]; i < g[key][1]; i += 3) { const dx = home[i] - g.x, dz = home[i + 2] - g.z, f = dx * g.nx + dz * g.nz, h = home[i + 1] - y0, f2 = f * c + h * s, h2 = h * c - f * s;
      now[i] = home[i] + g.nx * (f2 - f + out); now[i + 1] = y0 + h2 - fall + k * .8; now[i + 2] = home[i + 2] + g.nz * (f2 - f + out); }
    for (const { m, now } of parts) m.updateVerticesData('position', now); };
  const tris = [PL, TL, WD, ST, RB, CB, TH, IR, DK, GL, CL, GW, GI].reduce((s, T) => !T ? s : s + T.i.length / 3, 0);
  const doors = opt?.far ? null : buildDoors(scene, M.BUILDINGS, entrances, mats.wood);
  if (doors) meshes.push(doors.mesh);
  return { meshes, whole, batches, ranges, worker: prepared?.worker, recoil, topple, doors, posts, flags, towers, tris, patios, plants, fixtures, solids, casters: meshes.filter(m => m !== cob) };
}
