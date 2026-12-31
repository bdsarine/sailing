// @ts-nocheck
// The ship rig (three masts, square sails on fore and main, lateen mizzen, spritsail and sprit topsail): used by
// classes with rig: 'ship' (the man-of-war, hulls.ts MANOFWAR, numbers in manofwar.json; and the c.1760 frigate and 74,
// frigate.json / seventyfour.json). What the 1760 ships add is all driven by fields the man-of-war's JSON lacks, so her rig
// is built exactly as before: BOWSPRIT.jibboom (the jib-boom, its stays and guys), HEADSAILS (jib and fore topmast
// staysail on their stays), lateen.throat (the mizzen cut off at the mast), channels (shrouds and backstays set up on the
// chain wales above the upper ports), head (the knee of the head: gammoning and bobstays) and no spritTopmast (the sprit
// topsail, where there is one, under the jib-boom; the jack staff on the bowsprit cap).
// Placeholder masts and yards go into s.proc (the Blender model replaces them); the sails, the rigging, the pennant,
// the ensign and the jack are ours and stay. Yards hang on pivots about each mast (s.topPivot = fore, s.mainPivot =
// main, s.mizPivot = the lateen, s.mizTopPivot = the mizzen topsail and crossjack) so the model's yards follow.
import { B, V3, C3, D2R, scene } from './core';
import { makeSail, spar, CUTS, bellyAt, drawnIn, arched } from './ship';
import { mat, burgundyTex } from './materials';
import { cutStaff } from './spars';
import { tipped } from './falling';

// hoist groups: index into s.hoist (resetShip and game.ts set s.hoist as a 5-array). A 6th, our own (R.H[5]), carries the
// spritsail and sprit topsail of a ship with headsails (1760): set with the 'sprit' group at all plain sail only, as they
// were furled in action while the jib and fore topmast staysail stood
const GROUPS = ['courses', 'topsails', 'tgallants', 'mizzen', 'sprit'], SPRIT_YARDS = 5;
const G = name => GROUPS.indexOf(name);
const YZ = .6; // yards hang this far forward of their mast
// rope as a painter sees it: standing rigging tarred hemp (dark warm brown-grey, not black), running rigging untarred
// (a lighter buff-brown), ratlines thin and light. Lines are 1 px whatever the distance, so they fade with it: at 150 m
// and beyond the rig is a soft web, as in the paintings, not a hard black net. a: alpha up close; ropeLook below.
// (the battle draws into a linear picture, so these are linear light: as painted colours they came out as pale string)
const ROPE = { standing: { c: new C3(.034, .024, .015), a: .92 }, running: { c: new C3(.13, .09, .05), a: .85 }, ratline: { c: new C3(.05, .036, .024), a: .5 } };
/** Colour a rope line system and fade it with the camera's distance (per frame, only while it is drawn). Also used by
 *  ship.ts for the brigantine's and the sloop's rigging. */
export function ropeLook(m, kind = 'standing') {
  const L = ROPE[kind]; m.color = L.c.clone(); m.alpha = L.a; m.isPickable = false; m.metadata = { ...(m.metadata || {}), rope: kind, noShadow: true };
  // a line system made without useVertexAlpha draws with blending off, so its alpha (and so every fade below) did nothing
  // and the rig always drew at full strength: a material alpha under 1 turns blending on (the shader uses the line's alpha)
  if (m.material) m.material.alpha = .999;
  const stage = scene;
  m.onBeforeRenderObservable.add(() => { const cam = stage.activeCamera; if (!cam) return; const k = ropeLight(stage);
    m.color.set(L.c.r * k.r, L.c.g * k.g, L.c.b * k.b);
    // a line is a pixel wide at any distance, so a far rig would read as a web far heavier than rope: fade it out by ~450 m
    const d = V3.Distance(cam.globalPosition, m.getAbsolutePosition()), f = Math.max(0, Math.min(1, 1.2 - d / 350));
    m.alpha = L.a * Math.pow(f, 1.4); });
  return m;
}
/* Lines take no light, so a rope keeps its colour however dark it is. Light it as a thin cord lit from all round: half the
   sun plus the sky, relative to the day (so by day the ropes are as they were; at dusk, by night, in a storm, they darken
   with the ships instead of glowing; a lightning flash lights them with everything else). Worked out once a frame. */
const DAY_ROPE = { r: 1 * 2.1 * .5 + .75 * .18, g: .86 * 2.1 * .5 + .85 * .18, b: .66 * 2.1 * .5 + 1 * .18 };
const LIGHT = new Map();   // (a scene's: the battle's, the raid's, whose lights on her are lsun and lshipfill)
function ropeLight(stage) { let RL = LIGHT.get(stage); if (!RL) LIGHT.set(stage, RL = { r: 1, g: 1, b: 1, frame: -1 });
  const f = stage.getFrameId(); if (RL.frame === f) return RL; RL.frame = f;
  const s = RL.sun ||= stage.getLightByName('sun') || stage.getLightByName('lsun'), h = RL.hemi ||= stage.getLightByName('hemi') || stage.getLightByName('lshipfill');
  if (!s || !h) return RL; const si = s.isEnabled() ? s.intensity * .5 : 0, hi = h.isEnabled() ? h.intensity : 0;
  RL.r = Math.min(1.3, (s.diffuse.r * si + h.diffuse.r * hi) / DAY_ROPE.r); RL.g = Math.min(1.3, (s.diffuse.g * si + h.diffuse.g * hi) / DAY_ROPE.g);
  RL.b = Math.min(1.3, (s.diffuse.b * si + h.diffuse.b * hi) / DAY_ROPE.b); return RL; }

/* ---------- shared materials (made once) ---------- */
const pennantMats = {};
function getPennantMat(spanish) {
  const k = (spanish ? 'es' : 'en') + scene.uniqueId;
  if (pennantMats[k]) return pennantMats[k];
  // the long masthead pennant: English, a St George cross on white at the hoist and a long red fly (1650s-60s);
  // Spanish, the red ragged saltire of Burgundy on white at the hoist and a red fly
  const tx = new B.DynamicTexture('pennantT' + k, { width: 512, height: 32 }, scene, true), g = tx.getContext();
  g.fillStyle = '#b8282a'; g.fillRect(0, 0, 512, 32);
  for (let x = 60; x < 512; x += 3) { g.fillStyle = `rgba(${Math.random() < .5 ? '70,10,10' : '230,120,110'},${.04 + Math.random() * .05})`; g.fillRect(x, 0, 3, 32); }
  g.fillStyle = '#eee8da'; g.fillRect(0, 0, 58, 32); g.fillStyle = '#b8282a';
  if (spanish) { g.lineWidth = 6; g.strokeStyle = '#b8282a'; g.beginPath(); g.moveTo(4, 2); g.lineTo(54, 30); g.moveTo(54, 2); g.lineTo(4, 30); g.stroke(); }
  else { g.fillRect(0, 12, 58, 8); g.fillRect(24, 0, 10, 32); }
  g.fillStyle = 'rgba(60,20,10,.25)'; g.fillRect(0, 0, 512, 2); g.fillRect(0, 30, 512, 2);
  tx.update(); tx.wrapU = tx.wrapV = B.Texture.CLAMP_ADDRESSMODE;
  // bunting is thin: lit from behind it glows with its own colour instead of going black (as the flags in ship.ts). A new
  // texture drawn from the pennant's canvas (a cloned DynamicTexture would never be ready)
  const gt = new B.DynamicTexture('pennantG' + k, { width: 512, height: 32 }, scene, true);
  gt.getContext().drawImage(g.canvas, 0, 0); gt.update(); gt.level = .32; gt.wrapU = gt.wrapV = B.Texture.CLAMP_ADDRESSMODE;
  const m = mat('pennant' + k, .85, .85, .85, 0, true); m.diffuseTexture = tx; m.emissiveTexture = gt; m.emissiveColor = new C3(0, 0, 0);
  return (pennantMats[k] = m);
}

/** A long tapering streamer (the masthead pennant): our own light ribbon, a wave running down it to the fly. */
function makeStreamer(name, parent, len, w0, w1, n, spanish = false) {
  const M = (n + 1) * 2, pos = new Float32Array(M * 3), nor = new Float32Array(M * 3), uv = new Float32Array(M * 2), idx = [];
  for (let i = 0; i <= n; i++) { uv[i * 4] = i / n; uv[i * 4 + 1] = 1; uv[i * 4 + 2] = i / n; uv[i * 4 + 3] = 0;
    if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const mesh = new B.Mesh(name, scene), vd = new B.VertexData();
  vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.indices = idx; vd.applyToMesh(mesh, true);
  mesh.material = getPennantMat(spanish); mesh.parent = parent; mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; mesh.metadata = { noShadow: true };
  // the glow is the sun coming through the bunting: strong only when we look toward the sun past it, a trace otherwise
  // (set just before this pennant is drawn: the material is shared, and its uniforms are bound per mesh)
  const stage = scene;
  mesh.onBeforeRenderObservable.add(() => { const cam = stage.activeCamera, lit = ropeLight(stage), sun = lit.sun, gt = mesh.material.emissiveTexture;
    if (!cam || !sun || !gt) return; const p = parent.getAbsolutePosition(), c = cam.globalPosition;
    const vx = p.x - c.x, vy = p.y + 40 - c.y, vz = p.z - c.z, l = Math.hypot(vx, vy, vz) || 1, d = sun.direction;
    const k = Math.max(0, Math.min(1, (-(vx * d.x + vy * d.y + vz * d.z) / l + .15) / .85));
    gt.level = (.32 + .85 * k * k * (3 - 2 * k)) * Math.min(1, .05 + 1.1 * (lit.r + lit.g + lit.b) / 3); });   // (and no more than the light there is)
  let frame = 0;
  return { mesh, set(base, dir, wind, droop, tt, every) {
    if (++frame % every) return;
    // dir: unit horizontal, downwind (parent space). side: across it; the ribbon twists and waves as it streams
    const sx = -dir.z, sz = dir.x;
    let px = base.x, py = base.y, pz = base.z;
    for (let i = 0; i <= n; i++) { const u = i / n, ds = len / n;
      if (i) { const ph = u * len * .45 - tt * 6.5, amp = (.05 + .9 * u) * (.55 + .45 * wind);
        // slope of the wave and the sag give the direction of the next piece
        const lat = Math.cos(ph) * amp * .55 + Math.cos(ph * 1.9 + 1.3) * amp * .2, sag = droop * (.4 + 1.6 * u) + Math.sin(ph * .7) * .08 * u;
        const l = 1 / Math.hypot(1, lat, sag);
        px += (dir.x + sx * lat) * ds * l; pz += (dir.z + sz * lat) * ds * l; py -= sag * ds * l; }
      const w = (w0 + (w1 - w0) * u) * .5, tw = Math.sin(u * len * .3 - tt * 5) * .5 * u;
      const ux = sx * Math.sin(tw) * w, uy = Math.cos(tw) * w, uz = sz * Math.sin(tw) * w, k = i * 6;
      pos[k] = px + ux; pos[k + 1] = py + uy; pos[k + 2] = pz + uz; pos[k + 3] = px - ux; pos[k + 4] = py - uy; pos[k + 5] = pz - uz;
      // normal: across the ribbon (perpendicular to its width and its run)
      const nx = sx * Math.cos(tw), ny = -Math.sin(tw), nz = sz * Math.cos(tw);
      nor[k] = nor[k + 3] = nx; nor[k + 1] = nor[k + 4] = ny; nor[k + 2] = nor[k + 5] = nz; }
    mesh.updateVerticesData(B.VertexBuffer.PositionKind, pos); mesh.updateVerticesData(B.VertexBuffer.NormalKind, nor); } };
}

/* ---------- build ---------- */
export function buildShipRig(s) {
  const C = s.C, J = C.J, id = s.o.id, root = s.root, MS = J.MASTS, BS = J.BOWSPRIT;
  const v = a => new V3(a[0], a[1], a[2]);
  // pivots: fore yards on s.topPivot (at FORE_Z), main yards on s.mainPivot (MAST_Z), the lateen on s.mizPivot;
  // the mizzen topsail and crossjack are square and brace the other way from the lateen: their own pivot
  const mizPivot = new B.TransformNode(id + 'zp', scene); mizPivot.parent = root; mizPivot.position.set(0, 0, C.MIZ_Z);
  const mizTopPivot = new B.TransformNode(id + 'ztp', scene); mizTopPivot.parent = root; mizTopPivot.position.set(0, 0, C.MIZ_Z);
  const sprit = new B.TransformNode(id + 'spr', scene); sprit.parent = root; sprit.position.set(0, 0, BS.spritsail.z);
  s.mizPivot = mizPivot; s.mizTopPivot = mizTopPivot; s.spritNode = sprit;
  const MAST = { fore: [MS.fore, s.topPivot, .82, .58], main: [MS.main, s.mainPivot, .92, .64], mizzen: [MS.mizzen, mizTopPivot, .6, .42] };

  /* placeholder spars, merged per parent (one draw call each until the model replaces them) */
  const merge = (name, list, parent) => { const m = B.Mesh.MergeMeshes(list, true, true); if (!m) return; m.name = name; m.parent = parent; m.isPickable = false; s.proc.push(m); return m; };
  const disk = (name, x, y, z, r, h) => { const d = B.MeshBuilder.CreateCylinder(name, { height: h, diameter: r * 2, tessellation: 16 }, scene); d.position.set(x, y, z); return d; };
  const box = (name, x, y, z, w, h, d) => { const b = B.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene); b.position.set(x, y, z); return b; };
  const stat = [];
  for (const [key, [m, , d0, d1]] of Object.entries(MAST)) { const z = m.z, dk = C.deckAt(z);
    stat.push(spar(id + key + 'L', new V3(0, dk - .3, z), new V3(0, m.cap + .25, z), d0, d1));
    stat.push(disk(id + key + 'top', 0, m.top + .12, z - .25, m.topR, .3));                      // the round top
    stat.push(box(id + key + 'cap', 0, m.cap, z + .2, d1 * .9, .45, d1 * 2.2));                    // the cap
    const tm = m.truck > m.topmast + .5, tmTop = tm ? m.topmast + .9 : m.truck;
    stat.push(spar(id + key + 'T', new V3(0, m.top - .3, z), new V3(0, tmTop, z), d1 * .72, d1 * .5));
    if (tm) { stat.push(box(id + key + 'x', 0, m.topmast, z - .1, m.topR * 1.25, .16, .7));       // crosstrees
      stat.push(spar(id + key + 'G', new V3(0, m.topmast - .7, z), new V3(0, m.truck, z), d1 * .34, d1 * .22)); }
    stat.push(disk(id + key + 'tr', 0, m.truck + .06, z, d1 * .4, .14)); }
  stat.push(spar(id + 'bsp', v(BS.heel), v(BS.end), BS.r0 * 2, BS.r1 * 2));
  const st = BS.spritTopmast, JB = BS.jibboom, HS = J.HEADSAILS, HD = J.beakhead || J.head;
  if (st) stat.push(spar(id + 'stm', v(st.heel), v(st.truck), .3, .16), disk(id + 'stop', 0, st.heel[1] + .05, st.heel[2], .7, .2));
  // c.1760: the jib-boom run out through the bowsprit cap (no sprit topmast)
  if (JB) stat.push(spar(id + 'jbm', v(JB.heel), v(JB.end), JB.r0 * 2, JB.r1 * 2));
  const jbY = z => JB.heel[1] + (JB.end[1] - JB.heel[1]) * (z - JB.heel[2]) / (JB.end[2] - JB.heel[2]);
  // the static sprit yards: the spritsail yard under the bowsprit; the sprit topsail yard a little forward of the sprit
  // topmast (1660) or slung under the jib-boom (1760)
  const SP = BS.spritsail, ST = BS.spritTopsail, stZ = st ? y => st.heel[2] + (st.truck[2] - st.heel[2]) * (y - st.heel[1]) / (st.truck[1] - st.heel[1]) : null;
  const spZ = SP.z, stYardZ = ST ? st ? stZ(ST.y) + YZ : ST.z : 0, stYardY = ST ? st ? ST.y : Math.min(ST.y, jbY(ST.z) - JB.r0 - .3) : 0;
  for (const [nm, y, z, hw, d] of [['spy', SP.y, spZ, SP.hw, .34], ...(ST ? [['sty', stYardY, stYardZ, ST.hw, .18]] : [])]) {
    stat.push(spar(id + nm + 'a', new V3(0, y, z), new V3(-hw, y, z), d, d * .5), spar(id + nm + 'b', new V3(0, y, z), new V3(hw, y, z), d, d * .5)); }
  merge(id + 'masts', stat, root);
  // yards on their pivots (pivot space: the mast at x = z = 0)
  const yardMeshes = (key, yards, ds = [.5, .34, .2]) => yards.map((q, i) => { const d = ds[i] ?? .3;
    return [spar(id + key + 'y' + i + 'a', new V3(0, q.y, YZ), new V3(-q.hw, q.y, YZ), d, d * .5), spar(id + key + 'y' + i + 'b', new V3(0, q.y, YZ), new V3(q.hw, q.y, YZ), d, d * .5)]; }).flat();
  merge(id + 'yfore', yardMeshes('f', MS.fore.yards), s.topPivot);
  merge(id + 'ymain', yardMeshes('m', MS.main.yards), s.mainPivot);
  const L = MS.mizzen.lateen, MZ = C.MIZ_Z, lz = p => new V3(p[0], p[1], p[2] - MZ);
  const lf = lz(L.fore), lp = lz(L.peak), lmid = V3.Lerp(lf, lp, .42);
  const ylat = merge(id + 'ylat', [spar(id + 'lat1', lf, lmid, .22, .38), spar(id + 'lat2', lmid, lp, .38, .16)], mizPivot);
  const cj = MS.mizzen.crossjack, mzT = MS.mizzen.yards[0];
  merge(id + 'yztop', [...yardMeshes('z', [mzT], [.26]), spar(id + 'cja', new V3(0, cj.y, YZ), new V3(-cj.hw, cj.y, YZ), .3, .16), spar(id + 'cjb', new V3(0, cj.y, YZ), new V3(cj.hw, cj.y, YZ), .3, .16)], mizTopPivot);
  // flag staffs (not part of the model's 'masts'): ensign staff at the taffrail, jack staff on the sprit topmast,
  // a short staff above the main truck for the colours
  const E0 = v(J.FLAG.ensign), eTop = E0.add(new V3(0, 6.4, -.25));
  // the jack staff: on the sprit topmast (1660), on the bowsprit cap beside the jib-boom (1760)
  const jsB = st ? v(st.truck) : v(BS.end).add(new V3(-.32, BS.r1 * .8, -.25)), jsT = st ? v(st.truck).add(new V3(0, 1.8, .1)) : jsB.add(new V3(0, 2.6, .05));
  const flagstaff = spar(id + 'fst', new V3(0, MS.main.truck, C.MAST_Z), new V3(0, J.FLAG.at[1] + 2.6, C.MAST_Z), .14, .08), nFlag = flagstaff.getTotalIndices();
  const staffs = B.Mesh.MergeMeshes([spar(id + 'est', E0, eTop, .17, .09), spar(id + 'jst', jsB, jsT, .12, .07), flagstaff], true, true);
  cutStaff(staffs, nFlag, 'main', 2);
  staffs.name = id + 'staffs'; staffs.parent = root; staffs.isPickable = false; s.staffs = staffs;

  /* sails. corners in their parent's space; N lower for the small sails (they are a few pixels across most of the time) */
  // cloth: one painted canvas per ship, worn two ways (materials.ts canvasMat): topsails with their reef bands (only
  // topsails were reefed in the 1660s; courses carried bonnets), every other sail plain
  const sm = s.sm, sq = [], sqBy = {}, clothFor = nm => nm === 'topsail' ? sm.reef || sm : sm;
  const square = (key, m, pivot, bi, Ns, amts) => m.yards.forEach((q, i) => {
    // the topsail's foot must clear the round top below it (its clews are sheeted to the course yardarms)
    const foot = q.name === 'topsail' ? Math.max(q.foot, m.top + .45) : q.foot;
    sq.push(sqBy[key + q.name] = { sail: makeSail(id + key + q.name, pivot, clothFor(q.name), Ns[i]), N: Ns[i], pivot, bi, grp: G(q.hoist), y: q.y - .12, hw: q.hw - .25, foot, fw: q.fw, z: YZ, zf: YZ + (q.name === 'topsail' ? .25 : 0),
      mast: { f: 'fore', m: 'main', z: 'mizzen' }[key], level: key === 'z' ? 1 : i,   // (the mast it goes with: falling.ts)
      amt: amts[i], ph: sq.length * 1.37, c: [new V3(), new V3(), new V3(), new V3()], clew: [new V3(), new V3()], kind: q.name }); });
  square('f', MS.fore, s.topPivot, 0, [18, 17, 11], [1.85, 1.7, 1.25]);
  square('m', MS.main, s.mainPivot, 1, [18, 17, 11], [1.9, 1.75, 1.25]);
  square('z', { ...MS.mizzen, yards: MS.mizzen.yards }, mizTopPivot, 2, [12], [1.4]);
  // spritsail under the bowsprit and sprit topsail on the sprit topmast, both on the sprit node (z = spritsail yard)
  // the spritsail is sheeted aft to the beakhead and the forecastle: its foot comes in well abaft the yard and the wind
  // bags it out ahead (not a curtain hanging plumb from the yard)
  // 1760: the spritsail and sprit topsail on their own group (furled at fighting sail), and the spritsail's foot kept clear
  // of the figurehead and the head rails below the bowsprit
  const spGrp = g => HS ? SPRIT_YARDS : G(g), spFoot = HS && HD.figurehead ? Math.max(SP.foot + .6, HD.figurehead[1] + 1.5) : SP.foot + .6;
  sq.push({ sail: makeSail(id + 'sprit', sprit, sm, 13), N: 13, pivot: sprit, bi: 4, grp: spGrp(SP.hoist), y: SP.y - .12, hw: SP.hw - .25, foot: spFoot, fw: SP.fw - .3, z: 0, zf: -2.7, amt: 1.9, ph: 11, c: [new V3(), new V3(), new V3(), new V3()], clew: [new V3(), new V3()], kind: 'sprit' });
  // the sprit topsail: on the sprit topmast (1660); in 1760 slung under the jib-boom, its clews sheeted aft and down
  // toward the spritsail yardarms
  if (ST) sq.push({ sail: makeSail(id + 'sptop', sprit, sm, 10), N: 10, pivot: sprit, bi: 4, grp: spGrp(ST.hoist), y: stYardY - .1, hw: ST.hw - .2, foot: st ? Math.max(ST.foot, BS.end[1] + .45) : ST.foot, fw: ST.fw,
    z: stYardZ - spZ, zf: st ? stZ(ST.foot) + YZ - spZ : (stYardZ - spZ) * .55, amt: 1.1, ph: 12.3, c: [new V3(), new V3(), new V3(), new V3()], clew: [new V3(), new V3()], kind: 'sptop' });
  s.sq = sq;
  // the lateen: hung whole from the yard (1660), or cut off at the mast (1760: tack and throat at the mast, the sail abaft it)
  s.lateen = { sail: makeSail(id + 'lat', mizPivot, sm, 18, false, CUTS.lateen), N: 18, grp: G(L.hoist), F: lf, P: lp, T: lz(L.tack), K: lz(L.clew), TH: L.throat ? lz(L.throat) : null, c: [new V3(), new V3(), new V3(), new V3()] };
  // headsails (1760): fore topmast staysail and jib, triangles hanked to their stays, sheeted to leeward (ship space). Both
  // stays come down from the fore topmast head (the jib stay just under the fore topmast stay) to the tack; each head is
  // hoisted to the JSON head's height ON its stay, and no higher than a metre under the topgallant's foot, so the heads lie
  // in front of the topsail and topgallant rather than in their bellies. out: how far to leeward the clew is sheeted (jib
  // outside the staysail, its sheet led further aft)
  const FM = MS.fore, tgF = FM.yards.find(q => q.name === 'tgallant');
  s.heads = HS ? ['foreTopmastStaysail', 'jib'].filter(k => HS[k]).map((k, i) => { const hs = HS[k], N = k === 'jib' ? 12 : 10, T = v(hs.tack), jib = k === 'jib';
    const top = new V3(0, FM.topmast - (jib ? .55 : .3), FM.z + (jib ? .12 : .15)), hy = Math.min(hs.head[1], tgF ? tgF.foot - 1 : 1e9, top.y);
    const Hd = V3.Lerp(T, top, (hy - T.y) / (top.y - T.y));
    return { key: k, sail: makeSail(id + 'hs' + i, root, sm, N, false, CUTS.stay), N, grp: G(hs.hoist), T, Hd, top, K: v(hs.clew), luff: V3.Distance(T, Hd), bill: 1, ph: 13.1 + i * 1.9,
      out: jib ? [1.1, 1.45] : [.45, .95], aft: jib ? 1.6 : 0, full: jib ? 1 : .72, c: [new V3(), new V3(), new V3()], n: new V3(), cl: new V3(), sheetTo: new V3() }; }) : [];
  s.sails = [...sq.map(q => q.sail), s.lateen.sail, ...s.heads.map(h => h.sail)];

  /* colours: ensign at the taffrail and jack on the sprit topmast (the ship's flag), the long pennant at the main */
  const fm = s.flag.mesh.material;
  s.ensign = makeSail(id + 'ens', root, fm, 8, true); s.jack = makeSail(id + 'jack', root, fm, 5, true);
  s.pennant = makeStreamer(id + 'pen', root, 19, 1.0, .1, 26, s.o.flag === burgundyTex);
  // colours cast no shadow (lighting.ts): a flapping flag's shadow only flickers over the sails
  for (const f of [s.ensign, s.jack, s.flag]) f.mesh.metadata = { ...(f.mesh.metadata || {}), noShadow: true };
  s.R = { E0, eTop, jackTop: st ? v(st.truck).add(new V3(0, 1.75, .1)) : jsT.add(new V3(0, -.05, 0)), penBase: new V3(0, MS.main.truck - .35, C.MAST_Z + .15),
    bill: [1, 1, 1, 1, 1], rot: [0, 0, 0, 0], wl: new V3(), tv: new V3(), tv2: new V3(), q: new B.Quaternion(), m: B.Matrix.Identity(), one: new V3(1, 1, 1),
    e: [new V3(), new V3(), new V3(), new V3(), new V3()], frame: 0, ms: 0, msN: 0,
    want: [0, 1, 2].map(st_ => [...GROUPS.map(g => (C.HOIST[st_] || []).includes(g) ? 1 : 0), st_ === 2 && (C.HOIST[2] || []).includes('sprit') ? 1 : 0]),
    H: [1, 1, 1, 1, 1, 1], h4: 1, sx: 0 };

  /* standing rigging: one line system, plus the ratlines (lighter) as a second */
  const lines = [], rat = [];
  const sideAt = (z, y) => C.sideX(z, y);
  let chan = { fore: 2.85, main: 2.85, mizzen: 4.7 };                // channels on the middle wale, below the upper ports
  // deadeyes on the channels (z, as the hull model places them: spaced to clear the upper-tier ports)
  let shroudZ = { fore: [16.55, 15.95, 15.35, 14.75, 13.62, 13.02, 12.42], main: [-.31, -.9, -1.5, -2.09, -3.11, -3.7, -4.3, -4.89], mizzen: [-12.5, -13.0, -13.5, -14.0] };
  // backstay deadeyes abaft the shrouds; the mizzen has none of its own: its backstays set up at the aftmost shroud deadeye
  let backstayZ = { fore: [11.92, 10.88, 10.3], main: [-5.92, -6.5, -7.1], mizzen: [] };
  // 1760: the chain wales stand ABOVE the upper-deck ports (J.channels: y, w out from the side, a z range per mast). The
  // deadeyes are the model's (J.channels.deadeyes: per mast the shrouds' and the backstays' z, fore to aft, which
  // build_rated.py builds from too); each rope ends at its upper deadeye, as build_rated.py places it: x = sideX(z, y) + .62,
  // y = channel + .55. A channel without backstay deadeyes (the mizzen) sets its one topmast backstay up at the aftmost
  // shroud deadeye. Without a deadeye list the deadeyes are spread evenly along each channel, the backstays at the after end
  const CH = J.channels, DE = CH && CH.deadeyes, chOut = .62, chUp = .55;
  const nBack = { fore: 3, main: 3, mizzen: 3 };
  if (CH) { chan = { fore: CH.y, main: CH.y, mizzen: CH.y }; shroudZ = {}; backstayZ = {};
    for (const [key, n, nb] of [['fore', 7, 3], ['main', 8, 3], ['mizzen', 5, 2]]) {
      if (DE && DE[key]) { shroudZ[key] = [...DE[key].shrouds]; backstayZ[key] = [...(DE[key].backstays || [])]; nBack[key] = backstayZ[key].length || 1; continue; }
      const [za, zb] = CH[key], all = [];
      for (let k = 0; k < n + nb; k++) all.push(zb - (zb - za) * (k + .5) / (n + nb));
      shroudZ[key] = all.slice(0, n); backstayZ[key] = all.slice(n); } }
  const shrouds = {};
  for (const key of ['fore', 'main', 'mizzen']) { const m = MS[key], z0 = m.z, zs = shroudZ[key], n = zs.length, yc = chan[key];
    shrouds[key] = {};
    for (const sd of [-1, 1]) { const list = [], tops = [];
      for (let k = 0; k < n; k++) { const z = zs[k], dx = sideAt(z, yc) + chOut;
        const lo = new V3(sd * dx, yc + chUp, z), hi = new V3(sd * .42, m.top - .4, z0 - .05 * k); lines.push([lo, hi]); list.push([lo, hi]); }
      shrouds[key][sd] = list;
      // ratlines: across all the shrouds, every half metre or so, up to where they close in under the top
      for (let y = yc + 1.6; y < m.top - 2.6; y += .52) rat.push(Object.assign(list.map(([lo, hi]) => V3.Lerp(lo, hi, (y - lo.y) / (hi.y - lo.y))), { mast: key, level: 0 }));
      // futtock shrouds and topmast shrouds (to the rim of the top), with their ratlines
      const tmList = [];
      for (let k = 0; k < 4; k++) { const be = (12 - k * 17) * D2R, rim = new V3(sd * m.topR * .92 * Math.cos(be), m.top + .3, m.z - .25 + m.topR * .92 * Math.sin(be));
        lines.push([rim, new V3(sd * .55, m.top - 2.1, m.z + .1 - k * .1)]);
        const hi = new V3(sd * .26, m.topmast - .5, m.z); lines.push([rim, hi]); tmList.push([rim, hi]); }
      for (let y = m.top + 1.1; y < m.topmast - 2.6; y += .5) rat.push(Object.assign(tmList.map(([lo, hi]) => V3.Lerp(lo, hi, (y - lo.y) / (hi.y - lo.y))), { mast: key, level: 1 }));
      // topgallant shrouds to the crosstrees
      if (m.truck > m.topmast + .5) for (const dz of [.15, -.35]) lines.push([new V3(sd * m.topR * .6, m.topmast + .05, m.z + dz), new V3(sd * .13, m.truck - 1.6, m.z)]);
      // backstays: topmast (two) and topgallant (one) down to the after end of the channel
      for (let k = 0; k < nBack[key]; k++) { const zz = backstayZ[key][k] ?? zs[n - 1];
        const top = k < 2 ? m.topmast - .5 : m.truck > m.topmast + .5 ? m.truck - 1.6 : m.topmast - .3;
        lines.push([new V3(sd * (sideAt(zz, yc) + chOut), yc + chUp, zz), new V3(sd * .25, top, z0)]); } } }
  // stays: each mast stayed forward; doubled where they were (fore and main stays had preventer stays)
  const bsAt = (z, up = .35) => { const h = v(BS.heel), e = v(BS.end), k = (z - h.z) / (e.z - h.z); return V3.Lerp(h, e, k).add(new V3(0, up, 0)); };
  const F = MS.fore, Mn = MS.main, Z = MS.mizzen, stH = st ? v(st.truck).add(new V3(0, -.4, 0)) : null;
  if (!JB) {
    for (const dx of [-.14, .14]) lines.push([new V3(dx, F.top - .3, F.z + .3), bsAt(F.z + 6.2)]);                     // fore stay
    lines.push([new V3(0, F.topmast - .3, F.z + .15), bsAt(BS.end[2] - 3.2)]);                                        // fore topmast stay
    lines.push([new V3(0, F.truck - 1.3, F.z + .1), stH]);                                                             // fore topgallant stay
  } else {
    // 1760: fore stay to the bowsprit a third of the way out; the fore topmast stay and the jib stay are the luffs of their
    // headsails, carried up to the topmast head; the fore topgallant stay to the jib-boom end
    const hsOf = k => s.heads.find(h => h.key === k);
    for (const dx of [-.14, .14]) lines.push([new V3(dx, F.top - .3, F.z + .3), bsAt(HD.z0 + (BS.end[2] - HD.z0) * .3)]);
    const fts = hsOf('foreTopmastStaysail'), jib = hsOf('jib');
    lines.push(fts ? [fts.top, fts.T] : [new V3(0, F.topmast - .3, F.z + .15), bsAt(BS.end[2] - .5)]);
    if (jib) lines.push([jib.top, jib.T]);
    lines.push([new V3(0, F.truck - 1.3, F.z + .1), v(JB.end)]);
  }
  for (const dx of [-.65, .65]) lines.push([new V3(dx * .5, Mn.top - .3, Mn.z + .3), new V3(dx, C.deckAt(F.z + 3) + 1.1, F.z + 3)]); // main stay and preventer, past the foremast
  lines.push([new V3(0, Mn.topmast - .3, Mn.z + .15), new V3(0, F.top + .25, F.z - F.topR * .7)]);                // main topmast stay
  lines.push([new V3(0, Mn.truck - 1.3, Mn.z + .1), new V3(0, F.topmast + .1, F.z - .1)]);                        // main topgallant stay
  lines.push([new V3(.25, Z.top - .3, Z.z + .25), new V3(.3, C.deckAt(Mn.z - 1) + 2.2, Mn.z - .4)]);              // mizzen stay to the mainmast
  lines.push([new V3(0, Z.topmast - .3, Z.z + .1), new V3(0, Mn.top + .25, Mn.z - Mn.topR * .8)]);                // mizzen topmast stay
  // sprit topmast backstay to the fore topmast stay
  if (st) { const a = new V3(0, F.topmast - .3, F.z + .15), b = bsAt(BS.end[2] - 3.2), k = (BS.spritsail.z - .5 - a.z) / (b.z - a.z); lines.push([stH, V3.Lerp(a, b, k)]); }
  // gammoning: turns lashing the bowsprit down to the knee of the head
  for (let k = 0; k < 7; k++) { const z = BS.heel[2] + 2.0 + k * .16, sd = k % 2 ? 1 : -1;
    lines.push([bsAt(z, BS.r0 * .9).add(new V3(sd * .3, 0, 0)), new V3(-sd * .18, HD.y + .9, HD.z0 + .9 + k * .08)]); }
  if (JB) { const o0 = HD.z0, bsF = f => o0 + (BS.end[2] - o0) * f;
    // bobstays from under the bowsprit down to the cutwater; a bowsprit shroud to each bow; the jib-boom guys to the catheads
    const cw = new V3(0, Math.max(.8, HD.y - 1.6), HD.z1 - 1.2);
    for (const f of [.45, .66]) lines.push([bsAt(bsF(f), -BS.r0 * .8), cw]);
    for (const sd of [-1, 1]) { const zb = HD.z0 - 1.6, yb = HD.y + .5, cz = HD.catheadZ ?? HD.z0 - 2, cy = HD.catheadY ?? HD.y + 1.5;
      lines.push([bsAt(bsF(.55), 0), new V3(sd * (sideAt(zb, yb) + .1), yb, zb)]);
      lines.push([v(JB.end), new V3(sd * (sideAt(cz, cy) + 1.2), cy, cz)]); } }
  // spritsail braces and the sprit yard lifts (the yards are fixed)
  for (const sd of [-1, 1]) { lines.push([new V3(sd * SP.hw, SP.y, SP.z), new V3(sd * 2.4, C.deckAt(F.z + 1.5) + 1.3, F.z + 1.5)]);
    lines.push([new V3(sd * SP.hw, SP.y, SP.z), bsAt(BS.end[2] - 1.2, .2)]); if (ST) lines.push([new V3(sd * ST.hw, stYardY, stYardZ), st ? stH : v(JB.end)]); }
  const rig = ropeLook(B.MeshBuilder.CreateLineSystem(id + 'srig', { lines, updatable: true }, scene), 'standing'); rig.parent = root;
  const ratM = ropeLook(B.MeshBuilder.CreateLineSystem(id + 'rat', { lines: rat, updatable: true }, scene), 'ratline'); ratM.parent = root;
  s.ropes = [{ mesh: rig, lines }, { mesh: ratM, lines: rat }];   // (falling.ts takes out what parts with a mast)

  /* running rigging that moves with the yards: lifts, braces, sheets (endpoints recomputed every frame in root space) */
  // { pa: pivot index (-1 = root), a: V3, pb, b: V3 }   pivots: 0 fore, 1 main, 2 lateen, 3 miz topsail. mast, level, yard: what it goes with (falling.ts)
  const run = [];
  const P_ = { fore: 0, main: 1, mizzen: 3 };
  const braceTo = { fore: [new V3(1, Mn.top - 4.5, Mn.z + 2.6), new V3(1, Mn.topmast - 1.2, Mn.z + .9), new V3(.5, Mn.truck - 2, Mn.z + .3)],
    main: [new V3(3.6, 8.6, -17.8), new V3(1, Z.top + .4, Z.z + .2), new V3(.5, Z.topmast - .6, Z.z + .15)], mizzen: [new V3(3.4, 11.5, Mn.z - 3.6)] };
  // 1760 ships: the main braces and the crossjack braces lead aft to the quarter rail, the mizzen topsail braces forward
  // to the main shrouds (the man-of-war's leads above are her own numbers)
  const railAt = z => C.topY(C.sAt(z)), rhwAt = z => C.railHW ? C.railHW(C.sAt(z)) : C.halfW(C.sAt(z)), zq = J.Z0 + 3.5, zq2 = J.Z0 + 1.8;
  if (CH) { braceTo.main[0] = new V3(rhwAt(zq) - .2, railAt(zq) + .5, zq); braceTo.mizzen[0] = new V3(3, Mn.top - 8, Mn.z - 3.6); }
  for (const key of ['fore', 'main', 'mizzen']) { const m = MS[key], pi = P_[key];
    const heads = [m.cap + .25, Math.min(m.topmast + .45, m.truck - .3), m.truck - .5];
    m.yards.forEach((q, i) => { const yi = key === 'mizzen' ? 1 : i, own = { mast: key, level: yi, yard: key + yi };
      for (const sd of [-1, 1]) { const arm = new V3(sd * (q.hw - .15), q.y, YZ);
        run.push({ pa: pi, a: arm, pb: pi, b: new V3(sd * .35, heads[yi], 0), ...own });                                   // lift
        const bt = braceTo[key][i]; run.push({ pa: pi, a: arm, pb: -1, b: new V3(sd * bt.x, bt.y, bt.z), ...own });         // brace
        if (q.name === 'topsail' || q.name === 'tgallant') {                                                      // sheet to the yardarm below
          const below = key === 'mizzen' ? { y: MS.mizzen.crossjack.y, hw: MS.mizzen.crossjack.hw } : m.yards[i - 1];
          run.push({ pa: pi, a: new V3(sd * (below.hw - .3), below.y, YZ), pb: pi, b: new V3(), clew: { i: sd < 0 ? 0 : 1, q: sqBy[{ fore: 'f', main: 'm', mizzen: 'z' }[key] + q.name] }, mast: key, level: yi }); } } });
  }
  for (const sd of [-1, 1]) { const cj = MS.mizzen.crossjack;
    run.push({ pa: 3, a: new V3(sd * (cj.hw - .15), cj.y, YZ), pb: 3, b: new V3(sd * .35, Z.cap + .25, 0), mast: 'mizzen', level: 0 });
    run.push({ pa: 3, a: new V3(sd * (cj.hw - .15), cj.y, YZ), pb: -1, b: CH ? new V3(sd * (rhwAt(zq2) - .3), railAt(zq2) + .4, zq2) : new V3(sd * 3.6, 9.4, -20.2), mast: 'mizzen', level: 0 }); }
  // the lateen: peak halyard from the masthead, the tack tackle down to the deck (both on the yard: they follow its offset)
  const latRun = [V3.Lerp(lf, lp, .78), lf.clone()];
  run.push({ pa: -1, a: new V3(0, Z.top - .2, Z.z), pb: 2, b: latRun[0], mast: 'mizzen', level: 0 });
  run.push({ pa: 2, a: latRun[1], pb: -1, b: new V3(0, C.deckAt(L.fore[2]) + .2, L.fore[2] + .4), mast: 'mizzen', level: 0 });
  // 1760 (the sail cut off at the mast, hung on one side of it): the yard is slung on the side the sail hangs, clear of the
  // mast and its hoops (stepShipRig moves the model's yard_mizzen, or the placeholder, across by R.sx, up to latX), the sail
  // hanging under its inboard half (latO from the mast). The 1660 lateen hangs from a yard on the mast's axis (.42 off)
  if (L.throat) { const latX = .3 + .02 * V3.Distance(lf, lp); Object.assign(s.R, { latRun, ylat, sx: 0, latX, latO: latX - .1 }); }
  // headsail sheets: clew to the lee bow (both ends moved by stepShipRig)
  for (const hs of s.heads) run.push({ pa: -1, a: hs.cl, pb: -1, b: hs.sheetTo, sail: hs.sail });
  const runPos = new Float32Array(run.length * 6), runLines = run.map(() => [V3.Zero(), new V3(0, 1, 0)]);
  const runM = B.MeshBuilder.CreateLineSystem(id + 'run', { lines: runLines, updatable: true }, scene);
  ropeLook(runM, 'running'); runM.parent = root; runM.alwaysSelectAsActiveMesh = true;
  s.R.run = run; s.R.runPos = runPos; s.R.runM = runM; s.R.runMats = [B.Matrix.Identity(), B.Matrix.Identity(), B.Matrix.Identity(), B.Matrix.Identity()];
}

/* ---------- clewing up and furling ---------- */
// Taking in a square sail: the clew lines haul its lower corners up to the yard and the buntlines, leading down its
// fore side, haul the foot up in front of it, so the canvas hangs from the yard in a bag that shrinks as it comes up,
// the clews first, in loose bights between the buntlines; then the men on the yard gather it and pass the gaskets: a slim
// roll along the yard. The cross-section of each column of the cloth (yard down the after layer, round the bottom of
// the bag, back up the fore layer to the foot) is laid out here, with the wind's belly fading as it comes in.
export const SET = .985;   // at or above this hoist the sail is set and makeSail shapes it
const _mn = new V3(), _mx = new V3();
/** Shape sail q (makeSail grid, N+1 paths across of N+1 points foot to head) for hoist h < SET. f0/f1 foot and h0/h1 head
 *  corners as when set, nF the side the bunt gathers on, bv/amt the wind's belly. false: cannot (the caller sets it). */
export function furlSail(q, f0, f1, h0, h1, nF, bv, amt, h, ph, lod) {
  const mesh = q.sail.mesh, N = q.N, M = N + 1;
  let F = q.fz;
  if (!F) { if (!N || mesh.getTotalVertices() !== M * M) return false;
    F = q.fz = { pos: new Float32Array(M * M * 3), nor: new Float32Array(M * M * 3), idx: mesh.getIndices(), h: -1, k: 0, n: 0 }; }
  if (!q.clew) q.clew = [new V3(), new V3()];
  // reshape only while it moves: a furled sail at rest is left as it is
  const key = Math.round(nF.x * 20) * 3 + nF.z + Math.round(Math.min(amt, 3) * h * h * 20) * 7;
  if (F.h >= 0 && (++F.n % lod || (Math.abs(h - F.h) < .003 && key === F.k))) return true;
  F.h = h; F.k = key;
  const f = 1 - h, G = Math.pow(h, .8), fp = Math.pow(h, 1.5), sf = Math.sqrt(f), r0 = .42, rr = (.04 + .2 * Math.pow(f, .6)) * (q.fat || 1), bel = amt * h * h;
  // (the same belly as the set sail's, ship.ts, so that nothing jumps as it is sheeted home)
  const cut = q.sail.cut || CUTS.square, full = Math.min(1, Math.abs(amt) / 1.6) * Math.pow(h, 6), wx = (f1.x - f0.x + h1.x - h0.x) / 2, wy = (f1.y - f0.y + h1.y - h0.y) / 2, wz = (f1.z - f0.z + h1.z - h0.z) / 2;
  const pos = F.pos; _mn.setAll(1e9); _mx.setAll(-1e9);
  for (let i = 0; i <= N; i++) { const u = i / N, su = Math.sin(Math.PI * u);
    const hx = h0.x + (h1.x - h0.x) * u, hy = h0.y + (h1.y - h0.y) * u, hz = h0.z + (h1.z - h0.z) * u;
    let dx = f0.x + (f1.x - f0.x) * u - hx, dy = f0.y + (f1.y - f0.y) * u - hy, dz = f0.z + (f1.z - f0.z) * u - hz;
    const Lc = Math.max(.01, Math.hypot(dx, dy, dz)); dx /= Lc; dy /= Lc; dz /= Lc;
    // the clews come up first; bights hang between the buntlines; the roll tapers toward the yardarms
    const edge = Math.pow(su, .35);
    let Db = r0 + (Lc - r0) * G * (1 - sf * (1 - edge));
    Db *= (1 - .12 * Math.sin(Math.PI * f) * (.5 + .5 * Math.cos(6 * Math.PI * u))) * (1 - f * .45 * (1 - edge));
    const rU = rr * (.45 + .55 * edge), fd = Db * fp, L1 = Math.max(0, Db - rU), x = (fd - L1) / rU;
    const aEnd = x <= 0 ? Math.PI : Math.PI - Math.asin(Math.min(1, x)), L2 = rU * aEnd, L3 = x <= 0 ? L1 - fd : 0, Lt = L1 + L2 + L3;
    // gathered canvas lies in folds
    const pleat = f * (.09 * Math.sin(u * 47 + ph) + .05 * Math.sin(u * 113 + ph * 2.3));
    for (let j = 0; j <= N; j++) { const sA = (1 - j / N) * Lt; let dep, w;
      if (sA <= L1) { dep = sA; w = 0; }
      else if (sA <= L1 + L2) { const a = (sA - L1) / rU; dep = L1 + rU * Math.sin(a); w = rU * (1 - Math.cos(a)); }
      else { dep = L1 - (sA - L1 - L2); w = 2 * rU; }
      let bulge = 0, side = 0, lift = 0;
      if (bel > .002) { const vs = Math.max(0, Math.min(1, 1 - dep / Lc));
        bulge = bellyAt(u, vs, cut) * 2.4 * bel; if (full > .02) { side = drawnIn(u, vs, cut) * full; lift = arched(u, vs, cut) * full * Lc; } }
      const off = w + pleat * Math.min(1, dep / .35), o = (i * M + j) * 3, dp = dep - lift;
      const px = hx + dx * dp + wx * side + nF.x * off + bv.x * bulge, py = hy + dy * dp + wy * side + nF.y * off + bv.y * bulge, pz = hz + dz * dp + wz * side + nF.z * off + bv.z * bulge;
      pos[o] = px; pos[o + 1] = py; pos[o + 2] = pz;
      if (px < _mn.x) _mn.x = px; if (py < _mn.y) _mn.y = py; if (pz < _mn.z) _mn.z = pz;
      if (px > _mx.x) _mx.x = px; if (py > _mx.y) _mx.y = py; if (pz > _mx.z) _mx.z = pz;
      if (j === 0 && (i === 0 || i === N)) q.clew[i ? 1 : 0].set(px, py, pz); } }
  B.VertexData.ComputeNormals(pos, F.idx, F.nor);
  mesh.updateVerticesData(B.VertexBuffer.PositionKind, pos); mesh.updateVerticesData(B.VertexBuffer.NormalKind, F.nor);
  mesh.getBoundingInfo().reConstruct(_mn, _mx, mesh.getWorldMatrix());
  return true;
}

/* ---------- every frame ---------- */
const sgn = x => x < 0 ? -1 : 1;
export function stepShipRig(s, dt, ctx) {
  const R = s.R; if (!R) return;
  const T0 = performance.now(), C = s.C, J = C.J, { t, windTo } = s.air;
  const { off, lee, irons, flut, ragged, press, boom, w, onDeck } = ctx;
  // the wind in the ship's own frame (s.inv is fresh: sailShip computed it just before)
  const wl = V3.TransformNormalToRef(windTo, s.inv, R.wl); wl.y = 0; wl.normalize();

  /* hoisting: each group eases toward the sail state; topgallants are sent down when the rig is badly hurt */
  const want = R.want[s.sail] || R.want[0], k = Math.min(1, dt * 1.2), Hs = s.hoist, H = R.H;
  for (let g = 0; g < 5; g++) H[g] = Hs[g] += ((g === 2 && s.rig <= 35 ? 0 : want[g]) - Hs[g]) * k;
  // the sprit yards' own group (1760): never above the headsails' (a reset that strikes or sets everything at once
  // takes it along)
  H[5] = Hs[4] - R.h4 > .5 ? Hs[4] * want[5] : Math.min(Hs[4], H[5] + (want[5] - H[5]) * k); R.h4 = Hs[4];

  /* bracing: fore, main and mizzen-topsail yards square-braced as the brigantine's (our own state, so sailShip's
     fore-and-aft swing of mainPivot does not pull at it); the lateen swings to leeward like a fore-and-aft sail */
  const sqA = lee * Math.max(0, Math.min(38, (180 - off) * .42)) * D2R, kb = Math.min(1, dt * 1.2);
  const latA = -lee * Math.max(8, Math.min(25, boom / D2R * .45)) * D2R;
  R.rot[0] += (sqA - R.rot[0]) * kb; R.rot[1] += (sqA - R.rot[1]) * kb; R.rot[2] += (latA - R.rot[2]) * Math.min(1, dt * 1.5); R.rot[3] += (sqA - R.rot[3]) * kb;
  s.topPivot.rotation.y = R.rot[0]; s.mainPivot.rotation.y = R.rot[1]; s.mizPivot.rotation.y = R.rot[2];
  s.mizTopPivot.rotation.y = s.mizTopFollow ? R.rot[2] : R.rot[3];  // mizTopFollow: the model's mizzen topsail yard is on the lateen's pivot

  /* which way each sail bellies: + = forward (square) / + x (lateen), toward the wind's way */
  const kbill = Math.min(1, dt * 2), rotOf = [R.rot[0], R.rot[1], s.mizTopPivot.rotation.y, 0];
  for (let i = 0; i < 3; i++) { const a = rotOf[i]; R.bill[i] += (sgn(Math.sin(a) * wl.x + Math.cos(a) * wl.z) - R.bill[i]) * kbill; }
  R.bill[4] += (sgn(wl.z) - R.bill[4]) * kbill;
  { const a = R.rot[2]; R.bill[3] += (sgn(Math.cos(a) * wl.x - Math.sin(a) * wl.z) - R.bill[3]) * kbill; }

  R.frame++;
  const far = (() => { const cam = s.root.getScene().activeCamera; return cam ? V3.DistanceSquared(cam.globalPosition, s.root.getAbsolutePosition()) : 0; })();
  const lod = far > 90000 ? 3 : 1;

  /* square sails (fore, main, mizzen topsail, spritsail, sprit topsail): set, makeSail's cloth; being clewed up or
     furled, our own shape (furlSail) */
  const hideSq = onDeck, fwd = R.fwd || (R.fwd = new V3(0, 0, 1));
  for (let i = 0; i < s.sq.length; i++) { const q = s.sq[i], h = H[q.grp], sail = q.sail, show = !hideSq; if (sail.gone) continue;
    sail.mesh.setEnabled(show); if (!show) continue;
    const c = q.c, b = R.bill[q.bi], bv = R.e[q.bi]; bv.set(0, 0, b);
    // taken aback the canvas lies flat against the mast instead of bagging through it
    const amt = q.amt * press * Math.pow(h, .7) * (b < 0 ? .35 : 1);
    if (h < SET) { c[0].set(-q.fw, q.foot, q.zf); c[1].set(q.fw, q.foot, q.zf); c[2].set(-q.hw, q.y, q.z); c[3].set(q.hw, q.y, q.z);
      if (q.tip) { tipped(c[2], q.tip, q.y); tipped(c[3], q.tip, q.y); if (h < .5) { tipped(c[0], q.tip, q.y); tipped(c[1], q.tip, q.y); } }   // (its yard cockbilled)
      if (furlSail(q, c[0], c[1], c[2], c[3], fwd, bv, amt, h, q.ph, lod)) continue; }
    const fy = q.y - (q.y - q.foot) * h, fw = q.hw + (q.fw - q.hw) * h, zf = q.z + (q.zf - q.z) * h;
    c[0].set(-fw, fy, zf); c[1].set(fw, fy, zf); c[2].set(-q.hw, q.y, q.z); c[3].set(q.hw, q.y, q.z);
    if (q.tip) { tipped(c[2], q.tip, q.y); tipped(c[3], q.tip, q.y); }
    q.clew[0].copyFrom(c[0]); q.clew[1].copyFrom(c[1]); q.fz && (q.fz.h = -1);
    sail.set(c[0], c[1], c[2], c[3], bv, amt, flut * .6 + ragged, t + q.ph); }

  /* the lateen: hung from the yard on the leeward side of the mast (clear of it), brailed up to the yard to furl. Cut off
     at the mast (1760, Lt.TH): its head runs from the throat (on the yard at the mast) to the peak, its luff down the mast */
  { const Lt = s.lateen, h = H[Lt.grp], show = !onDeck, Fh = Lt.TH || Lt.F; if (!Lt.sail.gone) Lt.sail.mesh.setEnabled(show);
    if (show && !Lt.sail.gone) { const b = R.bill[3], ox = (R.latO || .42) * b, c = Lt.c, bv = R.e[3]; bv.set(b, 0, 0);
      if (R.latRun) { const sx = R.latX * b, yh = !s.mizTopFollow && s.dressed && s.dressed.yard_mizzen;
        if (yh && yh !== R.yh) { R.yh = yh; R.yhx = yh.position.x; }
        if (yh) yh.position.x = R.yhx + sx; if (R.ylat) R.ylat.position.x = sx;
        R.latRun[0].x = R.latRun[1].x = R.sx = sx; }
      const amt = 1.55 * press * Math.pow(h, .7);
      c[2].set(ox, Fh.y - .2, Fh.z - .1); c[3].set(ox, Lt.P.y - .35, Lt.P.z + .3);
      let done = false;
      if (h < SET) { c[0].set(ox, Lt.T.y, Lt.T.z); c[1].set(ox, Lt.K.y, Lt.K.z); done = furlSail(Lt, c[0], c[1], c[2], c[3], bv, bv, amt, h, 7.7, lod); }
      if (!done) { const kc = (Lt.K.z - Fh.z) / (Lt.P.z - Fh.z), yK = Fh.y + (Lt.P.y - Fh.y) * kc;   // the yard above the clew
        c[0].set(ox, Fh.y - .2 + (Lt.T.y - Fh.y + .2) * h, Fh.z + (Lt.T.z - Fh.z) * h);
        c[1].set(ox, yK - .25 + (Lt.K.y - yK + .25) * h, Lt.K.z); Lt.fz && (Lt.fz.h = -1);
        Lt.sail.set(c[0], c[1], c[2], c[3], bv, amt, flut + ragged, t + 7.7); } } }
  s.mizPivot.setEnabled(!onDeck); s.mizTopPivot.setEnabled(!onDeck); s.spritNode.setEnabled(!onDeck);

  /* headsails (1760): the head runs up the stay as they are hoisted (down to the tack to stow on the bowsprit / jib-boom),
     the clew sheeted to leeward (further out as she bears away) and hauled in to the stay as the sail comes down; the
     cloth bellies away from the wind */
  if (s.heads.length) { const sheet = Math.min(3, boom * 2.2), sc = Math.max(1, C.BEAM / 5.3), kh = Math.min(1, dt * 1.5);
    for (const hs of s.heads) { const h = H[hs.grp], show = !onDeck && h > .03, sail = hs.sail; if (sail.gone) continue; sail.mesh.setEnabled(show);
      if (!show) { hs.cl.copyFrom(hs.T); hs.sheetTo.copyFrom(hs.T); continue; }
      const c = hs.c; c[0].copyFrom(hs.T); V3.LerpToRef(hs.T, hs.Hd, h, c[2]);
      V3.LerpToRef(hs.T, hs.Hd, .1, R.tv); R.tv2.set(lee * (hs.out[0] + sheet * hs.out[1]) * sc, hs.K.y, hs.K.z);
      V3.LerpToRef(R.tv, R.tv2, Math.pow(h, .6), c[1]);
      const ax = c[2].x - c[0].x, ay = c[2].y - c[0].y, az = c[2].z - c[0].z, bx = c[1].x - c[0].x, by = c[1].y - c[0].y, bz = c[1].z - c[0].z;
      hs.n.set(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx).normalize();
      hs.bill += (sgn(hs.n.x * wl.x + hs.n.z * wl.z) - hs.bill) * kh;
      hs.n.scaleInPlace(hs.bill);
      const amt = press * h * Math.max(.8, Math.min(1.5, hs.luff / 16)) * hs.full;   // the staysail, inside the jib, a little flatter
      sail.set(c[0], c[1], c[2], c[2], hs.n, amt, flut * .8 + ragged, t + hs.ph);
      // the sheet: from the clew aft to the lee bow
      const zs = Math.min(hs.K.z - 2.5, J.Z1 - 3.5) - hs.aft; hs.cl.copyFrom(c[1]);
      hs.sheetTo.set(sgn(c[1].x) * (C.railHW(C.sAt(zs)) - .15), C.topY(C.sAt(zs)) + .3, zs); } }

  /* running rigging: transform the endpoints on the pivots into ship space */
  const runEvery = far > 640000 ? 6 : far > 90000 ? 2 : 1;
  R.runM.setEnabled(!onDeck);
  if (!onDeck && R.frame % runEvery === 0) {
    const nodes = [s.topPivot, s.mainPivot, s.mizPivot, s.mizTopPivot], M = R.runMats;
    for (let i = 0; i < 4; i++) { const n = nodes[i]; B.Quaternion.RotationYawPitchRollToRef(n.rotation.y, n.rotation.x, n.rotation.z, R.q); B.Matrix.ComposeToRef(R.one, R.q, n.position, M[i]); }
    const P = R.runPos, tv = R.tv, tv2 = R.tv2;
    for (let i = 0; i < R.run.length; i++) { const r = R.run[i], cl = r.clew; if (r.off) { P.fill(0, i * 6, i * 6 + 6); continue; }
      if (cl) r.b.copyFrom(cl.q.clew[cl.i]);   // the sheet follows the clew, set or clewed up (furl below)
      if (r.tip) V3.TransformCoordinatesToRef(tipped(tv.copyFrom(r.a), r.tip, r.a.y), M[r.pa], tv); else if (r.pa >= 0) V3.TransformCoordinatesToRef(r.a, M[r.pa], tv); else tv.copyFrom(r.a);
      if (r.pb >= 0) V3.TransformCoordinatesToRef(r.b, M[r.pb], tv2); else tv2.copyFrom(r.b);
      const o = i * 6; P[o] = tv.x; P[o + 1] = tv.y; P[o + 2] = tv.z; P[o + 3] = tv2.x; P[o + 4] = tv2.y; P[o + 5] = tv2.z; }
    R.runM.updateVerticesData(B.VertexBuffer.PositionKind, P); }

  /* colours: they stream downwind; struck, they come down (s.flagY falls to -20, as for the brigantine's flag) */
  const strike = Math.min(1, -s.flagY / 12), wf_ = .55 * w.f;
  { // the ensign: hoisted to the head of its staff; kept to windward of the lateen when that is set (it lies against
    // the sail rather than blowing through it)
    const E0 = R.E0, Hh = 2.9, Lf = 4.4, top = R.eTop.y - .15 - strike * (R.eTop.y - E0.y - .6), yb = top - Hh;
    s.ensign.mesh.setEnabled(strike < .95);
    if (strike < .95) { let dx = wl.x, dz = wl.z; const zH = R.eTop.z;
      if (H[s.lateen.grp] > .3) { const a = R.rot[2], nx = Math.cos(a), nz = -Math.sin(a), MZ = C.MIZ_Z, ox = (R.latO || .42) * R.bill[3];
        const dH = nz * (zH - MZ) - ox, sw = dH >= 0 ? 1 : -1, dn = nx * dx + nz * dz, need = (sw * .9 - dH) / Lf;
        if (sw * (dH + Lf * dn) < .9 && Math.abs(need) < .98) { let tx = dx - dn * nx, tz = dz - dn * nz, tl = Math.hypot(tx, tz);
          if (tl < .05) { tx = -Math.sin(a); tz = -Math.cos(a); tl = 1; }
          const ts = Math.sqrt(1 - need * need) / tl; dx = tx * ts + nx * need; dz = tz * ts + nz * need; } }
      const c = R.e[4]; c.set(dz, 0, -dx);
      const f0 = R.tv.set(0, yb, zH), fly = R.tv2.set(dx * Lf, yb, zH + dz * Lf);
      s.ensign.set(f0, fly, new V3(0, top, zH), new V3(fly.x, top, fly.z), c, 0, wf_, t * 1.7 + s.o.x + 3); } }
  { const jt = R.jackTop, Hh = 1.5, Lf = 2.2, top = jt.y - strike * 2, show = strike < .95 && !onDeck; s.jack.mesh.setEnabled(show);
    if (show) { const f0 = new V3(jt.x, top - Hh, jt.z), fly = new V3(jt.x + wl.x * Lf, top - Hh, jt.z + wl.z * Lf);
      s.jack.set(f0, fly, new V3(jt.x, top, jt.z), new V3(fly.x, top, fly.z), new V3(wl.z, 0, -wl.x), 0, wf_, t * 1.9 + s.o.x + 5); } }
  { const droop = Math.max(.06, .36 - .24 * Math.min(1, (w.f - .5) / .6));
    s.pennant.set(R.penBase, wl, w.f, droop, t + s.o.x * .01, far > 360000 ? 4 : 1); }

  const dtMs = performance.now() - T0; R.ms += dtMs; R.msN++;
}
