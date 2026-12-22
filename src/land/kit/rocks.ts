// @ts-nocheck
// Rocks: broken limestone blocks, slabs and wedges, with some worn round, each a skewed box cut by a few planes (so they
// have the flat faces and square corners of bedded stone), coloured by height and facing (wet and dark at the foot, lichen
// on top). A few shapes are made once and scattered as thin instances, each tinted a little. scatterRocks takes a list of
// { x, y, z, s, sy, ry } spots.
import { rockSurface } from './ground';
import { B, V3 } from '../../game/core';

const fract = v => v - Math.floor(v);
const h3 = (x, y, z) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
import { n3, fbm3 } from './noise';
export { n3, fbm3 };

// The shapes, as limestone breaks: along its beds and joints, into squarish blocks and slabs with their corners knocked off
// (0 a block, 1 a long one, 2 a slab, 3 a wedge), and some the sea has worn (4, 5). Half sizes, and how much is cut away.
const SHAPES = [{ d: [.78, .6, .68], n: 5, c: .8 }, { d: [.98, .5, .56], n: 4, c: .82 }, { d: [.95, .3, .74], n: 4, c: .84 }, { d: [.8, .56, .72], n: 4, c: .56 }, { d: [.74, .56, .7], n: 7, c: .72 }, { d: [.84, .46, .64], n: 7, c: .72 }];

/** One boulder's mesh: a block with skewed sides, cut by a few planes, every face flat. seed varies it; kind picks its
 *  shape (SHAPES); col its stone (r, g, b). About 30 triangles. */
export function rockMesh(scene, name, seed, col = [.6, .56, .5], moss = [.36, .4, .24], kind = 0) {
  const S = SHAPES[kind % SHAPES.length], [dx, dy, dz] = S.d; let s = seed * 9301 + 49297; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; r(); r();
  let F = [];   // its faces, each a loop of corners
  for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) { const u = (ax + 1) % 3, v = (ax + 2) % 3; F.push([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const p = [0, 0, 0]; p[ax] = 1.6 * sg; p[u] = 1.6 * a * sg; p[v] = 1.6 * b; return p; })); }
  const cut = (nx, ny, nz, o) => { const L = Math.hypot(nx, ny, nz), n = [nx / L, ny / L, nz / L], D = p => p[0] * n[0] + p[1] * n[1] + p[2] * n[2] - o, edge = [], out = [];
    for (const f of F) { const g = []; f.forEach((p, i) => { const q = f[(i + 1) % f.length], a = D(p), b = D(q); if (a <= 0) g.push(p); if ((a < 0 && b > 0) || (a > 0 && b < 0)) { const t = a / (a - b), m = [0, 1, 2].map(k => p[k] + (q[k] - p[k]) * t); g.push(m); edge.push(m); } }); if (g.length > 2) out.push(g); }
    if (edge.length > 5) { const c = [0, 1, 2].map(k => edge.reduce((v, p) => v + p[k], 0) / edge.length), e = edge[0].map((v, k) => v - c[k]), w = [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]];
      const ang = p => { const d = p.map((v, k) => v - c[k]); return Math.atan2(d[0] * w[0] + d[1] * w[1] + d[2] * w[2], d[0] * e[0] + d[1] * e[1] + d[2] * e[2]); };
      const ring = []; for (const p of edge.map(p => [ang(p), p]).sort((a, b) => a[0] - b[0]).map(v => v[1])) if (!ring.length || Math.hypot(...p.map((v, k) => v - ring[ring.length - 1][k])) > 1e-4) ring.push(p);
      if (ring.length > 3 && Math.hypot(...ring[0].map((v, k) => v - ring[ring.length - 1][k])) < 1e-4) ring.pop(); if (ring.length > 2) out.push(ring); }
    F = out; }, sk = k => (r() - .5) * k;
  cut(1, sk(.35), sk(.35), dx); cut(-1, sk(.35), sk(.35), dx); cut(sk(.3), 1, sk(.3), dy); cut(sk(.12), -1, sk(.12), dy); cut(sk(.35), sk(.35), 1, dz); cut(sk(.35), sk(.35), -1, dz);
  for (let k = 0; k < S.n; k++) { const a = k * 2.4 + r() * 1.4, up = k % 3 === 2 ? -.6 : .35 + r() * .9, x = Math.cos(a), z = Math.sin(a), L = Math.hypot(x, up, z); cut(x, up, z, (Math.abs(x) * dx + Math.abs(up) * dy + Math.abs(z) * dz) / L * (S.c + (r() - .5) * .16)); }
  const P = [], N = [], C = [], U = [], I = [];
  for (const f of F) { const [a, b, c] = f, u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]); let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const L = Math.hypot(...n); if (L < 1e-5) continue; n = n.map(w => w / L);
    const base = P.length / 3, shade = .86 + .26 * r(), ax = Math.abs(n[1]) > .7 ? [0, 2] : Math.abs(n[0]) > .7 ? [2, 1] : [0, 1], fresh = r() < .22 ? [1.06, .98, .86] : [1, 1, 1];   // here and there a face freshly broken, buff
    for (const p of f) { const y = p[1], nn = fbm3(p[0] * 2 + seed, y * 2, p[2] * 2); let k = shade * (.88 + .24 * nn), q = col.map((w, i) => w * k * fresh[i]);
      if (n[1] > .6 && nn > .4) { const g = Math.min(1, (nn - .4) * 4) * .45; q = q.map((w, i) => w + (moss[i] - w) * g); }
      const low = Math.max(0, Math.min(1, (.02 - y) * 2.2)); q = q.map(w => w * (1 - low * .45)); P.push(...p); N.push(...n); C.push(...q, 1); U.push(p[ax[0]] * .5, p[ax[1]] * .5); }
    for (let i = 1; i < f.length - 1; i++) I.push(base, base + i, base + i + 1); }
  // (the loops run anticlockwise seen from outside; the kit's meshes are wound the other way)
  for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
  const m = new B.Mesh(name, scene), vd = new B.VertexData(); vd.positions = P; vd.normals = N; vd.colors = C; vd.uvs = U; vd.indices = I; vd.applyToMesh(m); m.isPickable = false; return m; }

/** A family of boulder shapes sharing one material, scattered: spots are { x, y, z, s, sy?, ry?, tilt?, tint?, k? }
 *  (k: which shape, else each in turn). */
export function scatterRocks(scene, name, spots, opts = {}) {
  const kinds = opts.kinds || 5, mat = new B.StandardMaterial(name + 'M', scene); mat.specularColor = new B.Color3(.06, .06, .06); mat.specularPower = 24;
  if (opts.tex) { mat.diffuseTexture = opts.tex; } else rockSurface(mat, { scale: 3.4, normal: .6, mix: opts.mix ?? 1 });   // the ground's photo-scanned limestone (kit/ground.ts)
  const meshes = [];
  for (let k = 0; k < kinds; k++) { const list = spots.filter((p, i) => (p.k ?? i) % kinds === k); if (!list.length) continue;
    const m = rockMesh(scene, name + k, k * 13 + (opts.seed || 1), opts.col, opts.moss, k); m.material = mat;
    const M = new Float32Array(list.length * 16), Cc = new Float32Array(list.length * 4);
    list.forEach((p, i) => { const sy = p.sy ?? p.s * .7; B.Matrix.Compose(new V3(p.s * (p.sx ?? 1), sy, p.s * (p.sz ?? 1)), B.Quaternion.FromEulerAngles((p.tilt || 0) * (h3(i, k, 1) - .5), p.ry ?? h3(i, k, 2) * 6.28, (p.tilt || 0) * (h3(i, k, 3) - .5)), new V3(p.x, p.y, p.z)).copyToArray(M, i * 16);
      const t = p.tint ?? (.85 + h3(i, k, 4) * .3); Cc.set([t, t * (.98 + h3(i, k, 5) * .04), t * (.95 + h3(i, k, 6) * .06), 1], i * 4); });
    m.thinInstanceSetBuffer('matrix', M, 16, true); m.thinInstanceSetBuffer('color', Cc, 4, true); meshes.push(m); }
  return { meshes, mat }; }
