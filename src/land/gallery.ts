// @ts-nocheck
// A place to look at a town kit by itself, off unless asked for: ?town=english in the address. It lays out the kit's sample
// (kit/english/sample.ts) under the raid's own morning light, lens and camera limits, and names the piece in the middle of the picture, with
// what it rests on. Arrow keys (or the buttons) go from piece to piece; dragging and the wheel turn and close in, as in a raid.
//   &beside    a few houses of the Spanish town stand on the same sand, east of the English town, to compare
//   &freecam   the camera may come down to the street
import { B, V3, C3, engine, useGPU } from '../game/core';
import { setMode } from '../game/game';
import { Q as QL } from '../render/quality';
import { LandShadows } from './shadows';
import { FREE_CAM, RAID_CAM } from './view';
import { buildTown } from './kit/buildings';
import { englishMaterials } from './kit/english/materials';
import { englishData } from './kit/english/data';
import { PIECES } from './kit/english/catalogue';
import * as SAMPLE from './kit/english/sample';

const BASIS = { port: 'Recorded at Port Royal', english: 'After English buildings of the time', guess: 'A guess' };

export function start() {
  const D2R = Math.PI / 180, scene = new B.Scene(engine), M = SAMPLE.sample(), { hAt } = M;
  scene.clearColor = new B.Color4(.62, .74, .80, 1); scene.fogMode = B.Scene.FOGMODE_EXP2; scene.fogDensity = .00055; scene.fogColor = new C3(.8, .79, .76);
  // the raid's morning (view.ts, daylight.ts)
  const az = 104 * D2R, el = 27 * D2R, dir = new V3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  const hemi = new B.HemisphericLight('ghemi', new V3(0, 1, 0), scene); hemi.intensity = .6; hemi.diffuse = new C3(.78, .82, .95); hemi.groundColor = new C3(.42, .36, .3);
  const sun = new B.DirectionalLight('gsun', dir.scale(-1), scene); sun.intensity = 1.75; sun.diffuse = new C3(1, .86, .7); sun.position = dir.scale(300);
  const cam = new B.ArcRotateCamera('gcam', -Math.PI / 2, .95, 150, new V3(-14, 3, 26), scene);
  Object.assign(cam, { minZ: .5, maxZ: 3000, fov: .8, lowerRadiusLimit: RAID_CAM.rMin, upperRadiusLimit: RAID_CAM.rMax, lowerBetaLimit: RAID_CAM.betaMin, upperBetaLimit: RAID_CAM.betaMax, wheelDeltaPercentage: .02, panningSensibility: 60 }); if (!FREE_CAM) cam.lowerRadiusLimit = 26;
  cam.attachControl(engine.getRenderingCanvas(), true);
  const pipe = new B.DefaultRenderingPipeline('gpp', true, scene, [cam]), ip = pipe.imageProcessing; pipe.samples = 4; pipe.bloomEnabled = true; pipe.bloomThreshold = .9; pipe.bloomWeight = .2;
  ip.toneMappingEnabled = true; ip.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES; ip.exposure = 1.72; ip.contrast = 1.08; ip.vignetteEnabled = true; ip.vignetteWeight = .7; ip.vignetteColor = new B.Color4(.08, .06, .1, 0); const cc = new B.ColorCurves(); cc.globalSaturation = -10; ip.colorCurvesEnabled = true; ip.colorCurves = cc;
  if (QL.cur.ssao && !/nossao/.test(location.search)) try { const ao = new B.SSAO2RenderingPipeline('gao', scene, { ssaoRatio: .5, blurRatio: .5 }, [cam], false); Object.assign(ao, { radius: 1.6, totalStrength: 1.1, base: .12, samples: 12, maxZ: 260, minZAspect: .3, expensiveBlur: false }); } catch (e) { console.warn('No ambient occlusion:', e); }

  ground(scene, M); streets(scene, M); const water = harbour(scene, M);
  const data = englishData(M), town = buildTown(scene, M, englishMaterials(scene), data), meshes = [...town.meshes], casters = [...town.casters], ready = [];
  if (/[?&]beside\b/.test(location.search)) ready.push(import('./kit/english/beside').then(m => { const q = m.spanish(scene, M); casters.push(...q.casters); q.casters.forEach(c => sg.addShadowCaster(c, false)); G.spanish = q; }));
  const sg = new LandShadows(QL.cur.shadow, sun); Object.assign(sg, { depthClamp: false, numCascades: QL.cur.cascades, lambda: .8, shadowMaxZ: 500, stabilizeCascades: true, usePercentageCloserFiltering: true, filteringQuality: B.ShadowGenerator.QUALITY_LOW, bias: .0012, normalBias: .07, darkness: .13 }); casters.forEach(m => sg.addShadowCaster(m, false));

  /* ---------- the pieces, and their names ---------- */
  const seen = new Set(), STOPS = []; for (const b of M.BUILDINGS) if (!seen.has(b.piece)) { seen.add(b.piece); STOPS.push({ piece: b.piece, x: b.x, z: b.z, ry: Math.atan2(b.dx, b.dz), size: Math.max(b.w, b.d), h: b.h }); }
  for (const p of M.THINGS) if (!seen.has(p.piece)) { seen.add(p.piece); const q = PIECES[p.piece]; STOPS.push({ piece: p.piece, x: p.x, z: p.z, ry: p.ry, size: Math.max(p.w ?? q.w, p.d ?? q.d, 5), h: q.h }); }
  const order = Object.keys(PIECES); STOPS.sort((a, b) => order.indexOf(a.piece) - order.indexOf(b.piece));
  const box = document.createElement('div'); box.id = 'gallery'; box.innerHTML = '<button aria-label="Previous piece">‹</button><div><b></b><i></i><p></p></div><button aria-label="Next piece">›</button>'; document.body.appendChild(box);
  const css = document.createElement('style'); css.textContent = '#gallery{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:40;display:flex;align-items:center;gap:10px;width:min(620px,calc(100vw - 20px));padding:10px 12px;background:rgba(18,16,14,.72);color:#f3ead8;border-radius:10px;font:15px/1.35 Spectral,Georgia,serif}#gallery>div{flex:1}#gallery b{font-size:17px;margin-right:10px}#gallery i{opacity:.75;font-size:13.5px}#gallery p{margin:3px 0 0}#gallery button{width:40px;height:44px;border:0;border-radius:8px;background:rgba(255,255,255,.10);color:inherit;font-size:24px;cursor:pointer}#gallery button:focus-visible{outline:2px solid #e8c27a}'; document.head.appendChild(css);
  const [title, basis, note] = ['b', 'i', 'p'].map(q => box.querySelector(q)); let at = -1;
  const say = (t, i, p) => { title.textContent = t; basis.textContent = i; note.textContent = p; };
  function go(i, near = false) { at = (i + STOPS.length) % STOPS.length; const s = STOPS[at], q = PIECES[s.piece]; say(q.title, BASIS[q.basis], q.note); cam.target.set(s.x, Math.max(0, hAt(s.x, s.z)) + (s.h || 1) * .5, s.z); cam.alpha = Math.PI / 2 - s.ry + .5; cam.beta = 1.02; cam.radius = Math.max(cam.lowerRadiusLimit, s.size * (near ? 1.6 : 2.4) + 12); }
  const [prev, next] = box.querySelectorAll('button'); prev.onclick = () => go(at - 1); next.onclick = () => go(at + 1); addEventListener('keydown', e => { if (e.key === 'ArrowRight') go(at + 1); if (e.key === 'ArrowLeft') go(at - 1); });
  say('An English port, 1660 to 1692', 'The whole kit', 'The arrows go from piece to piece. Drag to turn, scroll to close in.');

  setMode('land'); document.body.classList.add('on-land', 'gallery'); let t = 0; scene.onBeforeRenderObservable.add(() => { t += Math.min(.05, engine.getDeltaTime() / 1000); water(t); }); engine.runRenderLoop(() => scene.render());
  const G = { scene, cam, town, data, M, STOPS, go, meshes, PIECES, all: Promise.all(ready), V: { scene, cam } }; window.__land = G; return G;
}

/** Trodden sand in the streets, looser and paler in the yards, wet along the shore. */
function ground(scene, M) {
  const { bounds: Bd, hAt, STREETS } = M, st = 1.6, nx = Math.round((Bd.x1 - Bd.x0) / st), nz = Math.round((Bd.z1 - Bd.z0) / st), p = [], n = [], c = [], u = [], I = [], street = (x, z) => { let m = 1e9; for (const s of STREETS) { const d = s.x != null ? Math.max(Math.abs(x - s.x) - s.w / 2, s.z0 - z, z - s.z1) : Math.max(Math.abs(z - s.z) - s.w / 2, s.x0 - x, x - s.x1); m = Math.min(m, d); } return m; };
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = Bd.x0 + i * st, z = Bd.z0 + j * st, h = hAt(x, z), e = .6, ax = (hAt(x + e, z) - hAt(x - e, z)) / (2 * e), az = (hAt(x, z + e) - hAt(x, z - e)) / (2 * e), l = Math.hypot(ax, 1, az);
    const w = .5 + .5 * Math.sin(x * .21 + Math.sin(z * .17) * 2) * Math.sin(z * .19 + Math.sin(x * .13) * 2), f = .5 + .5 * Math.sin(x * 1.3 + z * .7) * Math.sin(z * 1.1 - x * .4), road = Math.max(0, Math.min(1, .5 - street(x, z) / 2.4)), wet = Math.max(0, Math.min(1, (.55 - h) / .6));
    const k = (.84 + .16 * w + .06 * f) * (1 - .14 * road) * (1 - .42 * wet), g = Math.sin(x * 2.9 + z * 1.3) * Math.sin(z * 3.7 - x * 1.9) * .05, q = [k * (.98 - .10 * road + g), k * (.93 - .11 * road + g), k * (.86 - .10 * road + g)]; p.push(x, h, z); n.push(-ax / l, 1 / l, -az / l); c.push(...q, 1); u.push(x / 5, z / 5); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; I.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); }
  const m = new B.Mesh('gground', scene), d = new B.VertexData(); Object.assign(d, { positions: p, normals: n, colors: c, uvs: u, indices: I }); d.applyToMesh(m); const mt = new B.StandardMaterial('ggroundM', scene); mt.diffuseTexture = new B.Texture('./textures/land/ground_sand.webp', scene); mt.diffuseTexture.anisotropicFilteringLevel = 8; mt.specularColor = new C3(0, 0, 0); mt.backFaceCulling = false; mt.diffuseColor = new C3(.92, .92, .92); m.material = mt; m.receiveShadows = true; return m; }

/** The streets: sand trodden brown, with the ruts of the drays down the middle, laid just over the ground and fading into it. */
function streets(scene, M) { const p = [], n = [], c = [], u = [], I = [], U = [-1.12, -.9, -.62, -.36, -.27, -.18, 0, .18, .27, .36, .62, .9, 1.12], RUT = [1.08, 1.02, 1, .98, .80, .98, .95, .98, .80, .98, 1, 1.02, 1.08];
  for (const s of M.STREETS) { const along = s.x == null, a0 = along ? s.x0 : s.z0, a1 = along ? s.x1 : s.z1, N = Math.ceil((a1 - a0) / 1.5), k0 = p.length / 3;
    for (let i = 0; i <= N; i++) { const a = a0 + (a1 - a0) * i / N, end = Math.min(1, i / 4, (N - i) / 4), sway = .35 * Math.sin(a * .16 + a0), wd = s.w / 2 * (1 + .10 * Math.sin(a * .37) + .06 * Math.sin(a * .9)); U.forEach((q, j) => { const o = q * wd + (Math.abs(q) < .5 ? sway : 0), x = along ? a : s.x + o, z = along ? s.z + o : a, d = .5 + .5 * Math.sin(a * .33 + q * 2) * Math.sin(a * .11 + 1), e = .86 + .14 * Math.sin(a * 1.1 + q * 5), v = RUT[j] * (.94 + .12 * d) * 1.18; p.push(x, M.hAt(x, z) + (along ? .035 : .03), z); n.push(0, 1, 0); c.push(v, v * .97, v * .92, Math.abs(q) > 1 ? 0 : (Math.abs(q) > .8 ? .5 : .82) * end * e); u.push(x / 4, z / 4); }); }
    for (let i = 0; i < N; i++) for (let j = 0; j < U.length - 1; j++) { const a = k0 + i * U.length + j, b = a + U.length; I.push(a, b, b + 1, a, b + 1, a + 1); } }
  const m = new B.Mesh('gstreets', scene), d = new B.VertexData(); Object.assign(d, { positions: p, normals: n, colors: c, uvs: u, indices: I }); d.applyToMesh(m); m.hasVertexAlpha = true; m.receiveShadows = true; const mt = new B.StandardMaterial('gstreetsM', scene); mt.diffuseTexture = new B.Texture('./textures/land/ground_wet.webp', scene); mt.diffuseTexture.anisotropicFilteringLevel = 8; mt.specularColor = new C3(0, 0, 0); mt.backFaceCulling = false; mt.zOffset = -1; m.material = mt; }

/** Harbour water: a still sheet coloured by its depth, a ripple drifting over it. Only for the gallery; a raid has the battle's sea. */
function harbour(scene, M) {
  const S = 1500, N = 150, { hAt } = M, m = B.MeshBuilder.CreateGround('gwater', { width: S, height: S, subdivisions: N, updatable: true }, scene), P = m.getVerticesData('position'), c = [];
  for (let i = 0; i < P.length; i += 3) { for (const k of [0, 2]) { const a = Math.abs(P[i + k]) / (S / 2); P[i + k] = Math.sign(P[i + k]) * (a < .6 ? a * 380 : 228 + (a - .6) * 1800); } const x = P[i], z = P[i + 2] + 40; P[i + 2] = z; const d = Math.max(0, -hAt(x, z)), k = Math.exp(-d * .9), e = Math.exp(-d * .28); c.push(.03 + .34 * k + .10 * e, .30 + .28 * k + .22 * e, .40 + .16 * k + .16 * e, 1 - .55 * Math.exp(-d * 1.6)); }
  m.setVerticesData('position', P); m.setVerticesData('color', c); m.position.y = M.SEA; m.hasVertexAlpha = true; m.alphaIndex = 1;
  const T = new B.DynamicTexture('gripple', { width: 256, height: 256 }, scene, true), g = T.getContext(), im = g.createImageData(256, 256), W = Array.from({ length: 14 }, (_, i) => [Math.round(Math.sin(i * 2.4) * (3 + i)), Math.round(Math.cos(i * 1.7) * (3 + i)), i * 1.3, 1 / (2 + i * .4)]); for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { let ax = 0, az = 0; for (const [a, b, f, k] of W) { const v = Math.cos((a * i + b * j) / 256 * 6.2832 + f) * k * .05; ax += a * v; az += b * v; } const l = Math.hypot(ax, az, 1.6), q = (j * 256 + i) * 4; im.data[q] = 127 + ax / l * 127; im.data[q + 1] = 127 + az / l * 127; im.data[q + 2] = 127 + 1.6 / l * 127; im.data[q + 3] = 255; } g.putImageData(im, 0, 0); T.update(); T.uScale = T.vScale = 70;
  const w = new B.StandardMaterial('gwaterM', scene); if (!useGPU) w.bumpTexture = T; w.specularColor = new C3(.35, .33, .28); w.specularPower = 90; w.alpha = .97; w.backFaceCulling = false; m.material = w; m.receiveShadows = true; return t => { T.uOffset = t * .012; T.vOffset = t * .007; }; }
