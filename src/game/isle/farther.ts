// @ts-nocheck
import { B, scene } from '../core';

/** From this far (m, to the middle of the mesh; her nearest shore is some 400 m closer) a mesh of the island is drawn with fewer triangles. */
const FROM = 1150;
/** idx: which (afar.ts), out of the mesh's own corners; null: whole at any distance. */
export function farther(mesh, idx) {
  if (!mesh || !idx) return;
  const m = new B.Mesh('afar_' + mesh.name, scene), many = mesh.getTotalVertices(); for (const k of mesh.getVerticesDataKinds()) m.setVerticesBuffer(mesh.getVertexBuffer(k), false, many);
  m.setIndices(idx, many); m.material = mesh.material; m.isPickable = false; m.receiveShadows = false; m.hasVertexAlpha = mesh.hasVertexAlpha; m.alphaIndex = mesh.alphaIndex; m.doNotSyncBoundingInfo = true;
  m.parent = mesh; mesh.addLODLevel(FROM, m); mesh.metadata = { ...mesh.metadata, afar: [mesh.getTotalIndices() / 3, idx.length / 3] };
}
