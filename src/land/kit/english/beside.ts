// @ts-nocheck
// For the gallery's &beside: a few houses and the church of the Spanish town, taken out of its own data, set down on the same sand, east of the English town.
import * as MAP from '../../terrain';
import { townData } from '../townData';
import { kitMaterials } from '../materials';
import { toMesh } from '../mesh';

const PART = { PL: 'plaster', TL: 'tiles', WD: 'wood', ST: 'stone', RB: 'rubble', TH: 'thatch', IR: 'iron', DK: 'dark', GL: 'glow', CL: 'cloth' };
/** ids: which buildings; from: the middle of where they stand; to: where they go, dy: how far up. */
export function take(data, ids, dx, dy, dz) { const out = {}; for (const k in PART) { const T = data.batches[k], R = { p: [], n: [], c: [], u: [], i: [] }; for (const id of ids) { const q = data.ranges[id]?.[k]; if (!q) continue; const o = R.p.length / 3; for (let i = q[0]; i < q[1]; i++) { R.p.push(T.p[i * 3] + dx, T.p[i * 3 + 1] + dy, T.p[i * 3 + 2] + dz); R.n.push(T.n[i * 3], T.n[i * 3 + 1], T.n[i * 3 + 2]); R.c.push(T.c[i * 4], T.c[i * 4 + 1], T.c[i * 4 + 2], 1); R.u.push(T.u[i * 2], T.u[i * 2 + 1]); } for (let i = q[2]; i < q[3]; i++) R.i.push(T.i[i] - q[0] + o); } out[k] = R; } return out; }
export function spanish(scene, M) { const data = townData(MAP), at = { x: 182, z: 62 }, mats = kitMaterials(scene), from = { x: -62, z: 20 }, r = 34, y = MAP.hAt(from.x, from.z);
  const ids = MAP.BUILDINGS.filter(b => b.kind !== 'fort' && Math.abs(b.x - from.x) < r && Math.abs(b.z - from.z) < r).map(b => b.id), T = take(data, ids, at.x - from.x, 1.6 - y, at.z - from.z), casters = [];
  for (const k in PART) { const m = toMesh(T[k], 'sp' + k, scene, mats[PART[k]]); if (m) { m.receiveShadows = true; casters.push(m); } } void M; return { casters, ids, at, tris: Object.values(T).reduce((s, q) => s + q.i.length / 3, 0) }; }
