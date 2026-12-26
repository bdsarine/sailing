#!/usr/bin/env node
// Make the raid's figures (public/models/men.glb) lighter without changing how they look. Run it last, after tools/blender/build_men.py
// and tools/men/build_fighters.py, and before tools/crew/build_hands.mjs:  node tools/men/slim.mjs
//   - a company man came with a corner of his own for every facet: 20,000 for 8,000 triangles, each one posed by four bones for every
//     frame. src/land/finish.ts softens the facets away as he is loaded; that is done here first, and the corners that are then alike are joined;
//   - a fighter's head was modelled as finely as a portrait: the triangles that can't be told apart, from as near as the camera
//     comes, are left out. No corner of what is left stands farther than OFF from the face as it was modelled.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptSimplifier as S } from 'meshoptimizer/simplifier';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { statSync } from 'node:fs';

const FILE = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '../../public/models/men.glb'), OUT = process.argv[3] || FILE;
const OFF = .0011, FACE = .25;   // metres; and of that for a face
await S.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(FILE), before = statSync(FILE).size;
const clamp = v => Math.max(0, Math.min(1, v));
const KINDS = ['POSITION', 'NORMAL', 'COLOR_0', 'JOINTS_0', 'WEIGHTS_0'];

for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const name = mesh.getName(), own = name.startsWith('fighter_'), A = KINDS.map(k => prim.getAttribute(k)), n0 = A[0].getCount(), e = [];
  const D = A.map(a => { const w = a.getElementSize(), o = new Float32Array(n0 * w); for (let i = 0; i < n0; i++) { a.getElement(i, e); o.set(e, i * w); } return o; }), W = A.map(a => a.getElementSize());
  const [P, N, C, J] = D; let I = Uint32Array.from(prim.getIndices().getArray()); const t0 = I.length / 3;
  if (!own) { // (the way finish.ts does it: whatever faces much the same way at one point faces one way; steel keeps its edges)
    const sums = new Map(), at = [], metal = i => C[i * W[2] + 2] > .7 && C[i * W[2]] > .65 && C[i * W[2] + 1] > .68;
    for (let i = 0; i < n0; i++) { const k = [0, 1, 2].map(c => Math.round(P[i * 3 + c] * 5000)).join(); let v = sums.get(k); if (!v) sums.set(k, v = [0, 0, 0]); at[i] = v; for (let c = 0; c < 3; c++) v[c] += N[i * 3 + c]; }
    for (let i = 0; i < n0; i++) { if (metal(i)) continue; const v = at[i], l = Math.hypot(...v) || 1, dot = (N[i * 3] * v[0] + N[i * 3 + 1] * v[1] + N[i * 3 + 2] * v[2]) / l, mix = dot > .6 ? 1 : clamp((dot - .3) * 2.8);
      for (let c = 0; c < 3; c++) N[i * 3 + c] += (v[c] / l - N[i * 3 + c]) * mix; const q = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; for (let c = 0; c < 3; c++) N[i * 3 + c] /= q; } }
  // join what is alike
  const seen = new Map(), of = new Uint32Array(n0), keep = [], Q = [1e5, 40, 250, 1, 200];
  for (let i = 0; i < n0; i++) { let k = ''; D.forEach((d, a) => { for (let c = 0; c < W[a]; c++) k += Math.round(d[i * W[a] + c] * Q[a]) + ','; }); let j = seen.get(k); if (j === undefined) { seen.set(k, j = keep.length); keep.push(i); } of[i] = j; }
  let V = D.map((d, a) => { const o = new Float32Array(keep.length * W[a]); keep.forEach((i, j) => o.set(d.subarray(i * W[a], i * W[a] + W[a]), j * W[a])); return o; });
  { const K = []; for (let t = 0; t < I.length; t += 3) { const a = of[I[t]], b = of[I[t + 1]], c = of[I[t + 2]]; if (a !== b && b !== c && a !== c) K.push(a, b, c); } I = Uint32Array.from(K); }
  let off = 0;
  if (own) { const n = keep.length, F = new Float32Array(n * 6); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { F[i * 6 + c] = V[1][i * 3 + c]; F[i * 6 + 3 + c] = V[2][i * W[2] + c]; }
    // the body first, with his head left alone, and then his head, which is what one knows him by, to a quarter of that
    const jn = doc.getRoot().listSkins()[0].listJoints().map(j => j.getName()), head = Uint8Array.from({ length: n }, (_, i) => /^(Head|Neck)$/.test(jn[V[3][i * 4]]) ? 1 : 0), rest = head.map(h => 1 - h);
    const pass = (I, lock, off, k, c) => S.simplifyWithAttributes(I, V[0], 3, F, 6, [k, k, k, c, c, c], lock, 0, off, ['ErrorAbsolute', 'Permissive']);
    let r = pass(I, head, OFF, .004, .012); const most = r[1]; r = pass(r[0], rest, OFF * FACE, .0015, .004); r[1] = Math.max(most, r[1]);
    [I, off] = r; const [to, left] = S.compactMesh(I);
    V = V.map((d, a) => { const o = new Float32Array(left * W[a]); for (let i = 0; i < n; i++) if (to[i] !== 0xffffffff) o.set(d.subarray(i * W[a], i * W[a] + W[a]), to[i] * W[a]); return o; }); }
  const n = V[0].length / 3;
  A.forEach((a, k) => { const b = a.clone(), T = a.getArray().constructor, by = a.getNormalized() ? { Uint8Array: 255, Int8Array: 127, Int16Array: 32767, Uint16Array: 65535 }[T.name] : 1; b.setArray(T === Float32Array ? V[k] : T.from(V[k], x => Math.round(x * by))); prim.setAttribute(KINDS[k], b); });
  const ix = prim.getIndices().clone(); ix.setArray(n > 65535 ? I : Uint16Array.from(I)); prim.setIndices(ix);
  console.log(name.padEnd(18), `${t0} -> ${I.length / 3} triangles, ${n0} -> ${n} corners${own ? `, off by ${(off * 1000).toFixed(2)} mm at the most` : ''}`);
}
await doc.transform(prune({ keepLeaves: true, keepAttributes: true }));
await io.write(OUT, doc); console.log(`${(before / 1e6).toFixed(1)} -> ${(statSync(OUT).size / 1e6).toFixed(1)} MB`);
