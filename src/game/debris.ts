// @ts-nocheck
// What a round shot knocks out of a wooden hull: no explosion, just wood. Splinters and torn pieces of plank fly off
// the struck face, tumble, slow in the air and fall; the ones that reach the sea splash and float a while on the swell
// before they go under, and when the ball goes clean through the planking a spray of splinters crosses the inside
// of the deck and lies there. Fine chips and a small plume of wood dust go with them (fx.ts).
// Made for any scene (debrisFor): the battle's is at the foot of the file, the raid ashore makes its own (land/gunfire.ts),
// where the pieces may be stone or earth and come to rest on the ground.
// Each piece is a thin instance of one of two meshes (a tapered splinter, a broken block) under simple physics.
import { B, V3, scene } from './core';
import { t } from './world';
import { burst, rnd, seaEnv } from './fx';

const MAX = 500;
/** A long splinter: a thin, slightly crooked shard, pointed at both ends, 1 m long before scaling. */
function splinterMesh(scene) {
  const P = [], I = [], segs = [[-.5, 0, 0], [-.3, .9, .7], [-.05, 1, 1], [.2, .8, .9], [.42, .55, .5], [.5, 0, 0]];
  // a cross-section of four points, squashed flat, along a slightly bent spine
  for (const [z, w, h] of segs) { const bend = Math.sin((z + .5) * Math.PI) * .06;
    P.push(bend - .5 * w, .5 * h, z, bend + .5 * w, .3 * h, z, bend + .45 * w, -.5 * h, z, bend - .4 * w, -.35 * h, z); }
  for (let s = 0; s < segs.length - 1; s++) for (let k = 0; k < 4; k++) { const a = s * 4 + k, b = s * 4 + (k + 1) % 4; I.push(a, b, b + 4, a, b + 4, a + 4); }
  const m = new B.Mesh('debrisSplinter', scene), vd = new B.VertexData(); vd.positions = P; vd.indices = I;
  const N = []; B.VertexData.ComputeNormals(P, I, N); vd.normals = N; vd.applyToMesh(m); m.convertToFlatShadedMesh(); return m;
}
/** A broken block of plank: a box with one end torn off at a slant, 1 m on its long side before scaling. */
function chunkMesh(scene) {
  const m = B.MeshBuilder.CreateBox('debrisChunk', { width: 1, height: 1, depth: 1 }, scene);
  const p = m.getVerticesData('position');
  for (let i = 0; i < p.length; i += 3) if (p[i + 2] > 0) { p[i + 2] -= (p[i] > 0 ? .35 : 0) + (p[i + 1] > 0 ? .15 : 0); }
  m.updateVerticesData('position', p); m.convertToFlatShadedMesh(); return m;
}
// fresh-broken oak is pale; the outside of the planking is weathered dark, or tarred
/** What is knocked out: fresh: the colours of its broken heart, old: of its outside, chunks: how much of it breaks off in blocks
 *  (the rest is long splinters), thick: how thick a block is for its length. */
const WOOD = { fresh: [[.66, .5, .31], [.74, .6, .4], [.6, .45, .28]], old: [[.3, .21, .13], [.38, .28, .18], [.2, .15, .1]], chunks: .22, thick: 0 };
const pick = a => a[Math.floor(Math.random() * a.length)];
/** Many small pieces, a few big ones. */
const sizeRoll = (lo, hi) => lo + (hi - lo) * Math.pow(Math.random(), 2.4);

/** env: as fx.ts shotFx (its wind, sea and ground). coloured: draw each piece in its colour. The battle's pieces are all white on screen:
 *  Babylon leaves the colours out of a thin-instanced material made ready while there are no instances, and in a battle there are none
 *  until the first hit. coloured keeps one unseen instance, so they are always in. */
export function debrisFor(scene, env, coloured = false) {
const least = coloured ? 1 : 0;
const mat = new B.PBRMaterial('debrisMat', scene); mat.albedoColor = new B.Color3(1, 1, 1); mat.metallic = 0; mat.roughness = .85;
const kinds = [splinterMesh(scene), chunkMesh(scene)].map(mesh => {
  mesh.material = mat; mesh.alwaysSelectAsActiveMesh = true; mesh.isPickable = false;
  const mats = new Float32Array(MAX * 16), cols = new Float32Array(MAX * 4);
  mesh.thinInstanceSetBuffer('matrix', mats, 16, false); mesh.thinInstanceSetBuffer('color', cols, 4, false); mesh.thinInstanceCount = least;
  return { mesh, mats, cols, list: [] };
});

function add(kind, pos, vel, scale, col, ship) {
  const K = kinds[kind]; if (K.list.length >= MAX) K.list.shift();
  const q = B.Quaternion.FromEulerAngles(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3);
  const spin = 14 / (1 + scale.z * 6);
  K.list.push({ pos, vel, q, w: new V3(rnd(spin), rnd(spin), rnd(spin)), scale, col, ship, state: 0, age: 0, life: 0,
    drag: .35 + .25 / (scale.z + .1) * .1, size: scale.z });
}

/** A shot strikes a ship at hp (world) travelling at shotV. normal: outward from the struck face (world).
 *  through: the ball went through the planking, so splinters also cross the inside of the deck. ship: the ship struck.
 *  stuff: what it is made of (WOOD unless told). */
function shatter(hp, shotV, normal, through, ship, weight = 1, stuff = WOOD) {
  const FRESH = stuff.fresh, OLD = stuff.old;
  const dir = shotV.normalizeToNew(), back = dir.scale(-1), side = ship?.o?.side;
  const hullCol = () => { const r = Math.random(); const c = side && r < .55 ? side : r < .8 ? pick(OLD) : pick(FRESH); const k = .85 + Math.random() * .3; return [c[0] * k, c[1] * k, c[2] * k]; };
  // off the outside face: a cone thrown back out of the hole, the planking's weathered face and its pale broken heart
  const nOut = Math.round((8 + Math.random() * 6) * weight);
  for (let i = 0; i < nOut; i++) {
    const sp = 2.5 + Math.random() * 7 * (Math.random() < .2 ? 1.6 : 1);
    const v = normal.scale(sp * (.5 + Math.random() * .6)).add(back.scale(sp * .35)).add(new V3(rnd(2.5), 1.2 + Math.random() * (Math.random() < .3 ? 6 : 3.5), rnd(2.5)));
    const len = sizeRoll(.12, .9), chunk = Math.random() < stuff.chunks;
    // torn plank: thin, its outer face the hull's paint or weathered timber; splinters: mostly pale broken heartwood
    const sc = chunk ? new V3(len * (.22 + Math.random() * .3), .035 + Math.random() * .04 + len * stuff.thick, len) : new V3(len * (.05 + Math.random() * .05), len * (.03 + Math.random() * .03), len);
    add(chunk ? 1 : 0, hp.add(normal.scale(.1)).add(new V3(rnd(.25), rnd(.2), rnd(.25))), v, sc, chunk ? hullCol() : pick(Math.random() < .65 ? FRESH : OLD), null);
  }
  if (!through) return;
  // through the planking: the deadly spray, carried on along the ball's line across the deck
  const nIn = Math.round((9 + Math.random() * 7) * weight);
  for (let i = 0; i < nIn; i++) {
    const sp = 4 + Math.random() * 10;
    const v = dir.scale(sp).add(new V3(rnd(3), Math.random() * 3, rnd(3)));
    const len = sizeRoll(.1, .8), chunk = Math.random() < .15;
    const sc = chunk ? new V3(len * .6, len * .25, len) : new V3(len * (.04 + Math.random() * .05), len * (.025 + Math.random() * .03), len);
    add(chunk ? 1 : 0, hp.add(dir.scale(.5)).add(new V3(rnd(.2), rnd(.2), rnd(.2))), v, sc, pick(FRESH), ship);
  }
}

const tmpM = B.Matrix.Identity(), tmpV = new V3(), invs = new Map();
const flatQ = (yaw, tilt) => B.Quaternion.FromEulerAngles(tilt, yaw, rnd(.15));
function stepDebris(dt, splashFx) {
  invs.clear();
  const wind = env.wind(1, new V3());
  for (const K of kinds) {
    const L = K.list;
    for (let i = L.length - 1; i >= 0; i--) { const d = L[i]; d.age += dt;
      if (d.state === 0) { // in the air
        d.vel.y -= 9.8 * dt;
        // air drag: light splinters slow fast and are nudged by the wind
        const k = Math.exp(-d.drag * dt); d.vel.x = wind.x * .15 + (d.vel.x - wind.x * .15) * k; d.vel.z = wind.z * .15 + (d.vel.z - wind.z * .15) * k; d.vel.y *= Math.exp(-d.drag * .5 * dt);
        d.pos.addInPlace(d.vel.scale(dt));
        const ang = d.w.length(); if (ang > 0) d.q = B.Quaternion.RotationAxis(d.w.scale(1 / ang), ang * dt).multiply(d.q);
        // landing on the struck ship's deck
        if (d.ship && !d.ship.gone && d.vel.y < 0) { let inv = invs.get(d.ship); if (!inv) { inv = d.ship.root.getWorldMatrix().clone().invert(); invs.set(d.ship, inv); }
          V3.TransformCoordinatesToRef(d.pos, inv, tmpV); const C = d.ship.C;
          if (tmpV.z > C.Z0 && tmpV.z < C.Z1 && Math.abs(tmpV.x) < C.halfW(C.sAt(tmpV.z)) - .2) { const dy = C.deckAt(tmpV.z) + d.scale.y * .5;
            if (tmpV.y < dy) { d.state = 2; d.local = new V3(tmpV.x, dy, tmpV.z); d.lq = flatQ(Math.random() * 6.3, rnd(.08)); d.life = 8 + Math.random() * 6; continue; } } }
        const sea = env.sea(d.pos.x, d.pos.z), land = env.ground ? env.ground(d.pos.x, d.pos.z) : -1e9;
        if (land > sea && d.pos.y < land) {   // ashore: it lies where it fell a while
          d.state = 3; d.pos.y = land + d.scale.y * .4; d.q = flatQ(Math.random() * 6.3, rnd(.2)); d.life = 8 + Math.random() * 8; continue; }
        if (d.pos.y < sea) { d.state = 1; d.life = 5 + Math.random() * 8; d.yaw = Math.random() * 6.3; d.bob = Math.random() * 6.3;
          d.drift = new V3(rnd(.3), 0, rnd(.3)).add(wind.scale(.03));
          if (d.size > .25 && splashFx) burst(splashFx, new V3(d.pos.x, sea, d.pos.z), Math.min(10, Math.round(d.size * 12)), () => new V3(rnd(.7), .8 + Math.random() * 2.2 * d.size, rnd(.7))); }
        if (d.age > 12) L.splice(i, 1);
      } else if (d.state === 1) { // afloat, riding the swell, then going under
        d.life -= dt; d.pos.addInPlace(d.drift.scale(dt));
        const sea = env.sea(d.pos.x, d.pos.z), sink = d.life < 0 ? Math.min(1, -d.life / 2) : 0;
        d.pos.y = sea - d.scale.y * .2 - sink * .6;
        d.q = flatQ(d.yaw += dt * .1, Math.sin(t * 1.3 + d.bob) * .12);
        if (d.life < -2) L.splice(i, 1);
      } else if (d.state === 3) { d.life -= dt; if (d.life < 0) L.splice(i, 1);
      } else { // lying on the deck, carried along with the ship, until the crew clears it
        d.life -= dt; if (d.ship.gone || d.life < 0) { L.splice(i, 1); continue; }
        const wm = d.ship.root.getWorldMatrix(); V3.TransformCoordinatesToRef(d.local, wm, d.pos);
        const rq = B.Quaternion.FromRotationMatrix(wm.getRotationMatrix()); d.q = rq.multiply(d.lq);
      }
    }
    // write the instances: the newest MAX pieces of this kind
    for (let i = 0; i < L.length; i++) { const d = L[i];
      const shrink = d.state >= 2 && d.life < 1 ? Math.max(0, d.life) : 1;
      B.Matrix.ComposeToRef(d.scale.scale(shrink), d.q, d.pos, tmpM); tmpM.copyToArray(K.mats, i * 16);
      K.cols[i * 4] = d.col[0]; K.cols[i * 4 + 1] = d.col[1]; K.cols[i * 4 + 2] = d.col[2]; K.cols[i * 4 + 3] = 1; }
    if (!L.length) K.mats.fill(0, 0, 16);   // (nothing to see of the one kept)
    K.mesh.thinInstanceCount = Math.max(least, L.length); K.mesh.thinInstanceBufferUpdated('matrix'); K.mesh.thinInstanceBufferUpdated('color');
  }
}
const clearDebris = () => { for (const K of kinds) { K.list.length = 0; K.mats.fill(0, 0, 16); K.mesh.thinInstanceBufferUpdated('matrix'); K.mesh.thinInstanceCount = least; } };
return { shatter, stepDebris, clearDebris, meshes: kinds.map(K => K.mesh) };
}
/** The battle's. */
export const { shatter, stepDebris, clearDebris } = debrisFor(scene, seaEnv);
