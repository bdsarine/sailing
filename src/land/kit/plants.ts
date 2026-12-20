// @ts-nocheck
// The raid map's vegetation, built in code: coconut palms with curved, ringed trunks and drooping folded fronds; broadleaf
// jungle trees whose crowns are loose masses of leaf cards (not solid blobs), tall emergents with flat umbrellas, airy
// compound-leaved trees; seagrape and undergrowth bushes; mangroves on arching prop roots; and ground cover (grass tufts,
// scrub, ferns, fallen fronds, small stones) near the camera only. Every plant samples one alpha-cut atlas
// (public/textures/land/nature_atlas.webp, drawn by tools/map/textures_nature.py), so they share a material; leaves are
// alpha-tested, not blended. Leaf normals bend out from the crown's centre so a crown shades as one soft volume.
// Cost control: each kind is two thin-instance meshes, the full plant near the camera (casting shadows) and a light one
// farther off (no shadows); update(cam) re-sorts the instances between them when the camera has moved. Ground cover is
// made cell by cell as the camera comes near and drawn within GC_R metres, shrinking away before it ends.
import { B, V3, C3 } from '../../game/core';
import { batch, toMesh } from './mesh';
import { addSway, setSwayEye } from './sway';

const AT = 1024;
const R = (x0, y0, x1, y1) => ({ u0: x0 / AT, u1: x1 / AT, v0: 1 - y1 / AT, v1: 1 - y0 / AT });   // texture rows run top-down
/** The atlas layout (pixels in the 1024 sheet); keep it in step with tools/map/textures_nature.py. */
export const ATLAS = {
  frond: R(16, 0, 1010, 160), frondOld: R(16, 160, 1010, 320),
  broad: R(4, 324, 252, 572), compound: R(260, 324, 508, 572), seagrape: R(516, 324, 764, 572), mangrove: R(772, 324, 1020, 572),
  grass: R(2, 578, 254, 832), scrub: R(258, 578, 510, 832), fallen: R(514, 580, 766, 830), fern: R(770, 578, 1022, 832),
  palmBark: R(2, 834, 510, 1022), bark: R(514, 834, 766, 1022), manBark: R(770, 834, 894, 1022), stone: R(898, 834, 1022, 1022) };

/* ---------- small vector helpers ---------- */
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function vtx(T, p, n, u, v, c) { T.p.push(p[0], p[1], p[2]); T.n.push(n[0], n[1], n[2]); T.u.push(u, v); T.c.push(c[0], c[1], c[2], 1); return T.p.length / 3 - 1; }
const shade = (k, cool = 0) => [k * (1 - cool * .1), k, k * (1 - cool * .04) * .96];

/** A leaf card: a quad centred on c, half-axes ax, ay, the atlas cell spread over it; normal per vertex from nf(p). */
function card(T, c, ax, ay, cell, nf, cf) {
  const P = [sub(sub(c, ax), ay), sub(add(c, ax), ay), add(add(c, ax), ay), add(sub(c, ax), ay)], UV = [[cell.u0, cell.v0], [cell.u1, cell.v0], [cell.u1, cell.v1], [cell.u0, cell.v1]];
  const k = P.map((p, i) => vtx(T, p, nf(p), UV[i][0], UV[i][1], cf(p))); T.i.push(k[0], k[1], k[2], k[0], k[2], k[3]); }
/** Two axes across a plane with normal n, turned phi about it. */
function axes(n, phi, sx, sy) { const t = Math.abs(n[1]) < .9 ? [0, 1, 0] : [1, 0, 0], a = nrm(cross(t, n)), b = cross(n, a), c = Math.cos(phi), s = Math.sin(phi);
  return [mul(add(mul(a, c), mul(b, s)), sx), mul(add(mul(a, -s), mul(b, c)), sy)]; }
/** A tube along pts with radii rad: sides faces round, bark from cell (height runs along the cell's u), mirrored every uLen m. */
function tube(T, pts, rad, sides, cell, uLen, cf) {
  let s = 0; const base = T.p.length / 3;
  pts.forEach((p, i) => { const q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)], t = nrm(sub(q, o)); if (i) s += Math.hypot(...sub(p, pts[i - 1]));
    const ref = Math.abs(t[1]) < .95 ? [0, 1, 0] : [1, 0, 0], a = nrm(cross(ref, t)), b = cross(t, a); let f = (s / uLen) % 2; if (f > 1) f = 2 - f;
    for (let k = 0; k <= sides; k++) { const ang = k / sides * Math.PI * 2, d = add(mul(a, Math.cos(ang)), mul(b, Math.sin(ang)));
      vtx(T, add(p, mul(d, rad[i])), d, lerp(cell.u0, cell.u1, f), lerp(cell.v0, cell.v1, k / sides), cf(i / (pts.length - 1), d)); } });
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < sides; k++) { const a = base + i * (sides + 1) + k, b = a + sides + 1; T.i.push(a, b, a + 1, a + 1, b, b + 1); } }
/** A coconut frond from base: out along yaw, rising at elev, sagging by droop (m at the tip); folded down along the rachis. */
function frond(T, base, yaw, elev, L, droop, hw, fold, cell, segs, centre, tint, across = 3) {
  const dh = [Math.cos(yaw), 0, Math.sin(yaw)], side = [-Math.sin(yaw), 0, Math.cos(yaw)], vc = (cell.v0 + cell.v1) / 2, start = T.p.length / 3;
  for (let k = 0; k <= segs; k++) { const t = k / segs, a = L * t;
    const p = add(base, add(mul(dh, a * Math.cos(elev)), [0, a * Math.sin(elev) - droop * t * t, 0]));
    const tg = nrm(add(mul(dh, L * Math.cos(elev)), [0, L * Math.sin(elev) - 2 * droop * t, 0])); let ns = nrm(cross(tg, side)); if (ns[1] < 0) ns = mul(ns, -1);
    const w = hw * Math.pow(Math.sin(Math.PI * (.1 + .86 * t)), .6), out = nrm(sub(p, centre)), n = nrm(add(mul(ns, .55), mul(out, .45)));
    const c = shade(lerp(.62, 1.04, Math.min(1, t * 1.6)), 1 - t).map((v, i) => v * tint[i]), u = lerp(cell.u0, cell.u1, t);
    const dn = mul(ns, -fold * w);
    if (across === 3) { vtx(T, add(add(p, mul(side, w)), dn), nrm(add(n, mul(side, .35))), u, cell.v1, c); vtx(T, p, n, u, vc, c); vtx(T, add(sub(p, mul(side, w)), dn), nrm(sub(n, mul(side, .35))), u, cell.v0, c); }
    else { vtx(T, add(p, mul(side, w)), n, u, cell.v1, c); vtx(T, sub(p, mul(side, w)), n, u, cell.v0, c); } }
  for (let k = 0; k < segs; k++) for (let j = 0; j < across - 1; j++) { const a = start + k * across + j, b = a + across; T.i.push(a, b, a + 1, a + 1, b, b + 1); } }
/** A small faceted stone (flat-shaded octahedron, jittered), on the stone texture. */
function stone(T, r) { const q = rng(77), P = [[1, 0, 0], [-1, 0, 0], [0, .55, 0], [0, -.4, 0], [0, 0, 1], [0, 0, -1]].map(p => p.map(v => v * (.8 + .4 * q())));
  const F = [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]], c = ATLAS.stone;
  for (const f of F) { const [a, b, d] = f.map(i => mul(P[i], r)), n = nrm(cross(sub(b, a), sub(d, a)));
    const k = [a, b, d].map(p => vtx(T, p, n, lerp(c.u0, c.u1, .5 + p[0] / r * .45), lerp(c.v0, c.v1, .5 + p[2] / r * .45), shade(.8 + .2 * n[1]))); T.i.push(k[0], k[2], k[1]); } }

/* ---------- the plants ---------- */
/** A coconut palm leaning toward +x: a curved trunk with leaf-scar rings, a crown of folded fronds, two dead fronds hanging. */
function palmGeo(o, low) {
  const T = batch(), q = rng(o.seed), H = o.H, sides = low ? 4 : 6, segs = low ? 3 : 8, pts = [], rad = [];
  for (let k = 0; k <= segs; k++) { const t = k / segs; pts.push([H * o.lean * (1.15 * t - .55 * t * t), H * t - .2, H * .025 * Math.sin(t * 3 + o.seed)]); rad.push(.16 + .07 * (1 - t) + .13 * Math.exp(-t * 22)); }
  tube(T, pts, rad, sides, ATLAS.palmBark, 4.5, (t, d) => shade(.8 + .25 * t + .12 * d[0], .5));
  const top = pts[pts.length - 1], crown = add(top, [0, .35, 0]), n = low ? 8 : o.fronds;
  for (let i = 0; i < n; i++) { const a = (i + .5) / n, yaw = i * 2.39996 + o.seed, el = lerp(1.05, -.42, a) + (q() - .5) * .22, L = o.L * (.78 + .3 * q()) * (a < .12 ? .7 : 1);
    frond(T, top, yaw, el, L, L * (.16 + .42 * a), .62 + .2 * q(), low ? 0 : .5, ATLAS.frond, low ? 2 : 5, crown, [1, 1, 1], low ? 2 : 3); }
  if (!low) { for (let i = 0; i < 2; i++) { const yaw = q() * 6.28, L = o.L * .75;   // dead fronds hanging against the trunk
      frond(T, add(top, [0, -.1, 0]), yaw, -1.25, L, L * .1, .5, .4, ATLAS.frondOld, 3, crown, [.86, .74, .6]); }
    for (let i = 0; i < 4; i++) { const S = batch(); stone(S, .13); const a = q() * 6.28, off = add(top, [Math.cos(a) * .22, -.15 - q() * .15, Math.sin(a) * .22]);   // coconuts
      for (let j = 0; j < S.p.length; j += 3) { S.p[j] += off[0]; S.p[j + 1] += off[1]; S.p[j + 2] += off[2]; }
      const b = T.p.length / 3; T.p.push(...S.p); T.n.push(...S.n); T.u.push(...S.u); const cc = q() < .5 ? [.5, .55, .25] : [.55, .42, .25]; for (let j = 0; j < S.c.length; j += 4) T.c.push(cc[0], cc[1], cc[2], 1); T.i.push(...S.i.map(v => v + b)); } }
  return T; }
/** A broadleaf tree: a trunk, branches out to a few clumps, each clump a loose ball of leaf cards. */
function treeGeo(o, low) {
  const T = batch(), q = rng(o.seed), H = o.H, cl = o.clumps;
  const lo = Math.min(...cl.map(c => c[1] - c[3])), hi = Math.max(...cl.map(c => c[1] + c[3])), mid = [0, (lo + hi) / 2, 0];
  const tp = [], tr = [], seg = low ? 1 : 3; for (let k = 0; k <= seg; k++) { const t = k / seg; tp.push([.3 * Math.sin(t * 2 + o.seed) * t, -.3 + (H + .3) * t, .25 * Math.cos(t * 1.7 + o.seed) * t]); tr.push(o.r0 * (1 - .45 * t) + o.r0 * .6 * Math.exp(-t * 14)); }
  tube(T, tp, tr, low ? 3 : 5, ATLAS.bark, 5, (t, d) => shade(.55 + .3 * t + .1 * d[0], .6));
  if (!low) for (const c of cl) { const s = tp[Math.max(1, seg - 1)], e = [c[0] * .7, c[1] - c[3] * .45, c[2] * .7]; tube(T, [s, [lerp(s[0], e[0], .5), lerp(s[1], e[1], .6), lerp(s[2], e[2], .5)], e], [o.r0 * .5, o.r0 * .35, o.r0 * .2], 4, ATLAS.bark, 4, (t, d) => shade(.5 + .2 * t, .6)); }
  for (const c of cl) { const nC = low ? Math.max(2, Math.round(o.cards * .4)) : o.cards;
    for (let i = 0; i < nC; i++) { const th = q() * 6.283, y = clamp(-.35 + q() * 1.35, -1, 1), rr = Math.sqrt(1 - y * y), dir = [rr * Math.cos(th), y * (o.flat || 1), rr * Math.sin(th)];
      const ctr = add([c[0], c[1], c[2]], mul(dir, c[3] * (low ? .35 : .55))), n = nrm(add(nrm(dir), [(q() - .5) * .7, (q() - .5) * .5 + .2, (q() - .5) * .7])), sz = c[3] * (low ? 1.35 : .95 + .35 * q());
      const [ax, ay] = axes(n, q() * 6.283, sz, sz);
      card(T, ctr, ax, ay, o.cell, p => nrm(add(mul(nrm(sub(p, mid)), .62), mul(nrm(dir), .38))),
        p => { const h = clamp((p[1] - lo) / (hi - lo || 1)), ins = clamp(Math.hypot(p[0] - c[0], p[2] - c[2]) / c[3]); return shade(.42 + .5 * h * (.75 + .25 * ins) + .08 * dir[1], 1 - h); }); } }
  return T; }
/** A mangrove: a short trunk standing on arching prop roots, a low dark crown. */
function mangroveGeo(o, low) {
  const T = batch(), q = rng(o.seed), cl = [[0, 3.2, 0, 1.6], [1.2, 2.8, .6, 1.3], [-1, 3, -.7, 1.3]];
  tube(T, [[0, .9, 0], [.1, 2.2, 0], [.2, 3, .1]], [.16, .13, .09], low ? 3 : 4, ATLAS.manBark, 3, (t, d) => shade(.6 + .3 * t, .4));
  if (!low) for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + q() * .5, R0 = 1.4 + q() * .6, e = [Math.cos(a) * R0, -.5, Math.sin(a) * R0], s = [Math.cos(a) * .1, 1.2 + q() * .4, Math.sin(a) * .1], m = [Math.cos(a) * R0 * .55, 1.5 + q() * .3, Math.sin(a) * R0 * .55];
    const P = [0, .33, .66, 1].map(t => add(add(mul(s, (1 - t) * (1 - t)), mul(m, 2 * t * (1 - t))), mul(e, t * t))); tube(T, P, [.07, .06, .055, .05], 3, ATLAS.manBark, 2, () => shade(.55, .3)); }
  const mid = [0, 3, 0];
  for (const c of cl) for (let i = 0; i < (low ? 3 : 6); i++) { const th = q() * 6.283, y = -.3 + q() * 1.3, rr = Math.sqrt(Math.max(0, 1 - y * y)), dir = [rr * Math.cos(th), y * .7, rr * Math.sin(th)];
    const ctr = add([c[0], c[1], c[2]], mul(dir, c[3] * .5)), n = nrm(add(dir, [0, .3, 0])), [ax, ay] = axes(n, q() * 6.283, c[3], c[3]);
    card(T, ctr, ax, ay, ATLAS.mangrove, p => nrm(add(mul(nrm(sub(p, mid)), .6), mul(nrm(dir), .4))), p => shade(.5 + .4 * clamp((p[1] - 1.8) / 2.6), .5)); }
  return T; }
/** A bush: cards round a low centre (seagrape sprawls wide and flat). */
function bushGeo(cell, n, r, flat, seed) {
  const T = batch(), q = rng(seed), mid = [0, r * .55 * flat, 0];
  for (let i = 0; i < n; i++) { const th = q() * 6.283, y = -.1 + q() * 1.1, rr = Math.sqrt(Math.max(0, 1 - y * y)), dir = [rr * Math.cos(th), y * flat, rr * Math.sin(th)];
    const ctr = add(mid, mul(dir, r * .5)), nn = nrm(add(dir, [0, .4, 0])), sz = r * (.75 + .3 * q()), [ax, ay] = axes(nn, q() * 6.283, sz, sz);
    card(T, ctr, ax, ay, cell, p => nrm(add(mul(nrm(sub(p, [0, -r * .3, 0])), .7), mul(nn, .3))), p => shade(.4 + .45 * clamp(p[1] / (r * 1.3 * flat)), .5)); }
  return T; }
/** Ground cover: k cards crossed about the vertical, standing on the ground (normals mostly up, to sit in with the ground). */
function tuftGeo(cell, w, h, k = 3, lean = .15) {
  const T = batch();
  for (let i = 0; i < k; i++) { const a = i / k * Math.PI + .3, d = [Math.cos(a), 0, Math.sin(a)], o = [-d[2], 0, d[0]], lean3 = mul(o, lean * h);
    const P = [mul(d, -w / 2), mul(d, w / 2), add(add(mul(d, w / 2), [0, h, 0]), lean3), add(add(mul(d, -w / 2), [0, h, 0]), lean3)].map(p => add(p, [0, -.04, 0]));
    const UV = [[cell.u0, cell.v0], [cell.u1, cell.v0], [cell.u1, cell.v1], [cell.u0, cell.v1]], C = [.55, .55, 1.02, 1.02];
    const v = P.map((p, j) => vtx(T, p, nrm(add([0, 1, 0], mul(o, .25 * (j < 2 ? 1 : .5)))), UV[j][0], UV[j][1], shade(C[j], 1 - C[j]))); T.i.push(v[0], v[1], v[2], v[0], v[2], v[3]); }
  return T; }
function fallenGeo() { const T = batch(), c = ATLAS.fallen, s = 1.3;   // a dry frond lying on the ground, arched a little
  const P = [[-s, .02, -s], [0, .1, -s], [s, .02, -s], [-s, .02, s], [0, .1, s], [s, .02, s]], U = [[c.u0, c.v0], [(c.u0 + c.u1) / 2, c.v0], [c.u1, c.v0], [c.u0, c.v1], [(c.u0 + c.u1) / 2, c.v1], [c.u1, c.v1]];
  const v = P.map((p, i) => vtx(T, p, [0, 1, 0], U[i][0], U[i][1], shade(.9))); T.i.push(v[0], v[3], v[1], v[1], v[3], v[4], v[1], v[4], v[2], v[2], v[4], v[5]); return T; }

/* ---------- materials ---------- */
function plantMat(scene, name, tex, sway, fade) { const m = new B.StandardMaterial(name, scene); m.diffuseTexture = tex; m.transparencyMode = B.Material.MATERIAL_ALPHATEST; m.useAlphaFromDiffuseTexture = true; m.alphaCutOff = .42;
  m.specularColor = new C3(.04, .045, .03); m.specularPower = 24; m.backFaceCulling = false; m.twoSidedLighting = false; m.emissiveColor = new C3(.03, .045, .02); addSway(m, { ...sway, fade }); return m; }

/**
 * buildPlants(scene, MAP, { clearOf, cam }) -> { meshes, casters, update(cam), stats() }.
 * clearOf(x, z, pad): false where nothing may grow (buildings, plaza, the cove's landing, bridges, the river).
 */
export function buildPlants(scene, M, opt) {
  const { hAt, coastD, kindAt, BOUNDS, cliffHere } = M, clearOf = opt.clearOf;
  const tex = new B.Texture('./textures/land/nature_atlas.webp', scene, false, true, B.Texture.TRILINEAR_SAMPLINGMODE); tex.hasAlpha = true; tex.anisotropicFilteringLevel = 4;
  const treeM = plantMat(scene, 'kPlantM', tex, { bend: .2, flutter: .011, freq: 5.5 }, null);
  const bushM = plantMat(scene, 'kBushM', tex, { bend: .05, flutter: .018, freq: 6, base: 1 }, null);
  const GC_R = 66, gcM = plantMat(scene, 'kCoverM', tex, { bend: .04, flutter: .02, freq: 7, base: .6 }, [GC_R * .72, GC_R]);
  const meshes = [], casters = [], kinds = [];
  /** A kind of plant: geometry near (and far, or null), a list of instance matrices and colours, near radius. */
  function kind(name, nearT, farT, mat, nearR = 150, shadow = true) { const near = toMesh(nearT, name, scene, mat), far = farT ? toMesh(farT, name + 'Far', scene, mat) : null;
    // WebGPU allows 16 fragment inputs: a plant that takes shadows (6 inputs over 3 cascades) gives up fog. The near plants
    // (and ground cover) are within 150 m, where the haze is under 2%; the far ones and the bushes keep fog and take no shadows.
    for (const m of [near, far]) if (m) { m.alwaysSelectAsActiveMesh = true; meshes.push(m); }
    near.receiveShadows = !!far || nearR < 0; near.applyFog = !near.receiveShadows; if (far) { far.receiveShadows = false; far.applyFog = true; }
    if (shadow) casters.push(near); const K = { name, near, far, nearR, mats: [], cols: [], pos: [] }; kinds.push(K); return K; }
  const put = (K, mtx, col) => { K.mats.push(mtx); K.cols.push(col); const m = mtx.m; K.pos.push(m[12], m[13], m[14]); };
  const T0 = performance.now();
  /* the kinds */
  const PALMS = [kind('kPalmTall', palmGeo({ seed: 3, H: 10, lean: .24, L: 4.6, fronds: 13 }), palmGeo({ seed: 3, H: 10, lean: .24, L: 4.6 }, true), treeM),
    kind('kPalmMid', palmGeo({ seed: 8, H: 7, lean: .12, L: 4.1, fronds: 12 }), palmGeo({ seed: 8, H: 7, lean: .12, L: 4.1 }, true), treeM)];
  const round = { seed: 11, H: 4.2, r0: .26, cell: ATLAS.broad, cards: 7, clumps: [[0, 6, 0, 2.3], [1.7, 5.1, .6, 1.9], [-1.4, 5.3, -.9, 1.9], [.3, 7.1, -.7, 1.6], [-.6, 5, 1.5, 1.7]] };
  const emergent = { seed: 13, H: 11, r0: .42, cell: ATLAS.broad, cards: 5, flat: .45, clumps: [[0, 12.6, 0, 2.6], [2.9, 12, .4, 2.2], [-2.6, 12.1, .9, 2.2], [.5, 12.2, -2.8, 2.2], [-.6, 11.8, 2.8, 2.1], [2, 11.6, 2.2, 1.9]] };
  const airy = { seed: 17, H: 5.5, r0: .2, cell: ATLAS.compound, cards: 6, clumps: [[0, 7.2, 0, 2], [1.8, 6.3, .9, 1.6], [-1.5, 6.6, -.6, 1.7], [.4, 6, -1.8, 1.5], [-.8, 8.2, .8, 1.4]] };
  const TREES = [kind('kTreeRound', treeGeo(round), treeGeo(round, true), treeM), kind('kTreeTall', treeGeo(emergent), treeGeo(emergent, true), treeM), kind('kTreeAiry', treeGeo(airy), treeGeo(airy, true), treeM)];
  const MANG = kind('kMangrove', mangroveGeo({ seed: 19 }), mangroveGeo({ seed: 19 }, true), treeM, 120, false);
  const BUSH = kind('kBush', bushGeo(ATLAS.broad, 7, 1, .8, 23), null, bushM, 0, false), GRAPE = kind('kSeagrape', bushGeo(ATLAS.seagrape, 9, 1.2, .55, 29), null, bushM, 0, false);
  /* where they grow */
  const q = rng(1234), x0 = BOUNDS.x0 - 120, xw = BOUNDS.x1 - BOUNDS.x0 + 240, z0 = BOUNDS.z0 - 120, zw = BOUNDS.z1 - BOUNDS.z0 + 240;
  const GREENS = [[.92, 1, .86], [1.05, 1.02, .8], [.82, .95, .9], [1.1, 1.05, .78], [.95, .92, .82], [.78, .9, .8]];
  const tint = (g = .14) => { const p = GREENS[Math.floor(q() * GREENS.length)], k = 1 - g + q() * 2 * g; return [p[0] * k, p[1] * k, p[2] * k, 1]; };
  const lean = (x, z, d) => { const gx = coastD(x + 3, z) - coastD(x - 3, z), gz = coastD(x, z + 3) - coastD(x, z - 3), gl = Math.hypot(gx, gz) || 1, w = (q() - .5) * 1.3, c = Math.cos(w), s = Math.sin(w);
    const lx = -gx / gl, lz = -gz / gl; return [lx * c - lz * s, lx * s + lz * c, Math.max(0, 1 - d / 40)]; };
  const at = (s, yaw, x, y, z, tiltAx = null, th = 0) => { let m = B.Matrix.Scaling(s, s, s).multiply(B.Matrix.RotationY(yaw)); if (tiltAx) m = m.multiply(B.Matrix.RotationAxis(tiltAx, th)); return m.multiply(B.Matrix.Translation(x, y, z)); };
  const edge = (x, z, k, d = 9) => [[d, 0], [-d, 0], [0, d], [0, -d]].some(([a, b]) => kindAt(x + a, z + b) !== k);
  const palms = []; let nTree = 0;
  for (let i = 0; i < 140000; i++) { const x = x0 + q() * xw, z = z0 + q() * zw, k = kindAt(x, z); if (k === 0 || k === 7) continue; const d = coastD(x, z);
    if ((k === 1 && d > 5 && q() < .42 || k === 2 && q() < .035 || k === 5 && q() < .012) && palms.length < 640 && clearOf(x, z, 4)) {
      const [lx, lz, near] = lean(x, z, d), K = PALMS[q() < (k === 1 ? .6 : .35) ? 0 : 1], s = .78 + q() * .42;
      // the trunk's own curve leans along +x: turn +x toward the water (a palm away from the shore leans any way)
      const yaw = near > 0 ? Math.atan2(-lz, lx) : q() * 6.283, th = near * (.05 + q() * .14);
      put(K, at(s, yaw, x, hAt(x, z) - .15, z, new V3(Math.sin(yaw), 0, Math.cos(yaw)), -th), tint(.1)); palms.push([x, z]); continue; }
    if (k === 3 && nTree < 6500 && (edge(x, z, 3) ? q() < .7 : q() < .26) && clearOf(x, z, 3)) { nTree++;
      const r = q(), K = r < .12 ? TREES[1] : r < .34 ? TREES[2] : TREES[0], s = (K === TREES[1] ? .9 : .95) + q() * .55; put(K, at(s, q() * 6.283, x, hAt(x, z) - .1, z), tint(.18)); continue; }
    if (k === 4 && MANG.mats.length < 420) { const s = .75 + q() * .55; put(MANG, at(s, q() * 6.283, x, Math.max(hAt(x, z), -.25), z), tint(.12)); continue; } }
  for (let i = 0; i < 40000 && BUSH.mats.length < 2800; i++) { const x = x0 + q() * xw, z = z0 + q() * zw, k = kindAt(x, z); if ((k !== 3 && !(k === 2 && q() < .07)) || !clearOf(x, z, 2)) continue;
    const s = .8 + q() * 1.1; put(BUSH, at(s, q() * 6.283, x, hAt(x, z) - .1, z), tint(.2)); }
  for (let i = 0; i < 60000 && GRAPE.mats.length < 800; i++) { const x = x0 + q() * xw, z = z0 + q() * zw, k = kindAt(x, z), d = coastD(x, z);   // seagrape at the back of the beaches
    if (!(k === 1 && d > 8.5 || k === 2 && d < 45 && q() < .3) || cliffHere(x, z) > 1 || !clearOf(x, z, 2.5)) continue; const s = .8 + q() * 1.2; put(GRAPE, at(s, q() * 6.283, x, hAt(x, z) - .1, z), tint(.12)); }
  /* instance buffers: every kind's full list in near (and far) buffers, re-sorted by distance in update() */
  for (const K of kinds) { const n = K.mats.length; K.M = new Float32Array(n * 16); K.C = new Float32Array(n * 4); K.mats.forEach((m, i) => { m.copyToArray(K.M, i * 16); K.C.set(K.cols[i], i * 4); });
    K.P = new Float32Array(K.pos); K.mats = K.cols = K.pos = null;
    K.nb = new Float32Array(Math.max(1, n) * 16); K.nc = new Float32Array(Math.max(1, n) * 4); K.near.thinInstanceSetBuffer('matrix', K.nb, 16, false); K.near.thinInstanceSetBuffer('color', K.nc, 4, false); K.near.thinInstanceCount = 0;
    if (K.far) { K.fb = new Float32Array(Math.max(1, n) * 16); K.fc = new Float32Array(Math.max(1, n) * 4); K.far.thinInstanceSetBuffer('matrix', K.fb, 16, false); K.far.thinInstanceSetBuffer('color', K.fc, 4, false); K.far.thinInstanceCount = 0; } }
  /* ground cover, made per 24 m cell as the camera comes near */
  const GC = [kind('kGrass', tuftGeo(ATLAS.grass, 1, .72, 3, .12), null, gcM, -1, false), kind('kScrub', tuftGeo(ATLAS.scrub, 1.3, 1.15, 3, .05), null, gcM, -1, false),
    kind('kFern', tuftGeo(ATLAS.fern, 1.1, .75, 3, .2), null, gcM, -1, false), kind('kFallen', fallenGeo(), null, gcM, -1, false), kind('kStone', (() => { const T = batch(); stone(T, 1); return T; })(), null, gcM, -1, false)];
  const GCAP = 14000; for (const K of GC) { K.ground = true; K.nb = new Float32Array(GCAP * 16); K.nc = new Float32Array(GCAP * 4); K.near.thinInstanceSetBuffer('matrix', K.nb, 16, false); K.near.thinInstanceSetBuffer('color', K.nc, 4, false); K.near.thinInstanceCount = 0; }
  const CS = 24, cells = new Map();
  const palmNear = (x, z) => palms.some(p => Math.abs(p[0] - x) < 5 && Math.abs(p[1] - z) < 5);
  function cell(ci, cj) { const key = ci * 8192 + cj; let c = cells.get(key); if (c) return c; c = GC.map(() => []); const r = rng(1 + ((ci * 73856093) ^ (cj * 19349663)) & 0x7fffffff || 1);
    for (let i = 0; i < CS * CS * .55; i++) { const x = (ci + r()) * CS, z = (cj + r()) * CS, k = kindAt(x, z), u = r();
      if (k === 0 || k === 5 || k === 6 || k === 7) continue; const d = coastD(x, z), h = hAt(x, z); if (h < .25) continue;
      let t = -1;
      if (k === 2) t = u < .5 ? 0 : u < .53 ? 1 : u < .55 ? 2 : u < .6 ? 4 : -1;
      else if (k === 3) t = u < .14 ? 2 : u < .2 ? 0 : u < .24 ? 1 : u < .255 ? 3 : u < .265 ? 4 : -1;
      else if (k === 8) t = u < .18 ? 4 : u < .3 ? 0 : -1;
      else if (k === 4) t = u < .06 ? 2 : -1;
      else if (k === 1) t = d > 9.5 && u < .1 ? 0 : d > 7 && u < .115 ? 4 : -1;
      if (k === 1 || k === 2) { if (palmNear(x, z) && r() < .05) t = 3; }
      if (t < 0 || cliffHere(x, z) > 1 || !clearOf(x, z, 1)) continue;
      const s = t === 4 ? .08 + Math.pow(r(), 2.5) * .35 : t === 3 ? .7 + r() * .4 : t === 0 ? .8 + r() * .7 : .65 + r() * .7, dry = clamp((d > 0 ? .25 : 0) + (k === 1 ? .5 : 0) + r() * .4 - (k === 3 ? .3 : 0));
      const col = t === 4 ? [.85 + r() * .2, .83 + r() * .2, .78 + r() * .2] : t === 3 ? [1, .95, .9] : [lerp(.9, 1.15, dry) * (.85 + r() * .25), lerp(1, 1.02, dry) * (.85 + r() * .25), lerp(.85, .7, dry) * (.85 + r() * .25)];
      c[t].push(x, h - (t === 4 ? s * .25 : 0), z, r() * 6.283, s, col[0], col[1], col[2]); }
    c = c.map(a => new Float32Array(a)); cells.set(key, c); return c; }
  let lastK = null, lastG = null, nGC = 0;
  function sortKinds(cx, cy, cz) {
    for (const K of kinds) { if (K.ground) continue; const n = K.P.length / 3, R2 = K.nearR * K.nearR, nb = K.nb, nc = K.nc, fb = K.fb, fc = K.fc; let a = 0, b = 0;
      for (let i = 0; i < n; i++) { const dx = K.P[i * 3] - cx, dy = K.P[i * 3 + 1] - cy, dz = K.P[i * 3 + 2] - cz;
        if (!K.far || dx * dx + dy * dy + dz * dz < R2) { nb.set(K.M.subarray(i * 16, i * 16 + 16), a * 16); nc.set(K.C.subarray(i * 4, i * 4 + 4), a * 4); a++; }
        else { fb.set(K.M.subarray(i * 16, i * 16 + 16), b * 16); fc.set(K.C.subarray(i * 4, i * 4 + 4), b * 4); b++; } }
      K.near.thinInstanceCount = a; K.near.thinInstanceBufferUpdated('matrix'); K.near.thinInstanceBufferUpdated('color'); K.near.setEnabled(a > 0);
      if (K.far) { K.far.thinInstanceCount = b; K.far.thinInstanceBufferUpdated('matrix'); K.far.thinInstanceBufferUpdated('color'); K.far.setEnabled(b > 0); } } }
  function gatherCover(cx, cy, cz) { const gy = hAt(cx, cz), R = GC_R; nGC = 0;
    const bufs = GC.map(K => [K.nb, K.nc]), cnt = GC.map(() => 0);
    if (cy - Math.max(gy, 0) < R) { const rh = Math.sqrt(Math.max(0, R * R - (cy - Math.max(gy, 0)) ** 2)) + 2;
      for (let ci = Math.floor((cx - rh) / CS); ci <= Math.floor((cx + rh) / CS); ci++) for (let cj = Math.floor((cz - rh) / CS); cj <= Math.floor((cz + rh) / CS); cj++) {
        const c = cell(ci, cj); c.forEach((A, t) => { const [mb, cb] = bufs[t];
          for (let i = 0; i < A.length; i += 8) { const dx = A[i] - cx, dy = A[i + 1] - cy, dz = A[i + 2] - cz; if (dx * dx + dy * dy + dz * dz > R * R || cnt[t] >= GCAP) continue;
            const s = A[i + 4], co = Math.cos(A[i + 3]) * s, si = Math.sin(A[i + 3]) * s, o = cnt[t] * 16;
            mb[o] = co; mb[o + 1] = 0; mb[o + 2] = -si; mb[o + 3] = 0; mb[o + 4] = 0; mb[o + 5] = s; mb[o + 6] = 0; mb[o + 7] = 0; mb[o + 8] = si; mb[o + 9] = 0; mb[o + 10] = co; mb[o + 11] = 0;
            mb[o + 12] = A[i]; mb[o + 13] = A[i + 1]; mb[o + 14] = A[i + 2]; mb[o + 15] = 1; cb[cnt[t] * 4] = A[i + 5]; cb[cnt[t] * 4 + 1] = A[i + 6]; cb[cnt[t] * 4 + 2] = A[i + 7]; cb[cnt[t] * 4 + 3] = 1; cnt[t]++; } }); } }
    GC.forEach((K, t) => { K.near.thinInstanceCount = cnt[t]; K.near.thinInstanceBufferUpdated('matrix'); K.near.thinInstanceBufferUpdated('color'); K.near.setEnabled(cnt[t] > 0); nGC += cnt[t]; }); }
  function update(cam) { const p = cam.globalPosition || cam.position; setSwayEye(p.x, p.y, p.z);
    if (!lastK || Math.hypot(p.x - lastK.x, p.y - lastK.y, p.z - lastK.z) > 18) { lastK = { x: p.x, y: p.y, z: p.z }; sortKinds(p.x, p.y, p.z); }
    if (!lastG || Math.hypot(p.x - lastG.x, p.y - lastG.y, p.z - lastG.z) > 5) { lastG = { x: p.x, y: p.y, z: p.z }; gatherCover(p.x, p.y, p.z); } }
  if (opt.cam) update(opt.cam);
  const stats = () => kinds.map(K => ({ name: K.name, n: K.P ? K.P.length / 3 : 0, near: K.near.thinInstanceCount, nearTris: K.near.getTotalIndices() / 3, far: K.far ? K.far.thinInstanceCount : 0, farTris: K.far ? K.far.getTotalIndices() / 3 : 0 }));
  console.log('plants built in', Math.round(performance.now() - T0), 'ms');
  return { meshes, casters, update, stats, cover: () => nGC };
}
