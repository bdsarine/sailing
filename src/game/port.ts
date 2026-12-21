// @ts-nocheck
// A Spanish port on the battle's horizon, and the way from the sea battle into the raid ashore.
// Every battle (but the boarding test) has the port of San José somewhere off to one side, away from the Spaniards:
// a hilly island with a town round a bay, a castle and a fort on the headlands either side. Stand in toward her harbour:
// inside RAID_RANGE of it the camera swings in over the town, the screen goes dark and the raid ashore opens with your
// ship standing in from the sea, the boats towing astern and the landing party on deck (land/boats.ts
// startAboard). The battle waits where it was while you raid. When the boats are back (or you give up the raid) you
// are at sea again, standing out from the harbour, with whatever the raid cost you and brought in.
import { $, B, V3, C3, D2R, scene, engine } from './core';
import { P, SHIPS, syncShipPose } from './ship';
import { say } from './hud';
import { camTarget, cam, view, setView } from './camera';
import { pointName, sunDir } from './world';
import { burgundyTex } from './materials';
import { mode, setMode, campaignFight } from './game';
import { camp, save } from '../campaign/state';
import { resetWakes } from './wakes';

/** Within this many metres of the harbour mouth, the raid begins. */
export const RAID_RANGE = 420;
/** The port: its middle (C), the way her harbour faces (f, toward the sea she was sighted from), the harbour (H). */
export const PORT = { name: 'San José', on: false, x: 0, z: 0, fx: 0, fz: 1, hx: 0, hz: 0, R0: 420, ph: [0, 0, 0], raided: false, warned: 0, lock: null, root: null };
let hooks = { land: null };
/** main.ts hands over the raid's entry (land/land.ts start), so this module does not import the land code itself. */
export function portHooks(h) { Object.assign(hooks, h); }

/* ---------- the island's shape ---------- */
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const fract = v => v - Math.floor(v);
const hash = (x, z) => fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453);
function vn(x, z) { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1); return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz; }
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
/** Local frame: a along the harbour's face (toward the sea), b to its right. th: bearing from the face. */
function local(x, z) { const dx = x - PORT.x, dz = z - PORT.z, a = dx * PORT.fx + dz * PORT.fz, b = dx * PORT.fz - dz * PORT.fx; return { a, b, r: Math.hypot(a, b), th: Math.atan2(b, a) }; }
function toWorld(a, b) { return { x: PORT.x + a * PORT.fx + b * PORT.fz, z: PORT.z + a * PORT.fz - b * PORT.fx }; }
/** The shore's distance from the middle at bearing th (0 = the harbour): a wandering round island with a bay bitten out
 *  of its face, between two headlands. */
export function shoreR(th) { const p = PORT.ph;
  return PORT.R0 + 50 * Math.sin(2 * th + p[0]) + 28 * Math.sin(3 * th + p[1]) + 12 * Math.sin(5 * th + p[2]) - 135 * Math.exp(-((th / .42) ** 2)) + 40 * Math.exp(-(((Math.abs(th) - .66) / .16) ** 2)); }
/** Ground height (m above the sea) at a world point. */
export function islandH(x, z) {
  const L = local(x, z), d = shoreR(L.th) - L.r;
  if (d < 0) return Math.max(-14, -2.2 + d * .09);
  let h = Math.min(d * .07, 1.8);
  const hill = (ha, hb, s, k) => k * Math.exp(-(((L.a - ha) ** 2 + (L.b - hb) ** 2) / (2 * s * s)));
  h += (hill(-140, 110, 150, 82) + hill(-60, -170, 130, 64) + hill(150, 240, 80, 30) + hill(150, -240, 80, 26) + hill(330, 270, 60, 22) + hill(330, -270, 60, 18)) * smooth(15, 120, d);
  h += 7 * (vn(x / 55, z / 55) - .5) * smooth(10, 70, d) + 3 * (vn(x / 17, z / 17) - .5) * smooth(20, 60, d);
  // the town's ground round the bay: low and gently rising from the water
  const ta = shoreR(0) - 90, tw = smooth(150, 70, Math.hypot(L.a - ta, L.b * .8));
  return h + (Math.min(d * .06, 1.6) + Math.max(0, d) * .025 - h) * tw;
}

/* ---------- placing it ---------- */
/** A fresh port for a new battle: off to one side, away from where the Spaniards were sighted, with nobody's starting
 *  place on the island. With ?port in the address she lies dead ahead of you, close: for trying the raid quickly. */
export function placePort(enemyBrg, ph) {
  PORT.raided = false; PORT.warned = 0; PORT.lock = null; PORT.on = true;
  PORT.ph = [Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28];
  const near = /[?&]port\b/.test(location.search);
  for (let k = 0; k < 40; k++) {
    let brg, D;
    if (near) { brg = ph; D = 720 + PORT.R0 - 135; }
    else { brg = enemyBrg + Math.PI + (Math.random() < .5 ? -1 : 1) * (.55 + Math.random() * .7); D = 1350 + Math.random() * 350 + k * 25; }
    PORT.x = Math.sin(brg) * D; PORT.z = Math.cos(brg) * D;
    const L = Math.hypot(PORT.x, PORT.z); PORT.fx = -PORT.x / L; PORT.fz = -PORT.z / L;
    if (near) { // move anyone who would start on her out into the sea
      for (const s of SHIPS) { if (s === P) continue; const l = local(s.o.x, s.o.z), R = shoreR(l.th) + 120; if (l.r < R) { const w = toWorld(l.a / (l.r || 1) * R, l.b / (l.r || 1) * R); s.o.x = w.x; s.o.z = w.z; } }
      break; }
    if (SHIPS.every(s => { const l = local(s.o.x, s.o.z); return l.r > shoreR(l.th) + 150; })) break; }
  const H = toWorld(shoreR(0), 0); PORT.hx = H.x; PORT.hz = H.z;
  build();
}
/** No port (the boarding test). */
export function hidePort() { PORT.on = false; if (PORT.root) PORT.root.setEnabled(false); if (tag) tag.hidden = true; }

/* ---------- drawing it ---------- */
let meshes = [];
const MATS = {};
function m(name, r, g, b) { if (MATS[name]) return MATS[name]; const x = new B.StandardMaterial('port_' + name, scene); x.diffuseColor = new C3(r, g, b); x.specularColor = new C3(.03, .03, .03); return MATS[name] = x; }
function build() {
  for (const x of meshes) x.dispose(); meshes = [];
  if (!PORT.root) PORT.root = new B.TransformNode('port', scene);
  PORT.root.setEnabled(true);
  const root = PORT.root, size = 1500, N = 150;
  // the ground: one grid, heights and colours from the shape above; the seabed under it is pushed well down
  const g = B.MeshBuilder.CreateGround('portGround', { width: size, height: size, subdivisions: N, updatable: true }, scene);
  const pos = g.getVerticesData(B.VertexBuffer.PositionKind), col = new Float32Array(pos.length / 3 * 4), H = new Float32Array(pos.length / 3);
  for (let i = 0; i < pos.length; i += 3) { const x = pos[i] + PORT.x, z = pos[i + 2] + PORT.z, h = islandH(x, z); H[i / 3] = h; pos[i + 1] = h < -1.5 ? Math.min(h, -6) : h; }
  const idx = g.getIndices(), nrm = new Float32Array(pos.length); B.VertexData.ComputeNormals(pos, idx, nrm);
  for (let i = 0; i < H.length; i++) { const x = pos[i * 3] + PORT.x, z = pos[i * 3 + 2] + PORT.z, h = H[i], up = nrm[i * 3 + 1], n = vn(x / 23, z / 23), L = local(x, z), d = shoreR(L.th) - L.r;
    let c;
    if (h < .35) c = [.6, .55, .43];
    else if (h < 2.6 && d < 45) c = [.86, .79, .62];
    else { const town = smooth(150, 80, Math.hypot(L.a - (shoreR(0) - 90), L.b * .8)), jungle = smooth(.35, .7, n) * smooth(3, 25, h);
      c = [.36 - .14 * jungle, .47 - .13 * jungle, .2 - .07 * jungle];
      if (town > 0) c = c.map((v, k) => v + ([.62, .55, .42][k] - v) * town * .75);
      const rock = smooth(.8, .62, up); c = c.map((v, k) => v + ([.6, .56, .48][k] - v) * rock); }
    col.set([c[0], c[1], c[2], 1], i * 4); }
  g.updateVerticesData(B.VertexBuffer.PositionKind, pos); g.setVerticesData(B.VertexBuffer.NormalKind, nrm); g.setVerticesData(B.VertexBuffer.ColorKind, col);
  // only the island and its shallows: drop the triangles that lie wholly out under the sea (beyond the battle's patch of
  // sea mesh they would show as a flat sandy plain at the horizon)
  { const keep = []; for (let i = 0; i < idx.length; i += 3) if (H[idx[i]] > -4 || H[idx[i + 1]] > -4 || H[idx[i + 2]] > -4) keep.push(idx[i], idx[i + 1], idx[i + 2]); g.setIndices(keep); }
  g.material = m('ground', 1, 1, 1); g.parent = root; g.position.set(PORT.x, 0, PORT.z); g.isPickable = false; meshes.push(g);
  // the town: whitewashed and ochre houses with tiled roofs, in rows along the bay; the church above the quay
  const walls = B.MeshBuilder.CreateBox('portWall', { size: 1 }, scene), roofs = prism('portRoof');
  walls.material = m('wall', 1, 1, 1); roofs.material = m('roof', 1, 1, 1); roofs.material.backFaceCulling = false; roofs.material.twoSidedLighting = true; walls.parent = roofs.parent = root; meshes.push(walls, roofs);
  const WM = [], WC = [], RM = [], RC = [];
  const yawF = Math.atan2(PORT.fx, PORT.fz);
  const house = (x, z, w, d, h, yaw, wc, rc) => { const y = islandH(x, z);
    WM.push(...B.Matrix.Compose(new V3(w, h + 2, d), B.Quaternion.RotationYawPitchRoll(yaw, 0, 0), new V3(x, y + h / 2 - 1, z)).asArray()); WC.push(...wc, 1);
    RM.push(...B.Matrix.Compose(new V3(w + .8, Math.min(w, d) * .38, d + .8), B.Quaternion.RotationYawPitchRoll(yaw, 0, 0), new V3(x, y + h, z)).asArray()); RC.push(...rc, 1); };
  const WALL = [[.93, .9, .84], [.9, .84, .7], [.86, .74, .55], [.95, .93, .88], [.8, .66, .5]], ROOF = [[.62, .3, .2], [.7, .36, .24], [.55, .27, .19]];
  let n = 0;
  for (let row = 0; row < 6; row++) for (let th = -.42; th <= .42; th += .028 + Math.random() * .012) {
    const r = shoreR(th) - 26 - row * (19 + Math.random() * 3), a = Math.cos(th) * r, b = Math.sin(th) * r;
    if (Math.abs(b) < 14 && row < 2) continue;   // the plaza and the street up from the quay
    const p = toWorld(a, b), h0 = islandH(p.x, p.z); if (h0 < 1 || h0 > 22 || Math.random() < .12) continue;
    const w = 7 + Math.random() * 5, d = 6 + Math.random() * 4, h = row < 2 && Math.random() < .5 ? 7 + Math.random() * 2 : 4 + Math.random() * 1.5;
    house(p.x, p.z, w, d, h, yawF + th * .8 + (Math.random() - .5) * .1, WALL[Math.floor(Math.random() * WALL.length)], ROOF[Math.floor(Math.random() * ROOF.length)]); n++; }
  // the church: a long nave and a bell tower, at the head of the street from the quay
  { const p = toWorld(shoreR(0) - 95, 0); house(p.x, p.z, 13, 30, 11, yawF, [.95, .93, .87], [.58, .3, .21]);
    const t = toWorld(shoreR(0) - 78, 10); house(t.x, t.z, 7, 7, 26, yawF, [.94, .92, .86], [.6, .3, .2]); }
  thin(walls, WM, WC); thin(roofs, RM, RC);
  // the quay and the mole out from the plaza
  { const q = B.MeshBuilder.CreateBox('portQuay', { width: 9, height: 3, depth: 60 }, scene), p = toWorld(shoreR(0) + 22, 0);
    q.position.set(p.x, .4, p.z); q.rotation.y = yawF; q.material = m('stone', .66, .62, .54); q.parent = root; meshes.push(q); }
  // the castle on the left headland and the fort on the right: low stone walls with bastions, the Spanish colours over them
  for (const [th, s] of [[.66, 1], [-.66, .8]]) { const r = shoreR(th) - 34 * s, c = toWorld(Math.cos(th) * r, Math.sin(th) * r), y = islandH(c.x, c.z);
    const fort = B.MeshBuilder.CreateBox('portFort', { width: 46 * s, height: 9, depth: 46 * s }, scene); fort.position.set(c.x, y + 1.5, c.z); fort.rotation.y = yawF + th;
    fort.material = m('fortStone', .7, .66, .57); fort.parent = root; meshes.push(fort);
    for (let k = 0; k < 4; k++) { const ang = yawF + th + Math.PI / 4 + k * Math.PI / 2, bx = c.x + Math.sin(ang) * 33 * s, bz = c.z + Math.cos(ang) * 33 * s;
      const bas = B.MeshBuilder.CreateBox('portBastion', { width: 15 * s, height: 9, depth: 15 * s }, scene); bas.position.set(bx, Math.max(y, islandH(bx, bz)) + 1.5, bz); bas.rotation.y = ang + Math.PI / 4;
      bas.material = fort.material; bas.parent = root; meshes.push(bas); }
    const keep = B.MeshBuilder.CreateBox('portKeep', { width: 14 * s, height: 16, depth: 14 * s }, scene); keep.position.set(c.x, y + 5, c.z); keep.rotation.y = yawF + th; keep.material = fort.material; keep.parent = root; meshes.push(keep);
    const pole = B.MeshBuilder.CreateCylinder('portPole', { height: 14, diameter: .35, tessellation: 6 }, scene); pole.position.set(c.x, y + 20, c.z); pole.material = m('pole', .3, .25, .2); pole.parent = root; meshes.push(pole);
    const flag = B.MeshBuilder.CreatePlane('portFlag', { width: 7, height: 5, sideOrientation: B.Mesh.DOUBLESIDE }, scene); flag.position.set(c.x + Math.sin(yawF + 1.2) * 3.6, y + 24.5, c.z + Math.cos(yawF + 1.2) * 3.6);
    flag.rotation.y = yawF + 1.2 + Math.PI / 2; const fm = m('flag', 1, 1, 1); fm.diffuseTexture = burgundyTex; fm.backFaceCulling = false; flag.material = fm; flag.parent = root; meshes.push(flag); }
  // the woods over the hills: rounded crowns of trees, palms' heads along the shore
  { const tree = B.MeshBuilder.CreateIcoSphere('portTree', { radius: .5, subdivisions: 1 }, scene); tree.material = m('tree', 1, 1, 1); tree.parent = root; meshes.push(tree);
    const TM = [], TC = [];
    for (let i = 0; i < 5000 && TM.length < 16 * 900; i++) { const a = (Math.random() - .5) * 1300, b = (Math.random() - .5) * 1300, p = toWorld(a, b), L = local(p.x, p.z), d = shoreR(L.th) - L.r, h = islandH(p.x, p.z);
      if (d < 12 || h < 2) continue;
      if (smooth(170, 100, Math.hypot(L.a - (shoreR(0) - 90), L.b * .8)) > .2) continue;
      if (vn(p.x / 23, p.z / 23) < .32 && d > 45) continue;
      const palm = d < 45, s = palm ? 5 + Math.random() * 2 : 8 + Math.random() * 7;
      TM.push(...B.Matrix.Compose(new V3(s, s * (palm ? .55 : .8), s), B.Quaternion.Identity(), new V3(p.x, h + (palm ? 9 : s * .3), p.z)).asArray());
      const k = .8 + Math.random() * .35; TC.push(.15 * k, (palm ? .32 : .27) * k, .1 * k, 1); }
    thin(tree, TM, TC); }
  for (const x of meshes) { x.isPickable = false; x.freezeWorldMatrix(); }
  return n;
}
/** A roof: a ridge along x, eaves at y = 0, a metre wide, deep and high, flat shaded. */
function prism(name) {
  const p = [-.5, 0, -.5, .5, 0, -.5, .5, 1, 0, -.5, 1, 0, .5, 0, .5, -.5, 0, .5, -.5, 1, 0, .5, 1, 0, -.5, 0, -.5, -.5, 1, 0, -.5, 0, .5, .5, 0, -.5, .5, 0, .5, .5, 1, 0];
  const i = [0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6, 8, 10, 9, 11, 13, 12];
  const vd = new B.VertexData(); vd.positions = p; vd.indices = i; const nn = []; B.VertexData.ComputeNormals(p, i, nn); vd.normals = nn;
  const mesh = new B.Mesh(name, scene); vd.applyToMesh(mesh); mesh.material = null; return mesh;
}
function thin(mesh, M, C) { if (!M.length) { mesh.setEnabled(false); return; } mesh.thinInstanceSetBuffer('matrix', new Float32Array(M), 16, true); mesh.thinInstanceSetBuffer('color', new Float32Array(C), 4, true); }

/* ---------- each step of the battle ---------- */
let tag = null, fade = null, wasView = 0;
function tagEl() { if (tag) return tag; tag = document.createElement('div'); tag.id = 'porttag';
  Object.assign(tag.style, { position: 'fixed', left: '0', top: '0', transform: 'translate(-50%,-100%)', pointerEvents: 'none', font: '600 13px/1.25 Georgia, serif', color: '#f3e6c4',
    textShadow: '0 1px 3px #000, 0 0 8px rgba(0,0,0,.6)', textAlign: 'center', whiteSpace: 'nowrap', zIndex: 4 });
  document.body.append(tag); return tag; }
function fadeEl() { if (fade) return fade; fade = document.createElement('div'); fade.id = 'seafade';
  Object.assign(fade.style, { position: 'fixed', inset: '0', background: '#05080c', opacity: '0', transition: 'opacity .9s ease', pointerEvents: 'none', zIndex: 60,
    display: 'flex', alignItems: 'center', justifyContent: 'center', font: 'italic 22px Georgia, serif', color: '#e9dcb8', letterSpacing: '.04em' });
  document.body.append(fade); return fade; }
/** Show or hide the port's label (hidden whenever the battle is not on screen). */
export function portTag(on) { if (tag) tag.hidden = !on; }
export function setFade(on, text = '') { const f = fadeEl(); f.textContent = text; f.style.pointerEvents = on ? 'auto' : 'none'; f.style.opacity = on ? '1' : '0'; }
/** How far the harbour is (metres) from where you are, and which way. */
export const harbourDist = () => Math.hypot(P.x - PORT.hx, P.z - PORT.hz);
const _p = new V3(), _o = new V3();
/** The port's label over her harbour, with the distance; and the raid's trigger. Called every battle step from main.ts. */
export function stepPort(dt, ctx) {
  if (!PORT.on) { if (tag) tag.hidden = true; return; }
  for (const s of SHIPS) ground(s);
  const d = harbourDist();
  const el = tagEl(); el.hidden = mode !== 'battle'; PORT.d = d;
  if (PORT.lock) { lockStep(dt); return; }
  if (PORT.raided || ctx.ended || ctx.board || P.sinking || P.struck || P.gone) return;
  if (d < 1250 && PORT.warned < 1) { PORT.warned = 1; say(`${PORT.name} is ${(d / 1000).toFixed(1)} km off. Stand in within ${RAID_RANGE} m of her harbour and the boats go away.`); }
  if (d < RAID_RANGE) beginLock();
}
/** Her label over the harbour, with the distance: placed after each frame is drawn, with that frame's camera. */
function placeTag() {
  const el = tag, d = PORT.d || harbourDist(); if (!el || el.hidden || !PORT.on) return;
  { _p.set(PORT.hx, 34, PORT.hz); const vp = scene.activeCamera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight());
    const s = V3.Project(_p, B.Matrix.IdentityReadOnly, scene.getTransformMatrix(), vp), k = engine.getHardwareScalingLevel();
    const fw = scene.activeCamera.getDirection(B.Axis.Z); _o.copyFrom(_p).subtractInPlace(scene.activeCamera.globalPosition);
    if (V3.Dot(fw, _o) < 0 || s.z > 1) el.style.display = 'none';
    else { el.style.display = ''; el.style.left = s.x * k + 'px'; el.style.top = s.y * k + 'px';
      el.innerHTML = `${PORT.name}${PORT.raided ? ' <i style="font-weight:400">(sacked)</i>' : ''}<br><span style="font-weight:400;font-size:12px;opacity:.85">${d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m'}${!PORT.raided && d < 1400 ? ' · raid inside ' + RAID_RANGE + ' m' : ''}</span>`; } }
}
scene.onAfterRenderObservable.add(() => { if (mode === 'battle') try { placeTag(); } catch (e) { /* a label is not worth a broken frame */ } });
/** Keep every ship off the island: a ship that stands in too close is pushed back out, losing her way. */
function ground(s) {
  if (s.gone) return; const L = local(s.x, s.z); if (L.r > PORT.R0 + 200) return;
  const R = shoreR(L.th) + 26 + (s.C.BEAM || 3); if (L.r >= R) return;
  const w = toWorld(L.a / (L.r || 1) * R, L.b / (L.r || 1) * R); s.x = w.x; s.z = w.z; s.spd *= .9; syncShipPose(s);
  if (s === P && performance.now() - (ground.t || 0) > 6000) { ground.t = performance.now(); say('Shoal water under her forefoot! Bear away.', true); }
}

/* ---------- into the raid, and back ---------- */
function beginLock() {
  PORT.lock = { t: 0, handed: false }; wasView = view; if (view !== 3) setView(3);
  say(`Standing in for ${PORT.name}. Clear away the boats!`);
}
function lockStep(dt) {
  const L = PORT.lock; L.t += dt;
  // the camera swings round from the sea and in over the harbour and the town
  const mx = (P.x + PORT.hx) / 2, mz = (P.z + PORT.hz) / 2, k = Math.min(1, dt * 1.4);
  camTarget.position.x += (mx - camTarget.position.x) * k; camTarget.position.z += (mz - camTarget.position.z) * k; camTarget.position.y += (12 - camTarget.position.y) * k;
  const want = Math.atan2(PORT.fz, PORT.fx) + .45;
  cam.alpha += wrapA(want - cam.alpha) * k; cam.beta += (1.2 - cam.beta) * k; cam.radius += (300 - cam.radius) * k;
  if (L.t > 2 && !L.faded) { L.faded = true; setFade(true, 'The boats go away for ' + PORT.name + '…'); }
  if (L.t > 3 && !L.handed) { L.handed = true; enterRaid(); }
}
function enterRaid() {
  if (!hooks.land) { PORT.lock = null; setFade(false); return; }
  // The landing party depends on her surviving crew. Only losses are debited on return.
  try { hooks.land({ sea: { port: PORT.name, ship: P.Name, cls: P.C.kind, crew: P.crew, onReturn: backToSea, onReady: () => setFade(false) } }); }
  catch (e) { console.error(e); PORT.lock = null; setMode('battle'); setFade(false); return; }
}
/** The raid is over: back at sea, standing out from the harbour, with what it cost and brought. */
function backToSea(r) {
  setFade(true, 'Back aboard…');
  setTimeout(() => {
    setMode('battle'); PORT.lock = null; PORT.raided = true;
    // she stands out from the harbour, clear of the shoals, heading for the open sea
    const out = shoreR(0) + RAID_RANGE + 80, w = toWorld(out, 0); P.x = w.x; P.z = w.z; P.hdg = Math.atan2(PORT.fx, PORT.fz); P.spd = Math.min(P.spd || 0, 3);
    syncShipPose(P);
    const lost = r ? r.dead + r.left : 0; P.crew = Math.max(1, P.crew - lost);
    if (r && campaignFight) { camp.gold = (camp.gold || 0) + r.banked; save(); }
    resetWakes(); setView(wasView === 3 ? 3 : wasView); camTarget.position.set(P.x, 9, P.z);
    dispatchEvent(new Event('resize'));   // main.ts sets the battle's render scale again (the raid sets its own)
    setFade(false);
    if (r) say(r.banked ? `The boats are back from ${PORT.name} with ${Math.round(r.banked).toLocaleString('en')} pieces of eight.${lost ? ` ${lost} men lost.` : ''}` : `The boats are back from ${PORT.name} with nothing.${lost ? ` ${lost} men lost.` : ''}`, !r.banked);
  }, 400);
}
/** For tests and the dev console: put her just outside the harbour, standing in. */
export function nearHarbour(dist = RAID_RANGE + 60) { const w = toWorld(shoreR(0) + dist, 0); P.x = w.x; P.z = w.z; P.hdg = Math.atan2(-PORT.fx, -PORT.fz); }
export const portInfo = () => ({ ...PORT, root: undefined, lock: PORT.lock && { ...PORT.lock }, dist: harbourDist(), bearing: pointName(Math.atan2(PORT.hx - P.x, PORT.hz - P.z)) });
