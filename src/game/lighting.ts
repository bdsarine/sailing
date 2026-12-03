// @ts-nocheck
// Image-based light from the sky and the sun's shadows.
// The sky dome is rendered once into a cube map that PBR materials (hulls, spars, sails) use for
// ambient light and reflections, so the ships take the same colours as the sky and sea around them.
// A cascaded shadow map from the sun lets sails shade the deck and hulls shade themselves.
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
  const sg = new B.CascadedShadowGenerator(1024, sun);
  Object.assign(sg, { numCascades: 3, lambda: .85, shadowMaxZ: 600, stabilizeCascades: true, autoCalcDepthBounds: false,
    usePercentageCloserFiltering: true, filteringQuality: B.ShadowGenerator.QUALITY_MEDIUM, bias: .004, normalBias: .02, darkness: .25 });
  sg.cascadeBlendPercentage = .1; shadows = sg;
  for (const s of ships) for (const m of s.root.getChildMeshes(false)) addShadow(m);
}

/** Cast and receive the sun's shadow (for meshes made after setup, e.g. sails rebuilt). */
export function addShadow(m) {
  if (!m.getTotalVertices?.()) return;
  shadows?.addShadowCaster(m, false); m.receiveShadows = true;
}
