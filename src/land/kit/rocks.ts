// @ts-nocheck
// Rocks: boulders made from a sphere pushed about by noise and cut by a few random planes (so they have flat, broken
// faces like real stone), coloured by height and facing (wet and dark at the foot, lichen on top). A few shapes are made
// once and scattered as thin instances, each tinted a little. scatterRocks takes a list of { x, y, z, s, sy, ry } spots.
import { rockSurface } from './ground';
import { B, V3 } from '../../game/core';

const fract = v => v - Math.floor(v);
const h3 = (x, y, z) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
export function n3(x, y, z) { const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(h3(ix, iy, iz), h3(ix + 1, iy, iz), u), L(h3(ix, iy + 1, iz), h3(ix + 1, iy + 1, iz), u), v),
           L(L(h3(ix, iy, iz + 1), h3(ix + 1, iy, iz + 1), u), L(h3(ix, iy + 1, iz + 1), h3(ix + 1, iy + 1, iz + 1), u), v), w); }
export const fbm3 = (x, y, z, o = 4) => { let v = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { v += a * n3(x * f, y * f, z * f); a *= .5; f *= 2.03; } return v; };

/** One boulder's mesh. seed picks its shape; col its stone (r, g, b). */
export function rockMesh(scene, name, seed, col = [.6, .56, .5], moss = [.36, .4, .24]) {
  const m = B.MeshBuilder.CreateIcoSphere(name, { radius: 1, subdivisions: 1, flat: false }, scene);
  const P = m.getVerticesData(B.VertexBuffer.PositionKind), C = new Float32Array(P.length / 3 * 4);
  let s = seed * 9301 + 49297; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const cuts = []; for (let k = 0; k < 10; k++) { const a = r() * 6.283, b = Math.acos(r() * 1.6 - .8); cuts.push([Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a), .42 + r() * .33]); }
  cuts.push([0, -1, 0, .35]);   // a flat bed, so it sits down on the ground
  for (let i = 0; i < P.length; i += 3) { let x = P[i], y = P[i + 1], z = P[i + 2];
    const d = 1 + .42 * (fbm3(x * 1.4 + seed, y * 1.4, z * 1.4) - .5) + .08 * (n3(x * 5 + seed, y * 5, z * 5) - .5); x *= d; y *= d; z *= d;
    for (const [nx, ny, nz, o] of cuts) { const k = x * nx + y * ny + z * nz - o; if (k > 0) { x -= nx * k; y -= ny * k; z -= nz * k; } }
    P[i] = x; P[i + 1] = y; P[i + 2] = z; }
  m.updateVerticesData(B.VertexBuffer.PositionKind, P); const Nn = []; B.VertexData.ComputeNormals(P, m.getIndices(), Nn); m.updateVerticesData(B.VertexBuffer.NormalKind, Nn);
  for (let i = 0, j = 0; i < P.length; i += 3, j += 4) { const y = P[i + 1], up = Nn[i + 1], n = fbm3(P[i] * 3 + seed, y * 3, P[i + 2] * 3);
    let c = col.map(v => v * (.78 + n * .45)); const band = Math.sin(y * 9 + n * 3) * .04; c = c.map(v => v + band);
    if (up > .55 && n > .45) { const k = Math.min(1, (up - .55) * 2.5) * Math.min(1, (n - .45) * 4) * .8; c = c.map((v, q) => v + (moss[q] - v) * k); }
    const low = Math.max(0, Math.min(1, (-.1 - y) * 2.5)); c = c.map(v => v * (1 - low * .45));
    C[j] = c[0]; C[j + 1] = c[1]; C[j + 2] = c[2]; C[j + 3] = 1; }
  m.setVerticesData(B.VertexBuffer.ColorKind, C); m.convertToFlatShadedMesh();   // broken, chiselled faces, not a smooth pebble
  m.isPickable = false; return m; }

/** A family of boulder shapes sharing one material, scattered: spots are { x, y, z, s, sy?, ry?, tilt?, tint? }. */
export function scatterRocks(scene, name, spots, opts = {}) {
  const kinds = opts.kinds || 5, mat = new B.StandardMaterial(name + 'M', scene); mat.specularColor = new B.Color3(.06, .06, .06); mat.specularPower = 24;
  if (opts.tex) { mat.diffuseTexture = opts.tex; } else rockSurface(mat, { scale: 3.4, normal: .6 });   // the ground's photo-scanned limestone (kit/ground.ts)
  const meshes = [];
  for (let k = 0; k < kinds; k++) { const list = spots.filter((_, i) => i % kinds === k); if (!list.length) continue;
    const m = rockMesh(scene, name + k, k * 13 + (opts.seed || 1), opts.col, opts.moss); m.material = mat;
    const M = new Float32Array(list.length * 16), Cc = new Float32Array(list.length * 4);
    list.forEach((p, i) => { const sy = p.sy ?? p.s * .7; B.Matrix.Compose(new V3(p.s * (p.sx ?? 1), sy, p.s * (p.sz ?? 1)), B.Quaternion.FromEulerAngles((p.tilt || 0) * (h3(i, k, 1) - .5), p.ry ?? h3(i, k, 2) * 6.28, (p.tilt || 0) * (h3(i, k, 3) - .5)), new V3(p.x, p.y, p.z)).copyToArray(M, i * 16);
      const t = p.tint ?? (.85 + h3(i, k, 4) * .3); Cc.set([t, t * (.98 + h3(i, k, 5) * .04), t * (.95 + h3(i, k, 6) * .06), 1], i * 4); });
    m.thinInstanceSetBuffer('matrix', M, 16, true); m.thinInstanceSetBuffer('color', Cc, 4, true); meshes.push(m); }
  return { meshes, mat }; }
