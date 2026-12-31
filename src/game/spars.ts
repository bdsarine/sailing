// @ts-nocheck
// Where a ship's masts can break, and how one is taken off her without building anything at that moment.
//
// A ship's masts are part of a few merged meshes that every ship of her class shares (model.ts mergeParts), and so are the yards of
// one mast. As the model is loaded, the triangles of each mast are put at the end of the mesh's index list, mast by mast and from
// the lowest break upward, and those that cross a break are cut in two there. So long as she is whole the list is drawn as one
// piece, as it always was; when a mast goes, the ship leaves that stretch of the list out, and what falls (falling.ts) is the same
// stretch drawn once more. No vertex is touched, and no shader.
import { B, V3, D2R } from './core';

/** How a class's masts stand: z(y) their middle at a height, reach: how far what belongs to them stands out from it, cuts: the
 *  heights (m above the waterline) where they break, from the deck up, top: the truck. slope: which way each break slants. */
export function mastsOf(C) {
  if (C._masts) return C._masts;
  const M = {}, J = C.J, put = (key, z, reach, cuts, top) => { const n = Object.keys(M).length;
    M[key] = { z: typeof z === 'function' ? z : () => z, reach, cuts, top, at: [], slope: cuts.map((_, i) => { const a = (n * 2.1 + i * 1.7 + C.L) % 6.283; return [Math.sin(a) * .8, Math.cos(a) * .8]; }) }; };
  if (C.rig === 'ship') for (const key of ['fore', 'main', 'mizzen']) { const m = J.MASTS[key];
    put(key, m.z, m.topR + .5, [C.deckAt(m.z) + 2.8, m.cap + 1, ...(m.truck > m.topmast + .5 ? [m.topmast + 1.2] : [])], m.truck); }
  else if (C.rig === 'schooner') for (const [key, Z, rake, head, top, low] of [['fore', C.FORE_Z, J.FORE_RAKE, J.FORE_HEAD, C.FORE_TOP, 2.35], ['main', C.MAST_Z, J.MAIN_RAKE, J.MAIN_HEAD, C.MAIN_TOP, 2.95]]) {
    const k = Math.tan((rake || 0) * D2R), y0 = C.deckAt(Z); put(key, y => Z - (y - y0) * k, 1.6, [low, head + 1.2], top); }
  else if (C.kind === 'brigantine') { put('fore', C.FORE_Z, 1.7, [3.7, 17, 23.4], C.FORE_TOP); put('main', C.MAST_Z, 1.7, [3.7, 19.3], C.MAIN_TOP); }
  else put('main', C.MAST_Z, 1.7, [3.3, 20.75], 24.5);
  return C._masts = M;
}

/** What a mesh's list holds, by its geometry: rest: how many indices are never left out; list: [{ mast, level, yard, from, count, lo, hi }]. */
const CUT = new WeakMap();
export const cutsOf = m => CUT.get(m.geometry);
export const isMast = name => /^(masts|mast|foremast|mainmast)$/.test(name);

/** The last n indices of merged mesh m are her masts': cut them at the breaks and sort them (see above). */
export function cutMasts(m, n, C) {
  const M = mastsOf(C), names = Object.keys(M), kinds = m.getVerticesDataKinds().map(k => ({ k, d: m.getVerticesData(k), s: m.getVertexBuffer(k).getSize(), more: [] }));
  const P = kinds.find(q => q.k === 'position'), ix = m.getIndices(), n0 = ix.length - n, rest = Array.from(ix).slice(0, n0), bins = names.map(k => M[k].cuts.map(() => [])); let total = m.getTotalVertices(), first = total;
  const at = (i, c) => i < first ? P.d[i * 3 + c] : P.more[(i - first) * 3 + c];
  /** How far point i is above break k of mast q: the break slants across the spar. */
  const over = (i, q, k) => { const y = q.cuts[k], [a, b] = q.slope[k], lim = v => Math.max(-.7, Math.min(.7, v)); return at(i, 1) - y - a * lim(at(i, 0)) - b * lim(at(i, 2) - q.z(y)); };
  const seam = new Map();
  /** The point where the edge a-b crosses the break, made once. */
  const between = (a, b, da, db, key, q, k) => { const id = key + ':' + Math.min(a, b) + ':' + Math.max(a, b); let i = seam.get(id); if (i !== undefined) return i;
    const f = da / (da - db); for (const v of kinds) for (let c = 0; c < v.s; c++) { const A = a < first ? v.d[a * v.s + c] : v.more[(a - first) * v.s + c], Z = b < first ? v.d[b * v.s + c] : v.more[(b - first) * v.s + c]; v.more.push(A + (Z - A) * f); }
    seam.set(id, i = total++); const o = (q.ring ||= [])[k] ||= []; o.push([at(i, 0), at(i, 1), at(i, 2)]); return i; };
  const sort = (a, b, c, q, j, k) => {
    if (k === q.cuts.length) { bins[j][k - 1].push(a, b, c); return; }
    const T = [a, b, c], d = T.map(i => over(i, q, k)), low = k ? bins[j][k - 1] : rest;
    if (d.every(v => v >= 0)) { sort(a, b, c, q, j, k + 1); return; } if (d.every(v => v <= 0)) { low.push(a, b, c); return; }
    // one corner is alone on its side: turned to be the first, so that all three pieces keep the triangle's own way round
    const r = [0, 1, 2].find(i => (d[i] > 0) !== (d[(i + 1) % 3] > 0) && (d[i] > 0) !== (d[(i + 2) % 3] > 0)); if (r === undefined) { low.push(a, b, c); return; }
    const [p, s, t] = [T[r], T[(r + 1) % 3], T[(r + 2) % 3]], [dp, ds, dt] = [d[r], d[(r + 1) % 3], d[(r + 2) % 3]], u = between(p, s, dp, ds, j + '.' + k, q, k), v = between(p, t, dp, dt, j + '.' + k, q, k);
    const tip = [[p, u, v]], foot = [[u, s, t], [u, t, v]], put = (L, up) => { for (const [x, y, z] of L) if (up) sort(x, y, z, q, j, k + 1); else low.push(x, y, z); };
    put(tip, dp > 0); put(foot, dp <= 0); };
  for (let i = n0; i < ix.length; i += 3) { const a = ix[i], b = ix[i + 1], c = ix[i + 2], y = (at(a, 1) + at(b, 1) + at(c, 1)) / 3, z = (at(a, 2) + at(b, 2) + at(c, 2)) / 3, x = (at(a, 0) + at(b, 0) + at(c, 0)) / 3;
    const j = names.findIndex(k => Math.abs(z - M[k].z(y)) < M[k].reach + .4 && Math.abs(x) < M[k].reach + .4); if (j < 0) rest.push(a, b, c); else sort(a, b, c, M[names[j]], j, 0); }
  for (const v of kinds) if (v.more.length) { const d = new Float32Array(v.d.length + v.more.length); d.set(v.d); d.set(v.more, v.d.length); v.d = d; }
  const all = rest, list = []; const base = rest.length;
  bins.forEach((L, j) => L.forEach((b, level) => { if (!b.length) return; list.push({ mast: names[j], level, from: all.length, count: b.length, ...box(b, P.d) }); for (const i of b) all.push(i); }));
  for (const v of kinds) m.setVerticesData(v.k, v.d, false, v.s); m.setIndices(all, total); CUT.set(m.geometry, { rest: base, list });
  // the middle of each break and how thick the spar is there, for the splintered ends
  names.forEach(k => { const q = M[k]; q.ring?.forEach((R, i) => { if (q.at[i] || R.length < 5) return; const mid = c => (Math.min(...R.map(p => p[c])) + Math.max(...R.map(p => p[c]))) / 2, x = mid(0), z = mid(2);
    q.at[i] = { x, y: q.cuts[i], z, r: Math.max(...R.map(p => Math.hypot(p[0] - x, p[2] - z))) }; }); delete q.ring; });
}
function box(ids, P) { const lo = new V3(1e9, 1e9, 1e9), hi = new V3(-1e9, -1e9, -1e9); for (const i of ids) { lo.minimizeInPlaceFromFloats(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); hi.maximizeInPlaceFromFloats(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); } return { lo, hi }; }

/** The yards of one mast that came as one part: their triangles sorted yard by yard. Returns the parts. */
export function cutYards(parts, C) {
  const J = C.J, Y = C.rig === 'ship' ? { yard_fore: J.MASTS.fore.yards.map(q => q.y), yard_main: J.MASTS.main.yards.map(q => q.y), yard_miztop: [J.MASTS.mizzen.yards[0].y, J.MASTS.mizzen.crossjack.y] }
    : C.rig === 'schooner' ? { yard_fore: C.SQUARES.map(q => q.y) } : {};
  for (const name in Y) { const part = parts[name]; if (!part) continue; const H = Y[name];
    for (const m of part.meshes) { const P = m.getVerticesData('position'), ix = m.getIndices(), bins = H.map(() => []), all = [], list = [];
      for (let i = 0; i < ix.length; i += 3) { const y = part.origin.y + (P[ix[i] * 3 + 1] + P[ix[i + 1] * 3 + 1] + P[ix[i + 2] * 3 + 1]) / 3; let j = 0; H.forEach((h, k) => { if (Math.abs(h - y) < Math.abs(H[j] - y)) j = k; }); bins[j].push(ix[i], ix[i + 1], ix[i + 2]); }
      bins.forEach((b, yard) => { if (!b.length) return; list.push({ yard, from: all.length, count: b.length, ...box(b, P) }); for (const i of b) all.push(i); });
      m.setIndices(all, m.getTotalVertices()); CUT.set(m.geometry, { rest: 0, list }); } }
  return parts;
}
/** The last n indices of mesh m are a flagstaff at the head of a mast: it goes with the uppermost piece of it. */
export function cutStaff(m, n, mast, level) { const total = m.getTotalIndices(), from = total - n; CUT.set(m.geometry, { rest: from, list: [{ mast, level, from, count: n, ...box(Array.from(m.getIndices()).slice(from), m.getVerticesData('position')) }] }); }

/** Draw of mesh m only what gone(section) does not take. */
export function leaveOut(m, gone) {
  const S = cutsOf(m); if (!S) return; const runs = S.rest ? [[0, S.rest]] : [];
  for (const q of S.list) { if (gone(q)) continue; const r = runs[runs.length - 1]; if (r && r[0] + r[1] === q.from) r[1] += q.count; else runs.push([q.from, q.count]); }
  m.setEnabled(runs.length > 0); if (runs.length) draw(m, runs); }
/** Draw these stretches of m's list ([from, count]). */
function draw(m, runs) { const n = m.getTotalVertices(), old = m.subMeshes;
  runs.forEach(([from, count], i) => { const s = old[i] || new B.SubMesh(0, 0, n, from, count, m, m, false); s.indexStart = from; s.indexCount = count; s.setBoundingInfo(m.getBoundingInfo()); }); old.length = runs.length; }
/** A mesh that draws only section q of mesh src: the same triangles on the graphics card, material and all. */
export function pieceOf(src, q, name) { const m = new B.Mesh(name, src.getScene()); src.geometry.applyToMesh(m); m.material = src.material; m.sideOrientation = src.sideOrientation; m.receiveShadows = src.receiveShadows; m.isPickable = false;
  if (q) { m.setBoundingInfo(new B.BoundingInfo(q.lo, q.hi)); draw(m, [[q.from, q.count]]); } return m; }
