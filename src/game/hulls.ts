// @ts-nocheck
// Ship classes: hull size and shape, guns, masts, sail plan and how she sails. Every ship carries one as s.C.
// Both hulls share the sloop's lines (ship.ts SEC and the shape functions below), scaled; the Blender scripts
// (tools/blender/build_sloop.py, CLASS=brigantine) build the models from the same numbers.
import { B } from './core';
import MOW from './manofwar.json';
import FRG from './frigate.json';
import SSF from './seventyfour.json';
import SCH from './schooner.json';
const V3 = B.Vector3;

function hullClass(o) {
  const C = { ...o };
  C.L = C.Z1 - C.Z0;
  C.sAt = z => ((z - C.Z0) / C.L) * 2 - 1;
  C.halfW = s => s > 0 ? C.BEAM * (1 - Math.pow(s, 2.1)) : C.BEAM * (1 - .3 * s * s);
  C.topY = s => C.H * (1.75 + .5 * s * s + .35 * Math.pow(Math.max(s, 0), 3));
  C.keel = s => C.D * (1.5 - .6 * s);
  C.deckAt = z => C.topY(C.sAt(z)) - C.DECK_DROP;
  // the sea shader draws every hull as the sloop's outline, stretched: lengthwise scale, beamwise scale, centre
  C.seaK = [C.L / 17.4, C.BEAM / 3.05, (C.Z0 + C.Z1) / 2];
  return C;
}

/** The Bermuda sloop: one mast, a great gaff mainsail, a square topsail, a jib; eight guns. */
export const SLOOP = hullClass({
  kind: 'sloop', model: 'sloop', Z0: -8, Z1: 9.4, BEAM: 3.05, H: 1, D: 1, DECK_DROP: .72,
  GUN_Z: [3.0, .4, -2.2, -4.8], MAST_Z: 3.6, FORE_Z: 3.6,
  HULL_BOX: [new V3(-3.2, -1.9, -8.3), new V3(3.2, 2.7, 9.6)], CREW_BOX: [new V3(-3, 1.6, -8), new V3(3, 3.8, 8.6)], RIG_BOX: [new V3(-7.5, 3.2, -15.5), new V3(7.5, 26, 17.5)],
  // sailing: speed factor, closest she points (degrees off the wind before she is in irons), turning, how fast she gathers way, heel
  speed: 1, irons: 52, turn: 1, accel: 1, heelK: 1, polarK: () => 1,
  flagY: 24.4, tagZ: 3.6, cabin: [0, 1.6, -4.6, 3, .7, 2.6],
});

/** A brigantine of sixteen guns, about 84 feet on deck: square sails on the foremast (course, topsail, topgallant),
 *  a gaff mainsail on the main, staysail and jib. Bigger, stiffer and faster off the wind than the sloop; she will not
 *  point as high, turns slower and takes longer to gather way. */
export const BRIGANTINE = hullClass({
  kind: 'brigantine', model: 'brigantine', Z0: -12.2, Z1: 13.4, BEAM: 3.7, H: 1.12, D: 1.25, DECK_DROP: .78,
  GUN_Z: [9.4, 6.9, 4.4, 1.9, -.6, -3.1, -5.6, -8.1], MAST_Z: -2.0, FORE_Z: 6.2,
  HULL_BOX: [new V3(-3.9, -2.4, -12.6), new V3(3.9, 3.3, 13.7)], CREW_BOX: [new V3(-3.7, 1.9, -12), new V3(3.7, 4.5, 13)], RIG_BOX: [new V3(-9, 3.6, -16.5), new V3(9, 30.5, 25)],
  speed: 1.17, irons: 56, turn: .7, accel: .78, heelK: .78,
  // square sails drive hard with the wind abaft the beam, less well close-hauled
  polarK: off => off < 70 ? .86 + .14 * Math.max(0, (off - 56) / 14) : off < 110 ? 1 : 1 + .1 * Math.min(1, (off - 110) / 40),
  flagY: 30.2, tagZ: -2.0, cabin: [0, 2.1, -9.0, 3.6, .8, 3.4],
  // the square sails on the fore: yard height (m above the waterline), half the yard's length, and the foot below it
  SQUARES: [{ name: 'course', y: 13.6, hw: 7.4, foot: 5.2, fw: 7.9, hoist: 3 }, { name: 'topsail', y: 20.6, hw: 5.6, foot: 13.9, fw: 6.9, hoist: 1 }, { name: 'tgallant', y: 25.6, hw: 3.6, foot: 21.0, fw: 5.0, hoist: 4 }],
  FORE_TOP: 27.6, MAIN_TOP: 29.6,
  BOOM: { y: 4.9, z0: -.35, z1: -13.6 }, GAFF: { y0: 15.8, y1: 20.2, z1: -10.2 },
  BOWSPRIT: [[0, 2.9, 10.9], [0, 4.7, 24.4]],
  STAY: { tack: [0, 3.6, 13.6], head: 15.5 }, JIB: { tack: [0, 4.5, 22.6], head: 22.9 },
});

/** Piecewise-linear lookup in a [[z, value], ...] table (sorted by z, clamped at the ends). The Blender build
 *  (tools/blender/build_manofwar.py) interpolates the same tables the same way. */
export function lerpTable(tab, z) {
  if (z <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) if (z <= tab[i][0]) { const [z0, v0] = tab[i - 1], [z1, v1] = tab[i]; return v0 + (v1 - v0) * (z - z0) / (z1 - z0); }
  return tab[tab.length - 1][1];
}

/** Her lowest tier of gunports: the height of their sills, and the stations of the aftermost and foremost. */
function lowPorts(J) { const g = Object.entries(J.GUNS).filter(([k]) => k[0] !== '_').map(([, g]) => g).reduce((a, b) => b.y < a.y ? b : a);
  return { sill: g.y - g.h / 2, z0: Math.min(...g.z), z1: Math.max(...g.z) }; }

/** A man-of-war of about 1660: a two-decked third rate of 58 guns (the Speaker class of 1650), ship-rigged (three masts, square sails on the fore
 *  and main, a lateen mizzen, spritsail and sprit topsail under the bowsprit, no jib), with a stepped sheer (forecastle,
 *  waist, quarterdeck, poop), tumblehome and a gilded stern. Her lines and rig are tables in manofwar.json, shared with
 *  the Blender build. Slow to turn and to gather way, poor to windward, very hard to sink. */
export const MANOFWAR = (() => {
  const v = a => new V3(...a), J = MOW, zOf = s => J.Z0 + (s + 1) / 2 * (J.Z1 - J.Z0);
  const C = hullClass({
    kind: 'manofwar', model: 'manofwar', rig: 'ship', Z0: J.Z0, Z1: J.Z1, BEAM: J.BEAM, H: 1, D: 1, DECK_DROP: 1.6,
    GUN_Z: [], GUNS: J.GUNS, MASTS: J.MASTS, BOWSPRIT: J.BOWSPRIT, HOIST: J.HOIST, J,
    MAST_Z: J.MASTS.main.z, FORE_Z: J.MASTS.fore.z, MIZ_Z: J.MASTS.mizzen.z,
    HULL_BOX: J.HULL_BOX.map(v), CREW_BOX: J.CREW_BOX.map(v), RIG_BOX: J.RIG_BOX.map(v),
    // a great ship: 8 knots or so with the wind on the quarter, six points from the wind at best (no closer than ~66
    // degrees), slow in stays and slow to answer her helm, and she carries her canvas stiffly
    speed: 1.05, irons: 68, turn: .42, accel: .5, heelK: .55,
    polarK: off => off < 84 ? .84 + .16 * Math.max(0, (off - 68) / 16) : off < 115 ? 1 : 1 + .12 * Math.min(1, (off - 115) / 40),
    reload: 30,  // seconds for a broadside to be reloaded (other classes: RELOAD, 15)
    tough: 5, rigTough: 2.2,  // how much more punishment her hull and rig take than the sloop's
    flagY: J.FLAG.at[1], tagZ: J.MASTS.main.z, cabin: J.cabin,
  });
  // her shape comes from the tables, not the sloop's formulae
  C.halfW = s => lerpTable(J.plan, zOf(s));
  C.railHW = s => lerpTable(J.railHW, zOf(s));
  C.topY = s => lerpTable(J.rail, zOf(s));
  C.keel = s => lerpTable(J.keel, zOf(s));
  C.deckAt = z => lerpTable(J.deck, z);
  /** The outer planking's half-width at station z and height y above the maximum breadth (y >= J.maxBreadthY): the side leans
   *  in from the maximum breadth to the rail (tumblehome). Below that it is the full breadth (the Blender hull rounds
   *  down to the keel from there). The Blender build uses exactly this for the topsides. */
  C.sideX = (z, y) => { const pw = lerpTable(J.plan, z), rw = lerpTable(J.railHW, z), ry = lerpTable(J.rail, z);
    const yb = J.maxBreadthY; return y <= yb ? pw : pw - (pw - rw) * Math.pow(Math.min(1, (y - yb) / Math.max(.5, ry - yb)), 1.4); };
  // every gun, bow to stern within each tier: { z, y, tier, lb }
  C.GUN_LIST = Object.entries(J.GUNS).filter(([k]) => k[0] !== '_').flatMap(([tier, g]) => g.z.map(z => ({ z, y: g.y, tier, lb: g.lb })));
  C.PORTS = lowPorts(J);
  return C;
})();

/** A ship of c.1760 whose lines and rig are tables in a JSON shared with the Blender build (tools/blender/build_rated.py):
 *  the frigate and the 74. Same table-driven hull as the man-of-war (lerpTable, sideX); rig: 'ship' (rig.ts) with the
 *  period's jib-boom, headsails and a lateen mizzen cut off at the mast. o: the handling and toughness numbers. */
function ratedClass(J, o) {
  const v = a => new V3(...a), zOf = s => J.Z0 + (s + 1) / 2 * (J.Z1 - J.Z0);
  const C = hullClass({
    kind: J.kind, model: J.kind, rig: 'ship', era: 1760, Z0: J.Z0, Z1: J.Z1, BEAM: J.BEAM, H: 1, D: 1, DECK_DROP: 1.6,
    GUN_Z: [], GUNS: J.GUNS, MASTS: J.MASTS, BOWSPRIT: J.BOWSPRIT, HEADSAILS: J.HEADSAILS, HOIST: J.HOIST, J,
    MAST_Z: J.MASTS.main.z, FORE_Z: J.MASTS.fore.z, MIZ_Z: J.MASTS.mizzen.z,
    HULL_BOX: J.HULL_BOX.map(v), CREW_BOX: J.CREW_BOX.map(v), RIG_BOX: J.RIG_BOX.map(v),
    flagY: J.FLAG.at[1], tagZ: J.MASTS.main.z, cabin: J.cabin, ...o,
  });
  C.halfW = s => lerpTable(J.plan, zOf(s));
  C.railHW = s => lerpTable(J.railHW, zOf(s));
  C.topY = s => lerpTable(J.rail, zOf(s));
  C.keel = s => lerpTable(J.keel, zOf(s));
  C.deckAt = z => lerpTable(J.deck, z);
  C.sideX = (z, y) => { const pw = lerpTable(J.plan, z), rw = lerpTable(J.railHW, z), ry = lerpTable(J.rail, z);
    const yb = J.maxBreadthY; return y <= yb ? pw : pw - (pw - rw) * Math.pow(Math.min(1, (y - yb) / Math.max(.5, ry - yb)), 1.4); };
  C.GUN_LIST = Object.entries(J.GUNS).filter(([k]) => k[0] !== '_').flatMap(([tier, g]) => g.z.map(z => ({ z, y: g.y, tier, lb: g.lb })));
  C.PORTS = lowPorts(J);
  return C;
}

/** HMS Southampton (1757): a 32-gun frigate, twenty-six 12-pounders on one gun deck and six 6-pounders above, ship-rigged
 *  with jib and staysails and a steering wheel. The fastest ship in the game off the wind; quicker in stays than any
 *  square-rigger before her, still not as close-winded as the fore-and-aft craft. */
export const FRIGATE = ratedClass(FRG, {
  speed: 1.22, irons: 64, turn: .62, accel: .66, heelK: .7,
  polarK: off => off < 80 ? .86 + .14 * Math.max(0, (off - 64) / 16) : off < 110 ? 1 : 1 + .13 * Math.min(1, (off - 110) / 40),
  reload: 18, tough: 2.4, rigTough: 1.5,
});

/** HMS Bellona (1760): a 74-gun third rate of the French pattern, 32-pounders below, 18s above, 9s on the quarterdeck and
 *  forecastle. Stiffer, faster and handier than the old great ships, still slow in stays and slow to gather way. */
export const SEVENTYFOUR = ratedClass(SSF, {
  speed: 1.1, irons: 67, turn: .46, accel: .52, heelK: .52,
  polarK: off => off < 84 ? .85 + .15 * Math.max(0, (off - 67) / 17) : off < 115 ? 1 : 1 + .12 * Math.min(1, (off - 115) / 40),
  reload: 24, tough: 6.5, rigTough: 2.6,
});

/** A Marblehead-type topsail schooner of the late 1750s (privateer fit): the Bermuda sloop's lines with new proportions, two
 *  raked masts with gaff fore- and mainsails, a square fore topsail, staysail and jib; ten 4-pounders. Points higher and
 *  tacks quicker than anything square-rigged; the big main boom makes her slow and rolly dead before the wind. */
export const SCHOONER = (() => {
  const J = SCH, v = a => new V3(...a);
  const C = hullClass({
    kind: 'schooner', model: 'schooner', rig: 'schooner', era: 1760, J,
    Z0: J.Z0, Z1: J.Z1, BEAM: J.BEAM, H: J.H, D: J.D, DECK_DROP: J.DECK_DROP,
    GUN_Z: J.GUN_Z, gunLb: J.gunLb, MAST_Z: J.MAST_Z, FORE_Z: J.FORE_Z,
    HULL_BOX: J.HULL_BOX.map(v), CREW_BOX: J.CREW_BOX.map(v), RIG_BOX: J.RIG_BOX.map(v),
    speed: 1.08, irons: 55, turn: .95, accel: .95, heelK: .95,
    polarK: off => off > 150 ? 1 - .15 * Math.min(1, (off - 150) / 25) : off > 70 && off < 130 ? 1.04 : 1,
    flagY: J.flagY, tagZ: J.MAST_Z, cabin: J.cabin,
    SQUARES: J.SQUARES, FORE_TOP: J.FORE_TOP, MAIN_TOP: J.MAIN_TOP,
    BOOM: J.MAIN_BOOM, GAFF: J.MAIN_GAFF, FORE_BOOM: J.FORE_BOOM, FORE_GAFF: J.FORE_GAFF,
    BOWSPRIT: J.BOWSPRIT, JIBBOOM: J.JIBBOOM, STAY: J.STAY, JIB: J.JIB,
  });
  // the raised quarterdeck abaft the mainmast
  const q = J.qd, top0 = C.topY;   // C.deckAt follows C.topY, so the deck steps up with it
  const rise = z => z > q.z1 ? 0 : z > q.z1 - .4 ? q.rise * (q.z1 - z) / .4 : q.rise;
  C.topY = s => top0(s) + rise(C.Z0 + (s + 1) / 2 * C.L);
  return C;
})();
export const CLASSES = { sloop: SLOOP, brigantine: BRIGANTINE, manofwar: MANOFWAR, schooner: SCHOONER, frigate: FRIGATE, seventyfour: SEVENTYFOUR };
