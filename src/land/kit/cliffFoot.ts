// @ts-nocheck
// Where a sea cliff meets the water, worked out once from its shape (kit/cliffShape.ts) and shared by everything drawn
// there: how hard the sea breaks on each stretch, how wide a shelf of rock lies under the water, where the fallen blocks
// have come to rest, and the stacks and skerries left standing off the highest stretches. Pure: a worker can use it.
//   cliffAt(c, s, M) -> { x, z, nx, nz }: the face's line s metres along, and the way out to sea
//   cliffSea(c, M) -> { surf, shelf } (Float32Arrays, a sample a metre): white water 0..1, the shelf's width in metres
//   seaStacks(c, M) -> [{ x, z, r, h, s }]; rockStack(T, q, o) builds one into a batch of rock
//   footRocks(M, o) -> the fallen blocks, as spots for kit/rocks.ts scatterRocks
import { n3 } from './noise';
import { cliffPlan, planAt, faceOut } from './cliffShape';
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const vn = (x, z) => n3(x, z, .5);
const SWELL = { x: .24, z: -.97 };   // the swell comes in from the north-north-east

function onLine(c, s) { s = Math.max(0, Math.min(c.L, s)); let i = 0; while (i < c.len.length - 2 && c.len[i + 1] < s) i++;
  const a = c.line[i], b = c.line[i + 1], t = (s - c.len[i]) / Math.max(1e-6, c.len[i + 1] - c.len[i]); return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }; }
export function cliffAt(c, s, M) { const p = onLine(c, s), a = onLine(c, s - 8), b = onLine(c, s + 8), L = Math.hypot(b.x - a.x, b.z - a.z) || 1; let nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L;
  if (c.sea1 == null) { const m = onLine(c, c.L / 2), a1 = onLine(c, c.L / 2 - 8), b1 = onLine(c, c.L / 2 + 8), l = Math.hypot(b1.x - a1.x, b1.z - a1.z) || 1, x1 = -(b1.z - a1.z) / l, z1 = (b1.x - a1.x) / l;   // which side the sea is on: the same all along
    c.sea1 = M.coastD(m.x + x1 * 4, m.z + z1 * 4) > M.coastD(m.x - x1 * 4, m.z - z1 * 4) ? -1 : 1; }
  nx *= c.sea1; nz *= c.sea1; return { x: p.x - nx * M.CLIFF_SET, z: p.z - nz * M.CLIFF_SET, nx, nz }; }

export function cliffSea(c, M) {
  if (c.sea) return c.sea; const P = cliffPlan(c), n = P.n, surf = new Float32Array(n), shelf = new Float32Array(n), key = c.line[0].x * .37;
  const mean = (i, r) => { let v = 0, k = 0; for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j += 2) { v += P.foot[j]; k++; } return v / k; };
  for (let i = 0; i < n; i++) { const p = cliffAt(c, i, M), a = onLine(c, i - 32), b = onLine(c, i + 32), m = onLine(c, i), inner = smooth(0, 40, i) * smooth(0, 40, c.L - i);
    const point = Math.max(0, ((m.x - (a.x + b.x) / 2) * p.nx + (m.z - (a.z + b.z) / 2) * p.nz) / 9) * inner;     // a corner of the coast standing out to sea
    const horn = (P.foot[i] - mean(i, 18)) / 3.2;                                                                     // a buttress standing out of its neighbours
    const face = .28 + .72 * smooth(-.35, .75, p.nx * SWELL.x + p.nz * SWELL.z), lull = vn(i * .036 + key, 5.1);
    // strong on the points and in the gullies' mouths, where the swell piles up; between them it comes and goes, and a lee has next to none
    surf[i] = Math.min(1, (.1 + .62 * Math.min(1, point) + .5 * smooth(.1, 1, horn) + .55 * smooth(.35, .9, P.gully[i]) + .5 * smooth(.5, .78, lull) + .22 * P.talus[i]) * (.35 + .65 * smooth(.2, .5, lull))) * face;
    shelf[i] = Math.max(0, 18 * smooth(.36, .7, vn(i * .024 + key, 11.4)) + 6 * P.talus[i] - 5 * Math.min(1, point) + 4 * (vn(i * .17, 2.2) - .6)); }
  return (c.sea = { surf, shelf }); }
/** One of them at s metres along. */
export function seaAt(c, s, key, M) { const A = cliffSea(c, M)[key], f = Math.max(0, Math.min(A.length - 1.001, s)), i = Math.floor(f); return A[i] + (A[i + 1] - A[i]) * (f - i); }

/* ---------- stacks and skerries: what is left of a cliff the sea has cut back ---------- */
/** Off a cliff's highest stretch: a stack, a lesser one, and a few skerries just out of the water. Nothing that floats
 *  runs into them, so they keep close under the cliff (22 m from the shore at most). */
export function seaStacks(c, M) {
  if (c.stacks) return c.stacks; const out = []; c.stacks = out; let best = 0, bs = -1;
  for (let s = 34; s < c.L - 34; s += 2) { if ((c.caves || []).some(cv => Math.abs(cv.at - s) < cv.w / 2 + 15)) continue; const v = M.cliffH(c, s) * (.75 + .25 * vn(s * .09, c.L)) - 9 * planAt(c, s, 'gully'); if (v > best) { best = v; bs = s; } }
  if (bs < 0 || M.cliffH(c, bs) < 15) return out;
  let sd = Math.floor(c.L * 91 + bs) % 9973 + 3; const q = () => (sd = (sd * 16807) % 2147483647) / 2147483647; q(); q();
  const add = (s, o, r, h) => { if (s < 12 || s > c.L - 12 || (c.caves || []).some(cv => Math.abs(cv.at - s) < cv.w / 2 + r + 3)) return; const p = cliffAt(c, s, M), d = Math.min(21 - r + M.CLIFF_SET, Math.max(planAt(c, s, 'foot') + r + 2.5, o));
    out.push({ x: p.x + p.nx * d, z: p.z + p.nz * d, r, h, s: 1 + Math.floor(q() * 900) }); };
  const H = M.cliffH(c, bs), dir = q() < .5 ? -1 : 1, r = 4.2 + q() * .9;
  add(bs, 15, r, Math.min(H * .6, 12 + q() * 4)); add(bs + dir * (r + 7.5), 13 + q() * 4, 2.5 + q() * .8, 3.5 + q() * 2.5);
  for (let k = 0; k < 3; k++) add(bs + dir * (-6 - k * 9 - q() * 7), 9 + q() * 9, 1.3 + q() * 1.5, .7 + q() * .9);
  for (let k = 0; k < 2; k++) add(bs + dir * (24 + k * 22 + q() * 12), 9 + q() * 8, 1.2 + q() * 1.3, .6 + q() * .8);
  return out; }
/** One of them, faceted as broken rock is: beds stepping in as they rise, squarish in plan with deep joints, undercut at
 *  the waterline, one shoulder lower than the other. o.pal, o.grass as the cliffs'. */
export function rockStack(T, q, o) {
  const N = q.r > 4 ? 20 : q.r > 2.4 ? 14 : 10, top = q.h, tall = top > 2.2, sd = q.s, mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), Y = [-3, -.5]; let sum = 0;
  // its beds, unequal; each a wall, then a ledge in to the next
  for (let y = tall ? .9 : .25, i = 0; y < top - .3; i++) { Y.push(y); y += (tall ? .9 : .35) + (tall ? 1.7 : .5) * n3(i * 1.3, sd, 3); } Y.push(top);
  const dn = Math.cos(sd * 2.3), dm = Math.sin(sd * 2.3), P = [], inn = new Float32Array(N);   // the way it has broken down; how far each side has stepped in so far
  Y.forEach((y0, j) => { for (const step of j > 1 && j < Y.length - 1 ? [0, 1] : [0]) { const row = [], f = Math.max(0, y0 / top);
    for (let k = 0; k < N; k++) { const a = k / N * 6.28318 + .12 * (n3(k, sd, 5) - .5), cs = Math.cos(a), sn = Math.sin(a), low = Math.max(0, cs * dn + sn * dm), sq = 1 / Math.pow(Math.abs(Math.cos(a - sd * 1.7)) ** 4 + Math.abs(Math.sin(a - sd * 1.7)) ** 4, .25);
      // a ledge here, sheer rock there: each bed has fallen away on some sides only
      if (step) inn[k] += .42 * smooth(.48, .8, vn(cs * 1.5 + j * 2.7 + sd, sn * 1.5 + j * 1.3)) * Math.max(0, .62 - inn[k]);
      const joint = Math.max(0, n3(k * .9, sd * .7, 2) - .6), dip = (cs * dm - sn * dn) * q.r * .16 * Math.min(1, f * 3);
      const y = y0 < 0 ? y0 : y0 * (1 - .5 * low * f * (tall ? 1 : .5)) + dip * (1 - low) + (n3(k * .7, j * 1.7 + sd, 4) - .5) * .7 * Math.min(1, f * 3);
      const r = q.r * (.66 + .26 * sq) * (.72 + .5 * n3(cs * 1.4 + sd, sn * 1.4 + sd, 1 + y0 * .07)) * (1.12 - joint * .7 - (tall ? .3 : .45) * f) * (1 - inn[k]) + (n3(k, j * .9, sd) - .5) * .4 + (vn(cs * 1.9 + sd, sn * 1.9 + y0 * .55) - .5) * q.r * .3 + (y0 < -1 ? .6 : y0 < 0 && tall ? -.15 : 0); row.push([q.x + cs * r, y, q.z + sn * r]); }
    P.push(row); } });
  const quad = (a, b, c, d, u) => { const base = T.p.length / 3, pts = d ? [a, b, c, d] : [a, b, c], y = pts.reduce((v, p) => v + p[1], 0) / pts.length, x = pts.reduce((v, p) => v + p[0], 0) / pts.length, z = pts.reduce((v, p) => v + p[2], 0) / pts.length, t = n3(Math.round(y / 1.4) * .73, sd * .31, 1);
    let c0 = mix(o.pal[0], t > .5 ? o.pal[1] : o.pal[2], .25 + .5 * vn(x * .4, z * .4 + y * .3)).map(v => v * (.8 + .3 * n3(x * 2.1, y * 2.3, z * 2.1))); c0 = mix(c0, [.27, .26, .21], smooth(1.7, .2, y) * (tall ? .9 : .5));
    if (top > 6) c0 = mix(c0, o.grass, u * smooth(top * .35, top * .6, y) * smooth(.3, .6, vn(x * .5, z * .5)) * .85);
    for (const p of pts) { T.p.push(...p); T.u.push((p[0] + p[2]) / 8, p[1] / 8); T.n.push(0, 0, 0); T.c.push(c0[0], c0[1], c0[2], 1); } T.i.push(base, base + 2, base + 1); if (d) T.i.push(base, base + 3, base + 2); };
  for (let j = 0; j < P.length - 1; j++) for (let k = 0; k < N; k++) { const m = (k + 1) % N; quad(P[j][k], P[j + 1][k], P[j + 1][m], P[j][m], P[j + 1][k][1] - P[j][k][1] < .5 ? 1 : 0); }
  const L = P[P.length - 1], c = [0, 1, 2].map(i => L.reduce((v, p) => v + p[i], 0) / N); c[1] += top * .05; for (let k = 0; k < N; k++) quad(L[k], c, L[(k + 1) % N], null, 1); }

/* ---------- the fallen blocks ---------- */
/** Fallen rock along every cliff: heaped on the fans below the gullies and rotten stretches, big blocks rolled furthest and
 *  lying awash, small stuff choking the gaps higher up; elsewhere only a block here and there. Spots for kit/rocks.ts:
 *  { x, y, z, s, sy, tilt, tint, k (which shape) }. o.dens: how many (1); o.big: how much larger (1), for an island seen from far off. */
export function footRocks(M, o = {}) {
  const out = [], D = o.dens ?? 1, G = o.big || 1; let sd = 6151; const q = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (const c of M.CLIFFS) { const caves = c.caves || [];
    const put = (s, off, y, sc, kind) => { const p = cliffAt(c, s, M); out.push({ x: p.x + p.nx * off, y, z: p.z + p.nz * off, s: sc, sx: .85 + q() * .4, sz: .8 + q() * .35, sy: sc * (.7 + q() * .45), tilt: kind === 2 ? .55 : .9, tint: (.82 + q() * .26) * (y < .1 ? .86 : 1), k: kind }); };
    // block, long block, slab for the big ones; smaller stuff any shape, more of it worn round by the sea
    const kindOf = sc => { const u = q(); return sc > 1.3 ? (u < .4 ? 0 : u < .65 ? 1 : u < .9 ? 2 : 3) : (u < .25 ? 0 : u < .4 ? 1 : u < .55 ? 2 : u < .75 ? 3 : u < .9 ? 4 : 5); };
    for (let s = 5; s < c.L - 5; s++) { const H = M.cliffH(c, s); if (H < 2.5) continue; const T = planAt(c, s, 'talus'), hf = Math.min(1, .35 + H / 26), cave = caves.some(cv => Math.abs(cv.at - s) < cv.w / 2);
      const heap = smooth(.12, .75, T) * (.45 + 1.1 * vn(s * .21, c.L)); let n = D * (heap * 4 * hf + .055); n = Math.floor(n) + (q() < n % 1 ? 1 : 0); if (cave) n = q() < .2 ? 1 : 0;
      for (; n > 0; n--) { const sc = G * Math.min(1.3 + 2.2 * hf, .66 * Math.pow(1 - q() * .985, -.42)), big = sc > 1.7 * G, F0 = faceOut(c, s, 0, H), hTop = Math.min(9, H * .42) * T;
        // up the fan the small ones; the big ones have rolled to its foot and into the water
        if (!big && !cave && q() < .62 && hTop > 1) { const y = hTop * Math.pow(q(), 1.3) * .95; put(s + q() - .5, faceOut(c, s, y / H, H) + .12 * sc, y + .1 * sc, sc, kindOf(sc)); }
        else { const w = big ? .4 + Math.pow(q(), .8) * (2 + 7 * T) : q() * (2 + 5.5 * T); put(s + q() * 6 - 3, F0 + w, (big ? -.5 : -.3) - .1 * w * (big ? .8 : .5) + .16 * sc * q(), sc, kindOf(sc)); } } }
    // blocks fallen from a sea cave's arch, to either side of its mouth
    for (const cv of caves) for (let k = 0; k < 6; k++) { const sg = k % 2 ? 1 : -1, sc = G * (.8 + q() * 1.7); put(cv.at + sg * cv.w * (.42 + q() * .3), 4.5 + q() * 4 + faceOut(c, cv.at, 0, M.cliffH(c, cv.at)) * .5, -.5 + q() * .35, sc, kindOf(sc)); }
    // each end, where the rock gives way to the beach: a few in the shallows
    for (const [s0, dr] of [[c.taper * .3, 1], [c.L - c.taper * .3, -1]]) for (let k = 0; k < 6 * Math.min(1, D * 1.4); k++) { const sc = G * (.5 + q() * q() * 1.8), t = q(); put(s0 + dr * (t * 16 - 3), 1 + q() * (2 + 5 * t), -.35 + q() * .25, sc, kindOf(sc)); }
    // and broken rock at the stacks' feet
    for (const k of seaStacks(c, M)) { if (k.r < 1.6) continue; for (let i = 0; i < 4; i++) { const a = q() * 6.283, sc = G * (.6 + q() * k.r * .35); out.push({ x: k.x + Math.cos(a) * k.r * (1 + q() * .5), y: -.45 + q() * .25, z: k.z + Math.sin(a) * k.r * (1 + q() * .5), s: sc, sy: sc * .8, tilt: .9, tint: .8, k: kindOf(sc) }); } } }
  return out; }
