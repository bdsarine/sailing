// One man on a flat floor, given the raid's kind of orders, for tools/men/film.py: the page's modules, old build or new.
export async function stage({ look = 'pirate_jerkin', script = 'move', seed = 3, set = '', raised = false }) {
  const { scene, engine, B, V3 } = await import('/src/game/core.ts'), { loadMen } = await import('/src/land/men.ts'), { Anim, gaitTable } = await import('/src/land/anim.ts');
  const motion = await import('/src/land/motion.ts').catch(() => null);
  engine.stopRenderLoop(); scene.fogMode = 0; scene.clearColor = new B.Color4(.74, .78, .82, 1);
  const FIG = await loadMen(scene, './models/men.glb'), GT = gaitTable(FIG.clips, set, raised), cr = FIG.crowds[look], build = FIG.build(look, seed);
  const sun = new B.DirectionalLight('s', new V3(-.5, -1, .35), scene), sky = new B.HemisphericLight('h', new V3(0, 1, 0), scene); sun.intensity = 1.5; sky.intensity = .75; sky.groundColor = new B.Color3(.5, .48, .45); sun.position = new V3(20, 40, -14);
  const T = new B.DynamicTexture('t', 256, scene, true), g = T.getContext(); g.fillStyle = '#b9ab90'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#a99a7e'; g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128); T.update(); T.uScale = T.vScale = 40;
  const gr = B.MeshBuilder.CreateGround('g', { width: 80, height: 80 }, scene), gm = new B.StandardMaterial('gm', scene); gm.diffuseTexture = T; gm.specularColor = new B.Color3(0, 0, 0); gr.material = gm; gr.receiveShadows = true;
  const sg = new B.ShadowGenerator(1024, sun); sg.addShadowCaster(cr.mesh, false); sg.usePercentageCloserFiltering = true;
  const cam = new B.ArcRotateCamera('c', -Math.PI / 2, 1.35, 6, V3.Zero(), scene); cam.fov = .7; scene.activeCamera = cam;
  const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a)), turn = (a, b, s) => { const d = wrapA(b - a); return a + Math.max(-s, Math.min(s, d)); };
  const A = new Anim(FIG.clips, GT); A.s = build.s * build.w; A.phase = .1; A.base.t = 0;
  const m = { x: 0, z: 0, v: 0, yaw: Math.PI / 2, i: seed, alive: true, foe: null }; let clock = 0; const S = { tx: 0, tz: 0, spd: 3.4, face: null };
  // the orders: [when, what]
  const SC = { move: [[.8, () => { S.tx = 11; }], [5.2, () => { S.tx = 20; S.spd = 4.9; }], [6.4, () => { S.tx = 4; }], [9.0, () => { S.tz = -6; }], [12.4, () => { S.face = -Math.PI / 2 - .4; }], [14.0, () => { S.face = Math.PI / 2; }]],
    fight: [[.6, () => { m.foe = { alive: true }; }], ...['stab', 'cut2', 'cut4', 'cut3', 'cut1'].map((c, i) => [1.4 + i * 1.75, () => A.action(c, { fade: .1 })])],
    // the moves not (yet) taken from recordings
    rest: ['block', 'parry', 'hit', 'hit2', 'hit3', 'fire', 'reload', 'crouch', 'bayonet'].map((c, i) => [.4 + i * 1.6, () => A.action(c, { fade: .1 })]) }[script].slice();
  let D = motion && motion.newBody(m), px = 0, pz = 0, pyaw = m.yaw, mv = false, vs = 0; const TOP = 4.9;
  const log = [];
  function step(dt) { clock += dt; while (SC.length && clock >= SC[0][0]) SC.shift()[1]();
    // the simulation's man (squad.ts): at once at his pace, easing up exponentially to his place, turning at 7 rad/s
    const dx = S.tx - m.x, dz = S.tz - m.z, d = Math.hypot(dx, dz), sp = Math.min(S.spd, d * 1.7, d / dt); if (d > 1e-3) { m.x += dx / d * sp * dt; m.z += dz / d * sp * dt; } m.v = sp;
    m.yaw = turn(m.yaw, m.foe ? Math.PI / 2 : sp > .4 ? Math.atan2(dx, dz) : S.face ?? m.yaw, dt * (sp > .4 ? 7 : 3.5));
    const rest = () => { if (m.foe) A.stand('guard'); else A.stand('idle', .9); }; let v = 0;
    if (D) { if (!A.busy()) motion.stepBody(D, m, A, FIG.clips, GT, { top: TOP, moving: d > 3.5, foe: !!m.foe, wade: false }, dt, rest); else motion.calmBody(D, dt); }
    else {   // the old way (view.ts before motion.ts)
      const ex = m.x - px, ez = m.z - pz, e = Math.hypot(ex, ez);
      if (!A.busy()) { if (!mv && (e > .24 || m.v > .65)) mv = true; else if (mv && e < .04 && m.v < .3) mv = false;
        const aim = mv ? Math.min(Math.max(m.v, .8) + e * 1.6, TOP * 1.15, Math.sqrt(22 * e) + m.v) : 0; vs += Math.max(-13 * dt, Math.min(9 * dt, aim - vs));
        if (mv && e > 1e-4) { const st = Math.min(e, vs * dt); px += ex / e * st; pz += ez / e * st; v = st / dt; } }
      const want = v > .6 && !m.foe ? Math.atan2(ex, ez) : m.yaw, dy = wrapA(want - pyaw), mx = dt * (v > .5 ? 6 : 4); pyaw += Math.max(-mx, Math.min(mx, dy));
      if (!A.busy()) { if (v > (A.base.kind === 'loco' ? .09 : .25)) A.move(v); else rest(); } }
    A.update(dt); const [mf, ml] = A.take(), yw = D ? D.yaw : pyaw, sn = Math.sin(yw), cs = Math.cos(yw), ax = sn * mf - cs * ml, az = cs * mf + sn * ml;
    let lean = 0; if (D) { D.px += ax; D.pz += az; px = D.px; pz = D.pz; pyaw = D.yaw; lean = D.lean; Object.assign(A.out, { roll: D.bank, twist: D.twist, bend: D.bend, side: -D.bank * .55 }); } else { px += ax; pz += az; }
    log.push({ t: clock, mode: D ? D.mode : '', v: D ? D.v : vs, e: Math.hypot(m.x - px, m.z - pz), mv: m.v, yaw: pyaw, my: m.yaw, x: px, z: pz, clip: A.cur.clip || 'loco', ct: A.cur.t || 0, ph: A.phase, tw: A.out.twist || 0, ln: lean, feet: FIG.probe(look, px, pz, pyaw, A.out) });
    return lean; }
  let lean = 0;
  window.__st = { step(n, dt) { for (let i = 0; i < n; i++) lean = step(dt); },
    draw(a, b, r, dx = 0) { FIG.putPose(cr, px, 0, pz, pyaw, lean, A.out, 0, build); FIG.flush(); cam.target.set(px + dx, .95, pz); cam.alpha = a; cam.beta = b; cam.radius = r; scene.render(); return engine.getRenderingCanvas().toDataURL('image/jpeg', .92); },
    log: () => log, info: () => [clock, D ? D.mode : '', px, pz] };
  FIG.putPose(cr, 0, 0, 0, 0, 0, A.out, 0, build); FIG.flush(); await scene.whenReadyAsync(); scene.render(); return Object.keys(FIG.clips).length;
}
