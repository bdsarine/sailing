// @ts-nocheck
// San José's forts, seen from the sea battle: they fire on any ship of ours that shows them the black flag, as soon as she is in
// reach, before anybody has a word to say about anchoring. (Once the raid is on, land/sim.ts forts() fires the same guns.)
import { V3 } from './core';
import { SHIPS, fighting } from './ship';
import { jollyTex } from './materials';
import { t, windTo, WINDS, windIdx } from './world';
import { AMMO, G, dragK } from '../sim/ballistics';
import { gauss, ragged, hangFire } from '../sim/broadside';
import { fortShot } from './gunnery';
import { say } from './hud';
import { PORT, toMap, fromMap, harbourDist } from './port';
import { FORTS, hAt } from '../land/terrain';
import { FLAG_REACH, FORT_LB, FORT_RELOAD } from '../land/fortReach';

/** Does she show them the black flag? */
export const blackFlag = s => s.o.flag === jollyTex && !s.struck;
const pending = []; let where = null;
/** The elevation that drops a ball d metres off, from h metres above the sea (the wind down the line of fire: w). */
function lay(d, h, w) { const a = AMMO.round; let lo = -.35, hi = .24;
  for (let k = 0; k < 12; k++) { const e = (lo + hi) / 2; let vx = a.v0 * Math.cos(e), vy = a.v0 * Math.sin(e), x = 0, y = h; const s = 1 / 40;
    for (let i = 0; i < 400 && y > 1 && x < d; i++) { const rx = vx - w, v = Math.hypot(rx, vy), q = dragK(a, v) * v * s; vx -= rx * q; vy -= vy * q + G * s; x += vx * s; y += vy * s; }
    if (x < d) lo = e; else hi = e; }
  return (lo + hi) / 2; }
export function stepForts(dt, quiet) {
  if (!PORT.on) { pending.length = 0; return; }
  if (where !== PORT.hx + PORT.hz) { where = PORT.hx + PORT.hz; pending.length = 0; for (const f of FORTS) { f.seaLoad = 1; f.seaSaid = false; } }   // (another battle)
  for (let i = pending.length - 1; i >= 0; i--) if (t >= pending[i].at) { const p = pending.splice(i, 1)[0]; p.go(); }
  if (harbourDist() > 2600) return;
  for (const f of FORTS) {
    f.seaLoad = Math.min(1, (f.seaLoad ?? 1) + dt / FORT_RELOAD); if (quiet || f.seaLoad < 1 || PORT.raided && f.silenced) continue;
    let T = null, d = f.range * FLAG_REACH; for (const s of SHIPS) { if (s.team || s.benched || !fighting(s) || !blackFlag(s)) continue; const m = toMap(s.x, s.z), q = Math.hypot(m.x - f.x, m.z - f.z); if (q < d) { d = q; T = s; } }
    if (!T) continue; f.seaLoad = 0;
    if (!f.seaSaid) { f.seaSaid = true; if (!FORTS.some(o => o !== f && o.seaSaid)) say('They have seen our black flag! The forts open fire!', true); }
    const n = Math.max(1, Math.round(f.guns * (1 - (PORT.raided && f.lost || 0)))), y = hAt(f.x, f.z) + f.h + .9, sd = .04 * d + 5, by = { Name: f.name, x: 0, z: 0, fort: f, elev: 0 }, c = fromMap(f.x, f.z); by.x = c.x; by.z = c.z;
    const volley = { s: by, side: 1, kind: 'round', live: 0, left: n, hull: 0, rig: 0, crew: 0, short: 0, over: 0, target: T };
    const { times, dur, order } = ragged(Array.from({ length: n }, (_, g) => g), g => g / n);
    order.forEach((g, i) => pending.push({ at: t + Math.min(dur, times[i] + hangFire()), go() { volley.left--;
      const m = toMap(T.x, T.z), a = Math.atan2(m.x - f.x, m.z - f.z), w = fromMap(f.x + Math.sin(a) * (f.w / 2 + 1) + Math.cos(a) * (g - n / 2) * 3, f.z + Math.cos(a) * (f.d / 2 + 1) - Math.sin(a) * (g - n / 2) * 3);
      const far = Math.hypot(T.x - w.x, T.z - w.z), tf = far / 300, x = T.x + T.vel.x * tf + gauss() * sd - w.x, z = T.z + T.vel.z * tf + gauss() * sd - w.z, L = Math.hypot(x, z) || 1, ms = WINDS[windIdx].ms;
      const e = lay(L, y, (windTo.x * x + windTo.z * z) / L * ms), dir = new V3(x / L * Math.cos(e), Math.sin(e), z / L * Math.cos(e));
      fortShot(by, new V3(w.x, y, w.z), dir, volley, n, FORT_LB); } }));
  }
}
