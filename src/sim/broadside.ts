// @ts-nocheck
// How a broadside goes off, and how a shot flies to a given place: no drawing here. Used by the naval battle
// (game/gunnery.ts) and by the raid ashore (land/sim.ts), so guns keep the same time and the same flight in both.
import { AMMO, G, dragK } from './ballistics';

export const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / .5;

/** When each gun of a broadside fires. guns: the guns of one side; along(g): how far from the bow she stands, 0..1.
 *  Returns order (the guns, in the order they fire), times (s from the word, the first at 0) and dur (the last).
 *  A period broadside is ragged, not a drum roll: the word runs from bow to stern but each crew fires when its gun
 *  bears (often as the roll brings her muzzles onto the enemy), so the guns go in uneven clusters with gaps between,
 *  a gun now and then hangs fire, and the odd one misfires altogether. 4-6 s from first gun to last (the frigate's
 *  single deck of twelves and her six-pounders above as well); a great ship's two decks take 8-10 s, a 74's 37 guns
 *  on four tiers (lower and upper deck, quarterdeck, forecastle) 9-11 s. */
export function ragged(guns, along) {
  const big = guns.length > 16, dur = guns.length > 32 ? 9 + Math.random() * 2 : big ? 8 + Math.random() * 2 : 4 + Math.random() * 2;
  // uneven gaps: random (exponential) intervals, so some guns come close together and others after a pause
  const gaps = guns.map(() => -Math.log(1 - Math.random() * .97)), sum = gaps.reduce((a, b) => a + b, 0);
  let acc = -gaps[0]; const times = gaps.map(g => (acc += g) / Math.max(1e-6, sum - gaps[0]) * dur);  // first gun at 0, last at dur
  // roughly bow to stern, but neighbouring guns (and the two decks) fire out of turn
  const order = guns.map(g => ({ g, k: along(g) + gauss() * (big ? .07 : .1) })).sort((a, b) => a.k - b.k).map(o => o.g);
  return { times, dur, order };
}
/** How late a gun goes off: now and then a slow match or damp priming. */
export const hangFire = () => Math.random() < .08 ? .4 + Math.random() * .9 : 0;
/** How far run out a side's guns stand, 0..1, for how loaded they are (0 just fired, 1 ready): in with the recoil, then out again. */
export const runOut = load => load >= 1 ? 1 : Math.min(1, load * 3);

const STEP = 1 / 120;
/** One flight with a charge that gives v0 (m/s) at elevation e (radians) from height y0: the path until it has gone L metres. */
function path(a, v0, e, y0, L) {
  let x = 0, y = y0, vx = v0 * Math.cos(e), vy = v0 * Math.sin(e); const P = [x, y, vx, vy];
  for (let i = 0; i < 1800 && x < L; i++) { const v = Math.hypot(vx, vy), kk = dragK(a, v); vx -= kk * v * vx * STEP; vy -= (kk * v * vy + G) * STEP; x += vx * STEP; y += vy * STEP; P.push(x, y, vx, vy); }
  return P;
}
/** Its height as it passes L (well under any target if it never gets there). */
function heightAt(P, L) { const n = P.length - 4; if (P[n] < L) return -1e4 + P[n]; const k = (L - P[n - 4]) / Math.max(1e-6, P[n] - P[n - 4]); return P[n - 3] + (P[n + 1] - P[n - 3]) * k; }
/** Lay a gun so that its shot comes down L metres off at height y1, from a muzzle at y0: real round-shot ballistics (the
 *  naval guns' own: AMMO, drag) with the full charge, as flat as it will go. clear(s, y): is the way open s metres out at height y?
 *  Where a hill or a roof stands between, the gun is laid higher on a smaller charge, until the shot passes over.
 *  Returns { tf: seconds in the air, at(t, out): out = [metres out, height, speed out, speed up] }. */
export function layShot(kind, L, y0, y1, clear = null) {
  const a = AMMO[kind]; let P = null;
  // the lowest elevation that gets there with the full charge
  { let lo = -.35, hi = .5; for (let i = 0; i < 16; i++) { const e = (lo + hi) / 2; P = path(a, a.v0, e, y0, L); if (heightAt(P, L) < y1) lo = e; else hi = e; } P = path(a, a.v0, hi, y0, L); }
  const open = P => { if (!clear) return true; for (let s = 12; s < L - 12; s += 6) if (!clear(s, heightAt(P, s))) return false; return true; };
  if (!open(P)) for (let e = .12; e < .75; e += .09) { let lo = 20, hi = a.v0;
    for (let i = 0; i < 14; i++) { const v = (lo + hi) / 2; P = path(a, v, e, y0, L); if (heightAt(P, L) < y1) lo = v; else hi = v; }
    P = path(a, hi, e, y0, L); if (open(P)) break; }
  const n = P.length / 4 - 1, k1 = n > 0 ? Math.min(1, Math.max(0, (L - P[(n - 1) * 4]) / Math.max(1e-6, P[n * 4] - P[(n - 1) * 4]))) : 0, tf = Math.max(STEP, (n - 1 + k1) * STEP);
  return { tf, at(t, out = []) { const f = Math.min(n, Math.max(0, t / STEP)), i = Math.min(n - 1, Math.floor(f)), k = f - i;
    for (let c = 0; c < 4; c++) out[c] = P[i * 4 + c] + (P[i * 4 + 4 + c] - P[i * 4 + c]) * k; return out; } };
}
