// @ts-nocheck
// A sea cliff's rock, as one sheet of triangles hung from the brink down into the water: its big shape from
// kit/cliffShape.ts (buttresses, gullies, benches, fans of fallen rock), then beds and joints, then its colours.
// Pure arrays, so a worker can build it.
import { n3 } from './noise';
import { faceOut, planAt } from './cliffShape';
import { brinkColor, brinkLook, CAP, capAt } from './brink';
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const vn = (x, z) => n3(x, z, .5), fract = v => v - Math.floor(v);

/** The small relief on a face, metres out (+) or in (-): beds that jut and step back, joints that split the rock into blocks. */
function relief(s, y, H) {
  const bed = 2.6, q = y / bed + .4 * vn(s * .015, 7) + .45 * vn(s * .09, y * .08), id = Math.floor(q), saw = fract(q);
  const hard = n3(id * .73, 3.1, 1);                                                      // each bed as hard or soft as it is
  let o = .9 * (hard - .5) + .45 * saw;
  const w = 3.2 + 3 * n3(id * .31, 9.7, 2), b = s / w + .8 * vn(id * 1.7, y * .12), bi = Math.floor(b), bf = fract(b);
  o += .9 * (n3(bi * .91, id * .57, 4) - .5) - .55 * (1 - smooth(0, .12, Math.min(bf, 1 - bf)));   // blocks between open joints
  o += .5 * (vn(s * .4, y * .3) - .5);
  return { o, saw, id, hard };
}

/** cols: [{ x, z, nx, nz (outward), y0, y1, s }] along the cliff c; caves: [{ s, w, h, floor, depth, out }]; M: the map (hAt).
 *  Appends to the batch T. Sets each column's foot: how far out the rock meets the water (for the surf and the boulders). */
export function cliffFace(T, c, cols, caves, M, o) {
  const NC = cols.length; if (NC < 2) return;
  const DY = .75 * (o.rs || 1), K = 72, prof = cols.map((q, ci) => { const H = q.y1, P = [], L = [0];
    for (let k = 0; k <= K; k++) { const y = q.y0 + (H - q.y0) * k / K, off = faceOut(c, q.s, y / H, H); P.push([off, y]); if (k) L.push(L[k - 1] + Math.hypot(off - P[k - 1][0], y - P[k - 1][1])); }
    return { P, L }; });
  const R = Math.max(4, Math.ceil(Math.max(...prof.map(p => p.L[K])) / DY)), base = T.p.length / 3, W = R + 1 + CAP;
  cols.forEach((q, ci) => { const { P, L } = prof[ci], H = q.y1, endK = Math.min(smooth(0, 4, ci), smooth(0, 4, NC - 1 - ci)); let k = 0, brink = P[K][0]; q.foot = faceOut(c, q.s, 0, H);
    const talus = planAt(c, q.s, 'talus'), gully = planAt(c, q.s, 'gully');
    for (let j = 0; j < W; j++) { let y, off, cap = j > R, R0 = { o: 0, saw: 1, id: 0, hard: .5 }, inCave = 0, rim = 0, x, z, top = null;
      if (!cap) { const l = L[K] * j / R; while (k < K - 1 && L[k + 1] < l) k++; const f = Math.min(1, (l - L[k]) / Math.max(1e-6, L[k + 1] - L[k])); off = P[k][0] + (P[k + 1][0] - P[k][0]) * f; y = P[k][1] + (P[k + 1][1] - P[k][1]) * f;
        R0 = relief(q.s, y, H); const edge = smooth(0, 2.5, H - y); off += R0.o * edge;
        if (y > -.6 && y < 1.6) off -= .9 * Math.sin(Math.PI * (y + .6) / 2.2) * (1 - talus);      // the wave-cut notch
        for (const cv of caves) { off += (cv.out || 0) * (1 - smooth(.7, 1.8, Math.abs((q.s - cv.s) / (cv.w / 2)))) * (1 - smooth(.55, .95, y / H)); }
        for (const cv of caves) { const ds = (q.s - cv.s) / (cv.w / 2); if (Math.abs(ds) > 1.5) continue; const ya = cv.floor + cv.h * Math.pow(Math.max(0, 1 - ds * ds), .4);
          if (Math.abs(ds) < 1 && y < ya && y > cv.floor - 3) { const kk = smooth(0, .3, 1 - Math.abs(ds)) * smooth(0, 1, ya - y); off -= cv.depth * kk; inCave = Math.max(inCave, kk * smooth(0, 2.5, ya - y) * (1 - Math.abs(ds) * .5)); }
          else if (y >= ya && y < ya + 2) { rim = Math.max(rim, (1 - (y - ya) / 2) * (1 - smooth(.9, 1.5, Math.abs(ds)))); off += .7 * rim; } }
        off -= (1 - endK) * 5; x = q.x + q.nx * off; z = q.z + q.nz * off; }
      else { top = capAt(M, c, q, j - R - 1, brink, H, endK); ({ x, y, z } = top); }
      T.p.push(x, y, z); T.u.push(q.s / 8, y / 8); T.n.push(0, 0, 0);
      const t2 = vn(q.s * .03 + 9, y * .05), t1 = R0.hard; let col = mix(o.pal[0], t1 > .55 ? o.pal[1] : o.pal[2], Math.min(1, Math.abs(t1 - .55) * 1.1 + t2 * .2));
      col = mix(col, [.52, .5, .46], smooth(.55, .85, vn(q.s * .22, y * .03)) * .35).map(v => v * (.88 + .22 * vn(q.s * .7, y * .6)));
      if (!cap) { col = mix(col, [.3, .28, .23], smooth(2.2, .2, y)); col = mix(col, o.pal[0].map(v => Math.min(1, v * 1.08)), rim * .5); }
      if (cap) col = brinkColor(top.L, col, top.b, x, z); else if (H - y < 16) { const b = (y - H) * .8; col = brinkColor(brinkLook(c, q.s, b, x, z), col, b, x, z); }   // turf and soil slumping over the edge
      if (inCave > 0) col = mix(mix(col, [.16, .15, .13], smooth(0, .25, inCave)), [.012, .012, .016], smooth(.15, .8, inCave));
      T.c.push(col[0], col[1], col[2], 1); } });
  for (let i = 0; i < NC - 1; i++) for (let j = 0; j < W - 1; j++) { const a = base + i * W + j, b = a + W; T.i.push(a, b, a + 1, a + 1, b, b + 1); }
}
