// @ts-nocheck
// The small waves on the sea of a machine without WebGPU (a phone): how the water leans, as a picture that repeats without a seam. They were
// three plain waves, evenly spaced: where those crossed in the sun's track they made a woven grid of dots. This is some hundreds of
// waves of every length and heading, as a wind leaves them, worked out once; the graphics card blurs it for what lies far off.
import * as B from '../babylon';

const N = 256;
/** Numbers in 0..1, the same ones every time. */
const seeded = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** The leans (x in red, z in green; 128 is flat, and one unit of the shader's is a third of the range). Its waves go 3 to 60 times into its side. */
export function rippleData() {
  const rnd = seeded(1760), S = new Float32Array(N), X = new Float32Array(N * N), Z = new Float32Array(N * N), WAVES = 220;
  for (let i = 0; i < N; i++) S[i] = Math.sin(i / N * 2 * Math.PI);
  for (let w = 0; w < WAVES; w++) {
    // (as many in each doubling of length; the short ones lean about as much as the long. Most run with the wind, some across it, few against)
    const k = 3 * Math.pow(20, rnd()), u = rnd() + rnd() + rnd() - 1.5, a = u * 1.5, kx = Math.round(k * Math.cos(a)), kz = Math.round(k * Math.sin(a)); if (!kx && !kz) continue;
    const K = Math.hypot(kx, kz), am = Math.pow(3 / K, .22) * (.5 + rnd()), ax = am * kx / K, az = am * kz / K, ph = rnd() * N | 0;
    for (let j = 0, o = 0; j < N; j++) for (let i = 0, p = ph + kz * j & N - 1; i < N; i++, o++) { const s = S[p]; X[o] += ax * s; Z[o] += az * s; p = p + kx & N - 1; } }
  let q = 0; for (let i = 0; i < N * N; i++) q += X[i] * X[i] + Z[i] * Z[i]; const by = 128 / 3 / Math.sqrt(q / (N * N));   // (its typical lean: one unit)
  const d = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) { d[i * 4] = Math.max(0, Math.min(255, 128 + X[i] * by)); d[i * 4 + 1] = Math.max(0, Math.min(255, 128 + Z[i] * by)); d[i * 4 + 3] = 255; }
  return d;
}
let made = null;
/** The picture, one for the page. */
export function rippleTexture(scene) {
  if (made) return made;
  made = new B.RawTexture(rippleData(), N, N, B.Constants.TEXTUREFORMAT_RGBA, scene, true, false, B.Texture.TRILINEAR_SAMPLINGMODE);
  made.wrapU = made.wrapV = B.Texture.WRAP_ADDRESSMODE; made.anisotropicFilteringLevel = 4; made.name = 'ripples';
  return made;
}
/** ripples(q, t, far): the lean of the water at q (m), t seconds on. Three sizes of the picture (sides of 97, 29 and 9 m), each turned its
 *  own way so that no repeat shows, the two smaller laid twice over and slid past each other, which is what makes them glitter. */
export const RIPPLES_GLSL = `uniform sampler2D ripT;
vec2 ripAt(vec2 q, vec2 h, float side, vec2 off){ vec2 g=(texture2D(ripT,vec2(q.x*h.x+q.y*h.y,q.y*h.x-q.x*h.y)/side+off).xy-.502)*6.; return vec2(g.x*h.x-g.y*h.y,g.x*h.y+g.y*h.x); }
vec2 ripples(vec2 q, float t, float dist){
  vec2 big=ripAt(q,vec2(.8,.6),97.,vec2(-t*.034,t*.006));
  vec2 mid=ripAt(q,vec2(.96,-.28),29.,vec2(-t*.083,0.))+ripAt(q,vec2(.28,.96),31.3,vec2(-t*.07,t*.021));
  vec2 fine=ripAt(q,vec2(.6,.8),9.1,vec2(-t*.17,0.))+ripAt(q,vec2(.936,-.352),7.7,vec2(-t*.2,t*.03));
  return big*.75*exp(-dist*.0012)+mid*.5*exp(-dist*.003)+fine*.42*exp(-dist*.008); }
`;
