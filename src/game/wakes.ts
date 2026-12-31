// @ts-nocheck
// Ships on the water: the foam trail each hull leaves astern (a ribbon laid on the swell), and the hulls the sea shader
// is told about (to keep water out of them and draw the froth around them). The water raised at the bow and along the
// sides, and the spray, are in wash.ts.
import { waveHeight } from '../sim/waves';
import { B, V3, scene } from './core';
import { t, setSeaShips } from './world';
import { SHIPS } from './ship';
import { froth, updateWash, resetWash } from './wash';
import { WAKE } from '../render/hullWater';

const N = 70, STEP = 2.6, LIFE = 55; // trail points, metres between them, seconds a trail lasts

// the trail is laid as several strips side by side, so it rides the swell across its width as well as along it, and
// fades to nothing at its edges (a soft, ragged margin rather than a ruled line)
const ACROSS = [-1, -.6, -.25, 0, .25, .6, 1];
const edgeA = u => Math.pow(Math.max(0, 1 - u * u), 1.6);
// smooth wander along the trail (metres sailed): the wash meanders and breathes, never a straight band
const wander = (o, ph) => Math.sin(o * .083 + ph) * .6 + Math.sin(o * .21 + ph * 1.7) * .3 + Math.sin(o * .47 + ph * 2.3) * .1;
const trails = new Map();
function trailFor(s) {
  let tr = trails.get(s); if (tr) return tr;
  const pts = []; // newest first: { x, z, sx, sz (unit side), sp (speed when laid), t (time laid) }
  const paths = ACROSS.map(() => { const P = []; for (let i = 0; i < N; i++) P.push(new V3(s.x, -50, s.z)); return P; });
  const mesh = B.MeshBuilder.CreateRibbon('wake', { pathArray: paths, updatable: true }, scene);
  mesh.material = froth; mesh.alphaIndex = 1; mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; mesh.hasVertexAlpha = true;
  const cols = new Float32Array(N * ACROSS.length * 4); mesh.setVerticesData(B.VertexBuffer.ColorKind, cols, true, 4);
  const uvs = new Float32Array(N * ACROSS.length * 2); mesh.setVerticesData(B.VertexBuffer.UVKind, uvs, true, 2);
  // positions are written straight into one buffer each frame (no ribbon rebuild, no new arrays) so ten trails cost no garbage or hitches
  const pos = new Float32Array(N * ACROSS.length * 3); mesh.setVerticesData(B.VertexBuffer.PositionKind, pos, true, 3);
  mesh.refreshBoundingInfo(); mesh.doNotSyncBoundingInfo = true;
  tr = { pts, paths, mesh, cols, uvs, pos, odo: 0, ph: Math.random() * 100 }; trails.set(s, tr); return tr;
}
export function resetWakes() { for (const tr of trails.values()) tr.pts.length = 0; resetWash(); }

const drive = new Float32Array(4), ships = new Float32Array(16), shipsK = new Float32Array(16);
/** Once a frame, after the ships have moved. */
export function updateWakes(dt) {
  // the sea shader has four ship slots (foam at the hull, no sea inside her): they go to the four ships nearest the
  // camera, the only ones close enough for it to show; every ship keeps her own trail
  const cp = scene.activeCamera?.globalPosition, near = SHIPS.filter(s => !s.gone && !(s.sinking && s.y < -.4 - s.C.deckAt((s.C.Z0 + s.C.Z1) / 2))).sort((a, b) => cp ? Math.hypot(a.x - cp.x, a.z - cp.z) - Math.hypot(b.x - cp.x, b.z - cp.z) : 0).slice(0, 4);
  updateWash(dt, near, drive);
  ships.fill(0); for (let i = 0; i < 4; i++) { const s = near[i]; ships.set(s ? [s.x, s.z, s.hdg, s.sinking ? 0 : s.spd] : [1e6, 1e6, 0, 0], i * 4); shipsK.set(s ? [...s.C.seaK, drive[i]] : [1, 1, .7, 0], i * 4); }
  SHIPS.forEach((s, i) => {
    const on = !s.gone;
    const st = -s.C.Z0 - .2;
    const tr = trailFor(s), fx = Math.sin(s.hdg), fz = Math.cos(s.hdg);
    // lay a new point under the transom every STEP metres sailed
    const sx = s.x - fx * st, sz = s.z - fz * st, last = tr.pts[0];
    if (on && (!last || Math.hypot(sx - last.x, sz - last.z) >= STEP)) {
      if (last) tr.odo += Math.hypot(sx - last.x, sz - last.z);
      tr.pts.unshift({ x: sx, z: sz, sx: fz, sz: -fx, sp: s.spd, t, odo: tr.odo }); if (tr.pts.length > N) tr.pts.pop(); }
    // rebuild the ribbon: it widens and fades with age, and rides the swell
    const P = tr.pts; let k = 0;
    // the trail's own course: its centre points (the first under the stern now), and from them the direction it runs
    // and how tightly it curves. The width is laid across that course (not across the heading she had when the point
    // was laid), and narrowed where the curve is tighter than the trail is wide: turning slowly, her stern swings
    // sideways, and strips laid across her old heading crossed and folded over one another in hard bright edges.
    const L = Math.min(N, P.length), cx = tr.cx || (tr.cx = new Float32Array(N)), cz = tr.cz || (tr.cz = new Float32Array(N));
    for (let j = 0; j < L; j++) { cx[j] = j === 0 && on ? sx : P[j].x; cz[j] = j === 0 && on ? sz : P[j].z; }
    const course = (j, o) => { const a = Math.max(0, j - 2), b = Math.min(L - 1, j + 2); let tx = cx[a] - cx[b], tz = cz[a] - cz[b], l = Math.hypot(tx, tz);
      if (l < .3) { o.sx = P[Math.min(j, L - 1)].sx; o.sz = P[Math.min(j, L - 1)].sz; o.R = 1e9; return; }
      tx /= l; tz /= l; o.sx = tz; o.sz = -tx;
      // turning radius from the bend between the stretch ahead of this point and the one behind it
      const a1 = Math.atan2(cx[a] - cx[j], cz[a] - cz[j]), a2 = Math.atan2(cx[j] - cx[b], cz[j] - cz[b]);
      const bend = Math.abs(Math.atan2(Math.sin(a1 - a2), Math.cos(a1 - a2))), span = Math.hypot(cx[a] - cx[b], cz[a] - cz[b]) / 2;
      o.R = bend > 1e-3 ? span / bend : 1e9; };
    const cr = tr.cr || (tr.cr = { sx: 0, sz: 0, R: 1e9 });
    for (let j = 0; j < N; j++) { const p = P[Math.min(j, P.length - 1)];
      if (!p) { for (let r = 0; r < ACROSS.length; r++) { const pi = (r * N + j) * 3; tr.pos[pi] = s.x; tr.pos[pi + 1] = -50; tr.pos[pi + 2] = s.z; } continue; }
      const age = t - p.t, live = j < P.length ? Math.max(0, 1 - age / LIFE) : 0;
      // faded out (or not laid yet): park it under the water, no wave sampling
      if (live <= 0) { for (let r = 0; r < ACROSS.length; r++) { const pi = (r * N + j) * 3; tr.pos[pi] = p.x; tr.pos[pi + 1] = -50; tr.pos[pi + 2] = p.z; tr.cols[(r * N + j) * 4] = 0; } continue; }
      // wider as it ages and spreads; its width breathes and its middle wanders a little, more the older it is
      course(Math.min(j, L - 1), cr); const ssx = cr.sx, ssz = cr.sz;
      const breathe = 1 + .28 * wander(p.odo, tr.ph + 11), w = Math.min((1.6 + age * .14 + p.sp * .25) * s.C.seaK[1] * breathe, cr.R * .8);
      const drift = wander(p.odo, tr.ph) * Math.min(1, j / 6) * (.5 + age * .05) * s.C.seaK[1];
      // the first point sits right under the stern, so the trail starts at the hull
      const x = cx[Math.min(j, L - 1)] + ssx * drift, z = cz[Math.min(j, L - 1)] + ssz * drift;
      // fade in over the first dozen metres astern (the churn under her counter takes over there), so the trail has no
      // hard start line across it
      const fromStern = j === 0 ? 0 : Math.hypot(p.x - sx, p.z - sz) / s.C.seaK[1], ramp = Math.min(1, fromStern / 14);
      const a = Math.min(1, p.sp / 3.2) * live * live * ramp * ramp * (3 - 2 * ramp) * .6 * WAKE;
      // ragged edges: each side's reach wavers on its own
      const reachL = 1 + .22 * wander(p.odo * 1.9, tr.ph + 3), reachR = 1 + .22 * wander(p.odo * 1.9, tr.ph + 7);
      // the swell sampled once at the middle and across the trail at its two quarter points; the strips between follow
      // a smooth curve through them (sampling every vertex cost ~7 ms a frame with ten ships)
      const hq = w * .5, hm = waveHeight(x, z, t), hl = waveHeight(x - ssx * hq, z - ssz * hq, t), hr = waveHeight(x + ssx * hq, z + ssz * hq, t);
      for (let r = 0; r < ACROSS.length; r++) { const u = ACROSS[r], ww = w * u * (u < 0 ? reachL : reachR), px = x + ssx * ww, pz = z + ssz * ww;
        const v = u * 2, h = hm + v * (hr - hl) * .5 + v * v * ((hr + hl) * .5 - hm);   // quadratic through left, middle, right
        const pi = (r * N + j) * 3; tr.pos[pi] = px; tr.pos[pi + 1] = h + .06; tr.pos[pi + 2] = pz;
        const ci = (r * N + j) * 4; tr.cols[ci] = a * edgeA(u); tr.cols[ci + 1] = 0; tr.cols[ci + 2] = 1; tr.cols[ci + 3] = 0;
        const ui = (r * N + j) * 2; tr.uvs[ui] = px; tr.uvs[ui + 1] = pz; }
      k++; }
    tr.mesh.updateVerticesData(B.VertexBuffer.PositionKind, tr.pos, false, false); tr.mesh.updateVerticesData(B.VertexBuffer.ColorKind, tr.cols); tr.mesh.updateVerticesData(B.VertexBuffer.UVKind, tr.uvs);
  });
  setSeaShips(ships, shipsK);
}
