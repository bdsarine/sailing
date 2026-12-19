// @ts-nocheck
// Normals are written explicitly (outward), so materials should have backFaceCulling off and twoSidedLighting off.
// Geometry for the map kit: boxes, prisms, cylinders, roofs, arches and ropes as plain vertex lists (positions, normals,
// colours, world-scaled uvs) gathered into "batches", one per material, then made into one mesh each. Building a whole town
// this way costs a draw call per material, not per part. Every function takes world coordinates and returns nothing; it
// appends to the batch it is given.
import { B } from '../../game/core';

export type Col = number[];
/** A batch of triangles for one material. */
export function batch() { return { p: [], n: [], c: [], u: [], i: [] }; }
const V = (a, b) => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
const X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const N = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A flat quad a b c d (counter-clockwise seen from the front), uvs in metres / ts. */
export function quad(T, a, b, c, d, col, ts = 1) {
  const n = N(X(V(a, d), V(a, b))), k = T.p.length / 3, ux = N(V(a, b)), vy = N(X(n, ux));
  for (const q of [a, b, c, d]) { T.p.push(q[0], q[1], q[2]); T.n.push(n[0], n[1], n[2]); T.c.push(col[0], col[1], col[2], 1);
    const r = V(a, q); T.u.push((r[0] * ux[0] + r[1] * ux[1] + r[2] * ux[2]) / ts, (r[0] * vy[0] + r[1] * vy[1] + r[2] * vy[2]) / ts); }
  T.i.push(k, k + 2, k + 1, k, k + 3, k + 2); }
export function tri(T, a, b, c, col, ts = 1) {
  const n = N(X(V(a, c), V(a, b))), k = T.p.length / 3, ux = N(V(a, b)), vy = N(X(n, ux));
  for (const q of [a, b, c]) { T.p.push(q[0], q[1], q[2]); T.n.push(n[0], n[1], n[2]); T.c.push(col[0], col[1], col[2], 1);
    const r = V(a, q); T.u.push((r[0] * ux[0] + r[1] * ux[1] + r[2] * ux[2]) / ts, (r[0] * vy[0] + r[1] * vy[1] + r[2] * vy[2]) / ts); }
  T.i.push(k, k + 2, k + 1); }
/** Rotate (x, z) about a centre by ry (radians, the way Babylon turns a mesh: +ry turns +z toward +x). */
export const rot = (cx, cz, ry) => { const c = Math.cos(ry), s = Math.sin(ry); return (x, y, z) => [cx + x * c + z * s, y, cz - x * s + z * c]; };
/** A box: centre x y z, size w (x) h d (z), turned ry about y. Leave out faces with skip: 'b' bottom, 't' top. */
export function box(T, x, y, z, w, h, d, col, ry = 0, ts = 1, skip = 'b') {
  const f = rot(x, z, ry), a = w / 2, e = d / 2, y0 = y - h / 2, y1 = y + h / 2;
  const P = [f(-a, y0, -e), f(a, y0, -e), f(a, y0, e), f(-a, y0, e), f(-a, y1, -e), f(a, y1, -e), f(a, y1, e), f(-a, y1, e)];
  quad(T, P[0], P[1], P[5], P[4], col, ts); quad(T, P[1], P[2], P[6], P[5], col, ts); quad(T, P[2], P[3], P[7], P[6], col, ts); quad(T, P[3], P[0], P[4], P[7], col, ts);
  if (!skip.includes('t')) quad(T, P[4], P[5], P[6], P[7], col, ts); if (!skip.includes('b')) quad(T, P[3], P[2], P[1], P[0], col, ts); }
/** A box whose sides lean in toward the top (a battered wall, a pier): bottom w d, top w-2*inset d-2*inset. */
export function batter(T, x, y0, z, w, h, d, inset, col, ry = 0, ts = 1) {
  const f = rot(x, z, ry), a = w / 2, e = d / 2, ai = a - inset, ei = e - inset, y1 = y0 + h;
  const P = [f(-a, y0, -e), f(a, y0, -e), f(a, y0, e), f(-a, y0, e), f(-ai, y1, -ei), f(ai, y1, -ei), f(ai, y1, ei), f(-ai, y1, ei)];
  quad(T, P[0], P[1], P[5], P[4], col, ts); quad(T, P[1], P[2], P[6], P[5], col, ts); quad(T, P[2], P[3], P[7], P[6], col, ts); quad(T, P[3], P[0], P[4], P[7], col, ts); quad(T, P[4], P[5], P[6], P[7], col, ts); }
/** A cylinder along y (or along a direction): n sides, radii r0 at the bottom, r1 at the top. */
export function cyl(T, x, y0, z, r0, r1, h, n, col, capTop = true, ts = 1) {
  const k0 = T.p.length / 3;
  for (let s = 0; s <= n; s++) { const a = s / n * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), sl = (r0 - r1) / h, nn = N([c, sl, sn]);
    for (const [r, y] of [[r0, y0], [r1, y0 + h]]) { T.p.push(x + c * r, y, z + sn * r); T.n.push(nn[0], nn[1], nn[2]); T.c.push(col[0], col[1], col[2], 1); T.u.push(s / n * Math.PI * 2 * Math.max(r0, r1) / ts, (y - y0) / ts); } }
  for (let s = 0; s < n; s++) { const a = k0 + s * 2; T.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  if (capTop && r1 > .001) { const c0 = T.p.length / 3; T.p.push(x, y0 + h, z); T.n.push(0, 1, 0); T.c.push(col[0], col[1], col[2], 1); T.u.push(0, 0);
    for (let s = 0; s <= n; s++) { const a = s / n * Math.PI * 2; T.p.push(x + Math.cos(a) * r1, y0 + h, z + Math.sin(a) * r1); T.n.push(0, 1, 0); T.c.push(col[0], col[1], col[2], 1); T.u.push(Math.cos(a) * r1 / ts, Math.sin(a) * r1 / ts); }
    for (let s = 0; s < n; s++) T.i.push(c0, c0 + 2 + s, c0 + 1 + s); } }
/** A rod from a to b (a post, a rope, a barrel stave...), n sides. */
export function rod(T, a, b, r, n, col, ts = 1) {
  const d = V(a, b), L = Math.hypot(d[0], d[1], d[2]) || 1, ax = [d[0] / L, d[1] / L, d[2] / L], up = Math.abs(ax[1]) > .9 ? [1, 0, 0] : [0, 1, 0], u = N(X(ax, up)), v = X(u, ax), k0 = T.p.length / 3;
  for (let s = 0; s <= n; s++) { const t = s / n * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t), nn = [u[0] * c + v[0] * sn, u[1] * c + v[1] * sn, u[2] * c + v[2] * sn];
    for (const [q, l] of [[a, 0], [b, L]]) { T.p.push(q[0] + nn[0] * r, q[1] + nn[1] * r, q[2] + nn[2] * r); T.n.push(...nn); T.c.push(col[0], col[1], col[2], 1); T.u.push(s / n * 6.28 * r / ts, l / ts); } }
  for (let s = 0; s < n; s++) { const q = k0 + s * 2; T.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } }
/** A rope hanging between a and b, sagging by `sag` in the middle. */
export function rope(T, a, b, sag, r, col, segs = 6) { let p = a;
  for (let i = 1; i <= segs; i++) { const t = i / segs, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; rod(T, p, q, r, 4, col); p = q; } }
/** A hip roof (four slopes) over a w x d plan at height y, rising h, overhanging o; ridge along the longer side. */
export function hipRoof(T, x, y, z, w, d, h, o, col, ry = 0, ts = 1) {
  const f = rot(x, z, ry), a = w / 2 + o, e = d / 2 + o, r = Math.max(0, Math.abs(a - e)) * (a > e ? 1 : 0), q = Math.max(0, e - a);
  const A = f(-a, y, -e), Bq = f(a, y, -e), C = f(a, y, e), D = f(-a, y, e), R1 = a >= e ? f(-r, y + h, 0) : f(0, y + h, -q), R2 = a >= e ? f(r, y + h, 0) : f(0, y + h, q);
  if (a >= e) { quad(T, A, Bq, R2, R1, col, ts); quad(T, C, D, R1, R2, col, ts); tri(T, Bq, C, R2, col, ts); tri(T, D, A, R1, col, ts); }
  else { quad(T, Bq, C, R2, R1, col, ts); quad(T, D, A, R1, R2, col, ts); tri(T, A, Bq, R1, col, ts); tri(T, C, D, R2, col, ts); }
  // the eaves' underside, dark, so the overhang reads
  quad(T, D, C, Bq, A, col.map(v => v * .45), ts); }
/** A gable roof, ridge along x (in the turned frame), w x d, rising h, overhang o; gable ends filled with wall colour gc. */
export function gableRoof(T, x, y, z, w, d, h, o, col, gc, ry = 0, ts = 1) {
  const f = rot(x, z, ry), a = w / 2 + o, e = d / 2 + o;
  const A = f(-a, y, -e), Bq = f(a, y, -e), C = f(a, y, e), D = f(-a, y, e), R1 = f(-a, y + h, 0), R2 = f(a, y + h, 0);
  quad(T, A, Bq, R2, R1, col, ts); quad(T, C, D, R1, R2, col, ts);
  if (gc) { const ai = w / 2, ei = d / 2; tri(T, f(ai, y, -ei), f(ai, y, ei), f(ai, y + h * ei / e, 0), gc, ts); tri(T, f(-ai, y, ei), f(-ai, y, -ei), f(-ai, y + h * ei / e, 0), gc, ts); }
  quad(T, D, C, Bq, A, col.map(v => v * .45), ts); }
/** A pyramid cap (a tower's tiled roof, a sentry box's cap): square base s at y, height h. */
export function pyramid(T, x, y, z, s, h, col, ry = 0, ts = 1) { const f = rot(x, z, ry), a = s / 2, P = [f(-a, y, -a), f(a, y, -a), f(a, y, a), f(-a, y, a)], top = f(0, y + h, 0);
  for (let i = 0; i < 4; i++) tri(T, P[i], P[(i + 1) % 4], top, col, ts); }
/** A round arch in a wall plane: the opening's frame as voussoirs. Centre at the springing line (x, y, z), radius r,
 *  thickness t (into the wall), facing the turned -z. Also drops a dark panel behind if dark is given. */
export function arch(T, x, y, z, r, t, col, ry = 0, n = 7, dark = null, depth = .3) {
  const f = rot(x, z, ry), w = r * .22;
  for (let i = 0; i < n; i++) { const a0 = Math.PI * i / n, a1 = Math.PI * (i + 1) / n;
    const p = (a, rr, zz) => f(Math.cos(a) * rr, y + Math.sin(a) * rr, zz);
    quad(T, p(a0, r + w, -t / 2), p(a1, r + w, -t / 2), p(a1, r, -t / 2), p(a0, r, -t / 2), col);   // the face
    quad(T, p(a0, r, -t / 2), p(a1, r, -t / 2), p(a1, r, t / 2), p(a0, r, t / 2), col.map(v => v * .8));   // the soffit
  }
  if (dark) { const pts = []; for (let i = 0; i <= n; i++) { const a = Math.PI * i / n; pts.push(f(Math.cos(a) * r, y + Math.sin(a) * r, -t / 2 + depth)); }
    const c0 = f(0, y, -t / 2 + depth); for (let i = 0; i < n; i++) tri(T, c0, pts[i], pts[i + 1], dark); } }
/** A disc lying flat (a well's lid, a cobbled circle), as a fan. */
export function disc(T, x, y, z, r, n, col, ts = 1) { const c0 = T.p.length / 3; T.p.push(x, y, z); T.n.push(0, 1, 0); T.c.push(col[0], col[1], col[2], 1); T.u.push(x / ts, z / ts);
  for (let s = 0; s <= n; s++) { const a = s / n * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; T.p.push(px, y, pz); T.n.push(0, 1, 0); T.c.push(col[0], col[1], col[2], 1); T.u.push(px / ts, pz / ts); }
  for (let s = 0; s < n; s++) T.i.push(c0, c0 + 2 + s, c0 + 1 + s); }
/** Turn a batch into a mesh with the given material (or none). */
export function toMesh(T, name, scene, mat = null) {
  if (!T.i.length) return null;
  const m = new B.Mesh(name, scene), vd = new B.VertexData(); vd.positions = T.p; vd.normals = T.n; vd.colors = T.c; vd.uvs = T.u; vd.indices = T.i; vd.applyToMesh(m);
  if (mat) m.material = mat; m.isPickable = false; m.hasVertexAlpha = false; return m; }
/** Count triangles across batches (for the performance notes). */
export const tris = (...Ts) => Ts.reduce((a, T) => a + T.i.length / 3, 0);
