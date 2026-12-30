// @ts-nocheck
// Every cannon in the raid, seen and heard: the ship's broadsides, the forts' guns and what their shot strikes.
// None of it is drawn here from scratch. The flash, the powder smoke, the ball with its streak and thread of smoke, the
// recorded guns, the splashes, the burst out of a ship's side, the splinters and the shake are the naval battle's own code
// (game/fx.ts shotFx, game/shotlook.ts, game/debris.ts, game/impact.ts), made once more for the raid's scene:
// change a gun there and it changes in both. What the sea has no match for (shot in earth, stone, a house) is strikes.ts's, and
// what it leaves broken kit/damage.ts's. The simulation (sim.ts) says when a gun fires, where its shot comes down and whom it hurts.
import { V3 } from '../game/core';
import { shotFx, burst, own, rand, rnd, sound } from '../game/fx';
import { shotLook } from '../game/shotlook';
import { debrisFor } from '../game/debris';
import { impactsFor } from '../game/impact';
import { impactSound, hurtFlash, shotK } from '../game/gunnery';
import { AMMO, G, dragK } from '../sim/ballistics';
import { SMOKE_DAY, SMOKE_GOLDEN } from '../render/palette';
import { hAt, inside, kindAt, streetD, PLAZA, BUILDINGS } from './terrain';
import { SHIP } from './sim';
import { townFire } from './kit/fire';
import { strikes } from './strikes';
import { stumps } from '../game/wreckage';

/** The air over the bay at dawn, m/s: the lightest the naval battle sails in (world.ts), so smoke hangs and drifts alike. */
const AIR = 3.5;

export function gunfire({ scene, cam, sunDir, windTo, day, shipNode, shipSide, wounds, town }) {
  const env = { sun: sunDir, wind: (k, out) => windTo.scaleToRef((day?.air.ms ?? AIR) * k, out), sea: () => .1, ground: hAt,
    // the light on the smoke and the white water: between the naval battle's Trade wind and its Golden afternoon (light.ts), so that with
    // the raid's own warm grade over it the smoke comes out on screen the colour it is at sea, and the brown dust of a hull hit likewise (always dawn: no gun lights the dark)
    light: day?.smoke || Object.fromEntries(Object.keys(SMOKE_DAY).map(k => [k, V3.Lerp(new V3(...SMOKE_DAY[k]), new V3(...SMOKE_GOLDEN[k]), .33)])), glow: day?.glow || { r: 1, g: .98, b: .94 }, woodDust: [.43, .37, .3], grade: { full: day?.outK ?? 1, lift: 1.6, mute: .6 }, hook: { glow: null, active: () => false } };
  const F = shotFx(scene, env), D = debrisFor(scene, env), I = impactsFor(scene, F, D, env), LOOK = shotLook(scene);
  const { gunFlame, gunSmoke } = F;
  const S = strikes(scene, F, D, () => RUIN.pieces, env.light);
  const FIRE = townFire({ scene, F, wind: windTo, hAt });
  // drawn after the sheets of clear water (Babylon draws particles before see-through meshes, and the shallows, the surf and the
  // flat sea of WebGL are all see-through: they would lie over the smoke and wash it out)
  scene.setRenderingAutoClearDepthStencil(1, false, false);
  for (const ps of [...F.systems, LOOK.trail]) ps.renderingGroupId = 1;
  /** The town as the guns leave it (kit/damage.ts): dust where what falls comes down. */
  const RUIN = town?.(({ x, y, z }, size, b) => own(() => burst(b ? S.lime : S.mortar, new V3(x, y + .3, z), b ? 1 + Math.round(size) : 1, () => new V3(rnd(1 + size), .3 + rand() * (.6 + size), rnd(1 + size)), () => .45 + size * .4, 0, () => .5 + size * .6)),
    (p, size) => { if (size > .4 && own(rand) < .5) I.water(p.clone(), new V3(0, -3, 0), 'plop'); });
  /** The ship as the naval code knows one. (Her wounds are the battle's ship's own, where it is she: they stay.) */
  const her = { C: null, root: shipNode, get wounds() { return wounds(); }, gone: false, o: { side: shipSide } };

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
    gunFlame(mz, out); gunSmoke(mz, out, guns, lb);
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
  const width = b => Math.cbrt((b.lb || 6) / 6);
  /** What the ground is there: a paved street or the square, sand, or earth. */
  const ground = (x, z) => { const k = kindAt(x, z); return k === 0 || k === 1 ? 'sand' : k === 5 && (streetD(x, z) < 0 || Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + 8) ? 'cobble' : 'earth'; };
  /** Into the ground: earth thrown up and on, as water is by a ball going in, and a crater left. */
  const plough = (x, z, v, k = 1) => { const how = ground(x, z), l = Math.hypot(v.x, v.z) || 1; S.strike(how, new V3(x, hAt(x, z) + .1, z), v, new V3(-v.x, l * 1.6 + 1, -v.z).normalize(), k, { dark: dark(new V3(x, hAt(x, z) + .2, z), new V3(0, 1, 0)) }); if (hAt(x, z) > .1) RUIN?.dig(x, z, v.x / l, v.z / l, how, k); };
  /** Skimming off it: a furrow. */
  const graze = (x, z, v, k) => { const how = ground(x, z), l = Math.hypot(v.x, v.z) || 1; S.graze(how, new V3(x, hAt(x, z) + .1, z), v); if (hAt(x, z) > .1) RUIN?.dig(x, z, v.x / l, v.z / l, how === 'earth' ? 'furrow' : how, k * (how === 'earth' ? .85 : .75)); };
  /** A wall or a roof of building w, on the line of shot b: the first point of it the ball meets, as the game has the building (a box): hp, nrm; y, at: the ball's own line, where that runs higher. */
  function masonry(b, w) {
    const top = hAt(w.x, w.z) + w.h, inW = (x, z) => Math.abs(x - w.x) < w.w / 2 && Math.abs(z - w.z) < w.d / 2;
    b.fly.at(b.tf, o4); const v = new V3(b.dx * o4[2], o4[3], b.dz * o4[2]); let s = b.L;
    while (s > b.L - 60 && inW(b.x0 + b.dx * s, b.z0 + b.dz * s)) s -= .25;
    const y = o4[1] - o4[3] / Math.max(1, o4[2]) * (b.L - s), x = b.x0 + b.dx * s, z = b.z0 + b.dz * s, base = Math.max(0, hAt(x, z));
    if (y < top) { const px = Math.abs(x - w.x) - w.w / 2, pz = Math.abs(z - w.z) - w.d / 2, n = px > pz ? new V3(Math.sign(x - w.x), 0, 0) : new V3(0, 0, Math.sign(z - w.z));
      return { hp: new V3(x, Math.max(base + .6, Math.min(top - .4, y)), z), nrm: n, v, y }; }
    return { hp: new V3(b.x1, top + .3, b.z1), nrm: new V3(-b.dx * .4, 1, -b.dz * .4).normalize(), v, over: true, at: new V3(x, y, z) }; }
  /** Where a ball that strikes building w at M (masonry) is seen to: the very face it meets on its way (kit/damage.ts face), what that is made of and how that breaks. */
  function meets(M, w, k) { const d = M.v.normalizeToNew(), look = p => RUIN?.face(w, p.subtract(d.scale(18)), d), f = look(M.at || (M.y > M.hp.y ? new V3(M.hp.x, M.y, M.hp.z) : M.hp)) || look(M.hp), hut = w.kind === 'hut', q = f && f.t < 18 + Math.max(w.w, w.d) ? f.q : M.over ? hut ? 'TH' : 'TL' : hut ? 'RB' : w.kind === 'fort' ? 'ST' : 'PL', met = f && q === f.q;
    const p = met ? new V3(f.p.x, f.p.y, f.p.z) : M.hp.clone(), n = met ? new V3(f.n.x, f.n.y, f.n.z) : M.nrm.clone(), e = w.entrance;
    return { p, n, q, k, how: q === 'TL' ? 'roof' : q === 'TH' || hut ? 'hut' : q === 'ST' ? 'stone' : q === 'WD' || q === 'DK' ? w.kind === 'fort' ? 'stone' : 'window' : 'house', door: !!e && Math.hypot(e.x - p.x, e.z - p.z) < 1.6 && p.y < (e.y || 0) + 2.6,
      stuff: q === 'TL' || q === 'TH' ? null : q === 'ST' || q === 'RB' ? 'stone' : 'plaster', tint: hut ? [.74, .62, .48] : undefined }; }
  /** Does a place whose face looks out along n lie in the shade (0..1)? Of that face itself, of its own building, or of one between it and the sun. */
  const dark = (p, n, w) => { const l = Math.hypot(sunDir.x, sunDir.z) || 1, x = sunDir.x / l, z = sunDir.z / l, up = Math.max(.42, sunDir.y / l), s = n.x * x + n.y * up + n.z * z; if (s < .03) return 1;
    for (const o of BUILDINGS) { if (o === w || Math.abs(o.x - p.x) > 45 || Math.abs(o.z - p.z) > 45) continue; const top = hAt(o.x, o.z) + o.h + 1; for (let t = 1; t < 40; t += 1.5) { if (p.y + up * t > top) break; if (Math.abs(p.x + x * t - o.x) < o.w / 2 && Math.abs(p.z + z * t - o.z) < o.d / 2) return 1; } }
    return w && RUIN?.face(w, p.add(n.scale(.3)), new V3(x, up, z).normalize()) ? 1 : 0; };
  /** How far the tiles slide from q before they are over the eaves of building w, going way (level). */
  const eaves = w => (q, way) => { let s = 0; while (s < 12 && Math.abs(q.x + way.x * s - w.x) < w.w / 2 + .4 && Math.abs(q.z + way.z * s - w.z) < w.d / 2 + .4) s += .3; return s; };
  const done = b => { const sh = seen.get(b); if (sh) { seen.delete(b); LOOK.drop(sh); } return sh; };
  /** Let a ball the sim has finished with run on. how: 'sea' (free, over the water) or { x, z, len } (along the ground). */
  function letRun(b, p, v, how) { const kind = 'round'; loose.push({ p, v, kind, lb: b.lb, mesh: LOOK.ball(p, kind, b.lb), streak: LOOK.streak(kind), how, s: 0, age: 0 }); }

  /** The sim's word on a shot that has landed (sim.ts land): e.kind 'impact', 'splash' or 'shiphit'. */
  function landed(e) {
    const b = e.b; if (!b || !b.fly) return; b.fly.at(b.tf, o4); const v = new V3(b.dx * o4[2], o4[3], b.dz * o4[2]), hv = o4[2]; done(b);
    if (e.kind === 'splash') { const p = new V3(e.x, .1, e.z);
      if (b.grape) { I.water(p, v, 'grape'); return; }
      // as at sea (gunnery.ts stepShots): at a shallow angle the ball skips off, unless our own ship lies in its way
      if (Math.atan2(-v.y, hv) * 180 / Math.PI < 8 && hv > 100 && !ahead(e.x, e.z, b.dx, b.dz)) {
        v.y = Math.abs(v.y) * .4; v.x *= .72; v.z *= .72; p.y = .15; I.water(p, v, 'skip', b.lb); impactSound('skip', p, .5); letRun(b, p, v, 'sea'); }
      else { I.water(p, v, 'plunge', b.lb); impactSound('water', p); }
      return; }
    if (e.kind === 'shiphit') { const lp = b.lp || sidePoint(b.x1, b.z1, b.x0, b.z0), wm = shipNode.getWorldMatrix(), hp = V3.TransformCoordinates(lp, wm);
      her.C = SHIP.C; const a = AMMO.round, dcm = a.d * 100;
      const pen = .5 * a.m * v.lengthSquared() * shotK(b) / (dcm * dcm * 46);   // (gunnery.ts hitShip: cm of oak)
      kick(.55); hurtFlash(); I.hull(her, lp, v, b.grape ? 'grape' : 'round', b.lb, pen); impactSound('hull', hp); return; }
    if (e.kind === 'boathit') { const p = new V3(e.x, .35, e.z); I.water(new V3(e.x, .1, e.z), v, 'plunge', b.lb); planks(p, v, 1); impactSound('hull', p, .6); return; }
    if (e.wall) { const w = e.wall, M = masonry(b, w);
      if (b.grape) { S.patter('wall', M.hp); impactSound(w.kind === 'fort' ? 'stone' : 'house', M.hp, .4); return; }
      const at = meets(M, w, width(b)); S.strike(at.how, at.p, M.v, at.n, at.k, { door: at.door, eaves: eaves(w), dark: dark(at.p, at.n, w) }); RUIN?.hit(w, M.hp, M.nrm.x, M.nrm.z, at);
      // the doors burst if the shot goes in near them
      const d = w.entrance; if (d && !w.stove && w.kind !== 'fort' && Math.hypot(d.x - M.hp.x, d.z - M.hp.z) < 4.5) { w.stove = true; if (!at.door) S.strike('window', new V3(d.x, (Number.isFinite(d.y) ? d.y : hAt(d.x, d.z)) + 1.3, d.z), M.v, new V3(d.nx, 0, d.nz), .8, { door: true, dark: dark(at.p, new V3(d.nx, 0, d.nz), w) }); }
      impactSound(w.kind === 'fort' ? 'stone' : 'house', M.hp); return; }
    if (b.grape) { S.patter(ground(e.x, e.z), new V3(e.x, hAt(e.x, e.z) + .1, e.z)); return; }
    // round shot skims on along the ground (sim.ts land: e.len metres), then buries itself
    graze(e.x, e.z, v, width(b)); impactSound('earth', new V3(e.x, hAt(e.x, e.z), e.z)); v.scaleInPlace(.72); letRun(b, new V3(e.x, hAt(e.x, e.z) + .3, e.z), v, { x: e.x, z: e.z, len: e.len || 30 });
  }
  /** Splintered planking thrown out of a boat at p. */
  function planks(p, v, k) { const n = new V3(-v.x, 0, -v.z); if (n.lengthSquared() < .01) n.set(0, 0, 1); n.normalize(); S.strike('window', p, v, n, k, { door: true, dark: null }); }
  function boatBroken(sk) { planks(new V3(sk.x, (sk.y || 0) + .5, sk.z), new V3(Math.sin(sk.hdg + 1.3) * 6, 0, Math.cos(sk.hdg + 1.3) * 6), .6); impactSound('hull', new V3(sk.x, 1, sk.z), .35); }
  /** A church's bell tower is struck through (it stands a moment yet), or comes down. t: its place (townData.ts belfry). */
  function towerHit(t) { own(() => { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; burst(i % 2 ? S.lime : S.stone, new V3(t.x + Math.cos(a) * t.r, (t.y0 + t.by) / 2 + rnd(1.5), t.z + Math.sin(a) * t.r), 3, () => new V3(Math.cos(a) * 3 + rnd(1), rnd(.5), Math.sin(a) * 3 + rnd(1)), .7, 0, () => .7 + rand() * .7); } }); kick(.15); }
  function towerFall(b) { const t = b.belfry; RUIN?.topple(b); if (!t) return; towerHit(t); falls.push({ t, k: 0 }); kick(.4 * far(new V3(t.x, 5, t.z)) + .1); impactSound('stone', new V3(t.x, 8, t.z)); }
  const falls = [];
  /** The dust of a tower: rolling out from its foot as the bell stage comes down on it, and boiling up round where it stood. */
  function stepFalls(dt) { own(() => { for (let i = falls.length - 1; i >= 0; i--) { const q = falls[i], a = q.k; q.k += dt; if (q.k > 4) { falls.splice(i, 1); continue; }
    const n = q.k > .35 && q.k < 2.1 ? 7 : rand() < .6 ? 1 : 0; for (let j = 0; j < n; j++) { const c = rand() * 6.283, r = q.t.r + rand() * 2, g = hAt(q.t.x, q.t.z), hi = q.k < 1.4 ? Math.max(1, (q.t.by - g) * (1 - q.k / 1.5)) : 1;
      burst(j % 2 ? S.pall : S.lime, new V3(q.t.x + Math.cos(c) * r, g + 1 + rand() * hi, q.t.z + Math.sin(c) * r), 1, () => new V3(Math.cos(c) * (3 + rand() * 5), .4 + rand() * 1.6, Math.sin(c) * (3 + rand() * 5)), .85, 0, () => .8 + rand() * .6); }
    if (a < 1.25 && q.k >= 1.25) { kick(.5 * far(new V3(q.t.x, 2, q.t.z))); impactSound('stone', new V3(q.t.x, 1, q.t.z)); } } }); }
  /** Would a ball skipping on from (x, z) run into our own ship? (The sim has called it a miss.) */
  function ahead(x, z, dx, dz) { const m = shipNode.position, ax = m.x - x, az = m.z - z, s = ax * dx + az * dz; return s > 0 && s < 500 && Math.abs(ax * dz - az * dx) < SHIP.L * .6 + 3; }

  function stepLoose(dt) {
    for (let i = loose.length - 1; i >= 0; i--) { const sh = loose[i], prev = sh.p.clone(); let end = false; sh.age += dt;
      if (sh.how === 'sea') { const a = AMMO.round, h = dt / 4;   // free flight, as gunnery.ts stepShots
        for (let n = 0; n < 4 && !end; n++) { const sp = sh.v.length(), kk = dragK(a, sp); sh.v.scaleInPlace(1 - kk * sp * h); sh.v.y -= G * h; sh.p.addInPlace(sh.v.scale(h));
          const g = hAt(sh.p.x, sh.p.z);
          if (g > 0) { if (sh.p.y <= g) { plough(sh.p.x, sh.p.z, sh.v, width(sh)); end = true; } }
          else if (sh.p.y <= .1) { sh.p.y = .15; const hv = Math.hypot(sh.v.x, sh.v.z);
            if (Math.atan2(-sh.v.y, hv) * 180 / Math.PI < 8 && hv > 100) { sh.v.y = Math.abs(sh.v.y) * .4; sh.v.x *= .72; sh.v.z *= .72; I.water(sh.p, sh.v, 'skip', sh.lb); impactSound('skip', sh.p, .5); }
            else { I.water(sh.p, sh.v, 'plunge', sh.lb); impactSound('water', sh.p); end = true; } } }
        if (sh.age > 12) end = true;
      } else { const H = sh.how, hv = Math.hypot(sh.v.x, sh.v.z) || 1, fx = sh.v.x / hv, fz = sh.v.z / hv; sh.s = Math.min(H.len, sh.s + hv * dt); const k = sh.s / H.len;
        const x = H.x + fx * sh.s, z = H.z + fz * sh.s, g = Math.max(0, hAt(x, z)), w = inside(x, z);
        sh.p.set(x, g + .3 + 5 * k * (1 - k), z);
        if (w && !w.pile) { const at = meets({ hp: new V3(prev.x, sh.p.y, prev.z), nrm: new V3(-fx, .1, -fz).normalize(), v: sh.v }, w, width(sh) * .8); S.strike(at.how, at.p, sh.v, at.n, at.k, { eaves: eaves(w), dark: dark(at.p, at.n, w) }); end = true; }
        else if (k >= 1) { if (hAt(x, z) < -.1) I.water(new V3(x, .1, z), sh.v, 'plunge', sh.lb); else plough(x, z, sh.v, width(sh)); end = true; } }
      LOOK.place(sh); LOOK.wisps(prev, sh.p, sh.kind, loose.length + seen.size);
      if (end) { LOOK.drop(sh); loose.splice(i, 1); } }
  }

  const prev = new V3();
  return {
    /** A shot from the ships outside goes into her side at lp (her own frame): what 'shiphit' shows. */
    struck(lp, v, kind, lb, pen) { her.C = SHIP.C; kick(.55); hurtFlash(); I.hull(her, lp, v, kind, lb, pen); impactSound('hull', V3.TransformCoordinates(lp, shipNode.getWorldMatrix())); },
    I, F, D, LOOK, RUIN, FIRE, boatBroken, towerHit, towerFall, gun, follow, landed, kick, her, sidePoint,
    /** Every frame, after the sim's news: the shot in the air (balls: W.ship.balls), what skips on, the pieces, the shake. */
    step(dt, balls) {
      for (const b of balls) { const sh = seen.get(b); if (!sh) continue; prev.copyFrom(sh.p); fly(b, sh, Math.max(0, b.t)); LOOK.place(sh); LOOK.wisps(prev, sh.p, sh.kind, seen.size + loose.length); }
      if (seen.size > balls.length) for (const b of seen.keys()) if (!balls.includes(b)) done(b);
      if (dt > 0) { stepLoose(dt); I.step(dt); S.step(dt); RUIN?.step(dt); stepFalls(dt); }
      if (shake > .01) { cam.targetScreenOffset.set(rnd(shake * .9), rnd(shake * .9)); shake *= Math.exp(-(dt || 1 / 60) * 5); }
      else if (shake) { shake = 0; cam.targetScreenOffset.set(0, 0); } },
    /** A new raid: nothing left in the air or on the water. */
    clear() { for (const ps of [...F.systems, LOOK.trail]) ps.q.clear(); F.clearFoam(); I.clear(); S.clear(); RUIN?.clear(); FIRE.clear(); falls.length = 0; for (const b of [...seen.keys()]) done(b); for (const sh of loose) LOOK.drop(sh); loose.length = 0;
      shake = 0; cam.targetScreenOffset.set(0, 0); },
    /** While the raid loads, behind its curtain: draw one of everything out of sight, so that nothing is compiled at the first shot. */
    async warm() {
      for (const ps of [...F.systems, LOOK.trail]) ps.manualEmitCount = Math.max(1, ps.manualEmitCount);   // (a particle with no burst to belong to is born 500 m down)
      I.water(new V3(0, -500, 0), new V3(0, -1, 0), 'plunge');
      RUIN?.ready(); const jobs = [[LOOK.ballBase, LOOK.ballMat, 1], [LOOK.streakBase, LOOK.streakMat, 1], [F.foams[0].m, F.foams[0].m.material, 1]];
      for (const m of [...D.meshes, ...RUIN?.pieces.meshes || [], stumps(scene).mesh]) jobs.push([m, m.material, 1]); if (RUIN) jobs.push([RUIN.holes, RUIN.holes.material]);
      await Promise.all(jobs.map(([m, mt, inst]) => mt.forceCompilationAsync(m, { useInstances: !!inst }).catch(() => {}))); },
  };
}
