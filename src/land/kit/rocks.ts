// @ts-nocheck
// Rocks: boulders made from a sphere pushed about by noise and cut by a few random planes (so they have flat, broken
// faces like real stone, with softened arrises), coloured by height and facing (wet and dark at the foot, moss on top),
// and wearing the ground's rock layer three ways (kit/ground.ts rockSurface: strata, joints, lichen, and their relief).
// A few shapes are made once and scattered as thin instances, each tinted a little; the big boulders get the finer
// shapes (180 triangles), the small ones coarser (80). scatterRocks takes a list of { x, y, z, s, sy, ry } spots.
import { B, V3 } from '../../game/core';
import { rockSurface } from './ground';

const fract = v => v - Math.floor(v);
const h3 = (x, y, z) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
export function n3(x, y, z) { const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(h3(ix, iy, iz), h3(ix + 1, iy, iz), u), L(h3(ix, iy + 1, iz), h3(ix + 1, iy + 1, iz), u), v),
           L(L(h3(ix, iy, iz + 1), h3(ix + 1, iy, iz + 1), u), L(h3(ix, iy + 1, iz + 1), h3(ix + 1, iy + 1, iz + 1), u), v), w); }
export const fbm3 = (x, y, z, o = 4) => { let v = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { v += a * n3(x * f, y * f, z * f); a *= .5; f *= 2.03; } return v; };

/** One boulder's mesh. seed picks its shape; col its stone (r, g, b). */
export function rockMesh(scene, name, seed, col = [.6, .56, .5], moss = [.36, .4, .24], detail = 3) {
  const m = B.MeshBuilder.CreateIcoSphere(name, { radius: 1, subdivisions: detail, flat: false }, scene);
  const P = m.getVerticesData(B.VertexBuffer.PositionKind), C = new Float32Array(P.length / 3 * 4);
  let s = seed * 9301 + 49297; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const cuts = []; for (let k = 0; k < 14; k++) { const a = r() * 6.283, b = Math.acos(r() * 1.6 - .8); cuts.push([Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a), .34 + r() * .36]); }
  cuts.push([0, -1, 0, .35]);   // a flat bed, so it sits down on the ground
  const onCut = new Int8Array(P.length / 3).fill(-1);   // which cut plane a vertex was pushed onto (its face's normal), or -1
  for (let i = 0; i < P.length; i += 3) { let x = P[i], y = P[i + 1], z = P[i + 2];
    const d = 1 + .45 * (fbm3(x * 1.4 + seed, y * 1.4, z * 1.4) - .5) + .14 * (fbm3(x * 4 + seed, y * 4, z * 4) - .5); x *= d; y *= d; z *= d;
    cuts.forEach(([nx, ny, nz, o], c) => { const k = x * nx + y * ny + z * nz - o; if (k > 0) { x -= nx * k; y -= ny * k; z -= nz * k; onCut[i / 3] = c; } });
    P[i] = x; P[i + 1] = y; P[i + 2] = z; }
  m.updateVerticesData(B.VertexBuffer.PositionKind, P); const Nn = []; B.VertexData.ComputeNormals(P, m.getIndices(), Nn);
  // a vertex lying on a cut face takes that face's normal, so the faces shade flat and break sharply at their arrises
  // (smooth normals over so few vertices made every boulder a dome); the rest of the stone stays rounded
  for (let v = 0; v < onCut.length; v++) if (onCut[v] >= 0) { const c = cuts[onCut[v]], nx = Nn[v * 3] * .25 + c[0], ny = Nn[v * 3 + 1] * .25 + c[1], nz = Nn[v * 3 + 2] * .25 + c[2], L = Math.hypot(nx, ny, nz);
    Nn[v * 3] = nx / L; Nn[v * 3 + 1] = ny / L; Nn[v * 3 + 2] = nz / L; }
  m.updateVerticesData(B.VertexBuffer.NormalKind, Nn);
  for (let i = 0, j = 0; i < P.length; i += 3, j += 4) { const y = P[i + 1], up = Nn[i + 1], n = fbm3(P[i] * 3 + seed, y * 3, P[i + 2] * 3);
    let c = col.map(v => v * (.84 + n * .32));
    if (up > .55 && n > .45) { const k = Math.min(1, (up - .55) * 2.5) * Math.min(1, (n - .45) * 4) * .8; c = c.map((v, q) => v + (moss[q] - v) * k); }
    const low = Math.max(0, Math.min(1, (-.1 - y) * 2.5)); c = c.map(v => v * (1 - low * .45));
    C[j] = c[0]; C[j + 1] = c[1]; C[j + 2] = c[2]; C[j + 3] = 1; }
  m.setVerticesData(B.VertexBuffer.ColorKind, C);   // smooth normals: the cut planes give the flat broken faces, the edges stay softened
  m.isPickable = false; return m; }

/** A family of boulder shapes sharing one material, scattered: spots are { x, y, z, s, sy?, ry?, tilt?, tint? }. */
export function scatterRocks(scene, name, spots, opts = {}) {
  const kinds = opts.kinds || 5, mat = new B.StandardMaterial(name + 'M', scene); mat.specularColor = new B.Color3(.06, .06, .06); mat.specularPower = 24;
  if (opts.triplanar === false) { if (opts.tex) mat.diffuseTexture = opts.tex; } else rockSurface(mat, { scale: 3.4, normal: .6 });   // (opts.tex: only without the triplanar rock)
  const meshes = [], big = Math.ceil(kinds / 2), bigS = opts.bigS ?? 1.5;
  const lists = Array.from({ length: kinds }, () => []); let nb = 0, ns = 0;
  for (const p of spots) { if (p.s >= bigS) lists[nb++ % big].push(p); else lists[big + (ns++ % (kinds - big))].push(p); }
  for (let k = 0; k < kinds; k++) { const list = lists[k]; if (!list.length) continue;
    const m = rockMesh(scene, name + k, k * 13 + (opts.seed || 1), opts.col, opts.moss, k < big ? 3 : 2); m.material = mat;
    const M = new Float32Array(list.length * 16), Cc = new Float32Array(list.length * 4);
    list.forEach((p, i) => { const sy = p.sy ?? p.s * .7; B.Matrix.Compose(new V3(p.s * (p.sx ?? 1), sy, p.s * (p.sz ?? 1)), B.Quaternion.FromEulerAngles((p.tilt || 0) * (h3(i, k, 1) - .5), p.ry ?? h3(i, k, 2) * 6.28, (p.tilt || 0) * (h3(i, k, 3) - .5)), new V3(p.x, p.y, p.z)).copyToArray(M, i * 16);
      const t = p.tint ?? (.85 + h3(i, k, 4) * .3); Cc.set([t, t * (.98 + h3(i, k, 5) * .04), t * (.95 + h3(i, k, 6) * .06), 1], i * 4); });
    m.thinInstanceSetBuffer('matrix', M, 16, true); m.thinInstanceSetBuffer('color', Cc, 4, true); meshes.push(m); }
  return { meshes, mat }; }
