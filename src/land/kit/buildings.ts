// @ts-nocheck
import { buildDoors } from './doors';
import { toMesh } from './mesh';
import { townData } from './townData';

/** opt.far: the town as a ship sees it (townData's far version); prepared data must have been made with the same opt. */
export function buildTown(scene, M, mats, prepared = null, opt = undefined) {
  const { batches, posts, flags, towers, patios, plants, fixtures, entrances, solids } = prepared || townData(M, opt);
  const { PL, TL, WD, ST, RB, CB, TH, IR, DK, GL, CL, GW, GI } = batches;
  for (const post of posts) post.fort = M.FORTS[post.fort];
  for (const flag of flags) flag.f = M.FORTS[flag.f];
  const meshes = [], add = (T, name, mat) => { const m = toMesh(T, name, scene, mat); if (m) { m.receiveShadows = true; meshes.push(m); } return m; };
  add(PL, 'kTownPlaster', mats.plaster); add(TL, 'kTownTiles', mats.tiles); add(WD, 'kTownWood', mats.wood); add(ST, 'kTownStone', mats.stone); add(RB, 'kTownRubble', mats.rubble);
  const cob = add(CB, 'kTownCobbles', mats.cobble); if (cob) { cob.material.zOffset = -1; }
  add(TH, 'kTownThatch', mats.thatch); add(IR, 'kTownIron', mats.iron); add(DK, 'kTownDark', mats.dark); add(GL, 'kTownGlow', mats.glow); add(CL, 'kTownCloth', mats.cloth);
  // the forts' guns: two small meshes whose points can be moved, a gun at a time, as each runs in with its recoil
  const gw = GW && toMesh(GW, 'kTownGunWood', scene, mats.wood, true), gi = GI && toMesh(GI, 'kTownGunIron', scene, mats.iron, true);
  for (const m of [gw, gi]) if (m) { m.receiveShadows = true; meshes.push(m); }
  const parts = [[gw, GW, 'vw'], [gi, GI, 'vi']].filter(q => q[0]).map(([m, T, k]) => ({ m, k, home: T.p, now: T.p.slice() }));
  /** Stand these guns (of towers[].guns) back k metres from where they are run out. */
  const recoil = (guns, k) => { let moved = false; for (const g of guns) { if ((g.back || 0) === k) continue; g.back = k; moved = true;
      for (const { k: key, home, now } of parts) for (let i = g[key][0]; i < g[key][1]; i += 3) { now[i] = home[i] - g.nx * k; now[i + 2] = home[i + 2] - g.nz * k; } }
    if (moved) for (const { m, now } of parts) m.updateVerticesData('position', now); };
  const tris = [PL, TL, WD, ST, RB, CB, TH, IR, DK, GL, CL, GW, GI].reduce((s, T) => !T ? s : s + T.i.length / 3, 0);
  const doors = opt?.far ? null : buildDoors(scene, M.BUILDINGS, entrances, mats.wood);
  if (doors) meshes.push(doors.mesh);
  return { meshes, recoil, doors, posts, flags, towers, tris, patios, plants, fixtures, solids, casters: meshes.filter(m => m !== cob) };
}
