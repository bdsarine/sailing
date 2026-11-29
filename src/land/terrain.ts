// @ts-nocheck
// The landing beach: an analytic height field (so units, picking and the mesh all agree) and the patches of cover.
// x runs along the coast, z inland; the sea is at negative z. Heights in metres, water level y = 0.

/** The water's edge wanders a little along the coast. */
export const shore = x => 6 * Math.sin(x / 95) + 4 * Math.sin(x / 41 + 1.3);
export const BOUNDS = { x0: -330, x1: 330, z1: 470 };

const fract = v => v - Math.floor(v);
const hash = (x, z) => fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453);
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Smooth value noise in [0, 1]. */
export function vn(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Ground height at (x, z): a shelving beach, a band of dunes, then rolling scrubland rising inland. */
export function hAt(x, z) {
  const d = z - shore(x);
  let h = d * .05; if (h < -6) h = -6 + (h + 6) * .15;                              // beach, shelving under the sea
  h += smooth(48, 78, d) * (1 - smooth(112, 150, d)) * (2.4 + 1.8 * vn(x * .03, z * .03)); // dunes
  h += smooth(90, 210, d) * (vn(x * .011 + 3, z * .011) * 7 + (d - 90) * .012);      // the land behind
  h += smooth(8, 60, d) * .4 * vn(x * .09, z * .09);                                  // small bumps
  return h;
}
/** How far the sand runs down before men are in the water. */
export const dryZ = x => shore(x) + 4;

/** Scrub and rocks: men inside are harder to hit. `k` multiplies the chance of a hit. */
export const COVER = [
  { x: -150, z: 92, r: 22, kind: 'scrub' }, { x: -45, z: 108, r: 17, kind: 'scrub' }, { x: 75, z: 98, r: 24, kind: 'scrub' },
  { x: 185, z: 90, r: 19, kind: 'scrub' }, { x: -95, z: 232, r: 30, kind: 'scrub' }, { x: 120, z: 248, r: 28, kind: 'scrub' },
  { x: 15, z: 318, r: 34, kind: 'scrub' }, { x: -230, z: 160, r: 26, kind: 'scrub' },
  { x: -215, z: 40, r: 11, kind: 'rocks' }, { x: 235, z: 150, r: 13, kind: 'rocks' }, { x: 30, z: 175, r: 9, kind: 'rocks' },
].map(c => ({ ...c, k: c.kind === 'rocks' ? .4 : .55 }));
export function coverAt(x, z) { for (const c of COVER) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) return c; return null; }
