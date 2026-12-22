// @ts-nocheck
import { buildDoors } from './doors';
import { toMesh } from './mesh';
import { townData } from './townData';

/** opt.far: the town as a ship sees it (townData's far version); prepared data must have been made with the same opt. */
export function buildTown(scene, M, mats, prepared = null, opt = undefined) {
  const { batches, posts, flags, towers, patios, plants, fixtures, entrances, solids } = prepared || townData(M, opt);
  const { PL, TL, WD, ST, RB, CB, TH, IR, DK, GL, CL } = batches;
  for (const post of posts) post.fort = M.FORTS[post.fort];
  for (const flag of flags) flag.f = M.FORTS[flag.f];
  const meshes = [], add = (T, name, mat) => { const m = toMesh(T, name, scene, mat); if (m) { m.receiveShadows = true; meshes.push(m); } return m; };
  add(PL, 'kTownPlaster', mats.plaster); add(TL, 'kTownTiles', mats.tiles); add(WD, 'kTownWood', mats.wood); add(ST, 'kTownStone', mats.stone); add(RB, 'kTownRubble', mats.rubble);
  const cob = add(CB, 'kTownCobbles', mats.cobble); if (cob) { cob.material.zOffset = -1; }
  add(TH, 'kTownThatch', mats.thatch); add(IR, 'kTownIron', mats.iron); add(DK, 'kTownDark', mats.dark); add(GL, 'kTownGlow', mats.glow); add(CL, 'kTownCloth', mats.cloth);
  const tris = [PL, TL, WD, ST, RB, CB, TH, IR, DK, GL, CL].reduce((s, T) => s + T.i.length / 3, 0);
  const doors = opt?.far ? null : buildDoors(scene, M.BUILDINGS, entrances, mats.wood);
  if (doors) meshes.push(doors.mesh);
  return { meshes, doors, posts, flags, towers, tris, patios, plants, fixtures, solids, casters: meshes.filter(m => m !== cob) };
}
