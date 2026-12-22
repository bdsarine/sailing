// @ts-nocheck
// Bare rock inland: the crags of the map data (terrain.ts CRAGS, kit/island.ts) and the smaller outcrops that break
// through any steep hillside. Weathered limestone comes out of a slope as a heap of jointed blocks in beds, so that is
// what is built: joints cut the outcrop into cells, great and small, with a column of rock in each standing as high as its
// lump of the crag does there, stepping down in front and sinking into the turf at the ends and the
// back; then the blocks that have come away, lying on the slope below. Flat faces, so the low sun picks out every one.
//   cragRise(g, along, back) -> how much the ground stands up under and behind a crag (terrain.ts, kit/island.ts)
//   cragSites(M, o) -> the small outcrops on steep ground, as crags of their own (no rise of the ground: rock only)
//   cragFace(T, g, M, o) -> the rock, appended to the batch T (and to o.ledges the places where scrub has a hold on it)
// Pure arrays and seeded noise, so a worker can build it.
import { n3, h3 } from './noise';
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const vn = (x, z) => n3(x, z, .5);

/** How tall a crag stands along its length, 0..1: highest somewhere off the middle, in two or three lumps, nothing at the ends. */
function swell(g, u) { const pk = (h3(g.x, g.z, 3) - .5) * .5 * g.w, half = g.w / 2 + 5, a = u < pk ? (pk - u) / (pk + half) : (u - pk) / (half - pk);
  return smooth(1, .2, a) * (.6 + .55 * smooth(.25, .65, vn(u * .19 + g.x, g.z * .37))); }
/** The crag's front line wanders in and out of the hillside; a cave cuts it well back. */
const caveAt = g => (h3(g.x, g.z, 9) - .5) * .2 * g.w, caveW = g => Math.min(10, g.w * .4);
function front(g, u) { return 4.4 * (vn(u * .14 + g.x * .7, g.z * .31) - .5) + (g.cave ? 5.5 * (1 - smooth(.35, .62, Math.abs(u - caveAt(g)) / caveW(g))) : 0); }
/** The plain step the map's rain was first run over (terrain.ts): the crags' ground is worn from it afterwards. */
export function cragShelf(g, along, back) { return Math.abs(along) < g.w / 2 + 10 && back > -2 && back < 30 ? g.h * .7 * smooth(-1, 3, back) * (1 - smooth(8, 30, back)) * (1 - smooth(g.w / 2 - 4, g.w / 2 + 10, Math.abs(along))) : 0; }
export function cragRise(g, along, back) { if (Math.abs(along) > g.w / 2 + 10 || back < -14 || back > 34) return 0;
  const b = back - front(g, along), c = g.cave ? 1 - smooth(.42, .62, Math.abs(along - caveAt(g)) / caveW(g)) : 0;   // (a cave's floor is dug level into the slope)
  return -c * 1.15 * Math.max(0, Math.min(6, b + 9.5)) * (1 - smooth(-3.4, -.6, b)) + g.h * .68 * swell(g, along) * smooth(-1.6, 3.2, b) * (1 - smooth(5, 26, b + 7 * (vn(along * .09 + 4, g.x) - .5))); }

/** Small outcrops wherever the hills are steep enough to have shed their soil: o.step metres apart at the closest. */
export function cragSites(M, o = {}) { const S = o.step || 22, B0 = M.BOX || { x0: M.BOUNDS.x0 - 60, x1: M.BOUNDS.x1 + 60, z0: M.BOUNDS.z0, z1: M.BOUNDS.z1 + 60 }, out = [];
  const segD = (x, z, L) => { let d = 1e9; for (let i = 0; i < L.length - 1; i++) { const a = L[i], b = L[i + 1], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz))); d = Math.min(d, Math.hypot(x - a.x - dx * t, z - a.z - dz * t)); } return d; };
  for (let j = 0, z0 = B0.z0; z0 < B0.z1; j++, z0 += S) for (let i = 0, x0 = B0.x0; x0 < B0.x1; i++, x0 += S) {
    const r = k => h3(i * 1.37 + k, j * 2.11, 17), x = x0 + r(0) * S, z = z0 + r(1) * S; if (M.coastD(x, z) < 9) continue;
    const e = 5, gx = (M.hAt(x + e, z) - M.hAt(x - e, z)) / (2 * e), gz = (M.hAt(x, z + e) - M.hAt(x, z - e)) / (2 * e), sl = Math.hypot(gx, gz);
    // they come in groups, more of them the steeper it is
    if (sl < .55 || r(2) > smooth(.55, 1.25, sl) * (.3 + .9 * smooth(.35, .7, vn(x * .021 + 3, z * .021)))) continue;
    const k = M.kindAt(x, z); if (k === 0 || k === 4 || k === 5 || k === 6 || k === 7 || k === 8) continue;
    const cn = M.cliffNear(x, z); if (cn.H > 1.5 && cn.d < 30) continue;
    if (M.CRAGS.some(g => Math.hypot(x - g.x, z - g.z) < g.w / 2 + 9) || M.BUILDINGS.some(b => Math.abs(x - b.x) < b.w / 2 + 14 && Math.abs(z - b.z) < b.d / 2 + 14)) continue;
    if (Math.min(segD(x, z, M.TRAIL), segD(x, z, M.ROAD), segD(x, z, M.LANE)) < 13 || Math.hypot(x - M.COVE.x, z - M.COVE.z) < 45 || Math.hypot(x - M.LOOKOUT.x, z - M.LOOKOUT.z) < 20) continue;
    const big = Math.min(1, sl / 1.5) * (.45 + .55 * r(3)); out.push({ x, z, w: 6 + 17 * big * (.4 + .6 * r(4)), h: 1.8 + 4.4 * big, ang: Math.atan2(-gx, -gz) + (r(5) - .5) * .7, small: true }); }
  return out; }

/** One block or column of rock: P its corners ([x, z]), y1 its top, lows[i]: how far down the side from corner i to the next
 *  needs drawing. B: its beds (their thickness and dip), the tilt of its top, how it widens downward (lean), its colours. */
function column(T, P, y1, lows, B) {
  const n = P.length, cx = P.reduce((s, p) => s + p[0], 0) / n, cz = P.reduce((s, p) => s + p[1], 0) / n, { bed, dip, seed, shade } = B, tilt = B.tilt || dip;
  const dy = (x, z) => dip[0] * (x - B.x) + dip[1] * (z - B.z), q0 = Math.floor((y1 - .05 - dy(cx, cz)) / bed), low = Math.min(...lows), w = Math.min(...P.map(p => Math.hypot(p[0] - cx, p[1] - cz)));
  // a ring of the block's outline at a height, drawn in (or, hard beds, out) by some of its width
  const ring = (y, inset, id, tl = dip) => P.map((p, i) => { const dx = p[0] - cx, dz = p[1] - cz, l = Math.hypot(dx, dz) || 1, k = 1 - (inset + Math.min(.5, .3 * w) * (h3(i + seed, id * 1.7, 5) - .5) - B.lean * (y1 - y)) / l;
    const x = cx + dx * k, z = cz + dz * k; return [x, y + tl[0] * (x - cx) + tl[1] * (z - cz) + .35 * (h3(i * 3.1 + seed, id, 8) - .5), z]; });
  const tri = (a, b, c, side, id) => { const k = T.p.length / 3; for (const q of [a, b, c]) { const col = shade(q, side, id, y1); if (q.foot) for (let e = 0; e < 3; e++) col[e] *= .62; T.p.push(q[0], q[1], q[2]); T.n.push(0, 0, 0); T.u.push((q[0] + q[2]) / 8, q[1] / 8); T.c.push(col[0], col[1], col[2], 1); } T.i.push(k, k + 2, k + 1); };
  const face = (a, b, c, d, side, id) => { if ((id * 7 + side) & 1) { tri(a, b, c, side, id); tri(a, c, d, side, id); } else { tri(a, b, d, side, id); tri(b, c, d, side, id); } };
  // the top: a small rock's is one crooked face; a big one's is broken back all round by a different amount at every corner,
  // to a few pitched faces and never a flat lid
  let up = ring(y1, 0, 92, tilt); if (B.plain) for (let i = 1; i < n - 1; i++) tri(up[0], up[i], up[i + 1], -2, 0);
  else { const hi = P[Math.floor(h3(seed, 5, 5) * n)], t0 = up.map((p, i) => { const dx = p[0] - cx, dz = p[2] - cz, k = 1 - w * (.08 + .3 * h3(i, seed, 21)) / (Math.hypot(dx, dz) || 1); return [cx + dx * k, p[1] + .1 * w * (h3(i, seed, 23) - .3), cz + dz * k]; });
    const mid = [cx + (hi[0] - cx) * .35, y1 + w * (.02 + .24 * h3(seed, 4, 4)) + tilt[0] * (hi[0] - cx) * .35 + tilt[1] * (hi[1] - cz) * .35, cz + (hi[1] - cz) * .35]; up = up.map((p, i) => [p[0], p[1] - .45 * w * (.2 + h3(i, seed, 22)), p[2]]);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(t0[i], t0[j], mid, -2, 0); if (lows[i] < y1 - .3) face(up[i], up[j], t0[j], t0[i], -2, 0); } }
  for (let q = q0; q > q0 - 14; q--) { let yb = (q - .55 * (h3(q, B.x, 2) - .5) - .3 * (h3(seed, q, 13) - .5)) * bed + dy(cx, cz), hard = h3(q * .73, B.z, 1); if (yb > y1 - .5 * bed) continue; const last = yb <= low; if (last) yb = low;
    // (a bed that juts out past the one over it leaves a ledge; one that has worn back needs nothing drawn between them)
    const dn = ring(yb, .4 * (1 - hard), q), out = h3(q - 1, B.z + seed * .3, 6), ledge = !B.plain && out > .5, nx = ledge ? ring(yb - .05, -.85 * (out - .2), q + .5) : dn.map(p => [...p]); dn.forEach(p => (p.foot = 1));   // (the shadow line of the parting)
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, yl = lows[i]; if (Math.max(up[i][1], up[j][1]) < yl) continue; face(dn[i], dn[j], up[j], up[i], i, q); if (ledge && !last && yb > yl) face(nx[i], nx[j], dn[j], dn[i], i, q); }
    if (last) break; up = nx; }
}

/** The joints: a cell of rock round each point ({ u, v, r }: r its size), by clipping with the line half way to each neighbour.
 *  Each corner is [u, v, the neighbour beyond the side that starts there]. Cells run longer along the outcrop than into it. */
function joints(pts, LONG) { return pts.map((p, i) => { const R = p.r * 1.5; let P = [[-R, -R, -1], [R, -R, -1], [R, R, -1], [-R, R, -1]];
  pts.forEach((q, k) => { if (k === i) return; const dx = (q.u - p.u) * LONG, dy = q.v - p.v, L = Math.hypot(dx, dy); if (L > R * 3) return; const nx = dx / L, ny = dy / L, m = L * p.r / (p.r + q.r), O = [];
    for (let a = 0; a < P.length; a++) { const A = P[a], B = P[(a + 1) % P.length], da = A[0] * nx + A[1] * ny - m, db = B[0] * nx + B[1] * ny - m, X = () => { const t = da / (da - db); return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; };
      if (da <= 0) { O.push(A); if (db > 0) O.push([...X(), k]); } else if (db <= 0) O.push([...X(), A[2]]); } P = O; });
  // (short sides are not worth their faces)
  for (let a = 0; P.length > 4 && a < P.length;) { const A = P[a], B = P[(a + 1) % P.length]; if (Math.hypot(A[0] - B[0], A[1] - B[1]) < p.r * .55) { A[2] = B[2]; P.splice((a + 1) % P.length, 1); if ((a + 1) > P.length) a = 0; } else a++; }
  return P.map(c => [p.u + c[0] / LONG, p.v + c[1], c[2]]); }); }

/** A crag's rock (g: { x, z, w, h, ang, cave, small }) into the batch T. o.pal: [pale, grey, ochre]; o.grass: the green on
 *  its tops; o.rs: blocks and beds this much bigger (an island seen from far off). */
export function cragFace(T, g, M, o) {
  let sd = Math.floor(Math.abs(g.x * 131 + g.z * 71)) % 99991 + 11; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647; r(); r();
  const fx = Math.sin(g.ang), fz = Math.cos(g.ang), ax = fz, az = -fx, rs = Math.sqrt(o.rs || 1), sm = g.small, hAt = M.hAt, at = (u, v) => [g.x + ax * u - fx * v, g.z + az * u - fz * v], ground = p => hAt(p[0], p[1]);
  const LONG = sm ? .5 : .6, bed = (sm ? 2.1 : 2.4) * rs * (.8 + .5 * r()), dip = [(r() - .5) * .2, (r() - .5) * .2], half = g.w / 2 + (sm ? 0 : 4), v0 = sm ? -2 : -6.5, v1 = sm ? 1.8 : 8.5, wand = u => (sm ? 2.4 * (vn(u * .2 + g.x, g.z) - .5) : front(g, u));
  /* the cells: great blocks and small ones, thrown down at random and never nearer than their sizes let them be */
  const pts = []; for (let k = 0; k < (sm ? 60 : 420); k++) { const u = (r() * 2 - 1) * half, v = v0 + (v1 - v0) * r(), sz = (sm ? .85 + 1.6 * r() * r() : 1.15 + 1.75 * r() * r()) * rs * (k < 25 && !sm ? 1.3 : 1), c = { u, v: v + wand(u), r: sz };
    if (pts.every(q => Math.hypot((q.u - c.u) * LONG, q.v - c.v) > (q.r + c.r) * .84)) pts.push(c); }
  /* how high each one stands: over the ground at its back by its share of the crag */
  const cu = caveAt(g), cw = g.cave ? caveW(g) : 0, K = v => (sm ? .3 * smooth(3.5, 0, v) : .3 * smooth(-8, -.5, v) * smooth(9.5, 2, v)), slope = [(hAt(g.x + 3, g.z) - hAt(g.x - 3, g.z)) / 6, (hAt(g.x, g.z + 3) - hAt(g.x, g.z - 3)) / 6];
  // (the cells stand in a few lumps, each about as high all over, so it reads as one mass with joints in it and not as pillars)
  const heap = Array.from({ length: sm ? 2 : 3 + Math.round(g.w / 8) }, () => ({ u: (r() * 2 - 1) * half, v: v0 + (v1 - v0) * r(), k: .35 + r() })), lumpAt = p => { let b = null, bd = 1e9; for (const q of heap) { const d = Math.hypot((q.u - p.u) * .8, q.v - p.v); if (d < bd) { bd = d; b = q; } } return b.k; };
  const top = pts.map(p => { const v = p.v - wand(p.u), sw = swell(g, p.u), a = r(), b = r(), k = K(v), lump = lumpAt(p);
    if (b > (sm ? 1.8 * sw : 9 * k * sw + .05)) return -99; if (cw && Math.abs(p.u - cu) < cw * .46 + p.r && v < 1.5 + p.r * .5) return -99;   // (the cave's mouth stays open: its roof is laid over it below)
    return Math.max(ground(at(p.u, p.v + p.r * .7)), ground(at(p.u, p.v)) + .3) + g.h * sw * k * lump * (.8 + .45 * a) * (sm ? 1.1 : 1.3) - (sm ? .2 : 0); });
  /* the colours: pale, grey and ochre beds, dark stains down the faces, soil and shadow in the joints and at the foot, turf on the tops */
  const shadeOf = seed => (q, side, id, y1) => { const [x, y, z] = q, n = vn(x * .16 + z * .05, z * .16 + y * .1), t = h3(id * .73, g.z, 1), gy = hAt(x, z);
    let c = mix(o.pal[0], t > .5 ? o.pal[1] : o.pal[2], .15 + 1.6 * Math.abs(t - .5)); c = mix(c, o.pal[1], .3 * h3(seed, 2, 7));
    c = mix(c, [.33, .31, .27], .62 * smooth(.42, .78, vn((x - z) * .55 + seed * .1, y * .12)));   // rain stains
    if (side === -2) { c = mix(c, [.8, .78, .7], .3 * smooth(.4, .7, n)); const m = smooth(.42, .62, vn(x * .3 + 9, z * .3)) * (1 - smooth(1.6, 4.5, y - gy)); c = mix(c, o.grass, .85 * m); }
    else { const deep = Math.min(1, Math.max(0, (y1 - y) / 5)); c = mix(c, [.24, .21, .16], .3 * deep + .55 * smooth(1.6, -.2, y - gy)); }
    const s = (.8 + .36 * h3(x * 3.1, y * 2.7, z * 2.9)) * (.84 + .26 * h3(seed, 6, 6)); return [c[0] * s, c[1] * s, c[2] * s]; };
  const rock = { bed, dip, x: g.x, z: g.z };
  /* scrub takes hold on the broad ledges (view.ts plants them) */
  if (o.ledges) pts.forEach((p, i) => { if (top[i] > -90 && p.r > 1.3 && h3(i, g.x, 31) < (sm ? .16 : .24)) { const q = at(p.u, p.v); o.ledges.push({ x: q[0], y: top[i] - .25, z: q[1], s: .5 + .7 * h3(i, g.z, 32) }); } });
  joints(pts, LONG).forEach((c, i) => { if (top[i] < -90 || c.length < 3) return; const p = pts[i], seed = i * 5.3 + g.x * .1, P = c.map(q => at(p.u + (q[0] - p.u) * .97, p.v + (q[1] - p.v) * .97)), G = c.map(q => ground(at(p.u + (q[0] - p.u) * 1.4, p.v + (q[1] - p.v) * 1.4)));   // (the ground a little way out: the rock widens downward)
    // (a side is drawn down to the ground, or to just under the top of the rock standing against it)
    const L = P.map((_, k) => { const t = c[k][2] < 0 ? -99 : top[c[k][2]]; return Math.max(Math.min(G[k], G[(k + 1) % P.length]) - 1 - Math.hypot(slope[0], slope[1]), t > -90 ? t - 1.4 : -99); });
    const tk = sm ? .3 : .2; column(T, P, top[i], L, { ...rock, seed, plain: p.r < (sm ? 1.7 : 1.45) * rs, lean: sm ? .12 : .14, tilt: [slope[0] * tk + (r() - .5) * .45, slope[1] * tk + (r() - .5) * .45], shade: shadeOf(seed) }); });
  /* a cave: a roof of two or three great blocks laid across from side to side and jutting out over the dark */
  if (cw) { const f0 = front(g, cu), foot = ground(at(cu, f0 - 6)), yb = foot + Math.min(g.h * .5, 6), W = cw * .5;
    const slab = (u0, u1, v0, v1, y0, y1, seed) => { const P = [[u0, v0], [(u0 + u1) / 2, v0 - .8], [u1, v0], [u1 - .3, v1], [u0 + .3, v1]].map(([u, v], k) => at(u + (h3(seed, k, 1) - .5) * 1.2, v + (h3(seed, k, 2) - .5) * 1.2)); column(T, P, y1, P.map((q, k) => (y0 > foot ? y0 : Math.min(ground(q), ground(P[(k + 1) % 5])) - 3)), { ...rock, seed, lean: y0 > foot ? -.08 : .06, shade: shadeOf(seed) }); };
    slab(cu - W - 1.8, cu - .4, f0 - 8.6, f0 - 1, yb, yb + 2.4 + r(), 71); slab(cu - .8, cu + W + 1.6, f0 - 7.8, f0 - .6, yb - .5, yb + 1.9 + r(), 72); slab(cu - W * .8, cu + W * .6, f0 - 5, f0 + 3, yb + 1.4, yb + 4 + r(), 73);
    slab(cu - W - 3.2, cu - W, f0 - 8.2, f0 - 1, foot - 3, yb + .5, 74); slab(cu + W, cu + W + 2.8, f0 - 7.4, f0 - 1, foot - 3, yb - .2, 75);
    // (the dark inside: a sheet at the back of the overhang, not quite black at its foot)
    const k = T.p.length / 3; for (const u of [-W - 1, W + 1]) for (const [y, v, c] of [[foot - 2.5, -6.4, .2], [yb + 1, -4.6, .03]]) { const p = at(cu + u, f0 + v); T.p.push(p[0], y, p[1]); T.n.push(0, 0, 0); T.u.push(0, 0); T.c.push(c, c * .92, c * .85, 1); } T.i.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  /* what has come away: blocks lying on the slope below, big ones near, small ones further down */
  const nf = Math.round((g.small ? (rs > 1 ? 0 : g.h * .5) : 5 + g.w * .32) / rs); for (let k = 0; k < nf; k++) { const u = (r() - .5) * g.w * .95 + (r() - .5) * 4, t = r(), v = (g.small ? -2.8 : -6.4 + front(g, u)) - t * t * (g.small ? 9 : 15), s = (.45 + 1.25 * r() * (1 - .5 * t)) * (sm ? .72 : 1) * rs, p = at(u, v), a0 = r() * 6.28, P = [], m = 4 + Math.floor(r() * 2);
    const y = ground(p) + s * (.35 + .5 * r()), kd = M.kindAt(p[0], p[1]); if (kd === 0 || kd > 4) continue;
    for (let i = 0; i < m; i++) { const a = a0 - (i + .5 * r()) / m * 6.283, l = s * (.75 + .5 * r()); P.push(at(u + Math.cos(a) * l * 1.15, v - Math.sin(a) * l)); }
    column(T, P, y, P.map(q => ground(q) - .5), { bed: 9, plain: s < 1.2, dip: [(r() - .5) * .9, (r() - .5) * .9], seed: k + g.x, lean: -.12, x: p[0], z: p[1], shade: shadeOf(k + g.x) }); }
}
