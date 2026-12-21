// @ts-nocheck
// The coast, after the reference paintings: pale limestone cliffs in strata, with ledges that catch the light and carry a
// little green, a wave-cut notch and a dark wet foot at the waterline, tall sea caves going back into the dark; bare crags
// on the hillsides; turquoise shallows over the sand fading to deep blue; real beach sand (dry and pale above, a damp band,
// wet and shining at the water's edge, a wrack line of weed, ripples); lines of surf that roll in and break white, the
// swash running up the sand and back, white water and spray at the cliffs' feet; and the river's water. All of it is built
// from the map data (CLIFFS, CRAGS, COAST, RIVER) and the ground's height, so a new map gets its coast by describing it.
// buildCoast(scene, map, mats) -> { meshes, update(t), cliffs, caves, tris }. About ten draw calls in all.
import { rockSurface } from './ground';
import { B, V3, C3 } from '../../game/core';
import { batch, toMesh } from './mesh';
import { n3 } from './rocks';

const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const vn = (x, z) => n3(x, z, .5);
const fract = v => v - Math.floor(v);
// tileable value noise: wraps every px cells in x and py in y
function wn(x, y, px, py, s = 0) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const h = (i, j) => n3(((i % px) + px) % px + .5, ((j % py) + py) % py + .5, s * 7.13 + .5), L = (a, b, t) => a + (b - a) * t;
  return L(L(h(ix, iy), h(ix + 1, iy), u), L(h(ix, iy + 1), h(ix + 1, iy + 1), u), v); }
const wfbm = (x, y, px, py, o, s) => { let r = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { r += a * wn(x * f, y * f, px * f, py * f, s + i); a *= .5; f *= 2; } return r / (1 - Math.pow(.5, o)); };

/** A grey (or white with alpha) texture's pixels, drawn per pixel: draw(u, v) -> [value, alpha]. RGBA bytes, N by N. */
function dpix(N, draw, alpha = false) { const d = new Uint8ClampedArray(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const [v, a] = draw(i / N, j / N), k = (j * N + i) * 4, c = Math.max(0, Math.min(255, v * 255));
    d[k] = d[k + 1] = d[k + 2] = c; d[k + 3] = alpha ? Math.max(0, Math.min(255, a * 255)) : 255; }
  return { N, d, alpha }; }
/** A normal map's pixels from a tileable height function hf(u, v). */
function npix(N, hf, k) { const H = new Float32Array(N * N), d = new Uint8ClampedArray(N * N * 4); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = hf(i / N, j / N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const hx = H[j * N + (i + 1) % N] - H[j * N + (i + N - 1) % N], hy = H[((j + 1) % N) * N + i] - H[((j + N - 1) % N) * N + i];
    const nx = -hx * k, ny = -hy * k, L = Math.hypot(nx, ny, 1), q = (j * N + i) * 4; d[q] = (nx / L * .5 + .5) * 255; d[q + 1] = (ny / L * .5 + .5) * 255; d[q + 2] = (1 / L * .5 + .5) * 255; d[q + 3] = 255; }
  return { N, d, alpha: false, normal: true }; }
/** A wrapping texture from pixels (dpix, npix). */
function ptex(scene, name, P) { const N = P.N, t = new B.DynamicTexture(name, { width: N, height: N }, scene, true), g = t.getContext(), im = g.createImageData(N, N);
  im.data.set(P.d); g.putImageData(im, 0, 0); t.update(); t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE; if (P.alpha) t.hasAlpha = true; if (!P.normal) t.anisotropicFilteringLevel = 4; return t; }

/* ---------- rock faces: cliffs and crags ---------- */
// limestone in beds (texture tile 8 m by 8 m): each bed a slightly different tone, thin dark partings between beds every
// 1.3 m (on top of the geometry's 2.6 m ledges), fine pitting, a few joints
function stoneH(u, v) { const w = wfbm(u * 2, v * 3, 2, 3, 3, 21) * .9, f = v * 5 + w, b = fract(f), id = Math.floor(f);
  const part = 1 - (1 - smooth(0, .06, b) * (1 - smooth(.94, 1, b))) * smooth(.3, .6, wn(u * 6, v * 5, 6, 5, 29)),   // partings, broken here and there
    pit = wfbm(u * 32, v * 32, 32, 32, 2, 23), blot = wfbm(u * 3, v * 3, 3, 3, 2, 31);
  return .25 * part + .22 * pit + .15 * blot + .38 * wn(id + .5, .5, 64, 1, 27); }

/** cols: [{ x, z, nx, nz (outward), y0, y1, s }]; caves: [{ s, w, h, floor, depth }]. Appends a grid of rock to T.
 * o.pal: [pale, grey, ochre] stone colours; o.grass: the green on ledges and along the top; o.crag: a rougher, blockier face;
 * o.rs: rows further apart by this much (for a face only ever seen from far off); o.relief: the buttresses this much bolder;
 * o.bays: metres the face wanders in and out along its length; o.lean: how far it leans back, per metre up (.015). */
function rockFace(T, cols, caves, o) {
  if (cols.length < 2) return;
  const bed = o.crag ? 3.4 : 2.6, DY = bed / (o.crag ? 3 : 4) * (o.rs || 1), R = Math.max(3, Math.ceil(Math.max(...cols.map(c => c.y1 - c.y0)) / DY)), base = T.p.length / 3, W = R + 3, NC = cols.length;
  cols.forEach((c, ci) => {
    const endK = Math.min(smooth(0, 4, ci), smooth(0, 4, NC - 1 - ci));   // the face turns back into the land at each end of a run
    for (let j = 0; j <= R + 2; j++) {
      let y, off, cap = j > R, saw = 0, inCave = 0, rim = 0;
      if (!cap) { y = c.y0 + (c.y1 - c.y0) * j / R;
        saw = fract(y / bed + .4 * vn(c.s * .015, 7));   // beds dip gently along the face
        // big buttresses and bays, beds that jut out and step back (an upward-facing ledge at the top of each), small bumps
        off = (o.relief || 1) * 1.3 * (vn(c.s * .045, y * .05) - .5) * 2 + (o.bays ? o.bays * (vn(c.s * .012 + 5.3, 1.7 + y * .004) - .5) * 2 : 0) + .55 * saw + .35 * (vn(c.s * .4, y * .3) - .5) + (o.crag ? 1.2 * (vn(c.s * .18, y * .12) - .5) : 0);
        if (!o.crag && y > -.6 && y < 1.6) off -= 1.1 * Math.sin(Math.PI * (y + .6) / 2.2);   // the wave-cut notch
        off -= y * (o.crag ? .03 : o.lean ?? .015);                                                     // leaning back a little as it rises
        if (j === R) off = -.5;
        for (const cv of caves) off += (cv.out || 0) * (1 - smooth(.7, 1.8, Math.abs((c.s - cv.s) / (cv.w / 2))));   // the headland a cave is cut into stands out from the face
        for (const cv of caves) { const ds = (c.s - cv.s) / (cv.w / 2); if (Math.abs(ds) > 1.5) continue; const ya = cv.floor + cv.h * Math.pow(Math.max(0, 1 - ds * ds), .4);
          if (Math.abs(ds) < 1 && y < ya && y > cv.floor - 3) { const k = smooth(0, .3, 1 - Math.abs(ds)) * smooth(0, 1, ya - y); off -= cv.depth * k; inCave = Math.max(inCave, k * smooth(0, 2.5, ya - y) * (1 - Math.abs(ds) * .5)); }
          else if (y >= ya && y < ya + 2) { rim = Math.max(rim, (1 - (y - ya) / 2) * (1 - smooth(.9, 1.5, Math.abs(ds)))); off += .7 * rim; } } }
      else if (o.crag) { y = c.y1 + (j === R + 1 ? .6 + 1.2 * vn(c.s * .2, 5) : -.8); off = j === R + 1 ? -2.2 : -7; }   // a crag's rocky lip, sinking back into the shelf
      else { y = c.y1 + (j === R + 1 ? .15 : .05); off = j === R + 1 ? -2.6 : -6; }
      if (!o.crag) off -= (1 - endK) * 5;
      T.p.push(c.x + c.nx * off, y, c.z + c.nz * off); T.u.push(c.s / 8, y / 8);
      // colour: beds of pale, grey and ochre limestone; soft grey water streaks; green on the ledges; the dark wet foot
      const bedId = Math.floor(y / bed + .4 * vn(c.s * .015, 7)), t1 = n3(bedId * .73, 3.1, 1), t2 = vn(c.s * .03 + 9, y * .05);
      let col = mix(o.pal[0], t1 > .55 ? o.pal[1] : o.pal[2], Math.min(1, Math.abs(t1 - .55) * 1.6 * .7 + t2 * .2));
      col = mix(col, o.pal[vn(c.s * .013, y * .02 + 5) > .5 ? 1 : 2], smooth(.25, .5, Math.abs(vn(c.s * .013, y * .02 + 5) - .5)) * .8);   // big patches, grey or gold
      const streak = vn(c.s * .22, y * .03);   // long vertical streaks where water runs down: a gentle grey, never a black blot
      col = mix(col, [.52, .5, .46], smooth(.55, .85, streak) * .28);
      col = col.map(v => v * (.92 + .16 * vn(c.s * .7, y * .6)));
      if (!cap) {
        if (saw < .22 && vn(c.s * .3, y * .5 + 4) > .42) col = mix(col, o.grass, .65 * (1 - saw / .22));   // scrub on the ledges
        if (!o.crag) { col = mix(col, [.3, .28, .23], smooth(2.2, .2, y)); if (y > -.6 && y < 1.1) col = mix(col, [.17, .21, .13], .6 * (1 - Math.abs(y - .25) / .85)); }
        else col = mix(col, [.4, .38, .32], smooth(c.y0 + 2.5, c.y0, y) * .5);
        col = mix(col, o.pal[0].map(v => Math.min(1, v * 1.08)), rim * .5);
      }
      col = mix(col, o.grass, (cap ? 1 : smooth(c.y1 - 1.8, c.y1, y) * .75) * (o.crag ? smooth(.45, .65, vn(c.s * .2, j)) : 1));   // a crag's top stays mostly bare rock
      if (inCave > 0) col = mix(mix(col, [.16, .15, .13], smooth(0, .25, inCave)), [.012, .012, .016], smooth(.15, .8, inCave));
      T.c.push(col[0], col[1], col[2], 1); T.n.push(0, 0, 0);
    } });
  for (let i = 0; i < NC - 1; i++) for (let j = 0; j < W - 1; j++) { const a = base + i * W + j, b = a + W; T.i.push(a, b, a + 1, a + 1, b, b + 1); }
}
function finish(T) { B.VertexData.ComputeNormals(T.p, T.i, T.n); }

/* ---------- the textures' pixels: pure arrays (a worker can draw them); the textures are made from them after ---------- */
/** The coast's texture pixels. o.texN: the size of the sand, surf and foam textures (256); o.stoneTexN: the drawn
 *  limestone's, which only stands in until the photo-scanned rock loads (o.texN). */
export function coastPixels(o = {}) {
  const N = o.texN || 256, SN = o.stoneTexN || N, RN = o.texN ? Math.max(32, N >> 1) : 128;
  return {
    stone: dpix(SN, (u, v) => [.68 + .32 * stoneH(u, v)]),
    stoneN: npix(SN, stoneH, 6 * SN / 256),
    sand: dpix(N, (u, v) => { const grain = wfbm(u * 64, v * 64, 64, 64, 2, 31), rip = Math.sin(Math.PI * 2 * (v * 11 + 1.6 * wfbm(u * 3, v * 2, 3, 2, 3, 33)));
      return [.85 + .12 * grain + .035 * rip * smooth(.35, .7, wn(u * 4, v * 4, 4, 4, 35))]; }),
    // rolling surf: crests that march in to the beach, breaking white in some stretches and only a swell line in others,
    // with a sharp white front and foam trailing out behind (24 m along the shore, 3 crests in 24 m out to sea)
    wave: dpix(N, (u, v) => { const w = v * 3 + .06 * Math.sin(u * 6.283 * 2) + .05 * wfbm(u * 8, v * 4, 8, 4, 2, 1), ph = fract(w), id = ((Math.floor(w) % 3) + 3) % 3;
      const front = smooth(.24, .3, ph) * Math.pow(1 - smooth(.3, .7, ph), 1.6), swell = Math.exp(-(((ph - .3) / .035) ** 2)) * .35;
      const brk = smooth(.38, .68, wn(u * 3 + id * 1.37, id * 2.1, 3, 8, 3)), foam = wfbm(u * 32, v * 12, 32, 12, 3, 5);
      return [1, Math.min(1, Math.max(swell, front * brk * (.35 + 1.1 * foam)) * 1.15)]; }, true),
    // lace: foam left on the sand by the swash
    lace: dpix(N, (u, v) => { const a = wfbm(u * 12, v * 12, 12, 12, 2, 4), line = Math.max(0, 1 - Math.abs(a - .5) / .045), blob = smooth(.6, .72, a), fine = wfbm(u * 48, v * 48, 48, 48, 2, 7);
      return [1, Math.min(1, line * .95 + blob * .7 * (.5 + fine))]; }, true),
    // white water at the cliffs' feet: a dense surge of foam hard against the rock, thinning out to sea in streaks
    surge: dpix(N, (u, v) => { const a = wfbm(u * 8, v * 6, 8, 6, 4, 11), s = wfbm(u * 40, v * 10, 40, 10, 2, 13);
      return [1, Math.min(1, smooth(.4, .62, a) * (.6 + .6 * s) + Math.max(0, 1 - Math.abs(a - .48) / .035) * .8)]; }, true),
    rip: dpix(RN, (u, v) => { const a = wfbm(u * 8, v * 24, 8, 24, 2, 6); return [.72 + .28 * smooth(.52, .74, a) + .06 * Math.sin(v * 6.283 * 18)]; }),
  }; }

/* ---------- the coast's geometry: batches of plain arrays, no scene objects (a worker can build them) ---------- */
/** Cliffs and crags, shallows, beach sand, wet sand, surf, swash, the foam at the cliffs' feet and the river's water, as
 *  batches ({ p, n, c, u, i }); the sea caves' mouths; the cliffs' feet (for the spray). Options, all for an island seen
 *  only from the sea (the raid's own call gives none and gets the coast as it always was):
 *   o.colStep, o.caveStep: metres between a cliff's columns (1.4), near a cave (.7); o.cragStep (1.1); o.rowScale: rows
 *   further apart (1); o.relief, o.bays, o.lean: bolder faces (rockFace); o.topBack: how far behind a cliff's face the
 *   ground is read for its top (6.5 m); o.shoreStep: metres between the shore's stations (2.5); o.shallowStep: the shallows' grid (4);
 *   o.bounds: { x0, x1, z0, z1 }, the box the shallows cover and the shore is walked in (map.BOUNDS, 160 m round it);
 *   o.deepAlpha: how much the shallows' sheet hides the deeper floor (.2). */
export function coastData(M, o = {}) {
  const { COAST, CLIFFS, CRAGS, RIVER, hAt, coastD, cliffH, riverAt, cliffHere, cliffNear, CLIFF_SET, kindAt, BOUNDS } = M;
  const caveSpots = [], ms = {}; let tp = performance.now(); const lap = k => { const t = performance.now(); ms[k] = Math.round(t - tp); tp = t; };
  const TB = o.topBack || 6.5, colStep = o.colStep || 1.4, caveStep = o.caveStep || .7, cragStep = o.cragStep || 1.1, rs = o.rowScale || 1, SS = o.shoreStep || 2.5;
  const LIME = { pal: [[.86, .81, .7], [.72, .7, .64], [.84, .72, .55]], grass: [.33, .42, .17], rs, relief: o.relief, bays: o.bays, lean: o.lean };
  /* cliffs */
  const RF = batch(), cliffFoot = [];
  for (const c of CLIFFS) { let run = [];
    const caves = (c.caves || []).map(cv => ({ s: cv.at, w: cv.w, h: cv.h, floor: -1.2, depth: 3.2, out: 3 }));   // (never deeper than the face line: the ground's slope is behind it)
    const flush = () => { if (run.length > 2) { rockFace(RF, run, caves, LIME); cliffFoot.push(run); } run = []; };
    for (let s = 0; s <= c.L;) { let i = 0; while (i < c.len.length - 2 && c.len[i + 1] < s) i++;
      const a = c.line[i], b = c.line[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), t = Math.min(1, (s - c.len[i]) / L), px = a.x + (b.x - a.x) * t, pz = a.z + (b.z - a.z) * t;
      let nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L; if (coastD(px + nx * 4, pz + nz * 4) > coastD(px - nx * 4, pz - nz * 4)) { nx = -nx; nz = -nz; }
      const H = cliffH(c, s), nearCave = caves.some(cv => Math.abs(s - cv.s) < cv.w);
      if (H < 1.8) flush();
      else { const fx = px - nx * CLIFF_SET, fz = pz - nz * CLIFF_SET, top = Math.max(H * .8, hAt(fx - nx * TB, fz - nz * TB) + .1);
        run.push({ x: fx, z: fz, nx, nz, y0: -4.5, y1: top, s }); }
      for (const cv of caves) if (!cv.done && s >= cv.s) { cv.done = true; caveSpots.push({ x: px - nx * CLIFF_SET, z: pz - nz * CLIFF_SET, nx, nz, w: cv.w, h: cv.h }); }
      s += nearCave ? caveStep : colStep; }
    flush(); }
  lap('cliffs');
  /* crags on the hillsides: rougher, greyer, in thicker beds */
  const CRAG = { pal: [[.74, .71, .62], [.6, .58, .53], [.72, .64, .52]], grass: [.3, .4, .16], crag: true, rs, relief: o.relief };
  for (const g of CRAGS) { const ax = Math.cos(g.ang), az = -Math.sin(g.ang), fx = Math.sin(g.ang), fz = Math.cos(g.ang), run = [];
    for (let t = -g.w / 2; t <= g.w / 2; t += cragStep) { const bow = g.w * .12 * (1 - (2 * t / g.w) ** 2) + 1.5 * (vn(t * .15, g.x) - .5), x = g.x + ax * t + fx * bow, z = g.z + az * t + fz * bow;
      const y0 = hAt(x + fx * 3, z + fz * 3) - 1.5, y1 = hAt(x - fx * 4, z - fz * 4) + .2; if (y1 - y0 < 2.2 && run.length) continue; run.push({ x, z, nx: fx, nz: fz, y0, y1: Math.max(y1, y0 + 2.2), s: t + g.w }); }
    const mid = run[Math.floor(run.length / 2)];
    rockFace(RF, run, g.cave && mid ? [{ s: mid.s, w: Math.min(9, g.w * .35), h: Math.min(g.h * .5, 6.5), floor: mid.y0 + 1.3, depth: 2.4, out: 2 }] : [], CRAG); }
  finish(RF);
  lap('crags');
  /* ---------- the shore: walk the coastline, beach runs and cliff runs ---------- */
  const BX = o.bounds || { x0: BOUNDS.x0 - 160, x1: BOUNDS.x1 + 160, z0: BOUNDS.z0 - 160, z1: BOUNDS.z1 + 160 };
  const runs = [], cliffRuns = [], zMax = o.bounds ? BX.z1 : BOUNDS.z1 + 150, NB = Math.max(1, Math.round(10 / SS)), EX = Math.max(1, Math.round(10 / SS));
  for (const line of M.SHORES || [COAST]) {
    const P = []; for (let i = 0; i < line.length - (o.bounds ? 0 : 1); i++) { const a = line[i], b = line[(i + 1) % line.length], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(L / SS);
      for (let k = 0; k < n; k++) { const p = { x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }; if (p.z < zMax) P.push(p); } }
    if (o.bounds && P.length) P.push({ x: P[0].x, z: P[0].z });   // (a closed shoreline: round to where it started)
    let acc = 0; P.forEach((p, i) => { // normals from the tangent over ±10 m, so strips fan out gently round the bends instead of folding
      const q = P[Math.min(P.length - 1, i + NB)], o = P[Math.max(0, i - NB)], tx = q.x - o.x, tz = q.z - o.z, tl = Math.hypot(tx, tz) || 1;
      p.nx = -tz / tl; p.nz = tx / tl; if (coastD(p.x + p.nx * 3, p.z + p.nz * 3) > 0) { p.nx = -p.nx; p.nz = -p.nz; }
      if (i) acc += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z); p.s = acc; p.cliff = cliffHere(p.x, p.z) > 1.5;
      // exposure: how much open water lies off this shore (the fetch, averaged over a fan of bearings; a reef or shoal offshore
      // breaks the swell and ends it): surf breaks hard on an open beach and hardly at all inside a sheltered bay
      if (i % EX === 0) { let sum = 0; const fan = [-.6, -.3, 0, .3, .6]; for (const a of fan) { const c = Math.cos(a), sn = Math.sin(a), dx = p.nx * c - p.nz * sn, dz = p.nx * sn + p.nz * c; let f = 10;
        while (f < 900) { const x = p.x + dx * f, z = p.z + dz * f, d = coastD(x, z); if (d >= 0 || (d < -30 && hAt(x, z) > -1.8)) break; f += 20; } sum += f; } p.ex = smooth(250, 880, sum / fan.length); } else p.ex = P[i - (i % EX)].ex; });
    let r = [], cl = null; P.forEach((p, i) => { if (cl !== null && p.cliff !== cl) { (cl ? cliffRuns : runs).push(r); r = [P[i - 1]]; } cl = p.cliff; r.push(p); }); if (r.length) (cl ? cliffRuns : runs).push(r); }
  lap('shore');
  /** A strip along the run R: rows at offsets (metres out to sea, negative inland) with alphas; y from yf. */
  function strip(T, R, offs, alphas, yf, colf, uS = 20, vS = null, nf = null) { if (R.length < 2) return; const base = T.p.length / 3, W = offs.length;
    for (const p of R) offs.forEach((o, j) => { const x = p.x + p.nx * o, z = p.z + p.nz * o, c = colf(p, o, x, z), n = nf ? nf(x, z) : [0, 1, 0];
      T.p.push(x, yf(x, z, o), z); T.n.push(n[0], n[1], n[2]); T.c.push(c[0], c[1], c[2], alphas[j] * (c[3] ?? 1)); T.u.push(p.s / uS, vS ? (o - offs[0]) / vS : j / (W - 1)); });
    for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < W - 1; j++) { const a = base + i * W + j, b = a + W; T.i.push(a, a + 1, b, a + 1, b + 1, b); } }
  const gN = (x, z) => { const gx = (hAt(x + 1.5, z) - hAt(x - 1.5, z)) / 3, gz = (hAt(x, z + 1.5) - hAt(x, z - 1.5)) / 3, L = Math.hypot(gx, 1, gz); return [-gx / L, 1 / L, -gz / L]; };

  /* shallows: one sheet over the sea near the shore, turquoise over the sand, fading to deep blue as it deepens (a grid, so
     it never folds at the bends; it runs on under the beach, where the sand hides it) */
  const SH = batch(); { const DA = o.deepAlpha ?? .2, S = o.shallowStep || 4, x0 = BX.x0, z0 = BX.z0, nx = Math.ceil((BX.x1 - BX.x0) / S), nz = Math.ceil((BX.z1 - BX.z0) / S);
    const idx = new Int32Array((nx + 1) * (nz + 1)).fill(-1), dd = new Float32Array((nx + 1) * (nz + 1));
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) dd[j * (nx + 1) + i] = coastD(x0 + i * S, z0 + j * S);
    const vtx = (i, j) => { const k = j * (nx + 1) + i; if (idx[k] >= 0) return idx[k]; const x = x0 + i * S, z = z0 + j * S, d = dd[k], cn = cliffNear(x, z);
      // depth for colour: the sea floor, but deep right up to a cliff's foot and for a good way out from it
      const h = Math.min(hAt(x, z), -9 * smooth(8, 14, cn.H) * (1 - smooth(15, 60, cn.d))), sh = smooth(-7.5, -.3, h), pat = vn(x * .035, z * .035), weed = smooth(.62, .78, vn(x * .07 + 4, z * .07));
      let c = mix([.05, .27, .4], [.08, .45, .53], smooth(-8, -3.5, h)); c = mix(c, [.3, .74, .68], smooth(-2.6, -.2, h));
      c = mix(c.map(v => v * (.9 + .18 * pat)), [.12, .36, .3], weed * smooth(-5, -1.5, h) * .45);   // darker patches of weed and rock over the sand
      const a = Math.min(.8, DA + .6 * sh) * smooth(-80, -40, d) * smooth(0, 60 / S, Math.min(i, j, nx - i, nz - j));   // (and fading out before the sheet's edge)
      SH.p.push(x, .058, z); SH.n.push(0, 1, 0); SH.c.push(c[0], c[1], c[2], a); SH.u.push(x / 30, z / 30); return (idx[k] = SH.p.length / 3 - 1); };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * (nx + 1) + i, ds = [dd[k], dd[k + 1], dd[k + nx + 1], dd[k + nx + 2]];
      if (Math.max(...ds) < -80 || Math.min(...ds) > 3) continue; const a = vtx(i, j), b = vtx(i + 1, j), c = vtx(i, j + 1), d = vtx(i + 1, j + 1); SH.i.push(a, c, b, b, c, d); } }
  lap('shallows');

  /* sand: a fine overlay along the beaches (the ground's 4 m vertices are too coarse for a wet band): dry and pale above,
     a wrack line of weed and shells, a damp band, wet sand at the water's edge with a sheen, ripples parallel to the shore */
  const sandOK = (x, z) => { const k = kindAt(x, z); return (k === 0 || k === 1) && cliffHere(x, z) < 1 ? 1 : 0; };
  const SD = batch(), SO = [2.5, 1, 0, -1, -2, -3, -4, -5, -6, -7, -8.5, -10.5, -13, -16.5, -21], SA = SO.map(o => smooth(2.5, 1, o) * smooth(-21, -13, o));
  for (const R of runs) strip(SD, R, SO, SA, (x, z) => Math.max(hAt(x, z), -.4) + .05, (p, o, x, z) => {
    const d = coastD(x, z), nn = vn(x * .12, z * .12), DRY = [.95, .88, .72].map(v => v * (.96 + .08 * nn));
    let c = mix([.6, .52, .4], [.8, .71, .56], smooth(1.6, 3.2, d)); c = mix(c, DRY, smooth(3.6, 5.6, d));
    const wr = Math.max(0, 1 - Math.abs(d - 6.6 - 1.2 * (vn(p.s * .05, 3) - .5)) / .7) * smooth(.35, .6, vn(p.s * .3, 9));   // the wrack line
    c = mix(c, [.46, .39, .28], wr * .55);
    return [...c, sandOK(x, z)]; }, 8, 8, gN);
  const WS = batch(); for (const R of runs) strip(WS, R, [1.6, .6, -.4, -1.4, -2.4, -3.6], [0, .55, .5, .35, .15, 0], (x, z) => Math.max(hAt(x, z), -.4) + .065,
    (p, o, x, z) => [.42, .38, .3, sandOK(x, z)], 8, 8, gN);
  lap('sand');
  // surf (none against the town's quay wall: water stands still against a wall in a sheltered harbour; and the sheltered
  // stretches get only a faint swell line, falling off faster than the exposure itself)
  const SWL = M.SEAWALL, walled = p => SWL && p.x > SWL.x0 - 4 && p.x < SWL.x1 + 4 && p.z > SWL.z - 70 && p.z < SWL.z + 4 ? 0 : 1;
  const WV = batch(); for (const R of runs) strip(WV, R, [.6, 2.5, 6, 11, 16, 22], [.0, .9, 1, .8, .45, 0], () => .075, p => [1, 1, 1, (.03 + .97 * p.ex * p.ex) * walled(p)], 24, 24);
  const SW = batch(); for (const R of runs) strip(SW, R, [1.4, .3, -1, -2.4, -3.8], [.0, .95, .8, .45, 0], (x, z) => Math.max(hAt(x, z), 0) + .07, p => [1, 1, 1, (.2 + .8 * p.ex) * walled(p)], 14, 6);
  const CF = batch(); for (const run of cliffFoot) { const R = run.map(c => ({ x: c.x, z: c.z, nx: c.nx, nz: c.nz, s: c.s }));
    strip(CF, R, [-.4, .8, 2.4, 5, 9, 14], [1, 1, .85, .55, .22, 0], () => .09, () => [1, 1, 1, 1], 12, 8); }
  lap('surf');
  /* ---------- the river's water: clear green over the bed, deeper and darker down the middle, lighter at the edges ---------- */
  const RV = batch(); { const pts = []; const Pp = RIVER.pts; for (let i = 0; i < Pp.length - 1; i++) { const a = Pp[i], b = Pp[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(L / 3);
      for (let k = 0; k < n; k++) pts.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }); } pts.push(Pp[Pp.length - 1]);
    let s = 0; pts.forEach((p, i) => { const q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)], tx = q.x - o.x, tz = q.z - o.z, tl = Math.hypot(tx, tz) || 1; if (i) s += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      const r = riverAt(p.x, p.z), w = r.hw + 1.6, nx = -tz / tl, nz = tx / tl, base = RV.p.length / 3;
      for (const k of [-1, -.75, -.4, 0, .4, .75, 1]) { const x = p.x + nx * w * k, z = p.z + nz * w * k; RV.p.push(x, r.surf, z); RV.n.push(0, 1, 0);
        const e = Math.abs(k), c = mix([.15, .33, .31], [.42, .5, .4], smooth(.35, 1, e)); RV.c.push(c[0], c[1], c[2], .8 + .12 * (1 - e)); RV.u.push(s / 12, k * w / 12); }
      if (i) for (let j = 0; j < 6; j++) { const a = base - 7 + j, b = base + j; RV.i.push(a, b, a + 1, a + 1, b, b + 1); } }); }
  lap('river');
  const feet = cliffFoot.flat().filter(c => c.y1 > 4).map(c => ({ x: c.x, z: c.z, nx: c.nx, nz: c.nz }));
  return { RF, SH, SD, WS, WV, SW, CF, RV, caves: caveSpots, feet, ms };
}

/** The coast's meshes, from coastData's batches and coastPixels' pixels (worked out here unless o.prepared / o.pixels
 *  bring them). o.spray: false for none; o.frame: the node the coast hangs under (its spray is thrown in world space). */
export function buildCoast(scene, M, mats, o = {}) {
  const t0 = performance.now(), D = o.prepared || coastData(M, o), t1 = performance.now(), X = o.pixels || coastPixels(o), t2 = performance.now();
  const meshes = [], up = {}, mt = {}; let tq = performance.now(); const lap = k => { const t = performance.now(); mt[k] = Math.round(t - tq); tq = t; };
  /* the rock material: limestone beds with a normal map, so ledges and partings catch the low sun */
  const stoneT = ptex(scene, 'kCliffT', X.stone), stoneN = ptex(scene, 'kCliffN', X.stoneN);
  // the faces wear the ground's photo-scanned limestone three ways (kit/ground.ts rockSurface); the drawn beds stand in until it loads
  lap('stoneTex');
  const rockM = new B.StandardMaterial('kCliffM', scene); rockM.diffuseTexture = stoneT; rockM.bumpTexture = stoneN; rockM.bumpTexture.level = .8;
  rockSurface(rockM, { scale: 4.2, normal: .8 }).ready = () => { rockM.diffuseTexture = null; rockM.bumpTexture = null; };
  rockM.specularColor = new C3(.05, .05, .045); rockM.specularPower = 20; rockM.backFaceCulling = false;
  lap('rockMat');
  const cliffs = toMesh(D.RF, 'kCliffs', scene, rockM); if (cliffs) { cliffs.receiveShadows = true; meshes.push(cliffs); }
  lap('cliffMesh');
  const shallows = toMesh(D.SH, 'kShallows', scene); if (shallows) { const m = new B.StandardMaterial('kShallowM', scene); m.specularColor = new C3(.7, .66, .58); m.specularPower = 120; m.emissiveColor = new C3(.1, .14, .14);
    m.backFaceCulling = false; m.disableDepthWrite = true; shallows.material = m; shallows.hasVertexAlpha = true; shallows.alphaIndex = 1; meshes.push(shallows); }
  lap('shallowMesh');
  const sandT = ptex(scene, 'kSandT', X.sand);
  lap('sandTex');
  const sand = toMesh(D.SD, 'kSand', scene); if (sand) { const m = new B.StandardMaterial('kSandM', scene); m.diffuseTexture = sandT; m.specularColor = new C3(.04, .04, .035);
    m.backFaceCulling = false; m.zOffset = -2; sand.material = m; sand.hasVertexAlpha = true; sand.alphaIndex = -2; sand.receiveShadows = true; meshes.push(sand); }
  lap('sandMesh');
  const wet = toMesh(D.WS, 'kWetSand', scene); if (wet) { const m = new B.StandardMaterial('kWetM', scene); m.specularColor = new C3(.9, .85, .72); m.specularPower = 70;
    m.backFaceCulling = false; m.zOffset = -3; m.disableDepthWrite = true; wet.material = m; wet.hasVertexAlpha = true; wet.alphaIndex = -1; meshes.push(wet); }
  lap('wetMesh');
  const waveT = ptex(scene, 'kWaveT', X.wave);
  lap('waveTex');
  const waves = toMesh(D.WV, 'kWaves', scene); if (waves) { const m = new B.StandardMaterial('kWaveM', scene); m.diffuseTexture = waveT; m.useAlphaFromDiffuseTexture = true; m.emissiveColor = new C3(.65, .67, .67); m.specularColor = new C3(0, 0, 0);
    m.backFaceCulling = false; m.disableDepthWrite = true; waves.material = m; waves.hasVertexAlpha = true; waves.alphaIndex = 3; meshes.push(waves); }
  lap('waveMesh');
  const lace = ptex(scene, 'kLaceT', X.lace);
  const swash = toMesh(D.SW, 'kSwash', scene); if (swash) { const m = new B.StandardMaterial('kSwashM', scene); m.diffuseTexture = lace; m.useAlphaFromDiffuseTexture = true; m.emissiveColor = new C3(.6, .62, .62); m.specularColor = new C3(0, 0, 0);
    m.backFaceCulling = false; m.disableDepthWrite = true; m.zOffset = -4; swash.material = m; swash.hasVertexAlpha = true; swash.alphaIndex = 4; meshes.push(swash); }
  const surge = ptex(scene, 'kSurgeT', X.surge);
  const foam = toMesh(D.CF, 'kCliffFoam', scene); if (foam) { const m = new B.StandardMaterial('kFoamM', scene); m.diffuseTexture = surge; m.useAlphaFromDiffuseTexture = true; m.emissiveColor = new C3(.7, .72, .72); m.specularColor = new C3(0, 0, 0);
    m.backFaceCulling = false; m.disableDepthWrite = true; foam.material = m; foam.hasVertexAlpha = true; foam.alphaIndex = 3; meshes.push(foam); }
  // spray thrown up the cliffs as the swell hits (in world space: under o.frame, the cliffs' feet are carried through its matrix)
  let spray = null; const feet = D.feet;
  if (o.spray !== false && feet.length) { spray = new B.ParticleSystem('kSpray', 700, scene); const t = new B.Texture('./textures/smoke.png', scene, false, true); t.hasAlpha = true; spray.particleTexture = t;
    Object.assign(spray, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 0, endSpriteCellID: 7, spriteCellChangeSpeed: 0, spriteRandomStartCell: true,
      minLifeTime: 1.2, maxLifeTime: 2.6, minSize: 2, maxSize: 5, emitRate: 0, minEmitPower: 1, maxEmitPower: 1, gravity: new V3(0, -5, 0), blendMode: B.ParticleSystem.BLENDMODE_STANDARD });
    spray.addColorGradient(0, new B.Color4(1, 1, 1, .7)); spray.addColorGradient(1, new B.Color4(.95, .97, 1, 0)); spray.addSizeGradient(0, 1); spray.addSizeGradient(1, 2.8);
    spray.emitter = V3.Zero(); let cur = null; const F = o.frame;
    spray.startPositionFunction = (wm, pos) => { const c = cur || feet[0]; pos.set(c.x + c.nx * .8 + (Math.random() - .5) * 4, .3, c.z + c.nz * .8 + (Math.random() - .5) * 4); if (F) V3.TransformCoordinatesToRef(pos, F.getWorldMatrix(), pos); };
    spray.startDirectionFunction = (wm, dir) => { const c = cur || feet[0]; dir.set(c.nx * 1.5 + (Math.random() - .5) * 2, 5 + Math.random() * 8, c.nz * 1.5 + (Math.random() - .5) * 2); if (F) V3.TransformNormalToRef(dir, F.getWorldMatrix(), dir); };
    spray.start(); up.spray = { feet, set: c => { cur = c; } }; }
  lap('spray');
  const rip = ptex(scene, 'kRippleT', X.rip);
  const river = toMesh(D.RV, 'kRiver', scene); if (river) { const m = new B.StandardMaterial('kRiverM', scene); m.diffuseTexture = rip; m.specularColor = new C3(.75, .72, .65); m.specularPower = 80; m.backFaceCulling = false;
    m.emissiveColor = new C3(.04, .07, .07); river.material = m; river.hasVertexAlpha = true; river.receiveShadows = true; meshes.push(river); }
  lap('river'); const ms = { ...D.ms, ...mt, data: Math.round(t1 - t0), pixels: Math.round(t2 - t1), meshes: Math.round(performance.now() - t2) };

  let next = 0;
  function update(t) {
    waveT.vOffset = (t * .055) % 1; waveT.uOffset = Math.sin(t * .05) * .1;
    const ph = (t / 7.5) % 1, wash = Math.sin(ph * Math.PI * 2);
    lace.vOffset = -wash * .1 + t * .002; if (swash) swash.material.alpha = .6 + .4 * Math.max(0, Math.sin(ph * Math.PI * 2 + .6));
    surge.uOffset = t * .006; surge.vOffset = Math.sin(t * .9) * .05 - t * .01; if (foam) foam.material.alpha = .8 + .2 * Math.sin(t * 1.3);
    rip.uOffset = -t * .05;
    if (up.spray && t > next) { next = t + .3 + Math.random() * .9; up.spray.set(up.spray.feet[Math.floor(Math.random() * up.spray.feet.length)]); spray.manualEmitCount = 25 + Math.floor(Math.random() * 30); }
  }
  return { meshes, update, cliffs, caves: D.caves, ms, spray, tris: meshes.reduce((a, m) => a + (m.getTotalIndices() / 3), 0) };
}
