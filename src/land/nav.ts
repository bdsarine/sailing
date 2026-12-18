// @ts-nocheck
// Navigation for the raid's men and boats: what is walkable (and how fast), water depth, clearance (how much room there
// is: open ground, a beach, a narrow quay or alley), paths, shared flow fields for big group moves.
// CONTRACT written by the lead; the NAV agent replaces these simple versions with the real ones (same signatures).
// World axes as terrain.ts: x east, z south, metres, water level y = 0.
import { hAt, coastD, inside, path as gridPath, clearFine, paceAt, QUAY, BOUNDS } from './terrain';

/** Water under a point: 'dry', 'shallow' (wadeable: slows men, they wade) or 'deep' (men cannot enter; boats can).
 *  depth: metres of water (0 when dry). The quay deck counts as dry. */
export function water(x, z) { if (onQuay(x, z)) return { kind: 'dry', depth: 0 }; const h = hAt(x, z);
  return h >= 0 ? { kind: 'dry', depth: 0 } : h > -1.1 ? { kind: 'shallow', depth: -h } : { kind: 'deep', depth: -h }; }
export const onQuay = (x, z) => Math.abs(x - QUAY.x) < QUAY.w / 2 && z > QUAY.z0 - 1 && z < QUAY.z1 + 1;
/** Can a man stand here (walls and deep water block; the quay is walkable). */
export function walkable(x, z) { return !inside(x, z, .3) && (onQuay(x, z) || water(x, z).kind !== 'deep'); }
/** Speed factor for a man here: ground pace (jungle, mangrove...) times wading in shallow water (~.45). 0 = blocked. */
export function paceFor(x, z) { if (!walkable(x, z)) return 0; const w = water(x, z); return w.kind === 'shallow' ? .45 * paceAt(x, z) : paceAt(x, z); }
/** Metres from here to the nearest wall, deep water or quay edge (how much room a squad has). */
export function clearance(x, z) { let r = 0; while (r < 12 && walkable(x + r, z) && walkable(x - r, z) && walkable(x, z + r) && walkable(x, z - r)) r += 1; return r; }
/** The narrowest clearance along a path ahead (from x,z through the waypoints, for the next len metres). */
export function corridorAhead(x, z, way, len = 14) { let m = clearance(x, z), px = x, pz = z, left = len;
  for (const w of way || []) { const d = Math.hypot(w.x - px, w.z - pz), n = Math.ceil(Math.min(d, left) / 2);
    for (let k = 1; k <= n; k++) { const t = Math.min(1, k * 2 / d); m = Math.min(m, clearance(px + (w.x - px) * t, pz + (w.z - pz) * t)); }
    left -= d; px = w.x; pz = w.z; if (left <= 0) break; } return m; }
/** Waypoints for a man or squad from a to b (the last is b); boat: true plans over water deep enough for a boat. */
export function pathFor(ax, az, bx, bz, opts = {}) { return gridPath(ax, az, bx, bz); }
/** Straight line walkable for a man (walls, deep water). */
export function lineClear(ax, az, bx, bz) { return clearFine(ax, az, bx, bz); }
/** A shared flow field toward a goal, for big group moves: dirAt(x,z) -> {x,z} unit direction (or null where it cannot
 *  reach), distAt(x,z) -> metres of travel left. Cached by goal; must never stall a frame (time-slice or bound it). */
export function flowField(gx, gz) { return { gx, gz, ready: true, dirAt(x, z) { const dx = gx - x, dz = gz - z, d = Math.hypot(dx, dz) || 1; return { x: dx / d, z: dz / d }; }, distAt(x, z) { return Math.hypot(gx - x, gz - z); } }; }
