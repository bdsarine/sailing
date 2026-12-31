// What the bench page can do (tools/impacts/bench.py puts this in it): stop the clock, set up a view, fire one shot and step through what follows.
(() => {
const BX = window.BX = {}, clock = { dt: 0 };
const G = () => window.__game, L = () => window.__land;
BX.scene = () => G().mode === 'land' ? L().V.scene : G().scene;
/** The clock is the bench's from here on: nothing moves but by BX.go(). */
BX.freeze = async () => { const g = G(); g.engine.stopRenderLoop(); g.engine.getDeltaTime = () => clock.dt * 1000;
  if (g.mode !== 'land') { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); }
  document.querySelectorAll('body > *:not(canvas):not(script):not(style)').forEach(e => e.style.setProperty('display', 'none', 'important'));
  BX.V3 = g.P.root.position.constructor; BX.IMPACT = (await g.impact).IMPACT; BX.DEBRIS = (await g.debris).DEBRIS; BX.fx = await g.fx; BX.gunnery = await import('/src/game/gunnery.ts'); BX.map = await import('/src/land/terrain.ts');
  for (const s of new Set([g.scene, L()?.V?.scene].filter(Boolean))) s.getAnimationRatio = () => clock.dt * 60;
  if (g.mode !== 'land') { const c = g.cam; c.lockedTarget = null; c.parent = null; c.targetScreenOffset?.set?.(0, 0); }
  else L().V.cam.targetScreenOffset?.set?.(0, 0); };
/** Look at (x, y, z) from alpha (round, from +x), beta (0 straight down .. 1.57 level) and r metres off. */
BX.look = (x, y, z, alpha, beta, r, fov) => { const c = G().mode === 'land' ? L().V.cam : G().cam; c.lowerRadiusLimit = c.upperRadiusLimit = c.upperBetaLimit = c.lowerBetaLimit = null; c.inertialAlphaOffset = c.inertialBetaOffset = c.inertialRadiusOffset = 0;
  c.setTarget(new BX.V3(x, y, z)); c.alpha = alpha; c.beta = beta; c.radius = r; if (fov) c.fov = fov; };
/** Let s seconds go by, h at a time: the simulation (whole: also the ships' and the battle's own), the pieces and the particles. Nothing is drawn. */
BX.go = (s, whole = false, h = 1 / 30) => { const sc = BX.scene(), land = G().mode === 'land', n = Math.round(s / h); clock.dt = h;
  for (let i = 0; i < n; i++) { if (!land) { if (whole) G().tick(h); else BX.IMPACT.step(h); } sc.onBeforeRenderObservable.notifyObservers(sc); for (const p of sc.particleSystems) if (p.isStarted()) { p._currentRenderId = -1; p.animate(); } sc.onAfterParticlesRenderingObservable.notifyObservers(sc); }   // (the engine lets them move once a drawn frame only, and colours the dust and slows it after drawing it)
  // (what is worked out a little a frame, such as the wounds of a hull, gets its frames as well)
  for (let i = 0; i < n * 2; i++) G().engine.onBeginFrameObservable.notifyObservers(G().engine); clock.dt = 0; };
/** Draw it as it stands. */
BX.draw = (n = 1) => { const e = G().engine; clock.dt = 0; for (let i = 0; i < n; i++) { e.beginFrame(); BX.scene().render(); e.endFrame(); } e._gl?.finish(); };
/** (WebGPU) the picture as drawn: a page's screenshot of it comes out blank there. */
BX.grab = async () => { const e = G().engine, d = e._device; BX.draw(); const t = e._context.getCurrentTexture(), w = t.width, h = t.height, row = Math.ceil(w * 4 / 256) * 256, b = d.createBuffer({ size: row * h, usage: 9 }), q = d.createCommandEncoder();
  q.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [w, h]); d.queue.submit([q.finish()]); await b.mapAsync(1); const s = new Uint8Array(b.getMappedRange()), c = new OffscreenCanvas(w, h), g = c.getContext('2d'), im = g.createImageData(w, h), swap = t.format.startsWith('bgra');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * row + x * 4, o = (y * w + x) * 4; im.data[o] = s[i + (swap ? 2 : 0)]; im.data[o + 1] = s[i + 1]; im.data[o + 2] = s[i + (swap ? 0 : 2)]; im.data[o + 3] = 255; }
  g.putImageData(im, 0, 0); b.destroy(); const f = new FileReader(); f.readAsDataURL(await c.convertToBlob()); await new Promise(r => { f.onload = r; }); return f.result; };
/** Nothing in the air, nothing marked. */
BX.clean = () => { const g = G(); BX.IMPACT.clear(); if (g.mode !== 'land') { for (const p of g.scene.particleSystems) { p.q?.clear?.(); p.reset?.(); } for (const s of g.SHIPS) if (!s.benched) s.wounds.mend(); } else { L().V.guns?.clear?.(); } BX.go(.1); };
/** A ship's place and frame: BX.on(ship, x, y, z) is the world point of a place in her own frame (x: starboard +, y: up from her waterline, z: forward +). */
BX.on = (s, x, y, z) => { s.root.computeWorldMatrix(true); return BX.V3.TransformCoordinates(new BX.V3(x, y, z), s.root.getWorldMatrix()); };
/** Watch the place (x, y, z) on ship s: from turn (rad, 0 square on to that side, + toward her bow), tilt (0 level .. up), r m off. */
BX.watch = (s, x, y, z, turn = .5, tilt = .25, r = 16, fov = .6) => { const p = BX.on(s, x, y, z), n = BX.V3.TransformNormal(new BX.V3(Math.sign(x) || 1, 0, 0), s.root.getWorldMatrix()); BX.look(p.x, p.y, p.z, Math.atan2(n.z, n.x) + turn * (Math.sign(x) || 1), Math.PI / 2 - tilt, r, fov); };
/** One shot into ship s at (x, y, z) in her frame, as the battle would have it (gunnery.ts hitShip: hull points, holes, crew and all). o: speed (m/s, 300), lb (6), kind ('round'), lean (-1..1:
 *  how much it comes from ahead or astern), fall (how steeply it comes down), end: over her stern (-1) or bow (1). */
BX.hit = (s, x, y, z, o = {}) => { const { speed = 300, lb = 9, kind = 'round', lean = 0, fall = .04, end = 0, seed } = o, g = G(), C = s.C; if (seed !== undefined) BX.fx.seedHits(seed);
  const d = (end ? new BX.V3(lean, -fall, -end) : new BX.V3(-Math.sign(x), -fall, lean)).normalize(), hb = C.HULL_BOX, lp = end ? new BX.V3(x, y, end > 0 ? hb[1].z : hb[0].z) : new BX.V3(Math.sign(x) * hb[1].x, y, z);
  s.root.computeWorldMatrix(true); s.inv = s.root.getWorldMatrix().clone().invert(); const v = BX.V3.TransformNormal(d, s.root.getWorldMatrix()).scale(speed), a = BX.gunnery.AMMO?.[kind] || { m: 2.72 * (kind === 'grape' ? .05 : 1), d: .089 };
  const sh = { p: BX.on(s, lp.x, lp.y, lp.z), v, a, kind, owner: g.SHIPS.find(q => q !== s), lb, k: lb ? Math.pow(lb / 6, .3) : 1, bk: 1, volley: { s: g.P, live: 1, left: 0, hull: 0, crew: 0, rig: 0 } };
  BX.gunnery.hitShip(sh, s, sh.p.clone(), lp); };
/** A ball into building b (one of BX.map.BUILDINGS, or its kind and which), from the compass way `from` (rad), at height y over its foot; u: along the wall (-1..1). */
BX.building = (kind, i = 0) => BX.map.BUILDINGS.filter(b => b.kind === kind)[i];
BX.shell = (b, o = {}) => { const { from = -Math.PI / 2, y = 2.5, u = 0, speed = 220, lb = 12, fall = .08, seed, grape = false } = o; if (seed !== undefined) BX.fx.seedHits(seed); if (typeof b === 'string') b = BX.building(b);
  const dx = -Math.cos(from), dz = -Math.sin(from), side = Math.abs(dx) * b.d + Math.abs(dz) * b.w, ax = b.x - dz * u * side * .45, az = b.z + dx * u * side * .45; let s = 80; const inB = (x, z) => Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2;
  while (s > 0 && !inB(ax - dx * s, az - dz * s)) s -= .2; const x = ax - dx * (s - .4), z = az - dz * (s - .4), foot = Math.max(0, BX.map.hAt(x, z)), Y = foot + y, S = 200;
  L().SIM.strikeShot({ x0: x - dx * S, z0: z - dz * S, y0: Y, x1: x, z1: z, y1: Y, dx, dz, L: S, t: 1, tf: 1, grape, lb, wall: b, mine: true, fly: { tf: 1, at: (t, q) => { q[0] = S; q[1] = Y; q[2] = speed; q[3] = -speed * fall; return q; } } }); return { x, y: Y, z }; };
/** A ball into the ground at (x, z). */
BX.ground = (x, z, o = {}) => { const { from = -Math.PI / 2, speed = 200, lb = 12, fall = .12, seed } = o; if (seed !== undefined) BX.fx.seedHits(seed); const dx = -Math.cos(from), dz = -Math.sin(from), Y = BX.map.hAt(x, z), S = 200;
  L().SIM.strikeShot({ x0: x - dx * S, z0: z - dz * S, y0: Y, x1: x, z1: z, y1: Y, dx, dz, L: S, t: 1, tf: 1, grape: false, lb, wall: null, mine: true, fly: { tf: 1, at: (t, q) => { q[0] = S; q[1] = Y; q[2] = speed; q[3] = -speed * fall; return q; } } }); };
})();
