// @ts-nocheck
// A big still mesh cut up by where its triangles stand, so that what is out of the picture (or out of a shadow's reach:
// ../shadows.ts) is not drawn. The pieces share the mesh's points: moving those moves the pieces (a town building broken by
// shot: damage.ts), and the picture is the same to the last pixel.
import { B } from '../../game/core';

/** idx's triangles put in order of the size-m square of ground their middles stand on: { idx, parts: [{ from, n, min, max }] } (from, n: of idx). */
export function byPlace(p, idx, size, x0 = 0, z0 = 0) {
  const cells = new Map(), n = idx.length / 3, of = new Int32Array(n);
  for (let t = 0; t < n; t++) { const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const k = Math.floor(((p[a + 2] + p[b + 2] + p[c + 2]) / 3 - z0) / size) * 4096 + Math.floor(((p[a] + p[b] + p[c]) / 3 - x0) / size); let q = cells.get(k);
    if (!q) cells.set(k, q = { i: cells.size, n: 0, min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }); q.n += 3; of[t] = q.i;
    for (const v of [a, b, c]) for (let d = 0; d < 3; d++) { const w = p[v + d]; if (w < q.min[d]) q.min[d] = w; if (w > q.max[d]) q.max[d] = w; } }
  const parts = [...cells.values()]; let at = 0; for (const q of parts) { q.from = q.at = at; at += q.n; }
  const out = new idx.constructor(idx.length); for (let t = 0; t < n; t++) { const q = parts[of[t]]; out[q.at++] = idx[t * 3]; out[q.at++] = idx[t * 3 + 1]; out[q.at++] = idx[t * 3 + 2]; }
  return { idx: out, parts };
}

/** The mesh as pieces about size m square, each a mesh of its own on the same points. The whole one is kept, switched off, to hold them.
 *  Its points may be brought together or moved a little afterwards, not carried off beyond the piece they are in. */
export function tiles(mesh, size) {
  const V = B.VertexBuffer, p = mesh.getVerticesData(V.PositionKind), { idx, parts } = byPlace(p, mesh.getIndices(), size);
  if (parts.length < 2) return [mesh];
  const many = mesh.getTotalVertices(), out = parts.map((q, i) => { const m = new B.Mesh(mesh.name + '_' + i, mesh.getScene());
    for (const k of mesh.getVerticesDataKinds()) m.setVerticesBuffer(mesh.getVertexBuffer(k), false, many);
    m.setIndices(idx.slice(q.from, q.from + q.n), many);
    m.buildBoundingInfo(B.Vector3.FromArray(q.min), B.Vector3.FromArray(q.max)); m.doNotSyncBoundingInfo = false;
    m.material = mesh.material; m.isPickable = false; m.hasVertexAlpha = mesh.hasVertexAlpha; m.receiveShadows = mesh.receiveShadows; m.freezeWorldMatrix(); return m; });
  mesh.setEnabled(false); return out;
}

/** The same for a mesh nothing else shares or casts a shadow with: it stays one mesh, drawn in the parts that are in the picture. */
export function parted(mesh, p, idx, size) {
  const r = byPlace(p, idx, size), many = p.length / 3; mesh.setIndices(r.idx, many); mesh.subMeshes = [];
  for (const q of r.parts) { const s = new B.SubMesh(0, 0, many, q.from, q.n, mesh, undefined, false); s.setBoundingInfo(new B.BoundingInfo(B.Vector3.FromArray(q.min), B.Vector3.FromArray(q.max), mesh.getWorldMatrix())); }
}
