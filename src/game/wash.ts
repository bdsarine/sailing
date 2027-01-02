// @ts-nocheck
// A ship cutting through the sea: the water her bow lifts and throws aside, the swell that climbs and runs along her
// planking, and the spray both send up. For the ships nearest the camera only.
//
// How hard the sea meets her is measured, not drawn by rote: at stations along each side the height of the water is
// compared with the height of the hull, and where it comes up her side fast it throws a splash there. The splash then
// runs aft along the planking as she sails out of it. So a beam sea breaks against her weather side, a head sea bursts
// at the bow, and in light airs there is next to nothing.
//
// The raised water of all the ships is one mesh and one draw. The foam lying flat about her is in the sea shader
// (render/hullWater.ts), and the long trail astern is a ribbon (wakes.ts).
import { waveHeight } from '../sim/waves';
import { B, V3, scene } from './core';
import { t, windTo, WINDS, windIdx, ocean, sunDir } from './world';
import { SHIPS } from './ship';
import { W } from './weather';
import { hullSheet, hullDrops, burst, sprayTint } from './fx';
import { frothMaterial, WAKE } from '../render/hullWater';
import { TRAIL_GLSL, TRAIL_WGSL } from '../render/trail';
import { FROTH_WGSL } from '../render/oceanGPU';
import { applySky, PAL } from '../render/palette';
import { SKY } from '../render/sky';
import { Q } from '../render/quality';

export const froth = frothMaterial('froth', scene, ocean ? FROTH_WGSL : undefined), frothy = [froth];
/** The same foam, for the trails astern (render/trail.ts). */
export function trailFroth() { const m = frothMaterial('trail', scene, ocean ? FROTH_WGSL : undefined, ocean ? TRAIL_WGSL(WAKE) : TRAIL_GLSL(WAKE), { attributes: ['position'], uniforms: ['now', ...(ocean ? ['L0'] : ['swell', 'swellT'])], samplers: ['trails', ...(ocean ? ['disp0'] : [])] }); frothy.push(m); return m; }

const SLOTS = 4;              // ships with water along their sides: the same four the sea shader has slots for
const NEAR = 380, SPRAY = 320;   // metres from the camera (times her size) that the raised water and the spray are drawn to
const J = 21, R = 7;          // points along each side and across the bow wave
const END = 1.12;             // how far aft it runs, in her lengths
const FJ = Float32Array.from({ length: J }, (_, j) => -.014 + (END + .014) * Math.pow(j / (J - 1), 1.5));   // closer together at the bow
const V = SLOTS * 2 * J * R;
const pos = new Float32Array(V * 3).fill(-50), uvs = new Float32Array(V * 2), col = new Float32Array(V * 4), idx = [];
for (let q = 0; q < SLOTS * 2; q++) for (let j = 0; j < J - 1; j++) for (let r = 0; r < R - 1; r++) { const a = (q * J + j) * R + r; idx.push(a, a + 1, a + R, a + 1, a + R + 1, a + R); }
const mesh = new B.Mesh('hullWash', scene);
{ const vd = new B.VertexData(); Object.assign(vd, { positions: pos, uvs, colors: col, indices: idx }); vd.applyToMesh(mesh, true);
  mesh.material = froth; mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; mesh.doNotSyncBoundingInfo = true; mesh.hasVertexAlpha = true; mesh.alphaIndex = 2; }

const clamp = (x, a, b) => x < a ? a : x > b ? b : x, ss = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
/** Her half-breadth at the waterline, f lengths aft of the stem. The great ships draw in under the counter. */
function beamAt(C, f) { if (f >= 1) return C.halfW(-1) * .5 * Math.max(0, 1.15 - f) / .15; const w = C.halfW(1 - 2 * Math.max(0, f)) * .97; return C.rig === 'ship' ? w * (1 - .8 * ss(.8, .99, f)) : w; }
// this effect's own random numbers
let seed = 4021; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** What she carries from frame to frame: for each side the splash running along her (E) and the level the water stood at. */
function state(s) { return s.wash ??= { K: s.C.L > 28 ? 11 : 8, E: [new Float32Array(12), new Float32Array(12)], rel: [new Float32Array(12), new Float32Array(12)], rate: [new Float32Array(12), new Float32Array(12)], h0: new Float32Array(12), h1: new Float32Array(12), seen: -9, drive: 0 }; }
export function resetWash() { for (const s of SHIPS) s.wash = undefined; }

const at = new V3();
/** Throw one splash of size k (about .3 to 1.5) from the point p on her side: out by (ox, oz), carried on by her way.
 *  low: along her waist it bursts out rather than up, so it breaks against her side and not over her deck. */
function throwSpray(p, k, ox, oz, s, fine, low = 1) {
  const wind = WINDS[windIdx].ms * (.1 + .16 * W.gale), wx = windTo.x * wind, wz = windTo.z * wind, vx = s.vel.x * .55, vz = s.vel.z * .55;
  const up = (1.5 + 2.4 * k) * low, go = 1.2 + 1.3 * k;
  for (let n = rnd() < k - .5 ? 2 : 1; n > 0; n--) {
    const one = burst(hullSheet, p, 1, () => new V3(vx + ox * go * (.5 + rnd()) + wx, up * (.55 + .6 * rnd()), vz + oz * go * (.5 + rnd()) + wz)); if (one) one.s = (.42 + .68 * k) * (.4 + .6 * low); }
  if (fine) burst(hullDrops, p, Math.round(2 + 4 * k * rnd()), () => new V3(vx + ox * go * (.3 + 1.6 * rnd()) + wx * 1.4, up * (.7 + .8 * rnd()), vz + oz * go * (.3 + 1.6 * rnd()) + wz * 1.4));
}

/** Water along one ship's sides, written into slot i of the mesh. Returns how hard her bow is driving into the sea. */
function shipWash(s, i, dt, dist) {
  const C = s.C, S = state(s), K = S.K, Kx = C.seaK[0], Ky = C.seaK[1], L = C.L, fx = Math.sin(s.hdg), fz = Math.cos(s.hdg), sx = fz, sz = -fx;
  const m = s.root.getWorldMatrix().m, v = clamp(s.spd / 4, 0, 1.3), way = Math.max(0, s.spd), fresh = t - S.seen > .5; S.seen = t;
  // the wave her speed alone raises at the bow: near half the height water moving at her speed can climb
  const base = Math.min(1.35, .042 * way * way * (.8 + .2 * Ky));
  const spray = dist < SPRAY * Math.max(1, Math.sqrt(Kx)) && !s.sinking ? Q.cur.spray * ss(SPRAY * 1.5, 60, dist) : 0;
  let bow = 0, bowRate = 0;
  for (let q = 0; q < 2; q++) {
    const sd = q ? 1 : -1, E = S.E[q], rel = S.rel[q], rates = S.rate[q], h0 = S.h0, h1 = S.h1, o = (i * 2 + q) * J * R;
    // the splash already thrown up runs aft as she sails past it, and falls back
    const shift = way * dt / L * (K - 1) / END, fall = Math.exp(-dt * 1.15);
    for (let k = K - 1; k >= 0; k--) { const u = Math.max(0, k - shift), a = Math.floor(u), b = Math.min(K - 1, a + 1); E[k] = fresh ? 0 : (E[a] + (E[b] - E[a]) * (u - a)) * fall; }
    for (let k = 0; k < K; k++) {
      const f = k / (K - 1) * END, lz = C.Z1 - f * L, hw = beamAt(C, f), x0 = sd * (hw + .35), x1 = sd * (hw + Ky * (1.3 + f * 5));
      h0[k] = waveHeight(s.x + fx * lz + sx * x0, s.z + fz * lz + sz * x0, t); h1[k] = waveHeight(s.x + fx * lz + sx * x1, s.z + fz * lz + sz * x1, t);
      const up = h0[k] - (m[1] * sd * hw + m[9] * lz + m[13]);           // the water against her side, above her waterline there
      // (smoothed: on WebGPU the heights are read back from the graphics card every few frames, so they come in steps)
      const rate = rates[k] = fresh || !dt ? 0 : rates[k] + (clamp((up - rel[k]) / dt, -6, 6) - rates[k]) * Math.min(1, dt * 7); rel[k] = up;
      if (k === 0) { bow += up * .5; bowRate += rate * .5; }
      // coming up her side: a splash, strongest at the bow and where she is broad to the sea
      const hit = f < 1 ? Math.min(1.7, Math.max(0, rate - .22) * (f < .2 ? 1.5 : 1)) : 0;
      if (hit > 0 && up > -.75) E[k] = Math.min(1.5, E[k] + hit * dt * 3.2);
      if (spray && hit > .12 && up > -.7) { const n = hit * dt * (f < .2 ? 20 : 15) * spray * Math.sqrt(Kx);
        for (let c = n; c > 0 && rnd() < c; c--) { const ff = clamp(f + (rnd() - .5) * END / (K - 1), .02, .98), z = C.Z1 - ff * L, kk = clamp(hit * .7 + .2 * v, .25, 1.3), w = sd * (beamAt(C, ff) + .15 + .35 * kk);
          at.set(s.x + fx * z + sx * w, h0[k] + .15 + .35 * kk, s.z + fz * z + sz * w);
          // under open gunports it is thrown outward and falls back before it reaches the sills
          const room = C.PORTS && z < C.PORTS.z1 + 1 && z > C.PORTS.z0 - 1 ? m[1] * w + m[5] * C.PORTS.sill + m[9] * z + m[13] - at.y : 9;
          throwSpray(at, kk, sx * sd, sz * sd, s, dist < 160, Math.min(f < .2 ? 1 : .8, clamp(.2 + .45 * room, .2, 1))); } }
    }
    // the bow wave stands higher as she drives into a sea and sinks as her forefoot lifts out of it
    const H = base * clamp(.95 + S.up0 * .45 || .95, .3, 1.35) * (1 + .5 * S.drive);
    let broad = 0;   // her greatest breadth so far: the wave is thrown off from there and does not follow her in to the stern
    const show = ss(NEAR * Math.max(1, Kx * .7), NEAR * .7, dist);
    for (let j = 0; j < J; j++) {
      const f = FJ[j], lz = C.Z1 - f * L, a = Math.max(0, f * L) / Kx, u = clamp(f / END, 0, 1) * (K - 1), k0 = Math.min(K - 2, Math.floor(u)), w = u - k0;
      const hn = h0[k0] + (h0[k0 + 1] - h0[k0]) * w, ho = h1[k0] + (h1[k0 + 1] - h1[k0]) * w, e = E[k0] + (E[k0 + 1] - E[k0]) * w;
      const hw = beamAt(C, f); broad = Math.max(broad, hw);
      const rise = ss(-.014, .05, f), arm = Ky * (.3 + a * .3), band = Ky * (.3 + a * .05), fade = 1 - ss(.72, END, f);
      // ragged along its length, and running with the water rather than with her
      const ax = s.x + fx * lz, az = s.z + fz * lz, rag = 1 + .2 * Math.sin((ax * fx + az * fz) * 1.9 + sd) + .13 * Math.sin((ax * fx + az * fz) * 4.3 + sd * 2.1 + t * 1.7);
      const crest = H * rise * (Math.exp(-f / .24) + .3 * Math.exp(-Math.pow((f - .93) / .08, 2))) * rag;
      let wall = H * rise * .95 * Math.exp(-f / .13) + (e * (.2 + .2 * v) + .05 + .1 * v) * rise * (f < 1 ? 1 : fade) * rag;   // up her planking
      const D = Math.min(1, .5 * v + e * .8 + 1.2 * v * Math.exp(-f / .25)), Dc = Math.min(1, v * v * 1.25 * (1 + .4 * S.drive) * Math.exp(-f / .33));
      // never above her deck, where it would show inside the bulwarks (the spray goes higher)
      const rail = m[1] * sd * hw + m[5] * C.topY(C.sAt(clamp(lz, C.Z0, C.Z1))) + m[9] * lz + m[13] - hn; wall = Math.min(wall, rail - C.DECK_DROP - .05);
      // nor up to the gunports of her lowest tier: it breaks under the sills (before and abaft the guns it climbs freely)
      if (C.PORTS) wall = Math.min(wall, Math.max(.05, m[1] * sd * hw + m[5] * C.PORTS.sill + m[9] * lz + m[13] - hn - .3 + .7 * Math.max(0, lz - C.PORTS.z1 - .8, C.PORTS.z0 - .8 - lz)));
      const flare = .27 * clamp((wall + hn - (m[1] * sd * hw + m[9] * lz + m[13])) / 1.1, 0, 1);   // her side leans out above the water
      const X = [hw - .3, hw + .04 + flare, broad + arm * .42, broad + arm * .82, broad + arm, broad + arm + band * .7, broad + arm + band * 1.8];
      const Y = [Math.min(wall, rail - 1.3), wall, Math.max(crest * .5, wall * .3) + .1 * rise * fade, crest * .86, crest, crest * .38, -.04], Dn = [D, D, D * .6 + Dc * .25, Dc * .95, Dc, Dc * .8, Dc * .35];
      for (let r = 0; r < R; r++) { const p = (o + j * R + r), x = X[r], y = Y[r], mix = clamp((x - hw) / (Ky * (1.3 + f * 5)), 0, 1.2), wx = ax + sx * sd * x, wz = az + sz * sd * x;
        pos[p * 3] = wx; pos[p * 3 + 1] = hn + (ho - hn) * mix + y + .05; pos[p * 3 + 2] = wz;
        uvs[p * 2] = wx - sx * sd * y; uvs[p * 2 + 1] = wz - sz * sd * y;   // the pattern climbs with the water instead of smearing up it
        col[p * 4] = Dn[r]; col[p * 4 + 1] = r === R - 1 ? 0 : clamp(y / .4, 0, .85) * fade; col[p * 4 + 2] = show * (r === R - 1 ? 0 : r === R - 2 ? .75 : 1) * (j === J - 1 ? 0 : 1); col[p * 4 + 3] = clamp(y * .9, 0, 1); }
    }
    // the steady spray off the stem and the crest of the bow wave, more as she drives in
    if (spray && v > .35) { const n = dt * spray * (v * v * 32 + S.drive * v * 95) * Math.sqrt(Kx);
      for (let c = n; c > 0 && rnd() < c; c--) { const f = .01 + .16 * rnd() * rnd(), a = f * L / Kx, w = beamAt(C, f) + Ky * (.1 + a * .28), z = C.Z1 - f * L, kk = clamp(.25 + .35 * v + S.drive * .55, .3, 1.5);
        at.set(s.x + fx * z + sx * sd * w, h0[0] + (h0[1] - h0[0]) * Math.min(1, f * (K - 1) / END) + H * .75, s.z + fz * z + sz * sd * w); throwSpray(at, kk, sx * sd, sz * sd, s, dist < 200); } }
  }
  S.up0 = fresh ? bow : S.up0 + (bow - S.up0) * Math.min(1, dt * 8);
  // driving in: the bow meeting rising water with way on her. Quick to come, a second or so to go
  const want = clamp((Math.max(0, bowRate - .25) * .75 + Math.max(0, bow) * .35) * Math.min(1, v * 1.3), 0, 1.5);
  S.drive += (want - S.drive) * Math.min(1, dt * (want > S.drive ? 7 : 1.1)); if (fresh) S.drive = 0;
  return S.drive;
}

let used = 0;
/** Once a frame. near: the ships nearest the camera, closest first (wakes.ts, the sea shader's slots). Fills drive[i]. */
export function updateWash(dt, near, drive) {
  if (globalThis.__HEADLESS) return;   // the battle lab: nobody is looking
  const cam = scene.activeCamera, cp = cam?.globalPosition; if (!cp) return;
  let n = 0;
  for (let i = 0; i < SLOTS; i++) { const s = near[i], d = s ? Math.hypot(s.x - cp.x, s.y + 4 - cp.y, s.z - cp.z) : 1e9; drive[i] = 0;
    if (s && d < NEAR * Math.max(1, s.C.seaK[0] * .7)) { drive[i] = shipWash(s, i, dt, d); n = i + 1; }
    else if (i < used) pos.fill(-50, i * 2 * J * R * 3, (i + 1) * 2 * J * R * 3); }
  mesh.setEnabled(n > 0 || used > 0); used = n;
  if (mesh.isEnabled()) { mesh.updateVerticesData(B.VertexBuffer.PositionKind, pos, false, false); mesh.updateVerticesData(B.VertexBuffer.UVKind, uvs); mesh.updateVerticesData(B.VertexBuffer.ColorKind, col); }
  for (const m of frothy) { m.setVector3('camPos', cp); m.setVector3('sunDir', sunDir); m.setFloat('time', t); m.setFloat('focus', Math.max(0, (cam.radius || 0) - 150)); applySky(m); m.setTexture('skyAir', SKY.air); m.setTexture('skyCl', SKY.clouds); }
  sprayTint(PAL.foamC, (1.06 + .3 * PAL.nite.x) * (1 - .3 * PAL.storm.x) * (1 + .5 * PAL.storm.z));
}
