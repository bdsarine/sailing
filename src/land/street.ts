// @ts-nocheck
// Fighting in the streets:
//   - a wall stops a ball: nobody fires on a man he cannot see, and a company that has lost sight of its mark goes on until it has him in view;
//   - men set upon from behind lose heart sooner (theirs and yours);
//   - the defenders do not all run at the nearest crew: some hold the doors worth holding, some hunt, and some go round to stand between the
//     crews and the boats.
// Used by sim.ts (fire, contacts, duels, think) and escape.ts (the later companies).
import { W, LANDING, fighting, goTo, postAt } from './sim';
import { BUILDINGS, PLAZA, hAt } from './terrain';
import { route } from './squad';

/* ---------- who sees whom ---------- */
/** Is the way from (ax, az) to (bx, bz) clear of buildings? (each a box, a little inside its walls, so that a man with his back to one is in view) */
export function sight(ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, lx = Math.min(ax, bx), hx = Math.max(ax, bx), lz = Math.min(az, bz), hz = Math.max(az, bz);
  for (const b of BUILDINGS) { const w = b.w / 2 - .35, d = b.d / 2 - .35; if (b.pile || b.x + w < lx || b.x - w > hx || b.z + d < lz || b.z - d > hz) continue;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) > 1e-6) { const p = (b.x - w - ax) / dx, q = (b.x + w - ax) / dx; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
    if (Math.abs(dz) > 1e-6) { const p = (b.z - d - az) / dz, q = (b.z + d - az) / dz; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
    if (t0 < t1) return false; }
  return true; }
/** One company has another in view (from its middle, or from the first man of it who has). */
export function views(u, v) { if (sight(u.cx, u.cz, v.cx, v.cz)) return true; let n = 0;
  for (const m of u.men) { if (!m.alive || m.passage || m.aboard) continue; if (sight(m.x, m.z, v.cx, v.cz)) return true; if (++n > 2) break; } return false; }

/* ---------- from behind ---------- */
const off = (yaw, m, x, z) => { const d = Math.hypot(x - m.x, z - m.z) || 1; return (Math.sin(yaw) * (x - m.x) + Math.cos(yaw) * (z - m.z)) / d; };
/** Does (x, z) lie behind this man, as he stands? */
export const behind = (m, x, z) => off(m.yaw, m, x, z) < -.35;
/** Behind the most of a company? */
export function rear(u, x, z) { let n = 0, k = 0; for (const m of u.men) if (m.alive && !m.aboard && !m.indoors) { n++; if (behind(m, x, z)) k++; } return n > 0 && k > n / 2; }

/* ---------- what each company is about ---------- */
const HOLD_WAKE = 42;   // a crew this near, in view, is gone for by those who hold
/** The doors worth holding, the richest first. */
const worth = () => BUILDINGS.filter(b => !b.taken && b.loot >= 1000 && b.kind !== 'fort').sort((a, b) => b.loot - a.loot).slice(0, 5);
function face(u, e) { if (e) u.face = Math.atan2(e.cx - u.cx, e.cz - u.cz); }
const drop = u => { if (u.target) { u.target = null; u.charge = false; u.goal = null; u.way = []; } if (u.stance === 'rush') u.stance = 'loose'; };
/** (sim.ts think) A company with a task of its own sees to it, and true is returned; false: it goes for the nearest crew, as they all used to. */
export function errand(u, crews) {
  if (!u.role || u.state !== 'ok') return false;
  let e = null, ed = 1e9; for (const c of crews) { const d = Math.hypot(c.cx - u.cx, c.cz - u.cz); if (d < ed) { ed = d; e = c; } }
  if (ed < 18 || ed < HOLD_WAKE && views(u, e)) return false;
  return u.role === 'hold' ? hold(u, e, ed) : cutOff(u, crews, e); }
function hold(u, e, ed) {
  if (!u.keep || u.keep.b.taken) { const L = worth().filter(b => !W.units.some(o => o !== u && o.keep && o.keep.b === b && fighting(o)));
    if (!L.length) { u.role = null; u.keep = null; return false; }
    let b = L[0], bs = 1e9; for (const q of L) { const s = Math.hypot(q.doorX - u.cx, q.doorZ - u.cz) - q.loot * .02; if (s < bs) { bs = s; b = q; } }
    const ox = b.entrance?.nx ?? 0, oz = b.entrance?.nz ?? 0, p = postAt(b.doorX + ox * 6, b.doorZ + oz * 6, 1.8, hAt(b.doorX, b.doorZ)); u.keep = { b, x: p.x, z: p.z }; drop(u); }
  drop(u); const k = u.keep;
  if (Math.hypot(u.x - k.x, u.z - k.z) > 5) { if (!u.goal) goTo(u, k.x, k.z); }
  else if (!u.goal) { if (ed < u.T.range) face(u, e); else if (k.b.entrance) u.face = Math.atan2(k.b.entrance.nx, k.b.entrance.nz); }
  return true; }
/** Between a crew and the boats: the first place on their way back that this company can be at before them. */
function cutOff(u, crews, near) {
  if (W.t < (u.cutT || 0)) return !!u.cut && standBy(u, near);
  u.cutT = W.t + 4 + Math.random(); let c = null, cs = -1e9; for (const o of crews) { const s = o.loot * .02 - Math.hypot(o.cx - u.cx, o.cz - u.cz); if (s > cs) { cs = s; c = o; } }
  const w = route(c.cx, c.cz, LANDING.x, LANDING.z); let px = c.cx, pz = c.cz, at = 0, best = null;
  for (const q of w) { const L = Math.hypot(q.x - px, q.z - pz); for (let s = 0; s < L && !best; s += 8) { const x = px + (q.x - px) * s / L, z = pz + (q.z - pz) * s / L, a = at + s;
      if (a > 65 && Math.hypot(x - u.cx, z - u.cz) * 1.3 < a * .95 && Math.hypot(x - LANDING.x, z - LANDING.z) > 25) best = { x, z }; }
    if (best) break; at += L; px = q.x; pz = q.z; }
  if (!best) { u.cut = null; return false; }   // they are past him, or at the boats: after them
  if (!u.cut || Math.hypot(u.cut.x - best.x, u.cut.z - best.z) > 40) { drop(u); u.cut = postAt(best.x, best.z, 1.6); goTo(u, u.cut.x, u.cut.z); }
  return standBy(u, near); }
function standBy(u, near) { drop(u); const c = u.cut; if (Math.hypot(u.x - c.x, u.z - c.z) > 6) { if (!u.goal) goTo(u, c.x, c.z); return true; }
  if (!u.goal) { face(u, near); if (!u.cutSaid && near && Math.hypot(near.cx - u.cx, near.cz - u.cz) < 170) { u.cutSaid = true; W.events.push({ kind: 'cutoff', u }); } } return true; }
