// @ts-nocheck
// Ships on the water: the foam trail each hull leaves astern (laid on the swell by the graphics card: render/trail.ts), and the hulls the sea shader
// is told about (to keep water out of them and draw the froth around them). The water raised at the bow and along the
// sides, and the spray, are in wash.ts.
import { waveVec, openness } from '../sim/waves';
import { B, V3, scene } from './core';
import { t, ocean, setSeaShips } from './world';
import { SHIPS } from './ship';
import { trailFroth, updateWash, resetWash } from './wash';
import { trailMesh, N, EACH, ROOM } from '../render/trail';

const STEP = 2.6;   // metres between a trail's points
const trails = new Map(), T = new Float32Array((N * EACH + 1) * ROOM * 4), ROW = (N * EACH + 1) * 4, quiet = !!globalThis.__HEADLESS;
/** All the trails are one mesh (render/trail.ts): a row of this picture to each ship. */
const tex = quiet ? null : new B.RawTexture(T, N * EACH + 1, ROOM, B.Constants.TEXTUREFORMAT_RGBA, scene, false, false, B.Texture.NEAREST_SAMPLINGMODE, B.Constants.TEXTURETYPE_FLOAT);
const mat = quiet ? null : trailFroth(), mesh = quiet ? null : trailMesh(scene); if (mesh) { mesh.material = mat; mat.setTexture('trails', tex); }
const swell = [], swellT = new Float32Array(8);
function trailFor(s) { let tr = trails.get(s); if (!tr) trails.set(s, tr = { pts: [], row: trails.size % ROOM, odo: 0, ph: Math.random() * 100 }); return tr; }   // pts: newest first: { x, z, sx, sz (unit side), sp (speed when laid), t (time laid), odo, open (how much of the sea's height comes in there) }
export function resetWakes() { for (const tr of trails.values()) tr.pts.length = 0; resetWash(); }
/** Point j of trail P: the way across her course there, and how tight it turns: taken from the points about it (x, z), not from the heading she had: turning slowly, her stern swings sideways,
 *  and strips laid across her old heading crossed and folded over one another in hard bright edges. R: no broader than the bend allows. */
function course(P, j, o) { const L = P.length, a = P[Math.max(0, j - 2)], b = P[Math.min(L - 1, j + 2)], c = P[j]; let tx = a.x - b.x, tz = a.z - b.z; const l = Math.hypot(tx, tz);
  if (l < .3) { o[0] = c.sx; o[1] = c.sz; o[2] = 1e9; return; } tx /= l; tz /= l; o[0] = tz; o[1] = -tx;
  const a1 = Math.atan2(a.x - c.x, a.z - c.z), a2 = Math.atan2(c.x - b.x, c.z - b.z), bend = Math.abs(Math.atan2(Math.sin(a1 - a2), Math.cos(a1 - a2))); o[2] = bend > 1e-3 ? l / 2 / bend : 1e9; }
const way = [0, 0, 0];
/** Write point j of ship row's trail down for the card. */
function lay(P, j, row) { const o = row * ROW + j * EACH * 4, p = P[j]; course(P, j, way); T[o] = p.x; T[o + 1] = p.z; T[o + 2] = p.t - base; T[o + 3] = p.odo; T[o + 4] = way[0]; T[o + 5] = way[1]; T[o + 6] = way[2]; T[o + 7] = p.sp; T[o + 8] = p.open; T[o + 9] = 1; }
let base = 0;   // (the card's numbers are short: its clock begins anew with each battle)

const drive = new Float32Array(4), ships = new Float32Array(16), shipsK = new Float32Array(16);
/** Once a frame, after the ships have moved. */
export function updateWakes(dt) {
  // the sea shader has four ship slots (foam at the hull, no sea inside her): they go to the four ships nearest the
  // camera, the only ones close enough for it to show; every ship keeps her own trail
  const cp = scene.activeCamera?.globalPosition, near = SHIPS.filter(s => !s.gone && !(s.sinking && s.y < -.4 - s.C.deckAt((s.C.Z0 + s.C.Z1) / 2))).sort((a, b) => cp ? Math.hypot(a.x - cp.x, a.z - cp.z) - Math.hypot(b.x - cp.x, b.z - cp.z) : 0).slice(0, 4);
  updateWash(dt, near, drive);
  ships.fill(0); for (let i = 0; i < 4; i++) { const s = near[i]; ships.set(s ? [s.x, s.z, s.hdg, s.sinking ? 0 : s.spd] : [1e6, 1e6, 0, 0], i * 4); shipsK.set(s ? [...s.C.seaK, drive[i]] : [1, 1, .7, 0], i * 4); }
  if (!quiet) layTrails();
  setSeaShips(ships, shipsK);
}
function layTrails() {
  if (Math.abs(t - base) > 600 || t < base) { base = t; for (const tr of trails.values()) tr.stale = true; }
  for (const s of SHIPS) { const tr = trailFor(s), P = tr.pts, st = -s.C.Z0 - .2, fx = Math.sin(s.hdg), fz = Math.cos(s.hdg), sx = s.x - fx * st, sz = s.z - fz * st, last = P[0], on = !s.gone; let all = tr.stale; tr.stale = false;
    // lay a new point under the transom every STEP metres sailed
    const gone = last ? Math.hypot(sx - last.lx, sz - last.lz) : 0;
    if (on && (!last || gone >= STEP)) { if (last) { tr.odo += gone; last.x = last.lx; last.z = last.lz; } P.unshift({ x: sx, z: sz, lx: sx, lz: sz, sx: fz, sz: -fx, sp: s.spd, t, odo: tr.odo, open: openness(sx, sz) }); if (P.length > N) P.pop(); all = true; }
    const o = tr.row * ROW, n = P.length; if (!n) { if (tr.n) for (let j = 0; j < N; j++) T[o + j * EACH * 4 + 9] = 0; tr.n = 0; continue; }
    if (on) { P[0].x = sx; P[0].z = sz; } else { P[0].x = P[0].lx; P[0].z = P[0].lz; }   // (the newest goes with her: it lies right under the stern, so the trail starts at the hull)
    for (let j = 0; j < (all ? n : Math.min(n, 3)); j++) lay(P, j, tr.row); if (all) for (let j = n; j < N; j++) { const e = o + j * EACH * 4; T.copyWithin(e, o + (n - 1) * EACH * 4, o + n * EACH * 4); T[e + 9] = 0; } tr.n = n;
    const e = o + N * EACH * 4; T[e] = sx; T[e + 1] = sz; T[e + 2] = s.C.seaK[1]; T[e + 3] = tr.ph; }
  tex.update(T); mat.setFloat('now', t - base);
  if (ocean) { mat.setTexture('disp0', ocean.swellMap); mat.setFloat('L0', ocean.L[0]); }
  else { for (let i = 0; i < 5; i++) { const k = 2 * Math.PI / waveVec[i * 4 + 3], v = Math.sqrt(9.8 * k) * t; swell.splice(i * 4, 4, waveVec[i * 4], waveVec[i * 4 + 1], waveVec[i * 4 + 2] / k, k); swellT[i] = v - Math.floor(v / TAU) * TAU; } mat.setArray4('swell', swell); mat.setArray4('swellT', Array.from(swellT)); }
}
const TAU = Math.PI * 2;
