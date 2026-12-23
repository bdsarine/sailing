// @ts-nocheck
// The raid's shadows: Babylon's cascades (three slices of the view, each with a shadow picture of its own), each drawn with only what
// can throw a shadow into it. Babylon draws everything that casts into every one. What is left out here lies wholly beside
// the picture, so the shadows are the same.
import { B } from '../game/core';

export class LandShadows extends B.CascadedShadowGenerator {
  _initializeShadowMap() { super._initializeShadowMap(); const map = this._shadowMap;   // (made anew when its size changes)
    if (map) map.getCustomRenderList = (i, list, n) => this.castersIn(i, list, n); }
  castersIn(i, list, n) {
    const V = this._viewMatrices?.[i]?.m, a = this._cascadeMinExtents[i], b = this._cascadeMaxExtents[i]; if (!V || !a || !b) return null;
    const out = (this.lists ??= [])[i] ??= []; out.length = 0;
    for (let k = 0; k < n; k++) { const m = list[k];
      if (!m.isEnabled() || !m.isVisible || m.hasThinInstances && !m.thinInstanceCount) continue;
      // (men, plants and boats are drawn as many copies of one mesh, whose own bounds say nothing of where they are)
      if (!m.hasThinInstances && !m.alwaysSelectAsActiveMesh) { const s = m.getBoundingInfo().boundingSphere, c = s.centerWorld, r = s.radiusWorld;
        const x = V[0] * c.x + V[4] * c.y + V[8] * c.z + V[12], y = V[1] * c.x + V[5] * c.y + V[9] * c.z + V[13];
        if (x + r < a.x || x - r > b.x || y + r < a.y || y - r > b.y) continue; }
      out.push(m); }
    return out; }
}
