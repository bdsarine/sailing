// @ts-nocheck
// What a round shot knocks loose: no explosion, just what the thing was made of. Splinters, torn lengths of plank, broken
// blocks and spar ends fly off, tumble, slow in the air and fall; scraps of canvas flutter away downwind; a spent ball drops
// back. What reaches the sea splashes, and what is wood floats a while on the swell before it goes under; what lands on the
// struck ship's deck lies there, and ashore it comes to rest on the ground. Which pieces fly, how many and which way, is up
// to the kind of hit (impact.ts); the dust, chips and water that go with them are particles (fx.ts).
// Made for any scene (debrisFor): the battle's is at the foot of the file, the raid ashore makes its own (land/gunfire.ts),
// where the pieces may be stone or earth.
// Each piece is a thin instance of one of a few small meshes under simple physics. The dice are the effects' own (fx.ts own()):
// nothing here changes how a battle goes.
import { B, V3, scene } from './core';
import { t } from './world';
import { own, rand, rnd, seaEnv } from './fx';

/** At most this many of each kind. */
const MAX = { splinter: 420, chunk: 320, plank: 160, spar: 40, scrap: 90, ball: 24, drum: 24, rope: 40 };
const meshOf = (name, scene, P, I, C) => { const m = new B.Mesh(name, scene), vd = new B.VertexData(); vd.positions = P; vd.indices = I; const N = []; B.VertexData.ComputeNormals(P, I, N); vd.normals = N; if (C) vd.colors = C; vd.applyToMesh(m); return m; };
/** Every mesh carries vertex colours, white unless it is darker somewhere, so that all of them share one material's program. */
const white = m => { m.setVerticesData('color', new Float32Array(m.getTotalVertices() * 4).fill(1)); return m; };
/** A long splinter: a thin, slightly crooked shard, pointed at both ends, 1 m long before scaling. */
function splinterMesh(scene) {
  const P = [], I = [], segs = [[-.5, 0, 0], [-.3, .9, .7], [-.05, 1, 1], [.2, .8, .9], [.42, .55, .5], [.5, 0, 0]];
  // a cross-section of four points, squashed flat, along a slightly bent spine
  for (const [z, w, h] of segs) { const bend = Math.sin((z + .5) * Math.PI) * .06;
    P.push(bend - .5 * w, .5 * h, z, bend + .5 * w, .3 * h, z, bend + .45 * w, -.5 * h, z, bend - .4 * w, -.35 * h, z); }
  for (let s = 0; s < segs.length - 1; s++) for (let k = 0; k < 4; k++) { const a = s * 4 + k, b = s * 4 + (k + 1) % 4; I.push(a, b, b + 4, a, b + 4, a + 4); }
  const m = meshOf('debrisSplinter', scene, P, I); m.convertToFlatShadedMesh(); return white(m);
}
/** A broken block: a box with one end torn off at a slant, 1 m on its long side before scaling. */
function chunkMesh(scene) {
  const m = B.MeshBuilder.CreateBox('debrisChunk', { width: 1, height: 1, depth: 1 }, scene);
  const p = m.getVerticesData('position');
  for (let i = 0; i < p.length; i += 3) if (p[i + 2] > 0) { p[i + 2] -= (p[i] > 0 ? .35 : 0) + (p[i + 1] > 0 ? .15 : 0); }
  m.updateVerticesData('position', p); m.convertToFlatShadedMesh(); return white(m);
}
/** A length of plank torn out of a ship's side: both ends broken into teeth along the grain. Its outside (+y) is dark, as
 *  the weather and the tar left it (its instance's colour, which is that of the sound wood inside, comes out at .4 there). */
function plankMesh(scene) {
  const P = [], I = [], C = [], teeth = [[.5, .36], [.3, .5], [.12, .31], [-.08, .46], [-.26, .28], [-.5, .42]], back = [[.5, -.33], [.26, -.5], [.06, -.37], [-.2, -.48], [-.34, -.3], [-.5, -.4]];
  const n = teeth.length, put = (x, y, z, k) => { P.push(x, y, z); C.push(k, k, k, 1); return P.length / 3 - 1; };
  for (const [y, k] of [[.5, .4], [-.5, .92]]) { const o = P.length / 3; for (let i = 0; i < n; i++) { put(teeth[i][0], y, teeth[i][1], k); put(back[i][0], y, back[i][1], k); }
    for (let i = 0; i < n - 1; i++) { const a = o + i * 2, q = [a, a + 1, a + 3, a, a + 3, a + 2]; I.push(...(y > 0 ? q : q.reverse())); } }
  const edge = (a, b, k) => { const i0 = put(a[0], .5, a[1], k), i1 = put(b[0], .5, b[1], k), i2 = put(b[0], -.5, b[1], k), i3 = put(a[0], -.5, a[1], k); I.push(i0, i1, i2, i0, i2, i3); };
  for (let i = 0; i < n - 1; i++) { edge(teeth[i], teeth[i + 1], 1.12); edge(back[i + 1], back[i], 1.12); }
  edge(back[0], teeth[0], .7); edge(teeth[n - 1], back[n - 1], .7);
  const m = meshOf('debrisPlank', scene, P, I, C); m.convertToFlatShadedMesh(); return m;
}
/** The end of a broken spar: round, dark outside, with a long pale break. */
function sparMesh(scene) {
  const P = [], I = [], C = [], n = 7, tip = [.5, .24, .38, .1, .47, .16, .34];
  for (let i = 0; i <= n; i++) { const a = i / n * 6.2832, x = Math.cos(a) * .5, y = Math.sin(a) * .5; P.push(x, y, -.5, x, y, tip[i % n] - .22, x * .72, y * .72, tip[i % n]); C.push(.42, .42, .42, 1, .42, .42, .42, 1, 1.1, 1.1, 1.1, 1); }
  for (let i = 0; i < n; i++) { const a = i * 3, b = a + 3; I.push(a, a + 1, b + 1, a, b + 1, b, a + 1, a + 2, b + 2, a + 1, b + 2, b + 1); }
  const c = P.length / 3; P.push(0, 0, -.5, 0, 0, .05); C.push(.9, .9, .9, 1, .85, .85, .85, 1); for (let i = 0; i < n; i++) { I.push(c, i * 3, i * 3 + 3); I.push(c + 1, i * 3 + 5, i * 3 + 2); }
  const m = meshOf('debrisSpar', scene, P, I, C); m.convertToFlatShadedMesh(); return m;
}
/** A scrap of canvas (or thatch): a curled ragged patch, seen from both sides. */
function scrapMesh(scene) {
  const P = [], I = [], C = [], O = [[-.5, -.3], [-.12, -.5], [.4, -.36], [.5, .08], [.22, .5], [-.2, .34], [-.44, .3]], bow = (x, z) => .22 * Math.sin(x * 3.6) - .3 * z * z;
  for (const s of [0, 1]) { const o = P.length / 3; P.push(0, bow(0, 0), 0); C.push(1, 1, 1, 1); for (const [x, z] of O) { P.push(x, bow(x, z), z); C.push(.88, .88, .88, 1); }
    for (let i = 0; i < O.length; i++) { const a = o + 1 + i, b = o + 1 + (i + 1) % O.length; I.push(...(s ? [o, a, b] : [o, b, a])); } }
  return meshOf('debrisScrap', scene, P, I, C);
}
/** The shot itself, when it does not stay in what it struck. */
const ballMesh = scene => { const m = B.MeshBuilder.CreateSphere('debrisBall', { diameter: 1, segments: 5 }, scene); return white(m); };
/** Round things about a ship: a cask, a bucket, a rolled hammock, a block of the rigging, as it is scaled and coloured. A little fuller in the middle, with two darker bands round it. */
function drumMesh(scene) {
  const P = [], I = [], C = [], n = 9, rows = [[-.5, .4, .7], [-.34, .46, .7], [-.33, .46, 1], [0, .5, 1], [.33, .46, 1], [.34, .46, .7], [.5, .4, .7]];
  for (const [z, r, k] of rows) for (let i = 0; i <= n; i++) { const a = i / n * 6.2832; P.push(Math.cos(a) * r, Math.sin(a) * r, z); C.push(k, k, k, 1); }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; I.push(a, b + 1, a + 1, a, b, b + 1); }
  for (const j of [0, rows.length - 1]) { const o = j * (n + 1), c = P.length / 3; P.push(0, 0, j ? .46 : -.46); C.push(.5, .5, .5, 1); for (let i = 0; i < n; i++) I.push(...(j ? [c, o + i + 1, o + i] : [c, o + i, o + i + 1])); }
  return meshOf('debrisDrum', scene, P, I, C);
}
/** A cut end of rope, 1 m of it: three-sided, thrown into a slack curve. */
function ropeMesh(scene) {
  const P = [], I = [], n = 12, at = u => [.13 * Math.sin(u * 5.4) + .03 * Math.sin(u * 11), .1 * Math.sin(u * 4 + 1), u - .5];
  for (let j = 0; j <= n; j++) { const [x, y, z] = at(j / n); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.2832; P.push(x + Math.cos(a) * .017, y + Math.sin(a) * .017, z); } }
  for (let j = 0; j < n; j++) for (let i = 0; i < 3; i++) { const a = j * 3 + i, b = j * 3 + (i + 1) % 3; I.push(a, b + 3, b, a, a + 3, b + 3); }
  return white(meshOf('debrisRope', scene, P, I));
}
const MESHES = { splinter: splinterMesh, chunk: chunkMesh, plank: plankMesh, spar: sparMesh, scrap: scrapMesh, ball: ballMesh, drum: drumMesh, rope: ropeMesh };

/** What is knocked out: fresh: the colours of its broken heart, old: of its outside, chunks: how much of it breaks off in blocks
 *  (the rest is long splinters), thick: how thick a block is for its length. Fresh-broken oak is a pale grey-brown straw; the outside of the planking is
 *  weathered dark, or tarred. (The colours are linear light, as the ships' own.) */
export const WOOD = { fresh: [[.32, .235, .15], [.38, .285, .185], [.25, .18, .115]], old: [[.10, .065, .038], [.14, .095, .055], [.07, .05, .034]], chunks: .22, thick: 0 };
export const pick = a => a[Math.floor(rand() * a.length)];
/** Many small pieces, a few big ones. */
export const sizeRoll = (lo, hi) => lo + (hi - lo) * Math.pow(rand(), 2.4);

/** env: as fx.ts shotFx (its wind, sea and ground). */
export function debrisFor(scene, env) {
const mat = new B.PBRMaterial('debrisMat', scene); mat.albedoColor = new B.Color3(1, 1, 1); mat.metallic = 0; mat.roughness = .85;
const kinds = {};
for (const k in MESHES) { const mesh = MESHES[k](scene), n = MAX[k];
  mesh.material = mat; mesh.alwaysSelectAsActiveMesh = true; mesh.isPickable = false;
  const mats = new Float32Array(n * 16), cols = new Float32Array(n * 4);
  // (one is always there, hidden while there is nothing to see: Babylon leaves the colours out of a material made ready for a mesh
  // with no instances, and every piece of wood was white)
  mesh.thinInstanceSetBuffer('matrix', mats, 16, false); mesh.thinInstanceSetBuffer('color', cols, 4, false); mesh.thinInstanceCount = 1; mesh.isVisible = false;
  kinds[k] = { mesh, mats, cols, list: [], max: n }; }
const all = Object.values(kinds);

/** One piece. ship: the ship whose deck it may land on. o: q, w: how it is turned and turns; drag, light (0 to 1: how far it goes with the
 *  wind), stay: how long it lies where it lands (s); onSea(p, v): what happens when it meets the water. */
function piece(kind, pos, vel, scale, col, ship = null, o = {}) {
  const K = kinds[kind]; if (K.list.length >= K.max) K.list.shift(); K.fresh = true;   // (its colours go to the graphics card again only when pieces come or go)
  const spin = 14 / (1 + scale.z * 6);
  K.list.push({ pos, vel, q: o.q || B.Quaternion.FromEulerAngles(rand() * 6.3, rand() * 6.3, rand() * 6.3), w: o.w || new V3(rnd(spin), rnd(spin), rnd(spin)), scale, col, ship, state: 0, age: 0, life: 0,
    drag: o.drag ?? .35 + .025 / (scale.z + .1), light: o.light ?? .15, stay: o.stay ?? 0, onSea: o.onSea, size: scale.z, kind, ph: rand() * 6.3 });
}
/** Pieces of stuff (WOOD unless told) thrown from hp: a powder tub going up (gunnery.ts ammoBlast). normal: outward; shotV: the way what did it
 *  was going; through: some of it also crosses the inside of ship's deck. */
function shatter(hp, shotV, normal, through, ship, weight = 1, stuff = WOOD) { own(() => {
  const dir = shotV.normalizeToNew(), back = dir.scale(-1);
  for (let i = Math.round((8 + rand() * 6) * weight); i--;) {
    const sp = 2.5 + rand() * 7 * (rand() < .2 ? 1.6 : 1), len = sizeRoll(.12, .9), chunk = rand() < stuff.chunks;
    const v = normal.scale(sp * (.5 + rand() * .6)).add(back.scale(sp * .35)).add(new V3(rnd(2.5), 1.2 + rand() * (rand() < .3 ? 6 : 3.5), rnd(2.5)));
    piece(chunk ? (len > .4 ? 'plank' : 'chunk') : 'splinter', hp.add(normal.scale(.1)).add(new V3(rnd(.25), rnd(.2), rnd(.25))), v,
      chunk ? new V3(len * (.22 + rand() * .3), .035 + rand() * .04 + len * stuff.thick, len) : new V3(len * (.05 + rand() * .05), len * (.03 + rand() * .03), len), pick(rand() < .65 ? stuff.fresh : stuff.old)); }
  if (through) for (let i = Math.round((9 + rand() * 7) * weight); i--;) { const len = sizeRoll(.1, .8);
    piece('splinter', hp.add(dir.scale(.5)), dir.scale(4 + rand() * 10).add(new V3(rnd(3), rand() * 3, rnd(3))), new V3(len * (.04 + rand() * .05), len * (.025 + rand() * .03), len), pick(stuff.fresh), ship); } }); }

const tmpM = B.Matrix.Identity(), tmpV = new V3(), tmpS = new V3(), tmpQ = new B.Quaternion(), invs = new Map(), wind = new V3();
const flatQ = (yaw, tilt) => B.Quaternion.FromEulerAngles(tilt, yaw, rnd(.15));
/** splash(p, k): what a piece that falls in the sea throws up, by its size. */
function stepDebris(dt, splash) { let any = false; for (const K of all) any ||= K.list.length > 0 || K.mesh.isVisible; if (any) own(() => move(dt, splash)); }
function move(dt, splash) {
  invs.clear(); env.wind(1, wind);
  for (const K of all) {
    const L = K.list, had = L.length; if (!had && !K.mesh.isVisible) continue;
    for (let i = L.length - 1; i >= 0; i--) { const d = L[i]; d.age += dt;
      if (d.state === 0) { // in the air
        d.vel.y -= 9.8 * dt;
        // air drag: light splinters slow fast and are nudged by the wind; a scrap of canvas hangs in it and slides from side to side
        const k = Math.exp(-d.drag * dt), wx = wind.x * d.light, wz = wind.z * d.light; d.vel.x = wx + (d.vel.x - wx) * k; d.vel.z = wz + (d.vel.z - wz) * k; d.vel.y *= Math.exp(-d.drag * (d.kind === 'scrap' ? 1 : .5) * dt);
        if (d.kind === 'scrap') { const a = d.age * 3.1 + d.ph; d.vel.x += Math.cos(a) * 5 * dt; d.vel.z += Math.sin(a * .83) * 5 * dt; }
        d.vel.scaleAndAddToRef(dt, d.pos);
        const ang = d.w.length(); if (ang > 0) { d.w.scaleToRef(1 / ang, tmpV); B.Quaternion.RotationAxisToRef(tmpV, ang * dt, tmpQ); tmpQ.multiplyToRef(d.q, d.q); }
        // landing on the struck ship's deck
        if (d.ship && !d.ship.gone && d.vel.y < 0) { let inv = invs.get(d.ship); if (!inv) { inv = d.ship.root.getWorldMatrix().clone().invert(); invs.set(d.ship, inv); }
          V3.TransformCoordinatesToRef(d.pos, inv, tmpV); const C = d.ship.C;
          if (tmpV.z > C.Z0 && tmpV.z < C.Z1 && Math.abs(tmpV.x) < C.halfW(C.sAt(tmpV.z)) - .2) { const dy = C.deckAt(tmpV.z) + d.scale.y * .5;
            if (tmpV.y < dy) { if (tmpV.y < dy - 1.2) { d.ship = null; continue; }   // (it was below deck all along)
              d.state = 2; d.local = new V3(tmpV.x, dy, tmpV.z); d.lq = flatQ(rand() * 6.3, rnd(.08)); d.life = d.stay || 8 + rand() * 10; continue; } } }
        const sea = env.sea(d.pos.x, d.pos.z), land = env.ground ? env.ground(d.pos.x, d.pos.z) : -1e9;
        if (land > sea && d.pos.y < land) {   // ashore: it lies where it fell a while, or bounces first
          if (d.vel.y < -3 && !d.hop && d.kind !== 'scrap') { d.hop = 1; d.pos.y = land + .02; d.vel.y *= -.3; d.vel.x *= .5; d.vel.z *= .5; continue; }
          d.state = 3; d.pos.y = land + d.scale.y * .4; d.q = flatQ(rand() * 6.3, rnd(.2)); d.life = d.stay || 8 + rand() * 8; continue; }
        if (d.pos.y < sea) {
          if (d.onSea) { d.onSea(new V3(d.pos.x, sea, d.pos.z), d.vel); L.splice(i, 1); continue; }
          d.state = 1; d.life = 4 + rand() * 11 + d.size * 4; d.yaw = rand() * 6.3; d.bob = rand() * 6.3;
          d.drift = new V3(rnd(.3), 0, rnd(.3)).add(wind.scale(.03));
          if (d.size > .3 && splash && d.kind !== 'scrap' && d.kind !== 'rope') splash(new V3(d.pos.x, sea, d.pos.z), Math.min(1.5, d.size)); }
        if (d.age > 14) L.splice(i, 1);
      } else if (d.state === 1) { // afloat, riding the swell, then going under
        d.life -= dt; d.pos.addInPlaceFromFloats(d.drift.x * dt, 0, d.drift.z * dt);
        const sea = env.sea(d.pos.x, d.pos.z), sink = d.life < 0 ? Math.min(1, -d.life / 2) : 0;
        d.pos.y = sea - d.scale.y * .2 - sink * .6;
        B.Quaternion.FromEulerAnglesToRef(Math.sin(t * 1.3 + d.bob) * .12, d.yaw += dt * .1, Math.sin(t * .9 + d.ph) * .1, d.q);
        if (d.life < -2) L.splice(i, 1);
      } else if (d.state === 3) { d.life -= dt; if (d.life < 0) L.splice(i, 1);
      } else { // lying on the deck, carried along with the ship, until the crew clears it
        d.life -= dt; if (d.ship.gone || d.life < 0) { L.splice(i, 1); continue; }
        const wm = d.ship.root.getWorldMatrix(); V3.TransformCoordinatesToRef(d.local, wm, d.pos);
        B.Quaternion.FromRotationMatrix(wm.getRotationMatrix()).multiplyToRef(d.lq, d.q);
      }
    }
    for (let i = 0; i < L.length; i++) { const d = L[i], k = d.state >= 2 && d.life < 1 ? Math.max(0, d.life) : 1;
      d.scale.scaleToRef(k, tmpS); B.Matrix.ComposeToRef(tmpS, d.q, d.pos, tmpM); tmpM.copyToArray(K.mats, i * 16);
      K.cols[i * 4] = d.col[0]; K.cols[i * 4 + 1] = d.col[1]; K.cols[i * 4 + 2] = d.col[2]; K.cols[i * 4 + 3] = 1; }
    K.mesh.isVisible = L.length > 0; K.mesh.thinInstanceCount = Math.max(1, L.length); if (!L.length) continue;
    K.mesh.thinInstanceBufferUpdated('matrix'); if (K.fresh || L.length !== had) K.mesh.thinInstanceBufferUpdated('color'); K.fresh = false;
  }
}
const clearDebris = () => { for (const K of all) { K.list.length = 0; K.mats.fill(0, 0, 16); K.mesh.thinInstanceCount = 1; K.mesh.isVisible = false; } };
return { piece, shatter, stepDebris, clearDebris, meshes: all.map(K => K.mesh) };
}
/** The battle's. */
export const DEBRIS = debrisFor(scene, seaEnv);
export const { shatter } = DEBRIS;
