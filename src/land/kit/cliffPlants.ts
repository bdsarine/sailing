// @ts-nocheck
// What grows on the sea cliffs: wind-bent scrub and sea grape in clumps along the brink, mats of creeper hanging just
// below it, bushes and now and then a small tree or a palm rooted on the benches, and gullies filled with green.
//   cliffPlants(M) -> { plants: [{ kind, v, m, col }], stones: [{ x, y, z, sx, sy, sz, ry, col }] }
// M: the map (terrain.ts, or kit/island.ts ISLE); kind and v name a plant of kit/trees.ts treeKit (K[kind][v]); m its matrix
// (Babylon's row-vector layout, 16 numbers), col its tint. Everything stands on the cliff's own shape (kit/cliffShape.ts
// faceOut) or its cap (kit/brink.ts), never on air. Seeded; pure: a worker can use it.
import { n3 } from './noise';
import { cliffPlan, faceOut, planAt } from './cliffShape';
import { brinkLook, capY, reach, turfAt } from './brink';
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const vn = (x, z) => n3(x, z, .5);
const WIND = { x: -.93, z: .37 };   // the trade wind blows from the east-north-east: crowns stream away from it

/** The cliff's frame s metres along: the line of rock (x, z), the way out to sea (nx, nz: averaged as the rock's columns
 *  are, kit/coastData.ts), and the brink's height there, H. */
function frames(M, c, topBack) {
  const n = Math.ceil(c.L) + 1, F = [];
  for (let s = 0, i = 0; s < n; s++) { while (i < c.len.length - 2 && c.len[i + 1] < s) i++; const a = c.line[i], b = c.line[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), t = Math.min(1, (s - c.len[i]) / L), x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    let nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L; if (M.coastD(x + nx * 4, z + nz * 4) > M.coastD(x - nx * 4, z - nz * 4)) { nx = -nx; nz = -nz; } F.push({ x: x - nx * M.CLIFF_SET, z: z - nz * M.CLIFF_SET, ux: nx, uz: nz, s }); }
  F.forEach((f, i) => { let a = 0, b = 0; for (let j = Math.max(0, i - 8); j <= Math.min(n - 1, i + 8); j++) { a += F[j].ux; b += F[j].uz; } const l = Math.hypot(a, b) || 1; f.nx = a / l; f.nz = b / l;
    const h = M.cliffH(c, i), rb = planAt(c, i, 'rim') + topBack; f.H = h < 1.8 ? 0 : Math.max(h * .4, M.hAt(f.x - f.nx * rb, f.z - f.nz * rb) + .1); });
  return F; }

export function cliffPlants(M, o = {}) {
  const plants = [], stones = [], dens = o.density ?? 1; let seed = 1717; const q = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(q() * a.length)];
  // salt-burnt olive and yellow-green out on the edge, deeper greens where there is shelter and water
  const SALT = [[1.13, .95, 1.4], [1, .91, 1.32], [1.22, .97, 1.24], [.94, .89, 1.6]], LUSH = [[.85, .91, .92], [.98, .95, .96], [.78, .87, 1.14]];   // (salt-greyed on the brow: the leaves have little blue of their own)
  const tint = (P, k = 1) => { const g = (.8 + q() * .3) * k, p = Array.isArray(P[0]) ? pick(P) : P; return [p[0] * g, p[1] * g, p[2] * g, 1]; };
  // upright, turned at random, its crown sheared over by the wind; sink: how much of the foot is in the ground
  const stand = (kind, v, x, y, z, sc, sy, bend, sink, col) => { const a = q() * 6.283, cs = Math.cos(a) * sc, sn = Math.sin(a) * sc;
    plants.push({ kind, v, col, m: [cs, 0, -sn, 0, WIND.x * bend * sy, sy, WIND.z * bend * sy, 0, sn, 0, cs, 0, x - WIND.x * bend * sink * sy, y - sink * sy, z - WIND.z * bend * sink * sy, 1] }); };
  // scrub: a dense low crown, its stem mostly buried; the kit's small tree for the thickets (it is still drawn a long way off), its bush to fill
  const scrub = (x, y, z, r, bend, P, k) => { if (q() < .62) { const sc = r / 2.1, sy = sc * (.6 + q() * .35); stand('broad', 3, x, y, z, sc, sy, bend, 1.75, tint(P, k)); }
    else { const sc = r / .85; stand('bush', q() < .5 ? 0 : 1, x, y, z, sc, sc * (.6 + q() * .35), bend * .5, .18, tint(P, k)); } };
  const FT = M.FORTS || [], fortD = (x, z) => FT.reduce((m, f) => Math.min(m, Math.max(Math.abs(x - f.x) - f.w / 2, Math.abs(z - f.z) - f.d / 2)), 1e9);
  for (const c of o.cliffs || M.CLIFFS) { cliffPlan(c); const F = frames(M, c, o.topBack || 6.5), end = c.L - 9;
    const at = s => F[Math.max(0, Math.min(F.length - 1, Math.round(s)))], cave = (s, y) => (c.caves || []).some(cv => Math.abs(s - cv.at) < cv.w * .85 && y < cv.h + 3);
    // on the clifftop, b metres back from the brink
    const onTop = (s, b, f) => { const p = at(s); if (!p.H || s < 9 || s > end) return; const off = -planAt(c, s, 'rim') - b, x = p.x + p.nx * off, z = p.z + p.nz * off; if (fortD(x, z) < 5) return;
      f(x, b < 6.5 ? capY(M, c, s, b, p.H, x, z, undefined, reach(M, p, off + b, p.H)) : M.hAt(x, z), z, p, planAt(c, s, 'calm')); };
    // on the face, t (0..1) up it: g(x, y, z, the way the rock faces there: out and up, p)
    const onFace = (s, t, g) => { const p = at(s); if (!p.H || s < 9 || s > end) return; const y = t * p.H; if (y < 3.2 || cave(s, y)) return; const a = faceOut(c, s, t, p.H), e = Math.min(.04, 1 - t + .001), b = faceOut(c, s, t + e, p.H), sl = (a - b) / (e * p.H), l = Math.hypot(1, sl);
      g(p.x + p.nx * a, y, p.z + p.nz * a, 1 / l, sl / l, p); };
    // a mat of creeper: a flat dome of leaves lying on the rock, as wide as it is long
    const mat = (s, t, r, P, k = 1) => onFace(s, t, (x, y, z, out, up, p) => { up = Math.max(up, .32); const l = Math.hypot(out, up); out /= l; up /= l;
      const Nx = p.nx * out, Ny = up, Nz = p.nz * out, Tx = -p.nz, Tz = p.nx, Dx = p.nx * up, Dy = -out, Dz = p.nz * up, w = r / .85, h = w * (.75 + q() * .5), d = w * (.38 + q() * .2), sk = .15;
      plants.push({ kind: 'bush', v: q() < .5 ? 0 : 1, col: tint(P, k), m: [Tx * w, 0, Tz * w, 0, Nx * d, Ny * d, Nz * d, 0, Dx * h, Dy * h, Dz * h, 0, x - Nx * sk, y - Ny * sk, z - Nz * sk, 1] }); });
    /* the brink: thickets where the turf comes to the edge, thin scrub elsewhere, the open points all but bare */
    for (let s = 9 + q() * 6; s < end; s += 4 + q() * q() * 22 / dens) { const p = at(s), turf = turfAt(c, s), calm = planAt(c, s, 'calm'), g = planAt(c, s, 'gully'); if (!p.H || q() > .5 + .4 * turf) continue;
      const n = Math.round((3 + q() * 5 + 3 * turf) * (1 - .5 * calm)), rs = 1.4 + q() * 2.6, b0 = .3 + q() * 3 * (1 - turf), P = pick(q() < .25 + .5 * g ? LUSH : SALT);   // a thicket is one kind of bush, much of a colour
      for (let i = 0; i < n; i++) { const b = b0 + q() * q() * 6, ss = s + (q() - q()) * rs; onTop(ss, b, (x, y, z, pp, cm) => { const L = brinkLook(c, ss, b, x, z); if (L.rock > .75 && q() < .6) return;
        const rr = (.9 + q() * .7 + .13 * b) * (1 - .4 * cm);
        if (cm < .15 && b > 4 && q() < .2) stand('broad', 0, x, y, z, .55 + q() * .25, .42 + q() * .15, .45, 1.6, tint(P)); else scrub(x, y, z, rr, .3 + q() * .25, P, 1); }); }
      // and hanging from its foot, a ragged curtain of creeper: long in the middle, short at its sides
      if (q() < .3 + .5 * turf) { const m = 2 + Math.round(q() * 2.5 + turf), w0 = 1 + q() * .5; for (let i = 0; i < m; i++) { const o1 = m > 1 ? 2 * i / (m - 1) - 1 : 0, ss = s + o1 * m * .62 * w0 + (q() - .5) * .7;
        let t = 1 - .3 / p.H, w = w0 * (1.15 - .35 * Math.abs(o1)); for (let k = Math.round((1 - Math.abs(o1)) * (1 + q() * 1.6)); k >= 0; k--) { mat(ss + (q() - .5) * .6, t, w, P, 1.25); t -= w * (.75 + q() * .2) / p.H; w *= .85; } } } }
    /* the gullies: green from the brink most of the way down, thinning out toward the fan of rock at the foot */
    for (const g of c.gullies || []) { const G = planAt(c, g.s, 'gully'), H = at(g.s).H; if (G < .3 || H < 6) continue;
      const n = Math.round((1.2 + H * .08) * G * dens); for (let k = 0; k < n; k++) { const t0 = k ? 1 - Math.pow(q(), 1.4) * .72 : .95, s0 = g.s + (q() - q()) * g.w * (.2 + .45 * t0), P = pick(LUSH), m = 4 + Math.round(q() * 4);   // (thickets, not a sprinkling)
        for (let i = 0; i < m; i++) { const o1 = q() + q() - 1, s = s0 + o1 * 2.8, t = Math.min(.99, t0 + (q() + q() - 1) * 3 / H), w = 1.15 + q() * .9 - Math.abs(o1) * .3; if (q() < .4) mat(s, t, w, P, 1.2); else onFace(s, t, (x, y, z, out, up) => { if (up > .2) scrub(x, y, z, w * 1.1, .25, P, 1.1); }); } } }
    /* the benches: where the face lies back enough to hold soil, a clump here and there, thick in its middle */
    const slopeAt = (s, t, H) => (faceOut(c, s, t - .02, H) - faceOut(c, s, t + .025, H)) / (.045 * H);
    const bench = (s, t0, t1) => { const p = at(s); let m = .8, T = -1; if (p.H > 7) for (let t = t0; t < t1; t += .02) { const v = slopeAt(s, t, p.H); if (v > m && t * p.H > 4.5) { m = v; T = t; } } return T; };
    for (let s = 8 + q() * 8; s < end; s += (12 + q() * 26) / dens) { const lo = q() < .5, T = bench(s, lo ? .2 : .5, lo ? .55 : .9); if (T < 0 || planAt(c, s, 'gully') > .55) continue;
      const n = 4 + Math.round(q() * 6), w = 1.6 + q() * 2.6, P = pick(q() < .6 ? LUSH : SALT), tall = q(); for (let i = 0; i < n; i++) { const o1 = (q() + q() - 1) * 1.3, ss = s + o1 * w, t = bench(ss, T - .07, T + .07); if (t < 0) continue;
        onFace(ss, t, (x, y, z, out, up, p) => { const clear = planAt(c, ss, 'calm') < .1 && p.H - y > 5;
          if (!i && clear && tall < .12) stand('palm', Math.floor(q() * 2), x, y, z, .5 + q() * .16, .46 + q() * .14, .12, .4, tint(LUSH));
          else if (!i && clear && tall < .45) stand('broad', 0, x, y, z, .55 + q() * .25, .5 + q() * .15, .35, 1.2, tint(P));
          else scrub(x, y, z, (1.7 - Math.abs(o1) * .7) * (.8 + q() * .4), .3, P, 1); }); } }
    /* loose stones on the bare rock and the soil behind it */
    for (let s = 6 + q() * 5; s < end; s += 1 + q() * 7) { const b = .8 + q() * 7; onTop(s, b, (x, y, z) => { const L = brinkLook(c, s, b, x, z); if (q() > L.rock * .75 + L.soil * .5) return; const r = .22 + Math.pow(q(), 3) * .85; stones.push({ x, y: y + r * .1, z, col: [.62 + q() * .2, .6 + q() * .18, .52 + q() * .14, 1], sx: r * (1 + q() * .6), sy: r * (.55 + q() * .4), sz: r * (1 + q() * .6), ry: q() * 6.28 }); }); } }
  return { plants, stones };
}
