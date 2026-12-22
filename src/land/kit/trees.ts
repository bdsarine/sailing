// @ts-nocheck
// The raid map's plants, built in code from photographed foliage (tools/map/foliage_atlas.py -> foliage.webp):
// broadleaf trees as bark tubes carrying clusters of alpha-cut leaf-spray cards, coconut palms with curved trunks and
// arching V-folded fronds, undergrowth fans, leafy bushes, mangrove on prop roots, grass tufts.
// The leaf cards' normals are bent out from the crown's middle, so a crown shades as one round mass (lit on top and on
// the sun side, dark below and inside) rather than as a heap of flat cards. Every plant comes in up to three levels:
// [near, middle, far], each split into bark and leaf meshes that share one list of copies (view.ts lodSet).
import { B } from '../../game/core';
import { addSway } from './sway';

const V3 = B.Vector3, C3 = B.Color3;
// atlas regions in pixels: [x, y, w, h] of the 2048 atlas
const REG = { A: [0, 0, 1024, 1024], B: [1024, 0, 1024, 1024], C: [0, 1024, 2048, 512], D: [0, 1536, 1024, 512], E: [1024, 1536, 1024, 256], F: [1024, 1792, 1024, 256] };
const uvOf = (r, s, t) => { const R = REG[r]; return [(R[0] + s * R[2]) / 2048, 1 - (R[1] + t * R[3]) / 2048]; };

/** A growing mesh: positions, normals, uvs, colours (one shade per vertex), triangles. */
class G {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  v(p, n, uv, ao, warm = 0) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(uv[0], uv[1]); this.c.push(ao * (1 + warm), ao * (1 + warm * .4), ao * (1 - warm * .5), 1); return this.p.length / 3 - 1; }
  t(a, b, c) { this.i.push(a, b, c); }
  q(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  mesh(name, scene, mat) { if (!this.i.length) return null; const m = new B.Mesh(name, scene), vd = new B.VertexData();
    vd.positions = this.p; vd.normals = this.n; vd.uvs = this.u; vd.colors = this.c; vd.indices = this.i; vd.applyToMesh(m);
    m.material = mat; m.isPickable = false; m.setEnabled(false); return m; }
}

/** A tube along pts with radii rs, `sides` round; bark UVs in metres (u round, v up); ao(t) shades along it. */
function tube(g, pts, rs, sides, ao, uScale = 1, vScale = .9) {
  let along = 0, prevN = null; const rings = [];
  for (let j = 0; j < pts.length; j++) {
    const P = pts[j], T = (j < pts.length - 1 ? pts[j + 1].subtract(P) : P.subtract(pts[j - 1])).normalize();
    // a frame carried along the tube (no twisting)
    let N = prevN ? prevN.subtract(T.scale(V3.Dot(prevN, T))) : V3.Cross(T, Math.abs(T.y) < .9 ? V3.Up() : V3.Right());
    N.normalize(); prevN = N; const Bn = V3.Cross(T, N).normalize();
    if (j) along += V3.Distance(P, pts[j - 1]);
    const ring = []; const circ = 2 * Math.PI * rs[j];
    for (let s = 0; s <= sides; s++) { const a = s / sides * Math.PI * 2, d = N.scale(Math.cos(a)).add(Bn.scale(Math.sin(a)));
      ring.push(g.v(P.add(d.scale(rs[j])), d, [s / sides * Math.max(1, Math.round(circ * uScale)), along * vScale], ao(j / (pts.length - 1)))); }
    rings.push(ring); }
  for (let j = 0; j < rings.length - 1; j++) for (let s = 0; s < sides; s++) g.q(rings[j][s], rings[j + 1][s], rings[j + 1][s + 1], rings[j][s + 1]);
}

/** A leaf card: centre c, facing n, its stalk end toward -up; w x h metres, from atlas region r; normals bent out from bc. */
function card(g, c, n, up, w, h, r, bc, bend, shade, warm = 0) {
  n = n.normalize(); let u = up.subtract(n.scale(V3.Dot(up, n))); if (u.lengthSquared() < 1e-4) u = Math.abs(n.y) < .9 ? V3.Up() : V3.Right(), u = u.subtract(n.scale(V3.Dot(u, n)));
  u.normalize(); const rt = V3.Cross(u, n).normalize(); const ids = [];
  for (const [s, t] of [[0, 1], [1, 1], [1, 0], [0, 0]]) { const p = c.add(rt.scale((s - .5) * w)).add(u.scale((.5 - t) * h));
    const o = p.subtract(bc); const ol = o.length() || 1; const nn = o.scale(1 / ol).scale(bend).add(n.scale(1 - bend)).normalize();
    ids.push(g.v(p, nn, uvOf(r, s, t), shade(p), warm)); }
  g.q(ids[0], ids[1], ids[2], ids[3]);
}

function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const sph = (r) => { const z = r() * 2 - 1, a = r() * 6.283, k = Math.sqrt(1 - z * z); return new V3(Math.cos(a) * k, z, Math.sin(a) * k); };

/* ---------- broadleaf trees ----------
   S: H height, R crown radius, Ry its half-height, cy crown centre height, tr trunk radius, fork height (0..1 of cy),
   nc clusters, cr cluster radius, limbs, flat (crown flattened on top: the silk-cotton's umbrella) */
export const BROAD = [
  { name: 'round', H: 8, R: 3.4, Ry: 2.4, cy: 5.4, tr: .26, fork: .42, nc: 11, cr: 1.5, limbs: 4 },        // mango, sea grape
  { name: 'spread', H: 9.5, R: 5, Ry: 2.2, cy: 6.8, tr: .34, fork: .4, nc: 14, cr: 1.7, limbs: 5 },        // tamarind, mahogany
  { name: 'emergent', H: 17, R: 6.5, Ry: 1.8, cy: 15, tr: .5, fork: .72, nc: 15, cr: 1.8, limbs: 5, flat: 1 }, // silk-cotton
  { name: 'small', H: 4.6, R: 2.1, Ry: 1.6, cy: 3.1, tr: .14, fork: .4, nc: 7, cr: 1.15, limbs: 3 },       // citrus, guava
];
function broadleaf(S, lod, seed, crown = 1) {   // crown: the far level's clusters scaled by this (fewer, bigger cards)
  const r = rng(seed), bark = new G(), leaf = new G(), NC = lod === 2 && crown !== 1 ? Math.max(4, Math.round(S.nc * crown)) : S.nc, cgrow = lod === 2 ? Math.pow(crown, -.35) : 1;
  const C = new V3((r() - .5) * .6, S.cy, (r() - .5) * .6), F = new V3(C.x * .5, S.cy * S.fork, C.z * .5);
  // the clusters: round the crown's shell, more on top, one at the crown's head
  const cl = []; for (let i = 0; i < NC; i++) { const az = i / NC * 6.283 + r() * .6, el = -.35 + r() * 1.35 - (S.flat ? .25 : 0), k = .6 + r() * .4;
    cl.push(new V3(C.x + Math.cos(az) * Math.cos(el) * S.R * k, C.y + Math.sin(el) * S.Ry * k, C.z + Math.sin(az) * Math.cos(el) * S.R * k)); }
  cl.push(new V3(C.x + (r() - .5), C.y + S.Ry * .75, C.z + (r() - .5)));
  // trunk: a slight bend; flared at the foot
  const sides = [7, 5, 4][lod], tSeg = [5, 3, 2][lod], tp = [], trs = [];
  for (let j = 0; j <= tSeg; j++) { const t = j / tSeg; tp.push(new V3(F.x * t + Math.sin(t * 3 + seed) * .12 * t, F.y * t, F.z * t + Math.cos(t * 2.3 + seed) * .12 * t));
    trs.push(S.tr * (1 - .3 * t) * (1 + (S.flat ? 1.1 : .45) * Math.pow(1 - Math.min(1, t * 4), 2))); }
  tube(bark, tp, trs, sides, t => .55 + .4 * t);
  // limbs out to the clusters (by bearing), and twigs from each limb to its clusters
  const L = S.limbs, limbEnd = [];
  for (let k = 0; k < L; k++) { const mine = cl.filter((p, i) => i % L === k); const m = mine.reduce((a, p) => a.add(p), V3.Zero()).scale(1 / mine.length);
    const E = F.add(m.subtract(F).scale(.72)); limbEnd.push({ E, mine });
    if (lod < 2) { const mid = F.add(E.subtract(F).scale(.5)).add(new V3(0, .4, 0));
      tube(bark, lod ? [F, E] : [F, mid, E], lod ? [S.tr * .55, S.tr * .25] : [S.tr * .6, S.tr * .42, S.tr * .25], lod ? 3 : 5, t => .6 + .3 * t); }
    if (lod === 0) for (const p of mine) tube(bark, [E, E.add(p.subtract(E).scale(.85))], [S.tr * .22, S.tr * .1], 3, () => .8); }
  // leaf cards
  const bc = C.subtract(new V3(0, S.Ry * .5, 0)), y0 = C.y - S.Ry * 1.2, y1 = C.y + S.Ry * 1.1;
  const shade = p => { const t = Math.max(0, Math.min(1, (p.y - y0) / (y1 - y0))), o = Math.min(1, V3.Distance(new V3(p.x, C.y, p.z), new V3(C.x, C.y, C.z)) / S.R);
    return (.42 + .58 * t * t * (3 - 2 * t)) * (.78 + .3 * o); };
  const per = [6, 3, 1][lod];
  cl.forEach((cc, i) => { const out = cc.subtract(C); out.y *= .6; out.normalize(); const inner = i % 3 === 0;
    for (let k = 0; k < per; k++) { let n;
      if (lod === 2) n = out.add(new V3(0, .5, 0)).add(sph(r).scale(.5));   // (round, as the near ones are: facing up, a far wood was one flat green)
      else n = out.add(sph(r).scale(1.15)).add(new V3(0, .35, 0));
      n.normalize(); const sz = S.cr * (lod === 2 ? 2.7 * cgrow : lod === 1 ? 2.35 : 2) * (.85 + r() * .3);
      const pos = cc.add(n.scale(S.cr * (lod ? .15 : .3))).add(sph(r).scale(S.cr * .25));
      const upv = out.add(new V3(0, .6, 0)).add(sph(r).scale(.6));
      card(leaf, pos, n, upv, sz, sz, inner || lod === 2 ? 'B' : 'A', bc, .72, shade, (r() - .5) * .12); } });
  return { bark: bark, leaf: leaf };
}

/* ---------- coconut palm ----------
   10 m at scale 1: a trunk curving up from a swollen foot, a crown of fronds from upright young ones to drooping old
   ones, and (near) a few dead fronds hanging against the trunk. */
function palm(lod, seed) {
  const r = rng(seed), bark = new G(), leaf = new G();
  const H = 10, seg = [10, 6, 3][lod], sides = [7, 5, 3][lod], cv = .5 + r() * .6, pts = [], rs = [];
  for (let j = 0; j <= seg; j++) { const t = j / seg; pts.push(new V3(Math.pow(t, 2.2) * cv, H * t, 0)); rs.push(.17 + .07 * (1 - t) + .16 * Math.pow(Math.max(0, 1 - t * 9), 2)); }
  tube(bark, pts, rs, sides, t => .7 + .3 * t, 1.6, 1);
  const T = pts[seg].add(new V3(0, .15, 0)), n = [22, 16, 11][lod], S = [8, 5, 3][lod], fold = lod === 2 ? 0 : .5;
  for (let i = 0; i < n; i++) {
    const az = i * 2.39996 + r() * .3, e0 = 1.15 - 1.45 * (i / (n - 1)) + (r() - .5) * .15, Lf = 4.4 * (.85 + r() * .25) * (i < 2 ? .75 : 1);
    const dirAt = e => new V3(Math.cos(az) * Math.cos(e), Math.sin(e), Math.sin(az) * Math.cos(e));
    const side = new V3(-Math.sin(az), 0, Math.cos(az)), P = [T.clone()];
    for (let j = 1; j <= S; j++) { const t = j / S, e = e0 - (1.05 + (e0 < 0 ? .3 : 0)) * Math.pow(t, 1.5); P.push(P[j - 1].add(dirAt(e).scale(Lf / S))); }
    const w = 1.52 / 2, ids = [];
    for (let j = 0; j <= S; j++) { const t = j / S, tg = (j < S ? P[j + 1].subtract(P[j]) : P[j].subtract(P[j - 1])).normalize();
      let up = V3.Cross(tg, side).normalize(); if (up.y < 0) up = up.scale(-1);
      const shade = (.72 + .33 * t) * (e0 < 0 ? .84 : 1), out = P[j].subtract(T).normalize(), nn = up.scale(.55).add(out.scale(.45)).normalize();
      const a = P[j].add(side.scale(w * Math.cos(fold))).subtract(up.scale(w * Math.sin(fold))), b = P[j].subtract(side.scale(w * Math.cos(fold))).subtract(up.scale(w * Math.sin(fold)));
      ids.push([leaf.v(a, nn, uvOf('C', t, 0), shade), leaf.v(P[j], nn, uvOf('C', t, .5), shade), leaf.v(b, nn, uvOf('C', t, 1), shade)]); }
    for (let j = 0; j < S; j++) { leaf.q(ids[j][0], ids[j + 1][0], ids[j + 1][1], ids[j][1]); leaf.q(ids[j][1], ids[j + 1][1], ids[j + 1][2], ids[j][2]); } }
  if (lod === 0) for (let i = 0; i < 3; i++) { const az = r() * 6.283, d = new V3(Math.cos(az), 0, Math.sin(az)), side = new V3(-d.z, 0, d.x);
    const top = T.add(d.scale(.25)).subtract(new V3(0, .3, 0)), bot = top.add(d.scale(.5)).subtract(new V3(0, 2.4, 0)), w = .31;
    const nn = d.add(new V3(0, .3, 0)).normalize();
    const a = leaf.v(top.add(side.scale(w)), nn, uvOf('E', 0, 0), .55), b = leaf.v(top.subtract(side.scale(w)), nn, uvOf('E', 0, 1), .55),
      c = leaf.v(bot.subtract(side.scale(w)), nn, uvOf('E', 1, 1), .5), e = leaf.v(bot.add(side.scale(w)), nn, uvOf('E', 1, 0), .5); leaf.q(a, b, c, e); }
  return { bark, leaf };
}

/* ---------- small plants ---------- */
function under(lod, seed) {   // a fan of broad lance leaves, ~1.3 m (heliconia, aroids, wild ginger)
  const r = rng(seed), leaf = new G(), n = [5, 3][lod], bc = new V3(0, -.6, 0);
  for (let i = 0; i < n; i++) { const az = i / n * 3.1416 + r() * .4, tilt = .25 + r() * .2, nrm = new V3(Math.cos(az), 0, Math.sin(az)), up = new V3(-nrm.x * tilt, 1, -nrm.z * tilt);
    const w = 1.7 * (.85 + r() * .3), h = w / 2; card(leaf, new V3(0, h / 2 - .05, 0).add(up.scale(0)), nrm.add(new V3(0, tilt, 0)), up, w, h, 'D', bc, .6, p => .55 + .4 * Math.min(1, p.y / h)); }
  return { leaf };
}
function bush(lod, seed) {   // a leafy dome ~1.6 m across (the undergrowth, the scrub)
  const r = rng(seed), leaf = new G(), n = [7, 4][lod], C = new V3(0, .55, 0), bc = new V3(0, 0, 0);
  for (let i = 0; i < n; i++) { const d = sph(r); d.y = Math.abs(d.y) * .8 + .2; d.normalize(); const sz = 1.3 + r() * .4;
    card(leaf, C.add(d.scale(.35)), d.add(new V3(0, .3, 0)), d.add(new V3(0, 1, 0)), sz, sz, i % 2 ? 'A' : 'B', bc, .75, p => .5 + .45 * Math.min(1, p.y / 1.2)); }
  return { leaf };
}
function mangrove(lod, seed) {   // a low dense crown on arching prop roots, standing in the shallows
  const r = rng(seed), bark = new G(), leaf = new G(), C = new V3(0, 2.6, 0), bc = new V3(0, 1.4, 0);
  const nr = [7, 4][lod]; for (let i = 0; i < nr; i++) { const az = i / nr * 6.283 + r() * .5, d = new V3(Math.cos(az), 0, Math.sin(az)), R = 1.4 + r() * .8;
    const pts = [0, .33, .66, 1].map(t => new V3(d.x * R * t, 1.9 - 2.4 * t + Math.sin(t * 3.14) * .5, d.z * R * t)); tube(bark, lod ? [pts[0], pts[3]] : pts, [.07, .06, .05, .05].slice(0, lod ? 2 : 4), 3, () => .7); }
  tube(bark, [new V3(0, 1.2, 0), new V3(0, 2.6, 0)], [.12, .09], 4, () => .7);
  const n = [10, 5][lod]; for (let i = 0; i < n; i++) { const d = sph(r); d.y = d.y * .5 + .25; d.normalize(); const sz = 1.9 + r() * .6;
    card(leaf, C.add(new V3(d.x * 1.3, d.y * .6, d.z * 1.3)), d.add(new V3(0, .4, 0)), d.add(new V3(0, 1, 0)), sz, sz, 'B', bc, .75, p => .45 + .45 * Math.min(1, (p.y - 1.6) / 2)); }
  return { bark, leaf };
}
function tuft(seed) {   // grass and sedge, three crossed cards
  const r = rng(seed), leaf = new G();
  for (let i = 0; i < 3; i++) { const a = i / 3 * 3.1416 + r() * .3, nrm = new V3(Math.cos(a), .0, Math.sin(a)), w = 1.1, h = .3;
    const ids = []; const rt = new V3(-nrm.z, 0, nrm.x);
    for (const [s, t] of [[0, 1], [1, 1], [1, 0], [0, 0]]) ids.push(leaf.v(rt.scale((s - .5) * w).add(new V3(0, (1 - t) * h - .02, 0)), new V3(nrm.x * .25, 1, nrm.z * .25).normalize(), uvOf('F', s, t), .7 + .3 * (1 - t)));
    leaf.q(ids[0], ids[1], ids[2], ids[3]); }
  return { leaf };
}

/** The materials (shared by every plant) and every plant's meshes, disabled until view.ts places copies of them.
 *  Optional (for the port island, game/isle/plants.ts): o.levels, the levels to build ([0, 1, 2]: the others come as
 *  { bark: null, leaf: null }); o.kinds, the kinds to build (the others left empty); o.crown, the far broadleaf crowns'
 *  cluster count scaled (fewer, bigger leaf cards). */
export function treeKit(scene, o: any = {}) {
  const ft = new B.Texture('./textures/land/' + (o.low ? 'foliage_lo' : 'foliage') + '.webp', scene, false, true, B.Texture.TRILINEAR_SAMPLINGMODE);
  ft.hasAlpha = true; ft.anisotropicFilteringLevel = 4;
  const leafM = new B.StandardMaterial('treeLeafM', scene); leafM.diffuseTexture = ft; leafM.useAlphaFromDiffuseTexture = true;   // (the copies carry tint colours, which moves the cut to after all alpha sums: it must see the texture's alpha)
  leafM.transparencyMode = B.Material.MATERIAL_ALPHATEST; leafM.alphaCutOff = .4; leafM.backFaceCulling = false; leafM.twoSidedLighting = false;
  leafM.specularColor = new C3(.025, .03, .02); leafM.emissiveColor = new C3(.02, .03, .01);   // a little light through the leaves
  const barkT = new B.Texture('./textures/land/bark.webp', scene), palmT = new B.Texture('./textures/land/palmbark.webp', scene);
  const barkM = new B.StandardMaterial('treeBarkM', scene); barkM.diffuseTexture = barkT; barkM.diffuseColor = new C3(.46, .42, .38); barkM.specularColor = new C3(.02, .02, .02);
  const palmM = new B.StandardMaterial('palmBarkM', scene); palmM.diffuseTexture = palmT; palmM.specularColor = new C3(.03, .03, .03);
  const grassM = new B.StandardMaterial('tuftM', scene); grassM.diffuseTexture = ft; grassM.useAlphaFromDiffuseTexture = true; grassM.transparencyMode = B.Material.MATERIAL_ALPHATEST; grassM.alphaCutOff = .45; grassM.backFaceCulling = false; grassM.specularColor = new C3(0, 0, 0);
  // one wind for trunk and leaves alike, or the leaves would leave their branches
  for (const m of [leafM, barkM, palmM]) addSway(m, { bend: .2, flutter: .01, freq: 5 });
  addSway(grassM, { bend: .03, flutter: .03, freq: 7 });
  const LV = o.levels || [0, 1, 2], KD = o.kinds || ['broad', 'palm', 'under', 'bush', 'mangrove', 'tuft'], NIL = { bark: null, leaf: null };
  const lvs = (n, f) => Array.from({ length: n }, (_, l) => LV.includes(l) ? f(l) : NIL);
  const mk = (name, g, bm) => ({ bark: g.bark ? g.bark.mesh(name + 'B', scene, bm) : null, leaf: g.leaf.mesh(name + 'L', scene, g === null ? null : leafM) });
  const K = { broad: [], palm: [], under: [], bush: [], mangrove: [], tuft: [], mats: { leafM, barkM, palmM, grassM } };
  if (KD.includes('broad')) BROAD.forEach((S, v) => K.broad.push(lvs(3, l => mk('tree' + S.name + l, broadleaf(S, l, 17 + v * 31, o.crown ?? 1), barkM))));
  if (KD.includes('palm')) for (let v = 0; v < 3; v++) K.palm.push(lvs(3, l => mk('palm' + v + '_' + l, palm(l, 5 + v * 13), palmM)));
  if (KD.includes('under')) for (let v = 0; v < 2; v++) K.under.push(lvs(2, l => mk('under' + v + '_' + l, under(l, 3 + v * 7))));
  if (KD.includes('bush')) for (let v = 0; v < 2; v++) K.bush.push(lvs(2, l => mk('bush' + v + '_' + l, bush(l, 9 + v * 11))));
  if (KD.includes('mangrove')) K.mangrove.push(lvs(2, l => mk('mangrove' + l, mangrove(l, 21), barkM)));
  if (KD.includes('tuft')) { const t = tuft(4); const m = t.leaf.mesh('tuft', scene, grassM); K.tuft.push([{ leaf: m, bark: null }]); }
  return K;
}
