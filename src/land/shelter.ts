// @ts-nocheck
// How much of the open sea there is at a place off San José, on the raid's map: the swell stands outside the headlands,
// dies away as you pass between them, and the cove inside lies flat. The battle and the raid both read it from here (world.ts
// shelterSea, view.ts), so the water is the same water in both.
import { coastD, hAt, BOUNDS } from './terrain';

const smooth = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
/** The harbour's mouth, headland to headland, and the box the cove lies in. */
const MOUTH = { x0: -190, x1: 107, z: -515 }, COVE = { x0: -250, x1: 310 };
/** 0 out at sea, 1 in the cove: from 150 m outside the mouth to 70 m inside it. */
export function cove(x, z) {
  if (z > MOUTH.z) return x > COVE.x0 && x < COVE.x1 && z < 60 ? .42 + .58 * smooth(0, 70, z - MOUTH.z) : 0;
  const dx = Math.max(0, MOUTH.x0 - x, x - MOUTH.x1), d = Math.hypot(dx * 1.6, MOUTH.z - z); return .42 * (1 - smooth(0, 150, d)); }
/** The map's rectangle, and how many readings along each side of it. */
export const SHORE = { x0: BOUNDS.x0 - 360, z0: BOUNDS.z0 - 360, w: BOUNDS.x1 - BOUNDS.x0 + 720, h: BOUNDS.z1 - BOUNDS.z0 + 720, n: 160 };
let px = null;
/** r: how high the swell stands (none until it is clear of the shallows' sheet, which fades out 40 to 80 m off, or it breaks through it in
 *  hard-edged patches); g: how much of its ripple shows, right up to the beach; b: how much the water is the cove's. */
export function shoreMap() {
  if (px) return px; const N = SHORE.n, fan = [0, .785, 1.571, 2.356, 3.142, 3.927, 4.712, 5.498]; px = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = SHORE.x0 + (i + .5) / N * SHORE.w, z = SHORE.z0 + (j + .5) / N * SHORE.h, d = coastD(x, z), c = cove(x, z); let k = 0;
    if (d < 0) { let sum = 0; if (c < .99) for (const a of fan) { const dx = Math.cos(a), dz = Math.sin(a); let f = 8;
        while (f < 700) { const qx = x + dx * f, qz = z + dz * f, qd = coastD(qx, qz); if (qd >= 0 || (qd < -30 && hAt(qx, qz) > -1.8)) break; f += 16; } sum += f; }
      k = .18 + .82 * smooth(.25, .85, sum / fan.length / 700); }
    // (at the map's own edge it is the open sea, whatever is near: beyond it there is nothing else to read)
    const edge = smooth(0, 90, Math.min(x - SHORE.x0, z - SHORE.z0)); k = 1 + (k - 1) * edge; const o = (j * N + i) * 4;
    px[o] = Math.round((k * smooth(55, 130, -d) * edge + (1 - edge)) * (1 - .97 * c) * 255); px[o + 1] = Math.round((k * smooth(2, 55, -d) * edge + (1 - edge)) * (1 - .55 * c) * 255); px[o + 2] = Math.round(c * smooth(-6, 10, -d) * 255); px[o + 3] = 255; }
  return px; }
/** How much of the swell stands at (x, z). */
export function swellAt(x, z) { const N = SHORE.n, p = shoreMap(), u = Math.max(0, Math.min(N - 1.001, (x - SHORE.x0) / SHORE.w * N - .5)), v = Math.max(0, Math.min(N - 1.001, (z - SHORE.z0) / SHORE.h * N - .5)), i = u | 0, j = v | 0, f = u - i, g = v - j, at = (a, b) => p[(b * N + a) * 4];
  return ((at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g) / 255; }
