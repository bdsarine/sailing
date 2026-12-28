// @ts-nocheck
// The marks a shot leaves on what it strikes and does not carry away: plaster flaked off round the hole down to the masonry, with
// cracks running from it; the pale spall of a ball on dressed stone; turned earth, sand and torn cobbles. They are pictures
// (public/textures/land/town_damage.webp, painted by tools/map/textures_damage.py), four by four on one sheet, laid on the
// building's own triangles, so that they bend round whatever is there and end where the wall ends. Plain geometry, no scene: the
// page lays the first one down in the frame of the hit, and the worker lays them again on what is left of the wall (ruin.ts).

/** Which pictures of the sheet are for what. */
export const SHEET = { plaster: [0, 1, 2, 3], stone: [4, 5, 6, 7], earth: [8, 9], sand: [10, 11], furrow: [12], cobble: [13, 14], pock: [15] };
/** How wide a picture is laid for a six-pounder's ball (m). */
const WIDE = { plaster: 2.9, stone: 2.5, earth: 2.6, sand: 2.6, furrow: 4.2, cobble: 2.3, pock: .9 };
const frac = v => v - Math.floor(v);

/** The mark of hit h: { sx, sy, sz } the place, { ax, ay, az } the way the face looks there, stuff: a name of SHEET, k: the ball's width against a
 *  six-pounder's, id: any number of its own. */
export function scarOf(h) {
  const L = SHEET[h.stuff] || SHEET.plaster, r = frac(Math.sin(h.id * 12.9898 + 4.1) * 43758.5453), q = frac(r * 91.7), cell = L[Math.floor(r * L.length)], flip = q < .5 ? -1 : 1;
  const n = [h.ax, h.ay, h.az]; let ux = n[2], uz = -n[0], l = Math.hypot(ux, uz); if (l < .2) { ux = h.gx ?? 1; uz = h.gz ?? 0; l = Math.hypot(ux, uz); } ux /= l; uz /= l;
  // (courses lie level, so a mark on a wall keeps upright; it is only turned over, and a little out of true)
  const u = [ux, 0, uz], v = [n[1] * uz, n[2] * ux - n[0] * uz, -n[1] * ux], a = (frac(q * 57.3) - .5) * .3, c = Math.cos(a), s = Math.sin(a), size = (WIDE[h.stuff] || 2.5) * (.85 + .35 * frac(q * 13.1)) * Math.pow(h.k || 1, .8) * (h.big || 1);
  return { p: [h.sx, h.sy, h.sz], n, u: u.map((e, i) => (e * c + v[i] * s) * flip / size), v: v.map((e, i) => (e * c - u[i] * s) / size), size, cu: (cell % 4) / 4, cv: 1 - (Math.floor(cell / 4) + 1) / 4, tint: h.tint || [1, 1, 1] };
}
/** The part of a flat many-sided face (corners [x, y, z, nx, ny, nz, ...]) that mark S covers, as loose triangles: put(x, y, z, n, u, v) for each corner. */
export function layScar(S, face, put, off = .008) {
  const [x0, y0, z0] = face[0], nx = face[0][3], ny = face[0][4], nz = face[0][5]; if (nx * S.n[0] + ny * S.n[1] + nz * S.n[2] < .45) return;
  if (Math.abs((x0 - S.p[0]) * nx + (y0 - S.p[1]) * ny + (z0 - S.p[2]) * nz) > 1.1) return;
  let P = face.map(q => { const x = q[0] - S.p[0], y = q[1] - S.p[1], z = q[2] - S.p[2]; return [q[0], q[1], q[2], x * S.u[0] + y * S.u[1] + z * S.u[2] + .5, x * S.v[0] + y * S.v[1] + z * S.v[2] + .5]; });
  for (const [i, sg, at] of [[3, 1, 0], [3, -1, -1], [4, 1, 0], [4, -1, -1]]) { const O = []; for (let k = 0; k < P.length; k++) { const A = P[k], B = P[(k + 1) % P.length], a = A[i] * sg - at, b = B[i] * sg - at; if (a >= 0) O.push(A); if (a >= 0 !== b >= 0) { const t = a / (a - b); O.push(A.map((e, j) => e + (B[j] - e) * t)); } } P = O; if (P.length < 3) return; }
  const n = [nx, ny, nz], e = .004; for (let k = 1; k + 1 < P.length; k++) for (const q of [P[0], P[k], P[k + 1]]) put(q[0] + nx * off, q[1] + ny * off, q[2] + nz * off, n, S.cu + (e + q[3] * (1 - 2 * e)) / 4, S.cv + (e + q[4] * (1 - 2 * e)) / 4);
}
/** The first triangle a line from o along d meets, of those in corners p (three numbers each), taken by list idx from `from` to `to`, or, without a list, one after another.
 *  best: what was met before, { t }: bettered or handed back. */
export function meet(p, n, idx, from, to, o, d, q, best) { const [ox, oy, oz] = o, [dx, dy, dz] = d;
  for (let i = from; i < to; i += 3) { const a = (idx ? idx[i] : i) * 3, b = (idx ? idx[i + 1] : i + 1) * 3, c = (idx ? idx[i + 2] : i + 2) * 3, ax = p[a], ay = p[a + 1], az = p[a + 2], ux = p[b] - ax, uy = p[b + 1] - ay, uz = p[b + 2] - az, vx = p[c] - ax, vy = p[c + 1] - ay, vz = p[c + 2] - az;
    const hx = dy * vz - dz * vy, hy = dz * vx - dx * vz, hz = dx * vy - dy * vx, D = ux * hx + uy * hy + uz * hz; if (D > -1e-9 && D < 1e-9) continue; const sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * hx + sy * hy + sz * hz) / D; if (u < 0 || u > 1) continue;
    const gx = sy * uz - sz * uy, gy = sz * ux - sx * uz, gz = sx * uy - sy * ux, v = (dx * gx + dy * gy + dz * gz) / D; if (v < 0 || u + v > 1) continue; const t = (vx * gx + vy * gy + vz * gz) / D; if (t > .01 && (!best || t < best.t)) best = { t, q, n: [n[a], n[a + 1], n[a + 2]] }; }
  return best; }
/** Lay mark S on those of the triangles that it covers (as meet). */
export function layOn(S, p, n, idx, from, to, put) { const r = S.size * .75; for (let i = from; i < to; i += 3) { const v = [0, 1, 2].map(k => (idx ? idx[i + k] : i + k) * 3), lo = c => Math.min(p[v[0] + c], p[v[1] + c], p[v[2] + c]), hi = c => Math.max(p[v[0] + c], p[v[1] + c], p[v[2] + c]);
  if (lo(0) > S.p[0] + r || hi(0) < S.p[0] - r || lo(2) > S.p[2] + r || hi(2) < S.p[2] - r || lo(1) > S.p[1] + r || hi(1) < S.p[1] - r) continue; layScar(S, v.map(a => [p[a], p[a + 1], p[a + 2], n[a], n[a + 1], n[a + 2]]), put); } }
