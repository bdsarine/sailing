// @ts-nocheck
// A sea cliff's rock, as one sheet of triangles hung from the brink down into the water. Its big shape comes from
// kit/cliffShape.ts (buttresses, gullies, benches, fans of fallen rock); here the rock itself is built up of beds, thick
// ones that jut and thin rotten ones worn back beneath them, dipping gently, each split by joints into blocks that stand
// at their own angles, some fallen out, some leaning; tall chimneys run up through several beds. The sheet's rows follow
// the beds and its columns slide to the joints, so edges are where the rock breaks, and vertices are split where two
// faces meet at a sharp angle, so they stay sharp. Then the colours. Pure arrays, so a worker can build it.
import { h3 } from './noise';
import { cliffPlan, faceOut, planAt } from './cliffShape';
import { brinkColor, brinkLook, CAP, capAt } from './brink';
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, k) => k <= 0 ? a : [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
// value noise from whole-number hashes: a few hundred thousand looks a cliff, so quicker than noise.ts's sines
const bits = (i, j, k) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return h ^ (h >>> 16); };
const one = (i, j, k) => (bits(i, j, k) >>> 0) / 4294967296, two = (i, j, k) => { const h = bits(i, j, k); return ((h & 65535) + (h >>> 16)) / 131070; };   // evenly spread; bunched round a half
const n2 = (x, z, k, at) => { const i = Math.floor(x), j = Math.floor(z); let u = x - i, v = z - j; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); const a = at(i, j, k), b = at(i + 1, j, k), c = at(i, j + 1, k), d = at(i + 1, j + 1, k); return a + (b - a) * u + (c + (d - c) * u - a - (b - a) * u) * v; };
const vn = (x, z) => n2(x, z, 0, two);
const LO = 1.7;                                      // the lip over the wave-cut notch: the beds begin above it
const GREY = [.86, .85, .81], BUFF = [.94, .87, .74], OCHRE = [.92, .72, .5], STAIN = [.42, .41, .4], LIGHT = [1, .97, .88], WET = [.25, .24, .21], ALGAE = [.11, .15, .07], RUBBLE = [.74, .7, .63], SCRUB = [.3, .37, .15];

/** The beds a cliff is made of, from below the water to above its brink: [{ y, th, thin, out, id }]. */
function strata(c, top, rs, K) {
  const B = [], S = Math.abs(c.line[0].x * .37 + c.line[0].z * .73) % 97; let y = -1.5, k = 0; const r = q => h3(S, k * 1.37 + .5, q);
  while (y < top) { const thin = r(1) < .42 && k && !B[k - 1].thin, n = thin && rs < 1.5 ? 1 + Math.floor(r(2) * 2.4) : 1;
    if (thin) for (let i = 0; i < n; i++) { const th = (.55 + .6 * h3(S, k, 3 + i)) * Math.max(1, rs * .8); B.push({ y, th, thin: true, out: -.35 - .75 * h3(S, k, 9 + i), id: k + i * .13, skew: 0 }); y += th; }
    else { const th = (1.9 + 6.5 * r(4) * r(5) + 1.3 * r(6)) * K; B.push({ y, th, thin: false, out: .15 + .75 * r(7), id: k, skew: .7 * (r(8) - .5) }); y += th; }
    k++; if (B.length > k) k = B.length; }
  return B; }

/** The blocks one bed is split into along the cliff: joints (sorted, each { s, w, d }, w and d for a chimney) and blocks between them. */
function blocks(bed, S, L, step, masters) {
  const J = []; let s = -6 + 5 * h3(S, bed.id, 21), k = 0;
  while (s < L + 6) { J.push({ s }); s += Math.max(2.4 * step, bed.thin ? 2 + 7 * h3(S + k, bed.id, 22) : 2 + (2 + bed.th) * 2.4 * h3(S + k, bed.id, 22) ** 1.6); k++; }
  const mid = bed.y + bed.th / 2, m = masters.filter(q => mid > q.a && mid < q.b).map((q, i) => ({ s: q.s + q.lean * (mid - q.a) + .5 * (h3(q.s, bed.id, 5) - .5), w: q.w * (.7 + .6 * h3(q.s, bed.id, 6)), d: q.d * (.75 + .5 * h3(q.s, bed.id, 7)) }));
  const A = J.filter(j => !m.some(q => Math.abs(q.s - j.s) < 1.7 * step + q.w / 2)).concat(m).sort((a, b) => a.s - b.s), Q = [];
  for (let i = 0; i < A.length - 1; i++) { const r = q => h3(S + i * 1.71, bed.id * 3.1, q), t = bed.thin ? .45 : 1, a = A[i].s, b = A[i + 1].s, w = b - a, gone = r(31) < (bed.thin ? .1 : .13), lean = r(32) > .9;
    Q.push({ a, b, m: (a + b) / 2, out: t * (gone ? -1 - 1.3 * r(33) : lean ? .8 + .5 * r(33) : 1.1 * (r(34) - .5)), yaw: clamp((r(35) - .5) * .9, -1.1 / w, 1.1 / w), pitch: t * (lean ? .16 : gone ? -.1 : .3 * (r(36) - .55)), gone, fresh: gone && r(37) < .45 ? 1 : 0, tone: r(38), cx: (r(41) - .5) * 1.7, cy: .25 + .9 * r(42), cc: .1 + 1.1 * r(43), dx: (r(44) - .5) * 1.9, dy: -.7 * r(45), dc: .2 + 1.2 * r(46), chip: r(39) ** 3, id: i }); }
  return { A, Q }; }

/** The sea caves' mouths: how far under its roof (metres, + inside) a point of the face is. The roof is broken along the beds and
 *  runs up to a peak on the joint the sea has worked open; no two sides alike. */
function caveIn(cv, s, y) { const d = (s - cv.s) / (cv.w / 2), S = cv.s; if (Math.abs(d) > 1.25) return -9;
  const P = [[-1.2, -.05], [-1.02, .3 + .2 * h3(S, 1, 1)], [-.8, .62 + .16 * h3(S, 2, 1)], [-.42, .74 + .14 * h3(S, 3, 1)], [-.1, .92], [.12 + .1 * h3(S, 4, 1), 1], [.38, .86], [.66, .72 + .14 * h3(S, 5, 1)], [.92, .4 + .2 * h3(S, 6, 1)], [1.2, -.05]];
  let i = 0; while (i < P.length - 2 && P[i + 1][0] < d) i++; const f = clamp((d - P[i][0]) / (P[i + 1][0] - P[i][0]), 0, 1);
  return cv.floor + cv.h * (P[i][1] + (P[i + 1][1] - P[i][1]) * f) + 1.1 * (h3(Math.round(s / 1.9), Math.round(y / 2.2), S) - .5) - y; }

/** cols: [{ x, z, nx, nz (outward), y0, y1, s }] along the cliff c; caves: [{ s, w, h, floor, depth, out }]; M: the map (hAt).
 *  Appends to the batch T. Sets each column's foot: how far out the rock meets the water (for the surf and the boulders). */
export function cliffFace(T, c, cols, caves, M, o) {
  const NC = cols.length; if (NC < 2) return;
  caves = caves.map(v => ({ ...v, w: v.w + Math.max(0, 14 - v.w) * .5, h: v.h + Math.max(0, 12 - v.h) * .4 }));   // (seen from up high, a low mouth hides under its own brow)
  const rs = o.rs || 1, HM = Math.max(...cols.map(q => q.y1)), S = Math.abs(c.line[0].x * 1.3 + c.line[0].z * .7) % 89, step = (cols[NC - 1].s - cols[0].s) / (NC - 1);
  cliffPlan(c); const GU = c.gullies || [], slip = i => 1.5 * (2 * h3(S, i, 71) - 1);   // the beds have slipped a little on the faults the gullies follow
  const DIP = 2.6 * clamp(HM / 16, .4, 1), dip = s => { let i = 0; while (i < GU.length && GU[i].s < s - 2) i++; const t = i < GU.length ? slip(i) + (slip(i + 1) - slip(i)) * smooth(-2, 2, s - GU[i].s) : slip(i); return DIP * (1.2 * vn(s * .012 + S, 3) - .6 + t * .27) + .35 * (2 * vn(s * .07 + S, 11) - 1); }, beds = strata(c, HM + DIP + .4, rs, clamp(HM / 20, .55, 1));
  // chimneys: joints the weather has opened up through several beds; and one over each cave
  const masters = []; { let s = 5 + 8 * h3(S, 1, 40), k = 0; while (s < c.L) { const r = q => h3(S + k * 2.3, 41, q), a = r(1) < .45 ? -9 : HM * .6 * r(2); masters.push({ s, a, b: r(3) < .5 ? 99 : a + HM * (.35 + .5 * r(4)), w: .9 + 1.5 * r(5) * r(6), d: 1.3 + 2 * r(7), lean: .4 * (r(8) - .5) }); s += (8 + 24 * r(9)) * Math.max(1, rs * .7); k++; } }
  for (const cv of caves) { for (let i = masters.length; i--;) if (Math.abs(masters[i].s - cv.s) < cv.w * .75) masters.splice(i, 1); masters.push({ s: cv.s + cv.w * .07, a: cv.h * .95, b: 99, w: 1.1, d: 2, lean: .03 }); }
  for (const b of beds) { b.buff = .5 * (h3(b.id, S, 51) - .5); b.tone = .9 + .2 * h3(b.id, S, 52); }
  /* the rows: the notch the waves have cut, then every bed's foot, face and lip */
  const rows = [{ t: -4.5 }, { t: -1.1 }, { t: -.1 }, { t: .8 }, { t: LO }]; const TB = blocks({ y: 0, th: 5, thin: false, id: 77 }, S, c.L, step, masters.map(m => ({ ...m, a: m.a < 0 ? -9 : 99 }))), TR = { th: 3, thin: false, out: .3, id: 77, y: 0, bl: TB, buff: 0, tone: .95 };
  beds.forEach(b => { if (b.y + b.th < LO - DIP) return; b.bl = blocks(b, S, c.L, step, masters); const n = b.thin ? 1 : Math.max(1, Math.round(b.th / (1.05 * (.6 + .4 * rs)))); for (let i = 0; i <= n; i++) rows.push({ b, f: i / n, lip: i === n }); });
  rows.push({ top: true }); const R = rows.length - 1, W = R + 1 + CAP;
  /* where each column stands in each bed: slid to the nearest joint, one either side of it (three to a chimney) */
  const slide = bl => { if (bl.at) return bl.at; const at = Float32Array.from(cols, q => q.s), used = new Uint8Array(NC), s0 = cols[0].s, find = s => { let a = 0, b = NC - 1; while (b - a > 1) { const m = (a + b) >> 1; if (cols[m].s <= s) a = m; else b = m; } return a; };
    for (const j of bl.A) { if (!j.w || j.s < s0) continue; let i = find(j.s); if (i + 1 < NC && cols[i + 1].s - j.s < j.s - cols[i].s) i++; if (i < 2 || i > NC - 3 || used[i - 1] || used[i] || used[i + 1]) continue; const g = Math.min(j.w / 2, (cols[i + 1].s - cols[i].s) * 1.3); used[i - 1] = used[i + 1] = 1; used[i] = 2; at[i - 1] = j.s - g; at[i] = j.s; at[i + 1] = j.s + g; }
    for (const j of bl.A) { if (j.w || j.s < s0) continue; const i = find(j.s); if (i < 1 || i > NC - 3 || used[i] || used[i + 1]) continue; used[i] = used[i + 1] = 1; at[i] = Math.max(j.s - .08, cols[i - 1].s + .1); at[i + 1] = Math.min(j.s + .08, cols[i + 2].s - .1); }
    bl.used = used; return (bl.at = at); };
  const blockAt = (bl, s) => { let a = 0, b = bl.Q.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (bl.Q[m].a <= s) a = m; else b = m - 1; } return bl.Q[a]; };
  // the big shape, tabled up each column
  const K = rs > 1 ? 32 : 64, prof = cols.map(q => { const P = new Float32Array(K + 1), H = q.y1; for (let k = 0; k <= K; k++) P[k] = faceOut(c, q.s, k / K, H); return P; }), F0 = cols.map(q => faceOut(c, q.s, -4.5 / q.y1, q.y1));
  const shape = (i, y) => { const H = cols[i].y1; if (y < 0) return prof[i][0] + (F0[i] - prof[i][0]) * Math.min(1, -y / 4.5); const f = clamp(y / H, 0, 1) * K, k = Math.min(K - 1, Math.floor(f)); return prof[i][k] + (prof[i][k + 1] - prof[i][k]) * (f - k); };
  const X = new Float32Array(NC * W), Y = new Float32Array(NC * W), Z = new Float32Array(NC * W), O = new Float32Array(NC * W), SS = new Float32Array(NC * W), I = new Array(NC * W);
  const brinks = new Float32Array(NC), talus = cols.map(q => planAt(c, q.s, 'talus')), gully = cols.map(q => planAt(c, q.s, 'gully')), calm = cols.map(q => planAt(c, q.s, 'calm'));
  cols.forEach((q, ci) => { const H = q.y1, endK = Math.min(smooth(0, 4, ci), smooth(0, 4, NC - 1 - ci)); let bed = null;
    // the brink breaks along the joints of the bed it is cut in
    { const y = H - .5 - dip(q.s); for (const b of beds) if (b.bl && b.y <= y) bed = b; const Q = bed ? blockAt(bed.bl, q.s) : null; brinks[ci] = prof[ci][K] + (Q ? clamp(Q.out * .7 + Q.yaw * (q.s - Q.m), -1, .6) * (1 - calm[ci]) : 0); }
    const brink = brinks[ci];
    for (let j = 0; j < W; j++) { const k = ci * W + j; let y, off, cap = j > R, x, z, nfo = { b: null, q: null, fan: 0, cave: 0, scar: 0, chim: 0 };
      if (!cap) { const w = rows[j]; if (w.top) { y = H; off = brink - (1 - endK) * 5; x = q.x + q.nx * off; z = q.z + q.nz * off; SS[k] = q.s; nfo.b = bed; }
        else { const b = w.b || TR, at0 = slide(b.bl)[ci], Q = blockAt(b.bl, at0), at = at0 + (w.b ? clamp(b.skew * (w.f - .5) * b.th, -.6 * step, .6 * step) : 0), i0 = at >= q.s ? ci : Math.max(0, ci - 1), i1 = Math.min(NC - 1, i0 + 1), f = i1 > i0 ? clamp((at - cols[i0].s) / (cols[i1].s - cols[i0].s), 0, 1) : 0, L = (a, b) => a + (b - a) * f;
          const Hs = L(cols[i0].y1, cols[i1].y1), d = dip(at), y0 = b.y + d, y1 = y0 + b.th, chim = b.bl.used[ci] === 2;
          y = w.b ? y0 + .05 + (b.th - .15 - .2 * one(ci, Math.round(b.id * 9), 3) - .42 * b.th * Q.chip) * w.f : w.t;   // (its lip chipped lower here and there)
         
          if (w.b && (y > Math.min(H, Hs) - .35 || I[k - 1] === 'top')) { I[k] = 'top'; continue; }
          if (w.b && y < LO + .15) { I[k] = 'low'; continue; }
          const G = L(shape(i0, y), shape(i1, y)), ym = w.b ? (Math.max(LO, y0) + Math.min(Hs, y1)) / 2 : .8, tl = L(talus[i0], talus[i1]), slope = (L(shape(i0, y - .6), shape(i1, y - .6)) - L(shape(i0, y + .6), shape(i1, y + .6))) / 1.2;
          const fan = tl > .08 && y < H * .55 ? smooth(.85, 1.15, slope) * smooth(.08, .25, tl) : 0, Gm = L(shape(i0, ym), shape(i1, ym)), edge = smooth(0, 1.6, Hs - y);
          // each bed stands steep, so the cliff goes back in steps
          const brk = smooth(.36, .6, vn(at * .03 + 23 + S, y * .045));   // some stretches massive and whole, others all broken up
          let r = clamp(Gm - G, -3, 3) * .72 + b.out * 1.8 * smooth(.25, .7, vn(at * .04 + b.id * 7.3, 5)) * (.35 + .65 * brk) + (Q.out + Q.yaw * (at0 - Q.m) + Q.pitch * (y - (y0 + y1) / 2)) * (Q.gone ? .6 + .5 * brk : .4 + .85 * brk) + 1.5 * (vn(at * .14 + 5, y * .09) - .5) + 1.3 * (Math.abs(2 * n2(at * .19 + y * .1, y * .17 - at * .05, 3, one) - 1) - .5) + .3 * (one(ci, j, 7) - .5);
          // its corners and edges broken off on the slant
          if (w.b && !b.thin) { const u = at0 - Q.m, v = y - (y0 + y1) / 2; r -= (.45 + .55 * brk) * Math.max(0, Q.cx * u + Q.cy * v - Q.cc, Q.dx * u + Q.dy * v - Q.dc) * .8; } if (w.lip) r -= .55 * one(ci, j, 8) ** 2;
          const scar = smooth(.66, .78, vn(at * .05 + 61 + S, y * .075)) * (w.b ? 1 : 0); r -= 1.3 * scar;
          if (chim) r -= b.bl.A.reduce((m, a) => a.w && Math.abs(a.s - at0) < .2 ? Math.max(m, a.d) : m, 0);
          if (!w.b) { const nd = (1 - .8 * tl) * (.7 + 1 * vn(at * .08, 31)); r = r * .6 + (w.t === LO ? .25 : w.t > .5 ? -nd : w.t > -.5 ? -nd * .7 : .4); }
          // fallen rock: angular lumps, no beds
          if (fan > 0) r += (1.7 * (one(ci >> 1, j >> 1, 11) - .5) + .9 * (one(ci, j, 12) - .5) - r) * fan;
          off = G + Math.max(r, -2.6) * edge + (brink - L(prof[i0][K], prof[i1][K])) * (1 - edge);
          let cave = 0; for (const cv of caves) { const near = 1 - smooth(.9, 2.5, Math.abs((at - cv.s) / (cv.w / 2))); off += (cv.out || 0) * near * (.7 + .3 * smooth(1, 6, y)) * (1 - smooth(.55, .95, y / H)); const u = caveIn(cv, at, y), dd = Math.abs((at - cv.s) / (cv.w / 2)); off -= 2.6 * Math.exp(-(((dd - 1.08) / .32) ** 2)) * (1 - smooth(1, 7, y));   // (the rock either side of the mouth is worn round)
            if (u > 0 && y > cv.floor - 4) cave = Math.max(cave, smooth(-.2, 4, u) ** .8);
            if (u > 0 && w.t === -.1) { y = .3; off -= 4.2; }   // (inside, the water lies black: a dark sheet just over it)
            else if (u > 0) off -= clamp(off + planAt(c, at, 'rim') - .3, 1.5, 9) * smooth(-.2, 4, u) ** .8;   // (no deeper than the ground behind lets it)
            }
          off -= (1 - endK) * 5; Object.assign(nfo, { b, q: Q, fan, cave, scar, chim, y1: Math.min(y1, Hs) });
          const A = cols[i0], Bq = cols[i1]; x = L(A.x, Bq.x) + L(A.nx, Bq.nx) * off; z = L(A.z, Bq.z) + L(A.nz, Bq.nz) * off; if (fan > .3 && w.b) y += .7 * (one(ci, j, 13) - .5) * fan;
          SS[k] = at; if (w.t === LO) q.foot = off + (1 - endK) * 5 + (cave ? 5 : 0); } }
      else { const t = capAt(M, c, q, j - R - 1, brink, H, endK); ({ x, y, z } = t); off = brink - t.b; SS[k] = q.s; nfo.top = t; }
      X[k] = x; Y[k] = y; Z[k] = z; O[k] = off; I[k] = nfo;
    }
    // rows below the notch's lip or above the brink have run out: they close up on it
    for (let j = 5; j < R; j++) { const k = ci * W + j, l = I[k] === 'low' ? ci * W + 4 : I[k] === 'top' ? ci * W + R : -1; if (l < 0) continue; X[k] = X[l]; Y[k] = Y[l]; Z[k] = Z[l]; O[k] = O[l]; SS[k] = SS[l]; I[k] = I[l]; } });
  { const f = cols.map(q => q.foot); cols.forEach((q, i) => { let a = 0, n = 0; for (let k = Math.max(0, i - 3); k <= Math.min(NC - 1, i + 3); k++) { a += f[k]; n++; } q.foot = a / n; }); }   // (the surf's line runs smoother than the rock's)
  /* the triangles (none where rows have run together), each cell cut along its shorter diagonal */
  const tri = [], tn = [], same = (a, b) => Math.abs(X[a] - X[b]) + Math.abs(Y[a] - Y[b]) + Math.abs(Z[a] - Z[b]) < 1e-3, dd = (a, b) => (X[a] - X[b]) ** 2 + (Y[a] - Y[b]) ** 2 + (Z[a] - Z[b]) ** 2;
  const add = (a, b, d) => { if (same(a, b) || same(b, d) || same(a, d)) return; const ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], vx = X[d] - X[a], vy = Y[d] - Y[a], vz = Z[d] - Z[a], nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux, l = Math.hypot(nx, ny, nz); if (l < 1e-5) return; tri.push(a, b, d); tn.push(nx / l, ny / l, nz / l, l); };
  for (let i = 0; i < NC - 1; i++) for (let j = 0; j < W - 1; j++) { const a = i * W + j, b = a + W; if (dd(a + 1, b) <= dd(a, b + 1)) { add(a, b, a + 1); add(a + 1, b, b + 1); } else { add(a, b, b + 1); add(a, b + 1, a + 1); } }
  /* how hidden each spot is from the sky: by the ledges above it, and by the rock on either side */
  const ao = new Float32Array(NC * W).fill(1); for (let i = 0; i < NC; i++) for (let j = 0; j <= R; j++) { const k = i * W + j; let up = 0, l = 0, r = 0;
    for (let jj = j + 1; jj <= Math.min(R, j + 9); jj++) { const dy = Y[k - j + jj] - Y[k]; if (dy > 7) break; up = Math.max(up, (O[k - j + jj] - O[k]) / (dy + .5)); }
    for (let q = 1; q <= 4; q++) { if (i - q >= 0) l = Math.max(l, (O[k - q * W] - O[k]) / (SS[k] - SS[k - q * W] + .6)); if (i + q < NC) r = Math.max(r, (O[k + q * W] - O[k]) / (SS[k + q * W] - SS[k] + .6)); }
    ao[k] = (1 - .62 * smooth(.05, 1.6, up)) * (1 - .3 * smooth(.1, 1.5, l) - .3 * smooth(.1, 1.5, r)); }
  /* the colour of a spot k whose face looks along (nx, ny, nz) */
  const colour = (k, nx, ny, nz) => { const i = Math.floor(k / W), j = k - i * W, q = cols[i], H = q.y1, y = Y[k], s = SS[k], f = I[k], b = f.b, id = b ? b.id : 3, Q = f.q, up = smooth(.5, .85, ny);
    let col = mix(GREY, BUFF, clamp(.9 * smooth(.35, .7, vn(s * .028 + 40, y * .05)) + (b ? b.buff : 0), 0, 1)); col = col.map(v => v * (b ? b.tone : 1) * (Q ? .95 + .1 * Q.tone : 1) * (b && b.thin ? .86 : 1));
    if (f.top) return brinkColor(f.top.L, col, f.top.b, X[k], Z[k]);
    // where rock has come away lately it is still raw
    const raw = Math.max(Q ? Q.fresh * .7 : 0, f.scar * .6) * (1 - f.fan) * (.55 + .7 * vn(s * .5, y * .5)); col = mix(col, OCHRE, clamp(raw, 0, .85));
    // rain runs down from the brink and off every ledge, and leaves dark streaks
    const tongue = (n, len, d) => smooth(.38, .62, n) * (1 - smooth(.45 * len, len, d));
    const run = Math.max(tongue(n2(s * .42, y * .02, 6, one), 3 + 1.3 * H * vn(s * .27 + 9, 4) ** 1.4, H - y), f.y1 ? .8 * tongue(n2(s * .5, id * 3.7, 8, one), 1 + 5 * vn(s * .3, id * 1.9), f.y1 - y) : 0, .3 * smooth(.5, .8, vn(s * .07 + 13, y * .03)));
    col = mix(col, STAIN, run * (1 - .8 * raw) * (1 - up) * (1 - .7 * f.fan) * .8);
    col = col.map(v => v * (.93 + .14 * vn(s * .9, y * .8)));
    if (f.fan > 0) { const g = .62 + .6 * one(Math.round(s / 1.4), Math.round(y / .9), 61); col = mix(col, mix(RUBBLE, BUFF, .5 * one(Math.round(s / 2), j, 62)).map(v => v * g), f.fan * .9); }
    // the tops of ledges are washed pale; soil gathers on the wider ones, and scrub takes hold
    if (up > 0) { const wide = O[k] - O[Math.min(k + 2, i * W + R)]; col = mix(col, LIGHT, up * .55 * (1 - f.fan)); col = mix(col, SCRUB, up * smooth(4, 8, y) * smooth(.4, .6, vn(s * .16 + 7, y * .12)) * (f.fan ? .5 : smooth(.5, 1.6, wide)) * .75); }
    col = mix(col, SCRUB, smooth(.55, .7, vn(s * .1 + 3, y * .1 + 9)) * smooth(.25, .6, gully[i]) * smooth(4, 9, y) * .55 * (.4 + .6 * up));   // the gullies are greener
    const a = Math.max(.4, ao[k] * (1 - .12 * gully[i]) * (f.chim ? .6 : 1)), side = 1 + .13 * (nx * .97 - nz * .24); col = [col[0] * a * side, col[1] * (a * .97 + .03) * side, col[2] * (a * .93 + .07) * side];
    // the tide: always dark and wet below, a line of weed, splashed above
    col = mix(col, WET, smooth(3.6 + 1.6 * vn(s * .2, 3), 1.6, y) * .78); col = mix(col, ALGAE, .4 * smooth(.3, .7, y) * smooth(1.2, .8, y));
    if (H - y < 16) { const b = (y - H) * .8; col = brinkColor(brinkLook(c, s, b, X[k], Z[k]), col, b, X[k], Z[k]); }   // turf and soil slumping over the edge
    if (f.cave > 0) col = mix(mix(col, WET, smooth(0, .3, f.cave) * .7), [.016, .02, .024], smooth(.45, 1, f.cave));
    return col.map(v => clamp(v, 0, 1)); };
  /* split the vertices where faces meet sharply: every group of faces that lie nearly in one plane gets its own */
  const N = NC * W, cnt = new Int32Array(N + 1); for (const v of tri) cnt[v + 1]++; for (let v = 0; v < N; v++) cnt[v + 1] += cnt[v]; const adj = new Int32Array(tri.length), fill = cnt.slice(); tri.forEach((v, t) => { adj[fill[v]++] = t; });
  const out = new Array(tri.length); for (let k = 0; k < N; k++) { const G = [], lim = I[k].fan > .3 ? .97 : k % W > R - 1 ? .5 : .86;
    for (let e = cnt[k]; e < cnt[k + 1]; e++) { const t = adj[e], n = Math.floor(t / 3) * 4, a = tn[n], b = tn[n + 1], d = tn[n + 2], w = tn[n + 3]; let g = G.find(g => { const l = Math.hypot(g.n[0], g.n[1], g.n[2]); return g.n[0] * a + g.n[1] * b + g.n[2] * d > lim * l; });
      if (!g) { g = { n: [0, 0, 0], v: T.p.length / 3 + G.length }; G.push(g); } g.n[0] += a * w; g.n[1] += b * w; g.n[2] += d * w; out[t] = g.v; }
    for (const g of G) { const l = Math.hypot(g.n[0], g.n[1], g.n[2]) || 1, col = colour(k, g.n[0] / l, g.n[1] / l, g.n[2] / l); T.p.push(X[k], Y[k], Z[k]); T.u.push(SS[k] / 8, Y[k] / 8); T.n.push(0, 0, 0); T.c.push(col[0], col[1], col[2], 1); } }
  for (const v of out) T.i.push(v);
}
