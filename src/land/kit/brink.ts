// @ts-nocheck
// The look of a clifftop's edge: bare rock, a rind of soil, turf. Worked out once here and worn by both the rock's cap
// (kit/cliffFace.ts) and the ground behind it (kit/grid.ts splatAt), so no seam shows where one runs in under the other.
//   brinkLook(c, s, b, x, z) -> { rock, soil, grass (they add up to 1), pave }: c the cliff, s metres along it, b metres
//     back from the brink (negative: down the face); pave: how much of the rock is open, dissolved limestone pavement
// Pure: a worker can use it.
import { n3 } from './noise';
import { planAt } from './cliffShape';
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const vn = (x, z) => n3(x, z, .5);

/** Where turf comes to the edge and hangs over it, 0..1 along the cliff: here and there on the brink, and in every gully. */
export const turfAt = (c, s) => Math.max(smooth(.48, .76, vn(s * .071 + 40.3, 3.1) + .12 * (vn(s * .5, 6.6) - .5)), smooth(.15, .75, planAt(c, s, 'gully')));

export function brinkLook(c, s, b, x, z) {
  const g = planAt(c, s, 'gully'), calm = planAt(c, s, 'calm'), turf = turfAt(c, s);
  // the points stand out in the wind and spray and are bare for metres; the hollows keep their soil
  const open = smooth(.42, .72, vn(s * .036 + 11, 5.2)) * smooth(1.5, 6, planAt(c, s, 'foot') + 2) * (1 - g) * (1 - .75 * calm);
  const Pw = Math.max(0, 4.2 * vn(s * .11 + 3, 8.8) - .9 + 1.6 * (vn(s * .45, 1.2) - .5)) + 6.5 * open, Sw = .3 + 3 * vn(s * .09 + 27, 1.9);
  const hang = .4 + 7 * vn(s * .27 + 6, 2.4) * (.25 + 1.1 * vn(s * .8, 9.3)) + 9 * smooth(.4, .95, g) * vn(s * .45, 4.1);            // how far a tongue of turf slumps down the rock
  const e = b + 3.2 * (vn(x * .19, z * .19) - .5) * smooth(-3, 3, b) + 1.7 * (vn(x * .55 + 9, z * .55) - .5), g0 = (Pw + Sw) * (1 - turf) - hang * turf, r0 = Pw * (1 - turf) - (hang + .7) * turf;
  let grass = smooth(g0 - .45, g0 + .55, e), soil = smooth(r0 - .4, r0 + .5, e) * (1 - grass), rock = 1 - grass - soil;
  // pockets of soil and turf in the pavement, and the rock coming up through the turf further back
  const pk = smooth(.63, .74, vn(x * .42 + 3, z * .42 - 8)) * smooth(.6, 1.6, b) * rock * .85; rock -= pk; soil += pk * .6; grass += pk * .4;
  const up = smooth(.6, .72, vn(x * .15 - 6, z * .15 + 2)) * smooth(20, 6, b) * smooth(0, 2, b) * grass * (1 - .6 * calm) * (1 - g); grass -= up; rock += up * .75; soil += up * .25;
  return { rock, soil, grass, pave: open * smooth(Pw + 1, Pw - 1.5, e) };
}

/* ---------- the rock's cap: rows of the face's mesh carried on over the brink, down into the ground behind ---------- */
/** The cap's rows, metres back from the brink; the last one goes to ground. */
const ROWS = [.5, 1.3, 2.5, 4, 6, 8.4];
export const CAP = ROWS.length;
// the ground the cap comes down to: it climbs steeply for the first metres behind the face, so there the cap spans it
const under = (M, b, H, x, z, far) => { const h = M.hAt(x, z), hi = Math.max(H - 1.2, h); return h > H * .3 ? hi + (h - hi) * smooth(4.6 * far, 6.4 * far, b) : hi; };
/** How much further than usual the cap must reach to come down on firm ground (1: it lies where it should). */
export function reach(M, q, brink, H) { let d = 8; while (d < 18 && M.hAt(q.x + q.nx * (brink - d), q.z + q.nz * (brink - d)) < H - 1.6) d += .5; return d < 18 ? (d + (d > 8 ? 1 : 0)) / 8 : 1; }
/** The cap's height at (x, z), b metres back from a brink H high (M: the map's hAt). */
export function capY(M, c, s, b, H, x, z, L = brinkLook(c, s, b, x, z), far = 1) {
  const lo = under(M, b, H, x, z, far) + .12, dog = Math.abs(2 * vn(x * .83 + 5, z * .83) - 1), calm = planAt(c, s, 'calm');
  return H + (lo - H) * smooth(0, 3.4, b) + (L.rock * (.12 + .75 * L.pave) * (1 - dog) * (1 - .6 * calm) * 1.1 + L.grass * .16) * smooth(8 * far, 5 * far, b); }
/** Cap vertex j (0..CAP-1) of a column q (kit/cliffFace.ts cols) whose brink stands at `brink` off the line; out: { x, y, z, b, L }. */
export function capAt(M, c, q, j, brink, H, endK) {
  const far = reach(M, q, brink, H);
  const b = ROWS[j] * far * (.8 + .4 * vn(q.s * .27 + 1, j * 1.7)), off = brink - b - (1 - endK) * 5, x = q.x + q.nx * off, z = q.z + q.nz * off, L = brinkLook(c, q.s, b, x, z);
  return { x, z, b, L, y: j < CAP - 1 ? capY(M, c, q.s, b, H, x, z, L, far) : under(M, b, H, x, z, far) - .45 }; }

// The cap's colours: each ground layer's own mean colour as the ground's shader leaves it, over what the rock's shader
// (kit/ground.ts rockSurface) makes of a vertex colour, so that the two materials meet in the same tone.
const ROCK = [.63, .6, .53], SOIL = [.56, .425, .32], TURF = [.41, .435, .24], DRY = [.5, .46, .27];
/** The colour of the cap or of the face's top: face, the face's own colour there; b metres back (negative: down it). */
export function brinkColor(L, face, b, x, z) {
  const n = vn(x * .5 + 2, z * .5), k = smooth(-.5, 5, b), rock = ROCK.map((v, i) => (face[i] + (v - face[i]) * k) * (b > 0 ? 1.08 - .3 * vn(x * .83 + 5, z * .83) * L.pave + .1 * L.pave : 1));
  const dry = smooth(.4, .7, vn(x * .09 + 4, z * .09)), g = TURF.map((v, i) => (v + (DRY[i] - v) * dry) * (.84 + .3 * n));
  return rock.map((v, i) => v * L.rock + SOIL[i] * (.85 + .28 * n) * L.soil + g[i] * L.grass); }
