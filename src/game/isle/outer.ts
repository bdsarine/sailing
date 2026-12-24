// @ts-nocheck
// The raid's own map ends 160 m past its play: far enough while its camera looked down on the town, not for one that goes where it
// likes. What of the island lies beyond it is already on the graphics card, for the battle: the raid draws that part of the same
// meshes (land/view.ts), and only the list of which triangles those are is worked out here.
import { B } from '../core';
import { BOUNDS } from '../../land/terrain';

export const OUTER = { list: [] };
const LIM = 154, OF = /^(lground|kCliffs|kShallows|kSand|kWetSand|kCliffFoam)/;
const out = (x, z) => x < BOUNDS.x0 - LIM || x > BOUNDS.x1 + LIM || z < BOUNDS.z0 - LIM || z > BOUNDS.z1 + LIM;
/** Work it out for the island's meshes, one at a time with a breath between, then go on (done). Asked for before their own copies are let go (a phone). */
export async function outerOf(meshes) {
  if (OUTER.list.length) return;
  for (const m of meshes) { if (!m || !OF.test(m.name) || !m.getTotalVertices()) continue; const p = m.getVerticesData(B.VertexBuffer.PositionKind), ix = m.getIndices(); if (!p || !ix) continue; const keep = [];
    for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3; if (out((p[a] + p[b] + p[c]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3)) keep.push(ix[i], ix[i + 1], ix[i + 2]); }
    if (keep.length) OUTER.list.push({ mesh: m, name: OF.exec(m.name)[1], idx: Uint32Array.from(keep) }); await new Promise(r => setTimeout(r, 30)); } }
/** One of them in another scene, wearing material mat: the same corners on the card, its own triangles. */
export function outerMesh(o, scene, mat) {
  const m = new B.Mesh('far_' + o.name, scene), many = o.mesh.getTotalVertices(); for (const k of o.mesh.getVerticesDataKinds()) m.setVerticesBuffer(o.mesh.getVertexBuffer(k), false, many);
  m.setIndices(o.idx, many); m.material = mat; m.isPickable = false; m.hasVertexAlpha = o.mesh.hasVertexAlpha; m.alphaIndex = o.mesh.alphaIndex; m.receiveShadows = false; m.doNotSyncBoundingInfo = true; m.alwaysSelectAsActiveMesh = true; m.freezeWorldMatrix(); return m; }
