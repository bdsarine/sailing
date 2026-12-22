// @ts-nocheck
// Every cannon in the raid, seen and heard: the ship's broadsides, the forts' guns and what their shot strikes.
// None of it is drawn here from scratch. The flash, the powder smoke, the ball with its streak and thread of smoke, the
// recorded guns, the splashes, the burst out of a ship's side, the splinters and the shake are the naval battle's own code
// (game/fx.ts shotFx, game/shotlook.ts, game/debris.ts, game/gunnery.ts hullHole), made once more for the raid's scene:
// change a gun there and it changes in both. What the sea has no match for (shot in earth, stone, a house) is the hull hit's
// burst and flying pieces in other colours, and a ball that skims along the ground throws the same low fan as one that
// skips off a wave. The simulation (sim.ts) says when a gun fires, where its shot comes down and whom it hurts.
import { B, V3, C3 } from '../game/core';
import { shotFx, burst, rnd, sound } from '../game/fx';
import { shotLook } from '../game/shotlook';
import { debrisFor } from '../game/debris';
import { hullHole, impactSound, hurtFlash, shotK } from '../game/gunnery';
import { AMMO, G, dragK } from '../sim/ballistics';
import { SMOKE_DAY } from '../render/palette';
import { hAt, inside, kindAt } from './terrain';
import { SHIP } from './sim';

/** The air over the bay at dawn, m/s: the lightest the naval battle sails in (world.ts), so smoke hangs and drifts alike. */
const AIR = 3.5;
/** Stone, masonry and earth, for the pieces that fly (debris.ts): blocks and clods more than splinters. */
const STONE = { fresh: [[.72, .67, .57], [.8, .75, .65], [.63, .58, .49]], old: [[.45, .42, .36], [.54, .5, .43], [.36, .33, .29]], chunks: .9, thick: .42 };
const HOUSE = { fresh: [[.86, .8, .69], [.78, .7, .56], [.66, .5, .31]], old: [[.55, .4, .3], [.62, .5, .4], [.38, .28, .18]], chunks: .62, thick: .3 };
const ROOF = { fresh: [[.72, .38, .24], [.64, .33, .21], [.78, .46, .3]], old: [[.48, .26, .18], [.38, .28, .18], [.55, .33, .23]], chunks: .8, thick: .12 };
const EARTH = { fresh: [[.36, .27, .18], [.42, .32, .21], [.3, .23, .15]], old: [[.25, .19, .13], [.32, .25, .17], [.2, .16, .11]], chunks: .95, thick: .5 };
const SAND = { fresh: [[.74, .66, .5], [.68, .6, .45], [.6, .53, .4]], old: [[.55, .48, .36], [.62, .54, .41], [.5, .43, .32]], chunks: .95, thick: .5 };

export function gunfire({ scene, cam, sunDir, windTo, shipNode, shipSide }) {
  const env = { sun: sunDir, wind: (k, out) => windTo.scaleToRef(AIR * k, out), sea: () => .1, ground: hAt,
    light: Object.fromEntries(Object.entries(SMOKE_DAY).map(([k, v]) => [k, new V3(...v)])), glow: { r: 1, g: 1, b: 1 }, hook: { glow: null, active: () => false } };   // (always dawn here: no gun lights the dark)
  const F = shotFx(scene, env), D = debrisFor(scene, env), LOOK = shotLook(scene);
  const { waterSplash, gunFlame, gunSmoke, hitBurst } = F;
  // the hull hit's dust and chips, in the colours of the shore
  const pale = F.hitDustOf('paleDust', 1200, [.8, .72, .59]), grey = F.hitDustOf('stoneDust', 900, [.62, .58, .51]), soil = F.hitDustOf('soilDust', 1200, [.47, .36, .25]);
  const bits = F.chipsOf('stoneChips', 1500, [.64, .59, .5], [.38, .35, .3], [.5, .46, .4]), clods = F.chipsOf('clods', 1500, [.36, .27, .18], [.2, .15, .1], [.28, .21, .14]);
  const STUFF = { stone: { chips: bits, splinter: bits, dust: grey, bits: STONE }, house: { chips: bits, splinter: F.splinter, dust: pale, bits: HOUSE }, roof: { chips: F.chips, splinter: bits, dust: pale, bits: ROOF },
    hut: { chips: F.chips, splinter: F.splinter, dust: F.hitDust, bits: undefined }, earth: { chips: clods, splinter: clods, dust: soil, bits: EARTH }, sand: { chips: bits, splinter: bits, dust: pale, bits: SAND } };
  const rim = new B.StandardMaterial('lholeRim', scene); rim.diffuseColor = new C3(.34, .28, .2); rim.specularColor = new C3(0, 0, 0); rim.emissiveColor = new C3(.05, .04, .025);
  const black = new B.StandardMaterial('lholeBlack', scene); black.diffuseColor = new C3(.03, .03, .03); black.specularColor = new C3(.04, .04, .04);
  /** The ship as the naval code knows one. */
  const her = { C: null, root: shipNode, holesM: [], gone: false, o: { side: shipSide } };

  /* ---------- the shake (camera.ts kick), as a shift of the picture: the player's own hold on the camera is left alone ---------- */
  let shake = 0;
  const kick = a => { shake = Math.min(1.6, shake + a); };
  const far = p => Math.max(0, 1 - V3.Distance(p, cam.globalPosition) / 500);

  /* ---------- a gun fires ---------- */
  const seen = new Map();      // the sim's shot -> { p, v, mesh, streak, kind, from: the muzzle }
  const loose = [];            // shot the sim has done with, skipping on over the water or the ground
  const o4 = [0, 0, 0, 0];
  /** mz: the muzzle (world), out: the way the gun points (unit, level), lb: its shot, guns: how many her ship or fort has; mine: our own ship's. */
  function gun(mz, out, lb, guns, mine, n = 1) {
    gunFlame(mz, out); gunSmoke(mz, out, guns);
    if (guns <= 32 || n % 2) sound('boom', mz, lb ? Math.min(1.25, .8 + lb / 80) : 1, cam);
    kick(mine ? .12 : .12 * far(mz));
  }
  /** Take up a shot that has just left the muzzle mz (world). */
  function follow(b, mz) { const kind = b.grape ? 'grape' : 'round';
    seen.set(b, { p: mz.clone(), v: new V3(b.dx, 0, b.dz).scale(200), mesh: LOOK.ball(mz, kind, b.lb), streak: LOOK.streak(kind), kind, from: mz.clone() }); }
  /** Where shot b is at t s after it left, and how fast it goes: the sim's flight, from the muzzle as drawn to the place as drawn. */
  function fly(b, sh, t) { b.fly.at(t, o4); const [s, y, vs, vy] = o4, k = Math.min(1, s / b.L), q = 1 - k;
    const ex = b.lp ? V3.TransformCoordinates(b.lp, shipNode.getWorldMatrix()) : null;
    sh.p.set(b.x0 + b.dx * s + (sh.from.x - b.x0) * q + (ex ? (ex.x - b.x1) * k : 0), y + (sh.from.y - b.y0) * q + (ex ? (ex.y - b.y1) * k : 0), b.z0 + b.dz * s + (sh.from.z - b.z0) * q + (ex ? (ex.z - b.z1) * k : 0));
    sh.v.set(b.dx * vs, vy, b.dz * vs); }
  /** Where on her side a shot from (x0, z0) toward (x, z) strikes: a point on her planking, in her own frame. */
  function sidePoint(x, z, x0, z0) { const C = SHIP.C, inv = shipNode.getWorldMatrix().clone().invert(), a = V3.TransformCoordinates(new V3(x, 0, z), inv), g = V3.TransformCoordinates(new V3(x0, 0, z0), inv);
    const lz = Math.max(SHIP.Z0 + 1.5, Math.min(SHIP.Z1 - 1.5, a.z)), side = g.x < 0 ? -1 : 1, top = C.topY(C.sAt(lz));
    return new V3(side * SHIP.halfW(lz), .35 + Math.random() * Math.max(.3, top - .7), lz); }

  /* ---------- a shot strikes ---------- */
  function strike(hp, v, nrm, stuff, m = AMMO.round.m) {
    D.shatter(hp, v, nrm, false, null, Math.min(1.2, .25 + m / 3.5), stuff.bits); hitBurst(hp, v, nrm, m, stuff); }
  const ground = (x, z) => { const k = kindAt(x, z); return k === 0 || k === 1 ? STUFF.sand : k === 5 || k === 6 ? STUFF.sand : STUFF.earth; };
  /** Into the ground: earth thrown up and back, as water is by a ball going in. */
  const plough = (x, z, v, m) => strike(new V3(x, hAt(x, z) + .1, z), v, new V3(-v.x, Math.hypot(v.x, v.z) * 1.6 + 1, -v.z).normalize(), ground(x, z), m);
  /** Skimming off it: the low fan of a ball skipping off a wave (fx.ts waterSplash 'skip'), in earth. */
  function graze(x, z, v) { const p = new V3(x, hAt(x, z) + .1, z), hv = Math.hypot(v.x, v.z) || 1, fx = v.x / hv, fz = v.z / hv, S = ground(x, z);
    burst(S.chips, p, 30, () => new V3(fx * (3 + Math.random() * 8) + rnd(2.5), 1.5 + Math.random() * 5, fz * (3 + Math.random() * 8) + rnd(2.5)));
    burst(S.dust, p, 7, () => new V3(fx * (4 + Math.random() * 7) + rnd(1.5), 1 + Math.random() * 2, fz * (4 + Math.random() * 7) + rnd(1.5)), () => .6 + Math.random() * .3); }
  /** A wall or a roof of building w, on the line of shot b: the first point of it the ball meets. */
  function masonry(b, w) {
    const top = hAt(w.x, w.z) + w.h, inW = (x, z) => Math.abs(x - w.x) < w.w / 2 && Math.abs(z - w.z) < w.d / 2;
    b.fly.at(b.tf, o4); const v = new V3(b.dx * o4[2], o4[3], b.dz * o4[2]); let s = b.L;
    while (s > b.L - 60 && inW(b.x0 + b.dx * s, b.z0 + b.dz * s)) s -= .25;
    const y = o4[1] - o4[3] / Math.max(1, o4[2]) * (b.L - s), x = b.x0 + b.dx * s, z = b.z0 + b.dz * s, base = Math.max(0, hAt(x, z));
    const kind = w.kind === 'fort' ? STUFF.stone : w.kind === 'hut' ? STUFF.hut : STUFF.house;
    if (y < top) { const px = Math.abs(x - w.x) - w.w / 2, pz = Math.abs(z - w.z) - w.d / 2, n = px > pz ? new V3(Math.sign(x - w.x), 0, 0) : new V3(0, 0, Math.sign(z - w.z));
      return { hp: new V3(x, Math.max(base + .6, Math.min(top - .4, y)), z), nrm: n, stuff: kind, v }; }
    return { hp: new V3(b.x1, top + .3, b.z1), nrm: new V3(-b.dx * .4, 1, -b.dz * .4).normalize(), stuff: kind === STUFF.house ? STUFF.roof : kind, v }; }
  const done = b => { const sh = seen.get(b); if (sh) { seen.delete(b); LOOK.drop(sh); } return sh; };
  /** Let a ball the sim has finished with run on. how: 'sea' (free, over the water) or { x, z, len } (along the ground). */
  function letRun(b, p, v, how) { const kind = 'round'; loose.push({ p, v, kind, mesh: LOOK.ball(p, kind, b.lb), streak: LOOK.streak(kind), how, s: 0, age: 0 }); }

  /** The sim's word on a shot that has landed (sim.ts land): e.kind 'impact', 'splash' or 'shiphit'. */
  function landed(e) {
    const b = e.b; if (!b || !b.fly) return; b.fly.at(b.tf, o4); const v = new V3(b.dx * o4[2], o4[3], b.dz * o4[2]), hv = o4[2]; done(b);
    if (e.kind === 'splash') { const p = new V3(e.x, .1, e.z);
      if (b.grape) { waterSplash(p, v, 'grape'); return; }
      // as at sea (gunnery.ts stepShots): at a shallow angle the ball skips off, unless our own ship lies in its way
      if (Math.atan2(-v.y, hv) * 180 / Math.PI < 8 && hv > 100 && !ahead(e.x, e.z, b.dx, b.dz)) {
        v.y = Math.abs(v.y) * .4; v.x *= .72; v.z *= .72; p.y = .15; waterSplash(p, v, 'skip'); impactSound('skip', p, .5); letRun(b, p, v, 'sea'); }
      else { waterSplash(p, v, 'plunge'); impactSound('water', p); }
      return; }
    if (e.kind === 'shiphit') { const lp = b.lp || sidePoint(b.x1, b.z1, b.x0, b.z0), wm = shipNode.getWorldMatrix(), hp = V3.TransformCoordinates(lp, wm);
      her.C = SHIP.C; const nrm = V3.TransformNormal(new V3(Math.sign(lp.x), 0, 0), wm).normalize(), a = AMMO.round, dcm = a.d * 100;
      const pen = .5 * a.m * v.lengthSquared() * shotK(b) / (dcm * dcm * 46);   // (gunnery.ts hitShip: cm of oak)
      kick(.55); hurtFlash(); if (pen > 14 && her.holesM.length < 80) hullHole(her, lp, scene, rim, black);
      D.shatter(hp, v, nrm, pen > 14, her, Math.min(1.2, .25 + a.m / 3.5)); hitBurst(hp, v, nrm, a.m); impactSound('hull', hp); return; }
    if (e.wall) { const M = masonry(b, e.wall); strike(M.hp, M.v, M.nrm, M.stuff, b.grape ? AMMO.grape.m : undefined); impactSound(e.wall.kind === 'fort' ? 'stone' : 'house', M.hp); return; }
    if (b.grape) { const S = ground(e.x, e.z), p = new V3(e.x, hAt(e.x, e.z) + .1, e.z);
      burst(S.chips, p, 8, () => new V3(rnd(1.5), 2 + Math.random() * 4, rnd(1.5))); burst(S.dust, p, 2, () => new V3(rnd(.6), 1 + Math.random() * 1.5, rnd(.6)), () => .5); return; }
    // round shot skims on along the ground (sim.ts land: e.len metres), then buries itself
    graze(e.x, e.z, v); impactSound('earth', new V3(e.x, hAt(e.x, e.z), e.z)); v.scaleInPlace(.72); letRun(b, new V3(e.x, hAt(e.x, e.z) + .3, e.z), v, { x: e.x, z: e.z, len: e.len || 30 });
  }
  /** Would a ball skipping on from (x, z) run into our own ship? (The sim has called it a miss.) */
  function ahead(x, z, dx, dz) { const m = shipNode.position, ax = m.x - x, az = m.z - z, s = ax * dx + az * dz; return s > 0 && s < 500 && Math.abs(ax * dz - az * dx) < SHIP.L * .6 + 3; }

  function stepLoose(dt) {
    for (let i = loose.length - 1; i >= 0; i--) { const sh = loose[i], prev = sh.p.clone(); let end = false; sh.age += dt;
      if (sh.how === 'sea') { const a = AMMO.round, h = dt / 4;   // free flight, as gunnery.ts stepShots
        for (let n = 0; n < 4 && !end; n++) { const sp = sh.v.length(), kk = dragK(a, sp); sh.v.scaleInPlace(1 - kk * sp * h); sh.v.y -= G * h; sh.p.addInPlace(sh.v.scale(h));
          const g = hAt(sh.p.x, sh.p.z);
          if (g > 0) { if (sh.p.y <= g) { plough(sh.p.x, sh.p.z, sh.v); end = true; } }
          else if (sh.p.y <= .1) { sh.p.y = .15; const hv = Math.hypot(sh.v.x, sh.v.z);
            if (Math.atan2(-sh.v.y, hv) * 180 / Math.PI < 8 && hv > 100) { sh.v.y = Math.abs(sh.v.y) * .4; sh.v.x *= .72; sh.v.z *= .72; waterSplash(sh.p, sh.v, 'skip'); impactSound('skip', sh.p, .5); }
            else { waterSplash(sh.p, sh.v, 'plunge'); impactSound('water', sh.p); end = true; } } }
        if (sh.age > 12) end = true;
      } else { const H = sh.how, hv = Math.hypot(sh.v.x, sh.v.z) || 1, fx = sh.v.x / hv, fz = sh.v.z / hv; sh.s = Math.min(H.len, sh.s + hv * dt); const k = sh.s / H.len;
        const x = H.x + fx * sh.s, z = H.z + fz * sh.s, g = Math.max(0, hAt(x, z)), w = inside(x, z);
        sh.p.set(x, g + .3 + 5 * k * (1 - k), z);
        if (w && !w.pile) { const kind = w.kind === 'fort' ? STUFF.stone : w.kind === 'hut' ? STUFF.hut : STUFF.house; strike(new V3(prev.x, sh.p.y, prev.z), sh.v, new V3(-fx, .1, -fz).normalize(), kind); end = true; }
        else if (k >= 1) { if (hAt(x, z) < -.1) waterSplash(new V3(x, .1, z), sh.v, 'plunge'); else plough(x, z, sh.v); end = true; } }
      LOOK.place(sh); LOOK.wisps(prev, sh.p, sh.kind, loose.length + seen.size);
      if (end) { LOOK.drop(sh); loose.splice(i, 1); } }
  }

  const prev = new V3(), was = { C: null };
  return {
    F, D, LOOK, gun, follow, landed, kick, her, sidePoint,
    /** Every frame, after the sim's news: the shot in the air (balls: W.ship.balls), what skips on, the pieces, the shake. */
    step(dt, balls) {
      for (const b of balls) { const sh = seen.get(b); if (!sh) continue; prev.copyFrom(sh.p); fly(b, sh, Math.max(0, b.t)); LOOK.place(sh); LOOK.wisps(prev, sh.p, sh.kind, seen.size + loose.length); }
      if (seen.size > balls.length) for (const b of seen.keys()) if (!balls.includes(b)) done(b);
      if (dt > 0) { stepLoose(dt); D.stepDebris(dt, F.drops); }
      if (shake > .01) { cam.targetScreenOffset.set(rnd(shake * .9), rnd(shake * .9)); shake *= Math.exp(-(dt || 1 / 60) * 5); }
      else if (shake) { shake = 0; cam.targetScreenOffset.set(0, 0); } },
    /** A new raid: nothing left in the air, on the water or in her side. */
    clear() { for (const ps of [...F.systems, LOOK.trail]) ps.q.clear(); F.clearFoam(); D.clearDebris(); for (const b of [...seen.keys()]) done(b); for (const sh of loose) LOOK.drop(sh); loose.length = 0;
      for (const m of her.holesM) m.dispose(); her.holesM.length = 0; shake = 0; cam.targetScreenOffset.set(0, 0); },
    /** While the raid loads, behind its curtain: draw one of everything out of sight, so that nothing is compiled at the first shot. */
    async warm() {
      for (const ps of [...F.systems, LOOK.trail]) ps.manualEmitCount = Math.max(1, ps.manualEmitCount);   // (a particle with no burst to belong to is born 500 m down)
      waterSplash(new V3(0, -500, 0), new V3(0, -1, 0), 'plunge');
      const hole = B.MeshBuilder.CreateDisc('holeWarm', { radius: .1, tessellation: 3, sideOrientation: B.Mesh.DOUBLESIDE }, scene); hole.isVisible = false;
      const jobs = [[LOOK.ballBase, LOOK.ballMat, 1], [LOOK.streakBase, LOOK.streakMat, 1], [hole, rim], [hole, black], [F.foams[0].m, F.foams[0].m.material]];
      for (const m of D.meshes) { if (!m.thinInstanceCount) m.thinInstanceCount = 1; jobs.push([m, m.material, 1]); }
      await Promise.all(jobs.map(([m, mt, inst]) => mt.forceCompilationAsync(m, { useInstances: !!inst }).catch(() => {}))); hole.dispose(); },
  };
}
