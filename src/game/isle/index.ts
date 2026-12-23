// @ts-nocheck
// The port island on a sea battle's horizon, drawn from the raid map with the raid's own kit. Each part is built once,
// in the map's own frame (x east, z south, the sea north), and handed back as meshes for game/port.ts to hang under its
// node (which places and turns the island for each battle), with an update(t, cam) for anything that moves.
//   ground.ts: the heightfield and its photo ground   coast.ts: cliffs, caves, shallows, sand, surf, the river
//   town.ts: the town and its forts                   plants.ts: jungle, palms, scrub
import { scene } from '../core';
import { kitMaterials } from '../../land/kit/materials';
import { Q } from '../../render/quality';
import { drawGround } from './ground';
import { drawCoast } from './coast';
import { drawRocks } from './rocks';
import { drawTown } from './town';
import { drawPlants } from './plants';

/** The parts, in the order they are built. */
const PARTS = { ground: drawGround, coast: drawCoast, rocks: drawRocks, town: drawTown, plants: drawPlants };
function start(root, prepared) { const t = performance.now(), KM = kitMaterials(scene); return { root, prepared, KM, ms: { mats: Math.round(performance.now() - t) }, parts: {}, meshes: [] }; }
function buildPart(ctx, name) {
  const t = performance.now();
  try { ctx.parts[name] = PARTS[name](ctx); } catch (e) { console.error('port island: ' + name, e); ctx.parts[name] = { meshes: [] }; }
  ctx.ms[name] = Math.round(performance.now() - t);
  for (const m of ctx.parts[name].meshes) { if (!m) continue; if (!m.parent) m.parent = ctx.root; m.isPickable = false; ctx.meshes.push(m); }
}
function finish(ctx) {
  if (!RAW) tune(ctx.meshes);
  veil(ctx.meshes);
  const { parts, meshes } = ctx, update = (t, cam) => { for (const p of Object.values(parts)) if (p.update) p.update(t, cam); };
  return { meshes, parts, update, ms: Object.values(ctx.ms).reduce((a, b) => a + b, 0), msBy: ctx.ms, KM: ctx.KM };
}
/* ---------- the air between ---------- */
// The battle's own haze (light.ts) is kept thin so that ships a kilometre off stay crisp; land needs more, or an island a mile
// away stands as sharp as one alongside. So hers is thickened by VEIL, on top of whatever haze the day has (little is added in a
// storm, whose haze is thick already), and it clears as you stand in toward her.
const VEIL = .0004;
function veil(meshes) {
  const all = new Set(); for (const m of meshes) for (const c of [m, ...(m.getChildMeshes ? m.getChildMeshes(false) : [])]) if (c.material) all.add(c.material);
  for (const m of all) m.onBindObservable.add(() => { const e = m._activeEffect || m.getEffect?.(); if (!e || !scene.fogEnabled) return;
    const up = Math.max(0, scene.activeCamera?.globalPosition.y || 0), v = VEIL * 500 / (500 + up);   // (thinned with height, as light.ts does)
    e.setFloat4('vFogInfos', scene.fogMode, scene.fogStart, scene.fogEnd, Math.hypot(scene.fogDensity, v)); });
}
/* ---------- what the island costs to draw ---------- */
// The battle's sun shadows (game/lighting.ts) are cast only by ships, and no ship ever comes onto the island (port.ts
// ground() keeps them off her shoals): an island mesh receiving them would only pay for the shadow-map lookups (three
// cascades, filtered) on every pixel of her, for nothing. ?isleraw in the address leaves the meshes as the parts made
// them (for measuring what this saves).
const RAW = typeof location !== 'undefined' && /[?&]isleraw\b/.test(location.search);
// Details too small to read from further off stop being drawn there (each its own draw call, and triangles): by name
// below, or m.metadata.isleFar (metres) set by the part that made it, overriding these. The quality level pulls them in
// (render/quality.ts lod), as the plants' levels are.
const FAR = { isleTroops: 650, kTownIron: 700, kTownRubble: 700, kTownCobbles: 900 };
let tuned = [];
function tune(meshes) {
  // no shadows on her (only the ships cast, and none reaches her); and two lights at most, the sun and the sky: the night
  // battle's gun lamp is a third light, and a few of the kit's shaders (leaves, rocks) fail to link with it under WebGL
  const lit = m => { m.receiveShadows = false; if (m.material) m.material.maxSimultaneousLights = 2; };
  for (const m of meshes) { lit(m); for (const c of m.getChildMeshes ? m.getChildMeshes(false) : []) lit(c); }
  if (!tuned.length) Q.onChange(() => farCull(tuned));
  tuned = meshes; farCull(meshes);
}
function farCull(meshes) {
  for (const m of meshes) { const d = m.metadata?.isleFar ?? FAR[m.name]; if (!d || m.hasThinInstances || m.alwaysSelectAsActiveMesh) continue;
    for (const L of m.getLODLevels().slice()) m.removeLODLevel(L.mesh);
    m.addLODLevel(d / (Q.cur.lod || 1), null); }
}
/** Build the island under root, all at once. prepared: data worked out ahead (a worker), or null to work it out here. */
export function drawIsland(root, prepared = null) {
  const ctx = start(root, prepared); for (const name in PARTS) buildPart(ctx, name); return finish(ctx);
}
/** The same, one part at a time with the page free to draw a frame between parts; done(island) when it is all built.
 *  island.ms is the main thread's time for the parts (not counting the frames between them). */
export function drawIslandSliced(root, prepared, done) {
  const ctx = start(root, prepared), names = Object.keys(PARTS); let i = 0;
  const step = () => { buildPart(ctx, names[i++]); if (i < names.length) setTimeout(step, 0); else done(finish(ctx)); };
  setTimeout(step, 0);
}
