// @ts-nocheck
// The schooner's rig (c.1760, hulls.ts SCHOONER, numbers in schooner.json): two raked masts with gaff foresail and mainsail
// (main on a long boom, the fore on a short one), a square fore topsail sheeted to a bare fore yard, fore staysail and jib on
// the bowsprit and short jib-boom. No flying jib, fore topgallant, main topsail or gaff topsails (era rules).
// Placeholder spars go into s.proc (the Blender model replaces them); the sails and the rigging are ours and stay.
// Pivots, each turning about its own RAKED mast (the axis leans aft by FORE_RAKE / MAIN_RAKE degrees and passes through the
// deck at FORE_Z / MAST_Z; the pivot itself stands where that axis meets the waterline, so the model loader's
// "origin - pivot z" still places its parts): s.mainPivot swings the main boom and gaff (glb 'boom', 'gaff'), s.forePivot the
// fore boom and gaff ('fore_boom', 'fore_gaff'), s.topPivot braces the fore yard and topsail yard ('yard_fore').
// Hoists (s.hoist, the 5-array resetShip and game.ts make): 0 mainsail (.78 = reefed, the gaff lowered by a reef's depth),
// 1 fore topsail, 2 headsails (staysail and jib), 3 foresail, 4 spare. Sail states: 0 none, 1 fighting sail (foresail,
// reefed main, topsail, staysail, jib), 2 all plain sail.
import { B, V3, D2R, scene } from './core';
import { makeSail, spar, CUTS } from './ship';
import { ropeLook, furlSail, SET } from './rig';

const WANT = [[0, 0, 0, 0, 0], [.78, 1, 1, 1, 0], [1, 1, 1, 1, 1]];
const YZ = .5;            // the fore yards hang this far forward of the mast
const JAW = .28;          // gaff and boom jaws sit this far abaft the mast's axis
const sgn = x => x < 0 ? -1 : 1;
const BOOM_MAX = 65 * D2R; // the booms swing out no further than this (sailShip allows 80 degrees)

export function buildSchoonerRig(s) {
  const C = s.C, J = C.J, id = s.o.id, root = s.root;
  const v = a => new V3(a[0], a[1], a[2]);
  /* the raked masts: axis through (0, deck, Z), leaning aft; pivots where the axis meets the waterline */
  const mast = (Z, rakeDeg, head, top) => { const r = rakeDeg * D2R, tn = Math.tan(r), yd = C.deckAt(Z), zp = Z + yd * tn;
    return { Z, r, tn, yd, zp, head, top, ax: new V3(0, Math.cos(r), -Math.sin(r)), z: y => zp - y * tn, at: (y, dz = 0) => new V3(0, y, zp - y * tn + dz) }; };
  const F = mast(C.FORE_Z, J.FORE_RAKE || 0, J.FORE_HEAD, C.FORE_TOP), M = mast(C.MAST_Z, J.MAIN_RAKE || 0, J.MAIN_HEAD, C.MAIN_TOP);
  s.forePivot = new B.TransformNode(id + 'fp', scene); s.forePivot.parent = root;
  s.forePivot.position.set(0, 0, F.zp); s.topPivot.position.set(0, 0, F.zp); s.mainPivot.position.set(0, 0, M.zp);
  for (const p of [s.forePivot, s.topPivot, s.mainPivot]) p.rotationQuaternion = B.Quaternion.Identity();
  const loc = (m, p) => new V3(p.x, p.y, p.z - m.zp);   // root space -> pivot space (at rest)

  /* placeholder spars. Static ones merged into one mesh (one draw call until the model replaces it) */
  const stat = [];
  for (const [k, m, d] of [['f', F, .42], ['m', M, .46]]) {
    stat.push(spar(id + k + 'L', m.at(m.yd - .4), m.at(m.head + .9), d, d * .7));                 // lower mast, with its doubling
    stat.push(spar(id + k + 'T', m.at(m.head - 1.5), m.at(m.top), d * .5, d * .26));              // topmast
    const cap = B.MeshBuilder.CreateBox(id + k + 'cap', { width: d * 1.1, height: .3, depth: d * 2.6 }, scene); cap.position.copyFrom(m.at(m.head + .9, .12)); cap.rotation.x = m.r; stat.push(cap);
    const xt = B.MeshBuilder.CreateBox(id + k + 'xt', { width: 1.5, height: .14, depth: .5 }, scene); xt.position.copyFrom(m.at(m.head - .1)); xt.rotation.x = m.r; stat.push(xt); }
  stat.push(spar(id + 'bsp', v(J.BOWSPRIT[0]), v(J.BOWSPRIT[1]), .38, .22), spar(id + 'jbm', v(J.JIBBOOM[0]), v(J.JIBBOOM[1]), .2, .1));
  const masts = B.Mesh.MergeMeshes(stat, true, true); masts.name = id + 'masts'; masts.parent = root; masts.isPickable = false; s.proc.push(masts);

  // booms (fixed in their pivots) and gaffs (a node at the jaws, so it can be lowered and its peak dropped)
  const BM = C.BOOM, GM = C.GAFF, BF = C.FORE_BOOM, GF = C.FORE_GAFF;
  const gaffDef = (m, G) => { const Jw = loc(m, m.at(G.y0, -JAW)), P = loc(m, new V3(0, G.y1, G.z1)); return { m, Jw, P, a0: Math.atan2(P.y - Jw.y, Jw.z - P.z), jw: Jw.clone(), pk: P.clone(), node: null, rest: null }; };
  const gM = gaffDef(M, GM), gF = gaffDef(F, GF);
  const boomDef = (m, Bo) => ({ Jw: loc(m, m.at(Bo.y, -JAW)), E: loc(m, new V3(0, Bo.y + .15, Bo.z1)) });
  const bM = boomDef(M, BM), bF = boomDef(F, BF);
  const gaffNode = (name, g, parent) => { const n = new B.TransformNode(name, scene); n.parent = parent; n.position.copyFrom(g.Jw);
    spar(name + 'c', V3.Zero(), g.P.subtract(g.Jw), .24, .14, n); return n; };
  s.boom = spar(id + 'boom', bM.Jw, bM.E, .3, .2, s.mainPivot);
  s.gaff = gaffNode(id + 'gaff', gM, s.mainPivot);
  s.foreBoom = spar(id + 'fboom', bF.Jw, bF.E, .24, .17, s.forePivot);
  s.foreGaff = gaffNode(id + 'fgaff', gF, s.forePivot);
  // the fore yards (the fore yard itself carries no sail here; the topsail is sheeted to its arms)
  const Q = C.SQUARES, yardOf = q => loc(F, F.at(q.y, YZ));
  const yards = Q.map((q, i) => { const c = yardOf(q); return [spar(id + 'yd' + i + 'a', c, c.add(new V3(-q.hw, 0, 0)), .26 - i * .06, .14), spar(id + 'yd' + i + 'b', c, c.add(new V3(q.hw, 0, 0)), .26 - i * .06, .14)]; }).flat();
  const yardM = B.Mesh.MergeMeshes(yards, true, true); yardM.name = id + 'yards'; yardM.parent = s.topPivot; yardM.isPickable = false;
  s.proc.push(s.boom, s.gaff, s.foreBoom, s.foreGaff, yardM);

  /* sails */
  const sm = s.sm;
  s.main = makeSail(id + 'ms', s.mainPivot, sm, 16, false, CUTS.gaff);
  s.fore = makeSail(id + 'fs', s.forePivot, sm, 14, false, CUTS.gaff);
  const TQ = Q.find(q => !q.noSail), FY = Q.find(q => q.noSail) || TQ;
  const ty = yardOf(TQ), fy = yardOf(FY);
  // the topsail: N 16, so its hanging folds stay soft (at 12 the middle one broke into a hard crease that read as a seam);
  // ONE reef band in 1760 (sm.reef1 where materials.ts offers it; else the topsails' two-band cloth)
  s.topsail = { sail: makeSail(id + 'ts', s.topPivot, sm.reef1 || sm.reef || sm, 16), N: 16, c: [new V3(), new V3(), new V3(), new V3()], clew: [new V3(), new V3()], ph: 3.3,
    y: TQ.y - .12, hw: TQ.hw - .25, z: ty.z, foot: Math.max(TQ.foot, FY.y + .1), fw: Math.min(TQ.fw, FY.hw - .3), zf: fy.z + .15 };
  // headsails on their stays: the staysail on the forestay (masthead to the bowsprit), the jib on the fore topmast stay (topmast
  // head to the jib-boom); the head of each runs up the stay
  const stayPt = (tack, top, y) => V3.Lerp(tack, top, (y - tack.y) / (top.y - tack.y));
  const head = (spec, top) => { const T = v(spec.tack), Hd = stayPt(T, top, spec.head);
    return { T, Hd, K: v(spec.clew || [0, spec.head * .2, T.z - 2.5]), top, luff: V3.Distance(T, Hd), bill: 1, n: new V3(), cl: new V3(), sheetTo: new V3(), c: [new V3(), new V3(), new V3()] }; };
  const foreHead = F.at(F.head - .35, .1), foreTmHead = F.at(Math.max(C.JIB.head + .25, F.top - .6), .05);
  s.hsStay = head(C.STAY, foreHead); s.hsJib = head(C.JIB, foreTmHead);
  s.stay = s.hsStay.sail = makeSail(id + 'st', root, sm, 8, false, CUTS.stay);
  s.jib = s.hsJib.sail = makeSail(id + 'jb', root, sm, 10, false, CUTS.stay);
  s.sails = [s.main, s.fore, s.topsail.sail, s.jib, s.stay];
  // where the colours fly: above the RAKED main truck (ship.ts draws s.flag at C.MAST_Z unless s.flagZ is set)
  s.flagZ = M.z(C.flagY);

  /* standing rigging (one line system): shrouds, topmast shrouds, stays, backstays, bowsprit rigging */
  const lines = [], sideAt = z => C.halfW(C.sAt(z)), railAt = z => C.topY(C.sAt(z));
  // the shrouds end at the model's lower deadeyes on the small channels (J.CHAINS: z fore to aft per mast). build_schooner.py
  // stands each channel's deadeyes in a row at x = halfW + .34, y = topY - .14 of the channel's middle (the mean of its z's);
  // the rope ends at the top of the disc (r .1). Without CHAINS: three a side on the rail, a little abaft the mast
  const CHN = J.CHAINS, dead = (key, m) => { const zs = CHN && CHN[key];
    if (!zs || !zs.length) return [0, 1, 2].map(k => { const z = m.Z - .35 - k * .62; return [z, sideAt(z) + .2, railAt(z) - .1]; });
    const zc = zs.reduce((a, z) => a + z, 0) / zs.length;
    return zs.map(z => [z, sideAt(zc) + .34, railAt(zc) - .14 + .08]); };
  // how far each boom may swing before it would bear on its lee shrouds: the angle of the aftmost deadeye (where the
  // backstay sets up too) from the mast, less a few degrees for the boom's and the shroud's thickness
  const swing = {};
  for (const [key, m] of [['fore', F], ['main', M]]) { const de = dead(key, m), [za, xa, ya] = de[de.length - 1];
    swing[key] = Math.min(BOOM_MAX, Math.atan2(xa - .25, Math.max(.1, m.z(ya) - za)) - 5 * D2R);
    for (const sd of [-1, 1]) {
      for (const [z, x, y] of de) lines.push([new V3(sd * x, y, z), m.at(m.head - .6, -.05).add(new V3(sd * .24, 0, 0))]);
      // topmast shroud to the crosstrees, and a topmast backstay set up at the aftmost deadeye
      lines.push([m.at(m.head - .1).add(new V3(sd * .72, 0, 0)), m.at(m.top - .8).add(new V3(sd * .1, 0, 0))]);
      const [zb, xb, yb] = de[de.length - 1]; lines.push([new V3(sd * xb, yb, zb), m.at(m.top - .9).add(new V3(sd * .1, 0, 0))]); } }
  // stays: the forestay (the staysail's luff, carried to the masthead), the fore topmast stay (the jib's), the main stay to
  // the foremast head and the main topmast stay to the fore topmast head
  lines.push([s.hsStay.T, foreHead], [s.hsJib.T, foreTmHead], [v(J.JIBBOOM[1]), foreTmHead]);
  lines.push([M.at(M.head - .4, .15), F.at(F.head - .7, -.25)], [M.at(M.top - .9, .08), F.at(F.top - 1.3, -.05)]);
  // bowsprit: a bobstay down to the stem, a shroud to each bow
  const bs0 = v(J.BOWSPRIT[0]), bs1 = v(J.BOWSPRIT[1]), bsAt = k => V3.Lerp(bs0, bs1, k);
  const stem = new V3(0, 1.1, C.Z1 - .35);
  lines.push([bsAt(.62).add(new V3(0, -.15, 0)), stem], [bsAt(.4).add(new V3(0, -.15, 0)), stem.add(new V3(0, .5, -.25))]);
  for (const sd of [-1, 1]) { const zb = C.Z1 - 1.4; lines.push([bsAt(.55), new V3(sd * (sideAt(zb) + .05), railAt(zb) - .2, zb)]); }
  const rig = ropeLook(B.MeshBuilder.CreateLineSystem(id + 'srig', { lines, updatable: true }, scene), 'standing'); rig.parent = root;
  s.ropes = [{ mesh: rig, lines }];   // (falling.ts takes out what parts with a mast)

  /* running rigging (moves with the spars): endpoints in a pivot's space (pa/pb: 0 fore, 1 main, 2 top, -1 root), or on a
     gaff (ga: [gaff, u]) or a clew (cl: [sail, i]); recomputed in ship space each frame. mast, level: what it goes with (falling.ts) */
  const run = [], P0 = 0, P1 = 1, P2 = 2, onMain = { mast: 'main', level: 0 }, onFore = { mast: 'fore', level: 0 }, onTop = { mast: 'fore', level: 1 };
  const taff = new V3(0, railAt(C.Z0 + .7) + .25, C.Z0 + .7);
  run.push({ pa: P1, a: bM.E.add(new V3(0, 0, .5)), pb: -1, b: taff, ...onMain });                                         // main sheet
  run.push({ pa: P1, a: bM.E, pb: -1, b: M.at(M.head - .2, -.2), ...onMain });                                             // main topping lift
  for (const u of [.42, .82]) run.push({ pa: P1, ga: [gM, u], a: new V3(), pb: -1, b: M.at(M.head + .4, -.1), ...onMain }); // main peak halyards
  run.push({ pa: P0, a: bF.E, pb: -1, b: new V3(0, C.deckAt(BF.z1 - .4) + .25, BF.z1 - .4), ...onFore });                  // fore sheet to its horse
  for (const u of [.45, .85]) run.push({ pa: P0, ga: [gF, u], a: new V3(), pb: -1, b: F.at(F.head + .4, -.1), ...onFore }); // fore peak halyards
  for (const sd of [-1, 1]) { const fa = fy.add(new V3(sd * (FY.hw - .2), 0, 0)), ta = ty.add(new V3(sd * (TQ.hw - .15), 0, 0));
    run.push({ pa: P2, a: fa, pb: P2, b: loc(F, F.at(F.head + .5)), ...onFore });                                          // fore yard lift
    run.push({ pa: P2, a: ta, pb: P2, b: loc(F, F.at(F.top - .5)), ...onTop });                                           // topsail lift
    run.push({ pa: P2, a: fa, pb: -1, b: M.at(M.head - 2.2).add(new V3(sd * .3, 0, .2)), ...onFore });                     // fore braces, aft to the mainmast
    run.push({ pa: P2, a: ta, pb: -1, b: M.at(M.head + .6).add(new V3(sd * .2, 0, .15)), ...onTop });                     // topsail braces
    run.push({ pa: P2, a: fa.add(new V3(-sd * .25, 0, 0)), pb: P2, cl: [s.topsail, sd < 0 ? 0 : 1], b: new V3(), ...onTop }); } // topsail sheets
  for (const hs of [s.hsStay, s.hsJib]) run.push({ pa: -1, a: hs.cl, pb: -1, b: hs.sheetTo, sail: hs.sail });                   // headsail sheets
  const runM = B.MeshBuilder.CreateLineSystem(id + 'run', { lines: run.map(() => [V3.Zero(), new V3(0, 1, 0)]), updatable: true }, scene);
  ropeLook(runM, 'running'); runM.parent = root; runM.alwaysSelectAsActiveMesh = true;

  s.RS = { F, M, gM, gF, bM, bF, run, runM, runPos: new Float32Array(run.length * 6), mats: [B.Matrix.Identity(), B.Matrix.Identity(), B.Matrix.Identity()],
    ang: [0, 0, 0], one: new V3(1, 1, 1), wl: new V3(), tv: new V3(), tv2: new V3(), fwd: new V3(0, 0, 1), up: new V3(0, 1, 0), e: [new V3(), new V3(), new V3()],
    bill: [1, 1, 1], frame: 0, ms: 0, msN: 0, swing, c: [new V3(), new V3(), new V3(), new V3()],
    furlM: { sail: s.main, N: 16, clew: [new V3(), new V3()] }, furlF: { sail: s.fore, N: 14, clew: [new V3(), new V3()] } };
}

/** Turn pivot p about its raked mast axis ax by angle a. */
const turn = (p, ax, a) => { B.Quaternion.RotationAxisToRef(ax, a, p.rotationQuaternion); };

/** Lower and droop a gaff for hoist h (1 = full, .78 = one reef down, 0 = on the boom): the jaws slide down the mast, the
 *  peak comes down as the sail is struck. Moves whatever node is the gaff (placeholder or the model's), about its jaws. */
function gaffAt(g, node, h, boomY) {
  const drop = (1 - h) * Math.max(0, g.Jw.y - boomY - .85), k = Math.min(1, Math.max(0, h / .6)), a = .04 + (g.a0 - .04) * k * k * (3 - 2 * k), phi = a - g.a0;
  const ax = g.m.ax; g.jw.set(g.Jw.x - ax.x * drop, g.Jw.y - ax.y * drop, g.Jw.z - ax.z * drop);
  const dy = g.P.y - g.Jw.y, dz = g.P.z - g.Jw.z, c = Math.cos(phi), sn = Math.sin(phi);
  g.pk.set(g.jw.x, g.jw.y + dy * c - dz * sn, g.jw.z + dy * sn + dz * c);
  if (!node) return;
  if (node !== g.node) { g.node = node; g.rest = node.position.clone(); }
  const ry = g.rest.y - g.Jw.y, rz = g.rest.z - g.Jw.z;
  node.position.set(g.rest.x + g.jw.x - g.Jw.x, g.jw.y + ry * c - rz * sn, g.jw.z + ry * sn + rz * c);
  if (node.rotationQuaternion) node.rotationQuaternion = null;
  node.rotation.x = phi;
}

export function stepSchoonerRig(s, dt, k) {
  const RS = s.RS; if (!RS) return;
  const T0 = performance.now(), C = s.C, H = s.hoist, { t, windTo } = s.air;
  const { lee, flut, ragged, press, boom, onDeck } = k;
  const wl = V3.TransformNormalToRef(windTo, s.inv, RS.wl); wl.y = 0; wl.normalize();

  /* hoisting */
  const want = WANT[s.sail] || WANT[0], kh = Math.min(1, dt * 1.2);
  for (let g = 0; g < 5; g++) H[g] += (want[g] - H[g]) * kh;

  /* the spars swing about the raked masts: the main boom as sailShip swings it (mainPivot.rotation.y), the fore boom a
     little inside it, the fore yards braced as sailShip braces them (topPivot.rotation.y) */
  RS.ang[0] += (-lee * boom * .92 - RS.ang[0]) * Math.min(1, dt * 1.5);
  const sw = RS.swing, aMb = Math.max(-sw.main, Math.min(sw.main, s.mainPivot.rotation.y));   // sailShip swings it up to 80 degrees
  turn(s.mainPivot, RS.M.ax, aMb);
  RS.ang[0] = Math.max(-sw.fore, Math.min(sw.fore, RS.ang[0]));
  turn(s.forePivot, RS.F.ax, RS.ang[0]);
  turn(s.topPivot, RS.F.ax, s.topPivot.rotation.y);
  s.forePivot.setEnabled(!onDeck);

  /* which way each sail bellies: + local x (gaff sails), + local z (topsail) toward the wind's way */
  const kb = Math.min(1, dt * 2), aM = aMb, aF = RS.ang[0], aT = s.topPivot.rotation.y;
  RS.bill[0] += (sgn(Math.cos(aM) * wl.x - Math.sin(aM) * wl.z) - RS.bill[0]) * kb;
  RS.bill[1] += (sgn(Math.cos(aF) * wl.x - Math.sin(aF) * wl.z) - RS.bill[1]) * kb;
  RS.bill[2] += (sgn(Math.sin(aT) * wl.x + Math.cos(aT) * wl.z) - RS.bill[2]) * kb;

  RS.frame++;
  const cam = s.root.getScene().activeCamera, far = cam ? V3.DistanceSquared(cam.globalPosition, s.root.getAbsolutePosition()) : 0, lod = far > 90000 ? 3 : 1;

  /* gaff sails: set between boom and gaff; struck, the gaff comes down onto the boom and the canvas is stowed along it */
  if (!s.foreGaff || s.foreGaff.isDisposed?.()) s.foreGaff = s.forePivot.getChildren(n => /_fore_gaff$/.test(n.name), true)[0] || null;
  const gaffSail = (sail, fz, g, bo, h, bill, bvec, amt0, ph) => {
    gaffAt(g, g === RS.gM ? s.gaff : s.foreGaff, h, bo.Jw.y);
    if (sail.gone) return; sail.mesh.setEnabled(!onDeck); if (onDeck) return;
    const c = RS.c, bv = bvec.set(bill, 0, 0), tn = g.m.tn, yT = bo.Jw.y + .32;
    c[0].set(0, yT, -yT * tn - JAW - .1); c[1].set(0, bo.E.y + .2, bo.E.z + .45);                    // tack at the mast, clew near the boom end
    c[2].set(0, g.jw.y - .22, g.jw.z - .12); c[3].set(g.pk.x, g.pk.y - .25, g.pk.z + .3);             // throat and peak under the gaff
    if (h < .15) { furlSail(fz, c[2], c[3], c[0], c[1], bv, bv, 0, h / .15, ph, lod); return; }
    fz.fz && (fz.fz.h = -1);
    sail.set(c[0], c[1], c[2], c[3], bv, amt0 * press * Math.pow(Math.min(1, h), .8), flut + ragged, t + ph); };
  gaffSail(s.main, RS.furlM, RS.gM, RS.bM, H[0], RS.bill[0], RS.e[0], 1.6, 0);
  gaffSail(s.fore, RS.furlF, RS.gF, RS.bF, H[3], RS.bill[1], RS.e[1], 1.45, 4.1);

  /* the fore topsail: set, makeSail's cloth; clewed up and furled on its yard, rig.ts furlSail */
  { const q = s.topsail, h = H[1], sail = q.sail, show = !onDeck && !sail.gone; if (!sail.gone) sail.mesh.setEnabled(show);
    if (show) { const c = q.c, b = RS.bill[2], bv = RS.e[2].set(0, 0, b), amt = 1.45 * press * Math.pow(h, .7) * (b < 0 ? .35 : 1);
      let done = false;
      if (h < SET) { c[0].set(-q.fw, q.foot, q.zf); c[1].set(q.fw, q.foot, q.zf); c[2].set(-q.hw, q.y, q.z); c[3].set(q.hw, q.y, q.z);
        done = furlSail(q, c[0], c[1], c[2], c[3], RS.fwd, bv, amt, h, q.ph, lod); }
      if (!done) { const fy = q.y - (q.y - q.foot) * h, fw = q.hw + (q.fw - q.hw) * h, zf = q.z + (q.zf - q.z) * h;
        c[0].set(-fw, fy, zf); c[1].set(fw, fy, zf); c[2].set(-q.hw, q.y, q.z); c[3].set(q.hw, q.y, q.z);
        q.clew[0].copyFrom(c[0]); q.clew[1].copyFrom(c[1]); q.fz && (q.fz.h = -1);
        sail.set(c[0], c[1], c[2], c[3], bv, amt, flut * .6 + ragged, t + q.ph); } } }

  /* headsails: hoisted up their stays, sheeted to leeward (further out as she bears away), bellying away from the wind */
  { const sheet = Math.min(3, boom * 2.2), h = H[2];
    for (const [hs, out, ph] of [[s.hsStay, [.35, .7], 2.2], [s.hsJib, [.95, 1.1], 2.9]]) { const sail = hs.sail, show = !onDeck && h > .03; if (sail.gone) continue;
      sail.mesh.setEnabled(show);
      if (!show) { hs.cl.copyFrom(hs.T); hs.sheetTo.copyFrom(hs.T); continue; }
      const c = hs.c; c[0].copyFrom(hs.T); V3.LerpToRef(hs.T, hs.Hd, h, c[2]);
      V3.LerpToRef(hs.T, hs.Hd, .1, RS.tv); RS.tv2.set(lee * (out[0] + sheet * out[1]), hs.K.y, hs.K.z);
      V3.LerpToRef(RS.tv, RS.tv2, Math.pow(h, .6), c[1]);
      const ax = c[2].x - c[0].x, ay = c[2].y - c[0].y, az = c[2].z - c[0].z, bx = c[1].x - c[0].x, by = c[1].y - c[0].y, bz = c[1].z - c[0].z;
      hs.n.set(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx).normalize();
      hs.bill += (sgn(hs.n.x * wl.x + hs.n.z * wl.z) - hs.bill) * Math.min(1, dt * 1.5); hs.n.scaleInPlace(hs.bill);
      sail.set(c[0], c[1], c[2], c[2], hs.n, press * h * Math.max(.8, Math.min(1.3, hs.luff / 12)), flut * .8 + ragged, t + ph);
      const zs = Math.min(hs.K.z - 2.2, C.Z1 - 2.2); hs.cl.copyFrom(c[1]);
      hs.sheetTo.set(sgn(c[1].x) * (C.halfW(C.sAt(zs)) - .1), C.topY(C.sAt(zs)) + .1, zs); } }

  /* running rigging */
  const runEvery = far > 640000 ? 6 : far > 90000 ? 2 : 1;
  RS.runM.setEnabled(!onDeck);
  if (!onDeck && RS.frame % runEvery === 0) {
    const nodes = [s.forePivot, s.mainPivot, s.topPivot], Mx = RS.mats;
    for (let i = 0; i < 3; i++) B.Matrix.ComposeToRef(RS.one, nodes[i].rotationQuaternion, nodes[i].position, Mx[i]);
    const P = RS.runPos, tv = RS.tv, tv2 = RS.tv2;
    for (let i = 0; i < RS.run.length; i++) { const r = RS.run[i]; if (r.off) { P.fill(0, i * 6, i * 6 + 6); continue; }
      if (r.ga) V3.LerpToRef(r.ga[0].jw, r.ga[0].pk, r.ga[1], r.a);
      if (r.cl) r.b.copyFrom(r.cl[0].clew[r.cl[1]]);
      if (r.pa >= 0) V3.TransformCoordinatesToRef(r.a, Mx[r.pa], tv); else tv.copyFrom(r.a);
      if (r.pb >= 0) V3.TransformCoordinatesToRef(r.b, Mx[r.pb], tv2); else tv2.copyFrom(r.b);
      const o = i * 6; P[o] = tv.x; P[o + 1] = tv.y; P[o + 2] = tv.z; P[o + 3] = tv2.x; P[o + 4] = tv2.y; P[o + 5] = tv2.z; }
    RS.runM.updateVerticesData(B.VertexBuffer.PositionKind, P); }

  RS.ms += performance.now() - T0; RS.msN++;
}
