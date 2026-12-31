// @ts-nocheck
// The parts an English town is made of, for the pieces in houses.ts, landmarks.ts, waterfront.ts and props.ts: walls with real
// holes in them, leaded windows, boarded doors, shop boards, balconies, pent roofs, shingled and tiled roofs with a sag to
// them, dormers, casks. What each is taken from is in docs/towns/ENGLISH.md.
//
// A pen draws one building in a frame of its own: a point is [s, y, t], s along the front (0 its middle), y up from the
// ground floor, t back from the front line (so the street is at t < 0). It adds to the town's batches (kit/primitives.ts), one per
// material. The slots are the Spanish town's, so that buildTown, ruin.ts and damage.ts take an English town as they are;
// english/materials.ts puts other stuff in four of them:
//   RB brick   PL lapped boards and limewash   TL wood shingles and flat tiles   DK leaded glass, and whatever is plain dark
import { rot, rod, cyl, rope } from '../primitives';

export const mul = (c, k) => c.map(v => v * k), mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const h2 = (x, y, z = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };

/** Painted wood (lead white, stone colour) has no grain to show: it is drawn on the limewash. Oak and tar are bare wood. */
const painted = c => c[0] + c[1] + c[2] > 1.2 && c[0] - c[2] < .15;

/** What a face is made of: its batch, how many metres its picture spans across, and the band of the picture it uses (v from, m a band). */
export const STUFF = {
  brick: { T: 'RB', m: 2.35 }, board: { T: 'PL', m: 4.8, band: 0, bm: 2.4 }, lime: { T: 'PL', m: 4.8, band: .5, bm: 2.4 },
  shingle: { T: 'TL', m: 4.8, band: 0, bm: 2.4 }, tile: { T: 'TL', m: 4.8, band: .5, bm: 2.4 },
  // for the other towns (towns/materials.ts puts their pictures in the same slots): reeds and stakes set upright, daub; small yellow brick, lime over
  // rubble with deep openings; pantiles; palm leaf plaited in courses, fan palm in shaggy ones
  reed: { T: 'PL', m: 3.2, band: 0, bm: 1.6 }, daub: { T: 'PL', m: 3.2, band: .5, bm: 1.6 }, yellow: { T: 'PL', m: 4.8, band: 0, bm: 2.4 }, plaster: { T: 'PL', m: 4.8, band: .5, bm: 2.4 },
  pantile: { T: 'TL', m: 4.8, band: 0, bm: 2.4 }, palm: { T: 'TH', m: 4.8, band: 0, bm: 2.4 }, fan: { T: 'TH', m: 4.8, band: .5, bm: 2.4 },
  stone: { T: 'ST', m: 3 }, wood: { T: 'WD', m: 2 }, thatch: { T: 'TH', m: 1.5 }, iron: { T: 'IR', m: 1 }, cloth: { T: 'CL', m: 1 }, pave: { T: 'CB', m: 1 },
};
// colours: they tint pictures that have their own (brick, shingle, tile, stone) or are near grey (boards, limewash)
export const BRICK = [[1, .99, .97], [.86, .82, .80], [1.05, 1.06, .98], [.93, 1.0, 1.02]];
export const BOARD = { grey: [.70, .67, .62], silver: [.80, .79, .77], white: [.97, .95, .90], tar: [.36, .33, .31], drab: [.76, .68, .54], brown: [.52, .33, .25] };
export const LIME = [.97, .95, .89], STONE = [1, .97, .93], COPE = [.86, .83, .78], OAK = [.56, .46, .35], OAKD = [.38, .30, .23], DARK = [.05, .045, .04], IRON = [.12, .12, .13], ROPE = [.66, .55, .38];
export const LEAD = [.90, .88, .82], STONECOL = [.66, .64, .58];   // lead white, and the greyish 'stone colour', for joinery
export const SHINGLE = [[1, .97, .92], [.84, .79, .73], [1.08, 1.02, .93], [.93, .90, .87]], TILE = [[1, 1, 1], [.86, .86, .88], [1.05, 1.02, .95]];

/** Walls built up solid: their openings are deep, and have no wooden frame round the outside. */
const MASON = new Set(['brick', 'stone', 'yellow', 'plaster', 'rubble']);
STUFF.rubble = { T: 'RB', m: 2.5 };

/** o: { T: the batches, x, z: the middle of the front, ry: the way it faces, y: its floor, foot: how far the ground lies under the floor
 *  at its lowest (m, below 0), seed, far: the version seen from a ship, solid(x, z, w, d, ry), entrance(...) } */
export function pen(o) {
  const { T, x: X, z: Z, ry, y: Y = 0 } = o, f = rot(X, Z, ry), sn = Math.sin(ry), cs = Math.cos(ry), FAR = !!o.far;
  let sd = Math.floor(Math.abs(o.seed ?? (X * 73 + Z * 179)) * 97 + 13) % 2147483646 + 1; for (let i = 0; i < 4; i++) sd = sd * 16807 % 2147483647;
  const r = () => (sd = sd * 16807 % 2147483647) / 2147483647, pick = a => a[Math.floor(r() * a.length)], between = (a, b) => a + (b - a) * r();
  const P = p => f(p[0], Y + p[1], -p[2]), D = n => [n[0] * cs - n[2] * sn, n[1], -n[0] * sn - n[2] * cs];   // a point and a direction, out in the town
  const foot = o.foot ?? -.3;

  /** A convex face: pts in the pen's frame, uv for each, one colour or one for each, its normal turned toward want. */
  function put(slot, pts, uv, cols, want) {
    const many = Array.isArray(cols[0]); if (slot === 'WD' && painted(many ? cols[0] : cols)) { slot = 'PL'; const v0 = Math.min(...uv.map(q => q[1])); uv = uv.map(q => [q[0] * .4, .54 + Math.min(.4, (q[1] - v0) * .4)]); }
    const B = T[slot], k = B.p.length / 3; let n = [0, 0, 0]; for (let i = 1; i < pts.length - 1; i++) { const c = cross(sub(pts[i], pts[0]), sub(pts[i + 1], pts[0])); n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]]; } if (Math.hypot(...n) < 1e-7) return; n = unit(n); if (want && dot(n, want) < 0) n = mul(n, -1); n = D(n);
    pts.forEach((p, i) => { const q = P(p), c = many ? cols[i] : cols; B.p.push(q[0], q[1], q[2]); B.n.push(n[0], n[1], n[2]); B.c.push(c[0], c[1], c[2], 1); B.u.push(uv[i][0], uv[i][1]); });
    for (let i = 1; i < pts.length - 1; i++) B.i.push(k, k + i, k + i + 1); }
  const plain = [[.75, .5], [.76, .5], [.76, .51], [.75, .51]];   // (the glass picture's white half)
  const uvOf = (S, u, v, row) => { if (S.T === 'DK') return [.75, .5]; if (S.band == null) return [u / S.m, v / S.m]; const w = Math.min(.996, Math.max(.004, v / S.bm - row)); return [u / S.m, S.band + w * .5]; };

  /** A flat face lying in O + U u + V v, facing N: poly: its outline [[u, v] ...], convex; holes [[u0, u1, v0, v1] ...] left out of it.
   *  col: a colour or (u, v) => colour. u0, v0: where the picture starts; cuts: more heights to cut it at, for its shading. */
  function face(stuff, F, poly, holes, col, { u0 = 0, v0 = 0, cuts = [] } = {}) {
    const S = STUFF[stuff], { O, U, V, N } = F, vs = poly.map(p => p[1]), lo = Math.min(...vs), hi = Math.max(...vs), at = new Set([lo, hi]);
    for (const c of cuts) if (c > lo + .02 && c < hi - .02) at.add(c); for (const h of holes) for (const v of [h[2], h[3]]) if (v > lo + .001 && v < hi - .001) at.add(v);
    if (S.band != null) for (let k = Math.ceil((lo + v0) / S.bm + 1e-4); k * S.bm - v0 < hi - 1e-4; k++) at.add(k * S.bm - v0);
    const L = [...at].sort((a, b) => a - b), cf = typeof col === 'function' ? col : () => col;
    const clip = (Q, a, s, c) => { const R = []; for (let i = 0; i < Q.length; i++) { const p = Q[i], q = Q[(i + 1) % Q.length], dp = s * (p[a] - c), dq = s * (q[a] - c); if (dp >= -1e-6) R.push(p); if (dp > 1e-6 && dq < -1e-6 || dp < -1e-6 && dq > 1e-6) { const k = dp / (dp - dq); R.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); } } return R; };
    for (let i = 0; i < L.length - 1; i++) { const a = L[i], b = L[i + 1]; if (b - a < 1e-4) continue; const row = S.band != null ? Math.floor((a + b) / 2 / S.bm + v0 / S.bm) : 0, m = (a + b) / 2;
      let parts = [clip(clip(poly, 1, 1, a), 1, -1, b)]; for (const h of holes) if (h[2] < m && h[3] > m) parts = parts.flatMap(Q => [clip(Q, 0, -1, h[0]), clip(Q, 0, 1, h[1])]);
      for (const Q of parts) { if (Q.length < 3) continue; const us = Q.map(q => q[0]); if (Math.max(...us) - Math.min(...us) < .004) continue;
        put(S.T, Q.map(([u, v]) => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v, O[2] + U[2] * u + V[2] * v]), Q.map(([u, v]) => uvOf(S, u + u0, v + v0, row)), Q.map(([u, v]) => cf(u, v)), N); } } }

  /** A box between two corners, given as [s0, s1], [y0, y1], [t0, t1]. leave: faces left out, of s(-s) S(+s) b(ottom) t(op) f(ront) k(back). */
  function box(stuff, [s0, s1], [y0, y1], [t0, t1], col, leave = 'b', o = {}) {
    const up = [0, 1, 0], w = s1 - s0, h = y1 - y0, d = t1 - t0, tall = stuff === 'wood' && h > Math.max(w, d), g = (O, U, V, N, w, h, a, b) => tall && V === up ? face(stuff, { O, U: up, V: U, N }, [[0, 0], [h, 0], [h, w], [0, w]], [], col, { u0: b, v0: a, ...o }) : face(stuff, { O, U, V, N }, [[0, 0], [w, 0], [w, h], [0, h]], [], col, { u0: a, v0: b, ...o });
    if (!leave.includes('f')) g([s0, y0, t0], [1, 0, 0], up, [0, 0, -1], w, h, s0, y0); if (!leave.includes('k')) g([s0, y0, t1], [1, 0, 0], up, [0, 0, 1], w, h, s0, y0);
    if (!leave.includes('s')) g([s0, y0, t0], [0, 0, 1], up, [-1, 0, 0], d, h, t0, y0); if (!leave.includes('S')) g([s1, y0, t0], [0, 0, 1], up, [1, 0, 0], d, h, t0, y0);
    const flat = (y, n, c) => stuff === 'board' || stuff === 'lime' ? g([s0, y, t0], [1, 0, 0], [0, 0, 1], n, w, d, s0, .3) : w >= d ? g([s0, y, t0], [1, 0, 0], [0, 0, 1], n, w, d, s0, t0) : g([s0, y, t0], [0, 0, 1], [1, 0, 0], n, d, w, t0, s0);
    if (!leave.includes('t')) flat(y1, up); if (!leave.includes('b')) flat(y0, [0, -1, 0]); }
  const matte = (B, k) => { for (let i = k; i < B.u.length; i += 2) { B.u[i] *= .4; B.u[i + 1] = .54 + Math.min(.4, Math.abs(B.u[i + 1]) * .1); } };
  const bar = (a, b, rr, col, n = 4, slot = 'WD', half = 0) => { if (slot === 'WD' && painted(col)) { const k = T.PL.u.length; rod(T.PL, P(a), P(b), rr, n, col); matte(T.PL, k); } else if (slot === 'TL') { const k = T.TL.u.length; rod(T.TL, P(a), P(b), rr, n, col); for (let i = k + 1; i < T.TL.u.length; i += 2) T.TL.u[i] = .02 + (T.TL.u[i] - Math.floor(T.TL.u[i])) * .06 + half; } else { const B = T[slot], k = B.u.length; rod(B, P(a), P(b), rr, n, col, slot === 'WD' ? 2 : 1); if (slot === 'WD') for (let i = k; i < B.u.length; i += 2) [B.u[i], B.u[i + 1]] = [B.u[i + 1], B.u[i]]; } };   // (a pole's grain runs along it)
  const post = (s, t, y0, y1, w, col = OAK) => box('wood', [s - w / 2, s + w / 2], [y0, y1], [t - w / 2, t + w / 2], col);
  const drum = (slot, s, y, t, r0, r1, h, n, col, cap = true) => { const paint = slot === 'WD' && painted(col); if (paint) slot = 'PL'; const q = P([s, y, t]), B = T[slot], k = B.u.length; cyl(B, q[0], q[1], q[2], r0, r1, h, FAR ? Math.min(n, 5) : n, col, cap, slot === 'RB' ? 2.35 : slot === 'ST' ? 3 : 1); if (slot === 'DK') for (let i = k; i < B.u.length; i += 2) { B.u[i] = .75; B.u[i + 1] = .5; } else if (slot === 'PL') matte(B, k); };

  /* ---------- walls ---------- */
  // a wall's shading: damp and dirt at its foot, shade under its eaves, a little sun on the rest
  const shade = (c, h, lo = foot) => (u, v) => { const a = Math.min(1, Math.max(0, (v - .05) / .7)), b = Math.min(1, Math.max(0, (h - v) / .55)); return mul(c, (.70 + .30 * a) * (.74 + .26 * b) * (1 + .02 * Math.sin(u * 1.7 + v))); };
  /** The frame of a wall seen from outside: from corner a to corner b ([s, t]), its left to its right. u runs from a. */
  function wallFrame(a, b, y = 0) { const ds = b[0] - a[0], dt = b[1] - a[1], L = Math.hypot(ds, dt), U = [ds / L, 0, dt / L]; return { O: [a[0], y, a[1]], U, V: [0, 1, 0], N: [dt / L, 0, -ds / L], L }; }
  /** A wall of h m on the frame F, with openings: { u: middle, v: sill, w, h, kind, ... } (see opening()). gable: its peak's height over the
   *  wall head, off: where the peak is along it (.5 the middle). */
  function wall(stuff, F, h, col, openings = [], { gable = 0, off = .5, lo = foot, v0 = 0, u0 = 0, bare = false } = {}) {
    const L = F.L, poly = [[0, lo], [L, lo], [L, h]]; if (gable) poly.push([L * off, h + gable]); poly.push([0, h]);
    const H = h + gable, holes = FAR ? [] : openings.filter(q => q.kind !== 'flat').map(q => [q.u - q.w / 2, q.u + q.w / 2, q.v, q.v + q.h]);
    face(stuff, F, poly, holes, bare ? col : shade(col, H), { u0: u0 + X * .37 + Z * .61, v0, cuts: bare ? [] : [.75, H - .55] });
    for (const q of openings) opening(stuff, F, q, col); }
  const on = (F, u, v, d = 0) => [F.O[0] + F.U[0] * u + F.V[0] * v + F.N[0] * d, F.O[1] + F.U[1] * u + F.V[1] * v + F.N[1] * d, F.O[2] + F.U[2] * u + F.V[2] * v + F.N[2] * d];
  // a rectangle on a wall, d out from it; and a bar with its long sides, d0 to d1 out
  const masonry = s => s === 'brick' || s === 'stone' || s === 'rubble';
  const rect = (stuff, F, u0, u1, v0, v1, d, col) => { const S = STUFF[stuff]; put(S ? S.T : stuff, [on(F, u0, v0, d), on(F, u1, v0, d), on(F, u1, v1, d), on(F, u0, v1, d)], S ? [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => u1 - u0 > v1 - v0 || S.band != null || masonry(stuff) ? uvOf(S, u, S.band != null ? v - v0 + .3 : v, 0) : uvOf(S, v, u, 0)) : plain, col, F.N); };   // (wood runs along its piece; courses of brick and stone lie level)
  function strip(F, u0, u1, v0, v1, d0, d1, col, stuff = 'wood', sides = 2) { rect(stuff, F, u0, u1, v0, v1, d1, col); if (!sides) return; const tall = v1 - v0 > u1 - u0, S = STUFF[stuff], uv = l => [[0, 0], [l / S.m, 0], [l / S.m, .05], [0, .05]], neg = mul(F.N, 0);
    const level = masonry(stuff), dd = (d1 - d0) / S.m, side = (a, b, n, l) => put(S.T, [on(F, a[0], a[1], d0), on(F, b[0], b[1], d0), on(F, b[0], b[1], d1), on(F, a[0], a[1], d1)], !level ? uv(l) : a[0] === b[0] ? [[0, a[1] / S.m], [0, b[1] / S.m], [dd, b[1] / S.m], [dd, a[1] / S.m]] : [[a[0] / S.m, 0], [b[0] / S.m, 0], [b[0] / S.m, dd], [a[0] / S.m, dd]], mul(col, .82), n);
    if (tall || sides > 2) { side([u0, v0], [u0, v1], mul(F.U, -1), v1 - v0); side([u1, v0], [u1, v1], F.U, v1 - v0); }
    if (!tall || sides > 2) { side([u0, v1], [u1, v1], [0, 1, 0], u1 - u0); side([u0, v0], [u1, v0], [0, -1, 0], u1 - u0); } }

  /** An opening in a wall. q.kind:
   *  cross: a timber frame with a mullion and a transom, leaded lights in its four parts; two: a mullion only; one: a single casement;
   *  sash: (only for the newest and richest) two lights of six square panes, one over the other; door; shop: an unglazed shop window, its lower shutter
   *  let down for a counter, its upper one propped up for a shelter; load: a warehouse's or loft's boarded doors; vent: louvre-less slatted opening, barred: iron bars, no glass;
   *  hole: nothing in it. q.quarrel: 0 diamond, 1 square. q.trim: joinery's colour; q.shut: board shutters' colour, laid back against the wall */
  function opening(stuff, F, q, wallCol) {
    const { u, v, w, h } = q, k = q.kind, u0 = u - w / 2, u1 = u + w / 2, v1 = v + h, masonry = MASON.has(stuff), dp = q.depth ?? (masonry ? stuff === 'brick' || stuff === 'stone' ? .13 : .24 : .05), trim = q.trim || LEAD, rc = mul(wallCol, .72);
    const glassy = k === 'cross' || k === 'two' || k === 'one' || k === 'sash', door = k === 'door' || k === 'load';
    const light = (a0, a1, b0, b1, d, n, tone = 1) => { const i = (n & 1) * .25, j = q.quarrel ? .5 : 0, e = .004; put('DK', [on(F, a0, b0, d), on(F, a1, b0, d), on(F, a1, b1, d), on(F, a0, b1, d)], [[i + e, j + e], [i + .25 - e, j + e], [i + .25 - e, j + .5 - e], [i + e, j + .5 - e]], [tone, tone, tone], F.N); };
    if (FAR) { if (glassy) light(u0, u1, v, v1, .05, 0); else rect('DK', F, u0, u1, v, v1, .05, DARK); if (door) rect('wood', F, u0 + .03, u1 - .03, v, v1 - .04, .07, q.leaf || OAKD); return; }
    // the sides of the hole, and what is dark behind
    if (k !== 'flat') { const jamb = masonry ? stuff : 'wood', jc = masonry ? rc : mul(trim, .8), S = STUFF[jamb], uv = S.band == null ? l => [[0, 0], [l / S.m, 0], [l / S.m, dp / S.m], [0, dp / S.m]] : l => [[0, .5], [l, .5], [l, .5 + dp], [0, .5 + dp]].map(([a, b]) => uvOf(S, a, b, 0)), g = (a, b, n, l, c) => put(S.T, [on(F, ...a, 0), on(F, ...b, 0), on(F, ...b, -dp - .02), on(F, ...a, -dp - .02)], uv(l), c, n);
      g([u0, v], [u0, v1], F.U, h, jc); g([u1, v], [u1, v1], mul(F.U, -1), h, jc); g([u0, v1], [u1, v1], [0, -1, 0], w, mul(jc, .7)); g([u0, v], [u1, v], [0, 1, 0], w, mul(jc, 1.15)); }
    if (!glassy) rect('DK', F, u0, u1, v, v1, k === 'flat' ? .012 : -dp - .02, k === 'shop' ? mul(DARK, 1.6) : DARK);
    // over it: a flat arch of bricks on end, or a board to throw the rain off; under a window a sill
    if (masonry && k !== 'hole' && q.arch !== false) { const a = .23, x = .09, B = STUFF.brick; if (stuff === 'brick') put('RB', [on(F, u0 - .02, v1, .012), on(F, u1 + .02, v1, .012), on(F, u1 + x, v1 + a, .012), on(F, u0 - x, v1 + a, .012)], [[0, .1], [0, .1 + w / B.m], [a / B.m, .13 + w / B.m], [a / B.m, .07]], mul(wallCol, 1.12), F.N); else if (stuff === 'stone' || q.lintel) strip(F, u0 - .12, u1 + .12, v1, v1 + .22, 0, .05, STONE, 'stone', 3); }
    if (!masonry && k !== 'hole') { const c = trim, e = .09; strip(F, u0 - e, u0, v - (door ? 0 : .02), v1 + e, 0, .035, c); strip(F, u1, u1 + e, v - (door ? 0 : .02), v1 + e, 0, .035, c); strip(F, u0 - e - .03, u1 + e + .03, v1, v1 + e, 0, .06, c); }
    if (!door && k !== 'hole') strip(F, u0 - .1, u1 + .1, v - .09, v, 0, masonry ? .07 : .06, masonry && q.stone ? COPE : trim, masonry && q.stone ? 'stone' : 'wood');
    if (glassy) { const fw = .065, d = -dp + .045, g = -dp + .01, m = .055;
      const vt = k === 'cross' ? v + h * .60 : k === 'sash' ? v + h * .5 : v1, bays = k === 'one' || k === 'sash' ? 1 : k === 'two' && w > 1.5 ? 3 : 2;
      for (const [a, b, c, e] of [[u0, u0 + fw, v, v1], [u1 - fw, u1, v, v1], [u0, u1, v, v + fw], [u0, u1, v1 - fw, v1]]) strip(F, a, b, c, e, g, d, trim);
      for (let i = 1; i < bays; i++) { const c = u0 + w * i / bays; strip(F, c - m / 2, c + m / 2, v, v1, g, d + .012, trim); } if (vt < v1) strip(F, u0, u1, vt - m / 2, vt + m / 2, g, d + .012, trim);
      const ajar = q.ajar ? Math.floor(r() * bays) : -1;
      for (let i = 0; i < bays; i++) { const a = u0 + w * i / bays + .02, b = u0 + w * (i + 1) / bays - .02, tone = .8 + r() * .5;
        if (i === ajar) { // a casement standing open on its hinges
          rect('DK', F, a, b, v, vt, g, DARK); const hg = i ? b : a, sg = i ? 1 : -1, an = .5 + r() * .7, W = b - a, tip = [hg - sg * W * Math.cos(an), W * Math.sin(an)], n = unit([F.N[0], 0, F.N[2]]);
          const A = on(F, hg, v + .04, d), B2 = on(F, tip[0], v + .04, d + tip[1]), up = vt - v - .08, C = [B2[0], B2[1] + up, B2[2]], E = [A[0], A[1] + up, A[2]]; put('DK', [A, B2, C, E], [[.004, .004], [.246, .004], [.246, .496], [.004, .496]], [1.1, 1.1, 1.1], n); }
        else light(a, b, v + .03, vt, g, i, tone); if (vt < v1) light(a, b, vt, v1 - .03, g, i + 1, tone * .92); }
      if (k === 'sash') for (const c of [1 / 3, 2 / 3]) strip(F, u0 + w * c - .018, u0 + w * c + .018, v, v1, g, g + .02, trim, 'wood', 0); }
    if (k === 'barred') for (let i = 1; i < Math.max(3, Math.round(w / .16)); i++) { const c = u0 + w * i / Math.max(3, Math.round(w / .16)); bar(on(F, c, v, -dp * .4), on(F, c, v1, -dp * .4), .014, IRON, 4, 'IR'); }
    if (q.shut) for (const e of [-1, 1]) { const W = w / 2, c = e < 0 ? u0 - .1 - W : u1 + .1; strip(F, c, c + W, v, v1, .0, .045, q.shut, 'wood', 3); for (const y of [.18, .82]) strip(F, c + .03, c + W - .03, v + h * y - .05, v + h * y + .05, .045, .07, mul(q.shut, .9), 'wood', 0); }
    if (door) { const fw = .1, d = -dp + .06, lh = q.over ? v1 - q.over : v1, leaf = q.leaf || OAKD, two = q.two ?? w > 1.45, D0 = on(F, u, 0, 0), n = D(F.N), W = P(D0);
      for (const [a, b, c, e] of [[u0, u0 + fw, v, v1], [u1 - fw, u1, v, v1], [u0, u1, v1 - fw, v1]]) strip(F, a, b, c, e, -dp, d, trim);
      if (q.over) { strip(F, u0, u1, lh, lh + .07, -dp, d, trim); light(u0 + fw, u, lh + .07, v1 - fw, -dp + .02, 0); light(u, u1 - fw, lh + .07, v1 - fw, -dp + .02, 1); }
      if (!(q.main && o.entrance?.(W[0], W[2], n[0], n[2], Y + v, w - fw * 2, lh - v))) for (const [a, b] of two ? [[u0 + fw, u - .01], [u + .01, u1 - fw]] : [[u0 + fw, u1 - fw]]) {
        const nb = Math.max(2, Math.round((b - a) / .24)); for (let i = 0; i < nb; i++) rect('wood', F, a + (b - a) * i / nb + .006, a + (b - a) * (i + 1) / nb - .006, v + .02, lh - .02, -dp + .03 + .006 * (i % 2), mul(leaf, .88 + .24 * r()));
        for (const y of [.16, .5, .84]) strip(F, a + .04, b - .04, v + (lh - v) * y - .07, v + (lh - v) * y + .07, -dp + .035, -dp + .062, mul(leaf, .82), 'wood', 0); }
      if (k === 'load') { rect('iron', F, u0 + fw, u0 + fw + .5, v + .3, v + .36, -dp + .07, IRON); }
      else if (v < .5 && q.step !== false) { const g = o.ground ? o.ground(W[0] + n[0] * .8, W[2] + n[2] * .8) - Y : foot * .5, ns = Math.max(1, Math.min(5, Math.round((v - g) / .17))); for (let i = 0; i < ns; i++) { const e = .12 * i; stepBox(F, u0 - .12 - e, u1 + .12 + e, foot, v - .02 - i * .17, 0, .34 + i * .3); } } }
    if (k === 'shop') { const c = trim, bd = q.board || OAK, d = .5;   // (stall boards were let to stand 11 inches into a London street in 1667; here in the sand a little more)
      const B0 = v - .04; put('WD', [on(F, u0, B0, 0), on(F, u1, B0, 0), on(F, u1, B0 - .02, d), on(F, u0, B0 - .02, d)], [[0, 0], [w / 2, 0], [w / 2, d / 2], [0, d / 2]], bd, [0, 1, 0]); put('WD', [on(F, u0, B0 - .06, 0), on(F, u1, B0 - .06, 0), on(F, u1, B0 - .08, d), on(F, u0, B0 - .08, d)], plain, mul(bd, .5), [0, -1, 0]); strip(F, u0, u1, B0 - .08, B0 - .02, 0, d, mul(bd, .8), 'wood', 3);
      for (const e of [u0 + .12, u1 - .12]) bar(on(F, e, B0 - .5, .02), on(F, e, B0 - .08, d - .08), .028, OAKD);
      const top = [on(F, u0, v1 - .02, 0), on(F, u1, v1 - .02, 0), on(F, u1, v1 + .10, .85), on(F, u0, v1 + .10, .85)]; put('WD', top, [[0, 0], [w / 2, 0], [w / 2, .45], [0, .45]], bd, [0, 1, 0]); put('WD', top.map(p => [p[0], p[1] - .04, p[2]]), [[0, 0], [w / 2, 0], [w / 2, .45], [0, .45]], mul(bd, .55), [0, -1, 0]);
      for (const e of [u0 + .06, u1 - .06]) bar(on(F, e, v + h * .45, .02), on(F, e, v1 + .07, .78), .016, IRON, 3, 'IR');
      for (const [a, b] of [[u0, u0 + .08], [u1 - .08, u1]]) strip(F, a, b, v, v1, -dp, .01, c); wares(F, u0 + .12, u1 - .12, v - .02, d - .06, q.ware); } }
  /** A way in without a door frame of its own (a hut's). */
  const way = (F, u, v, w, h) => { const q = P(on(F, u, 0, 0)), n = D(F.N); return !!o.entrance?.(q[0], q[2], n[0], n[2], Y + v, w, h); };
  function stepBox(F, u0, u1, y0, y1, d0, d1) { const S = STUFF.stone, q = (a, uv, n, c) => put('ST', a, uv, c, n), w = (u1 - u0) / 3; q([on(F, u0, y1, d0), on(F, u1, y1, d0), on(F, u1, y1, d1), on(F, u0, y1, d1)], [[0, 0], [w, 0], [w, .1], [0, .1]], [0, 1, 0], COPE);
    q([on(F, u0, y0, d1), on(F, u1, y0, d1), on(F, u1, y1, d1), on(F, u0, y1, d1)], [[0, 0], [w, 0], [w, .1], [0, .1]], F.N, mul(COPE, .86)); for (const [u, s] of [[u0, -1], [u1, 1]]) q([on(F, u, y0, d0), on(F, u, y0, d1), on(F, u, y1, d1), on(F, u, y1, d0)], [[0, 0], [.1, 0], [.1, .1], [0, .1]], mul(F.U, s), mul(COPE, .8)); }
  // what lies on a shop's board: loaves, pewter and jugs, cloth, limes
  function wares(F, a, b, v, d, what = 'jugs') { if (FAR) return; const n = Math.floor((b - a) / .24); for (let i = 0; i < n; i++) { const c = a + (b - a) * (i + .5) / n, e = .08 + r() * (d - .16), q = on(F, c, v, e), p = P(q);
      if (what === 'cloth') rect('cloth', { ...F, O: [F.O[0] + F.N[0] * e, F.O[1], F.O[2] + F.N[2] * e] }, c - .1, c + .1, v, v + .1 + r() * .1, 0, pick([[.42, .24, .20], [.30, .36, .42], [.72, .66, .52], [.40, .38, .26]]));
      else if (what === 'bread') cyl(T.CL, p[0], p[1], p[2], .085, .05, .08, 6, [.66, .46, .26]); else if (what === 'pewter') cyl(T.IR, p[0], p[1], p[2], .10, .11, .035, 7, [.48, .49, .50]);
      else cyl(T.CL, p[0], p[1], p[2], .06, .035, .2, 6, pick([[.42, .32, .24], [.30, .34, .28], [.52, .44, .34]])); } }

  /* ---------- roofs ---------- */
  /** One slope: at(a, b): the point a (0..1) along and b (0 eaves .. 1 ridge) up it, uAt(a, b): m along its courses, L: m up it, W: m along the eaves. */
  function slope(stuff, at, uAt, L, W, col, want) {
    const S = STUFF[stuff], nu = FAR ? 1 : Math.max(1, Math.min(5, Math.ceil(W / 2.6))), bm = S.bm || L, bs = [0]; for (let k = 1; k * bm < L - .02; k++) bs.push(k * bm / L); bs.push(1);
    const grid = bs.map((b, j) => Array.from({ length: nu + 1 }, (_, i) => { const a = i / nu, p = at(a, b), g = h2(p[0] * .7 + X, p[1], p[2] * .7 + Z), c = mul(col, (.90 + .11 * b) * (.965 + .07 * g)); return { p, u: uAt(a, b), c }; }));
    for (let j = 0; j < bs.length - 1; j++) for (let i = 0; i < nu; i++) { const A = grid[j][i], Bq = grid[j][i + 1], C = grid[j + 1][i + 1], E = grid[j + 1][i], v0 = bs[j] * L, v1 = bs[j + 1] * L;
      const pts = [A, Bq, C, E], vs = [v0, v0, v1, v1], drop = Math.hypot(...sub(C.p, E.p)) < .02 ? 3 : -1, keep = [0, 1, 2, 3].filter(n => n !== drop);
      put(S.T, keep.map(n => pts[n].p), keep.map(n => uvOf(S, pts[n].u, vs[n], j)), keep.map(n => pts[n].c), want); } }
  /** A pitched roof over s0..s1, t0..t1 with its eaves at y. ridge: 's' along the front, 't' gable to the street; hip: 0 gables .. 1 full hips;
   *  over: the eaves, verge: past the gables; sag; skin: shingle | tile | thatch, or another town's pantile | palm | fan (STUFF) */
  function roof({ s0, s1, t0, t1, y, pitch = 1, ridge = 's', hip = 0, over = .28, verge = .12, sag = .05, skin = 'shingle', col, soffit = OAK, vl, vr }) {
    const alongS = ridge === 's', a0 = alongS ? s0 : t0, a1 = alongS ? s1 : t1, c0 = alongS ? t0 : s0, c1 = alongS ? t1 : s1, half = (c1 - c0) / 2, mid = (c0 + c1) / 2, L = a1 - a0, h = half * pitch, thick = STUFF[skin].T === 'TH' ? .22 : .07;
    const e0 = hip ? over : vl ?? verge, e1 = hip ? over : vr ?? verge, pt = (a, c, yy) => alongS ? [a, yy, c] : [c, yy, a], inset = Math.min(L / 2 - .02, half * hip), len = Math.hypot(half + over, h + over * pitch), yE = y - over * pitch + thick;
    const dipE = a => -sag * .35 * Math.sin(Math.PI * a), dipR = a => -sag * Math.sin(Math.PI * a), low = q => [q[0], q[1] - thick, q[2]];
    for (const sd of [-1, 1]) { const eave = a => pt(a0 - e0 + a * (L + e0 + e1), mid + sd * (half + over), yE + dipE(a)), rid = a => pt(a0 - (hip ? -inset : e0) + a * (L + (hip ? -2 * inset : e0 + e1)), mid, y + h + thick + dipR(a));
      const at = (a, b) => { const p = eave(a), q = rid(a); return [p[0] + (q[0] - p[0]) * b, p[1] + (q[1] - p[1]) * b, p[2] + (q[2] - p[2]) * b]; }, ax = alongS ? 0 : 2, uu = sd * 1.3 + X * .31; slope(skin, at, (a, b) => at(a, b)[ax] + uu, len, L, col, [0, 1, 0]);
      const n = alongS ? [0, 0, sd] : [sd, 0, 0]; const E0 = eave(0), E1 = eave(1), Em = eave(.5); for (const [p, q] of FAR ? [[E0, E1]] : [[E0, Em], [Em, E1]]) { put('TL' === STUFF[skin].T ? 'TL' : 'TH', [p, q, low(q), low(p)], [[0, .01], [.4, .01], [.4, .02], [0, .02]], mul(col, .55), n); }
      if (!FAR) { const wl = (a, s2) => pt(a0 + a * L, mid + sd * half, y - .02), A = low(E0), Bq = low(E1); put('WD', [A, Bq, wl(1), wl(0)], [[0, 0], [L / 2, 0], [L / 2, .15], [0, .15]], mul(soffit, .5), [0, -1, 0]); }
      if (!hip && !FAR) for (const [a, sgn] of [[0, -1], [1, 1]]) { if ((a ? e1 : e0) < .04) continue; const p = at(a, 0), q = at(a, 1), dn = v => [v[0], v[1] - .2, v[2]], nn = alongS ? [sgn, 0, 0] : [0, 0, sgn]; put('WD', [p, q, dn(q), dn(p)], [[0, 0], [len / 2, 0], [len / 2, .1], [0, .1]], mul(soffit, 1.1), nn); } }   // the barge boards
    if (hip) for (const sd of [-1, 1]) { const e = sd < 0 ? a0 - e0 : a1 + e1, ra = sd < 0 ? a0 + inset : a1 - inset, A = [e, mid - half - over], Bq = [e, mid + half + over], n = alongS ? [sd, .6, 0] : [0, .6, sd], lh = Math.hypot(inset + e0, h + over * pitch);
      const at = (a, b) => { const p = pt(A[0], A[1] + (Bq[1] - A[1]) * a, yE), q = pt(ra, mid, y + h + thick); return [p[0] + (q[0] - p[0]) * b, p[1] + (q[1] - p[1]) * b, p[2] + (q[2] - p[2]) * b]; }, ax = alongS ? 2 : 0; slope(skin, at, (a, b) => at(a, b)[ax] + sd * 2.1, lh, half * 2, mul(col, .97), n);
      put(STUFF[skin].T, [at(0, 0), at(1, 0), low(at(1, 0)), low(at(0, 0))], [[0, .01], [.4, .01], [.4, .02], [0, .02]], mul(col, .55), alongS ? [sd, 0, 0] : [0, 0, sd]);
      if (!FAR) put('WD', [low(at(0, 0)), low(at(1, 0)), pt(sd < 0 ? a0 : a1, mid + half, y - .02), pt(sd < 0 ? a0 : a1, mid - half, y - .02)], plain, mul(soffit, .5), [0, -1, 0]);
      if (!FAR) for (const a of [0, 1]) bar(at(a, .02), at(a, 1), .06, mul(col, .82), 4, STUFF[skin].T); }
    const R0 = pt(a0 - (hip ? -inset : e0), mid, y + h + thick), R1 = pt(a1 + (hip ? -inset : e1), mid, y + h + thick), Rm = pt((a0 + a1) / 2, mid, y + h + thick - sag); if (hip < 1 || L > 2 * half + .2) for (const [p, q] of FAR ? [[R0, R1]] : [[R0, Rm], [Rm, R1]]) if (Math.hypot(...sub(p, q)) > .05) bar(p, q, STUFF[skin].T === 'TH' ? .16 : .075, mul(col, .84), 4, STUFF[skin].T, skin === 'tile' ? .5 : 0);
    return { h, top: y + h + thick, at: (c, side) => y + (half - Math.abs(c - mid)) * pitch }; }
  /** The gable walls a roof leaves open: wall() with a gable does the same for a whole wall. */
  /** A dormer window ('Lutheran light') on a slope that rises from the front (side -1) or the back (1): at s, its sill y, its face at t. */
  function dormer({ s, y, t, w = 1.15, h = 1.15, side = -1, pitch, skin = 'shingle', col, wallStuff = 'board', wallCol = BOARD.grey, trim, quarrel = 0 }) {
    const F = side < 0 ? wallFrame([s - w / 2, t], [s + w / 2, t], y) : wallFrame([s + w / 2, t], [s - w / 2, t], y), dir = side < 0 ? 1 : -1, back = h / pitch, up = w * .42, deep = back + up / pitch;
    wall(wallStuff, F, h, wallCol, [{ u: w / 2, v: .14, w: w - .34, h: h - .3, kind: 'two', trim, quarrel }], { gable: up, lo: 0, bare: true });
    for (const e of [-1, 1]) { const S = s + e * w / 2; put('PL', [[S, y, t], [S, y + h, t], [S, y + h, t + dir * back]], [[0, .05], [0, .05 + h / 4.8], [back / 4.8, .05 + h / 4.8]], mul(wallCol, .85), [e, 0, 0]);
      const o2 = .13, E = S + e * o2, yE = y + h - o2 * up / (w / 2) + .05, R0 = [s, y + h + up + .05, t - dir * .14], R1 = [s, y + h + up + .05, t + dir * deep], A = [E, yE, t - dir * .14], Bq = [E, yE, t + dir * (back - o2 * .6)], ln = Math.hypot(w / 2 + o2, up + .1);
      put(STUFF[skin].T, [A, Bq, R1, R0], [[0, .01], [back / 4.8, .01], [deep / 4.8, .01 + ln / 4.8], [0, .01 + ln / 4.8]].map(([u, v]) => [u, v + (STUFF[skin].band || 0)]), mul(col, .97), [e * .5, 1, 0]);
      if (!FAR) { const dn = v => [v[0], v[1] - .11, v[2]]; put('WD', [A, R0, dn(R0), dn(A)], plain, trim ? mul(trim, .9) : OAK, [0, 0, -dir]); } } }

  /* ---------- what stands out from a front ---------- */
  /** A band of brick between the storeys, or a cornice under the eaves: along the wall F at height v. blocks: the brackets under a cornice. */
  function band(F, v, stuff = 'brick', col = BRICK[0], hgt = .19, out = .045) { strip(F, -.0, F.L, v, v + hgt, 0, out, col, stuff, 3); }
  function cornice(F, v, col = LEAD, big = 1, ends = .0, pitch = 1) { const o = .30 * big; v -= o * pitch + .03;   // (its outer edge stays under the slope of the roof)
    strip(F, -ends, F.L + ends, v - .13, v, 0, o, col, 'wood', 3); strip(F, -ends, F.L + ends, v - .26, v - .13, 0, o * .38, mul(col, .92), 'wood', 3); rect('wood', F, 0, F.L, v - .27, v - .26, .01, col);
    if (!FAR) { const n = Math.round(F.L / .52); for (let i = 0; i < n; i++) { const u = F.L * (i + .5) / n; strip(F, u - .05, u + .05, v - .22, v - .13, o * .38, o * .88, mul(col, .95), 'wood', 3); } } }
  /** A pent roof along a front, over the ground floor: u0..u1, its top at v, d deep. */
  function pent(F, u0, u1, v, d = .8, skin = 'shingle', col = SHINGLE[0], trim = OAK) { const dr = d * .55, S = STUFF[skin], L = Math.hypot(d, dr), A = on(F, u0, v - dr, d), Bq = on(F, u1, v - dr, d), C = on(F, u1, v, 0), E = on(F, u0, v, 0), W = u1 - u0;
    put(S.T, [A, Bq, C, E], [[0, 0], [W / S.m, 0], [W / S.m, L / S.m], [0, L / S.m]].map(([u, w]) => [u, w + .005 + S.band]), [mul(col, .9), mul(col, .9), col, col], [F.N[0], 1, F.N[2]]); const dn = (p, k = .1) => [p[0], p[1] - k, p[2]]; put('WD', [A, Bq, dn(Bq), dn(A)], [[0, 0], [W / 2, 0], [W / 2, .05], [0, .05]], trim, F.N); if (FAR) return;
    put('WD', [dn(A), dn(Bq), dn(C), dn(E)], plain, mul(trim, .45), [0, -1, 0]); for (const u of [u0, u1]) put('WD', [on(F, u, v - dr - .1, d), on(F, u, v - .1, 0), on(F, u, v, 0), on(F, u, v - dr, d)], plain, mul(trim, .8), mul(F.U, u === u0 ? -1 : 1));
    const n = Math.max(2, Math.round(W / 1.9)); for (let i = 0; i <= n; i++) { const u = u0 + .1 + (W - .2) * i / n; bar(on(F, u, v - dr - .62, .02), on(F, u, v - dr - .06, d - .1), .038, trim); } }
  /** A balcony on brackets: at u, its floor at v, W wide, d deep, turned balusters under a rail. 1684: 8 feet by 3 and a half. */
  function balcony(F, u, v, W = 2.44, d = 1.07, col = LEAD) { const u0 = u - W / 2, u1 = u + W / 2, floor = [on(F, u0, v, 0), on(F, u1, v, 0), on(F, u1, v, d), on(F, u0, v, d)]; put('WD', floor, [[0, 0], [W / 2, 0], [W / 2, d / 2], [0, d / 2]], OAK, [0, 1, 0]); put('WD', floor.map(p => [p[0], p[1] - .12, p[2]]), plain, mul(OAK, .45), [0, -1, 0]); strip(F, u0, u1, v - .14, v, 0, d, col, 'wood', 3);
    const rail = (a, b) => { bar([a[0], a[1] + .95, a[2]], [b[0], b[1] + .95, b[2]], .045, col); bar([a[0], a[1] + .1, a[2]], [b[0], b[1] + .1, b[2]], .03, col); if (FAR) return; const l = Math.hypot(a[0] - b[0], a[2] - b[2]), n = Math.max(2, Math.round(l / .17)); for (let i = 1; i < n; i++) { const k = i / n, x = a[0] + (b[0] - a[0]) * k, z = a[2] + (b[2] - a[2]) * k; drum('WD', x, a[1] + .1, z, .020, .034, .34, 4, col, false); drum('WD', x, a[1] + .44, z, .034, .016, .5, 4, col, false); } };
    const c = [on(F, u0 + .05, v, 0), on(F, u0 + .05, v, d - .05), on(F, u1 - .05, v, d - .05), on(F, u1 - .05, v, 0)]; for (let i = 0; i < 3; i++) rail(c[i], c[i + 1]); for (const p of c.slice(1, 3)) bar(p, [p[0], p[1] + 1.05, p[2]], .055, col);
    if (!FAR) for (const a of [u0 + .2, u1 - .2]) { bar(on(F, a, v - .85, .03), on(F, a, v - .16, d * .82), .055, col); bar(on(F, a, v - .9, .04), on(F, a, v - .14, .04), .055, col); } }
  /** A painted sign on an iron bracket: at u on the wall, v up; what: the picture (props.ts SIGNS). */
  function sign(F, u, v, what = null, col = [.30, .26, .22]) { if (FAR) return; bar(on(F, u, v, -.05), on(F, u, v, 1.35), .022, IRON, 4, 'IR'); bar(on(F, u, v - .5, 0), on(F, u, v, .6), .016, IRON, 3, 'IR'); const q = { O: on(F, u, v - .12, .35), U: F.N, V: [0, 1, 0], N: F.U, L: .9 }, back = { ...q, N: mul(F.U, -1) };
    for (const [G, sg] of [[q, 1], [back, -1]]) { const o = .025; rect('wood', G, 0, .9, -.78, 0, o, mul(col, .55)); rect('wood', G, .06, .84, -.72, -.06, o + .006, what?.ground || col); what?.draw?.((pts, c) => put('CL', pts.map(([a, b]) => { const e = .45 + a * .38; return on(G, e, -.39 + b * .32, o + .012); }), pts.map(() => [0, 0]), c, G.N)); }
    for (const e of [.45, 1.15]) bar(on(F, u, v, e), on(F, u, v - .14, e), .010, IRON, 3, 'IR'); }
  /** A brick chimney stack from y0 to y1, w along the front, d back, with an oversailing head (no pots: they come later). */
  function stack(s, t, y0, y1, w = .75, d = .75, col = BRICK[1]) { box('brick', [s - w / 2, s + w / 2], [y0, y1 - .3], [t - d / 2, t + d / 2], col); box('brick', [s - w / 2 - .06, s + w / 2 + .06], [y1 - .3, y1 - .14], [t - d / 2 - .06, t + d / 2 + .06], mul(col, 1.05), ''); box('brick', [s - w / 2 - .02, s + w / 2 + .02], [y1 - .14, y1], [t - d / 2 - .02, t + d / 2 + .02], mul(col, .95));
    put('DK', [[s - w / 2 + .14, y1 + .01, t - d / 2 + .14], [s + w / 2 - .14, y1 + .01, t - d / 2 + .14], [s + w / 2 - .14, y1 + .01, t + d / 2 - .14], [s - w / 2 + .14, y1 + .01, t + d / 2 - .14]], plain, DARK, [0, 1, 0]); }

  /* ---------- casks and such ---------- */
  /** A cask standing or on its side (turn: which way it lies). h: its height, d: across the head. */
  function cask(s, y, t, { h = .82, d = .5, lie = false, turn = 0, col = [.50, .36, .22], hoops = 'IR' } = {}) { const n = FAR ? 5 : 9, rr = d / 2, bl = rr * 1.18;
    const ring = []; const A = P([s, y, t]), dir = lie ? [Math.cos(turn), 0, Math.sin(turn)] : [0, 1, 0], wd = lie ? D(dir) : dir, base = lie ? [A[0] - wd[0] * h / 2, A[1] + bl, A[2] - wd[2] * h / 2] : A, a1 = lie ? [0, 1, 0] : [1, 0, 0], a2 = lie ? [-wd[2], 0, wd[0]] : [0, 0, 1];
    const prof = [[0, rr], [.25, bl * .965], [.5, bl], [.75, bl * .965], [1, rr]], tube = (B, pr, c, cut = null) => { const k = B.p.length / 3; for (const [q, R] of pr) for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, c1 = Math.cos(a), s1 = Math.sin(a), nn = [a1[0] * c1 + a2[0] * s1, a1[1] * c1 + a2[1] * s1, a1[2] * c1 + a2[2] * s1]; B.p.push(base[0] + wd[0] * q * h + nn[0] * R, base[1] + wd[1] * q * h + nn[1] * R, base[2] + wd[2] * q * h + nn[2] * R); B.n.push(...nn); const g = .9 + .2 * h2(i, 3); B.c.push(c[0] * g, c[1] * g, c[2] * g, 1); B.u.push(q * h / 2, i / n * R * 3.1); }
        for (let j = 0; j < pr.length - 1; j++) for (let i = 0; i < n; i++) { const e = k + j * (n + 1) + i; B.i.push(e, e + 1, e + n + 1, e + 1, e + n + 2, e + n + 1); } };
    tube(T.WD, FAR ? [prof[0], prof[2], prof[4]] : prof, col); for (const [q, sg] of lie ? [[0, -1], [1, 1]] : [[1, 1]]) { const B = T.WD, k = B.p.length / 3, c = mul(col, .85), q2 = q ? .965 : .035; B.p.push(base[0] + wd[0] * q2 * h, base[1] + wd[1] * q2 * h, base[2] + wd[2] * q2 * h); B.n.push(wd[0] * sg, wd[1] * sg, wd[2] * sg); B.c.push(...c, 1); B.u.push(0, 0); for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, c1 = Math.cos(a) * rr, s1 = Math.sin(a) * rr; B.p.push(base[0] + wd[0] * q2 * h + a1[0] * c1 + a2[0] * s1, base[1] + wd[1] * q2 * h + a1[1] * c1 + a2[1] * s1, base[2] + wd[2] * q2 * h + a1[2] * c1 + a2[2] * s1); B.n.push(wd[0] * sg, wd[1] * sg, wd[2] * sg); B.c.push(...c, 1); B.u.push(c1 / 2, s1 / 2); if (i) B.i.push(k, k + i, k + i + 1); } }
    if (!FAR) for (const [a, b] of [[.06, .11], [.27, .31], [.69, .73], [.89, .94]]) { const R = q => { const i = Math.min(3, Math.floor(q * 4)), k = q * 4 - i; return prof[i][1] + (prof[i + 1][1] - prof[i][1]) * k + .008; }; tube(T[hoops], [[a, R(a)], [b, R(b)]], hoops === 'IR' ? IRON : [.46, .36, .22]); } }
  /** A solid the walkers go round, given in the pen's frame. */
  const solid = (s, t, w, d) => { const q = P([s, 0, t]); o.solid?.(q[0], q[2], w, d, ry); };
  const line = (a, b, sag, rr, col = ROPE) => { if (!FAR) rope(T.WD, P(a), P(b), sag, rr, col, 5); };
  /** A pen for a part of this building, its front's middle at [s, t]. */
  const part = (s, t, i = 0, door = true, turn = 0) => { const q = P([s, 0, t]); return pen({ ...o, x: q[0], z: q[2], ry: ry + turn, seed: (o.seed ?? 1) + i * 7.3 + 1, entrance: door ? o.entrance : undefined }); };
  /** Smoke rising from a hearth, a grill or a kettle: drawn by whoever shows the town (land/gallery.ts). k: how much. */
  const smoke = (s, y, t, k = 1) => { const q = P([s, y, t]); if (!FAR) o.smoke?.(q[0], q[1], q[2], k); };
  return { way, smoke, uvOf, sub: part, T, P, D, r, pick, between, foot, FAR, Y, ry, put, face, box, bar, post, drum, wallFrame, wall, on, rect, strip, opening, roof, slope, dormer, band, cornice, pent, balcony, sign, stack, cask, solid, line, plain, shade, ground: o.ground };
}
