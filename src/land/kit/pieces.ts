// @ts-nocheck
// What shot knocks off a building and throws about: lumps of masonry, lengths of wall with the plaster still on them, tiles, timbers. Each is
// a solid thing with a thickness of its own, one thin instance of four small meshes in the town's own materials, under simple
// physics. They fall, hop once or twice and lie where they come to rest for the rest of the raid; there is room for so many of each and
// no more (MOST), and the ones that have lain longest go first. A length of wall breaks up where it lands. Tiles may slide a way down
// the roof before they drop over the eaves.
import { B, V3 } from '../../game/core';
import { own, rand, rnd } from '../../game/fx';
import { PHONE } from '../../render/device';

const MOST = PHONE ? { block: 190, tile: 130, beam: 46, slab: 14 } : { block: 380, tile: 260, beam: 90, slab: 26 };
const between = (a, b) => a + (b - a) * rand();
/** Flat-sided, from a list of faces (corners in order), each with a shade of its own. ts: metres to a unit of the texture. */
function solid(name, scene, mat, faces, shade, ts) { const P = [], N = [], C = [], U = [], I = [];
  faces.forEach((f, q) => { const a = f[0], b = f[1], c = f[2], n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])], l = Math.hypot(...n) || 1, m = f.reduce((s, p) => s + p[0] * n[0] + p[1] * n[1] + p[2] * n[2], 0) < 0 ? -1 : 1, k = P.length / 3, s = shade(q, f), ax = Math.abs(n[0]) / l, ay = Math.abs(n[1]) / l;
    for (const p of f) { P.push(...p); N.push(...n.map(v => v / l * m)); C.push(s, s, s, 1); U.push((ax > .7 ? p[2] : p[0]) / ts + q * .13, (ay > .7 ? p[2] : p[1]) / ts); } for (let i = 1; i + 1 < f.length; i++) I.push(k, k + i, k + i + 1); });
  const m = new B.Mesh(name, scene), vd = new B.VertexData(); Object.assign(vd, { positions: P, normals: N, colors: C, uvs: U, indices: I }); vd.applyToMesh(m); m.material = mat; m.hasVertexAlpha = false; return m; }
/** A broken lump: a cube with its corners knocked in and its faces split. */
function lumpFaces() { const j = [.78, .95, .7, .88, 1, .72, .9, .82], c = Array.from({ length: 8 }, (_, i) => [(i & 1 ? .5 : -.5) * j[i], (i & 2 ? .5 : -.5) * j[(i * 3) % 8], (i & 4 ? .5 : -.5) * j[(i * 5) % 8]]), F = [];
  for (const [a, b, d, e] of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) { const m = [0, 1, 2].map(k => (c[a][k] + c[b][k] + c[d][k] + c[e][k]) / 4 * 1.22); F.push([c[a], c[b], m], [c[b], c[d], m], [c[d], c[e], m], [c[e], c[a], m]); } return F; }
/** A barrel tile: half a pipe, tapering. */
function tileFaces() { const F = [], n = 4; for (let i = 0; i < n; i++) { const q = (k, z) => { const a = Math.PI * k / n, r = z < 0 ? .5 : .42; return [Math.cos(a) * r, Math.sin(a) * r * .9 - .2, z]; }; F.push([q(i, -.5), q(i + 1, -.5), q(i + 1, .5), q(i, .5)]); } return F; }
/** A length of timber, torn at both ends. */
function beamFaces() { const r = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]], a = [-.5, -.42, -.47, -.38], b = [.4, .5, .43, .48], F = []; for (let i = 0; i < 4; i++) { const k = (i + 1) % 4; F.push([[...r[i], a[i]], [...r[k], a[k]], [...r[k], b[k]], [...r[i], b[i]]]); } F.push(r.map((p, i) => [...p, a[i]]), r.map((p, i) => [...p, b[i]])); return F; }
/** A piece of wall: its face (+y) still plastered, its edges broken masonry. */
function slabFaces() { const o = [[-.5, -.2], [-.28, -.5], [.1, -.42], [.36, -.5], [.5, -.05], [.34, .24], [.4, .46], [-.02, .5], [-.36, .38]], t = o.map(([x, z]) => [x, .5, z]), b = o.map(([x, z]) => [x * .86, -.5, z * .86]), F = [t, b]; for (let i = 0; i < o.length; i++) { const k = (i + 1) % o.length; F.push([t[i], t[k], b[k], b[i]]); } return F; }

/** mats: the kit's materials; hAt: the ground; land(p, size, kind): one has come down hard; wet(p, size): one has gone into the water. */
export function townPieces(scene, mats, { hAt, land, wet }) {
  const shade = q => .82 + .32 * ((q * .618) % 1), K = {}, off = new V3(0, -900, 0);
  const add = (k, m) => { const n = MOST[k], M = new Float32Array(n * 16), C = new Float32Array(n * 4).fill(1); m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.receiveShadows = true; m.doNotSyncBoundingInfo = true;
    B.Matrix.ComposeToRef(V3.One(), B.Quaternion.Identity(), off, tmpM); tmpM.copyToArray(M, 0);   // (one is always there, out of sight, so that its shader is made with the colours of its instances in it)
    m.thinInstanceSetBuffer('matrix', M, 16, false); m.thinInstanceSetBuffer('color', C, 4, false); m.thinInstanceCount = 1; m.isVisible = false; K[k] = { m, M, C, L: [], n, fresh: false }; };
  const tmpM = new B.Matrix(), tmpV = new V3(), tmpQ = new B.Quaternion();
  add('block', solid('kLumps', scene, mats.rubble, lumpFaces(), shade, 1.6)); add('tile', solid('kTilesLoose', scene, mats.tiles, tileFaces(), shade, 3)); add('beam', solid('kTimbers', scene, mats.wood, beamFaces(), shade, 2));
  add('slab', solid('kWallPieces', scene, mats.rubble, slabFaces(), (q, f) => q ? .8 + .2 * shade(q) : 1.5, 1.8));
  let awake = 0;
  /** One more: at p, going v. s: its size (x, y, z), c: its colour (times its material's), o: wait: s before it lets go (not seen till then), slide: { x, z, y, len }: down a roof this way first (m level,
   *  y: how much it drops with each), w: its spin. */
  function toss(k, p, v, s, c, o = {}) { const Q = K[k]; if (Q.L.length >= Q.n) { let i = Q.L.findIndex(d => d.rest); if (i < 0) i = 0; if (!Q.L[i].rest) awake--; Q.L.splice(i, 1); } Q.fresh = true; awake++;
    const turn = 9 / (1 + s.z * 3); Q.L.push({ k, p, v, s, c, q: o.q || B.Quaternion.FromEulerAngles(rand() * 6.3, rand() * 6.3, rand() * 6.3), w: o.w || new V3(rnd(turn), rnd(turn), rnd(turn)), wait: o.wait || 0, slide: o.slide || null, gone: 0, rest: false, hop: 0, age: 0 }); }
  function rest(d, g) { d.rest = true; awake--; d.p.y = g + d.s.y * (d.k === 'tile' ? .3 : .32); B.Quaternion.FromEulerAnglesToRef(rnd(.22) + (d.k === 'tile' && rand() < .3 ? Math.PI : 0), rand() * 6.3, rnd(.22), d.q); }
  function move(d, dt) {
    if (d.wait > 0) { d.wait -= dt; return true; } d.age += dt;
    if (d.slide) { const S = d.slide, v = Math.min(5.5, S.v = (S.v || .6) + dt * 3.2), m = v * dt; d.p.x += S.x * m; d.p.z += S.z * m; d.p.y += S.y * m; if ((d.gone += m) < S.len) return true; d.slide = null; d.v.set(S.x * v * .8, -.4, S.z * v * .8); return true; }
    d.v.y -= 9.8 * dt; const f = Math.exp(-.12 * dt); d.v.x *= f; d.v.z *= f; d.v.scaleAndAddToRef(dt, d.p); const a = d.w.length(); if (a > .01) { d.w.scaleToRef(1 / a, tmpV); B.Quaternion.RotationAxisToRef(tmpV, a * dt, tmpQ); tmpQ.multiplyToRef(d.q, d.q); }
    const h = hAt(d.p.x, d.p.z), g = Math.max(0, h); if (d.p.y > g + d.s.y * .3) return d.age < 12;
    const size = Math.max(d.s.x, d.s.z), hard = -d.v.y; if (h < -.15) { wet(d.p, size); return false; }
    if (d.k === 'slab') { for (let i = Math.round(4 + size * 4); i--;) { const l = between(.12, .42) * Math.min(1.2, size); toss('block', new V3(d.p.x + rnd(size * .45), g + .15 + rand() * .3, d.p.z + rnd(size * .45)), new V3(d.v.x * .3 + rnd(1.4), between(.4, 2.2), d.v.z * .3 + rnd(1.4)), new V3(l, l * .6, l * .8), d.c.map((q, j) => q * (i % 3 ? [1.05, .95, .8][j] : 1.5)), {}); } land(d.p, size, d.k); return false; }
    if (hard > 2.2 && d.hop < 2) { if (!d.hop && size > .3) land(d.p, size, d.k); d.hop++; d.p.y = g + d.s.y * .3; d.v.y = hard * between(.12, .26); d.v.x = d.v.x * .45 + rnd(.5); d.v.z = d.v.z * .45 + rnd(.5); d.w.scaleInPlace(.6); return true; }
    rest(d, g); return true; }
  function step(dt) { if (!awake) { for (const k in K) if (K[k].fresh) draw(K[k]); return; }
    own(() => { for (const k in K) { const Q = K[k], L = Q.L; let any = false; for (let i = L.length - 1; i >= 0; i--) { const d = L[i]; if (d.rest) continue; any = true; if (!move(d, dt)) { const at = L.indexOf(d); if (at >= 0) L.splice(at, 1); awake--; Q.fresh = true; } } Q.any = any; } });
    for (const k in K) if (K[k].any || K[k].fresh) draw(K[k]); }
  function draw(Q) { const L = Q.L; for (let i = 0; i < L.length; i++) { const d = L[i]; if (d.rest && !Q.fresh) continue; B.Matrix.ComposeToRef(d.wait > 0 ? V3.ZeroReadOnly : d.s, d.q, d.p, tmpM); tmpM.copyToArray(Q.M, i * 16); if (Q.fresh) { Q.C[i * 4] = d.c[0]; Q.C[i * 4 + 1] = d.c[1]; Q.C[i * 4 + 2] = d.c[2]; } }
    Q.m.isVisible = L.length > 0; Q.m.thinInstanceCount = Math.max(1, L.length); if (L.length) { Q.m.thinInstanceBufferUpdated('matrix'); if (Q.fresh) Q.m.thinInstanceBufferUpdated('color'); } Q.fresh = false; }
  return { meshes: Object.values(K).map(Q => Q.m), toss, step, get awake() { return awake; },
    clear() { for (const k in K) { K[k].L.length = 0; K[k].fresh = true; } awake = 0; step(0); } };
}
