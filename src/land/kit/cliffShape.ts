// @ts-nocheck
// The shape of a sea cliff, as real ones wear: never one wall, but buttresses standing out into the sea between coves and
// gullies cut back into the land, benches where a hard bed holds, broken slopes, stretches that have come down, and fans
// of fallen rock here and there. Worked out once per cliff (terrain.ts CLIFFS, kit/island.ts CLIFFS) from its line and
// heights, every metre along it, and shared by everything that has to agree: the ground behind the face (terrain.ts,
// kit/island.ts), the rock itself (kit/cliffFace.ts), and the boulders and surf at its foot. Pure: a worker can use it.
//   cliffPlan(c) -> { n, foot, rim, top, gully, talus, calm, lean, step, tread, pillar, broken } (Float32Arrays, a sample a metre)
//   planAt(c, s, key) -> one of them, s metres along
//   faceOut(c, s, t, H) -> how far out to sea (+) or back inland (-) of the cliff's line of rock the face stands, t the
//     height up it (0 the waterline, 1 the brink), before the small relief (beds, joints) is added
// Distances are metres from the face line (CLIFF_SET inland of the shore): foot > 0 is out in the water, rim > 0 is back
// in the land. c.calm(s) (0..1, optional) holds the brink still where something stands on it (a fort).
import { n3 } from './noise';
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const vn = (x, z) => n3(x, z, .5);

/** The furthest the brink may lie behind the line (so callers know how far to look). */
export const RIM_MAX = 18;

/** The kinds of ground a cliff is made of: foot and rim in metres; top the brink's height against the cliff's (1 as it is);
 *  gully 0..1; talus the size of the fan of rubble; lean 0 sheer .. 1 a slope; step, tread: a bench's height up the face
 *  and the share of the way back it takes. */
export const FORMS = {
  prow:  { foot: 9,  rim: -1.5, top: 1.16, gully: 0,   talus: 0,   lean: 0,   step: .3,  tread: .3 },    // a buttress, sheer to the brink
  steps: { foot: 10, rim: 5,    top: .96,  gully: 0,   talus: 0,   lean: .1,  step: .34, tread: .62 },   // a hard bed holds: a broad bench over the sea
  shoulder: { foot: 10, rim: 3, top: 1.06, gully: 0, talus: 0, lean: 0,  step: .68, tread: .75 },   // a buttress that stops short of the brink
  wall:  { foot: 3,  rim: 1,    top: 1.03, gully: 0,   talus: 0,   lean: .05, step: .72, tread: .25 },   // plain sheer rock: the quiet between
  slope: { foot: 6,  rim: 13,   top: .9,   gully: .15, talus: .2,  lean: .9,  step: .5,  tread: .2 },    // rotten rock lying back
  cove:  { foot: -8, rim: 16,   top: .86,  gully: .35, talus: .3,  lean: .15, step: .25, tread: .2 },    // the sea has eaten in
  gully: { foot: -5, rim: 17.5, top: .5,   gully: 1,   talus: .25, lean: .75, step: .3,  tread: .3 },    // a ravine comes down to the water
  slump: { foot: 0,  rim: 14,   top: .55,  gully: .3,  talus: 1,   lean: .4,  step: .62, tread: .3 },    // a stretch come down: a scar, and the heap it left
  shelf: { foot: 8,  rim: 3,    top: 1,    gully: 0,   talus: 0,   lean: .35, step: .28, tread: .7 },    // a low platform of rock at the water, for low cliffs
};
const KEYS = Object.keys(FORMS.wall), NAMES = ['prow', 'steps', 'wall', 'slope', 'cove', 'gully', 'slump', 'shoulder'];

/** A cliff's own run of forms where the map doesn't give one (c.forms: [[metres along, kind, half-width, strength]]): never
 *  the same twice running, some long, some short, and none at even steps. */
function wander(c, r) { const F = []; let last = '', s = 12 + r() * 14;
  while (s < c.L - 10) { let k; do k = NAMES[Math.floor(Math.pow(r(), .9) * NAMES.length)]; while (k === last || (k === 'cove' && last === 'gully') || (k === 'gully' && last === 'cove')); last = k;
    const w = (k === 'gully' ? 5 : k === 'cove' ? 9 : k === 'prow' ? 7 : 11) * (.7 + r() * r() * 1.3); F.push([s + w, k, w, .6 + .4 * r()]); s += w * 2 + r() * r() * 26; }
  return F; }

export function cliffPlan(c) {
  if (c.plan) return c.plan;
  const n = Math.ceil(c.L) + 1, A = () => new Float32Array(n), P = { n, calm: A(), pillar: A(), broken: A() }; for (const k of KEYS) P[k] = A();
  let seed = Math.floor(Math.abs(c.line[0].x * 31 + c.line[0].z * 17)) % 100000 + 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647; r(); r();
  const F = (c.forms || wander(c, r)).map(([s, k, w, a = 1]) => ({ s, k, w, a, F: FORMS[k], e0: .25 + r() * r() * 1.1, e1: .25 + r() * r() * 1.1, j: r() * 90, tilt: (r() - .5) * 9 })); c.gullies = F.filter(f => f.k === 'gully').map(f => ({ s: f.s, w: f.w, d: f.a, skew: 0 }));
  // the way the line runs, to know its sharp bends: there the columns of rock would cross if they reached out or back too far
  const at = s => { let i = 0; s = Math.max(0, Math.min(c.L, s)); while (i < c.len.length - 2 && c.len[i + 1] < s) i++; const a = c.line[i], b = c.line[i + 1], t = (s - c.len[i]) / (c.len[i + 1] - c.len[i]); return [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t]; };
  // the rock is split into pillars by its joints, 4 to 14 m apart: each stands out its own way, broken off at its own height,
  // and leaves its own nick in the brink
  const J = []; for (let s = 0; s < c.L + 20;) { const w = 4 + r() * r() * 10; J.push({ s: s + w, out: r() < .3 ? 0 : 1 + 3 * r(), up: r() < .25 ? .95 : .3 + .6 * r(), nick: r() < .3 ? 1 + 2.4 * r() : -.6 * r(), top: (r() - .5) * .1 }); s += w; } let ji = 0;
  for (let i = 0; i < n; i++) { const s = Math.min(i, c.L), k = c.calm ? c.calm(s) : 0, tp = c.taper || 25, end = smooth(0, tp, s) * smooth(0, tp, c.L - s), nose = smooth(0, tp * .5, s) * smooth(0, tp * .5, c.L - s);
    // between the forms: plain rock that wanders
    const big = vn(s * .021 + 3.7, 1.3), q = { foot: 1 + 6 * smooth(.3, .8, big), rim: 1 + 6 * smooth(.35, .8, vn(s * .034 + 21, 7.7)), top: 1 - .14 * smooth(.45, .85, vn(s * .028 + 31, 2.2)), gully: 0, talus: 0,
      lean: .5 * smooth(.4, .75, vn(s * .025 + 40, 3)), step: .3 + .4 * vn(s * .017 + 2, 6), tread: .5 * smooth(.35, .65, vn(s * .037 + 5, 8)) };
    // each form in its place: flat in the middle, turned a little one way or the other, its two sides as sharp or as soft as they come
    for (const f of F) { const x = (s - f.s) / f.w + .35 * (vn(s * .16 + f.j, 5) - .5), e = x < 0 ? f.e0 : f.e1, w = f.a * (1 - smooth(1 - e * .5, 1 + e, Math.abs(x))); if (w > 0) { for (const m of KEYS) q[m] += (f.F[m] - q[m]) * w; q.foot += f.tilt * Math.max(-1, Math.min(1, x)) * w; } }
    // spurs and clefts of a few metres: creased, sharp outward here and sharp inward there
    const cr = 1 - Math.abs(2 * vn(s * .085 + 60, 2) - 1), cr2 = Math.abs(2 * vn(s * .13 + 80, 6) - 1); q.foot += 4.5 * (cr - .6) * (1 - q.gully * .7) + 1.6 * (cr2 - .4); q.rim += (3 * (vn(s * .11 + 33, 4) - .5) - 1.8 * (cr - .6)) * smooth(-1.5, 3, q.rim + 1.5); q.top += .1 * (vn(s * .07 + 12, 9) - .5) * 2;
    while (J[ji].s < s) ji++; const j = { ...J[ji] }; q.rim += j.nick * smooth(-2, 1, q.rim); q.top += j.top;
    // a sea cave has plain sheer rock round it
    for (const cv of c.caves || []) { const w = 1 - smooth(.55, 1.15, Math.abs(s - cv.at) / cv.w); q.foot += (2 - q.foot) * w; q.rim += (1.5 - q.rim) * w; q.lean *= 1 - w; q.tread *= 1 - w; q.gully *= 1 - w; q.talus *= 1 - w; j.out *= 1 - w; q.top += (1.05 - q.top) * w; }
    const a = at(s - 11), b = at(s), d = at(s + 11), turn = Math.abs(Math.atan2((b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]), (b[0] - a[0]) * (d[0] - b[0]) + (b[1] - a[1]) * (d[1] - b[1]))), lim = Math.max(4, .7 * 11 / Math.max(.05, turn));
    P.calm[i] = k; P.gully[i] = q.gully * (1 - k * .5); P.lean[i] = Math.max(0, Math.min(1, q.lean)); P.step[i] = q.step; P.tread[i] = q.tread;
    P.foot[i] = nose * Math.max(-lim, Math.min(12, lim, q.foot * (q.foot < 0 ? 1 - k : 1)));
    P.rim[i] = end * (1 - k) * Math.max(-2, Math.min(RIM_MAX, lim, q.rim));
    P.top[i] = 1 + (1 - k) * end * (Math.max(.42, Math.min(1.35, q.top)) - 1);
    P.talus[i] = end * Math.max(0, q.talus); P.pillar[i] = nose * j.out * (1 - .6 * q.lean) * (1 - .6 * q.gully); P.broken[i] = j.up; }
  // the brink turns no corner sharper than the ground's own grid can follow
  const M = 1.7; for (let i = 1; i < n; i++) P.rim[i] = Math.min(P.rim[i], P.rim[i - 1] + M); for (let i = n - 2; i >= 0; i--) P.rim[i] = Math.min(P.rim[i], P.rim[i + 1] + M);
  return (c.plan = P);
}
export function planAt(c, s, key) { const P = cliffPlan(c), f = Math.max(0, Math.min(P.n - 1.001, s)), i = Math.floor(f), A = P[key]; return A[i] + (A[i + 1] - A[i]) * (f - i); }

export function faceOut(c, s0, t, H) {
  // the forms don't rise straight up like a curtain's folds: they rake to one side or the other and wander on the way down
  const y = t * H, tt = Math.max(0, Math.min(1, t)), dn = (1 - tt) * Math.min(1, H / 14), s = Math.max(0, Math.min(c.L, s0 + dn * (11 * (vn(s0 * .023 + 90, 1) - .5) + 9 * (vn(s0 * .06 + 50, y * .1) - .5)) * smooth(0, 14, Math.min(s0, c.L - s0)) * caveFree(c, s0)));
  const R = planAt(c, s0, 'rim'), F = Math.max(3 - R, planAt(c, s, 'foot')), T = planAt(c, s, 'talus'), l = planAt(c, s, 'lean'), b = planAt(c, s, 'step'), w = planAt(c, s, 'tread');
  // sheer rock: up to a bench, back across it, up again, and lying back only toward the brink, where it is rotten
  const u0 = .55 + .35 * vn(s * .05 + 70, 3), up = Math.pow(Math.max(0, (tt - u0) / (1 - u0)), 1.3), b2 = b + .3 + .1 * vn(s * .06, 14), s2 = .3 * smooth(.45, .7, vn(s * .04 + 17, 5));
  const sheer = w * smooth(b - .04, b + .05, tt) + (1 - w) * (s2 * smooth(b2 - .035, b2 + .04, tt) + (1 - s2) * (.28 * tt + .72 * up));
  const k = sheer + (Math.pow(tt, .9) - sheer) * l; let o = t < 0 ? F - y * .35 : F - (F + R) * k;
  const bk = planAt(c, s, 'broken'); o += planAt(c, s, 'pillar') * (1 - smooth(bk - .03, Math.min(1, bk + .05), tt));
  // a slope is worn into ribs and chutes, deepest half way up
  const mid = Math.min(1, 4 * tt * (1 - tt)); if (l > .1 && mid > 0) o += l * mid * Math.min(4.5, H * .16) * (.55 - Math.abs(2 * vn(s * .12 + 44, y * .035) - 1) * 1.5 + .5 * (vn(s * .3, y * .09 + 3) - .5));
  // the fan of fallen rock at the foot: a 35 degree slope of rubble against the face
  const th = T * Math.min(11, H * .55) * (.5 + vn(s * .11, 2)), to = F + (th - y) * 1.35 + 2.4 * (vn(s * .26, y * .22 + 5) - .5); if (th > .8 && y < th && to > o) o = to;
  return o;
}
const caveFree = (c, s) => { let k = 1; for (const cv of c.caves || []) k = Math.min(k, smooth(.7, 1.6, Math.abs(s - cv.at) / cv.w)); return k; };
