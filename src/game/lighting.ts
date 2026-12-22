// @ts-nocheck
// Image-based light from the sky and the sun's shadows.
// The sky dome is rendered once into a cube map that PBR materials (hulls, spars, sails) use for
// ambient light and reflections, so the ships take the same colours as the sky and sea around them.
// A cascaded shadow map from the sun lets sails shade the deck and hulls shade themselves.
import { Q, bindShadows } from '../render/quality';
import { warm } from '../render/warm';
import { B, V3, C3, scene } from './core';
import { sky } from './world';
import { hemi, sun, cam, gunCam } from './camera';
import { reapplyLight } from './light';

export let shadows = null, probe = null;

export function setupLighting(ships) {
  // sky -> environment cube, prefiltered on the GPU for the roughness levels PBR needs
  probe = new B.ReflectionProbe('skyProbe', 128, scene, true, true);
  probe.renderList.push(sky); probe.cubeTexture.renderParticles = false;   // (smoke and spray were drawn into all six sides as well)
  probe.refreshRate = B.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  probe.cubeTexture.realTimeFiltering = true;
  probe.cubeTexture.realTimeFilteringQuality = B.Constants.TEXTURE_FILTERING_QUALITY_LOW;
  scene.environmentTexture = probe.cubeTexture;
  scene.environmentIntensity = .9;
  hemi.intensity = .18; // the old fill light now only lifts the StandardMaterial bits (flags, shot)
  reapplyLight();

  // sun shadows: three cascades over the near 600 m, enough for both fleets in close action
  sun.position = sun.direction.scale(-400);
  const sg = new B.CascadedShadowGenerator(Q.cur.shadow, sun);
  Object.assign(sg, { numCascades: Q.cur.cascades, lambda: .85, shadowMaxZ: 600, stabilizeCascades: true, autoCalcDepthBounds: false,
    usePercentageCloserFiltering: true, filteringQuality: B.ShadowGenerator.QUALITY_MEDIUM, bias: .004, normalBias: .02, darkness: .25 });
  bindShadows(scene, sg, { cascades: false });   // map size live; the cascade count at the next battle's start (battleShadows)
  sg.cascadeBlendPercentage = .1; shadows = sg;
  // The list of what casts must never be empty: Babylon compiles every material without shadows while it is, and marks
  // every mesh in the scene to be worked out again when the first caster arrives or the last one leaves. Pulled back past
  // SHADOW_OUT there was none, so each zoom in (and out again) stopped the game. One speck that is never drawn keeps it.
  const keep = new B.Mesh('shadowKeep', scene), vd = new B.VertexData();
  vd.positions = [0, 0, 0, 0, .01, 0, .01, 0, 0]; vd.indices = [0, 1, 2]; vd.normals = [0, 0, 1, 0, 0, 1, 0, 0, 1]; vd.applyToMesh(keep);
  keep.parent = ships[0].root; keep.isPickable = keep.isVisible = false; sg.getShadowMap().renderList.push(keep);
  for (const s of ships) for (const m of s.root.getChildMeshes(false)) if (m !== keep) addShadow(m);
  shipList = ships;
}
/** Every ship casts, near or far, until shadowLOD next looks (rehearse.ts: the first time a ship casts, more has to be built). */
export function allCast() { if (!shadows) return; const map = shadows.getShadowMap(), all = new Set(map.renderList);
  for (const s of shipList) { s._shadow = true; for (const m of s.root.getChildMeshes(false)) if (casts(m)) all.add(m); }
  map.renderList = [...all]; shadowT = 0; }
/** At the start of a battle (game.ts): take the quality level's number of cascades, if it has changed since the last. Every
 *  shadowed material needs new shaders for it, which stopped the game when it was done the moment quality dropped. */
export function battleShadows() {
  if (!shadows || shadows.numCascades === Q.cur.cascades) return;
  shadows.numCascades = Q.cur.cascades;
  warm(shipList.filter(s => !s.gone).flatMap(s => s.root.getChildMeshes(false)).filter(m => m.isEnabled(false) && m.getTotalVertices()));
}
/** Only ships near the camera cast shadows: a ship is drawn again for every cascade it falls in, so in a fleet action
 *  this saves most of the shadow work, and beyond a few hundred metres the shadows are too small to see. She keeps them a
 *  little further out than she gains them, so a camera resting near the line doesn't switch her back and forth. */
const SHADOW_IN = 380, SHADOW_OUT = 430;
let shipList = [], shadowT = 0;
export function shadowLOD(dt, cam) {
  if (!shadows || (shadowT -= dt) > 0) return; shadowT = .5;
  const cp = cam.globalPosition, drop = new Set(), join = [];
  for (const s of shipList) { const near = !s.gone && V3.Distance(cp, s.root.position) < (s._shadow ? SHADOW_OUT : SHADOW_IN);
    if (s._shadow === near) continue; s._shadow = near;
    for (const m of s.root.getChildMeshes(false)) if (casts(m)) near ? join.push(m) : drop.add(m); }
  if (!join.length && !drop.size) return;
  const map = shadows.getShadowMap(), now = map.renderList, have = new Set(now);
  const next = now.filter(m => !drop.has(m)); for (const m of join) if (!have.has(m)) next.push(m);
  map.renderList = next;   // (one change, not one for each mesh)
}

/** What may cast the sun's shadow: not ropes (a line system's 1-px lines drawn into a 1024 shadow map come out as
 *  fat soft bars that lay a lattice over the sails), nor what is marked metadata.noShadow (pennant, ensign, jack). */
const casts = m => m.name !== 'shadowKeep' && !!m.getTotalVertices?.() && !(m instanceof B.LinesMesh) && !m.metadata?.noShadow;

/** Cast and receive the sun's shadow (for meshes made after setup, e.g. sails rebuilt). */
export function addShadow(m) {
  if (!m.getTotalVertices?.() || m instanceof B.LinesMesh) return;
  if (casts(m)) shadows?.addShadowCaster(m, false); m.receiveShadows = true;
}
