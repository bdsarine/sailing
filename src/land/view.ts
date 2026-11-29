// @ts-nocheck
// The land battle's picture: its own Babylon scene with the beach, the sea, palms and scrub, every man as a thin
// instance, company colours, musket smoke and the selection marks. Reads the simulation (W) and never changes it.
import { B, V3, C3, engine, useGPU } from '../game/core';
import { actx, noise, soundOn } from '../game/fx';
import { OceanGPU } from '../render/oceanGPU';
import { hAt, shore, COVER, vn } from './terrain';
import { W, slot, live } from './sim';

/** Everything is made on first use, so the naval game starts without a second scene and ocean. */
export const V: any = {};
export function initView() { if (!V.scene) Object.assign(V, create()); return V; }
function create() {
  const D2R = Math.PI / 180;
  const scene = new B.Scene(engine);
  scene.clearColor = new B.Color4(.82, .8, .74, 1);
  scene.fogMode = B.Scene.FOGMODE_EXP2; scene.fogDensity = .0009; scene.fogColor = new C3(.8, .8, .76);
  scene.skipPointerMovePicking = true;
  // late-afternoon sun from the west, a little behind the beach, so the ranks throw long shadows inland
  const SUN_AZ = 255 * D2R, SUN_EL = 24 * D2R;
  const sunDir = new V3(Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), Math.cos(SUN_AZ) * Math.cos(SUN_EL));
  const hemi = new B.HemisphericLight('lhemi', new V3(0, 1, 0), scene); hemi.intensity = .62; hemi.diffuse = new C3(.78, .86, 1); hemi.groundColor = new C3(.32, .3, .24);
  const sun = new B.DirectionalLight('lsun', sunDir.scale(-1), scene); sun.intensity = 2.3; sun.diffuse = new C3(1, .88, .7); sun.position = sunDir.scale(300);

  /* ---------- camera ---------- */
  const cam = new B.ArcRotateCamera('lcam', -Math.PI / 2, 1.02, 150, new V3(0, 4, 70), scene);
  Object.assign(cam, { minZ: .5, maxZ: 7000, fov: .8, lowerRadiusLimit: 18, upperRadiusLimit: 420, lowerBetaLimit: .25, upperBetaLimit: 1.38 });
  const pipe = new B.DefaultRenderingPipeline('lpp', true, scene, [cam]);
  pipe.samples = 4; pipe.bloomEnabled = true; pipe.bloomThreshold = .92; pipe.bloomWeight = .15;
  pipe.imageProcessing.toneMappingEnabled = true; pipe.imageProcessing.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES;
  pipe.imageProcessing.exposure = 1.12; pipe.imageProcessing.contrast = 1.1;
  pipe.imageProcessing.vignetteEnabled = true; pipe.imageProcessing.vignetteWeight = 1.3; pipe.imageProcessing.vignetteColor = new B.Color4(.05, .08, .12, 0);

  /* ---------- sky and sea ---------- */
  const sky = B.MeshBuilder.CreateSphere('lsky', { diameter: 5000, segments: 24, sideOrientation: B.Mesh.BACKSIDE }, scene);
  sky.infiniteDistance = true; sky.applyFog = false; sky.isPickable = false;
  const ocean = useGPU ? new OceanGPU(scene, sky, sunDir) : null;
  if (!ocean) { // WebGL: the shared GLSL sky, and a plain sheet of water
    const sm = new B.ShaderMaterial('lskyM', scene, { vertex: 'sky', fragment: 'sky' }, { attributes: ['position'], uniforms: ['worldViewProjection', 'sunDir', 'time'] });
    sm.backFaceCulling = false; sm.disableDepthWrite = true; sky.material = sm; sm.setVector3('sunDir', sunDir); sm.setFloat('time', 0);
    const water = B.MeshBuilder.CreateGround('lwater', { width: 6000, height: 6000 }, scene); water.position.y = .05;
    const wm = new B.StandardMaterial('lwaterM', scene); wm.diffuseColor = new C3(.08, .3, .36); wm.specularColor = new C3(.6, .55, .45); wm.specularPower = 120; wm.alpha = .92;
    water.material = wm; water.isPickable = false; }
  const windTo = new V3(-.5, 0, .86).normalize(); // an onshore breeze

  /* ---------- the land ---------- */
  const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const ground = B.MeshBuilder.CreateGround('lground', { width: 1700, height: 1300, subdivisions: 260, updatable: true }, scene);
  { const p = ground.getVerticesData(B.VertexBuffer.PositionKind), col = new Float32Array(p.length / 3 * 4);
    const SAND = [.84, .78, .64], WET = [.58, .52, .42], DUNE = [.74, .7, .54], GRASS = [.36, .43, .22], DRY = [.56, .53, .34], SCRUB = [.27, .34, .18];
    for (let i = 0; i < p.length; i += 3) { const x = p[i], z = p[i + 2] + 300; p[i + 2] = z; const y = hAt(x, z); p[i + 1] = y;
      const d = z - shore(x), n = vn(x * .05, z * .05), n2 = vn(x * .21 + 7, z * .21);
      let c = d < 4 ? mix(WET, SAND, smooth(-2, 4, d)) : SAND;
      c = mix(c, DUNE, smooth(40, 70, d)); c = mix(c, mix(GRASS, DRY, n * n), smooth(55, 120, d) * (.45 + .55 * vn(x * .02 + 9, z * .02)));
      c = mix(c, GRASS, smooth(120, 220, d) * .6);
      for (const cv of COVER) { const r = Math.hypot(x - cv.x, z - cv.z) / cv.r; if (r < 1.15) c = mix(c, cv.kind === 'rocks' ? [.5, .48, .42] : SCRUB, (1 - smooth(.75, 1.15, r)) * .8); }
      const b = .9 + .2 * n2; const k = i / 3 * 4; col[k] = c[0] * b; col[k + 1] = c[1] * b; col[k + 2] = c[2] * b; col[k + 3] = 1; }
    ground.updateVerticesData(B.VertexBuffer.PositionKind, p); ground.setVerticesData(B.VertexBuffer.ColorKind, col);
    const nm = []; B.VertexData.ComputeNormals(p, ground.getIndices(), nm); ground.updateVerticesData(B.VertexBuffer.NormalKind, nm);
    ground.refreshBoundingInfo(); }
  const grain = new B.DynamicTexture('lgrain', { width: 256, height: 256 }, scene, true);
  { const g = grain.getContext(), im = g.createImageData(256, 256); for (let i = 0; i < im.data.length; i += 4) { const v = 200 + Math.random() * 55; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0); grain.update(); grain.wrapU = grain.wrapV = B.Texture.WRAP_ADDRESSMODE; grain.uScale = 1700 / 5; grain.vScale = 1300 / 5; }
  const gm = new B.StandardMaterial('lgroundM', scene); gm.diffuseTexture = grain; gm.specularColor = new C3(.03, .03, .03); ground.material = gm;
  ground.receiveShadows = true; ground.isPickable = false;

  /* ---------- scrub, rocks and palms (thin instances) ---------- */
  function instances(mesh, list, colors) { const m = new Float32Array(list.length * 16), c = colors ? new Float32Array(list.length * 4) : null;
    list.forEach((M, i) => { M.copyToArray(m, i * 16); if (c) c.set(colors[i], i * 4); });
    mesh.thinInstanceSetBuffer('matrix', m, 16, true); if (c) mesh.thinInstanceSetBuffer('color', c, 4, true); mesh.isPickable = false; return mesh; }
  const bush = B.MeshBuilder.CreateIcoSphere('lbush', { radius: 1, subdivisions: 1, flat: true }, scene);
  const bm = new B.StandardMaterial('lbushM', scene); bm.specularColor = new C3(0, 0, 0); bush.material = bm;
  const rock = B.MeshBuilder.CreateIcoSphere('lrock', { radius: 1, subdivisions: 1, flat: true }, scene);
  const rm = new B.StandardMaterial('lrockM', scene); rm.diffuseColor = new C3(.55, .52, .46); rm.specularColor = new C3(.05, .05, .05); rock.material = rm;
  { const bl = [], bc = [], rl = []; let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const cv of COVER) { const n = Math.round(cv.r * cv.r * (cv.kind === 'rocks' ? .09 : .22));
      for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * cv.r, x = cv.x + Math.cos(a) * d, z = cv.z + Math.sin(a) * d, y = hAt(x, z);
        if (cv.kind === 'rocks') { const s = .6 + r() * 1.6; rl.push(B.Matrix.Compose(new V3(s * (1 + r()), s * (.5 + r() * .5), s * (1 + r())), B.Quaternion.FromEulerAngles(0, r() * 6, 0), new V3(x, y - .2 * s, z))); }
        else { const s = .7 + r() * 1.1; bl.push(B.Matrix.Compose(new V3(s * (1 + r() * .6), s * (.6 + r() * .5), s * (1 + r() * .6)), B.Quaternion.FromEulerAngles(0, r() * 6, 0), new V3(x, y + .2 * s, z)));
          const g = .75 + r() * .5; bc.push([.22 * g, .32 * g, .14 * g, 1]); } } }
    // a few lone bushes on the dunes (no cover worth the name)
    for (let i = 0; i < 160; i++) { const x = -360 + r() * 720, z = shore(x) + 55 + r() * 260, y = hAt(x, z), s = .4 + r() * .6;
      bl.push(B.Matrix.Compose(new V3(s, s * .6, s), B.Quaternion.Identity(), new V3(x, y + .1, z))); const g = .8 + r() * .4; bc.push([.3 * g, .36 * g, .17 * g, 1]); }
    instances(bush, bl, bc); instances(rock, rl); }
  // palms: a leaning trunk and a crown of drooping fronds, along the back of the beach and in the hollows behind
  const palm = (() => { const parts = [];
    const trunk = B.MeshBuilder.CreateCylinder('pt', { height: 9, diameterTop: .28, diameterBottom: .5, tessellation: 7 }, scene); trunk.position.y = 4.5;
    trunk.setVerticesData(B.VertexBuffer.ColorKind, new Float32Array(trunk.getTotalVertices() * 4).map((_, i) => [.45, .37, .27, 1][i % 4])); parts.push(trunk);
    for (let i = 0; i < 8; i++) { const f = B.MeshBuilder.CreateBox('pf', { width: .9, height: .06, depth: 4.2 }, scene);
      f.setPivotPoint(new V3(0, 0, -2.1)); f.position.set(0, 9, 2.1); f.rotation.set(.45 + (i % 2) * .25, i / 8 * 6.283, 0);
      f.bakeCurrentTransformIntoVertices(); f.setVerticesData(B.VertexBuffer.ColorKind, new Float32Array(f.getTotalVertices() * 4).map((_, k) => [.26, .38, .16, 1][k % 4])); parts.push(f); }
    const m = B.Mesh.MergeMeshes(parts, true, true); m.name = 'lpalm'; const mt = new B.StandardMaterial('lpalmM', scene); mt.specularColor = new C3(0, 0, 0); m.material = mt; return m; })();
  { const pl = []; let seed = 11; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 70; i++) { const x = -420 + r() * 840, d = 38 + r() * (i < 40 ? 30 : 380), z = shore(x) + d;
      if (COVER.some(c => Math.hypot(x - c.x, z - c.z) < c.r + 6) || (Math.abs(x) < 160 && d > 60 && d < 330 && i >= 40)) continue;
      const s = .8 + r() * .45; pl.push(B.Matrix.Compose(new V3(s, s, s), B.Quaternion.FromEulerAngles((r() - .5) * .35, r() * 6, (r() - .5) * .35), new V3(x, hAt(x, z) - .2, z))); }
    instances(palm, pl); }
  // the boats that brought the landing party, drawn up on the sand
  const boat = (() => { const hull = B.MeshBuilder.CreateBox('bh', { width: 1.9, height: .7, depth: 6.4 }, scene); hull.position.y = .35;
    const p = hull.getVerticesData(B.VertexBuffer.PositionKind); for (let i = 0; i < p.length; i += 3) { const k = 1 - Math.pow(Math.abs(p[i + 2]) / 3.2, 3) * .8; p[i] *= p[i + 1] < 0 ? k * .6 : k; } hull.updateVerticesData(B.VertexBuffer.PositionKind, p);
    hull.convertToFlatShadedMesh(); hull.setVerticesData(B.VertexBuffer.ColorKind, new Float32Array(hull.getTotalVertices() * 4).map((_, k) => [.36, .25, .16, 1][k % 4]));
    const m = hull; m.name = 'lboat'; const mt = new B.StandardMaterial('lboatM', scene); mt.specularColor = new C3(.05, .05, .05); m.material = mt; return m; })();

  /* ---------- the men ---------- */
  // two meshes sharing one matrix per man: the coat (tinted per man) and the rest (face, hat, breeches, musket)
  const paint = (m, c) => m.setVerticesData(B.VertexBuffer.ColorKind, new Float32Array(m.getTotalVertices() * 4).map((_, i) => [...c, 1][i % 4]));
  function part(kind, o, c) { const m = B.MeshBuilder['Create' + kind]('mp', o, scene); if (c) paint(m, c); return m; }
  const coat = (() => { const t = part('Box', { width: .46, height: .64, depth: .27 }); t.position.y = 1.16;
    const a1 = part('Box', { width: .12, height: .56, depth: .14 }); a1.position.set(.3, 1.12, .04); const a2 = a1.clone(); a2.position.x = -.3;
    const m = B.Mesh.MergeMeshes([t, a1, a2], true); m.name = 'lcoat'; return m; })();
  const kit = (() => {
    const legs = part('Box', { width: .34, height: .86, depth: .22 }, [.22, .2, .17]); legs.position.y = .43;
    const head = part('Sphere', { diameter: .25, segments: 5 }, [.78, .58, .44]); head.position.y = 1.61;
    const brim = part('Cylinder', { diameter: .46, height: .04, tessellation: 3 }, [.1, .09, .08]); brim.position.y = 1.72; brim.rotation.y = Math.PI / 6; // a tricorne, after a fashion
    const crown = part('Cylinder', { diameter: .24, height: .13, tessellation: 8 }, [.1, .09, .08]); crown.position.y = 1.79;
    const gun = part('Box', { width: .05, height: 1.55, depth: .05 }, [.3, .2, .12]); gun.position.set(.24, 1.05, .1); gun.rotation.x = -.12;
    const m = B.Mesh.MergeMeshes([legs, head, brim, crown, gun], true); m.name = 'lkit'; return m; })();
  for (const m of [coat, kit]) { const mt = new B.StandardMaterial(m.name + 'M', scene); mt.specularColor = new C3(.04, .04, .04); m.material = mt; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; }
  const MAX = 600, MBUF = new Float32Array(MAX * 16), CBUF = new Float32Array(MAX * 4);
  coat.thinInstanceSetBuffer('matrix', MBUF, 16, false); kit.thinInstanceSetBuffer('matrix', MBUF, 16, false); coat.thinInstanceSetBuffer('color', CBUF, 4, false);
  coat.thinInstanceCount = kit.thinInstanceCount = 0;
  // coats: the landing party in whatever they shipped in, the Spanish regulars in grey-white, the militia in country homespun
  const PAL = {
    sailors: [[.9, .87, .78], [.32, .38, .52], [.62, .2, .16], [.5, .4, .3], [.78, .74, .62], [.25, .3, .4]],
    bucc: [[.48, .3, .2], [.42, .26, .18], [.55, .38, .26]], boarders: [[.7, .16, .13], [.85, .82, .72], [.2, .22, .3]],
    regulars: [[.9, .88, .82], [.86, .85, .8]], militia: [[.6, .5, .36], [.78, .72, .58], [.45, .4, .3]] };

  /* ---------- company colours ---------- */
  function flagTex(team) { const t = new B.DynamicTexture('lflag' + team, { width: 128, height: 88 }, scene, true), g = t.getContext();
    if (team === 0) { g.fillStyle = '#121214'; g.fillRect(0, 0, 128, 88); g.fillStyle = '#efe9da'; g.beginPath(); g.arc(64, 36, 15, 0, 7); g.fill(); g.fillRect(56, 45, 16, 9);
      g.strokeStyle = '#efe9da'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(42, 60); g.lineTo(86, 78); g.moveTo(86, 60); g.lineTo(42, 78); g.stroke();
      g.fillStyle = '#121214'; g.beginPath(); g.arc(58, 35, 4, 0, 7); g.arc(70, 35, 4, 0, 7); g.fill(); }
    else { g.fillStyle = '#f1ede2'; g.fillRect(0, 0, 128, 88); g.strokeStyle = '#b3242c'; g.lineWidth = 10; g.lineCap = 'round';
      g.beginPath(); g.moveTo(16, 10); g.lineTo(112, 78); g.moveTo(112, 10); g.lineTo(16, 78); g.stroke(); }
    t.update(); return t; }
  const flagMats = [0, 1].map(team => { const m = new B.StandardMaterial('lflagM' + team, scene); m.diffuseTexture = flagTex(team); m.backFaceCulling = false; m.specularColor = new C3(0, 0, 0); m.emissiveColor = new C3(.15, .15, .15); return m; });
  const poleMat = new B.StandardMaterial('lpoleM', scene); poleMat.diffuseColor = new C3(.35, .26, .16); poleMat.specularColor = new C3(0, 0, 0);

  /* ---------- selection and order marks: small discs on the ground under each man ---------- */
  function discs(name, color, alpha, r = .42) { const d = B.MeshBuilder.CreateDisc(name, { radius: r, tessellation: 12 }, scene); d.rotation.x = Math.PI / 2; d.bakeCurrentTransformIntoVertices();
    const m = new B.StandardMaterial(name + 'M', scene); m.disableLighting = true; m.emissiveColor = color; m.alpha = alpha; m.zOffset = -4; d.material = m; d.isPickable = false; d.alwaysSelectAsActiveMesh = true;
    const buf = new Float32Array(MAX * 16); d.thinInstanceSetBuffer('matrix', buf, 16, false); d.thinInstanceCount = 0; d.applyFog = false; return { d, buf, n: 0 }; }
  const SEL = discs('lsel', new C3(.95, .76, .32), .7), HOV = discs('lhov', new C3(1, 1, 1), .45), FOE = discs('lfoe', new C3(1, .38, .28), .55), GHOST = discs('lghost', new C3(1, .95, .8), .5, .3);
  const _m = new B.Matrix(), _q = new B.Quaternion(), _s = new V3(1, 1, 1), _p = new V3();
  function put(D, x, z, lift = .06) { if (D.n >= MAX) return; _p.set(x, hAt(x, z) + lift, z); B.Matrix.TranslationToRef(_p.x, _p.y, _p.z, _m); _m.copyToArray(D.buf, D.n++ * 16); }
  function flush(D) { D.d.thinInstanceCount = D.n; D.d.thinInstanceBufferUpdated('matrix'); D.n = 0; }

  /* ---------- musket smoke and flashes ---------- */
  const smokeTex = new B.Texture('./textures/smoke.png', scene, false, true); smokeTex.hasAlpha = true;
  const queue = [];
  function smokeSys() { const ps = new B.ParticleSystem('lsmoke', 6000, scene); ps.particleTexture = smokeTex;
    Object.assign(ps, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 8, endSpriteCellID: 15, spriteCellChangeSpeed: 0, spriteRandomStartCell: true,
      updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD, minLifeTime: 7, maxLifeTime: 14, minSize: .6, maxSize: 1.1, emitRate: 0, minEmitPower: 1, maxEmitPower: 1,
      minAngularSpeed: -.2, maxAngularSpeed: .2, gravity: new V3(0, .05, 0) });
    ps.addSizeGradient(0, .5); ps.addSizeGradient(.08, 2.4); ps.addSizeGradient(.4, 5.5); ps.addSizeGradient(1, 9);
    ps.addColorGradient(0, new B.Color4(1, 1, 1, .75)); ps.addColorGradient(.15, new B.Color4(.97, .96, .94, .38)); ps.addColorGradient(.6, new B.Color4(.95, .95, .95, .12)); ps.addColorGradient(1, new B.Color4(.95, .95, .95, 0));
    ps.addLimitVelocityGradient(0, 8); ps.addLimitVelocityGradient(.15, 1); ps.addLimitVelocityGradient(1, .6); ps.limitVelocityDamping = .9;
    ps.emitter = V3.Zero(); ps.startPositionFunction = (wm, pos, p) => { const q = queue.shift() || { x: 0, y: -50, z: 0, dx: 0, dz: 0 }; pos.set(q.x + rnd(.3), q.y + rnd(.2), q.z + rnd(.3)); p._q = q; };
    ps.startDirectionFunction = (wm, dir, p) => { const q = p._q || { dx: 0, dz: 1 }; dir.set(q.dx * (3 + Math.random() * 4) + windTo.x * .8 + rnd(.6), .3 + Math.random() * .5, q.dz * (3 + Math.random() * 4) + windTo.z * .8 + rnd(.6)); };
    ps.start(); return ps; }
  const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
  const smoke = smokeSys();
  const flash = (() => { const ps = new B.ParticleSystem('lflash', 800, scene); ps.particleTexture = smokeTex;
    Object.assign(ps, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 0, endSpriteCellID: 3, spriteRandomStartCell: true, spriteCellChangeSpeed: 0,
      updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_ADD, minLifeTime: .06, maxLifeTime: .12, minSize: .5, maxSize: .9, emitRate: 0, color1: new B.Color4(1, .75, .35, 1), color2: new B.Color4(1, .6, .25, 1), colorDead: new B.Color4(1, .4, .1, 0), minEmitPower: 0, maxEmitPower: 0 });
    ps.emitter = V3.Zero(); const fq = []; ps.fq = fq; ps.startPositionFunction = (wm, pos) => { const q = fq.shift() || { x: 0, y: -50, z: 0 }; pos.set(q.x, q.y, q.z); }; ps.start(); return ps; })();
  function musketSound(x, z, n) { if (!actx || !soundOn || !noise) return;
    const d = V3.Distance(new V3(x, hAt(x, z), z), cam.position), at = actx.currentTime + d / 343, vol = Math.min(1, .25 + n * .04) * Math.min(1, 90 / (d + 60));
    const src = actx.createBufferSource(); src.buffer = noise; const f = actx.createBiquadFilter(), g = actx.createGain();
    f.type = 'bandpass'; f.frequency.value = 700 + Math.random() * 400; f.Q.value = .6; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + .01); g.gain.exponentialRampToValueAtTime(.001, at + .5 + n * .03);
    src.connect(f); f.connect(g); g.connect(actx.destination); src.start(at, Math.random()); src.stop(at + 1.2); }

  /* ---------- shadows ---------- */
  const sg = new B.CascadedShadowGenerator(1024, sun);
  Object.assign(sg, { numCascades: 3, lambda: .8, shadowMaxZ: 450, stabilizeCascades: true, usePercentageCloserFiltering: true, filteringQuality: B.ShadowGenerator.QUALITY_LOW, bias: .006, normalBias: .03, darkness: .35 });
  for (const m of [coat, kit, palm, bush, boat]) sg.addShadowCaster(m, false);

  /* ---------- per battle ---------- */
  let flags = [], boats = [];
  /** Build the per-battle pieces: coat colours, flags, boats. */
  function build() {
    for (const f of flags) f.dispose(); flags = []; for (const b of boats) b.dispose(); boats = [];
    let k = 0; for (const u of W.units) for (const m of u.men) { const pal = PAL[u.type], c = pal[(m.i * 7 + u.id * 3) % pal.length], j = .9 + Math.random() * .2;
      CBUF.set([c[0] * j, c[1] * j, c[2] * j, 1], k * 4); m.k = k++; m.phase = Math.random() * 6; }
    coat.thinInstanceCount = kit.thinInstanceCount = k; coat.thinInstanceBufferUpdated('color');
    for (const u of W.units) { const pole = B.MeshBuilder.CreateCylinder('lpole', { height: 3.6, diameter: .07, tessellation: 5 }, scene); pole.material = poleMat;
      const cloth = B.MeshBuilder.CreatePlane('lcloth', { width: 1.1, height: .75 }, scene); cloth.material = flagMats[u.team]; cloth.parent = pole; cloth.position.set(.58, 1.35, 0);
      pole.isPickable = cloth.isPickable = false; sg.addShadowCaster(cloth); pole.u = u; pole.cloth = cloth; flags.push(pole); }
    for (const u of W.units) if (u.team === 0) { const x = u.cx + rnd(4), z = shore(x) + 1.5;
      const b = boat.createInstance('lb'); b.position.set(x, hAt(x, z) - .1, z); b.rotation.y = rnd(.4); boats.push(b); }
    boat.setEnabled(true); boat.position.y = -100; queue.length = 0; flash.fq.length = 0;
  }

  /* ---------- each frame ---------- */
  let t = 0;
  function sync(dt) {
    t += dt;
    // the men
    for (const u of W.units) { const melee = u.melee.size > 0, rout = u.state === 'rout';
      for (const m of u.men) { const k = m.k; if (k == null) continue;
        if (m.gone) { B.Matrix.ScalingToRef(0, 0, 0, _m); _m.copyToArray(MBUF, k * 16); continue; }
        let yaw = m.yaw, pitch = 0, y = hAt(m.x, m.z);
        if (!m.alive) { const f = Math.min(1, (W.t - m.deadT) / .55); pitch = f * f * Math.PI / 2 * m.fallDir; y += f * .12; }
        else { m.phase += dt * m.v * 3.2; y += Math.abs(Math.sin(m.phase)) * Math.min(.07, m.v * .025);
          pitch = Math.min(.25, m.v * .05) * (rout ? 2 : 1); if (melee) yaw += Math.sin(t * 7 + m.i) * .35; }
        B.Quaternion.RotationYawPitchRollToRef(yaw, pitch, 0, _q); _p.set(m.x, y, m.z); B.Matrix.ComposeToRef(_s, _q, _p, _m); _m.copyToArray(MBUF, k * 16); } }
    coat.thinInstanceBufferUpdated('matrix'); kit.thinInstanceBufferUpdated('matrix');
    // colours ride in the middle of the company; struck when it breaks
    for (const f of flags) { const u = f.u, show = live(u) && u.state !== 'rout' && u.n > 0; f.setEnabled(show); if (!show) continue;
      const x = u.cx - Math.sin(u.face) * 1, z = u.cz - Math.cos(u.face) * 1; f.position.set(x, hAt(x, z) + 1.8, z);
      f.rotation.y = Math.atan2(windTo.x, windTo.z) - Math.PI / 2 + Math.sin(t * 2.3 + u.id) * .25; f.cloth.rotation.y = Math.sin(t * 5 + u.id) * .15; }
    // events: smoke, flashes, sound
    for (const e of W.events) {
      if (e.kind === 'shot') { const m = e.m, fx = Math.sin(m.yaw), fz = Math.cos(m.yaw), y = hAt(m.x, m.z) + 1.45;
        flash.fq.push({ x: m.x + fx * .9, y, z: m.z + fz * .9 }); flash.manualEmitCount = (flash.manualEmitCount > 0 ? flash.manualEmitCount : 0) + 1;
        if (Math.random() < .6) { queue.push({ x: m.x + fx * .9, y, z: m.z + fz * .9, dx: fx, dz: fz }, { x: m.x + fx * 1.2, y, z: m.z + fz * 1.2, dx: fx, dz: fz });
          smoke.manualEmitCount = (smoke.manualEmitCount > 0 ? smoke.manualEmitCount : 0) + 2; } }
      if (e.kind === 'volley') musketSound(e.u.cx, e.u.cz, e.n);
    }
    if (ocean) { ocean.setWind(1, windTo); ocean.update(t, cam); }
  }

  /* ---------- marks: selection, hover, the order being drawn ---------- */
  function marks(sel, hover, ghost) {
    for (const u of sel) if (live(u)) for (const m of u.men) if (m.alive) put(SEL, m.x, m.z);
    if (hover && live(hover)) for (const m of hover.men) if (m.alive) put(hover.team ? FOE : HOV, m.x, m.z, .05);
    if (ghost) for (const g of ghost) put(GHOST, g.x, g.z, .07);
    flush(SEL); flush(HOV); flush(FOE); flush(GHOST);
  }

  /* ---------- picking and projection ---------- */
  /** The point on the ground under a screen position (CSS pixels), by marching the ray over the height field. */
  function groundAt(px, py) {
    const r = scene.createPickingRay(px * engine.getRenderWidth() / engine.getRenderingCanvas().clientWidth, py * engine.getRenderHeight() / engine.getRenderingCanvas().clientHeight, B.Matrix.Identity(), cam);
    let lo = 0, hi = 0, s = 2; const o = r.origin, d = r.direction;
    for (let k = 0; k < 400; k++, s *= 1.04) { hi = lo + s; const x = o.x + d.x * hi, z = o.z + d.z * hi; if (o.y + d.y * hi < Math.max(hAt(x, z), 0)) break; lo = hi; if (hi > 3000) return null; }
    for (let k = 0; k < 20; k++) { const mid = (lo + hi) / 2, x = o.x + d.x * mid, z = o.z + d.z * mid; if (o.y + d.y * mid < Math.max(hAt(x, z), 0)) hi = mid; else lo = mid; }
    return { x: o.x + d.x * hi, z: o.z + d.z * hi };
  }
  const _o = new V3(), _sp = new V3();
  /** Screen position (CSS pixels) of a world point, or null when behind the camera. */
  function toScreen(x, y, z) {
    const w = engine.getRenderWidth(), h = engine.getRenderHeight(), c = engine.getRenderingCanvas();
    _o.set(x, y, z); B.Vector3.ProjectToRef(_o, B.Matrix.IdentityReadOnly, scene.getTransformMatrix(), cam.viewport.toGlobal(w, h), _sp);
    if (_sp.z < 0 || _sp.z > 1) return null; return { x: _sp.x * c.clientWidth / w, y: _sp.y * c.clientHeight / h, d: V3.Distance(_o, cam.position) };
  }

  return { scene, cam, sunDir, ocean, build, sync, marks, groundAt, toScreen };
}
