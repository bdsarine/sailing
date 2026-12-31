// @ts-nocheck
// At your own helm in a raid (game/ashore.ts helm), your guns are the battle's: the same shot, flown by the battle's own ballistics
// (game/gunnery.ts stepShots) on the battle's sea. This is where that shot meets the raid's shore: whether a ball strikes a wall, a
// roof or the ground on its way, what it does there (sim.ts), the balls in the raid's picture, and the aim guide in it.
import { V3 } from '../game/core';
import { hAt, inside, BOUNDS } from './terrain';
import { strikeShot, raiseAlarm, W } from './sim';
import { coverMark } from './escape';
import { ASHORE } from '../game/ashore';
import { shots, fire } from '../game/gunnery';
import { say } from '../game/hud';
import { makeGuides, drawGuide, aimOn, predict } from '../game/aim';
import { P, foesOf, fighting } from '../game/ship';

/** The bay's box: beyond it there is only sea. */
const near = (x, z) => x > BOUNDS.x0 - 150 && x < BOUNDS.x1 + 150 && z > BOUNDS.z0 - 60 && z < BOUNDS.z1 + 150;
/** The first thing on the shore a ball going from a to b (this map; y up) meets: { p, wall }, or null. */
export function meets(ax, ay, az, bx, by, bz) {
  if (!near(bx, bz) || Math.min(ay, by) > 130) return null;
  const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 1.5));
  for (let i = 1; i <= n; i++) { const k = i / n, x = ax + (bx - ax) * k, y = ay + (by - ay) * k, z = az + (bz - az) * k, h = hAt(x, z); if (h < -.3) continue;
    const w = inside(x, z), top = w && !w.pile ? hAt(w.x, w.z) + w.h : -1; if (w && y < top) return { p: { x, y, z }, wall: w }; if (y < h) return { p: { x, y: h, z }, wall: null }; }
  return null; }

/** One for each raid from the sea at your own helm. sea: game/port.ts's hand-over (toMap, turn). */
export function shore({ scene, cam, windTo, guns }) {
  let sea = null; const air = new Map(), v = new V3(), prev = new V3(), guides = makeGuides(scene); let last = 0;
  for (const g of guides) { g.ribbon.renderingGroupId = g.ring.renderingGroupId = 1; g.ribbon.alphaIndex = g.ring.alphaIndex = 40; }   // (with the smoke: over the clear water's sheets)
  const way = (u, o = v) => { const c = Math.cos(sea.turn), s = Math.sin(sea.turn); return o.set(u.x * c - u.z * s, u.y, u.x * s + u.z * c); };
  const to = p => { const q = sea.toMap(p.x, p.z); p.x = q.x; p.z = q.z; return p; };
  /** (battle's sea) does the ball sh strike the shore before `b`? What it does there is done here. */
  function strike(sh, b) { const p = sea.toMap(sh.p.x, sh.p.z), q = sea.toMap(b.x, b.z), m = meets(p.x, sh.p.y, p.z, q.x, b.y, q.z); if (!m) return false;
    const u = way(sh.v), hv = Math.hypot(u.x, u.z) || 1, dx = u.x / hv, dz = u.z / hv, L = 200, vy = u.y;   // (as if from two hundred metres off, flat: only its last moment is looked at)
    strikeShot({ x0: m.p.x - dx * L, z0: m.p.z - dz * L, y0: m.p.y, x1: m.p.x, z1: m.p.z, y1: m.p.y, dx, dz, L, t: 1, tf: 1, grape: sh.kind === 'grape', lb: sh.lb || 6, wall: m.wall, mine: sh.owner === P,
      fly: { tf: 1, at: (t, o) => { o[0] = L; o[1] = m.p.y; o[2] = hv; o[3] = vy; return o; } } });
    const V = sh.volley, k = m.wall ? 'town' : 'ashore'; V[k] = (V[k] || 0) + 1; return true; }
  /** Is there anything ashore on this beam worth laying on, within the guns' reach? */
  function bears(side) { const m = sea.toMap(P.x, P.z), a = P.hdg - sea.turn + side * Math.PI / 2, x = Math.sin(a), z = Math.cos(a); for (let d = 40; d < 900; d += 20) if (near(m.x + x * d, m.z + z * d) && hAt(m.x + x * d, m.z + z * d) > 0) return true; return false; }
  const land = (p, q) => { const a = sea.toMap(p.x, p.z), b = sea.toMap(q.x, q.z), m = meets(a.x, p.y, a.z, b.x, q.y, b.z); if (!m) return null;
    const k = Math.min(1, Math.hypot(m.p.x - a.x, m.p.z - a.z) / (Math.hypot(b.x - a.x, b.z - a.z) || 1)); return { p: new V3(p.x + (q.x - p.x) * k, m.p.y, p.z + (q.z - p.z) * k), wall: m.wall }; };
  const see = { land, to, dim: .7 }, foes = [];
  function aim(dt, now) {
    if (!aimOn || P.sinking || P.struck || W.ship.sunk || W.result) { for (const g of guides) { g.ribbon.setEnabled(false); g.ring.setEnabled(false); g.vis = 0; } return; }
    foes.length = 0; for (const f of foesOf(P)) if (!f.gone && !f.sinking && !f.struck && !f.benched && Math.hypot(f.x - P.x, f.z - P.z) < 1000) foes.push(f);
    guides[0].T.path.uOffset = -((now * .5) % 1);
    for (const g of guides) { let T = null, best = .45; for (const f of foes) { const e = Math.atan2(f.x - P.x, f.z - P.z) - P.hdg - g.side * Math.PI / 2, d = Math.abs(Math.atan2(Math.sin(e), Math.cos(e))); if (d < best) { best = d; T = f; } }
      const want = T ? Math.min(1, (.45 - best) / .25) : bears(g.side) ? 1 : 0; g.vis += (want - g.vis) * Math.min(1, dt * 3.2);
      if (g.vis < .01) { g.ribbon.setEnabled(false); g.ring.setEnabled(false); continue; } drawGuide(g, T, cam.globalPosition, dt, now, foes, see); } }
  /* ---------- her mate: while you look elsewhere she keeps firing on what you last fired on ---------- */
  let mark = null, look = 0, laid = null, told = '';
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), tell = (k, t, bad) => { if (told !== k) { told = k; say(t, bad); } };
  /** You have fired: that is her target from now on (if the guns were laid on anything). */
  function fired(side) { const g = guides[side < 0 ? 0 : 1], t = g.vis < .3 ? null : g.ship ? { ship: g.ship } : g.fall ? { x: g.fall.x, z: g.fall.z, b: g.fall.wall } : null; if (t) { mark = t; laid = null; told = ''; } }
  function mate(dt, now) {
    ASHORE.steer = null; if (!ASHORE.away || now * 1000 - ASHORE.hand < 5000 || P.sinking || P.struck || W.ship.sunk || W.result) return;
    // with no mark of yours she covers the landing: the enemy coming down on the boats
    if (!mark || mark.cover) { const u = coverMark(430); if (!u) { mark = null; return; } if (!mark) { W.events.push({ kind: 'cover', u }); laid = null; told = ''; } mark = { x: u.cx, z: u.cz, cover: true }; }
    const T = mark, b = T.b; if (T.ship ? !fighting(T.ship) : b && (b.silenced || b.burnt || (b.breach || 0) >= 1)) { mark = null; say(T.ship ? 'She is done for. Our guns fall silent.' : 'That is battered to ruin. Our guns fall silent.'); return; }
    const w = T.ship || sea.fromMap(T.x, T.z), d = Math.hypot(w.x - P.x, w.z - P.z); if (d > 700) return;
    ASHORE.steer = 0; if (!T.ship && P.sail) { P.sail = 0; if (!T.cover) tell('hold', 'She heaves to and keeps up her fire.'); }
    // the side that takes the least turning
    const brg = Math.atan2(w.x - P.x, w.z - P.z), e = s => wrap(brg - P.hdg - s * Math.PI / 2), side = Math.abs(e(1)) < Math.abs(e(-1)) ? 1 : -1, err = e(side); if (Math.abs(err) > .012) ASHORE.steer = Math.max(-1, Math.min(1, err * 5));
    if ((look -= dt) > 0 || P.load[side < 0 ? 0 : 1] < 1 || Math.abs(err) > .05 || P.pending.length) return; look = .7;
    // never among your own men
    if (!T.ship && W.units.some(u => !u.team && u.men.some(m => m.alive && !m.onShip && Math.hypot(m.x - T.x, m.z - T.z) < 32))) { if (!T.cover) tell('men', 'Our men are too near the mark. The ship holds her fire.', true); return; }
    let best = null, bd = T.ship ? 25 : 22; const kind = P.loaded[side < 0 ? 0 : 1];
    for (let el = -1.5; el <= 9; el += .5) { const r = predict(P, side, kind, el, foesOf(P), 0, land), q = T.ship ? Math.hypot(r.sea.x - w.x, r.sea.z - w.z) - (r.ship === T.ship ? 20 : 0) : r.wall && r.wall === b ? 0 : Math.hypot(r.sea.x - w.x, r.sea.z - w.z); if (q < bd) { bd = q; best = el; } }
    if (best === null) { if (!T.cover) tell('far', 'The mark is out of her reach from here.', true); return; }
    P.elev = best; if (fire(P, side) && told !== 'hold') told = ''; }
  return {
    get mate() { return ASHORE.steer !== null; },
    begin(o) { sea = o; ASHORE.strike = strike; ASHORE.fired = fired; ASHORE.steer = null; ASHORE.hand = -1e9; mark = null; told = ''; },
    end() { ASHORE.strike = ASHORE.fired = ASHORE.steer = null; sea = null; for (const [, q] of air) guns.LOOK.drop(q); air.clear(); for (const g of guides) { g.ribbon.setEnabled(false); g.ring.setEnabled(false); g.vis = 0; } },
    get on() { return !!sea; },
    /** Where a loaded broadside laid on the shore would come down (the surer side of the two), or null. */
    aimed() { const g = guides.filter(g => g.vis > .3 && g.fall).sort((a, b) => b.vis - a.vis)[0]; return g ? g.fall : null; },
    /** Every frame: the balls in the air, and the guide. */
    step(dt) { if (!sea) return; const now = performance.now() / 1000, real = last ? Math.min(.1, now - last) : 0; last = now;
      for (const sh of shots) { let q = air.get(sh); if (!q) air.set(sh, q = { p: new V3(), v: new V3(), kind: sh.kind, mesh: guns.LOOK.ball(sh.p, sh.kind, sh.lb), streak: guns.LOOK.streak(sh.kind), fresh: true });
        prev.copyFrom(q.p); q.p.copyFrom(sh.p); to(q.p); way(sh.v, q.v); guns.LOOK.place(q); if (!q.fresh) guns.LOOK.wisps(prev, q.p, q.kind, shots.length); q.fresh = false; }
      if (air.size > shots.length) for (const [sh, q] of air) if (!shots.includes(sh)) { guns.LOOK.drop(q); air.delete(sh); }
      if (!W.alarm && shots.some(s => s.owner === P) && Math.hypot(W.ship.x, W.ship.z) < 800) raiseAlarm('guns');
      mate(real, now); aim(real, now); } };
}
