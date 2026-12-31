// @ts-nocheck
// The island as she lies on the horizon, where a battle has her nearly all the time: the triangles that can't be told apart from there
// are left out of her ground, cliffs, shallows and sands. The worker works out which (jobs.ts); the page draws them with the very
// same corners as the near ones (index.ts farther), so nothing is held twice. No page of Babylon in here.
let S = null;
/** Wait for the library's simplifier (it is WebAssembly: where a page may not run that, she is drawn whole at any distance). */
export const afarReady = () => import('meshoptimizer/simplifier').then(async ({ MeshoptSimplifier: q }) => { await q.ready; S = q; }).catch(() => {});
/** How far (m) from her surface what is left may stand: about a pixel of a sharp screen from where it is first used. */
const OFF = .6;
/** The triangles for afar (indices into the same corners) of p (positions), n (normals), c (colours, four a corner) and i. turn: how much the way
 *  a corner faces counts, against how far it stands off; whole: the mesh has no doubled corners, and its edge stays put. */
export function afar({ p, n, c, i }, turn = .35, whole = false) {
  if (!S || !i?.length) return null;
  const many = p.length / 3, A = new Float32Array(many * 7);
  for (let k = 0; k < many; k++) { for (let q = 0; q < 3; q++) A[k * 7 + q] = n ? n[k * 3 + q] : 0; for (let q = 0; q < 4; q++) A[k * 7 + 3 + q] = c ? c[k * 4 + q] : 0; }
  const [idx] = S.simplifyWithAttributes(Uint32Array.from(i), Float32Array.from(p), 3, A, 7, [turn, turn, turn, 1, 1, 1, 1], null, 0, OFF, ['ErrorAbsolute', whole ? 'LockBorder' : 'Permissive']);
  return idx.length < i.length * .7 ? idx : null;
}
