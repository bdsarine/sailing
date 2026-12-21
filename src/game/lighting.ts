// @ts-nocheck
// Image-based light from the sky and the sun's shadows.
// The sky dome is rendered once into a cube map that PBR materials (hulls, spars, sails) use for
// ambient light and reflections, so the ships take the same colours as the sky and sea around them.
// A cascaded shadow map from the sun lets sails shade the deck and hulls shade themselves.
import { Q, bindShadows } from '../render/quality';
import { B, V3, C3, scene } from './core';
import { sky } from './world';
import { hemi, sun, cam, gunCam } from './camera';
import { reapplyLight } from './light';

export let shadows = null, probe = null;

export function setupLighting(ships) {
  // sky -> environment cube, prefiltered on the GPU for the roughness levels PBR needs
  probe = new B.ReflectionProbe('skyProbe', 128, scene, true, true);
  probe.renderList.push(sky);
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
  bindShadows(scene, sg);
  sg.cascadeBlendPercentage = .1; shadows = sg;
  for (const s of ships) for (const m of s.root.getChildMeshes(false)) addShadow(m);
  shipList = ships;
}
/** Only ships near the camera cast shadows: a ship is drawn again for every cascade it falls in, so in a fleet action
 *  this saves most of the shadow work, and beyond a few hundred metres the shadows are too small to see. */
let shipList = [], shadowT = 0;
export function shadowLOD(dt, cam) {
  if (!shadows || (shadowT -= dt) > 0) return; shadowT = .5;
  const list = shadows.getShadowMap().renderList, cp = cam.globalPosition;
  for (const s of shipList) { const near = !s.gone && V3.Distance(cp, s.root.position) < 380;
    if (s._shadow === near) continue; s._shadow = near;
    for (const m of s.root.getChildMeshes(false)) { const i = list.indexOf(m); if (near && i < 0 && casts(m)) list.push(m); else if (!near && i >= 0) list.splice(i, 1); } }
}

/** What may cast the sun's shadow: not ropes (a line system's 1-px lines drawn into a 1024 shadow map come out as
 *  fat soft bars that lay a lattice over the sails), nor what is marked metadata.noShadow (pennant, ensign, jack). */
const casts = m => !!m.getTotalVertices?.() && !(m instanceof B.LinesMesh) && !m.metadata?.noShadow;

/** Cast and receive the sun's shadow (for meshes made after setup, e.g. sails rebuilt). */
export function addShadow(m) {
  if (!m.getTotalVertices?.() || m instanceof B.LinesMesh) return;
  if (casts(m)) shadows?.addShadowCaster(m, false); m.receiveShadows = true;
}
