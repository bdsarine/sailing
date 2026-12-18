// @ts-nocheck
// Local avoidance between men (RVO / ORCA style): each man has a preferred velocity; this adjusts it so nobody walks
// into anybody, friend or foe, and two squads meeting on a narrow quay pass or wait rather than overlap.
// CONTRACT written by the lead; the NAV agent implements it.
/** agents: [{ x, z, vx, vz (preferred velocity in), r (radius m), vmax, prio (0..1: higher keeps its line, the
 *  other gives way), out: { vx, vz } (written) }]. Cheap: spatial hash, only near neighbours. */
export function rvoStep(agents, dt) { for (const a of agents) { a.out = a.out || {}; a.out.vx = a.vx; a.out.vz = a.vz; } }
