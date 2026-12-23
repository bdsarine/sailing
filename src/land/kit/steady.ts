// @ts-nocheck
// Keeps a see-through strip's opacity and light within bounds. The beach's strips (sand, wet sand, swash, surf) fade by their
// vertices' alpha. Seen nearly edge-on from the sea, a strip is thinner than a pixel, and the graphics card reads the alpha a
// little outside the triangle, where it runs on far past 0 and 1. The picture is drawn in floating point, so nothing stopped it:
// each strip multiplied what lay under it, and one pixel came out bright enough for the bloom to turn into a white flash.
import { B } from '../../game/core';

class Steady extends B.MaterialPluginBase {
  constructor(m) { super(m, 'Steady', 180, { STEADY: false }); this._enable(true); }   // (after FoamLace, 170: the last word)
  prepareDefines(d) { d.STEADY = true; }
  getClassName() { return 'Steady'; }
  isCompatible() { return true; }
  getCustomCode(type, lang) { if (type !== 'fragment') return null; const v = lang === B.ShaderLanguage?.WGSL ? 'vec4f' : 'vec4';
    return { CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `#ifdef STEADY\ncolor = clamp(color, ${v}(0.), ${v}(4., 4., 4., 1.));\n#endif\n` }; }
}
export function steady(m) { try { if (m) new Steady(m); } catch (e) { console.warn('Unbounded strip:', e); } }
