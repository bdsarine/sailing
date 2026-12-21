// @ts-nocheck
// The ship in the raid: the player's own ship from the sea battle (any class in game/hulls.ts), or the Bermuda sloop for a
// raid from the chart. Everything the raid needs to know about her comes from here: her length and beam, her deck, her
// guns, how fast she sails and turns, how deep she draws, how hard she is to hurt. setRaidShip(kind) before setupRaid.
import { CLASSES } from '../game/hulls';

/** How deep each class draws, metres (loaded, with a little under her keel to spare): a sloop goes where a 74 cannot. */
export const DRAUGHT = { sloop: 2.2, schooner: 2.4, brigantine: 3.2, frigate: 4.8, manofwar: 5.2, seventyfour: 6.4 };
const NAME = { sloop: 'sloop', schooner: 'schooner', brigantine: 'brigantine', frigate: 'frigate', manofwar: 'man-of-war', seventyfour: '74' };

/** The raid's ship. sim.ts re-exports it as SHIP (range, reload, guns, beam, speed, draught: the parts the sim uses). */
export const RS: any = { range: { round: 480, grape: 170 } };

export function setRaidShip(kind = 'sloop') {
  const C = CLASSES[kind] || CLASSES.sloop; kind = C.kind;
  // one broadside: every gun down one side, on every deck (the class lists one side's)
  const guns = (C.GUN_LIST ? C.GUN_LIST.map(g => g.z) : C.GUN_Z).slice().sort((a, b) => b - a);
  Object.assign(RS, {
    kind, C, name: NAME[kind] || kind, model: C.model,
    Z0: C.Z0, Z1: C.Z1, L: C.L, BEAM: C.BEAM, mid: (C.Z0 + C.Z1) / 2,
    /** Half her breadth at lz (her own frame, metres from the origin, + forward). */
    halfW: lz => C.halfW(Math.max(-1, Math.min(1, C.sAt(lz)))),
    /** Her deck's height at lz above the waterline (the land view sets every hull .1 m down). */
    deckAt: lz => C.deckAt(Math.max(C.Z0 + .3, Math.min(C.Z1 - .3, lz))) - .1,
    guns, beam: C.BEAM,
    // a broadside reloads in the raid's own time (24 s for the sloop's 6-pounders), heavier batteries slower
    reload: 24 * (C.reload || 15) / 15,
    speed: 3 * (C.speed || 1), turn: .12 * (C.turn || 1),
    draught: -(DRAUGHT[kind] || 2.2), tough: C.tough || 1,
    masts: [C.FORE_Z, C.MAST_Z, C.MIZ_Z].filter(z => Number.isFinite(z)),
  });
  return RS;
}
setRaidShip('sloop');

/** How many men go ashore from a crew: about three in eight, in squads of five, normally twenty to sixty (twelve
 *  squads: two to a boat in the six boats). The rest stay aboard to work her and her guns. */
export const landingSquads = (crew = 80) => {
  // A battle can continue with as few as 14 hands. Never launch more than are aboard.
  return Math.min(Math.floor(crew / 5), 12, Math.max(4, Math.round(crew * .375 / 5)));
};
