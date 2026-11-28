// @ts-nocheck
// Brethren of the Coast: naval battle prototype. Main game wiring: scene, ships, AI, boarding, input and HUD.
// Pure simulation pieces live in ./sim, rendering helpers in ./render.
import './errors';
import * as BABYLON from '@babylonjs/core';
import { registerShaders } from './render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from './sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from './sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from './sim/ballistics';

const $ = id => document.getElementById(id);
const load = $('load');
const B = BABYLON, V3 = B.Vector3, C3 = B.Color3, D2R = Math.PI / 180;
const canvas = $('c');
let engine;
try { engine = new B.Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true, antialias: true }, false); }
catch (e) { load.textContent = 'This browser cannot run WebGL, which the demo needs.'; throw e; }
const scene = new B.Scene(engine);
scene.clearColor = new B.Color4(.85, .8, .7, 1);
scene.fogMode = B.Scene.FOGMODE_EXP2; scene.fogDensity = .0007; scene.fogColor = new C3(.86, .8, .7);

/* ================= world: sun, wind, waves ================= */
const SUN_AZ = 228 * D2R, SUN_EL = 17 * D2R;
const sunDir = new V3(Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), Math.cos(SUN_AZ) * Math.cos(SUN_EL));
const WINDS = [{ name: 'Light', q: .5, f: .62, ms: 3.5, sub: 'Light airs from the east-north-east' },
               { name: 'Trade', q: .8, f: 1, ms: 7, sub: 'Trade wind from the east-north-east' },
               { name: 'Fresh', q: 1.12, f: 1.12, ms: 10, sub: 'Fresh trade wind, white horses about' }];
let windIdx = 1, waveScale = .8, wf = 65 * D2R;
let WIND_FROM = 65 * D2R; // set at random for each battle
registerShaders(B);
const sky = B.MeshBuilder.CreateSphere('sky', { diameter: 5000, segments: 24, sideOrientation: B.Mesh.BACKSIDE }, scene);
sky.infiniteDistance = true;
const skyMat = new B.ShaderMaterial('skyM', scene, { vertex: 'sky', fragment: 'sky' }, { attributes: ['position'], uniforms: ['worldViewProjection', 'sunDir', 'time'] });
skyMat.backFaceCulling = false; skyMat.disableDepthWrite = true; sky.material = skyMat; sky.applyFog = false;
const SEA = 2600, CELLS = 440;
const sea = B.MeshBuilder.CreateGround('sea', { width: SEA, height: SEA, subdivisions: CELLS }, scene);
const seaMat = new B.ShaderMaterial('seaM', scene, { vertex: 'sea', fragment: 'sea' },
  { attributes: ['position'], uniforms: ['world', 'viewProjection', 'time', 'waves', 'camPos', 'sunDir', 'rough'] });
seaMat.backFaceCulling = false; sea.material = seaMat; sea.alwaysSelectAsActiveMesh = true;

/* ================= light, camera, post ================= */
const hemi = new B.HemisphericLight('hemi', new V3(0, 1, 0), scene);
hemi.intensity = .55; hemi.diffuse = new C3(.75, .85, 1); hemi.groundColor = new C3(.12, .2, .24);
const sun = new B.DirectionalLight('sun', sunDir.scale(-1), scene); sun.intensity = 2.1; sun.diffuse = new C3(1, .86, .66);
const camTarget = new B.TransformNode('camT', scene);
const cam = new B.ArcRotateCamera('cam', 0, 1.4, 260, camTarget.position, scene);
cam.lowerRadiusLimit = 18; cam.upperRadiusLimit = 900; cam.lowerBetaLimit = .3; cam.upperBetaLimit = 1.52;
cam.wheelDeltaPercentage = .01; cam.minZ = .5; cam.maxZ = 7000; cam.fov = .9;
cam.attachControl(canvas, true); cam.lockedTarget = camTarget;
// gunner's eye: a camera standing on our own deck
const gunCam = new B.UniversalCamera('gunCam', new V3(0, 5, 0), scene);
gunCam.minZ = .15; gunCam.maxZ = 7000; gunCam.fov = 1.05; gunCam.inputs.clear();
let lookYaw = 0, lookPitch = 0, gunDir = null;
const pipe = new B.DefaultRenderingPipeline('pp', true, scene, [cam, gunCam]);
pipe.samples = 4; pipe.fxaaEnabled = false; pipe.bloomEnabled = true; pipe.bloomThreshold = .9; pipe.bloomWeight = .22; pipe.bloomKernel = 32; pipe.bloomScale = .5;
pipe.imageProcessing.toneMappingEnabled = true; pipe.imageProcessing.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES;
pipe.imageProcessing.exposure = 1.08; pipe.imageProcessing.contrast = 1.12;
pipe.imageProcessing.vignetteEnabled = true; pipe.imageProcessing.vignetteWeight = 1.6; pipe.imageProcessing.vignetteColor = new B.Color4(.05, .08, .12, 0);

/* ================= materials ================= */
function dynTex(name, w, h, draw) { const t = new B.DynamicTexture(name, { width: w, height: h }, scene, true); draw(t.getContext(), w, h); t.update(); return t; }
function mat(name, r, g, b, spec = .04, two = false) { const m = new B.StandardMaterial(name, scene);
  m.diffuseColor = new C3(r, g, b); m.specularColor = new C3(spec, spec, spec);
  if (two) { m.backFaceCulling = false; m.twoSidedLighting = true; } return m; }
const deckMat = mat('deck', 1, 1, 1, .04, true);
deckMat.diffuseTexture = dynTex('deckT', 256, 256, (g, w, h) => { g.fillStyle = '#8a6a45'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#7d5f3d' : '#94734c'; g.fillRect(i * 16, 0, 15, h); g.fillStyle = '#3b2a1a'; g.fillRect(i * 16 + 15, 0, 1, h); } });
function canvasMat(name, base) { const m = mat(name, 1, 1, 1, .05, true);
  const paint = (g, w, h) => { g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h); g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(120,96,60,.28)'; g.fillRect(i * 29 + 10, 0, 2, h); }
    g.fillStyle = 'rgba(120,96,60,.35)'; g.fillRect(0, 0, 5, h); g.fillRect(w - 5, 0, 5, h); };
  const tx = dynTex(name + 'T', 256, 256, paint); tx.hasAlpha = true; m.diffuseTexture = tx;
  m.redraw = () => { paint(tx.getContext(), 256, 256); tx.update(); };
  m.hole = (big) => { const g = tx.getContext(), x = 20 + Math.random() * 216, y = 20 + Math.random() * 216, r = (big ? 9 : 4) + Math.random() * (big ? 9 : 5);
    g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgba(70,50,30,.55)'; g.beginPath(); g.arc(x, y, r * 1.5, 0, 7); g.fill();
    g.globalCompositeOperation = 'destination-out'; g.beginPath();
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, rr = r * (.7 + Math.random() * .6); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    g.fill(); g.globalCompositeOperation = 'source-over'; tx.update(); };
  m.emissiveColor = new C3(.16, .13, .09); return m; }
const sparMat = mat('spar', .36, .25, .14), blackMat = mat('black', .06, .06, .07, .25);
const jollyTex = dynTex('jolly', 128, 96, (g, w, h) => { g.fillStyle = '#0c0c0e'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#efe9da'; g.lineWidth = 7; g.lineCap = 'round';
  g.beginPath(); g.moveTo(40, 64); g.lineTo(88, 84); g.moveTo(88, 64); g.lineTo(40, 84); g.stroke();
  g.fillStyle = '#efe9da'; g.beginPath(); g.arc(64, 40, 18, 0, Math.PI * 2); g.fill(); g.fillRect(55, 50, 18, 12);
  g.fillStyle = '#0c0c0e'; g.beginPath(); g.arc(57, 39, 5, 0, 7); g.arc(71, 39, 5, 0, 7); g.fill(); });
const burgundyTex = dynTex('burg', 128, 96, (g, w, h) => { g.fillStyle = '#f1ede2'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#b3242c'; g.lineWidth = 11; g.lineCap = 'round';
  g.beginPath(); g.moveTo(18, 12); g.lineTo(110, 84); g.moveTo(110, 12); g.lineTo(18, 84); g.stroke();
  g.fillStyle = '#b3242c'; for (const [x, y] of [[40, 29], [86, 29], [40, 67], [86, 67]]) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); } });

/* ================= shared hull geometry (bow points +z, waterline y=0) ================= */
const ST = 28, Z0 = -8, Z1 = 9.4, BEAM = 3.05;
const halfW = s => s > 0 ? BEAM * (1 - Math.pow(s, 2.1)) : BEAM * (1 - .3 * s * s);
const topY = s => 1.75 + .5 * s * s + .35 * Math.pow(Math.max(s, 0), 3);
const keel = s => 1.5 - .6 * s;
const sAt = z => ((z - Z0) / (Z1 - Z0)) * 2 - 1;
const SEC = [[-1, 'top'], [-.99, .35], [-.93, -.3], [-.8, -.6], [-.55, -.86], [-.28, -.97], [0, -1], [.28, -.97], [.55, -.86], [.8, -.6], [.93, -.3], [.99, .35], [1, 'top']];
const MAST_Z = 3.6, GUN_Z = [3.0, .4, -2.2, -4.8]; // bow to stern
const HULL_BOX = [new V3(-3.2, -1.9, -8.3), new V3(3.2, 2.7, 9.6)];
const CREW_BOX = [new V3(-3, 1.6, -8), new V3(3, 3.8, 8.6)];
const RIG_BOX = [new V3(-7.5, 3.2, -15.5), new V3(7.5, 26, 17.5)];

function makeSail(name, parent, m, N = 12, flag = false) {
  const grid = (p00, p10, p01, p11, bill, amt, flut, t) => { const pa = [];
    const cell = (u, v) => { const a = V3.Lerp(p00, p01, v), b = V3.Lerp(p10, p11, v), p = V3.Lerp(a, b, u);
      const bulge = Math.sin(Math.PI * u) * Math.pow(Math.sin(Math.PI * Math.min(v * 1.05, 1)), .7) * (1 - .25 * v);
      const fl = flut * Math.sin(t * 13 + u * 9 + v * 4) * (flag ? u : Math.sin(Math.PI * u)) * .5;
      return p.add(bill.scale(amt * bulge + fl)); };
    if (flag) for (let j = 0; j <= N; j++) { const row = []; for (let i = 0; i <= N; i++) row.push(cell(i / N, j / N)); pa.push(row); }
    else for (let i = 0; i <= N; i++) { const row = []; for (let j = 0; j <= N; j++) row.push(cell(i / N, j / N)); pa.push(row); }
    return pa; };
  const z = V3.Zero(), mesh = B.MeshBuilder.CreateRibbon(name, { pathArray: grid(z, new V3(0, 0, -1), new V3(0, 1, 0), new V3(0, 1, -1), z, 0, 0, 0), updatable: true }, scene);
  mesh.material = m; mesh.parent = parent;
  return { mesh, set(p00, p10, p01, p11, bill, amt, flut, t) { B.MeshBuilder.CreateRibbon(name, { pathArray: grid(p00, p10, p01, p11, bill, amt, flut, t), instance: mesh }); } };
}
function spar(name, a, b, d0, d1, parent) { const len = V3.Distance(a, b);
  const m = B.MeshBuilder.CreateCylinder(name, { height: len, diameterTop: d1, diameterBottom: d0, tessellation: 10 }, scene);
  m.position = V3.Center(a, b); const dir = b.subtract(a).normalize(), axis = V3.Cross(V3.Up(), dir);
  const ang = Math.acos(Math.max(-1, Math.min(1, V3.Dot(V3.Up(), dir))));
  if (axis.length() > 1e-5) m.rotationQuaternion = B.Quaternion.RotationAxis(axis.normalize(), ang);
  m.material = sparMat; m.parent = parent; return m; }

/* ================= particles ================= */
const dot = new B.DynamicTexture('dot', 64, scene, false);
{ const g = dot.getContext(), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.5, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); dot.hasAlpha = true; dot.update(); }
function stream(name, cap, emitter) { const ps = new B.ParticleSystem(name, cap, scene); ps.particleTexture = dot; ps.emitter = emitter;
  ps.blendMode = B.ParticleSystem.BLENDMODE_STANDARD; ps.color1 = new B.Color4(1, 1, 1, .32); ps.color2 = new B.Color4(.9, .95, 1, .2);
  ps.colorDead = new B.Color4(1, 1, 1, 0); ps.start(); return ps; }
// burst systems: positions and directions come from a queue, so one system serves every gun and every splash
function fx(name, cap, o) { const ps = new B.ParticleSystem(name, cap, scene); ps.particleTexture = dot; ps.emitter = V3.Zero();
  ps.emitRate = 0; ps.manualEmitCount = 0; ps.q = [];
  ps.startPositionFunction = (wm, pos, p) => { const it = ps.q.shift(); if (!it) { pos.set(0, -500, 0); return; } pos.copyFrom(it.p); p._qd = it.d; p.direction.copyFrom(it.d); };
  ps.startDirectionFunction = (wm, dir, p) => { if (p._qd) dir.copyFrom(p._qd); };
  Object.assign(ps, o); ps.start(); return ps; }
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
function burst(ps, pos, n, dirFn) { for (let i = 0; i < n; i++) ps.q.push({ p: pos.add(new V3(rnd(ps.jit || 0), rnd(ps.jit || 0) * .5, rnd(ps.jit || 0))), d: dirFn(i) });
  ps.manualEmitCount = Math.max(0, ps.manualEmitCount) + n; }
const smoke = fx('smoke', 3000, { minSize: 2, maxSize: 4, minLifeTime: 14, maxLifeTime: 24, jit: .6, blendMode: B.ParticleSystem.BLENDMODE_STANDARD });
smoke.addSizeGradient(0, 2); smoke.addSizeGradient(.1, 8); smoke.addSizeGradient(1, 22);
smoke.addColorGradient(0, new B.Color4(.95, .93, .9, .7)); smoke.addColorGradient(.3, new B.Color4(.86, .85, .83, .45)); smoke.addColorGradient(1, new B.Color4(.8, .8, .8, 0));
smoke.addLimitVelocityGradient(0, 14); smoke.addLimitVelocityGradient(.08, 6); smoke.limitVelocityDamping = .92;
const flash = fx('flash', 400, { minSize: 1.6, maxSize: 3, minLifeTime: .06, maxLifeTime: .14, blendMode: B.ParticleSystem.BLENDMODE_ADD,
  color1: new B.Color4(1, .8, .4, 1), color2: new B.Color4(1, .55, .2, 1), colorDead: new B.Color4(1, .3, 0, 0) });
const splash = fx('splash', 3000, { minSize: .5, maxSize: 1.4, minLifeTime: .9, maxLifeTime: 1.8, gravity: new V3(0, -9.8, 0), jit: .5,
  color1: new B.Color4(1, 1, 1, .8), color2: new B.Color4(.85, .93, .95, .6), colorDead: new B.Color4(1, 1, 1, 0) });
const splinter = fx('splinter', 1500, { minSize: .15, maxSize: .45, minLifeTime: .6, maxLifeTime: 1.3, gravity: new V3(0, -9.8, 0),
  color1: new B.Color4(.45, .3, .15, 1), color2: new B.Color4(.3, .2, .1, 1), colorDead: new B.Color4(.3, .2, .1, 0) });

/* ================= ships ================= */
function makeShip(o) {
  const root = new B.TransformNode(o.id, scene);
  const hullMat = mat(o.id + 'hull', 1, 1, 1, .08, true);
  const paths = [], cols = [], portTop = [], stbTop = [];
  for (let i = 0; i <= ST; i++) { const t = i / ST, z = Z0 + t * (Z1 - Z0), s = t * 2 - 1, w = halfW(s), ty = topY(s), d = keel(s), path = [];
    for (const [fx_, fy] of SEC) { const y = fy === 'top' ? ty : fy > 0 ? fy * ty : fy * d; path.push(new V3(fx_ * w, y, z));
      cols.push(y < -.08 ? new B.Color4(.8, .77, .68, 1) : y < .32 ? new B.Color4(.07, .06, .05, 1) : new B.Color4(...o.side, 1)); }
    paths.push(path); portTop.push(new V3(-w * .96, ty - .42, z)); stbTop.push(new V3(w * .96, ty - .42, z)); }
  const hull = B.MeshBuilder.CreateRibbon(o.id + 'h', { pathArray: paths, colors: cols }, scene); hull.material = hullMat; hull.parent = root;
  const st0 = paths[0], transom = B.MeshBuilder.CreateRibbon(o.id + 'tr', { pathArray: [st0, st0.map(p => new V3(0, p.y, p.z))] }, scene);
  transom.material = mat(o.id + 'trm', ...o.side, .04, true); transom.parent = root;
  const deck = B.MeshBuilder.CreateRibbon(o.id + 'dk', { pathArray: [portTop, stbTop] }, scene); deck.material = deckMat; deck.parent = root;
  const waleMat = mat(o.id + 'wale', ...o.wale, .1, true);
  const guns = [];
  for (const side of [-1, 1]) { const a = [], b = [];
    paths.forEach(p => { const w = Math.abs(p[0].x) * 1.012 + .03; a.push(new V3(side * w, p[0].y - .32, p[0].z)); b.push(new V3(side * w, p[0].y - .58, p[0].z)); });
    const wale = B.MeshBuilder.CreateRibbon(o.id + 'w', { pathArray: [a, b] }, scene); wale.material = waleMat; wale.parent = root;
    GUN_Z.forEach((z, gi) => { const s = sAt(z), m = B.MeshBuilder.CreateCylinder(o.id + 'g', { height: 1.6, diameterTop: .22, diameterBottom: .32, tessellation: 10 }, scene);
      m.rotation.z = Math.PI / 2; const bx = halfW(s) + .35; m.position.set(side * bx, topY(s) - .2, z); m.material = blackMat; m.parent = root;
      guns.push({ side, z, bx, mesh: m, muzzle: new V3(side * (bx + .85), topY(s) - .2, z) }); }); }
  spar(o.id + 'mast', new V3(0, .9, MAST_Z), new V3(0, 24.5, MAST_Z), .5, .22, root);
  spar(o.id + 'bs', new V3(0, 2.3, 7.6), new V3(0, 3.7, 17.5), .38, .18, root);
  const cabin = B.MeshBuilder.CreateBox(o.id + 'cab', { width: 3, height: .7, depth: 2.6 }, scene);
  cabin.position.set(0, 1.6, -4.6); cabin.material = mat(o.id + 'cabm', .3, .2, .12); cabin.parent = root;
  const mainPivot = new B.TransformNode(o.id + 'mp', scene); mainPivot.parent = root; mainPivot.position.set(0, 0, MAST_Z);
  const topPivot = new B.TransformNode(o.id + 'tp', scene); topPivot.parent = root; topPivot.position.set(0, 0, MAST_Z);
  spar(o.id + 'boom', new V3(0, 4.1, -.3), new V3(0, 4.1, -15.2), .34, .26, mainPivot);
  const gaff = spar(o.id + 'gaff', new V3(0, 14.6, -.3), new V3(0, 18.6, -10.2), .3, .2, mainPivot);
  spar(o.id + 'yard', new V3(-5.4, 21.4, .45), new V3(5.4, 21.4, .45), .22, .22, topPivot);
  const sm = canvasMat(o.id + 'cv', o.canvas);
  const fm = mat(o.id + 'flag', 1, 1, 1, 0, true); fm.diffuseTexture = o.flag;
  const RIG = [[[0, 23.8, MAST_Z], [0, 3.7, 17.4]], [[0, 18, MAST_Z], [0, 3.2, 13]], [[0, 20, MAST_Z], [-2.9, 1.9, 1.2]], [[0, 20, MAST_Z], [2.9, 1.9, 1.2]],
    [[0, 20, MAST_Z], [-2.9, 1.9, 2.4]], [[0, 20, MAST_Z], [2.9, 1.9, 2.4]], [[0, 23, MAST_Z], [-2.6, 2.3, -3]], [[0, 23, MAST_Z], [2.6, 2.3, -3]]];
  const rig = B.MeshBuilder.CreateLineSystem(o.id + 'rig', { lines: RIG.map(l => l.map(p => new V3(...p))) }, scene); rig.color = new C3(.08, .07, .06); rig.parent = root;
  const wakeEm = new V3(), bowEm = new V3();
  const wake = stream(o.id + 'wake', 2500, wakeEm);
  Object.assign(wake, { minSize: 1, maxSize: 2.4, minLifeTime: 2, maxLifeTime: 4.5, minEmitPower: .6, maxEmitPower: 1.6, gravity: V3.Zero() });
  wake.addSizeGradient(0, .5); wake.addSizeGradient(1, 4.5); wake.addColorGradient(0, new B.Color4(1, 1, 1, .3)); wake.addColorGradient(1, new B.Color4(1, 1, 1, 0));
  const spray = stream(o.id + 'spray', 1500, bowEm);
  Object.assign(spray, { minSize: .3, maxSize: 1.1, minLifeTime: .5, maxLifeTime: 1.2, minEmitPower: 2, maxEmitPower: 4.5, gravity: new V3(0, -9, 0) });
  const dmgEm = new V3(), dmg = stream(o.id + 'dmg', 1200, dmgEm);
  Object.assign(dmg, { minSize: 3, maxSize: 6, minLifeTime: 5, maxLifeTime: 9, minEmitPower: .8, maxEmitPower: 1.6, emitRate: 0,
    color1: new B.Color4(.13, .12, .11, .7), color2: new B.Color4(.2, .19, .18, .6), colorDead: new B.Color4(.35, .34, .33, 0) });
  dmg.addSizeGradient(0, 2); dmg.addSizeGradient(1, 11);
  const s = { o, root, guns, mainPivot, topPivot, gaff, wake, spray, wakeEm, bowEm, dmg, dmgEm, sm, holesM: [],
    main: makeSail(o.id + 'ms', mainPivot, sm), top: makeSail(o.id + 'ts', topPivot, sm), jib: makeSail(o.id + 'jb', root, sm),
    flag: makeSail(o.id + 'fl', root, fm, 6, true), pending: [], inv: B.Matrix.Identity(), vel: V3.Zero() };
  resetShip(s); return s;
}
function resetShip(s) { const o = s.o;
  Object.assign(s, { x: o.x, z: o.z, hdg: o.hdg * D2R, spd: 3.5, sail: 2, hoist: [1, 1, 1], heel: 0, pitch: 0, roll: 0, y: 0, rudder: 0, steer: 0, bill: [1, 1, 1],
    hull: 100, rig: 100, crew: o.crew, crew0: o.crew, holes: 0, flood: 0, struck: false, sinking: 0, gone: false, flagY: 0,
    load: [1, 1], loaded: ['round', 'round'], ammo: 'round', elev: 1, train: 0, want: o.hdg * D2R, think: 0, pending: [],
    steerF: 1, yardFall: 0, yardGone: false, armed: [null, null], tilt: [0, 0], tiltAvg: [0, 0], tiltRate: [0, 0], tiltInit: false, warnAt: 0 });
  s.topPivot.position.y = 0; s.topPivot.rotation.z = 0; s.sm.redraw();
  s.holesM.forEach(m => m.dispose()); s.holesM.length = 0;
  s.root.setEnabled(true); s.wake.start(); s.spray.start(); }

const P = makeShip({ id: 'p', x: 0, z: 0, hdg: 200, crew: 80, side: [.24, .15, .09], wale: [.62, .44, .16], canvas: '#efe5cd', flag: jollyTex });
const E = makeShip({ id: 'e', x: 600, z: 560, hdg: 228, crew: 64, fast: 1.06, side: [.42, .12, .08], wale: [.85, .7, .25], canvas: '#f6f1e4', flag: burgundyTex });
const SHIPS = [P, E];
/* ---- a fresh battle: random wind, random heading for us, the guarda costa sighted on a random bearing ---- */
const POINT_WORDS = { N: 'north', E: 'east', S: 'south', W: 'west' };
const pointName = rad => { const c = COMPASS[Math.round((((rad / D2R) % 360) + 360) % 360 / 22.5) % 16];
  return c.length === 3 ? `${POINT_WORDS[c[0]]}-${POINT_WORDS[c[1]]}${POINT_WORDS[c[2]]}` : c.split('').map(ch => POINT_WORDS[ch]).join('-'); };
const windSub = () => `${['Light airs', 'A steady breeze', 'A fresh wind'][windIdx]} from the ${pointName(WIND_FROM)}`;
const sailable = (h, minOff) => { for (let i = 0; i < 36; i++) { if (Math.abs(wrap(WIND_FROM - h)) >= minOff * D2R) return h; h = wrap(h + 10 * D2R); } return h; };
function randomizeWorld() {
  WIND_FROM = Math.random() * Math.PI * 2; wf = WIND_FROM;
  windIdx = [0, 1, 1, 1, 2][Math.floor(Math.random() * 5)]; waveScale = WINDS[windIdx].q; setWaves(WIND_FROM, waveScale);
  $('wind').textContent = 'Wind: ' + WINDS[windIdx].name; $('sub').textContent = windSub();
  const ph = sailable(Math.random() * Math.PI * 2, 80); P.o.x = 0; P.o.z = 0; P.o.hdg = ph / D2R;
  const brg = Math.random() * Math.PI * 2, d = 700 + Math.random() * 300;
  E.o.x = Math.sin(brg) * d; E.o.z = Math.cos(brg) * d;
  E.o.hdg = sailable(wrap(brg + Math.PI + (Math.random() * 2 - 1) * 40 * D2R), 62) / D2R;
  E.sightedFrom = brg;
}
P.name = 'your sloop'; E.name = 'the guarda costa';

/* ================= sailing model ================= */
let t = 0;
const windTo = new V3();
function sailShip(s, dt) {
  if (s.gone) return;
  const rel = wrap(wf - s.hdg), off = Math.abs(rel) / D2R, lee = rel > 0 ? -1 : 1, w = WINDS[windIdx];
  if (s.struck || s.sinking) s.sail = 0;
  const sf = SAILS[s.sail].f, rigF = .3 + .7 * s.rig / 100, floodF = 1 - s.flood * .006;
  s.rudder += ((s.sinking ? 0 : s.steer) - s.rudder) * Math.min(1, dt * 3);
  const kn = s.spd / .5144;
  s.hdg = wrap(s.hdg + s.rudder * s.steerF * dt * D2R * (3 + 7 * Math.min(kn / 6, 1)));
  const target = polar(off) * 11 * sf * w.f * rigF * floodF * (s.o.fast || 1) * .5144;
  s.spd += (target - s.spd) * dt * (target > s.spd ? .16 : .09);
  const fwd = new V3(Math.sin(s.hdg), 0, Math.cos(s.hdg)), side = new V3(fwd.z, 0, -fwd.x);
  s.x += fwd.x * s.spd * dt; s.z += fwd.z * s.spd * dt; s.vel.copyFrom(fwd.scale(s.spd));
  if (board && s === P) { // lashed alongside: haul in during the grapple, then ride with her
    const tw = V3.TransformCoordinates(new V3(board.bs * 8.3, 0, board.oz), E.root.getWorldMatrix()), k = board.phase === 'grapple' ? Math.min(1, dt * 1.1) : 1;
    s.x += (tw.x - s.x) * k; s.z += (tw.z - s.z) * k; s.hdg = wrap(s.hdg + wrap(E.hdg - s.hdg) * k); s.spd = E.spd; s.vel.copyFrom(E.vel); }
  const hB = waveHeight(s.x + fwd.x * 7, s.z + fwd.z * 7, t), hS = waveHeight(s.x - fwd.x * 6, s.z - fwd.z * 6, t);
  const hP = waveHeight(s.x - side.x * 2.6, s.z - side.z * 2.6, t), hR = waveHeight(s.x + side.x * 2.6, s.z + side.z * 2.6, t);
  const k = Math.min(1, dt * 2.2);
  const settle = s.flood * .018 + (s.sinking ? s.sinking * s.sinking * .02 : 0);
  s.y += ((hB + hS + hP + hR) / 4 + .12 - settle - s.y) * k;
  s.pitch += (Math.atan2(hS - hB, 13) * .8 + (s.sinking ? -s.sinking * .012 : 0) - s.pitch) * k;
  const heelT = lee * sf * w.f * rigF * Math.sin(Math.min(off, 120) * D2R) * 6.5 * D2R * (off < 50 ? .2 : 1) + s.flood * .004 + (s.sinking ? s.sinking * .02 : 0);
  s.heel += (heelT - s.heel) * dt * .8;
  s.roll += (Math.atan2(hR - hP, 5.2) * .6 - s.roll) * k;
  s.root.position.set(s.x, s.y, s.z);
  s.root.rotationQuaternion = B.Quaternion.RotationYawPitchRoll(s.hdg, s.pitch, -(s.roll + s.heel));
  s.root.computeWorldMatrix(true); s.root.getWorldMatrix().invertToRef(s.inv);
  // sails
  const want = [s.sail >= 1 ? (s.sail === 2 ? 1 : .72) : 0, s.sail === 2 && s.rig > 35 ? 1 : 0, s.sail >= 1 ? 1 : 0];
  for (let i = 0; i < 3; i++) s.hoist[i] += (want[i] - s.hoist[i]) * Math.min(1, dt * 1.2);
  const irons = off < 52, flut = irons ? .35 : off < 58 ? .12 : 0, ragged = (100 - s.rig) / 100 * .25;
  const boom = Math.max(4, Math.min(80, (off - 38) * .62)) * D2R;
  s.mainPivot.rotation.y += (-lee * boom - s.mainPivot.rotation.y) * Math.min(1, dt * 1.5);
  s.topPivot.rotation.y += (lee * Math.max(0, Math.min(38, (180 - off) * .42)) * D2R - s.topPivot.rotation.y) * Math.min(1, dt * 1.2);
  const bsign = (node, local) => Math.sign(V3.Dot(V3.TransformNormal(local, node.getWorldMatrix()).normalize(), windTo)) || 1;
  const press = (irons ? .25 : 1) * w.f;
  s.bill[0] += (bsign(s.mainPivot, new V3(1, 0, 0)) - s.bill[0]) * Math.min(1, dt * 2);
  s.bill[1] += (bsign(s.topPivot, new V3(0, 0, 1)) - s.bill[1]) * Math.min(1, dt * 2);
  const h0 = s.hoist[0], gy = 4.4 + 9.9 * h0, py = 4.4 + 13.7 * h0, pz = -1 - 8.6 * h0;
  s.gaff.position.y = 14.6 + (h0 - 1) * 11 + 2; s.gaff.setEnabled(h0 > .05); s.main.mesh.setEnabled(h0 > .03);
  if (h0 > .03) s.main.set(new V3(0, 4.4, -.6), new V3(0, 4.4, -14.6), new V3(0, gy, -.6), new V3(0, py, pz), new V3(s.bill[0], 0, 0), 1.6 * press * h0, flut + ragged, t);
  const h1 = s.hoist[1]; s.top.mesh.setEnabled(h1 > .03);
  if (h1 > .03) s.top.set(new V3(-6.2, 21.3 - 4.4 * h1, .45), new V3(6.2, 21.3 - 4.4 * h1, .45), new V3(-5.2, 21.3, .45), new V3(5.2, 21.3, .45), new V3(0, 0, s.bill[1]), 1.1 * press, flut * .6 + ragged, t + 1);
  const h2 = s.hoist[2]; s.jib.mesh.setEnabled(h2 > .03);
  const clew = new V3(lee * (.6 + Math.min(3.2, boom * 2.4)), 2.7, 7.6), tack = new V3(0, 3.7, 17.3), head = V3.Lerp(tack, new V3(0, 18.4, MAST_Z + .3), h2);
  const jn = V3.Cross(head.subtract(tack), clew.subtract(tack)).normalize();
  s.bill[2] += ((Math.sign(V3.Dot(V3.TransformNormal(jn, s.root.getWorldMatrix()), windTo)) || 1) - s.bill[2]) * Math.min(1, dt * 2);
  if (h2 > .03) s.jib.set(tack, clew, head, head, jn.scale(s.bill[2]), press * h2, flut * .8 + ragged, t + 2);
  const onDeck = s === P && view === 1; // gunner's view: sails and swinging spars hidden for a clear line of sight
  if (s.rig < 30 && !s.yardFall && !s.sinking) { s.yardFall = .001; say(s === P ? 'Our topsail yard comes crashing down!' : 'Her topsail yard comes crashing down!', s === P); }
  if (s.yardFall && !s.yardGone) { s.yardFall += dt; const d = Math.min(1, s.yardFall / 1.5);
    s.topPivot.position.y = -d * d * 18; s.topPivot.rotation.z = d * .9 * (s.o.x > 0 ? 1 : -1); if (s.yardFall > 1.7) s.yardGone = true; }
  s.mainPivot.setEnabled(!onDeck); s.topPivot.setEnabled(!onDeck && !s.yardGone); if (onDeck) s.jib.mesh.setEnabled(false);
  s.dmgEm.copyFrom(V3.TransformCoordinates(new V3(rnd(1.5), 2.2, rnd(5)), s.root.getWorldMatrix()));
  s.dmg.emitRate = s.gone ? 0 : Math.max(0, 70 - s.hull) * .9 + (s.sinking ? 30 : 0);
  s.dmg.gravity = windTo.scale(WINDS[windIdx].ms * .25).add(new V3(0, 1.2, 0));
  // colours: struck = hauled down
  s.flagY += ((s.struck ? -20 : 0) - s.flagY) * Math.min(1, dt * .5);
  const fl = V3.TransformNormal(windTo, s.inv).normalize().scale(3.2), fy = 24.4 + s.flagY, f0 = new V3(0, fy, MAST_Z), fly = f0.add(new V3(fl.x, 0, fl.z));
  s.flag.set(f0, fly, new V3(0, fy + 2.2, MAST_Z), fly.add(new V3(0, 2.2, 0)), new V3(fl.z, 0, -fl.x).normalize(), 0, .55 * w.f, t * 1.7 + s.o.x);
  // guns run out when loaded, run in when firing
  for (const g of s.guns) { const L = s.load[g.side < 0 ? 0 : 1]; g.mesh.position.x = g.side * (g.bx - (L >= 1 ? 0 : .9 * (1 - Math.min(1, L * 3)))); }
  // wake and spray
  const wm = s.root.getWorldMatrix();
  s.wakeEm.copyFrom(V3.TransformCoordinates(new V3(0, .2, -8.4), wm)); s.wake.emitRate = s.sinking ? 0 : 10 + kn * 22;
  s.wake.direction1 = fwd.scale(-.3).add(side.scale(1.3)); s.wake.direction2 = fwd.scale(-.3).subtract(side.scale(1.3));
  s.bowEm.copyFrom(V3.TransformCoordinates(new V3(0, .3, 8.6), wm));
  s.spray.emitRate = s.sinking ? 0 : Math.max(0, kn - 2.5) * 22 * (1 + Math.max(0, -s.pitch) * 12);
  s.spray.direction1 = side.scale(1.2).add(new V3(0, 1.4, 0)).add(fwd.scale(.6)); s.spray.direction2 = side.scale(-1.2).add(new V3(0, 1.4, 0)).add(fwd.scale(.6));
  // flooding: holes let water in, the pumps fight it
  const inflow = s.holes * .32, pumps = (s.sinking ? 0 : 1) * .55 * Math.min(1, s.crew / (s.crew0 * .5));
  s.flood = Math.max(0, s.flood + (inflow - Math.min(inflow * .9, pumps)) * dt);
  if (!s.sinking && (s.flood >= 100 || s.hull <= 0)) { s.sinking = .01; s.struck = true; }
  if (s.sinking) { s.sinking += dt; if (s.sinking > 26) { s.gone = true; s.root.setEnabled(false); s.wake.stop(); s.spray.stop(); } }
}

/* ================= gunnery: real round-shot ballistics ================= */
// our gun captains lay the guns for the ship's heel and take out most of the rolling as they fire
const gunLay = (s, side) => { if (s !== P || !P.tiltInit) return 0; const si = side < 0 ? 0 : 1;
  return -(P.tiltAvg[si] + .7 * (P.tilt[si] - P.tiltAvg[si])); };
const rollOf = (s, side) => Math.asin(Math.max(-1, Math.min(1, V3.TransformNormal(new V3(side, 0, 0), s.root.getWorldMatrix()).y))) / D2R;

// balls are drawn about twice true size and leave a faint powder trail, so the eye can follow them
const ballMat = mat('ballM', .05, .05, .05, .3); ballMat.emissiveColor = new C3(.1, .08, .06);
const ballBase = B.MeshBuilder.CreateSphere('ball', { diameter: .55, segments: 8 }, scene); ballBase.material = ballMat; ballBase.position.y = -2000;
const trail = fx('trail', 5000, { minSize: .5, maxSize: .9, minLifeTime: .5, maxLifeTime: 1,
  color1: new B.Color4(.96, .94, .9, .6), color2: new B.Color4(.9, .9, .88, .45), colorDead: new B.Color4(.9, .9, .9, 0) });
trail.addSizeGradient(0, .5); trail.addSizeGradient(1, 1.8);
const shots = [], pool = [];
let shake = 0; const kick = a => { shake = Math.min(1.6, shake + a); };
function hurtFlash() { const f = $('hitfx'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 70); }
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / .5;
function fire(s, side) {
  const si = side < 0 ? 0 : 1;
  if (s.load[si] < 1 || s.sinking || s.struck || board) return false;
  const kind = s.loaded[si], volley = { s, side, kind, live: 0, left: 4, hull: 0, rig: 0, crew: 0, short: 0, over: 0, target: s === P ? E : P };
  s.load[si] = 0; s.loaded[si] = s.ammo;
  s.guns.filter(g => g.side === side).forEach((g, i) => s.pending.push({ at: t + i * (s === P ? .13 : .24) + Math.random() * (s === P ? .05 : .1), g, volley }));
  return true;
}
function discharge(s, g, volley) {
  const a = AMMO[volley.kind], wm = s.root.getWorldMatrix(), mz = V3.TransformCoordinates(g.muzzle, wm);
  const crewHand = s === P ? .18 : .24; // drilled Spanish gunners, a shade rougher than yours
  for (let b = 0; b < a.balls; b++) {
    const e = (s.elev + gunLay(s, g.side) + gauss() * (a.spread + crewHand) * .5) * D2R, az = s.train + gauss() * (a.spread + crewHand) * .6 * D2R;
    const local = new V3(g.side * Math.cos(e) * Math.cos(az), Math.sin(e), Math.cos(e) * Math.sin(az));
    const dir = V3.TransformNormal(local, wm).normalize();
    const m = pool.pop() || ballBase.createInstance('b'); m.setEnabled(true); m.scaling.setAll(volley.kind === 'grape' ? .45 : volley.kind === 'chain' ? 1.3 : 1);
    m.position.copyFrom(mz);
    shots.push({ p: mz.clone(), v: dir.scale(a.v0).add(s.vel), a, kind: volley.kind, owner: s, volley, mesh: m, age: 0, rigDone: false });
    volley.live++;
  }
  const out = V3.TransformNormal(new V3(g.side, 0, 0), wm).normalize();
  burst(flash, mz.add(out.scale(.8)), 4, () => out.scale(6).add(new V3(rnd(1), rnd(1), rnd(1))));
  const wv = windTo.scale(WINDS[windIdx].ms);
  burst(smoke, mz.add(out.scale(1.5)), 30, () => out.scale(7 + Math.random() * 9).add(wv).add(new V3(rnd(1.5), Math.random() * 1.5, rnd(1.5))));
  sound('boom', mz);
  if (s === P) kick(view === 1 ? .22 : .12); else kick(.12 * Math.max(0, 1 - V3.Distance(mz, scene.activeCamera.position) / 500));
}
function segBox(a, b, mn, mx) { let t0 = 0, t1 = 1;
  for (const ax of ['x', 'y', 'z']) { const d = b[ax] - a[ax];
    if (Math.abs(d) < 1e-9) { if (a[ax] < mn[ax] || a[ax] > mx[ax]) return -1; }
    else { let u = (mn[ax] - a[ax]) / d, v = (mx[ax] - a[ax]) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return -1; } }
  return t0; }
function killShot(sh, i) { shots.splice(i, 1); sh.mesh.setEnabled(false); pool.push(sh.mesh); sh.volley.live--; if (sh.volley.live <= 0 && sh.volley.left <= 0) report(sh.volley); }
function hitShip(sh, tgt, hp, lp) {
  const a = sh.a, rv = sh.v.subtract(tgt.vel).length(), E_ = .5 * a.m * rv * rv, dcm = a.d * 100;
  const pen = E_ / (dcm * dcm * 46); // cm of oak penetrated (calibrated to period trials)
  const vol = sh.volley, mine = sh.owner === P;
  // raking: a ball travelling along her length rather than across it
  const dl = V3.TransformNormal(sh.v, tgt.inv); const along = Math.abs(dl.z) / Math.max(1e-6, Math.hypot(dl.x, dl.z));
  const rake = along > .8 && pen > 14, fromStern = dl.z > 0;
  if (tgt === P) { kick(rake ? .9 : .55); hurtFlash();
    if (view === 1) burst(splinter, gunCam.position.add(gunCam.getForwardRay(3).direction.scale(3)), 14, () => new V3(rnd(5), 2 + Math.random() * 4, rnd(5))); }
  if (rake) { vol.rake = (vol.rake || 0) + 1;
    tgt.hull -= 4; const extra = 2 + Math.round(Math.random() * 4); tgt.crew = Math.max(0, tgt.crew - extra); vol.crew += extra;
    if (fromStern) tgt.steerF = Math.max(.35, tgt.steerF - .2); else tgt.rig = Math.max(0, tgt.rig - 8);
    if (!vol.rakeSaid) { vol.rakeSaid = true;
      say(mine ? `Raked her from ${fromStern ? 'astern' : 'ahead'}! ${fromStern ? 'Her steering is hurt.' : 'Shot tears down her length.'}`
               : `She rakes us from ${fromStern ? 'astern' : 'ahead'}! ${fromStern ? 'The tiller is damaged.' : 'Shot tears down our length.'}`, !mine); } }
  if (pen > 14 && Math.abs(lp.x) > 1 && tgt.holesM.length < 40) { const sideX = Math.sign(lp.x), zz = Math.max(Z0 + .5, Math.min(Z1 - 1, lp.z));
    const hole = B.MeshBuilder.CreateDisc('hole', { radius: .14 + Math.random() * .1, tessellation: 9, sideOrientation: B.Mesh.DOUBLESIDE }, scene);
    hole.material = blackMat; hole.parent = tgt.root; hole.rotation.y = Math.PI / 2;
    hole.position.set(sideX * (halfW(sAt(zz)) + .04), Math.max(.15, Math.min(topY(sAt(zz)) - .2, lp.y)), zz); tgt.holesM.push(hole); }
  burst(splinter, hp, 18, () => sh.v.normalize().scale(-4 + Math.random() * 8).add(new V3(rnd(4), 2 + Math.random() * 5, rnd(4))));
  burst(smoke, hp, 4, () => new V3(rnd(1), 1 + Math.random(), rnd(1)));
  sound('crack', hp);
  if (pen > 14) { // through the planking: splinters fly across the deck
    tgt.hull -= 2 + E_ / 25000; vol.hull++;
    const hurt = Math.round(Math.random() * Math.min(4, E_ / 50000 + .6)); tgt.crew = Math.max(0, tgt.crew - hurt); vol.crew += hurt;
    if (lp.y < .45 && !tgt.sinking) { tgt.holes++; say(mine ? 'A shot holes her between wind and water.' : 'We are holed below the waterline! Man the pumps.', !mine); }
  } else { tgt.hull -= .4; vol.hull++; }
  tgt.hull = Math.max(0, tgt.hull);
}
function stepShots(dt) {
  const N = 4, h = dt / N, wv = windTo.scale(WINDS[windIdx].ms);
  for (let i = shots.length - 1; i >= 0; i--) { const sh = shots[i]; let dead = false; const prev = sh.p.clone();
    for (let n = 0; n < N && !dead; n++) {
      const rel = sh.v.subtract(wv), v = rel.length(), kk = dragK(sh.a, v);
      sh.v.addInPlace(rel.scale(-kk * v * h)); sh.v.y -= G * h;
      const np = sh.p.add(sh.v.scale(h));
      for (const tgt of SHIPS) { if (tgt === sh.owner || tgt.gone) continue;
        const a = V3.TransformCoordinates(sh.p, tgt.inv), b = V3.TransformCoordinates(np, tgt.inv);
        if (!sh.rigDone && segBox(a, b, RIG_BOX[0], RIG_BOX[1]) >= 0) { sh.rigDone = true;
          if (Math.random() < sh.a.rigP) { tgt.rig = Math.max(0, tgt.rig - sh.a.rigD); sh.volley.rig++; sound('crack', np, .4); tgt.sm.hole(sh.kind !== 'grape'); if (sh.kind === 'chain') tgt.sm.hole(true); } }
        if (segBox(a, b, CREW_BOX[0], CREW_BOX[1]) >= 0 && !sh.crewDone) { sh.crewDone = true;
          const pc = sh.kind === 'grape' ? .45 : .2; if (Math.random() < pc) { const hurt = 1 + (Math.random() < .3 ? 1 : 0); tgt.crew = Math.max(0, tgt.crew - hurt); sh.volley.crew += hurt; } }
        const th = segBox(a, b, HULL_BOX[0], HULL_BOX[1]);
        if (th >= 0) { const lp = V3.Lerp(a, b, th); hitShip(sh, tgt, V3.Lerp(sh.p, np, th), lp); dead = true; break; } }
      if (dead) break;
      if (np.y < 2.5 && sh.age > .04) { const surf = waveHeight(np.x, np.z, t);
        if (np.y <= surf) { const hv = Math.hypot(sh.v.x, sh.v.z), graze = Math.atan2(-sh.v.y, hv) / D2R;
          if (graze < 8 && hv > 100 && sh.kind !== 'grape') { // shallow angle: the ball skips off the sea
            sh.v.y = Math.abs(sh.v.y) * .4; sh.v.x *= .72; sh.v.z *= .72; np.y = surf + .05;
            burst(splash, np, 10, () => new V3(rnd(2), 4 + Math.random() * 5, rnd(2))); sound('splash', np, .5);
          } else { noteSplash(sh, np); burst(splash, np, sh.kind === 'grape' ? 5 : 44, () => new V3(rnd(1.8), (sh.kind === 'grape' ? 3 : 9) + Math.random() * 9, rnd(1.8)));
            if (sh.kind !== 'grape') sound('splash', np); dead = true; } } }
      sh.p.copyFrom(np);
    }
    sh.age += dt; sh.mesh.position.copyFrom(sh.p);
    const puffs = sh.kind === 'grape' ? 1 : 4, eyeAt = scene.activeCamera.position;
    for (let k = 1; k <= puffs; k++) { const q = V3.Lerp(prev, sh.p, k / puffs); if (V3.DistanceSquared(q, eyeAt) > 900) burst(trail, q, 1, () => V3.Zero()); }
    if (dead || sh.age > 12) killShot(sh, i);
  }
  for (const s of SHIPS) for (let i = s.pending.length - 1; i >= 0; i--) { const pd = s.pending[i];
    if (t >= pd.at) { s.pending.splice(i, 1); pd.volley.left--; if (!s.gone) discharge(s, pd.g, pd.volley); else if (pd.volley.live <= 0 && pd.volley.left <= 0) report(pd.volley); } }
}
function noteSplash(sh, p) { const tg = sh.volley.target, o = sh.owner;
  if (Math.hypot(p.x - o.x, p.z - o.z) < Math.hypot(tg.x - o.x, tg.z - o.z)) sh.volley.short++; else sh.volley.over++; }
function report(v) { if (v.done) return; v.done = true; const mine = v.s === P;
  const bits = [];
  if (v.hull) bits.push(`${v.hull} into ${mine ? 'her' : 'our'} hull`);
  if (v.rig) bits.push(`${v.rig} through ${mine ? 'her' : 'our'} rigging`);
  if (v.rake) bits.push(`${v.rake} raking`);
  if (v.crew) bits.push(`${v.crew} ${mine ? 'of her men' : 'of ours'} down`);
  if (v.short) bits.push(`${v.short} short`); if (v.over) bits.push(`${v.over} over`);
  const what = v.kind === 'grape' ? 'grape' : v.kind === 'chain' ? 'chain shot' : 'broadside';
  say((mine ? `Your ${what}: ` : `Her ${what}: `) + (bits.join(', ') || 'lost in the smoke') + '.', !mine); }

/* ================= the guarda costa's captain ================= */
function thinkAI(dt) {
  if ((E.think -= dt) > 0 || E.gone) return; E.think = .4;
  if (E.struck || E.sinking || board) { E.steer = 0; return; }
  const dx = P.x - E.x, dz = P.z - E.z, dist = Math.hypot(dx, dz), brg = Math.atan2(dx, dz);
  const R = P.sinking ? 900 : 190, readySide = E.load[1] >= .9 ? 1 : E.load[0] >= .9 ? -1 : 0;
  let best = E.hdg, bestScore = -1e9;
  for (let d = 0; d < 360; d += 10) { const h = d * D2R, off = Math.abs(wrap(wf - h)) / D2R; if (off < 58) continue;
    const sp = polar(off) * 5.6, nx = E.x + Math.sin(h) * sp * 20, nz = E.z + Math.cos(h) * sp * 20;
    const nd = Math.hypot(P.x + P.vel.x * 20 - nx, P.z + P.vel.z * 20 - nz);
    let sc = -Math.abs(nd - R) / (dist > 400 ? 50 : 90) + sp * .06 - Math.abs(wrap(h - E.hdg)) / Math.PI * .5;
    if (dist < 420) { const rb = wrap(brg - h) / D2R, err = readySide ? Math.abs(rb - readySide * 90) : Math.min(Math.abs(rb - 90), Math.abs(rb + 90)); sc -= err / 90 * (dist < 300 ? 1.8 : .8);
      // a good captain crosses the enemy's bow or stern: there his whole broadside bears and hers cannot
      const ax = wrap(Math.atan2(nx - P.x, nz - P.z) - P.hdg); if (readySide) sc += Math.abs(Math.cos(ax)) * 1.1; }
    if (sc > bestScore) { bestScore = sc; best = h; } }
  // yaw to fire: in a chase, swing broadside-on for a moment, fire, then resume the chase
  if (dist < 500 && !P.sinking) { let yaw = null, cost = 1e9;
    for (const sd of [1, -1]) { if (E.load[sd < 0 ? 0 : 1] < 1) continue; const h = wrap(brg - sd * Math.PI / 2);
      if (Math.abs(wrap(wf - h)) / D2R < 56) continue; const c = Math.abs(wrap(h - E.hdg)); if (c < cost) { cost = c; yaw = h; } }
    if (yaw !== null) best = yaw; }
  { const ax = wrap(Math.atan2(E.x - P.x, E.z - P.z) - P.hdg) / D2R, rbE = Math.abs(Math.abs(wrap(brg - E.hdg) / D2R) - 90);
    if (dist < 450 && rbE < 25 && t > E.warnAt && (Math.abs(ax) < 28 || Math.abs(ax) > 152)) { E.warnAt = t + 18;
      say(Math.abs(ax) < 28 ? 'She is crossing our bow!' : 'She is crossing our stern!', true); } }
  E.want = best; E.steer = Math.max(-1, Math.min(1, wrap(E.want - E.hdg) / (25 * D2R)));
  // shot: chain to cripple at middle range (the Spanish wanted prizes), round close in, grape very close
  E.ammo = dist < 120 ? 'grape' : dist > 150 && dist < 290 && P.rig > 55 && Math.random() < .5 ? 'chain' : 'round'; // chain only where it carries
  // fire when the target sits on the beam, in range, and the deck is near level on that side
  const rb = wrap(brg - E.hdg) / D2R, side = rb > 0 ? 1 : -1, si = side < 0 ? 0 : 1;
  const opening = (P.vel.x * dx + P.vel.z * dz) / Math.max(1, dist) > 0; // is she running from us?
  E.sail = dist < 230 && !opening ? 1 : 2; // chase under full sail; fighting sail only once alongside
  const err = rb - side * 90;
  if (!P.sinking && Math.abs(err) < 16 && dist < 700 && E.load[si] >= 1) {
    // train the guns with handspikes (up to 12 degrees), then lay them by working the shot out properly
    const az = Math.max(-12, Math.min(12, -side * err)) * D2R, kind = E.loaded[si];
    const base = elevFor(kind, dist) + Math.atan2(1.4, dist) / D2R - rollOf(E, side);
    for (const d of [0, .25, -.25, .5, -.5, .9, -.9, 1.4, -1.4, 2]) { const e = base + d; if (e < -3 || e > 9) continue;
      if (predict(E, side, kind, e, P, az).hit === 'hull') { E.elev = e; E.train = az; fire(E, side); break; } } }
}

/* ================= aim guide: the same ballistics, run ahead without scatter ================= */
const aimMat = new B.StandardMaterial('aimM', scene); aimMat.disableLighting = true; aimMat.emissiveColor = new C3(1, .8, .38);
const onMat = new B.StandardMaterial('onM', scene); onMat.disableLighting = true; onMat.emissiveColor = new C3(1, .38, .26);
const dotBase = B.MeshBuilder.CreateSphere('aimDot', { diameter: .7, segments: 6 }, scene); dotBase.material = aimMat; dotBase.position.y = -2000; dotBase.isPickable = false;
const DOTS = 44, dots = []; for (let i = 0; i < DOTS; i++) { const d = dotBase.createInstance('ad'); d.isPickable = false; dots.push(d); }
const ring = B.MeshBuilder.CreateTorus('aimRing', { diameter: 2, thickness: .14, tessellation: 56 }, scene); ring.material = aimMat; ring.isPickable = false;
function predict(s, side, kind, elev, tgt = E, az = 0) {
  const a = AMMO[kind], g = s.guns.filter(q => q.side === side)[1], wm = s.root.getWorldMatrix(), e = (elev + gunLay(s, side)) * D2R;
  let p = V3.TransformCoordinates(g.muzzle, wm);
  const v = V3.TransformNormal(new V3(side * Math.cos(e) * Math.cos(az), Math.sin(e), Math.cos(e) * Math.sin(az)), wm).normalize().scale(a.v0).add(s.vel);
  const pts = [p.clone()], h = 1 / 60, wv = windTo.scale(WINDS[windIdx].ms); let hit = null, end = null;
  for (let i = 0; i < 360 && !end; i++) {
    const rel = v.subtract(wv), sp = rel.length(), kk = dragK(a, sp); v.addInPlace(rel.scale(-kk * sp * h)); v.y -= G * h;
    const np = p.add(v.scale(h));
    if (!tgt.gone) { const la = V3.TransformCoordinates(p, tgt.inv), lb = V3.TransformCoordinates(np, tgt.inv), th = segBox(la, lb, HULL_BOX[0], HULL_BOX[1]);
      if (th >= 0) { end = V3.Lerp(p, np, th); hit = 'hull'; }
      else if (!hit && segBox(la, lb, RIG_BOX[0], RIG_BOX[1]) >= 0) hit = 'rig'; }
    if (!end && np.y < 2.5 && i > 2 && np.y <= waveHeight(np.x, np.z, t)) end = np;
    p = end || np; pts.push(p.clone()); }
  return { pts, end: p, hit, range: Math.hypot(p.x - pts[0].x, p.z - pts[0].z) };
}
let aimTick = 0;
function updateAim() {
  const show = aimOn && !P.sinking && !ended && !board;
  if (!show) { dots.forEach(d => d.setEnabled(false)); ring.setEnabled(false); $('aimtxt').textContent = ''; return; }
  if ((aimTick ^= 1)) return; // every other frame is plenty
  const rb = E.gone ? 1 : wrap(Math.atan2(E.x - P.x, E.z - P.z) - P.hdg), side = rb > 0 ? 1 : -1, si = side < 0 ? 0 : 1;
  const kind = P.load[si] >= 1 ? P.loaded[si] : P.ammo, r = predict(P, side, kind, P.elev), n = r.pts.length;
  const on = r.hit === 'hull', m = on ? onMat : aimMat;
  dotBase.material = m; ring.material = m;
  dots.forEach((d, i) => { const q = r.pts[Math.round(i / (DOTS - 1) * (n - 1))]; d.setEnabled(true); d.position.copyFrom(q);
    d.scaling.setAll(Math.max(.25, Math.min(7, V3.Distance(q, scene.activeCamera.position) / 80))); });
  ring.setEnabled(true); ring.position.copyFrom(r.end); if (!on) ring.position.y = waveHeight(r.end.x, r.end.z, t) + .15;
  const spread = Math.max(2.5, r.range * Math.tan((AMMO[kind].spread + .18) * D2R)); ring.scaling.setAll(spread);
  const name = side < 0 ? 'Port' : 'Starboard';
  let txt;
  if (on) txt = `<b class="on">on target</b>`;
  else if (E.gone) txt = `lands ≈ ${Math.round(r.range)} m out`;
  else { const dE = Math.hypot(E.x - P.x, E.z - P.z), dL = Math.hypot(r.end.x - P.x, r.end.z - P.z);
    txt = r.hit === 'rig' ? `<b>high</b>` : dL < dE ? `<b>short</b> ${Math.round(dE - dL)} m` : `<b>over</b> ${Math.round(dL - dE)} m`; }
  $('aimtxt').innerHTML = `${name}: ${txt}`;
}

/* ================= boarding: grapple, three deck zones, waves of boarders ================= */
// Her deck in three zones. The forecastle and quarterdeck have "close quarters" barricades facing the waist,
// so boarders who land in the waist are shot at from both ends until they storm one.
const ZONES = [{ name: 'forecastle', z0: 4.6, z1: 8.2, barrZ: 4.6 }, { name: 'waist', z0: -2.4, z1: 4.6 }, { name: 'quarterdeck', z0: -7.4, z1: -2.4, barrZ: -2.4 }];
const deckAt = z => topY(sAt(z)) - .42;
const K_FIGHT = .06, WAVE = 12, CROSS = 2.2, WAVE_CD = 4, SWIVEL_CD = 10, HANDS_AT_SAILS = 8;
function makeMan(name, r, g, b) {
  const body = B.MeshBuilder.CreateCylinder(name + 'b', { height: 1.15, diameterTop: .36, diameterBottom: .46, tessellation: 8 }, scene);
  const head = B.MeshBuilder.CreateSphere(name + 'h', { diameter: .3, segments: 6 }, scene); head.position.y = .76;
  const m = B.Mesh.MergeMeshes([body, head], true); m.material = mat(name + 'm', r, g, b, .05); m.position.y = -3000; return m; }
const MAN = [makeMan('pir', .8, .74, .6), makeMan('spa', .2, .3, .64)];
const barMat = mat('barr', .38, .26, .15);
let board = null;
const zoneDefs = i => board.zones[i];
function boardReady() {
  if (board || ended || P.sinking || E.gone || E.sinking) return { ok: false, why: '' };
  const dist = Math.hypot(E.x - P.x, E.z - P.z), rel = P.vel.subtract(E.vel).length();
  if (E.struck) return dist < 60 ? { ok: true, why: 'Take her' } : { ok: false, why: 'Close her to take possession' };
  if (dist > 30) return { ok: false, why: `Board · ${Math.round(dist)} m` };
  if (rel > 2.6) return { ok: false, why: 'Board · match speed' };
  return { ok: true, why: 'Board her!' };
}
function homeIn(zi, x) { const Z = ZONES[zi], z = Z.z0 + .5 + Math.random() * (Z.z1 - Z.z0 - 1), w = halfW(sAt(z)) * .72;
  return new V3(x === undefined ? (Math.random() * 2 - 1) * w : Math.max(-w, Math.min(w, x)), deckAt(z) + .58, z); }
const DECK = 3; // our own deck, as seen from her (we lie alongside at x = bs * 8.3)
function homeOnP(hand) { const z = hand ? -4.5 - Math.random() * 2.5 : -5 + Math.random() * 11, w = halfW(sAt(z)) * .7;
  return new V3(board.bs * 8.3 + (Math.random() * 2 - 1) * w, deckAt(z) + .58, z + board.oz); }
const zoneMid = zi => zi === DECK ? new V3(board.bs * 8.3, 2, board.oz) : new V3(0, 2, (ZONES[zi].z0 + ZONES[zi].z1) / 2);
const reserveCount = () => board.men.filter(m => m.team === 0 && m.zone === DECK && !m.hand && (m.st === 'fight' || m.st === 'walk')).length;
function spawnMan(team, zi, pos) { const m = MAN[team].createInstance('man'); m.parent = E.root; m.position.copyFrom(pos);
  const man = { m, team, zone: zi, st: 'fight', home: pos.clone(), ph: Math.random() * 6.28, t0: t, via: 'side' }; board.men.push(man); return man; }
function startBoard() {
  const r = boardReady(); if (!r.ok) { say(r.why || 'Cannot board now.'); return; }
  if (E.struck) { say('Your men swarm aboard and take possession of the prize.'); E.struck = true; return; }
  const lp = V3.TransformCoordinates(new V3(P.x, 0, P.z), E.inv), bs = lp.x >= 0 ? 1 : -1;
  board = { phase: 'grapple', t0: t, bs, oz: Math.max(-2, Math.min(2, lp.z)), sel: 1, zones: [0, 1, 2, 3].map(i => ({ ctrl: i === 3 ? 1 : 0, taken: false, barr: null, shock: 0, eshock: 0 })),
    men: [], waveCd: 0, ctrCd: 14, swivCd: 0, waves: 0, tick: 0, eStart: E.crew, pStart: P.crew, won: false, lines: null };
  P.sail = 0; E.sail = 0; P.armed = [null, null]; E.steer = 0;
  // defenders: a third forward, the rest split between waist and the quarterdeck with their captain
  const n = E.crew, split = [Math.round(n * .28), Math.round(n * .34)]; split.push(n - split[0] - split[1]);
  split.forEach((c, zi) => { for (let i = 0; i < c; i++) spawnMan(1, zi, homeIn(zi)); });
  for (let i = 0; i < P.crew; i++) { const hand = i < HANDS_AT_SAILS, m = spawnMan(0, DECK, homeOnP(hand)); m.hand = hand; } // our people, waiting on our own deck
  // close-quarters barricades
  for (const zi of [0, 2]) { const z = ZONES[zi].barrZ, w = halfW(sAt(z)) * 1.9;
    const b = B.MeshBuilder.CreateBox('barr', { width: w, height: .95, depth: .28 }, scene); b.material = barMat; b.parent = E.root; b.position.set(0, deckAt(z) + .47, z);
    board.zones[zi].barr = b; }
  const gr = []; for (const z of [-5, -1.5, 2, 5.5]) { const y = deckAt(z) + .9; gr.push([new V3(bs * (halfW(sAt(z)) + .1), y, z), new V3(bs * 5.4, y + .3, z + .4)]); }
  board.lines = B.MeshBuilder.CreateLineSystem('grap', { lines: gr }, scene); board.lines.color = new C3(.12, .1, .08); board.lines.parent = E.root;
  $('gunp').hidden = true; $('boardp').hidden = false; setView(0);
  say('Grapnels away! Haul her alongside.'); sound('crack', new V3(E.x, 3, E.z), .8);
}
function endBoard(why) { if (!board) return;
  board.men.forEach(m => m.m.dispose()); board.zones.forEach(z => z.barr && z.barr.dispose()); if (board.lines) board.lines.dispose();
  board = null; $('gunp').hidden = false; $('boardp').hidden = true; }
function killIn(team, zi, n) { const list = board.men.filter(m => m.team === team && m.zone === zi && m.st === 'fight');
  let k = 0; for (; k < n && list.length; k++) { const m = list.splice(Math.floor(Math.random() * list.length), 1)[0]; m.st = 'dead'; m.t0 = t; m.fall = Math.random() < .5 ? 1 : -1;
    if (team === 0) P.crew = Math.max(0, P.crew - 1); else E.crew = Math.max(0, E.crew - 1); }
  return k; }
const count = (team, zi, st = 'fight') => board.men.reduce((c, m) => c + (m.team === team && m.zone === zi && m.st === st ? 1 : 0), 0);
const pois = x => { let n = Math.floor(x); if (Math.random() < x - n) n++; return n; };
function sendWave() { if (board && board.phase === 'grapple') { say('Still hauling her alongside.'); return; }
  if (!board || board.phase !== 'fight') return;
  if (board.waveCd > 0) return;
  if (count(1, DECK) || count(1, DECK, 'cross')) { say('Clear our own deck first!', true); return; }
  const pool = board.men.filter(m => m.team === 0 && m.zone === DECK && !m.hand && m.st === 'fight');
  if (!pool.length) { say('No men left to send.'); return; }
  const n = Math.min(WAVE, pool.length), zi = board.sel, bs = board.bs; board.waveCd = WAVE_CD; board.waves++;
  pool.sort(() => Math.random() - .5).slice(0, n).forEach((man, i) => { man.zone = zi; man.st = 'cross'; man.from = man.m.position.clone();
    man.home = homeIn(zi, bs * (1 + Math.random() * 1.3)); man.t0 = t + i * .12; man.via = zi === 1 ? 'side' : 'climb'; });
  const ord = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'][board.waves - 1] || 'Another';
  say(`${ord} wave boards at the ${ZONES[zi].name}!`);
  board.zones[zi].volleyAt = t + CROSS; board.zones[zi].volleyN = n;
}
function swivel() { if (board && board.phase === 'grapple') { say('Still hauling her alongside.'); return; }
  if (!board || board.phase !== 'fight' || board.swivCd > 0) return; board.swivCd = SWIVEL_CD;
  const zi = board.sel, Z = ZONES[zi], local = new V3(0, deckAt((Z.z0 + Z.z1) / 2) + .8, (Z.z0 + Z.z1) / 2), wp = V3.TransformCoordinates(local, E.root.getWorldMatrix());
  const k = killIn(1, zi, 1 + Math.floor(Math.random() * 4)); burst(splinter, wp, 22, () => new V3(rnd(4), 2 + Math.random() * 4, rnd(4)));
  burst(smoke, wp, 10, () => new V3(rnd(1), 1 + Math.random(), rnd(1))); sound('boom', wp, .6);
  say(k ? `Swivel guns sweep the ${Z.name}: ${k} down.` : `Swivel guns rake the ${Z.name}.`); }
function cutLoose() { if (!board) return;
  if (count(1, DECK) || count(1, DECK, 'cross')) { say('Spaniards on our deck! Clear them before we cut loose.', true); return; }
  const left = board.men.filter(m => m.team === 0 && m.zone < DECK && m.st !== 'dead').length;
  if (left) { P.crew = Math.max(0, P.crew - left); E.crew += Math.floor(left * .5); }
  say(left ? `Cut the grapnels! ${left} of our men are left aboard her.` : 'Cut the grapnels! Bear away.', !!left); endBoard(); P.sail = 2; }
function stepBoard(dt) {
  if (!board) return;
  if (E.sinking || P.sinking || E.gone) { endBoard(); return; }
  if (board.phase === 'grapple' && t - board.t0 > 3.5) { board.phase = 'fight'; say('Lashed alongside. Choose where to board, then send the first wave.'); }
  board.waveCd = Math.max(0, board.waveCd - dt); board.swivCd = Math.max(0, board.swivCd - dt);
  // animate every man
  const enemyCentre = zi => { const ms = board.men.filter(m => m.zone === zi && m.st === 'fight'); return ms; };
  for (const man of board.men) { const m = man.m;
    if (man.st === 'cross') { const u = (t - man.t0) / CROSS; if (u < 0) continue;
      if (u >= 1) { man.st = 'fight'; m.position.copyFrom(man.home); continue; }
      m.position.copyFrom(V3.Lerp(man.from, man.home, u)); m.position.y += Math.sin(Math.PI * u) * 1.3; }
    else if (man.st === 'walk') { const u = Math.min(1, (t - man.t0) / 1.6); m.position.copyFrom(V3.Lerp(man.from, man.home, u)); if (u >= 1) man.st = 'fight'; }
    else if (man.st === 'fight') { const contested = count(0, man.zone) && count(1, man.zone);
      const lunge = contested ? Math.sin(t * 7 + man.ph) * .22 : 0, dir = man.team === 0 ? -board.bs : board.bs;
      m.position.set(man.home.x + lunge * dir, man.home.y + Math.abs(Math.sin(t * (contested ? 9 : 2) + man.ph)) * (contested ? .1 : .03), man.home.z + Math.sin(t * 3 + man.ph) * (contested ? .15 : .04));
      m.rotation.z = contested ? Math.sin(t * 7 + man.ph) * .18 * dir : 0; }
    else if (man.st === 'dead') { const u = Math.min(1, (t - man.t0) / .45); m.rotation.z = man.fall * u * Math.PI / 2; m.position.y = man.home.y - u * .38; } }
  if (board.phase !== 'fight') return;
  // pistol volley as each wave lands
  board.zones.forEach((Z, zi) => { if (Z.volleyAt && t >= Z.volleyAt) { const k = killIn(1, zi, pois(Z.volleyN * .14 * (.6 + Math.random() * .8)));
    Z.volleyAt = 0; Z.shock = t + 3; const c = ZONES[zi], wp = V3.TransformCoordinates(new V3(0, deckAt((c.z0 + c.z1) / 2) + 1.2, (c.z0 + c.z1) / 2), E.root.getWorldMatrix());
    burst(smoke, wp, 14, () => new V3(rnd(2), .8 + Math.random(), rnd(2))); sound('crack', wp, .7); if (k) say(`A pistol volley drops ${k} at the ${c.name}.`); } });
  if ((board.tick += dt) < .5) return; board.tick = 0;
  const pMor = .75 + .25 * Math.min(1, P.crew / P.crew0), eMor = .6 + .4 * Math.min(1, E.crew / Math.max(1, board.eStart));
  board.zones.forEach((Z, zi) => {
    const a = count(0, zi), d = count(1, zi);
    if (a && d) {
      const climbers = board.men.filter(m => m.team === 0 && m.zone === zi && m.st === 'fight' && m.via === 'climb').length;
      const fromWaist = board.men.filter(m => m.team === 0 && m.zone === zi && m.st === 'fight' && m.via === 'waist').length;
      const barrUp = Z.barr && !Z.taken;
      const home = zi === DECK; // defending our own deck
      let A = home ? a * 1.25 * pMor : (a - climbers * .25) * 1.4 * pMor * (Z.shock > t ? 1.4 : 1);
      let D = home ? d * 1.3 * eMor * (Z.eshock > t ? 1.35 : 1) : d * eMor * (zi === 2 ? 1.15 : 1) * (barrUp ? 1 + .45 * fromWaist / a : 1);
      const kd = killIn(1, zi, pois(A * K_FIGHT * (.7 + Math.random() * .6))), ka = killIn(0, zi, pois(D * K_FIGHT * (.7 + Math.random() * .6)));
      if (ka + kd) sound('crack', V3.TransformCoordinates(zoneMid(zi), E.root.getWorldMatrix()), .25);
      // losing defenders fall back aft toward their captain
      const d2 = count(1, zi); if (zi < 2 && d2 > 0 && d2 <= 3 && d2 < a * .4 && !board.zones[zi + 1].taken) {
        board.men.filter(m => m.team === 1 && m.zone === zi && m.st === 'fight').forEach(m => { m.zone = zi + 1; m.st = 'walk'; m.t0 = t; m.from = m.m.position.clone(); m.home = homeIn(zi + 1); });
        say(`The Spaniards fall back from the ${ZONES[zi].name}.`); }
    }
    // crossfire: men in the waist are shot from the barricaded ends
    if (zi === 1 && a) for (const ez of [0, 2]) { const Ze = board.zones[ez]; if (Ze.taken) continue; const shooters = count(1, ez);
      if (shooters) killIn(0, 1, pois(shooters * .018)); }
    // a zone with only our men in it is taken
    if (zi < DECK && count(0, zi) && !count(1, zi) && !Z.taken) { Z.taken = true; if (Z.barr) { Z.barr.dispose(); Z.barr = null; }
      say(zi === 2 ? 'The quarterdeck is ours! Their captain is taken.' : `The ${ZONES[zi].name} is ours!`); }
    // defenders shift from quiet zones into the fight
    if (zi < DECK && count(0, zi) && count(1, zi)) for (const nz of [zi - 1, zi + 1]) { if (nz < 0 || nz > 2 || count(0, nz) || count(1, nz) < 3) continue;
      const m = board.men.find(q => q.team === 1 && q.zone === nz && q.st === 'fight'); if (m) { m.zone = zi; m.st = 'walk'; m.t0 = t; m.from = m.m.position.clone(); m.home = homeIn(zi); } }
    Z.ctrl = (count(0, zi) + count(0, zi, 'walk')) / Math.max(1, count(0, zi) + count(1, zi) + count(1, zi, 'walk'));
  });
  // idle boarders in taken zones press on to the chosen zone if it is next door
  const sel = board.sel; for (const zi of [0, 1, 2]) { if (zi === sel || Math.abs(zi - sel) !== 1 || !board.zones[zi].taken || board.zones[sel].taken) continue;
    board.men.filter(m => m.team === 0 && m.zone === zi && m.st === 'fight').forEach(m => { m.zone = sel; m.st = 'walk'; m.t0 = t; m.from = m.m.position.clone(); m.home = homeIn(sel); m.via = zi === 1 ? 'waist' : 'side'; }); }
  // her captain counter-attacks when he has idle men and our deck looks thin
  if ((board.ctrCd -= .5) <= 0 && !count(1, DECK) && !count(1, DECK, 'cross')) {
    const idle = board.men.filter(m => m.team === 1 && m.st === 'fight' && m.zone < DECK && !count(0, m.zone));
    const guard = count(0, DECK);
    if (idle.length >= 6 && idle.length > guard * .7) {
      const n = Math.min(12, Math.floor(idle.length * .6));
      idle.sort(() => Math.random() - .5).slice(0, n).forEach((m, i) => { m.zone = DECK; m.st = 'cross'; m.from = m.m.position.clone(); m.home = homeOnP(false); m.t0 = t + i * .12; });
      board.zones[DECK].eshock = t + CROSS + 3; board.zones[DECK].wasHit = true; board.ctrCd = 18;
      say(`They're boarding us! ${n} Spaniards coming over the rail. Repel boarders!`, true);
    } else board.ctrCd = 3; }
  if (count(1, DECK) && !count(0, DECK)) { board.lost = true; board.phase = 'over'; P.struck = true; say('They have carried our deck. We are taken!', true); return; }
  if (board.zones[DECK].wasHit && !count(1, DECK) && !count(1, DECK, 'cross')) { board.zones[DECK].wasHit = false; say('Boarders repelled! Our deck is clear.'); }
  const defenders = board.men.filter(m => m.team === 1 && m.st !== 'dead').length, ours = board.men.filter(m => m.team === 0 && m.zone < DECK && (m.st === 'fight' || m.st === 'walk' || m.st === 'cross')).length;
  if (board.zones[2].taken || defenders <= Math.max(2, board.eStart * .22)) {
    board.won = true; board.phase = 'over'; E.struck = true; E.crew = defenders;
    say(`The Spaniards throw down their arms! ${defenders} prisoners taken.`); return; }
  if (!ours && reserveCount() < 4 && board.waves && !count(1, DECK)) { say('Our boarders are thrown back! Cut loose!', true); endBoard(); P.sail = 2; }
}
function boardCam(dt) { const dir = new V3(P.x - E.x, 0, P.z - E.z); if (dir.length() < .1) return; dir.normalize();
  camTarget.position.copyFromFloats(E.x + dir.x * 3, E.y + 2, E.z + dir.z * 3);
  cam.alpha += wrap(Math.atan2(dir.z, dir.x) + .5 - cam.alpha) * Math.min(1, dt * 1.2);
  cam.radius += (40 - cam.radius) * Math.min(1, dt * 1.2); cam.beta += (.95 - cam.beta) * Math.min(1, dt * 1.2); }
function updateBoardHud() {
  const r = boardReady(), bb = $('boardb'); bb.textContent = (r.why || 'Board') + (r.ok ? ' · B' : ''); bb.title = 'Close to 30 m at about her speed, then press B'; bb.disabled = !r.ok; bb.classList.toggle('ready', r.ok);
  if (!board) return;
  board.zones.forEach((Z, zi) => { const a = count(0, zi) + count(0, zi, 'walk'), d = count(1, zi) + count(1, zi, 'walk'), c = count(0, zi, 'cross');
    $('zc' + zi).textContent = zi === DECK ? `${a} vs ${d + count(1, zi, 'cross')}` : Z.taken && !d ? 'taken' : `${a}${c ? ' +' + c : ''} vs ${d}`; pct('zb' + zi, Z.ctrl * 100);
    if (zi < DECK) $('zone' + zi).setAttribute('aria-pressed', board.sel === zi); });
  $('wave').textContent = board.phase === 'grapple' ? 'Hauling alongside…' : board.waveCd > 0 ? `Next wave in ${Math.ceil(board.waveCd)} s` : `Send wave (${Math.min(WAVE, reserveCount())}) · Space`;
  $('wave').disabled = board.phase !== 'fight' || board.waveCd > 0 || !reserveCount();
  $('zone3').classList.toggle('alarm', count(1, DECK) + count(1, DECK, 'cross') > 0);
  $('swiv').textContent = board.swivCd > 0 ? `Swivels ${Math.ceil(board.swivCd)} s` : 'Swivels · Q'; $('swiv').disabled = board.phase !== 'fight' || board.swivCd > 0;
  $('resv').textContent = `${reserveCount()} ready to board`;
}

/* ================= sound: cannon, splash, splinter (delayed by distance) ================= */
let actx = null, noise = null, soundOn = true;
function audio() { if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)();
  noise = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } catch (e) { actx = null; } }
  if (actx && actx.state === 'suspended') actx.resume().catch(() => {}); }
function sound(kind, pos, gain = 1) { if (!actx || !soundOn) return;
  const d = V3.Distance(pos, scene.activeCamera.position), at = actx.currentTime + d / 343, vol = gain * Math.min(1, 70 / (d + 40));
  const src = actx.createBufferSource(); src.buffer = noise; const f = actx.createBiquadFilter(), g = actx.createGain();
  const S = { boom: ['lowpass', 520, 1.3, 1.4], splash: ['bandpass', 900, .55, .5], crack: ['highpass', 1300, .7, .16] }[kind];
  f.type = S[0]; f.frequency.value = S[1]; g.gain.setValueAtTime(vol * S[2], at); g.gain.exponentialRampToValueAtTime(.0001, at + S[3]);
  src.connect(f).connect(g).connect(actx.destination); src.start(at, Math.random()); src.stop(at + S[3] + .05);
  if (kind === 'boom') { const o = actx.createOscillator(), og = actx.createGain(); o.frequency.setValueAtTime(70, at); o.frequency.exponentialRampToValueAtTime(30, at + .4);
    og.gain.setValueAtTime(vol * .9, at); og.gain.exponentialRampToValueAtTime(.0001, at + .5); o.connect(og).connect(actx.destination); o.start(at); o.stop(at + .55); } }

/* ================= messages, end of action ================= */
function say(text, bad) { const el = document.createElement('div'); el.textContent = text; if (bad) el.className = 'foe-hit';
  const log = $('log'); log.append(el); while (log.children.length > 2) log.firstChild.remove();
  setTimeout(() => { el.style.opacity = 0; setTimeout(() => el.remove(), 900); }, 3600); }
let ended = false, endAt = 0;
function checkEnd() { if (ended) return;
  let title = '', text = '';
  if (board && board.lost) { title = 'Your sloop is taken'; text = `The Spaniards carried your deck. ${P.crew} of your men are prisoners.`; }
  else if (E.struck && !E.sinking && board && board.won) { title = 'Her deck is yours'; text = `Your boarders carried the guarda costa. ${E.crew} Spaniards have thrown down their arms; you lost ${board.pStart - P.crew} men. She is your prize.`; }
  else if (E.struck && !E.sinking) { title = 'She strikes her colours'; text = `The guarda costa hauls down her flag with ${E.crew} men left standing. She is your prize.`; }
  else if (E.sinking) { title = 'The guarda costa founders'; text = 'Too many holes between wind and water. There will be no prize today.'; }
  else if (P.sinking) { title = 'Your sloop is sinking'; text = 'The pumps could not keep up. Take to the boats.'; }
  else if (P.crew < 14) { title = 'Your crew is broken'; text = 'Too few hands to work the guns and sails. You strike your colours.'; P.struck = true; }
  if (!title) return;
  if (!endAt) { endAt = t + 4; if (E.struck && !E.sinking) say('She strikes! Her colours are coming down.'); return; }
  if (t < endAt) return;
  ended = true; $('endT').textContent = title; $('endP').textContent = text; $('end').hidden = false; }
function announce() { const up = Math.abs(wrap(WIND_FROM - E.sightedFrom)) < Math.PI / 2;
  say(`${windSub()}. A Spanish guarda costa is sighted to the ${pointName(E.sightedFrom)}, ${up ? 'to windward' : 'to leeward'}.`); }
// testing: skip the approach and start lashed alongside, ready to board
function boardTest() {
  for (let i = shots.length - 1; i >= 0; i--) killShot(shots[i], i);
  endBoard(); randomizeWorld(); resetShip(P); resetShip(E); ended = false; endAt = 0; $('end').hidden = true; $('log').textContent = '';
  const h = P.hdg, sx = Math.cos(h), sz = -Math.sin(h);
  E.x = P.x + sx * 8.3; E.z = P.z + sz * 8.3; E.hdg = h;
  for (const s of [P, E]) { s.sail = 0; s.spd = 0; s.hoist = [0, 0, 0]; sailShip(s, 0); }
  startBoard(); if (board) { board.phase = 'fight'; board.oz = 0; }
  say('Boarding test: lashed alongside. Pick a zone (1 2 3) and send the first wave (Space).');
}
function restart() { for (let i = shots.length - 1; i >= 0; i--) killShot(shots[i], i); shots.length = 0;
  endBoard(); randomizeWorld(); resetShip(P); resetShip(E); ended = false; endAt = 0; $('end').hidden = true; $('log').textContent = ''; announce(); }
$('again').addEventListener('click', restart);
function aiMorale() { if (E.struck || E.sinking) return;
  const m = .5 * E.crew / E.crew0 + .3 * E.hull / 100 + .2 * (1 - E.flood / 100);
  if (m < .38 || E.rig < 5 && E.hull < 35) E.struck = true; }

/* ================= input ================= */
const keys = {};
const ammoKeys = { Digit1: 'round', Digit2: 'chain', Digit3: 'grape' };
function setAmmo(k) { if (!AMMO[k]) return; P.ammo = k; document.querySelectorAll('.ammo button[data-a]').forEach(b => b.setAttribute('aria-pressed', b.dataset.a === k)); }
function tryFire(side) { if (ended) return; const si = side < 0 ? 0 : 1;
  if (P.load[si] < 1 || P.sinking || P.struck) { say(P.load[si] < 1 ? `${side < 0 ? 'Port' : 'Starboard'} guns are still loading.` : 'The guns cannot fire.'); return; }
  fire(P, side); }
// track how each broadside is tilting: the heel (average) and the roll around it, for the gun captains and the roll indicator
function watchRoll(dt) { if (!dt) return;
  for (const si of [0, 1]) { const side = si ? 1 : -1, tl = rollOf(P, side);
    if (!P.tiltInit) { P.tilt[si] = P.tiltAvg[si] = tl; if (si) P.tiltInit = true; }
    P.tiltRate[si] += ((tl - P.tilt[si]) / dt - P.tiltRate[si]) * Math.min(1, dt * 8); P.tilt[si] = tl; P.tiltAvg[si] += (tl - P.tiltAvg[si]) * dt * .4;
  } }
addEventListener('keydown', e => { audio();
  if (e.code === 'KeyB' && !e.repeat) { startBoard(); return; }
  if (board) { const k = e.code;
    if (k === 'Digit1' || k === 'Digit2' || k === 'Digit3') { board.sel = +k.slice(-1) - 1; return; }
    if (k === 'Space') { e.preventDefault(); if (!e.repeat) sendWave(); return; }
    if (k === 'KeyQ') { swivel(); return; } if (k === 'KeyX') { cutLoose(); return; } }
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') { keys.left = true; e.preventDefault(); }
  if (e.code === 'KeyD' || e.code === 'ArrowRight') { keys.right = true; e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === 'KeyW' || e.code === 'ArrowUp') { P.sail = Math.min(2, P.sail + 1); e.preventDefault(); }
  if (e.code === 'KeyS' || e.code === 'ArrowDown') { P.sail = Math.max(0, P.sail - 1); e.preventDefault(); }
  if (e.code === 'KeyJ') tryFire(-1); if (e.code === 'KeyL') tryFire(1);
  if (e.code === 'KeyV') setView((view + 1) % 4); if (e.code === 'KeyG') setAim(!aimOn); if (e.code === 'KeyH') setHelp(!helpOn);
  if (e.code === 'KeyR') P.elev = Math.min(9, P.elev + .5); if (e.code === 'KeyF') P.elev = Math.max(-3, P.elev - .5);
  if (ammoKeys[e.code]) setAmmo(ammoKeys[e.code]); });
addEventListener('keyup', e => { if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = false; if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = false; });
addEventListener('blur', () => { keys.left = keys.right = false; });
document.querySelectorAll('.ammo button[data-a]').forEach(b => b.addEventListener('click', () => setAmmo(b.dataset.a)));
const ORDER = ['round', 'chain', 'grape'];
document.querySelectorAll('.touch button').forEach(b => { const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { e.preventDefault(); audio(); try { b.setPointerCapture(e.pointerId); } catch (_) {}
    if (k === 'left' || k === 'right') keys[k] = true; else if (k === 'fireP') tryFire(-1); else if (k === 'fireS') tryFire(1);
    else if (k === 'eUp') P.elev = Math.min(9, P.elev + .5); else if (k === 'eDn') P.elev = Math.max(-3, P.elev - .5);
    else if (k === 'sail') P.sail = Math.min(2, P.sail + 1); else if (k === 'furl') P.sail = Math.max(0, P.sail - 1);
    else if (k === 'ammo') setAmmo(ORDER[(ORDER.indexOf(P.ammo) + 1) % 3]); else if (k === 'board') { if (board) sendWave(); else startBoard(); } });
  const up = () => { if (k === 'left' || k === 'right') keys[k] = false; };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up); });
addEventListener('pointerdown', e => { audio(); if (e.pointerType === 'touch') document.body.classList.add('is-touch'); }, { capture: true });
if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('is-touch');
const VIEWS = ['Battle', 'Gunner', 'Ship', 'Free']; let view = 0;
const setView = v => { view = v; $('camb').textContent = 'View: ' + VIEWS[v]; scene.activeCamera = v === 1 ? gunCam : cam; if (v === 1) { lookYaw = lookPitch = 0; gunDir = null; } };
$('camb').addEventListener('click', () => setView((view + 1) % 4));
let drag = null;
canvas.addEventListener('pointerdown', e => { if (view === 1) drag = { x: e.clientX, y: e.clientY }; else setView(3); });
addEventListener('pointermove', e => { if (!drag || view !== 1) return;
  lookYaw += (e.clientX - drag.x) * .004; lookPitch = Math.max(-.7, Math.min(.6, lookPitch - (e.clientY - drag.y) * .004)); drag = { x: e.clientX, y: e.clientY }; });
addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('dblclick', () => { lookYaw = lookPitch = 0; });
let helpOn = true; const setHelp = on => { helpOn = on; $('help').hidden = !on; $('helpb').setAttribute('aria-pressed', on); };
$('helpb').addEventListener('click', () => setHelp(!helpOn)); setTimeout(() => { if (helpOn) setHelp(false); }, 12000);
$('boardb').addEventListener('click', startBoard); $('btest').addEventListener('click', boardTest); $('wave').addEventListener('click', sendWave); $('swiv').addEventListener('click', swivel); $('cut').addEventListener('click', cutLoose);
document.querySelectorAll('.zone').forEach(z => z.addEventListener('click', () => { if (board) board.sel = +z.dataset.z; }));
let aimOn = true; const setAim = on => { aimOn = on; $('aimb').setAttribute('aria-pressed', on); };
$('aimb').addEventListener('click', () => setAim(!aimOn));
$('wind').addEventListener('click', () => { windIdx = (windIdx + 1) % 3; $('wind').textContent = 'Wind: ' + WINDS[windIdx].name; $('sub').textContent = windSub(); });
$('snd').addEventListener('click', () => { soundOn = !soundOn; $('snd').setAttribute('aria-pressed', soundOn); audio(); });
let paused = false, last = performance.now();
document.addEventListener('visibilitychange', () => { paused = document.hidden; last = performance.now(); });

/* ================= HUD ================= */
let hud = 0;
const pct = (id, v) => { const el = $(id); el.style.width = Math.max(0, Math.min(100, v)) + '%'; };
function updateHud(off, lee) {
  updateBoardHud();
  const deg = Math.round(((P.hdg / D2R) % 360 + 360) % 360);
  $('spd').textContent = (P.spd / .5144).toFixed(1) + ' kn';
  $('hdg').textContent = deg + '° ' + COMPASS[Math.round(deg / 22.5) % 16];
  $('pos').textContent = ptName(off) + (P.sail < 2 ? ' · ' + SAILS[P.sail].name.toLowerCase() : '');
  $('mh').textContent = Math.round(P.hull) + '%' + (P.holes ? ` · leaking ${Math.round(P.flood)}%` : '');
  $('mh').className = P.hull < 40 || P.flood > 40 ? 'bad' : ''; $('mc').textContent = `${P.crew} · rig ${Math.round(P.rig)}%`;
  $('shipArrow').setAttribute('transform', `rotate(${deg})`); $('windArrow').setAttribute('transform', `rotate(${(wf / D2R + 360) % 360})`);
  const dx = E.x - P.x, dz = E.z - P.z, dist = Math.hypot(dx, dz);
  $('foeDot').setAttribute('transform', `rotate(${Math.atan2(dx, dz) / D2R})`); $('foeDot').style.opacity = E.gone ? 0 : 1;
  $('frng').textContent = E.gone ? 'sunk' : E.struck ? 'struck' : Math.round(dist) + ' m';
  pct('fh', E.hull); pct('fr', E.rig); pct('fc', E.crew / E.crew0 * 100);
  $('fhv').textContent = Math.round(E.hull) + '%'; $('frv').textContent = Math.round(E.rig) + '%'; $('fcv').textContent = E.crew;
  for (const [i, bar, lab] of [[0, 'lp', 'tp'], [1, 'ls', 'ts']]) { pct(bar, P.load[i] * 100); $(bar).className = P.load[i] >= 1 ? 'full' : '';
    $(lab).textContent = P.load[i] >= 1 ? AMMO[P.loaded[i]].name : Math.round(P.load[i] * 100) + '%'; }
  { const sd = E.gone ? 1 : (wrap(Math.atan2(E.x - P.x, E.z - P.z) - P.hdg) > 0 ? 1 : -1), si = sd < 0 ? 0 : 1, rate = P.tiltRate[si], dev = P.tilt[si] - P.tiltAvg[si];
    $('rollind').innerHTML = `Roll <b class="${rate >= 0 ? 'up' : 'dn'}">${rate >= 0 ? '▲' : '▼'}</b> ${dev >= 0 ? '+' : ''}${dev.toFixed(1)}°`; $('rollind').title = `${sd < 0 ? 'Port' : 'Starboard'} deck is ${rate >= 0 ? 'rising: shot goes higher' : 'falling: shot goes lower'}`; }
  $('elev').innerHTML = `Elev <b>${P.elev >= 0 ? '+' : ''}${P.elev.toFixed(1)}°</b>`; $('elev').title = 'Gun elevation above the horizon; your gun captains allow for the heel';
  const rp = rollOf(P, -1), rs = -rp;
  const rng = r => { const e = P.elev + r; return e < -2.9 ? 'into the sea' : '≈ ' + Math.round(rangeFor(P.ammo, Math.min(10, e))) + ' m'; };
  $('roll').innerHTML = `Heel and roll now: port <b>${rp >= 0 ? '+' : ''}${rp.toFixed(1)}°</b> (${rng(rp)}) · starboard <b>${rs >= 0 ? '+' : ''}${rs.toFixed(1)}°</b> (${rng(rs)})`;
}

/* ================= loop ================= */
const DPR = Math.min(devicePixelRatio || 1, 2);
let ema = 16, quality = 1, slow = 0, fast = 0, warm = 0;
const applyQuality = () => engine.setHardwareScalingLevel(quality / DPR);
let frameErrs = 0;
scene.onBeforeRenderObservable.add(() => { try { frame(); } catch (e) { if (frameErrs++ < 3) window.__err('Frame', e); } });
function frame() {
  const now = performance.now(), dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now;
  if (paused) return;
  t += dt;
  waveScale += (WINDS[windIdx].q - waveScale) * Math.min(1, dt * .4); setWaves(WIND_FROM, waveScale);
  wf = WIND_FROM + Math.sin(t * .05) * 5 * D2R + Math.sin(t * .13) * 2 * D2R;
  windTo.set(-Math.sin(wf), 0, -Math.cos(wf));
  smoke.gravity = windTo.scale(WINDS[windIdx].ms * .3).add(new V3(0, .25, 0));
  P.steer = (keys.left ? -1 : 0) + (keys.right ? 1 : 0);
  thinkAI(dt); watchRoll(dt);
  for (const s of SHIPS) { sailShip(s, dt);
    const crewF = Math.max(.25, Math.min(1, s.crew / (s.crew0 * .5)));
    for (let i = 0; i < 2; i++) if (s.load[i] < 1 && !s.sinking) s.load[i] = Math.min(1, s.load[i] + dt / RELOAD * crewF); }
  stepShots(dt); stepBoard(dt); aiMorale(); checkEnd(); updateAim();
  const cell = SEA / CELLS; sea.position.x = Math.round(P.x / cell) * cell; sea.position.z = Math.round(P.z / cell) * cell;
  // camera
  const dist = Math.hypot(E.x - P.x, E.z - P.z);
  if (board && view !== 3) { boardCam(dt);
  } else if (view === 0 && !E.gone) { const mx = P.x + (E.x - P.x) * .45, mz = P.z + (E.z - P.z) * .45;
    camTarget.position.copyFromFloats(mx, 9, mz);
    const across = Math.atan2(E.z - P.z, E.x - P.x), c1 = across + Math.PI / 2 + .35, c2 = across - Math.PI / 2 - .35;
    const want = Math.abs(wrap(c1 - cam.alpha)) < Math.abs(wrap(c2 - cam.alpha)) ? c1 : c2;
    cam.alpha += wrap(want - cam.alpha) * Math.min(1, dt * .5);
    cam.radius += (Math.min(520, Math.max(60, dist * .55 + 34)) - cam.radius) * Math.min(1, dt * .6);
    cam.beta += (1.4 - cam.beta) * Math.min(1, dt * .5);
  } else if (view === 1) { // gunner: standing on our deck behind the guns, eyes on her
    const wm = P.root.getWorldMatrix(), side = E.gone ? 1 : (wrap(Math.atan2(E.x - P.x, E.z - P.z) - P.hdg) > 0 ? 1 : -1);
    const eye = V3.TransformCoordinates(new V3(-side * .6, 3.1, .9), wm); gunCam.position.copyFrom(eye);
    const look = E.gone ? V3.TransformNormal(new V3(side, 0, 0), wm) : new V3(E.x, E.y + 3, E.z).subtract(eye);
    look.y = Math.max(-.2, Math.min(.2, look.y / Math.max(1, Math.hypot(look.x, look.z)))) * Math.hypot(look.x, look.z); look.normalize();
    gunDir = gunDir ? V3.Lerp(gunDir, look, Math.min(1, dt * 3)).normalize() : look;
    const yaw = Math.atan2(gunDir.x, gunDir.z) + lookYaw, pitch = Math.asin(gunDir.y) + lookPitch;
    gunCam.setTarget(eye.add(new V3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).scale(60)));
    gunCam.upVector = V3.Lerp(V3.Up(), V3.TransformNormal(V3.Up(), wm), .75).normalize(); // the horizon tilts with the deck
  } else { camTarget.position.copyFromFloats(P.x, P.y + 7, P.z);
    if (view === 2 || view === 1) { const want = Math.atan2(-Math.cos(P.hdg), -Math.sin(P.hdg)) + .55; cam.alpha += wrap(want - cam.alpha) * Math.min(1, dt * .8);
      cam.radius += (55 - cam.radius) * Math.min(1, dt * .8); } }
  if (shake > .01) { const j = new V3(rnd(1), rnd(1), rnd(1)).scale(shake * (view === 1 ? .12 : .9));
    if (view === 1) gunCam.position.addInPlace(j); else camTarget.position.addInPlace(j); shake *= Math.exp(-dt * 5); }
  skyMat.setVector3('sunDir', sunDir); skyMat.setFloat('time', t);
  seaMat.setFloat('time', t); seaMat.setArray4('waves', Array.from(waveVec));
  seaMat.setVector3('camPos', scene.activeCamera.position); seaMat.setVector3('sunDir', sunDir); seaMat.setFloat('rough', .7 + .3 * waveScale);
  if ((hud += dt) > .12) { hud = 0; const rel = wrap(wf - P.hdg); updateHud(Math.abs(rel) / D2R, rel > 0 ? -1 : 1); }
  ema = ema * .95 + engine.getDeltaTime() * .05;
  if ((warm += dt) > 4) { slow = ema > 28 ? slow + dt : 0; fast = ema < 14 ? fast + dt : 0;
    if (slow > 3 && quality < 1.75) { quality += .25; applyQuality(); slow = 0; }
    if (fast > 6 && quality > 1) { quality -= .25; applyQuality(); fast = 0; } }
}
function fit() { applyQuality(); engine.resize(); const tall = engine.getRenderWidth() < engine.getRenderHeight();
  for (const c of [cam, gunCam]) c.fovMode = tall ? B.Camera.FOVMODE_HORIZONTAL_FIXED : B.Camera.FOVMODE_VERTICAL_FIXED;
  cam.fov = tall ? 1.25 : .9; gunCam.fov = tall ? 1.45 : 1.05; }
addEventListener('resize', fit); fit();
windTo.set(-Math.sin(wf), 0, -Math.cos(wf));
randomizeWorld(); resetShip(P); resetShip(E);
for (const s of SHIPS) sailShip(s, 0);
engine.runRenderLoop(() => { try { scene.render(); } catch (e) { if (frameErrs++ < 3) window.__err('Render', e); } });
scene.executeWhenReady(() => { load.classList.add('gone'); setTimeout(() => load.remove(), 900);
  if (location.hash === '#boarding') boardTest(); else announce(); });
