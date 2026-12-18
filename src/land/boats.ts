// @ts-nocheck
// The ship's boats (skiffs) and the sloop: men board a skiff one at a time into its seats, the skiff rows as one unit,
// beaches and the men jump out and form up on the sand; or it goes alongside the sloop and the men climb her side one
// by one at the ladder and chains and regroup on deck. CONTRACT written by the lead; the BOATS agent fills it in.
//
// W.skiffs: [{ id, name, x, z, hdg, seats: [{ dx, dz, man }], state: 'beached' | 'afloat' | 'rowing' | 'alongside',
//              way: [], goal, speed }]. The view draws them from this (replacing the static boats in the cove).
import { W } from './sim';
/** Make the boats for a new raid (beached in the cove at the landing). */
export function setupSkiffs() { W.skiffs = []; }
/** These squads go to the skiff (nearest free if none given) and board one man at a time into seats. */
export function orderEmbark(units, skiff = null) {}
/** Row the skiff (with whoever is in it) to (x, z): beach it if that is the shore, else lie there. */
export function orderSkiffMove(skiff, x, z, opts = {}) {}
/** Take the skiff alongside the sloop; its men climb up her side one by one and regroup on deck. */
export function orderBoardShip(skiff) {}
/** The skiff at a world point (for the UI's picking), or null. */
export function skiffAt(x, z) { return null; }
/** Every simulation step, from sim.ts. */
export function stepBoats(dt) {}
