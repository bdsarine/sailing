// @ts-nocheck
// Wind in the trees: a material plugin that bends a plant in world space, more the higher a vertex stands above the
// plant's root (the instance's own origin), with a slow sway, a gust on top, and a quick flutter of the leaves that grows
// toward the crown. Written for both shader languages (GLSL for WebGL 2, WGSL for WebGPU). Shadows stay still.
// Use: addSway(material, { bend, flutter, freq, base }). One clock for every plant: setSwayTime(t) each frame.
import { B } from '../../game/core';

let T = 0, DX = .8, DZ = .6, EX = 0, EY = 0, EZ = 0;
// globalThis.__swayDT shifts the wind's clock alone (the map tools use it to check that the plants move)
export function setSwayTime(t) { T = t + ((globalThis as any).__swayDT || 0); }
export function setSwayWind(x, z) { const L = Math.hypot(x, z) || 1; DX = x / L; DZ = z / L; }
/** The camera's position, for plants that shrink away with distance (addSway's fade). */
export function setSwayEye(x, y, z) { EX = x; EY = y; EZ = z; }

const GLSL = `
#ifdef SWAYFADE
{ vec3 o2 = finalWorld[3].xyz; float fk = 1. - smoothstep(swayF.x, swayF.y, distance(o2, swayE.xyz)); worldPos.xyz = o2 + (worldPos.xyz - o2) * fk; }
#endif
#ifdef SWAY
{ vec3 o = finalWorld[3].xyz; float hh = max(0., worldPos.y - o.y) + swayP.w; float ph = o.x * .11 + o.z * .07;
  float g = sin(swayT * .37 + ph * .3) * .5 + .5;
  float hb = min(hh, 10.) * (1. + max(0., hh - 10.) * .05); float b = swayP.x * hb * hb * .01 * (sin(swayT * 1.3 + ph) * .65 + sin(swayT * 2.3 + ph * 1.7) * .25 + .3 + g * .5);
  worldPos.x += b * swayD.x; worldPos.z += b * swayD.y; worldPos.y -= abs(b) * .08;
  float fl = swayP.y * min(hh, 8.) * sin(swayT * swayP.z + dot(worldPos.xyz, vec3(1.7, 2.3, 1.3))) * (.6 + g * .6);
  worldPos.xyz += vec3(fl, fl * .5, fl * .8); }
#endif
`;
const WGSL = `
#ifdef SWAYFADE
{ let o2 = finalWorld[3].xyz; let fk = 1. - smoothstep(uniforms.swayF.x, uniforms.swayF.y, distance(o2, uniforms.swayE.xyz)); worldPos = vec4f(o2 + (worldPos.xyz - o2) * fk, worldPos.w); }
#endif
#ifdef SWAY
{ let o = finalWorld[3].xyz; let hh = max(0., worldPos.y - o.y) + uniforms.swayP.w; let ph = o.x * .11 + o.z * .07;
  let g = sin(uniforms.swayT * .37 + ph * .3) * .5 + .5;
  let hb = min(hh, 10.) * (1. + max(0., hh - 10.) * .05); let b = uniforms.swayP.x * hb * hb * .01 * (sin(uniforms.swayT * 1.3 + ph) * .65 + sin(uniforms.swayT * 2.3 + ph * 1.7) * .25 + .3 + g * .5);
  let fl = uniforms.swayP.y * min(hh, 8.) * sin(uniforms.swayT * uniforms.swayP.z + dot(worldPos.xyz, vec3f(1.7, 2.3, 1.3))) * (.6 + g * .6);
  worldPos = vec4f(worldPos.x + b * uniforms.swayD.x + fl, worldPos.y - abs(b) * .08 + fl * .5, worldPos.z + b * uniforms.swayD.y + fl * .8, worldPos.w); }
#endif
`;
class SwayPlugin extends B.MaterialPluginBase {
  constructor(material, o) { super(material, 'Sway', 200, { SWAY: false, SWAYFADE: false }); this.o = o; this._enable(true); }
  prepareDefines(defines) { defines.SWAY = true; defines.SWAYFADE = !!this.o.fade; }
  getClassName() { return 'SwayPlugin'; }
  isCompatible() { return true; }
  getUniforms(lang) { return { ubo: [{ name: 'swayT', size: 1, type: 'float' }, { name: 'swayP', size: 4, type: 'vec4' }, { name: 'swayD', size: 4, type: 'vec4' }, { name: 'swayE', size: 4, type: 'vec4' }, { name: 'swayF', size: 4, type: 'vec4' }],
    vertex: lang === B.ShaderLanguage?.WGSL ? '' : '#ifdef SWAY\nuniform float swayT;\nuniform vec4 swayP;\nuniform vec4 swayD;\nuniform vec4 swayE;\nuniform vec4 swayF;\n#endif\n' }; }
  bindForSubMesh(ubo) { const o = this.o; ubo.updateFloat('swayT', T); ubo.updateFloat4('swayP', o.bend, o.flutter, o.freq, o.base); ubo.updateFloat4('swayD', DX, DZ, 0, 0);
    ubo.updateFloat4('swayE', EX, EY, EZ, 0); ubo.updateFloat4('swayF', o.fade ? o.fade[0] : 0, o.fade ? o.fade[1] : 0, 0, 0); }
  getCustomCode(type, lang) { if (type !== 'vertex') return null; return { CUSTOM_VERTEX_UPDATE_WORLDPOS: lang === B.ShaderLanguage?.WGSL ? WGSL : GLSL }; }
}
/** Make a material's meshes move in the wind. bend: metres at 10 m up; flutter: leaf shiver per metre up; freq: its speed;
 *  base: metres added to every vertex's height (for crowns whose instance origin sits in the crown itself);
 *  fade: [near, far] metres from the camera (setSwayEye) over which each instance shrinks to nothing (ground cover). */
export function addSway(mat, o = {}) {
  try { return new SwayPlugin(mat, { bend: .25, flutter: .012, freq: 6, base: 0, ...o }); } catch (e) { console.warn('No wind in the trees:', e); return null; } }
