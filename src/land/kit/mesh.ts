// @ts-nocheck
import { B } from '../../game/core';
export * from './primitives';
/** Turn a batch into a mesh with the given material (or none). updatable: its points can be moved later. */
export function toMesh(T, name, scene, mat = null, updatable = false) {
  if (!T.i.length) return null;
  const m = new B.Mesh(name, scene), vd = new B.VertexData(); vd.positions = T.p; vd.normals = T.n; vd.colors = T.c; vd.uvs = T.u; vd.indices = T.i; vd.applyToMesh(m, updatable);
  if (mat) m.material = mat; m.isPickable = false; m.hasVertexAlpha = false; return m; }
