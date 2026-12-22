// @ts-nocheck
// The shape of a sea cliff, as real ones wear: never one wall, but buttresses standing out into the sea between gullies
// cut back into the land, benches where a hard bed holds, broken upper slopes, and fans of fallen rock at the gullies'
// mouths. Worked out once per cliff (terrain.ts CLIFFS, kit/island.ts CLIFFS) from its line and heights, every metre
// along it, and shared by everything that has to agree: the ground behind the face (terrain.ts, kit/island.ts), the
// rock itself (kit/coastData.ts rockFace), and the boulders and surf at its foot. Pure: a worker can use it.
//   cliffPlan(c) -> { n, foot, rim, top, gully, talus, calm } (Float32Arrays, a sample a metre)
//   planAt(c, s, key) -> one of them, s metres along
//   faceOut(c, s, t, H) -> how far out to sea (+) or back inland (-) of the cliff's line of rock the face stands, t the
//     height up it (0 the waterline, 1 the brink), before the small relief (beds, joints) is added
// Distances are metres from the face line (CLIFF_SET inland of the shore): foot > 0 is out in the water, rim > 0 is back
// in the land. c.calm(s) (0..1, optional) holds the brink still where something stands on it (a fort).
import { n3 } from './noise';
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const vn = (x, z) => n3(x, z, .5);

/** The furthest the brink may lie behind the line (so callers know how far to look). */
export const RIM_MAX = 13;

export function cliffPlan(c) {
  if (c.plan) return c.plan;
  const n = Math.ceil(c.L) + 1, A = () => new Float32Array(n), foot = A(), rim = A(), top = A(), gully = A(), talus = A(), calm = A();
  let seed = Math.floor(Math.abs(c.line[0].x * 31 + c.line[0].z * 17)) % 100000 + 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647; r(); r();
  // the gullies: where rain and the sea have found a weak joint and cut the cliff back
  const G = []; for (let s = 14 + r() * 16; s < c.L - 12; s += 24 + r() * 34) G.push({ s, w: 5 + r() * 8, d: .45 + r() * .55, skew: (r() - .5) * .8 });
  for (const cv of c.caves || []) for (const g of G) if (Math.abs(g.s - cv.at) < cv.w + g.w) g.d *= .25;   // (a cave has its own headland)
  c.gullies = G;
  for (let i = 0; i < n; i++) { const s = i, k = c.calm ? c.calm(s) : 0, end = smooth(0, c.taper || 25, s) * smooth(0, c.taper || 25, c.L - s);
    let g = 0; for (const q of G) { const x = (s - q.s) / (q.w * (s < q.s ? 1 + q.skew : 1 - q.skew)), v = q.d * Math.exp(-x * x * 1.6); if (v > g) g = v; }
    const big = vn(s * .021 + 3.7, 1.3), mid = vn(s * .061 + 9.1, 4.4);
    gully[i] = g; calm[i] = k;
    foot[i] = end * ((2 + 7 * smooth(.3, .8, big) + 3.4 * (mid - .4)) * (1 - .85 * g));
    rim[i] = Math.min(RIM_MAX, end * (1 - k) * (1 + 5.5 * smooth(.35, .8, vn(s * .034 + 21, 7.7)) + 1.8 * mid + 7 * g));
    top[i] = 1 - (1 - k) * (.42 * g + .22 * smooth(.45, .85, vn(s * .028 + 31, 2.2)) * end);
    talus[i] = end * Math.max(g * .9, .55 * smooth(.55, .8, vn(s * .043 + 14, 9.9))); }
  return (c.plan = { n, foot, rim, top, gully, talus, calm });
}
export function planAt(c, s, key) { const P = cliffPlan(c), f = Math.max(0, Math.min(P.n - 1.001, s)), i = Math.floor(f), A = P[key]; return A[i] + (A[i + 1] - A[i]) * (f - i); }

export function faceOut(c, s, t, H) {
  const F = planAt(c, s, 'foot'), R = planAt(c, s, 'rim'), g = planAt(c, s, 'gully'), T = planAt(c, s, 'talus'), y = t * H;
  // benches: the face goes back in steps, two or three beds deep, their heights wandering along the cliff and each bench
  // running out in places
  const w1 = .34 + .16 * (vn(s * .017 + 2, 6) - .5) * 2, w2 = .68 + .14 * (vn(s * .021 + 8, 3) - .5) * 2, b1 = smooth(.35, .65, vn(s * .037 + 5, 8)), b2 = smooth(.3, .6, vn(s * .031 + 17, 5));
  const lean = t, step = .5 * smooth(w1 - .045, w1 + .045, t) * b1 + .5 * t * (1 - b1) + .5 * (smooth(w2 - .05, w2 + .05, t) * b2 + t * (1 - b2));
  // toward the top the rock is rotten and lies back; more so in a gully, which is a slope from top to bottom
  let k = .3 * lean + .5 * step + .2 * t * t; k += (Math.pow(Math.max(0, t), .8) - k) * g * .8;
  let o = F - (F + R) * Math.max(0, Math.min(1, k));
  if (t < 0) o = F - t * H * .35;
  // the fan of fallen rock at the foot: a 35 degree slope of rubble against the face
  const th = T * Math.min(9, H * .42) * (.75 + .5 * vn(s * .13, 2)), to = F + (th - y) * 1.35; if (th > .8 && y < th && to > o) o = to;
  return o;
}
