// @ts-nocheck
// The port island on a sea battle's horizon, drawn from the raid map with the raid's own kit. Each part is built once,
// in the map's own frame (x east, z south, the sea north), and handed back as meshes for game/port.ts to hang under its
// node (which places and turns the island for each battle), with an update(t, cam) for anything that moves.
//   ground.ts: the heightfield and its photo ground   coast.ts: cliffs, caves, shallows, sand, surf, the river
//   town.ts: the town and its forts                   plants.ts: jungle, palms, scrub
import { scene } from '../core';
import { kitMaterials } from '../../land/kit/materials';
import { drawGround } from './ground';
import { drawCoast } from './coast';
import { drawTown } from './town';
import { drawPlants } from './plants';

/** Build the island under root. prepared: data worked out ahead (a worker), or null to work it out here. */
export function drawIsland(root, prepared = null) {
  const t0 = performance.now(), ms = {}, parts = {}, meshes = [];
  const ctx = { root, prepared, KM: kitMaterials(scene) };
  for (const [name, fn] of Object.entries({ ground: drawGround, coast: drawCoast, town: drawTown, plants: drawPlants })) {
    const t = performance.now();
    try { parts[name] = fn(ctx); } catch (e) { console.error('port island: ' + name, e); parts[name] = { meshes: [] }; }
    ms[name] = Math.round(performance.now() - t);
    for (const m of parts[name].meshes) { if (!m) continue; if (!m.parent) m.parent = root; m.isPickable = false; meshes.push(m); } }
  const update = (t, cam) => { for (const p of Object.values(parts)) if (p.update) p.update(t, cam); };
  return { meshes, parts, update, ms: Math.round(performance.now() - t0), msBy: ms, KM: ctx.KM };
}
