// @ts-nocheck
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { brinkLook } from './brink';
import { planAt } from './cliffShape';
import { BOUNDS, hAt, cliffNear, CLIFF_SET, coastD, kindAt, riverAt, vn, smooth, COVER, FORTS, PLAZA, CRAGS, TRAIL, ROAD, LANE, streetD } from '../terrain';

/* ---------- the weights: which layer where ---------- */
function segD(px, pz, a, b) { const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(px - a.x - dx * t, pz - a.z - dz * t); }
const lineD = (x, z, L) => { let d = 1e9; for (let i = 0; i < L.length - 1; i++) d = Math.min(d, segD(x, z, L[i], L[i + 1])); return d; };
/** Splat weights at (x, z): A = (wet sand, dry sand, earth, mud), B = (rock, litter, grass dryness, darkening). */
export function splatAt(x, z) {
  const d = coastD(x, z), h = hAt(x, z), n = vn(x * .05, z * .05), n2 = vn(x * .21 + 7, z * .21), n3 = vn(x * .11 - 3, z * .11 + 9);
  let wet = 0, sand = 0, earth = 0, mud = 0, rock = 0, litter = 0, dry = .35 + .4 * n * n, dark = 0;
  // what grows there, averaged over a few metres so the edges are soft (the material's height blend sharpens them again)
  const O = [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]], K = new Float32Array(9); for (const [ox, oz] of O) K[kindAt(x + ox, z + oz)] += 1 / O.length;
  // the shore: wet sand at the waterline, dry sand above, the sea floor under the shallows
  const beach = K[1] + K[0] * (d > -1 ? 1 : 0);
  if (d < 0) { wet = 1; dark = smooth(.5, 10, -d) * .85; }
  else {
    const wl = 1 - smooth(1.5, 5 + n2 * 2, d);                          // the swash zone
    wet = beach * wl; sand = beach * (1 - wl) * (1 - smooth(14, 24, d + n3 * 6) * .55);
    dry += beach * .4 + (1 - smooth(18, 50, d)) * .25;                   // scrub behind the beach burnt pale
    // the town: trodden earth with grass at the edges; tracks: red earth, worn wider than the track
    const tr = Math.min(lineD(x, z, TRAIL), lineD(x, z, ROAD), lineD(x, z, LANE));
    // in town: trodden earth along the streets and lanes, and grass, gardens and swept yards in the blocks behind the houses
    const sd = K[5] > 0 ? streetD(x, z) : 99, worn = 1 - smooth(-.5, 3.5 + n2 * 2, sd);
    earth = Math.max(K[5] * (worn * (.75 + .2 * n2) + (1 - worn) * .32 * smooth(.45, .75, n3)), (1 - smooth(1.2, 2.6 + n2 * 1.6, tr)) * (.8 + .2 * n3), K[6] * .6);
    litter = K[5] * (1 - worn) * .3 * smooth(.35, .6, vn(x * .13 + 5, z * .13));
    // mangrove: mud; jungle: leaf litter
    mud = K[4] * (.8 + .2 * n2); litter = Math.max(litter, K[3] * (.3 + .45 * smooth(.3, .7, n3)));
    // bare red soil showing through the scrub in patches, as on dry Caribbean hillsides
    const n4 = vn(x * .07 + 21, z * .07 - 8); earth = Math.max(earth, (K[2] + K[3] * .5) * smooth(.62, .85, n4) * .7);
    // the river: wet mud and shingle at its banks, mud on its bed
    const rq = riverAt(x, z); if (rq.d < rq.hw + 7) { const k = 1 - smooth(rq.hw + .5, rq.hw + 7, rq.d); mud = Math.max(mud, k * (.55 + .3 * n2)); wet = Math.max(wet, k * .35 * (1 - n2)); if (rq.d < rq.hw) dark = .45; }
    // the clifftops: bare rock, soil and turf by the metre back from the brink (kit/brink.ts, shared with the rock's own cap)
    const cq = d < 48 ? cliffNear(x, z) : null, bk0 = cq && cq.d < 50 && cq.H > 1.8 ? Math.max(0, d - CLIFF_SET - planAt(cq.c, cq.s, 'rim')) : 99, bw = bk0 < 22 ? (1 - smooth(11, 22, bk0)) * smooth(1.8, 4, cq.H) : 0;
    const bl = bw > 0 ? brinkLook(cq.c, cq.s, bk0, x, z) : null;
    if (bl) { earth += (Math.max(earth * .5, bl.soil) - earth) * bw; litter *= 1 - bw; wet *= 1 - bw; sand *= 1 - bw; mud *= 1 - bw; }
    // rock: the cliff brinks, crag tops and steep hillsides in patches like outcrops
    rock = K[8] * (.75 + .25 * n2) * (1 - bw) + (bl ? bl.rock * bw : 0);
    const sl = Math.hypot(hAt(x + 2, z) - hAt(x - 2, z), hAt(x, z + 2) - hAt(x, z - 2)) / 4;
    // steep ground has shed most of its soil: rock comes through in beds along the slope and in ragged patches, never quite
    // covering it (the shader's height blend breaks the edges up), with red scree and scrub between; no beach climbs a hillside
    const st = smooth(.72, 1.45, sl) * (1 - bw), beds = vn(x * .012 + z * .008 + 40, (h + 9 * vn(x * .018, z * .018)) * .16), rag = .45 * beds + .3 * vn(x * .055 + 3, z * .055) + .25 * n2;
    rock = Math.max(rock, st * (.1 + .46 * smooth(.42, .62, rag))); earth = Math.max(earth, st * .75 * smooth(.5, .36, rag + .12 * (n3 - .5))); dry += st * .15; dark = st * .5 * smooth(.45, .75, vn(x * .07 + 60, (z + h) * .05));
    { const k = 1 - smooth(.3, .6, sl) * (1 - bw); sand *= k; wet *= .3 + .7 * k; }
    // stones and scoured soil round a crag's rock (kit/cragFace.ts), thinning out down the slope
    for (const g of CRAGS) { const dx = x - g.x, dz = z - g.z, al = Math.abs(dx * Math.cos(g.ang) - dz * Math.sin(g.ang)), bk = -(dx * Math.sin(g.ang) + dz * Math.cos(g.ang)); if (al > g.w / 2 + 8 || bk < -18 || bk > 14) continue;
      const k = (1 - smooth(g.w / 2 - 7, g.w / 2 + 6, al)) * (1 - smooth(3, 12, bk)) * smooth(-17, -5, bk); rock = Math.max(rock, k * .7 * smooth(.35, .7, n2 * .6 + n3 * .4 + .12)); earth = Math.max(earth, k * .55 * smooth(.6, .35, n3)); }
    // trodden ground: the plaza, the forts' glacis; stony ground at the cover spots
    earth = Math.max(earth, 1 - smooth(PLAZA.r - 4, PLAZA.r + 2, Math.hypot(x - PLAZA.x, z - PLAZA.z)));
    for (const fo of FORTS) { const o = Math.max(Math.abs(x - fo.x) - fo.w / 2, Math.abs(z - fo.z) - fo.d / 2); if (o < 15) earth = Math.max(earth, (.55 + .3 * n2) * (1 - smooth(6, 12, o + 6 * (n3 - .5)))); }   // (worn away raggedly, never a square)
    for (const cv of COVER) { const r = Math.hypot(x - cv.x, z - cv.z) / cv.r; if (r < 1.2) { rock = Math.max(rock, (1 - smooth(.6, 1.2, r)) * .55); earth = Math.max(earth, (1 - smooth(.8, 1.2, r)) * .4); } }
    dry += smooth(4, 30, h) * .2 + (K[5] + K[6]) * .2;
    // the higher layers win over the lower: rock over everything, then tracks, mud, litter, sand
    rock = Math.min(1, rock); earth *= 1 - rock; mud *= 1 - rock - earth; litter = Math.max(0, litter * (1 - rock - earth - mud));
    const tot = wet + sand + earth + mud + rock + litter; if (tot > 1) { wet /= tot; sand /= tot; earth /= tot; mud /= tot; rock /= tot; litter /= tot; }
  }
  return [wet, sand, earth, mud, rock, litter, Math.min(1, Math.max(0, dry)), dark]; }

export function raidGrid(subdivisions) {
  const GX = (BOUNDS.x0 + BOUNDS.x1) / 2, GZ = (BOUNDS.z0 + BOUNDS.z1) / 2, GW = BOUNDS.x1 - BOUNDS.x0 + 320, GH = BOUNDS.z1 - BOUNDS.z0 + 320;
  // the ground: a heightfield wearing seven painted layers blended by the terrain (kit/ground.ts)
  // the grid's rows and columns are drawn in closer where the play is (the town, the landing, the bay's mouth) and spread
  // out over the far hills: a 1:1 map from the even grid, so the mesh keeps its shape and needs no seams
  const warp = (c0, w, bands) => { const N = 2048, cdf = new Float32Array(N + 1); for (let i = 0; i < N; i++) { const v = c0 - w / 2 + (i + .5) / N * w;
      cdf[i + 1] = cdf[i] + 1 + bands.reduce((s, [a, b, k]) => s + k * smooth(a - 40, a, v) * (1 - smooth(b, b + 40, v)), 0); }
    return u => { const t = (u / w + .5) * cdf[N]; let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cdf[m] <= t) lo = m; else hi = m; }
      return c0 - w / 2 + (lo + (t - cdf[lo]) / Math.max(1e-6, cdf[lo + 1] - cdf[lo])) / N * w; }; };
  const WX = warp(GX, GW, [[-140, 140, 1.8], [-620, -480, 1.2], [-260, 260, .5]]), WZ = warp(GZ, GH, [[-130, 110, 1.8], [-320, -230, 1.2], [-540, -420, .6]]);
  return grid({ x: GX, z: GZ, w: GW, h: GH, subdivisions, warp: [WX, WZ] });
}

// Same vertex order and winding as CreateGround. Generate only the final buffers.
export function grid(o) {
  const n = o.subdivisions || 400, nv = (n + 1) ** 2;
  const p = new Float32Array(nv * 3), nm = new Float32Array(p.length);
  const indices = new Uint32Array(n * n * 6);
  const A = new Float32Array(nv * 4), Bw = new Float32Array(nv * 4), uv = new Float32Array(nv * 2);
  const W = o.warp || [u => u + o.x, u => u + o.z], H = o.hAt || hAt, SP = o.splatAt || splatAt;   // (another map's: kit/island.ts)
  let v = 0, k = 0;
  for (let r = 0; r <= n; r++) {
    const z = W[1]((n - r) * o.h / n - o.h / 2);
    for (let c = 0; c <= n; c++, v++) {
      const x = W[0](c * o.w / n - o.w / 2);
      p[v * 3] = x; p[v * 3 + 1] = H(x, z); p[v * 3 + 2] = z;
      uv[v * 2] = (x - o.x) / o.w + .5; uv[v * 2 + 1] = (z - o.z) / o.h + .5;
      const weights = SP(x, z);
      for (let i = 0; i < 4; i++) { A[v * 4 + i] = weights[i]; Bw[v * 4 + i] = weights[i + 4]; }
      if (r < n && c < n) {
        indices[k++] = v + n + 2; indices[k++] = v + 1; indices[k++] = v;
        indices[k++] = v + n + 1; indices[k++] = v + n + 2; indices[k++] = v;
      }
    }
  }
  VertexData.ComputeNormals(p, indices, nm);
  return { p, nm, uv, A, Bw, indices };
}
