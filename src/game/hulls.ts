// @ts-nocheck
// Ship classes: hull size and shape, guns, masts, sail plan and how she sails. Every ship carries one as s.C.
// Both hulls share the sloop's lines (ship.ts SEC and the shape functions below), scaled; the Blender scripts
// (tools/blender/build_sloop.py, CLASS=brigantine) build the models from the same numbers.
import { B } from './core';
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
export const CLASSES = { sloop: SLOOP, brigantine: BRIGANTINE };
