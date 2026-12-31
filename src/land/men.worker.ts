// @ts-nocheck
// Which triangles of a figure can be left out when he is far off, worked out aside from the game (men.ts asks): one figure at a time,
// { name, P, C, I, far }: his corners' places and colours, his triangles, and how far (m) what is left may stand from him, for each
// lighter figure wanted. The answer: { name, out: [triangles, ...] }, by the same corners. The last is only seen as a shadow: no colours.
import { MeshoptSimplifier as S } from 'meshoptimizer/simplifier';
const ready = S.supported ? S.ready : Promise.reject(new Error('no WebAssembly'));
self.onmessage = async ({ data: { name, P, C, I, far } }) => {
  try { await ready; const n = P.length / 3, A = new Float32Array(n * 3); if (C) for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) A[i * 3 + k] = C[i * 4 + k];
    const out = far.map((off, q) => { const w = C && q < far.length - 1 ? .03 : 0; return S.simplifyWithAttributes(I.slice(), P, 3, A, 3, [w, w, w], null, 0, off, ['ErrorAbsolute', 'Permissive'])[0].slice(); });
    self.postMessage({ name, out }, out.map(o => o.buffer)); } catch (e) { self.postMessage({ name, error: String(e) }); }
};
