// @ts-nocheck
// Squad movement for the player's men: squads of 5 following an invisible anchor, formations that suit the ground
// (wedge in the open, line on beaches, single file on quays and alleys), human timing and jitter, group orders,
// waypoints, facing, stuck handling. CONTRACT written by the lead; the SQUAD agent fills it in (same signatures).
//
// Data on a unit u (a squad; sim.ts makeUnit): u.anchor {x,z} is the invisible point the squad follows (u.x/u.z stay the
// anchor for compatibility); u.orders: queued waypoints [{x, z, face}] (shift-click); u.dest {x, z, face} the current
// destination; u.formation: 'wedge' | 'line' | 'file' | 'column' | 'spread' (what it is in now, for the HUD);
// u.holdPos: true = H (hold position, don't chase); u.slotOf: man index -> slot index.
// Data on a man m: m.anim: 'idle' | 'walk' | 'run' | 'wade' | 'sit' | 'climb' (the view picks clips from it; combat
// clips still come from m.foe/swingT etc. as now); m.y: height override (on a boat seat, the ship's deck, climbing);
// undefined = on the ground (hAt). m.ride: the skiff he sits in (boats.ts), m.onShip: on the sloop's deck.

/** Move these squads to (x, z). Several squads: each gets its own spot round the point, keeping their positions
 *  relative to one another. face: radians to face on arrival (right-drag), else the direction of travel.
 *  queue: true appends a waypoint (shift) instead of replacing the orders. */
export function orderGroupMove(units, x, z, opts = {}) {}
/** S: stop where they are. */
export function orderStop(units) {}
/** H: hold position (they stand and fight where they are, no chasing). on = false releases. */
export function orderHold(units, on = true) {}
/** What a move order to (x, z) would do, for the UI to draw in the same frame as the click: per squad its path and
 *  its men's end slots. */
export function previewMove(units, x, z, opts = {}) { return units.map(u => ({ u, path: [{ x: u.x, z: u.z }, { x, z }], slots: [] })); }
/** Form a squad up at (x, z) facing face (used by boats.ts when men land from a skiff or regroup on deck). */
export function formUp(u, x, z, face) {}
/** Every simulation step for every unit, from sim.ts (replaces the old moveUnit/moveMen/spread for player squads;
 *  enemy units may keep the old code). */
export function stepSquads(dt) {}
