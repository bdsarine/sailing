// @ts-nocheck
// What the battle is doing outside while you raid (game/port.ts stepAshore), in the raid's picture: the other ships as
// they are there, sailing, fighting, burning powder, striking and sinking, and the shot that falls about your own ship.
import { B, V3 } from '../game/core';
import { P } from '../game/ship';
import { raidShip } from './raidship';
import { W } from './sim';
import { burst } from '../game/fx';
import { PHONE } from '../render/device';

/** How far off (m, from the camera) a ship is still drawn, and how many at once: the nearest. */
const FAR = PHONE ? 1300 : 2200, MOST = PHONE ? 2 : 6;
export function offing({ scene, sky, hemi, windTo, cam, her, guns, day, seaShip, ride }) {
  const L = []; let sea = null, wait = 0; const v = new V3(), d = new V3(), n = new V3();
  /** A place or a way on the battle's sea, on this map. */
  const at = (p, o = v) => { const q = sea.toMap(p.x, p.z); return o.set(q.x, p.y, q.z); };
  const way = (u, o = d) => { const c = Math.cos(sea.turn), s = Math.sin(sea.turn); return o.set(u.x * c - u.z * s, u.y, u.x * s + u.z * c); };
  function add(S) { const node = new B.TransformNode('l' + S.o.id + 'at', scene), o = { S, node, kind: S.C.kind, on: false, marks: [], pose: { y: 0, pitch: 0, roll: 0 }, casts: false };
    o.R = raidShip({ scene, sky, hemi, node, windTo, flat: false, lit: her, of: () => S, day, caster: () => {} }); L.push(o); return o; }
  /** Ship S as a target for the raid's hits (game/impact.ts), or null if she is not in sight. */
  const hulk = S => { if (S === P) { guns.her.C = P.C; return guns.her; } const o = L.find(q => q.S === S && q.on); return o && { C: S.C, root: o.node, holesM: o.marks }; };
  const range = S => { const q = at(S); return Math.hypot(q.x - cam.globalPosition.x, q.z - cam.globalPosition.z); };
  return {
    /** A raid begins from the battle (o: game/port.ts sea), or from the chart (null). Ships already near are rigged now, behind the held picture. */
    begin(o) {
      const all = o?.others?.() || [];   // (ships rigged ahead, or left from the last raid, are kept if they are still about: land/ahead.ts)
      for (let i = L.length; i--;) { const q = L[i]; if (all.includes(q.S) && q.kind === q.S.C.kind) continue; q.R.clear(); q.node.dispose(); L.splice(i, 1); }
      sea = o; wait = 2.5; if (!o) return;
      if (!o.others) return; her.trim(P);
      const near = o.others().map(S => [Math.hypot(S.x - P.x, S.z - P.z), S]).filter(q => q[0] < 1100).sort((a, b) => a[0] - b[0]).slice(0, PHONE ? 1 : 3);
      for (const [, S] of near) if (!L.some(q => q.S === S)) add(S).R.load();
      for (const q of L) q.R.trim(q.S);
      o.show({
        gun: (S, mz, out, lb, k) => { const p = at(mz).clone(), u = way(out).clone(); guns.gun(p, u, lb, S.guns.length, S === P, k); },
        splash: (p, u, kind, lb) => guns.I.water(at(p).clone().addInPlaceFromFloats(0, .1 - p.y, 0), way(u).clone(), kind, lb),
        hit: (S, lp, u, kind, lb, pen) => { if (S === P) { guns.struck(lp, way(u).clone(), kind, lb, pen); return; } const t = hulk(S); if (t) guns.I.hull(t, lp, way(u).clone(), kind, lb, pen); },
        rig: (S, a, b, u, kind, lb) => { const t = hulk(S); if (t) guns.I.rig(t, a, b, way(u).clone(), kind, lb); } });
    },
    has: S => L.some(q => q.S === S && q.kind === S.C.kind),
    /** Rig ship S ahead of the raid. False if there are enough. */
    prepare(S) { if (L.length >= (PHONE ? 1 : 4)) return false; const o = add(S); o.R.load(); o.node.setEnabled(false); return true; },
    end() { if (sea?.others) { her.trim(P, true); for (const q of L) if (q.on) q.R.trim(q.S, true); } sea?.show?.(null); sea?.say?.(null); sea = null; for (const q of L) { q.node.setEnabled(false); q.on = false; } },
    /** Every frame, the raid's ship placed. */
    step(dt, t) {
      if (!sea?.others) return;
      const S2 = sea.others(); if ((wait -= dt) < 0) { wait = 2.5;   // one more ship rigged at a time, as she comes into sight
        const q = S2.filter(S => !S.gone && !L.some(o => o.S === S) && range(S) < FAR).sort((a, b) => range(a) - range(b))[0]; if (q && L.length < MOST) add(q).R.load(); }
      let slot = 1; const seen = L.filter(o => !o.S.gone && range(o.S) < FAR);
      for (const o of L) { const S = o.S, on = seen.includes(o); if (on !== o.on) { o.on = on; o.node.setEnabled(on); } if (!on) continue;
        const q = at(S), sk = S.sinking ? S.sinking * S.sinking * .02 : 0, po = { x: q.x, z: q.z, hdg: S.hdg - sea.turn }; ride(o.pose, po, S.C.L, dt);
        o.node.position.set(q.x, o.pose.y - .1 - sk - S.flood * .018, q.z);
        o.node.rotation.set(o.pose.pitch + (S.sinking ? S.sinking * .012 : 0), po.hdg, o.pose.roll - S.heel * .8); o.node.computeWorldMatrix(true);
        const s = o.R.ship; if (!s) continue;
        s.sail = S.sail; s.rig = S.rig; s.flagY = S.flagY; s.runAt = S.runAt; s.load[0] = S.load[0]; s.load[1] = S.load[1];
        s.topPivot.setEnabled(!S.yardGone);
        o.R.sail(dt, t);
        if (slot < 4) seaShip(slot++, q.x, q.z, po.hdg, S.spd, ...S.C.seaK, 0);
        // a battered ship smokes (game/ship.ts)
        o.smoke = (o.smoke || 0) + dt * (Math.max(0, 70 - S.hull) * .03 + (S.sinking ? 2 : 0));
        while (o.smoke >= 1) { o.smoke -= 1; const z = S.C.Z0 + (.15 + Math.random() * .7) * S.C.L, p = V3.TransformCoordinates(new V3(0, S.C.deckAt(z) + .5, z), o.node.getWorldMatrix());
          burst(guns.F.smoke, p, 1, () => new V3(Math.random() - .5, .8 + Math.random() * 1.2, Math.random() - .5), .1 + Math.random() * .12, .04); } }
      for (; slot < 4; slot++) seaShip(slot, 1e6, 1e6, 0, 0);
    },
    /** Where ship S of the battle stands in this picture; null for no raid from the sea. */
    get at() { return sea?.others ? S => S === P ? W.ship.sunk ? null : her.node : L.find(o => o.S === S && o.on)?.node || null : null; },
    get list() { return L; },
  };
}
