// @ts-nocheck
// The raid's picture: its own Babylon scene with the cove, the town at dawn, the sea, palms, jungle and scrub, every man
// as a thin instance, the townsfolk running, crew colours, musket smoke, the church bell, and the selection marks.
// Reads the simulation (W) and never changes it. Everything is made on first use (initView), so the naval game starts
// without a second scene and ocean.
import { B, V3, C3, engine, useGPU } from '../game/core';
import { actx, noise, soundOn } from '../game/fx';
import { OceanGPU } from '../render/oceanGPU';
import { PAL_UNIFORMS, DAY_PAL, applyPal } from '../render/palette';
import { hAt, coastD, kindAt, COVER, vn, smooth, BUILDINGS, FORTS, PLAZA, QUAY, COVE, LOOKOUT, BOUNDS, COAST } from './terrain';
import { W, live, SHIP, SWING } from './sim';
import { loadMen } from './men';
import { Anim, gaitTable } from './anim';
import { onQuay } from './nav';
/** Where a land-only model comes from. The packaged game fetches the crew and plants only when the raid opens (window.
 *  <NAME>_LOAD, so a sea battle never loads them); older pages set <NAME>_URL directly; dev serves the file. */
const assetUrl = (name, file) => Promise.resolve(window[name + '_LOAD'] ? window[name + '_LOAD']() : window[name + '_URL'] || file);

export const V: any = {};
export function initView() { if (!V.scene) Object.assign(V, create()); return V; }

function create() {
  const D2R = Math.PI / 180, rnd = (a = 1) => (Math.random() * 2 - 1) * a;
  const scene = new B.Scene(engine);
  scene.clearColor = new B.Color4(.86, .8, .74, 1);
  scene.fogMode = B.Scene.FOGMODE_EXP2; scene.fogDensity = .0008; scene.fogColor = new C3(.88, .8, .72);
  scene.skipPointerMovePicking = true;
  // dawn: the sun just up over the sea to the east, long shadows west across the town
  const SUN_AZ = 104 * D2R, SUN_EL = 15 * D2R;
  const sunDir = new V3(Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), Math.cos(SUN_AZ) * Math.cos(SUN_EL));
  const hemi = new B.HemisphericLight('lhemi', new V3(0, 1, 0), scene); hemi.intensity = .85; hemi.diffuse = new C3(.78, .82, .95); hemi.groundColor = new C3(.42, .36, .3);
  const sun = new B.DirectionalLight('lsun', sunDir.scale(-1), scene); sun.intensity = 2.1; sun.diffuse = new C3(1, .76, .52); sun.position = sunDir.scale(300);

  /* ---------- camera ---------- */
  const cam = new B.ArcRotateCamera('lcam', -Math.PI / 2, 1.05, 150, new V3(0, 4, 70), scene);
  Object.assign(cam, { minZ: .5, maxZ: 7000, fov: .8, lowerRadiusLimit: 14, upperRadiusLimit: 560, lowerBetaLimit: .25, upperBetaLimit: 1.4 });
  const pipe = new B.DefaultRenderingPipeline('lpp', true, scene, [cam]);
  pipe.samples = 4; pipe.bloomEnabled = true; pipe.bloomThreshold = .9; pipe.bloomWeight = .2;
  pipe.imageProcessing.toneMappingEnabled = true; pipe.imageProcessing.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES;
  pipe.imageProcessing.exposure = 1.3; pipe.imageProcessing.contrast = 1.08;
  pipe.imageProcessing.vignetteEnabled = true; pipe.imageProcessing.vignetteWeight = 1.4; pipe.imageProcessing.vignetteColor = new B.Color4(.08, .06, .1, 0);
  // the grade: warm, golden highlights from the low sun, cool blue-green in the shade
  { const cc = new B.ColorCurves(); cc.globalSaturation = 12; cc.highlightsHue = 35; cc.highlightsDensity = 18; cc.highlightsSaturation = 25;
    cc.shadowsHue = 200; cc.shadowsDensity = 22; cc.shadowsSaturation = 18; cc.midtonesHue = 30; cc.midtonesDensity = 6;
    pipe.imageProcessing.colorCurvesEnabled = true; pipe.imageProcessing.colorCurves = cc; }
  // the shade where things meet the ground and one another (screen-space ambient occlusion); ?nossao turns it off
  if (!/nossao/.test(location.search)) try { const ao = new B.SSAO2RenderingPipeline('lssao', scene, { ssaoRatio: .5, blurRatio: .5 }, [cam], false);
    Object.assign(ao, { radius: 1.6, totalStrength: 1.1, base: .12, samples: 12, maxZ: 260, minZAspect: .3, expensiveBlur: false }); } catch (e) { console.warn('No ambient occlusion:', e); }

  /* ---------- sky and sea ---------- */
  const sky = B.MeshBuilder.CreateSphere('lsky', { diameter: 5000, segments: 24, sideOrientation: B.Mesh.BACKSIDE }, scene);
  sky.infiniteDistance = true; sky.applyFog = false; sky.isPickable = false;
  const ocean = useGPU ? new OceanGPU(scene, sky, sunDir) : null;
  if (!ocean) { // WebGL: the shared GLSL sky, and a plain sheet of water
    const sm = new B.ShaderMaterial('lskyM', scene, { vertex: 'sky', fragment: 'sky' }, { attributes: ['position'], uniforms: ['worldViewProjection', 'sunDir', 'time', ...PAL_UNIFORMS] });
    applyPal(sm, DAY_PAL); sm.backFaceCulling = false; sm.disableDepthWrite = true; sky.material = sm; sm.setVector3('sunDir', sunDir); sm.setFloat('time', 0);
    const water = B.MeshBuilder.CreateGround('lwater', { width: 6000, height: 6000 }, scene); water.position.y = .05;
    const wm = new B.StandardMaterial('lwaterM', scene); wm.diffuseColor = new C3(.1, .3, .36); wm.specularColor = new C3(.7, .55, .4); wm.specularPower = 110; wm.alpha = .92;
    water.material = wm; water.isPickable = false; }
  const windTo = new V3(-.4, 0, .9).normalize(); // a land breeze will not come until the day warms: a light onshore air

  /* ---------- morning mist: soft sheets lying low in the hollows, drifting, thinning as the day comes on ---------- */
  const mist = (() => { const N = 128, t = new B.DynamicTexture('lmistT', { width: N, height: N }, scene, true), g = t.getContext(), im = g.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const dx = i / N - .5, dz = j / N - .5, r = Math.hypot(dx, dz) * 2, k = (j * N + i) * 4;
      const n = vn(i * .08, j * .08) * .6 + vn(i * .2 + 3, j * .2) * .4; im.data[k] = 238; im.data[k + 1] = 232; im.data[k + 2] = 222; im.data[k + 3] = Math.max(0, (1 - r) * (n * 1.3 - .25)) * 255; }
    g.putImageData(im, 0, 0); t.update(); t.hasAlpha = true;
    const m = new B.StandardMaterial('lmistM', scene); m.diffuseTexture = t; m.useAlphaFromDiffuseTexture = true; m.disableLighting = true; m.emissiveColor = new C3(1, .97, .92); m.backFaceCulling = false; m.alpha = .5;
    const plane = B.MeshBuilder.CreatePlane('lmist', { size: 1 }, scene); plane.rotation.x = Math.PI / 2; plane.bakeCurrentTransformIntoVertices(); plane.material = m; plane.isPickable = false;
    let s3 = 5; const q = () => (s3 = (s3 * 16807) % 2147483647) / 2147483647; const L = [];
    for (let i = 0; i < 4000 && L.length < 70; i++) { const x = BOUNDS.x0 + q() * (BOUNDS.x1 - BOUNDS.x0), z = BOUNDS.z0 + q() * (BOUNDS.z1 - BOUNDS.z0), h = hAt(x, z);
      const low = h > -1 && h < 9 && (kindAt(x, z) === 3 || kindAt(x, z) === 4 || coastD(x, z) < 30 && coastD(x, z) > -40);
      if (!low) continue; const sc = 60 + q() * 90; L.push({ x, z, y: Math.max(0, h) + 3 + q() * 5, s: sc, a: q() * 6.28 }); }
    const buf = new Float32Array(L.length * 16); plane.thinInstanceSetBuffer('matrix', buf, 16, false); plane.thinInstanceCount = L.length; plane.alwaysSelectAsActiveMesh = true;
    return { plane, m, L, buf }; })();

  /* ---------- the land ---------- */
  // coloured by what grows there (terrain.kindAt), blended over a few metres so the edges are soft
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const GX = (BOUNDS.x0 + BOUNDS.x1) / 2, GZ = (BOUNDS.z0 + BOUNDS.z1) / 2, GW = BOUNDS.x1 - BOUNDS.x0 + 320, GH = BOUNDS.z1 - BOUNDS.z0 + 320;
  const ground = B.MeshBuilder.CreateGround('lground', { width: GW, height: GH, subdivisions: 400, updatable: true }, scene);
  { const p = ground.getVerticesData(B.VertexBuffer.PositionKind), col = new Float32Array(p.length / 3 * 4);
    const SAND = [.84, .78, .64], WET = [.58, .52, .42], FLOOR = [.5, .5, .4], GRASS = [.4, .45, .23], DRY = [.58, .54, .34], JUNGLE = [.16, .25, .1], SWAMP = [.2, .24, .14], DIRT = [.6, .52, .4], TRACK = [.62, .53, .4];
    const KC = [FLOOR, SAND, GRASS, JUNGLE, SWAMP, DIRT, TRACK], O = [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]];
    for (let i = 0; i < p.length; i += 3) { const x = p[i] + GX, z = p[i + 2] + GZ; p[i] = x; p[i + 2] = z; const h = hAt(x, z); p[i + 1] = h;
      const d = coastD(x, z), n = vn(x * .05, z * .05), n2 = vn(x * .21 + 7, z * .21);
      let c = [0, 0, 0]; for (const [ox, oz] of O) { const k = kindAt(x + ox, z + oz); let kc = KC[k];
        if (k === 2) kc = mix(GRASS, DRY, n * n * .8 + Math.max(0, h - 8) * .02); if (k === 1) kc = d < 3 ? mix(WET, SAND, smooth(-1, 3, d)) : SAND; if (k === 5) kc = mix(DIRT, DRY, n * .6);
        c = c.map((v, j) => v + kc[j] / O.length); }
      if (d < 0) c = mix(c, [.3, .34, .3], smooth(0, 8, -d));                       // the sea floor, darker as it deepens
      { const sl = Math.hypot(hAt(x + 2, z) - hAt(x - 2, z), hAt(x, z + 2) - hAt(x, z - 2)) / 4;   // bare rock where the hillside is steep
        if (d > 0) c = mix(c, mix([.6, .56, .48], [.48, .45, .4], n2), smooth(.5, .9, sl) * .75); }
      c = mix(c, [.7, .62, .48], 1 - smooth(PLAZA.r - 4, PLAZA.r + 2, Math.hypot(x - PLAZA.x, z - PLAZA.z)));
      for (const cv of COVER) { const r = Math.hypot(x - cv.x, z - cv.z) / cv.r; if (r < 1.15) c = mix(c, [.5, .48, .42], (1 - smooth(.75, 1.15, r)) * .8); }
      for (const f of FORTS) if (Math.abs(x - f.x) < f.w / 2 + 8 && Math.abs(z - f.z) < f.d / 2 + 8) c = mix(c, [.58, .52, .42], .7);   // the glacis, cleared and trodden
      const b = .9 + .2 * n2; const k = i / 3 * 4; col[k] = c[0] * b; col[k + 1] = c[1] * b; col[k + 2] = c[2] * b; col[k + 3] = 1; }
    ground.updateVerticesData(B.VertexBuffer.PositionKind, p); ground.setVerticesData(B.VertexBuffer.ColorKind, col);
    const nm = []; B.VertexData.ComputeNormals(p, ground.getIndices(), nm); ground.updateVerticesData(B.VertexBuffer.NormalKind, nm); ground.refreshBoundingInfo(); }
  const grain = new B.DynamicTexture('lgrain', { width: 256, height: 256 }, scene, true);
  { const g = grain.getContext(), im = g.createImageData(256, 256); for (let i = 0; i < im.data.length; i += 4) { const v = 200 + Math.random() * 55; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0); grain.update(); grain.wrapU = grain.wrapV = B.Texture.WRAP_ADDRESSMODE; grain.uScale = GW / 5; grain.vScale = GH / 5; }
  const gm = new B.StandardMaterial('lgroundM', scene); gm.diffuseTexture = grain; gm.specularColor = new C3(.03, .03, .03); ground.material = gm;
  { // a tiled bump of clods, ruts and pebbles, so the ground catches the low sun
    const N = 256, bt = new B.DynamicTexture('lbump', { width: N, height: N }, scene, true), g = bt.getContext(), im = g.createImageData(N, N);
    const hgt = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let v = 0, a = 1, f = 4 / N;
      for (let o = 0; o < 4; o++) { v += a * vn(i * f * 8 + o * 13, j * f * 8 - o * 7) ; a *= .5; f *= 2.1; } hgt[j * N + i] = v; }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const hx = hgt[j * N + (i + 1) % N] - hgt[j * N + (i + N - 1) % N], hz = hgt[((j + 1) % N) * N + i] - hgt[((j + N - 1) % N) * N + i];
      const nx = -hx * 2.2, nz = -hz * 2.2, L = Math.hypot(nx, nz, 1), k = (j * N + i) * 4; im.data[k] = (nx / L * .5 + .5) * 255; im.data[k + 1] = (nz / L * .5 + .5) * 255; im.data[k + 2] = (1 / L * .5 + .5) * 255; im.data[k + 3] = 255; }
    g.putImageData(im, 0, 0); bt.update(); bt.wrapU = bt.wrapV = B.Texture.WRAP_ADDRESSMODE; bt.uScale = GW / 9; bt.vScale = GH / 9; gm.bumpTexture = bt; gm.bumpTexture.level = .3;
    if (useGPU) gm.diffuseTexture = null; }   // WebGPU allows 16 inputs to a fragment shader: the grain gives way to the bump
  /* ---------- surf: a band of broken white water along the shore, rolling in ---------- */
  const surf = (() => { const pos = [], uv = [], idx = []; let acc = 0;
    // walk the coast, a strip from 3.5 m out to the waterline, following the shore's own turns
    const P = []; for (let i = 0; i < COAST.length - 1; i++) { const a = COAST[i], b = COAST[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(L / 3);
      for (let k = 0; k < n; k++) P.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }); }
    P.forEach((p, i) => { const q = P[Math.min(P.length - 1, i + 1)], o = P[Math.max(0, i - 1)], tx = q.x - o.x, tz = q.z - o.z, tl = Math.hypot(tx, tz) || 1;
      let nx = -tz / tl, nz = tx / tl; if (coastD(p.x + nx * 3, p.z + nz * 3) > 0) { nx = -nx; nz = -nz; }   // n points out to sea
      if (i) acc += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z);
      const w = 5 + 3 * vn(acc * .02, 3); pos.push(p.x + nx * .2, .1, p.z + nz * .2, p.x + nx * w, .07, p.z + nz * w); uv.push(acc / 23, 0, acc / 23, 1);
      if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); } });
    const vd = new B.VertexData(); vd.positions = pos; vd.indices = idx; vd.uvs = uv; const nrm = []; B.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm;
    const m = new B.Mesh('lsurf', scene); vd.applyToMesh(m); m.isPickable = false;
    const N = 256, t = new B.DynamicTexture('lsurfT', { width: N, height: 64 }, scene, true), g = t.getContext(), im = g.createImageData(N, 64);
    for (let j = 0; j < 64; j++) for (let i = 0; i < N; i++) { const v = j / 63, foam = vn(i * .09, j * .25) * .7 + vn(i * .31 + 5, j * .6) * .5,
      a = Math.max(0, foam - .42 - v * .55) * (1 - smooth(.4, 1, v)) * 1.6 + (v < .1 ? (1 - v / .1) * .35 : 0), k = (j * N + i) * 4;
      im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = Math.min(255, a * 255); }
    g.putImageData(im, 0, 0); t.update(); t.hasAlpha = true; t.wrapU = B.Texture.WRAP_ADDRESSMODE;
    const sm = new B.StandardMaterial('lsurfM', scene); sm.diffuseTexture = t; sm.useAlphaFromDiffuseTexture = true; sm.emissiveColor = new C3(.55, .55, .55); sm.specularColor = new C3(0, 0, 0); sm.backFaceCulling = false; sm.zOffset = -2;
    m.material = sm; return { m, t }; })();
  ground.receiveShadows = true; ground.isPickable = false;

  /* ---------- helpers ---------- */
  const paint = (m, c) => { m.setVerticesData(B.VertexBuffer.ColorKind, new Float32Array(m.getTotalVertices() * 4).map((_, i) => [...c, 1][i % 4])); return m; };
  const box = (w, h, d, x, y, z, c, ry = 0) => { const m = B.MeshBuilder.CreateBox('p', { width: w, height: h, depth: d }, scene); m.position.set(x, y, z); m.rotation.y = ry; m.bakeCurrentTransformIntoVertices(); return paint(m, c); };
  const solid = (name, parts, spec = .04) => { const m = B.Mesh.MergeMeshes(parts, true, true); m.name = name; const mt = new B.StandardMaterial(name + 'M', scene); mt.specularColor = new C3(spec, spec, spec); m.material = mt; m.isPickable = false; return m; };
  function instances(mesh, list, colors) { const m = new Float32Array(list.length * 16), c = colors ? new Float32Array(list.length * 4) : null;
    list.forEach((M, i) => { M.copyToArray(m, i * 16); if (c) c.set(colors[i], i * 4); });
    mesh.thinInstanceSetBuffer('matrix', m, 16, true); if (c) mesh.thinInstanceSetBuffer('color', c, 4, true); mesh.isPickable = false; return mesh; }
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  /* ---------- crew colours and the Spanish standard ---------- */
  function flagTex(team) { const t = new B.DynamicTexture('lflag' + team, { width: 128, height: 88 }, scene, true), g = t.getContext();
    if (team === 0) { g.fillStyle = '#121214'; g.fillRect(0, 0, 128, 88); g.fillStyle = '#efe9da'; g.beginPath(); g.arc(64, 36, 15, 0, 7); g.fill(); g.fillRect(56, 45, 16, 9);
      g.strokeStyle = '#efe9da'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(42, 60); g.lineTo(86, 78); g.moveTo(86, 60); g.lineTo(42, 78); g.stroke();
      g.fillStyle = '#121214'; g.beginPath(); g.arc(58, 35, 4, 0, 7); g.arc(70, 35, 4, 0, 7); g.fill(); }
    else { g.fillStyle = '#f1ede2'; g.fillRect(0, 0, 128, 88); g.strokeStyle = '#b3242c'; g.lineWidth = 10; g.lineCap = 'round';
      g.beginPath(); g.moveTo(16, 10); g.lineTo(112, 78); g.moveTo(112, 10); g.lineTo(16, 78); g.stroke(); }
    t.update(); return t; }
  const flagMats = [0, 1].map(team => { const m = new B.StandardMaterial('lflagM' + team, scene); m.diffuseTexture = flagTex(team); m.backFaceCulling = false; m.specularColor = new C3(0, 0, 0); m.emissiveColor = new C3(.15, .15, .15); return m; });
  const poleMat = new B.StandardMaterial('lpoleM', scene); poleMat.diffuseColor = new C3(.35, .26, .16); poleMat.specularColor = new C3(0, 0, 0);

  /* ---------- the town ---------- */
  // whitewashed or ochre walls, red tile roofs; the church with a bell tower; the governor's house two storeys high
  const WALLS = [[.92, .89, .82], [.9, .84, .7], [.86, .78, .62], [.88, .86, .8], [.78, .62, .5], [.74, .78, .8]], ROOF = [.62, .3, .2], DARK = [.16, .12, .1], WOOD = [.42, .3, .2];
  /** A gable roof: ridge along the longer side, overhanging the walls a little. */
  function roof(w, d, h, x, y, z, c) {
    const alongX = w >= d, L = (alongX ? w : d) / 2 + .3, S = (alongX ? d : w) / 2 + .4;
    // corners in (along, across, up) and the four faces as flat-shaded triangles
    const P = (a, b, u) => alongX ? [x + a, y + u, z + b] : [x + b, y + u, z + a];
    const tris = [[P(-L, -S, 0), P(L, -S, 0), P(L, 0, h)], [P(-L, -S, 0), P(L, 0, h), P(-L, 0, h)],
                  [P(L, S, 0), P(-L, S, 0), P(-L, 0, h)], [P(L, S, 0), P(-L, 0, h), P(L, 0, h)],
                  [P(-L, S, 0), P(-L, -S, 0), P(-L, 0, h)], [P(L, -S, 0), P(L, S, 0), P(L, 0, h)]];
    const pos = [], idx = [], uvs = []; // swapping x and z for a ridge along x mirrors the prism, so its triangles wind the other way
    tris.forEach((tr, i) => { for (const v of tr) { pos.push(...v); const a = alongX ? v[0] - x : v[2] - z, b = alongX ? v[2] - z : v[0] - x; uvs.push(a * 2, (S - Math.abs(b)) * 2.5 + (v[1] - y) * 0); }
      if (alongX) idx.push(i * 3, i * 3 + 1, i * 3 + 2); else idx.push(i * 3, i * 3 + 2, i * 3 + 1); });
    const vd = new B.VertexData(); vd.positions = pos; vd.indices = idx; vd.uvs = uvs; const nrm = []; B.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm;
    const m = new B.Mesh('roof', scene); vd.applyToMesh(m); return paint(m, c); }
  const townParts = [], roofParts = [];
  const SHUT = [[.22, .34, .26], [.2, .28, .42], [.4, .26, .16], [.5, .2, .16]];
  const THATCH = [.62, .52, .3], STONE = [.74, .69, .6], STONE2 = [.64, .6, .52];
  for (const b of BUILDINGS) { if (b.kind === 'fort') continue; const y0 = hAt(b.x, b.z) - .3, wall = WALLS[(b.id * 5) % WALLS.length], h = b.h, hut = b.kind === 'hut';
    const wc = b.kind === 'church' ? [.94, .91, .84] : b.kind === 'warehouse' ? [.7, .6, .48] : b.kind === 'customs' ? [.88, .82, .7] : hut ? [.55, .44, .3] : wall;
    townParts.push(box(b.w, h + .3, b.d, b.x, y0 + (h + .3) / 2, b.z, wc));
    roofParts.push(roof(b.w, b.d, hut ? 3.2 : b.kind === 'warehouse' ? 2 : Math.min(b.w, b.d) * .35, b.x, y0 + h + .3, b.z, hut ? THATCH : b.kind === 'warehouse' ? [.66, .4, .28] : ROOF));
    // the door, and dark windows along each wall
    const dw = b.kind === 'warehouse' ? 3.2 : b.kind === 'church' ? 2.4 : 1.3, dh = b.kind === 'warehouse' ? 3 : b.kind === 'church' ? 3.6 : hut ? 1.8 : 2.2;
    townParts.push(box(b.dx ? .12 : dw, dh, b.dz ? .12 : dw, b.x + b.dx * (b.w / 2 + .04), y0 + .3 + dh / 2, b.z + b.dz * (b.d / 2 + .04), b.kind === 'warehouse' ? WOOD : DARK));
    if (b.kind !== 'warehouse' && !hut) for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const L = sx ? b.d : b.w, n = Math.max(1, Math.floor(L / 4.5));
      for (let k = 0; k < n; k++) { const o = (k + .5) / n * L - L / 2; if (sx === b.dx && sz === b.dz && Math.abs(o) < dw) continue;
        for (const fy of b.kind === 'governor' ? [2, 5.4] : [2.1]) { const wx = b.x + sx * (b.w / 2 + .03) + (sz ? o : 0), wz = b.z + sz * (b.d / 2 + .03) + (sx ? o : 0), sc = SHUT[(b.id + k) % SHUT.length];
          townParts.push(box(sx ? .1 : .8, 1, sz ? .1 : .8, wx, y0 + fy + .3, wz, DARK));
          if (b.kind !== 'church') for (const e of [-1, 1]) townParts.push(box(sx ? .14 : .42, 1.05, sz ? .14 : .42, wx + (sz ? e * .62 : sx * .03), y0 + fy + .3, wz + (sx ? e * .62 : sz * .03), sc)); } } }
    if (b.kind === 'church') { const tx = b.x + b.w / 2 - 2.6, tz = b.z - b.d / 2 + 2.6; townParts.push(box(5, 16, 5, tx, y0 + 8, tz, [.95, .92, .85]));
      townParts.push(box(5.6, .5, 5.6, tx, y0 + 16, tz, [.85, .8, .72]), box(2, 2.4, .2, tx, y0 + 13.5, tz - 2.55, DARK));
      const cap = B.MeshBuilder.CreateCylinder('cap', { diameterTop: 0, diameterBottom: 6.4, height: 3.2, tessellation: 4 }, scene); cap.rotation.y = Math.PI / 4; cap.position.set(tx, y0 + 17.85, tz); cap.bakeCurrentTransformIntoVertices(); townParts.push(paint(cap, ROOF));
      townParts.push(box(.18, 1.6, .18, tx, y0 + 20.2, tz, DARK), box(.9, .18, .18, tx, y0 + 20.5, tz, DARK)); }
    if (b.kind === 'governor') townParts.push(box(b.dx ? 1.2 : b.w * .6, .2, b.dz ? 1.2 : b.d * .6, b.x + b.dx * (b.w / 2 + .6), y0 + 4, b.z + b.dz * (b.d / 2 + .6), WOOD)); // a balcony
  }
  /* the forts: coral-stone curtain walls with a bastion at each corner, the gate on the land side, guns in embrasures
     along the walls that face the water, a powder house in the middle */
  const fortFlags = [];
  for (const f of FORTS) { const y0 = Math.min(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, c]) => hAt(f.x + a * f.w / 2, f.z + c * f.d / 2))) - .6, h = f.h + .6, T = 2.6, G = 4.5;
    // which sides look out over the water
    const sea = s => coastD(f.x + s[0] * (f.w / 2 + 30), f.z + s[1] * (f.d / 2 + 30)) < 0;
    for (const s of [[0, -1], [0, 1], [1, 0], [-1, 0]]) { const alongX = !s[0], L = alongX ? f.w : f.d, cx = f.x + s[0] * (f.w / 2 - T / 2), cz = f.z + s[1] * (f.d / 2 - T / 2);
      const gate = s[0] === f.dx && s[1] === f.dz;
      const seg = (a, b) => { const m = (a + b) / 2, l = b - a; townParts.push(box(alongX ? l : T, h, alongX ? T : l, alongX ? f.x + m : cx, y0 + h / 2, alongX ? cz : f.z + m, STONE)); };
      if (gate) { seg(-L / 2, -G / 2); seg(G / 2, L / 2); townParts.push(box(alongX ? G : T * .4, 3.4, alongX ? T * .4 : G, cx + s[0] * T * .3, y0 + 1.7 + .6, cz + s[1] * T * .3, WOOD), box(alongX ? G + 1 : T + .2, h - 3.2, alongX ? T + .2 : G + 1, cx, y0 + 3.4 + (h - 3.4) / 2 + .6, cz, STONE)); }
      else seg(-L / 2, L / 2);
      // a parapet, and guns poking through it on a seaward wall
      { const n = Math.max(2, Math.floor(L / 3.2)); for (let k = 0; k < n; k++) { const o = ((k + .5) / n - .5) * L, len = L / n - 1.1;   // merlons, with the embrasures between
        townParts.push(box(alongX ? len : .9, 1.1, alongX ? .9 : len, alongX ? f.x + o : cx + s[0] * (T / 2 - .45), y0 + h + .55, alongX ? cz + s[1] * (T / 2 - .45) : f.z + o, STONE2)); } }
      if (sea(s) && !gate) { const n = Math.max(2, Math.round(f.guns * L / (f.w + f.d))); for (let g = 0; g < n; g++) { const o = ((g + .5) / n - .5) * (L - 8);
        const gun = B.MeshBuilder.CreateCylinder('fg', { height: 2.4, diameterTop: .3, diameterBottom: .42, tessellation: 7 }, scene); gun.rotation.set(Math.PI / 2, Math.atan2(s[0], s[1]), 0);
        gun.position.set(alongX ? f.x + o : cx + s[0] * (T / 2 + .6), y0 + h + .25, alongX ? cz + s[1] * (T / 2 + .6) : f.z + o); gun.bakeCurrentTransformIntoVertices(); townParts.push(paint(gun, [.1, .1, .1])); } } }
    for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const bs = B.MeshBuilder.CreateBox('bas', { width: 5.5, height: h + .5, depth: 5.5 }, scene); bs.rotation.y = Math.PI / 4;
      bs.position.set(f.x + a * f.w / 2, y0 + (h + .5) / 2, f.z + c * f.d / 2); bs.bakeCurrentTransformIntoVertices(); townParts.push(paint(bs, STONE));
      // a garita on the point of each bastion: the round stone sentry box with its domed cap
      const gx = f.x + a * (f.w / 2 + 2.6), gz = f.z + c * (f.d / 2 + 2.6), gy = y0 + h + .5;
      const gb = B.MeshBuilder.CreateCylinder('gar', { diameter: 1.5, height: 2.1, tessellation: 10 }, scene); gb.position.set(gx, gy + 1.05, gz); gb.bakeCurrentTransformIntoVertices(); townParts.push(paint(gb, STONE));
      const gd = B.MeshBuilder.CreateSphere('gard', { diameter: 1.7, segments: 6, slice: .5 }, scene); gd.position.set(gx, gy + 2.1, gz); gd.bakeCurrentTransformIntoVertices(); townParts.push(paint(gd, STONE2));
      townParts.push(box(.25, .7, .25, gx + a * .7, gy + 1.3, gz + c * .7, DARK)); }
    townParts.push(box(f.w - 2 * T, .4, f.d - 2 * T, f.x, y0 + h - 1.4, f.z, [.6, .55, .46]));                 // the terreplein, where the guns stand
    if (f.w > 15 && f.d > 15) { townParts.push(box(6, 3, 5, f.x, y0 + h + .1, f.z, [.82, .78, .7])); townParts.push(roof(6, 5, 1.6, f.x, y0 + h + 1.6, f.z, ROOF)); }
    // the King's colours over the bastion nearest the sea
    const pole = B.MeshBuilder.CreateCylinder('fpole', { height: 7, diameter: .12, tessellation: 5 }, scene); pole.material = poleMat; pole.isPickable = false;
    const fx = f.x + (sea([1, 0]) ? 1 : -1) * f.w / 2, fz = f.z + (sea([0, -1]) ? -1 : 1) * f.d / 2; pole.position.set(fx, y0 + h + 4, fz);
    const cloth = B.MeshBuilder.CreatePlane('fcloth', { width: 2, height: 1.36 }, scene); cloth.material = flagMats[1]; cloth.parent = pole; cloth.position.set(1.05, 2.6, 0); cloth.isPickable = false;
    fortFlags.push({ f, pole, cloth }); }
  // the quay: planking on piles out into the harbour, and a well in the plaza
  for (let z = QUAY.z0; z < QUAY.z1; z += 4) townParts.push(box(.35, 4, .35, QUAY.x - QUAY.w / 2 + .3, -1, z, WOOD), box(.35, 4, .35, QUAY.x + QUAY.w / 2 - .3, -1, z, WOOD));
  townParts.push(box(QUAY.w, .35, QUAY.z1 - QUAY.z0 + 2, QUAY.x, 1.1, (QUAY.z0 + QUAY.z1) / 2, [.5, .38, .26]));
  { const wy = hAt(PLAZA.x, PLAZA.z); const well = B.MeshBuilder.CreateCylinder('well', { diameter: 2.4, height: 1, tessellation: 12 }, scene); well.position.set(PLAZA.x, wy + .4, PLAZA.z); well.bakeCurrentTransformIntoVertices(); townParts.push(paint(well, [.7, .66, .6])); }
  const town = solid('ltown', townParts); town.receiveShadows = true; town.material.backFaceCulling = false;
  const roofs = solid('lroofs', roofParts); roofs.receiveShadows = true; roofs.material.backFaceCulling = false;
  { // lime plaster: faint mottling and streaks
    const N = 128, t = new B.DynamicTexture('lplaster', { width: N, height: N }, scene, true), g = t.getContext(), im = g.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const v = 220 + 35 * (vn(i * .07, j * .07) * .6 + vn(i * .3, j * .05 + 9) * .4) - (j > N * .85 ? (j - N * .85) * 1.6 : 0), k = (j * N + i) * 4;
      im.data[k] = im.data[k + 1] = im.data[k + 2] = Math.max(0, Math.min(255, v)); im.data[k + 3] = 255; }
    g.putImageData(im, 0, 0); t.update(); town.material.diffuseTexture = t; town.material.diffuseColor = new C3(1.05, 1.05, 1.05); }
  { // barrel tiles: rounded courses running down the slope, a shadow line at each course
    const N = 64, t = new B.DynamicTexture('ltiles', { width: N, height: N }, scene, true), g = t.getContext(), im = g.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = (i % 16) / 16, w = (j % 32) / 32, k = (j * N + i) * 4;
      const v = 140 + 115 * Math.sin(Math.PI * u) * (w < .12 ? .55 : 1) + 18 * (vn(i * .3, j * .3) - .5); im.data[k] = im.data[k + 1] = im.data[k + 2] = Math.max(0, Math.min(255, v)); im.data[k + 3] = 255; }
    g.putImageData(im, 0, 0); t.update(); t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE; roofs.material.diffuseTexture = t; roofs.material.diffuseColor = new C3(1.15, 1.15, 1.15); }

  /* ---------- rocks, scrub, palms, jungle, mangrove ---------- */
  const bush = B.MeshBuilder.CreateIcoSphere('lbush', { radius: 1, subdivisions: 1, flat: true }, scene);
  const bm = new B.StandardMaterial('lbushM', scene); bm.specularColor = new C3(0, 0, 0); bush.material = bm;
  const crown = B.MeshBuilder.CreateIcoSphere('lcrown', { radius: 1, subdivisions: 1, flat: true }, scene);
  const cm = new B.StandardMaterial('lcrownM', scene); cm.specularColor = new C3(0, 0, 0); crown.material = cm;
  const stem = B.MeshBuilder.CreateCylinder('lstem', { height: 1, diameterTop: .5, diameterBottom: .9, tessellation: 5 }, scene); stem.position.y = .5; stem.bakeCurrentTransformIntoVertices();
  const sm2 = new B.StandardMaterial('lstemM', scene); sm2.diffuseColor = new C3(.36, .3, .22); sm2.specularColor = new C3(0, 0, 0); stem.material = sm2;
  const rock = B.MeshBuilder.CreateIcoSphere('lrock', { radius: 1, subdivisions: 1, flat: true }, scene);
  const rm = new B.StandardMaterial('lrockM', scene); rm.diffuseColor = new C3(.55, .52, .46); rm.specularColor = new C3(.05, .05, .05); rock.material = rm;
  const clearOf = (x, z, pad) => !BUILDINGS.some(b => Math.abs(x - b.x) < b.w / 2 + pad + (b.kind === 'fort' ? 8 : 0) && Math.abs(z - b.z) < b.d / 2 + pad + (b.kind === 'fort' ? 8 : 0))
    && !COVER.some(c => Math.hypot(x - c.x, z - c.z) < c.r + 2) && Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) > 14 && Math.hypot(x - COVE.x, z - COVE.z - 18) > 28 && Math.hypot(x - PLAZA.x, z - PLAZA.z) > PLAZA.r + 2;
  const Q = (s, sy, x, y, z, ry = r() * 6) => B.Matrix.Compose(new V3(s, sy, s), B.Quaternion.FromEulerAngles(0, ry, 0), new V3(x, y, z));
  const rx0 = BOUNDS.x0 - 120, rxw = BOUNDS.x1 - BOUNDS.x0 + 240, rz0 = BOUNDS.z0 - 120, rzw = BOUNDS.z1 - BOUNDS.z0 + 240;
  { const bl = [], bc = [], rl = [], cl = [], cc = [], tl = [];
    for (const cv of COVER) { const n = Math.round(cv.r * cv.r * .09);
      for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * cv.r, x = cv.x + Math.cos(a) * d, z = cv.z + Math.sin(a) * d, y = hAt(x, z), s = .6 + r() * 1.6;
        rl.push(B.Matrix.Compose(new V3(s * (1 + r()), s * (.5 + r() * .5), s * (1 + r())), B.Quaternion.FromEulerAngles(0, r() * 6, 0), new V3(x, y - .2 * s, z))); } }
    // the jungle: a broken canopy of broadleaf crowns on short trunks, thick undergrowth beneath, darker in the hollows
    for (let i = 0; i < 8000 && cl.length < 2800; i++) { const x = rx0 + r() * rxw, z = rz0 + r() * rzw; if (kindAt(x, z) !== 3 || !clearOf(x, z, 3)) continue;
      const y = hAt(x, z), s = 3 + r() * 2.6, ht = 5 + r() * 6;
      tl.push(B.Matrix.Compose(new V3(1, ht, 1), B.Quaternion.Identity(), new V3(x, y - .3, z)));
      cl.push(B.Matrix.Compose(new V3(s, s * (.55 + r() * .3), s), B.Quaternion.FromEulerAngles(0, r() * 6, 0), new V3(x, y + ht + s * .2, z)));
      const g = .7 + r() * .45; cc.push([.15 * g, (.27 + r() * .06) * g, .1 * g, 1]); }
    for (let i = 0; i < 8000 && bl.length < 3000; i++) { const x = rx0 + r() * rxw, z = rz0 + r() * rzw, k = kindAt(x, z); if ((k !== 3 && !(k === 2 && r() < .08)) || !clearOf(x, z, 2)) continue;
      const s = 1 + r() * 1.8; bl.push(Q(s, s * (.6 + r() * .5), x, hAt(x, z) + .3 * s, z)); const g = .7 + r() * .5; bc.push([.17 * g, .28 * g, .12 * g, 1]); }
    // mangrove: low, dense, dark thickets standing in the shallows of the lagoon
    for (let i = 0; i < 6000 && bl.length < 3300; i++) { const x = rx0 + r() * rxw, z = rz0 + r() * rzw; if (kindAt(x, z) !== 4) continue;
      const s = 1.6 + r() * 1.6; bl.push(Q(s, s * .55, x, Math.max(hAt(x, z), -.2) + s * .5, z)); const g = .7 + r() * .4; bc.push([.12 * g, .2 * g, .1 * g, 1]); }
    instances(bush, bl, bc); instances(rock, rl); instances(crown, cl, cc); instances(stem, tl); }
  const palm = (() => { const parts = [];
    const trunk = B.MeshBuilder.CreateCylinder('pt', { height: 9, diameterTop: .28, diameterBottom: .5, tessellation: 7 }, scene); trunk.position.y = 4.5; trunk.bakeCurrentTransformIntoVertices(); parts.push(paint(trunk, [.45, .37, .27]));
    for (let i = 0; i < 9; i++) { const f = B.MeshBuilder.CreateBox('pf', { width: .9, height: .05, depth: 4.4 }, scene);
      f.setPivotPoint(new V3(0, 0, -2.2)); f.position.set(0, 9, 2.2); f.rotation.set(.4 + (i % 3) * .18, i / 9 * 6.283, 0); f.bakeCurrentTransformIntoVertices(); parts.push(paint(f, [.26, .38, .16])); }
    return solid('lpalm', parts, 0); })();
  { const pl = [];   // coconut palms along the beaches, and a few about the open ground and the town's edge
    for (let i = 0; i < 9000 && pl.length < 700; i++) { const x = rx0 + r() * rxw, z = rz0 + r() * rzw, k = kindAt(x, z), d = coastD(x, z);
      if (!(k === 1 && d > 4 && r() < .55 || k === 2 && r() < .05 || k === 5 && r() < .015) || !clearOf(x, z, 4)) continue;
      const s = .8 + r() * .45; pl.push(B.Matrix.Compose(new V3(s, s, s), B.Quaternion.FromEulerAngles((r() - .5) * .35, r() * 6, (r() - .5) * .35), new V3(x, hAt(x, z) - .2, z))); }
    instances(palm, pl); }
  /* ---------- the modelled plants (Quaternius nature pack): palms, broadleaf trees at the jungle's edge, ferns, mangrove,
     mossy rocks. The block crowns above fill the jungle's depths, where nobody looks closely. ---------- */
  const edge = (x, z, k, d = 9) => [[d, 0], [-d, 0], [0, d], [0, -d]].some(([a, b]) => kindAt(x + a, z + b) !== k);
  assetUrl('PLANTS', './models/plants.glb').then(u => B.LoadAssetContainerAsync(u, scene, { pluginExtension: '.glb' })).then(c => {
    c.addAllToScene(); const pm = new B.StandardMaterial('plantM', scene); pm.specularColor = new C3(.03, .03, .03); pm.backFaceCulling = false;
    const M = {}; for (const m of c.meshes) { if (!m.getTotalVertices()) continue; m.setParent(null); m.bakeCurrentTransformIntoVertices();
      const col = m.getVerticesData(B.VertexBuffer.ColorKind); if (col) { for (let i = 0; i < col.length; i++) if (i % 4 !== 3) col[i] = Math.pow(col[i], 1 / 2.2); m.setVerticesData(B.VertexBuffer.ColorKind, col); }
      m.material = pm; m.isPickable = false; M[m.name] = m; }
    let s2 = 99; const q = () => (s2 = (s2 * 16807) % 2147483647) / 2147483647; const L = {};
    const add = (name, x, z, sc, tilt = 0) => (L[name] ||= []).push(B.Matrix.Compose(new V3(sc, sc, sc), B.Quaternion.FromEulerAngles((q() - .5) * tilt, q() * 6.283, (q() - .5) * tilt), new V3(x, hAt(x, z) - .15, z)));
    let n = { palm: 0, tree: 0, fern: 0, man: 0, rock: 0 };
    for (let i = 0; i < 60000; i++) { const x = rx0 + q() * rxw, z = rz0 + q() * rzw, k = kindAt(x, z);
      if (k === 0) continue; const d = coastD(x, z);
      if ((k === 1 && d > 5 && q() < .35 || k === 2 && q() < .03 || k === 5 && q() < .01) && n.palm < 520 && clearOf(x, z, 4)) { add('palm' + (1 + Math.floor(q() * 3)), x, z, .55 + q() * .3, .25); n.palm++; continue; }
      if (k === 3 && n.tree < 460 && (edge(x, z, 3) ? q() < .5 : q() < .04) && clearOf(x, z, 4)) { add('tree' + (1 + Math.floor(q() * 4)), x, z, .7 + q() * .6); n.tree++; continue; }
      if ((k === 3 && edge(x, z, 3, 14) || k === 2 && q() < .15 && !edge(x, z, 2, 20)) && n.fern < 1800 && clearOf(x, z, 2)) { add(q() < .6 ? 'fern' + (1 + Math.floor(q() * 3)) : 'bush' + (1 + Math.floor(q() * 2)), x, z, .7 + q() * .7); n.fern++; continue; }
      if (k === 4 && n.man < 300) { add('mangrove', x, z, .7 + q() * .5); n.man++; continue; }
      if (hAt(x, z) > 14 && k !== 6 && q() < .05 && n.rock < 220 && clearOf(x, z, 3)) { add('rock' + (1 + Math.floor(q() * 3)), x, z, .7 + q() * 1.2, .6); n.rock++; } }
    for (const cv of COVER) for (let i = 0; i < 8; i++) { const a = q() * 6.283, rr = Math.sqrt(q()) * cv.r; add('rock' + (1 + Math.floor(q() * 3)), cv.x + Math.cos(a) * rr, cv.z + Math.sin(a) * rr, .8 + q() * 1.4, .6); }
    for (const name in M) { const m = M[name]; if (!L[name]) { m.setEnabled(false); continue; } instances(m, L[name]);
      m.receiveShadows = true; if (!/fern|bush|mangrove|rock/.test(name)) sg.addShadowCaster(m, false); }
    palm.setEnabled(false);
  }).catch(e => console.warn('Plants not loaded for the raid:', e));
  /* ---------- the ship's boats ----------
     A hull with pointed bow (+z) and square stern, two thwarts; the oars are separate meshes: lying shipped along the
     thwarts, or out at the rowlocks sweeping with the stroke. Drawn from W.skiffs (boats.ts) once it has entries;
     until then five boats lie drawn up in the cove. */
  // her frame as boats.ts: 6.6 m long (stern -3.3, stem +3.3), 1.9 m beam, bottom boards .18 and thwarts .5 above the
  // waterline she rests at (s.y); the keel .2 below it
  const BOAT_MAX = 24, OAR_MAX = BOAT_MAX * 8, SEAT_TOP = .5, OARC = [.55, .45, .3];
  const boat = (() => { const H = [.34, .23, .15], IN = [.52, .4, .28], RAIL = [.42, .3, .2], parts = [];
    parts.push(box(1.62, .1, 5.5, 0, -.15, -.55, H), box(.1, .84, 5.4, .9, .21, -.6, H), box(.1, .84, 5.4, -.9, .21, -.6, H), box(1.9, .84, .1, 0, .21, -3.27, H));
    for (const sd of [1, -1]) { const p = box(.1, .84, 1.52, sd * .45, .21, 2.7, H, Math.atan2(-.9 * sd, 1.2)); parts.push(p); }
    parts.push(box(.9, .1, 1.1, 0, -.15, 2.6, H), box(.13, .98, .13, 0, .27, 3.28, H));                 // the bottom under her bow, the stem
    parts.push(box(1.56, .04, 5.2, 0, .16, -.5, IN));                                                       // bottom boards
    for (const dz of [-1.55, -.5, .55, 1.6]) parts.push(box(1.76, .07, .26, 0, SEAT_TOP - .035, dz, IN)); // thwarts
    parts.push(box(1.7, .07, .62, 0, SEAT_TOP - .035, -2.85, IN), box(.9, .07, .4, 0, SEAT_TOP - .035, 2.55, IN));   // stern sheets, bow seat
    parts.push(box(.12, .07, 5.4, .9, .66, -.6, RAIL), box(.12, .07, 5.4, -.9, .66, -.6, RAIL), box(1.9, .07, .12, 0, .66, -3.27, RAIL));   // gunwales, transom cap
    return solid('lboat', parts, .05); })();
  const shipped = solid('lboatoars', [box(.08, .06, 4.4, .42, .56, -.3, OARC), box(.08, .06, 4.4, -.42, .56, -.3, OARC), box(.08, .06, 4.4, .2, .62, -.1, OARC)], .05);
  // one oar, pivoting at its rowlock (the origin): the loom inboard (-x) to the oarsman's hands, the blade outboard (+x)
  const oarMesh = solid('loar', [box(4.2, .055, .065, .8, 0, 0, OARC), box(.8, .025, .18, 2.55, 0, 0, [.5, .4, .27]), box(.3, .065, .075, -1.15, 0, 0, [.4, .3, .2])], .05);
  const HB = new Float32Array(BOAT_MAX * 16), SB = new Float32Array(BOAT_MAX * 16), OB = new Float32Array(OAR_MAX * 16);
  for (const [m, b] of [[boat, HB], [shipped, SB], [oarMesh, OB]]) { m.hasVertexAlpha = false; m.thinInstanceSetBuffer('matrix', b, 16, false); m.thinInstanceCount = 0; m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.receiveShadows = true; }
  const COVE_BOATS = []; for (let i = 0; i < 5; i++) { const x = COVE.x - 14 + i * 7; let z = COVE.z; while (coastD(x, z) < .4 && z < COVE.z + 80) z += .5; z += r() * 1.5;
    COVE_BOATS.push(B.Matrix.Compose(new V3(1, 1, 1), B.Quaternion.FromEulerAngles(0, rnd(.35), 0), new V3(x, Math.max(hAt(x, z), 0) + .05, z))); }
  let coveShown = false;
  function showCove() { coveShown = true; COVE_BOATS.forEach((M, i) => { M.copyToArray(HB, i * 16); M.copyToArray(SB, i * 16); });
    boat.thinInstanceCount = shipped.thinInstanceCount = COVE_BOATS.length; oarMesh.thinInstanceCount = 0;
    boat.thinInstanceBufferUpdated('matrix'); shipped.thinInstanceBufferUpdated('matrix'); }
  showCove();
  /** The stroke: boats.ts may give s.oar (radians, one stroke per turn); else the boat keeps its own steady stroke. */
  const oarPh = s => s.oar ?? s.oarPhase ?? (t * 2.5 + s.id * 1.7);
  const _bm = new B.Matrix(), _bq = new B.Quaternion(), _bp = new V3(), _one = new V3(1, 1, 1), _om = new B.Matrix(), _om2 = new B.Matrix(), _bv = new V3();
  /** A skiff's placement into _bm: at s.y with s.pitch (bow up +) from boats.ts; afloat it rides a little low and rocks
   *  on the swell (and surges with each pull), beached it lies canted on the sand. */
  function skiffPose(s) {
    const ph = t * 1.3 + s.id * 2.1, afloat = s.state !== 'beached'; let y = s.y ?? 0, pitch = -(s.pitch || 0), roll;
    if (afloat) { y += -.1 + Math.sin(ph) * .045; pitch += Math.sin(ph * .8 + 1) * .02; roll = Math.sin(ph * .9) * .035;
      const k = s.oars || 0; if (k > 0) { const o = oarPh(s); pitch += Math.cos(o) * .01 * k; } }
    else roll = s.id % 2 ? .045 : -.045;
    B.Quaternion.RotationYawPitchRollToRef(s.hdg, pitch, roll, _bq); _bp.set(s.x, y, s.z); B.Matrix.ComposeToRef(_one, _bq, _bp, _bm); }
  /** Oar i at its rowlock on one side (+1 starboard) at z in the boat (_bm): swept, its blade dipped or raised, drawn in. */
  function putOar(i, side, z, sw, el, inb) { B.Matrix.RotationYawPitchRollToRef(side > 0 ? sw : Math.PI - sw, 0, el, _om);
    _om.setTranslationFromFloats(side * (.9 - inb), .7, z); _om.multiplyToRef(_bm, _om2); _om2.copyToArray(OB, i * 16); }
  function drawSkiffs() {
    const L = W.skiffs; if (!L || !L.length) { if (!coveShown) showCove(); return; }
    coveShown = false; let nh = 0, ns = 0, no = 0;
    for (const s of L) { if (nh >= BOAT_MAX) break; skiffPose(s); _bm.copyToArray(HB, nh++ * 16);
      const k = s.oars ?? (s.state === 'rowing' ? 1 : 0);
      if (k < .5) _bm.copyToArray(SB, ns++ * 16);                                // oars lying along the thwarts
      if (k > .02) { const o = oarPh(s), sweep = -.42 * Math.cos(o) * k, elev = (-.1 - .12 * Math.sin(o)) * k + (1 - k) * .25, inb = (1 - k) * 2.4;
        // each oarsman pulls the oar on the side away from him (single-banked); without seats, two a side
        const seats = s.seats; let any = false;
        if (seats) for (const st of seats) { if (!st.row || !st.man || !st.man.alive || no >= OAR_MAX) continue; any = true; putOar(no++, st.dx > 0 ? -1 : 1, st.dz - .35, sweep, elev, inb); }
        if (!any && !seats) for (let j = 0; j < 4 && no < OAR_MAX; j++) putOar(no++, j & 1 ? -1 : 1, j < 2 ? -1.9 : .2, sweep, elev, inb); } }
    boat.thinInstanceCount = nh; shipped.thinInstanceCount = ns; oarMesh.thinInstanceCount = no;
    boat.thinInstanceBufferUpdated('matrix'); shipped.thinInstanceBufferUpdated('matrix'); oarMesh.thinInstanceBufferUpdated('matrix'); }
  /** How much higher a point of a skiff is drawn than boats.ts reckons it (the swell, the roll): added to m.y. */
  function skiffDY(s, x, z) { skiffPose(s); const dx = x - s.x, dz = z - s.z, c = Math.cos(s.hdg), sn = Math.sin(s.hdg), lz = dx * sn + dz * c;
    V3.TransformCoordinatesFromFloatsToRef(dx * c - dz * sn, 0, lz, _bm, _bv); return _bv.y - ((s.y ?? 0) + lz * Math.sin(s.pitch || 0)); }
  // dropped plunder: a sea chest
  const chest = solid('lchest', [box(1, .6, .7, 0, .3, 0, [.38, .24, .13]), box(1.04, .1, .74, 0, .62, 0, [.78, .62, .25])]); chest.setEnabled(false);

  /* ---------- the men ---------- */
  // two meshes sharing one matrix per man: the coat (tinted per man) and the rest (face, hat, breeches, musket)
  function part(kind, o, c) { const m = B.MeshBuilder['Create' + kind]('mp', o, scene); if (c) paint(m, c); return m; }
  const coatParts = (both = true) => { const t = part('Box', { width: .46, height: .64, depth: .27 }); t.position.y = 1.16; t.bakeCurrentTransformIntoVertices();
    const a1 = part('Box', { width: .12, height: .56, depth: .14 }); a1.position.set(.3, 1.12, .04); a1.bakeCurrentTransformIntoVertices(); const a2 = a1.clone(); a2.position.x = -.6; a2.bakeCurrentTransformIntoVertices(); return both ? [t, a1, a2] : [t, a2]; };
  // the right arm hangs from the shoulder (the origin); the blade from the hand: a cutlass, or a sword or bayonet for the musket men
  const SHOULDER = new V3(.3, 1.4, .04);
  const armMesh = name => { const a = part('Box', { width: .12, height: .58, depth: .14 }); a.position.y = -.27; a.bakeCurrentTransformIntoVertices();
    const m = solid(name, [a]); return m; };
  const bladeMesh = name => { const STEEL = [.82, .84, .88], HILT = [.2, .15, .1];
    const b = box(.035, .74, .07, 0, -.98, .03, STEEL), tip = box(.035, .14, .045, 0, -1.4, .045, STEEL), gd = box(.06, .05, .2, 0, -.6, .03, [.55, .45, .2]), gr = box(.05, .14, .05, 0, -.53, 0, HILT);
    const m = solid(name, [b, tip, gd, gr], .6); return m; };
  const kitParts = gun => { const legs = part('Box', { width: .34, height: .86, depth: .22 }, [.22, .2, .17]); legs.position.y = .43;
    const head = part('Sphere', { diameter: .25, segments: 5 }, [.78, .58, .44]); head.position.y = 1.61;
    const brim = part('Cylinder', { diameter: .46, height: .04, tessellation: 3 }, [.1, .09, .08]); brim.position.y = 1.72; brim.rotation.y = Math.PI / 6;
    const crown = part('Cylinder', { diameter: .24, height: .13, tessellation: 8 }, [.1, .09, .08]); crown.position.y = 1.79;
    const out = [legs, head, brim, crown]; if (gun) { const g = part('Box', { width: .05, height: 1.55, depth: .05 }, [.3, .2, .12]); g.position.set(.24, 1.05, .1); g.rotation.x = -.12; out.push(g); }
    out.forEach(m => m.bakeCurrentTransformIntoVertices()); return out; };
  function figures(name, gun, max, armed = true) { const coat = solid(name + 'C', coatParts(!armed)), kit = solid(name + 'K', kitParts(gun));
    const M = new Float32Array(max * 16), Cb = new Float32Array(max * 4);
    for (const m of [coat, kit]) { m.alwaysSelectAsActiveMesh = true; m.thinInstanceSetBuffer('matrix', M, 16, false); m.thinInstanceCount = 0; }
    coat.thinInstanceSetBuffer('color', Cb, 4, false); const F = { coat, kit, M, Cb, n: 0, max };
    if (armed) { F.arm = armMesh(name + 'A'); F.blade = bladeMesh(name + 'B'); F.AM = new Float32Array(max * 16); F.BM = new Float32Array(max * 16);
      for (const [m, buf] of [[F.arm, F.AM], [F.blade, F.BM]]) { m.alwaysSelectAsActiveMesh = true; m.thinInstanceSetBuffer('matrix', buf, 16, false); m.thinInstanceCount = 0; }
      F.arm.thinInstanceSetBuffer('color', Cb, 4, false); }
    return F; }
  // the crews and the militia carry blades in hand (cutlass, machete); musket men sling the musket and draw a sword to fight
  const MEN = figures('lmen', true, 420), BLADES = figures('lcut', false, 420), FOLK = figures('lfolk', false, 120, false);
  const figOf = u => u.type === 'crew' || u.type === 'militia' ? BLADES : MEN;
  // coats: the crews in whatever they shipped in, the Spanish soldiers in grey-white, the townsfolk and militia in homespun
  const PAL = {
    crew: [[.32, .38, .52], [.62, .2, .16], [.5, .4, .3], [.25, .3, .4], [.7, .16, .13], [.4, .3, .22], [.55, .45, .2], [.22, .22, .25]],
    bucc: [[.48, .3, .2], [.42, .26, .18], [.55, .38, .26]], soldiers: [[.9, .88, .82], [.86, .85, .8]],
    sentry: [[.6, .5, .36], [.4, .42, .5]], militia: [[.6, .5, .36], [.78, .72, .58], [.45, .4, .3], [.5, .5, .55]],
    folk: [[.86, .82, .72], [.62, .36, .3], [.4, .45, .6], [.75, .65, .45], [.5, .35, .45]] };

  /* ---------- selection and order marks ---------- */
  function discs(name, color, alpha, rad = .42) { const d = B.MeshBuilder.CreateDisc(name, { radius: rad, tessellation: 12 }, scene); d.rotation.x = Math.PI / 2; d.bakeCurrentTransformIntoVertices();
    const m = new B.StandardMaterial(name + 'M', scene); m.disableLighting = true; m.emissiveColor = color; m.alpha = alpha; m.zOffset = -4; d.material = m; d.isPickable = false; d.alwaysSelectAsActiveMesh = true;
    const buf = new Float32Array(700 * 16); d.thinInstanceSetBuffer('matrix', buf, 16, false); d.thinInstanceCount = 0; d.applyFog = false; return { d, buf, n: 0 }; }
  const SEL = discs('lsel', new C3(.95, .76, .32), .7), HOV = discs('lhov', new C3(1, 1, 1), .45), FOE = discs('lfoe', new C3(1, .38, .28), .55), GHOST = discs('lghost', new C3(1, .95, .8), .5, .5);
  const _m = new B.Matrix(), _q = new B.Quaternion(), _s = new V3(1, 1, 1), _p = new V3();
  function put(D, x, z, lift = .06) { if (D.n >= 700) return; _p.set(x, hAt(x, z) + lift, z); B.Matrix.TranslationToRef(_p.x, _p.y, _p.z, _m); _m.copyToArray(D.buf, D.n++ * 16); }
  function flush(D) { D.d.thinInstanceCount = D.n; D.d.thinInstanceBufferUpdated('matrix'); D.n = 0; }

  /* ---------- musket smoke, flashes, the bell ---------- */
  const smokeTex = new B.Texture('./textures/smoke.png', scene, false, true); smokeTex.hasAlpha = true;
  const queue = [];
  const smoke = (() => { const ps = new B.ParticleSystem('lsmoke', 5000, scene); ps.particleTexture = smokeTex;
    Object.assign(ps, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 8, endSpriteCellID: 15, spriteCellChangeSpeed: 0, spriteRandomStartCell: true,
      updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD, minLifeTime: 6, maxLifeTime: 12, minSize: .6, maxSize: 1.1, emitRate: 0, minEmitPower: 1, maxEmitPower: 1,
      minAngularSpeed: -.2, maxAngularSpeed: .2, gravity: new V3(0, .05, 0) });
    ps.addSizeGradient(0, .5); ps.addSizeGradient(.08, 2.2); ps.addSizeGradient(.4, 5); ps.addSizeGradient(1, 8);
    ps.addColorGradient(0, new B.Color4(1, 1, 1, .75)); ps.addColorGradient(.15, new B.Color4(.97, .96, .94, .38)); ps.addColorGradient(.6, new B.Color4(.95, .95, .95, .12)); ps.addColorGradient(1, new B.Color4(.95, .95, .95, 0));
    ps.addLimitVelocityGradient(0, 8); ps.addLimitVelocityGradient(.15, 1); ps.addLimitVelocityGradient(1, .6); ps.limitVelocityDamping = .9;
    ps.emitter = V3.Zero(); ps.startPositionFunction = (wm, pos, p) => { const q = queue.shift() || { x: 0, y: -50, z: 0, dx: 0, dz: 0 }; pos.set(q.x + rnd(.3), q.y + rnd(.2), q.z + rnd(.3)); p._q = q; };
    ps.startDirectionFunction = (wm, dir, p) => { const q = p._q || { dx: 0, dz: 1 }; dir.set(q.dx * (3 + Math.random() * 4) + windTo.x * .6 + rnd(.6), .3 + Math.random() * .5, q.dz * (3 + Math.random() * 4) + windTo.z * .6 + rnd(.6)); };
    ps.start(); return ps; })();
  const flash = (() => { const ps = new B.ParticleSystem('lflash', 800, scene); ps.particleTexture = smokeTex;
    Object.assign(ps, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 0, endSpriteCellID: 3, spriteRandomStartCell: true, spriteCellChangeSpeed: 0,
      updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_ADD, minLifeTime: .06, maxLifeTime: .12, minSize: .5, maxSize: .9, emitRate: 0, color1: new B.Color4(1, .75, .35, 1), color2: new B.Color4(1, .6, .25, 1), colorDead: new B.Color4(1, .4, .1, 0), minEmitPower: 0, maxEmitPower: 0 });
    ps.emitter = V3.Zero(); const fq = []; ps.fq = fq; ps.startPositionFunction = (wm, pos) => { const q = fq.shift() || { x: 0, y: -50, z: 0 }; pos.set(q.x, q.y, q.z); }; ps.start(); return ps; })();
  const ear = (x, z) => V3.Distance(new V3(x, hAt(x, z), z), cam.position);
  function musket(x, z) { if (!actx || !soundOn || !noise) return; const d = ear(x, z), at = actx.currentTime + d / 343, vol = .35 * Math.min(1, 80 / (d + 50));
    const src = actx.createBufferSource(); src.buffer = noise; const f = actx.createBiquadFilter(), g = actx.createGain();
    f.type = 'bandpass'; f.frequency.value = 800 + Math.random() * 500; f.Q.value = .7; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + .006); g.gain.exponentialRampToValueAtTime(.001, at + .45);
    src.connect(f); f.connect(g); g.connect(actx.destination); src.start(at, Math.random()); src.stop(at + .6); }
  // the church bell: a few inharmonic partials, struck again and again
  function bell(k) { if (!actx || !soundOn) return; const ch = BUILDINGS[0], d = ear(ch.x, ch.z), at = actx.currentTime + d / 343 + k * 1.7, vol = .5 * Math.min(1, 140 / (d + 60));
    for (const [f, a, dec] of [[392, 1, 3.5], [784 * 1.003, .5, 2.2], [940, .35, 1.6], [1175, .25, 1.2], [196, .4, 4]]) { const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol * a * .3, at + .005); g.gain.exponentialRampToValueAtTime(.0005, at + dec);
      o.connect(g); g.connect(actx.destination); o.start(at); o.stop(at + dec + .1); } }

  /* ---------- the sloop ---------- */
  const shipNode = new B.TransformNode('lship', scene), shipParts = [];
  // her deck height in her own frame, a metre at a time from 10 m abaft her middle (measured from the model when it loads)
  const DECK0 = 10, DECK = new Float32Array(24).fill(1.1); let deckReady = false;
  const deckAt = lz => DECK[Math.max(0, Math.min(DECK.length - 1, Math.floor(lz + DECK0)))];
  const LOOKS = { hull_side: [.3, .19, .11], wale: [.56, .4, .14], hull_inner: [.3, .2, .13], hull_black: [.07, .06, .05], hull_bottom: [.86, .84, .78],
    deck: [.78, .7, .6], wood: [.72, .62, .5], spar: [.62, .48, .32], iron: [.08, .08, .09], dark: [.03, .025, .02] };
  const shipMats = {}; for (const [k, c] of Object.entries(LOOKS)) { const m = new B.StandardMaterial('lsm_' + k, scene); m.diffuseColor = new C3(...c); m.specularColor = new C3(.06, .06, .06); m.backFaceCulling = false; shipMats[k] = m; }
  const canvas = new B.StandardMaterial('lsail', scene); canvas.diffuseColor = new C3(.93, .89, .8); canvas.backFaceCulling = false; canvas.specularColor = new C3(0, 0, 0); canvas.emissiveColor = new C3(.08, .07, .05);
  const quad = (name, pts) => { const pos = pts.flat(), idx = pts.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]; const vd = new B.VertexData(); vd.positions = pos; vd.indices = idx; const n = []; B.VertexData.ComputeNormals(pos, idx, n); vd.normals = n;
    const m = new B.Mesh(name, scene); vd.applyToMesh(m); m.material = canvas; m.parent = shipNode; m.isPickable = false; return m; };
  B.LoadAssetContainerAsync(window.SLOOP_URL || './models/sloop.glb', scene, { pluginExtension: '.glb' }).then(c => {
    c.addAllToScene(); const root = c.meshes[0]; root.parent = shipNode;
    // measure her parts in her own frame: stand her at the origin for a moment
    const keepP = shipNode.position.clone(), keepR = shipNode.rotation.clone(); shipNode.position.setAll(0); shipNode.rotation.setAll(0); shipNode.computeWorldMatrix(true);
    const box = {}; for (const m of c.meshes) m.computeWorldMatrix(true); for (const m of c.meshes) { if (!m.getTotalVertices()) continue; m.isPickable = false; m.material = shipMats[m.material?.name] || shipMats.wood; sg.addShadowCaster(m, false); shipParts.push(m);
      const nm = (/_primitive\d+$/.test(m.name) && m.parent ? m.parent.name : m.name); m.computeWorldMatrix(true); const bb = m.getBoundingInfo().boundingBox;
      const mn = box[nm]?.mn || new V3(1e9, 1e9, 1e9), mx = box[nm]?.mx || new V3(-1e9, -1e9, -1e9); box[nm] = { mn: V3.Minimize(mn, bb.minimumWorld), mx: V3.Maximize(mx, bb.maximumWorld) }; }
    // her deck: the highest upward-facing surface inside the bulwarks, metre by metre along her length (men stand on it)
    { const got = new Float32Array(DECK.length).fill(-1);
      for (const m of c.meshes) { const nm = (/_primitive\d+$/.test(m.name) && m.parent ? m.parent.name : m.name); if (nm !== 'hull' || !m.getTotalVertices()) continue;
        const P = m.getVerticesData(B.VertexBuffer.PositionKind), N = m.getVerticesData(B.VertexBuffer.NormalKind), wm = m.getWorldMatrix(); if (!P || !N) continue;
        for (let i = 0; i < P.length; i += 3) { V3.TransformNormalFromFloatsToRef(N[i], N[i + 1], N[i + 2], wm, _bv); const L = _bv.length() || 1; if (_bv.y / L < .85) continue;
          V3.TransformCoordinatesFromFloatsToRef(P[i], P[i + 1], P[i + 2], wm, _bv); if (Math.abs(_bv.x) > 1.6 || _bv.y > 2) continue;
          const k = Math.floor(_bv.z + DECK0); if (k >= 0 && k < DECK.length && _bv.y > got[k]) got[k] = _bv.y; } }
      let last = got.find(v => v > 0) ?? -1; for (let k = 0; k < DECK.length; k++) { if (got[k] > 0) last = got[k]; if (last > 0) DECK[k] = last; }
      deckReady = got.some(v => v > 0); }
    // sails set: the gaff mainsail between boom and gaff, a jib to the bowsprit, the square topsail under its yard
    const bm = box.boom, gf = box.gaff, bs = box.bowsprit, ms = box.mast, ty = box.topsail_yard;
    if (bm && gf && ms) quad('lmain', [[0, bm.mx.y, bm.mx.z], [0, bm.mx.y, bm.mn.z + .3], [0, gf.mx.y - .2, gf.mn.z + .3], [0, gf.mn.y + .2, gf.mx.z]]);
    if (bs && ms) quad('ljib', [[0, bs.mx.y, bs.mx.z - .3], [0, ms.mx.y * .78, ms.mx.z + .1], [0, (bs.mx.y + 1.2), (ms.mx.z + bs.mx.z) / 2 + 2]]);
    if (ty) quad('ltop', [[ty.mn.x + .2, ty.mn.y - .1, ty.mx.z], [ty.mx.x - .2, ty.mn.y - .1, ty.mx.z], [ty.mx.x * 1.15, ty.mn.y - 3.4, ty.mx.z + .2], [ty.mn.x * 1.15, ty.mn.y - 3.4, ty.mx.z + .2]]);
    const flag = B.MeshBuilder.CreatePlane('lshipflag', { width: 1.3, height: .9 }, scene); flag.material = flagMats[0]; flag.parent = shipNode; flag.position.set(0, (ms ? ms.mx.y : 16) + .5, (ms ? ms.mx.z : 3.6) - .7); flag.rotation.y = Math.PI / 2;
    shipNode.position.copyFrom(keepP); shipNode.rotation.copyFrom(keepR);
  }).catch(e => console.warn('Sloop model not loaded for the raid:', e));
  // round shot and grape in flight
  const ball = B.MeshBuilder.CreateSphere('lball', { diameter: .3, segments: 4 }, scene); const blm = new B.StandardMaterial('lballM', scene); blm.diffuseColor = new C3(.05, .05, .05); blm.emissiveColor = new C3(.05, .04, .03); ball.material = blm;
  const BB = new Float32Array(400 * 16); ball.thinInstanceSetBuffer('matrix', BB, 16, false); ball.thinInstanceCount = 0; ball.alwaysSelectAsActiveMesh = true; ball.isPickable = false;
  // earth and plaster thrown up where shot lands; white water where it falls short
  const dust = (() => { const ps = new B.ParticleSystem('ldust', 3000, scene); ps.particleTexture = smokeTex;
    Object.assign(ps, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 0, endSpriteCellID: 7, spriteCellChangeSpeed: 0, spriteRandomStartCell: true,
      updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD, minLifeTime: 1.5, maxLifeTime: 3.5, minSize: .8, maxSize: 2, emitRate: 0, minEmitPower: 1, maxEmitPower: 1, gravity: new V3(0, -3, 0) });
    ps.addSizeGradient(0, .8); ps.addSizeGradient(1, 4); ps.addColorGradient(0, new B.Color4(.62, .52, .38, .85)); ps.addColorGradient(1, new B.Color4(.7, .62, .5, 0));
    ps.emitter = V3.Zero(); const q = []; ps.q = q;
    ps.startPositionFunction = (wm, pos, p) => { const e = q.shift() || { x: 0, y: -50, z: 0 }; pos.set(e.x + rnd(.6), e.y, e.z + rnd(.6)); p._e = e; };
    ps.startDirectionFunction = (wm, dir, p) => { const e = p._e || {}; dir.set(rnd(2.5), 3 + Math.random() * (e.water ? 9 : 5), rnd(2.5)); };
    ps.colorDead = new B.Color4(.7, .65, .55, 0); ps.start(); return ps; })();
  const spray = (() => { const ps = dust.clone('lspray'); ps.q = []; ps.particleTexture = smokeTex; ps.removeColorGradient(0); ps.removeColorGradient(1);
    ps.addColorGradient(0, new B.Color4(.95, .97, 1, .9)); ps.addColorGradient(1, new B.Color4(.9, .95, 1, 0));
    const q = ps.q; ps.startPositionFunction = (wm, pos, p) => { const e = q.shift() || { x: 0, y: -50, z: 0 }; pos.set(e.x + rnd(.5), e.y, e.z + rnd(.5)); }; ps.startDirectionFunction = (wm, dir) => dir.set(rnd(1.2), 5 + Math.random() * 7, rnd(1.2)); ps.start(); return ps; })();
  const sparks = (() => { const ps = new B.ParticleSystem('lspark', 600, scene); ps.particleTexture = smokeTex;
    Object.assign(ps, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 0, endSpriteCellID: 3, spriteRandomStartCell: true, spriteCellChangeSpeed: 0,
      updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_ADD, minLifeTime: .12, maxLifeTime: .32, minSize: .05, maxSize: .16, emitRate: 0, minEmitPower: 2, maxEmitPower: 5,
      color1: new B.Color4(1, .95, .7, 1), color2: new B.Color4(1, .75, .35, 1), colorDead: new B.Color4(1, .4, .1, 0), gravity: new V3(0, -9.8, 0) });
    ps.emitter = V3.Zero(); ps.q = []; ps.startPositionFunction = (wm, pos) => { const e = ps.q.shift() || { x: 0, y: -50, z: 0 }; pos.set(e.x, e.y, e.z); };
    ps.startDirectionFunction = (wm, dir) => dir.set(rnd(1), Math.random() * .9, rnd(1)); ps.start(); return ps; })();
  let clangN = 0;
  /** Steel on steel: a bright, inharmonic ring that dies fast; a cut is a duller knock. */
  function clang(x, z, cut) { if (!actx || !soundOn || clangN > 5) return; const d = ear(x, z); if (d > 260) return; clangN++;
    const at = actx.currentTime + d / 343 + Math.random() * .02, vol = (cut ? .16 : .22) * Math.min(1, 40 / (d + 15)), f0 = cut ? 380 + Math.random() * 120 : 1900 + Math.random() * 900;
    for (const [r, a, dec] of cut ? [[1, 1, .09]] : [[1, 1, .35], [2.76, .55, .22], [5.4, .3, .12], [.5, .25, .18]]) { const o = actx.createOscillator(), g = actx.createGain();
      o.type = cut ? 'triangle' : 'sine'; o.frequency.value = f0 * r; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol * a, at + .002); g.gain.exponentialRampToValueAtTime(.0005, at + dec);
      o.connect(g); g.connect(actx.destination); o.start(at); o.stop(at + dec + .05); }
    if (noise) { const src = actx.createBufferSource(); src.buffer = noise; const f = actx.createBiquadFilter(), g = actx.createGain(); f.type = cut ? 'lowpass' : 'highpass'; f.frequency.value = cut ? 900 : 3500;
      g.gain.setValueAtTime(vol * (cut ? 1.4 : .6), at); g.gain.exponentialRampToValueAtTime(.001, at + (cut ? .12 : .05)); src.connect(f); f.connect(g); g.connect(actx.destination); src.start(at, Math.random()); src.stop(at + .15); } }
  function puff(ps, x, y, z, n, extra = {}) { for (let i = 0; i < n; i++) ps.q.push({ x, y, z, ...extra }); ps.manualEmitCount = Math.max(0, ps.manualEmitCount) + n; }
  function boom(x, z, k, far = 1) { if (!actx || !soundOn || !noise) return; const d = ear(x, z), at = actx.currentTime + d / 343 + k, vol = .9 * far * Math.min(1, 160 / (d + 80));
    const src = actx.createBufferSource(); src.buffer = noise; const f = actx.createBiquadFilter(), g = actx.createGain();
    f.type = 'lowpass'; f.frequency.value = 420; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + .02); g.gain.exponentialRampToValueAtTime(.001, at + 1.6);
    src.connect(f); f.connect(g); g.connect(actx.destination); src.start(at, Math.random()); src.stop(at + 1.8); }

  /* ---------- shadows ---------- */
  const sg = new B.CascadedShadowGenerator(1024, sun);
  Object.assign(sg, { numCascades: 3, lambda: .8, shadowMaxZ: 500, stabilizeCascades: true, usePercentageCloserFiltering: true, filteringQuality: B.ShadowGenerator.QUALITY_LOW, bias: .006, normalBias: .03, darkness: .3 });
  for (const m of [MEN.coat, MEN.kit, MEN.arm, BLADES.coat, BLADES.kit, BLADES.arm, FOLK.coat, FOLK.kit, palm, boat, shipped, oarMesh, town, roofs, ball, crown]) sg.addShadowCaster(m, false);

  /* ---------- the people: real figures once they have loaded (the block men stand in until then) ---------- */
  let FIG = null, GT = null;
  assetUrl('MEN', './models/men.glb').then(u => loadMen(scene, u)).then(r => { FIG = r; GT = gaitTable(r.clips); for (const m of r.meshes) { sg.addShadowCaster(m, false); m.receiveShadows = true; } })
    .catch(e => console.warn('Figures not loaded for the raid:', e));
  /* which look each man wears: the looks of his company (men.json says which look dresses which), the first man of a
     company of soldiers in the officer's coat and the first of a pirate crew in the captain's; and his own height and build */
  const GROUP = u => u.type === 'crew' || u.type === 'bucc' || u.type === 'militia' ? u.type : 'soldier';
  const OLD_LOOKS = { crew: ['pirate_a', 'pirate_b', 'pirate_c', 'pirate_d'], bucc: ['bucc'], militia: ['militia_a', 'militia_b'], soldier: ['soldier'], folk: ['folk'] };
  const LEADER = { soldier: 'officer', crew: 'pirate_capt' };
  function lookFor(group, i, id) {
    const all = (FIG.groups && FIG.groups[group]) || OLD_LOOKS[group], lead = LEADER[group];
    if (lead && i === 0 && all.includes(lead)) return lead;
    const rank = all.length > 1 && lead ? all.filter(k => k !== lead) : all;
    return rank[(i * 7 + id * 3) % rank.length];
  }
  function wearLook(m, group, i, id) {
    if (m.figLook && m.figGroup === group) return;
    m.figLook = lookFor(group, i, id); m.figGroup = group;
    m.figBuild = FIG.build ? FIG.build(m.figLook, i * 31 + id * 7 + 1) : null;
    if (m.A && m.figBuild) m.A.s = m.figBuild.s;
  }
  const GUN = u => u.type !== 'crew' && u.type !== 'militia';
  const DIES = ['die1', 'die2', 'die1', 'die3'], HITS = ['hit', 'hit2', 'hit3'];
  const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
  /* where a man is drawn this frame and how he leans (from animate, then place), in scratch so the hot loop allocates nothing */
  let _pitch = 0, _mx = 0, _my = 0, _mz = 0;
  const SIT_DROP = .55;           // from a thwart's top down to the feet of a figure in the sit clip
  const QUAY_TOP = 1.28;          // the quay's planking
  const WADE_FLOOR = -1.05;       // a wading man stands on the bottom; never deeper than this (waist deep)
  /** One man's figure: what the simulation says he is doing, turned into moves on his animator (see anim.ts).
   *  Dying, fighting and firing come first, then m.anim from the movement system (sit, climb, wade, crouch), then walking,
   *  work and idle. On the ground the figure stands where the simulation has him, give or take: it follows him at a walk or
   *  a run, but small nudges (men easing apart, a fencer settling his distance) wait until they add up to a step, so a planted
   *  foot stays planted; a lunge or a fall carries the figure off by itself, and he walks back to his place after. In a
   *  skiff, on the sloop, on her side or hopping down he is drawn exactly where the simulation has him. */
  function animate(u, m, dt) {
    let A = m.A;
    if (!A) { A = m.A = new Anim(FIG.clips, GT); if (m.figBuild) A.s = m.figBuild.s; m.px = m.x; m.pz = m.z; m.pyaw = m.yaw; m.seenSwing = m.swingT; m.seenShot = m.shotT; m.mv = false;
      if (!m.alive) A.action(DIES[(m.i + u.id) % DIES.length], { hold: true, t0: 9 }); }
    const gun = GUN(u), an = m.anim, aboard = an === 'sit' || an === 'climb' || !!m.ride, pinned = m.alive && (aboard || !!m.onShip || m.y != null);
    _pitch = 0;
    if (!m.alive) { if (!A.dead()) { m.pyaw = m.yaw; A.action(DIES[(m.i + u.id) % DIES.length], { hold: true, fade: .08 }); } }
    else {
      if (m.swingT !== m.seenSwing) { m.seenSwing = m.swingT; if (!aboard) A.action(m.stroke || (gun ? 'bayonet' : 'cut2'), { fade: .1 }); }
      const inc = m.inc;   // a blow on its way: the parry goes up in time, a cut is taken as it lands (a killing one ends in a fall, above)
      if (inc && !inc.shown && !inc.kill && W.t >= inc.at - (inc.cut ? .03 : .2)) { inc.shown = true;
        if (inc.cut) A.action(HITS[(m.i + Math.floor(inc.at * 7)) % HITS.length], { fade: .06 }); else if (!A.busy() && !aboard) A.action(gun ? 'block' : 'parry', { fade: .08 }); }
      if (gun && m.shotT != null && m.shotT !== m.seenShot) { m.seenShot = m.shotT; if (!A.busy() && !aboard) A.action('fire', { fade: .1 }); }
    }
    let v = 0, back = false;
    if (pinned) { m.px = m.x; m.pz = m.z; m.pyaw = m.yaw; m.mv = false; v = m.v; }
    else {
      // where the figure stands: after the simulation, lazily
      const ex = m.x - m.px, ez = m.z - m.pz, e = Math.hypot(ex, ez);
      if (m.alive && !A.busy()) {
        if (!m.mv && (e > .35 || m.v > 1.2)) m.mv = true; else if (m.mv && e < .04 && m.v < .3) m.mv = false;
        if (m.mv && e > 1e-4) { const sp = Math.min(Math.max(m.v, .9) + e * 1.2, u.T.run * 1.25), st = Math.min(e, sp * dt); m.px += ex / e * st; m.pz += ez / e * st; v = st / Math.max(dt, 1e-4); }
      }
      // facing: the simulation's, turned at a man's pace; walking off somewhere he faces his way, stepping back he keeps facing his foe
      let want = m.alive ? m.yaw : m.pyaw;
      const dir = Math.atan2(ex, ez); back = !!(m.foe && m.foe.alive && v > .05 && Math.abs(wrapA(dir - m.yaw)) > 1.9);
      if (m.alive && v > .6 && !m.foe && !back) want = dir;
      if (m.alive) { const dy = wrapA(want - m.pyaw), mx = dt * (v > .5 ? 6 : 4); m.pyaw += Math.max(-mx, Math.min(mx, dy)); }
    }
    // the move to show
    if (m.alive && !A.busy()) {
      if (an === 'sit') { A.stand('sit', .5);
        if (m.rowing && m.ride) _pitch = (.2 * Math.cos(oarPh(m.ride)) - .04) * (m.ride.oars ?? 1); }   // forward to the catch, back on the pull
      else if (an === 'climb') { A.stand('work', 1.5); _pitch = .1; }   // hand over hand, leaning in to the hull
      else if (m.hop != null) A.move(Math.max(m.v, 1.4));
      else if (v > .12) { A.move(back ? Math.min(v, GT.back.v * 1.3) : v, back); if (an === 'wade') _pitch = .08; }   // wading: a slow, high-stepping push
      else if (m.foe || u.melee.size && !aboard) A.stand(gun ? 'idle' : 'guard');
      else if (u.task && u.task.at) A.stand('work');
      else if (gun && m.load < 1 && W.alarm) A.stand('reload');
      else if (an === 'crouch') A.stand('crouch', .6);
      else { A.stand('idle', .9);
        // now and then (a different moment for each man) shifting his weight and looking round
        const T = W.t + m.i * 5.3 + u.id * 2.1, seg = Math.floor(T / 7.5);
        if (FIG.clips.idle2 && seg !== m.i2seg) { m.i2seg = seg; if ((seg * 7 + m.i * 3 + u.id) % 4 === 0) A.action('idle2', { fade: .35 }); } }
    }
    A.update(dt);
    const [mf, ml] = A.take(); if (!pinned && (mf || ml)) { const sn = Math.sin(m.pyaw), cs = Math.cos(m.pyaw); m.px += sn * mf - cs * ml; m.pz += cs * mf + sn * ml; }
    return A.out;
  }
  /** Where his feet are drawn: on the sloop's deck, in a skiff, at m.y (climbing, hopping), on the quay, on the ground, or
   *  on the bottom in the shallows. */
  function place(u, m) {
    _mx = m.x; _mz = m.z; const S = W.ship, an = m.anim;
    if (m.onShip && S) { const dx = m.x - S.x, dz = m.z - S.z, c = Math.cos(S.hdg), sn = Math.sin(S.hdg), lx = dx * c - dz * sn, lz = dx * sn + dz * c;
      V3.TransformCoordinatesFromFloatsToRef(lx, deckReady ? deckAt(lz) : (m.y ?? 1) + .1, lz, shipNode.getWorldMatrix(), _bv);
      _mx = _bv.x; _my = _bv.y; _mz = _bv.z; return; }
    if (an === 'climb' && m.y != null) { _my = m.y + (S ? shipNode.position.y + .1 : 0); return; }     // her side rises and falls with her
    if (m.ride) { _my = (m.y ?? (m.ride.y ?? 0) + SEAT_TOP) + skiffDY(m.ride, m.x, m.z); if (an === 'sit') _my -= SIT_DROP; return; }
    if (m.y != null && m.alive) { _my = m.y; if (an === 'sit') _my -= SIT_DROP; return; }
    _mx = m.px; _mz = m.pz; const h = hAt(_mx, _mz); _my = onQuay(_mx, _mz) ? Math.max(h, QUAY_TOP) : h < WADE_FLOOR ? WADE_FLOOR : h;
  }
  /* wading: small splashes at the knees as they push through, rings spreading on the water round their legs */
  const RIP_MAX = 128, RX = new Float32Array(RIP_MAX), RZ = new Float32Array(RIP_MAX), RA = new Float32Array(RIP_MAX).fill(-1), RS = new Float32Array(RIP_MAX), RL = new Float32Array(RIP_MAX);
  let ripHead = 0;
  const ripple = (() => { const N = 128, tx = new B.DynamicTexture('lripT', { width: N, height: N }, scene, true), g = tx.getContext();
    g.clearRect(0, 0, N, N); for (let k = 0; k < 3; k++) { g.strokeStyle = `rgba(255,255,255,${[.5, .18, .25][k]})`; g.lineWidth = [3, 8, 1.5][k]; g.beginPath(); g.arc(N / 2, N / 2, N / 2 - 8 - k * 3, 0, 6.283); g.stroke(); }
    tx.update(); tx.hasAlpha = true;
    const m = B.MeshBuilder.CreateGround('lripple', { width: 1, height: 1 }, scene), mt = new B.StandardMaterial('lripM', scene);
    mt.diffuseTexture = tx; mt.useAlphaFromDiffuseTexture = true; mt.disableLighting = true; mt.emissiveColor = new C3(.72, .76, .76); mt.specularColor = new C3(0, 0, 0); mt.zOffset = -3; mt.backFaceCulling = false;
    m.material = mt; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.hasVertexAlpha = true;
    const M = new Float32Array(RIP_MAX * 16), Cb = new Float32Array(RIP_MAX * 4); m.thinInstanceSetBuffer('matrix', M, 16, false); m.thinInstanceSetBuffer('color', Cb, 4, false); m.thinInstanceCount = 0;
    return { m, M, Cb }; })();
  function addRipple(x, z, size, life) { const i = ripHead; ripHead = (ripHead + 1) % RIP_MAX; RX[i] = x; RZ[i] = z; RA[i] = 0; RS[i] = size; RL[i] = life; }
  function drawRipples(dt) { const M = ripple.M, C = ripple.Cb; let n = 0;
    for (let i = 0; i < RIP_MAX; i++) { if (RA[i] < 0) continue; RA[i] += dt; const k = RA[i] / RL[i]; if (k >= 1) { RA[i] = -1; continue; }
      const sc = .35 + RS[i] * Math.sqrt(k), a = (1 - k) * (1 - k) * .32, o = n * 16;
      M[o] = sc; M[o + 1] = 0; M[o + 2] = 0; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = 1; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = 0; M[o + 9] = 0; M[o + 10] = sc; M[o + 11] = 0;
      M[o + 12] = RX[i]; M[o + 13] = .07; M[o + 14] = RZ[i]; M[o + 15] = 1; C[n * 4] = C[n * 4 + 1] = C[n * 4 + 2] = 1; C[n * 4 + 3] = a; n++; }
    ripple.m.thinInstanceCount = n; if (n) { ripple.m.thinInstanceBufferUpdated('matrix'); ripple.m.thinInstanceBufferUpdated('color'); } }
  const SPL_MAX = 256, SPL = new Float32Array(SPL_MAX * 3); let splHead = 0, splTail = 0;
  const splash = (() => { const ps = new B.ParticleSystem('lsplash', 600, scene); ps.particleTexture = smokeTex;
    Object.assign(ps, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 0, endSpriteCellID: 7, spriteCellChangeSpeed: 0, spriteRandomStartCell: true,
      updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD, minLifeTime: .35, maxLifeTime: .7, minSize: .1, maxSize: .26, emitRate: 0, minEmitPower: 1, maxEmitPower: 1,
      gravity: new V3(0, -6, 0), color1: new B.Color4(.95, .97, .98, .55), color2: new B.Color4(.88, .92, .94, .4), colorDead: new B.Color4(.9, .93, .95, 0) });
    ps.emitter = V3.Zero();
    ps.startPositionFunction = (wm, pos) => { if (splTail === splHead) { pos.set(0, -50, 0); return; } const o = splTail * 3; pos.set(SPL[o] + rnd(.12), SPL[o + 1], SPL[o + 2] + rnd(.12)); splTail = (splTail + 1) % SPL_MAX; };
    ps.startDirectionFunction = (wm, dir) => dir.set(rnd(.5), .9 + Math.random() * .9, rnd(.5)); ps.start(); return ps; })();
  function addSplash(x, z, n) { for (let k = 0; k < n; k++) { const nx = (splHead + 1) % SPL_MAX; if (nx === splTail) return; const o = splHead * 3; SPL[o] = x; SPL[o + 1] = .1; SPL[o + 2] = z; splHead = nx;
    splash.manualEmitCount = Math.max(0, splash.manualEmitCount) + 1; } }
  /** A wading man stirs the water: as he pushes on, a splash at each knee in turn and a ring; standing, now and then a ring. */
  function wadeFx(m, dt) { if (_my > -.12 || m.ride || m.onShip || m.y != null || !m.alive) return;
    const moving = m.v > .25; m.wfx = (m.wfx ?? Math.random()) - dt; if (m.wfx > 0) return;
    if (moving) { m.wfx = .32 + Math.random() * .12; m.wleg = !m.wleg; const s = m.wleg ? .17 : -.17, c = Math.cos(m.yaw), sn = Math.sin(m.yaw);
      const x = m.x + c * s + sn * .3, z = m.z - sn * s + c * .3; addSplash(x, z, 2); addRipple(x, z, 1.1, 1.3); }
    else { m.wfx = 1.6 + Math.random() * 2; addRipple(m.x, m.z, .8, 2.2); } }
  const FIGS3 = [MEN, BLADES, FOLK];
  function drawPeople(dt) {
    for (const F of FIGS3) { F.coat.thinInstanceCount = F.kit.thinInstanceCount = 0; if (F.arm) F.arm.thinInstanceCount = F.blade.thinInstanceCount = 0; }
    const c = cam.globalPosition, far2 = 70 * 70;
    for (const u of W.units) { const g = GROUP(u);
      for (const m of u.men) { if (m.aboard || m.left && W.result) continue;
        wearLook(m, g, m.i, u.id);
        const P = animate(u, m, dt); place(u, m); if (dt > 0) wadeFx(m, dt);
        const lod = (_mx - c.x) ** 2 + (_mz - c.z) ** 2 > far2 ? 1 : 0;   // far off: one baked frame, no mixing
        FIG.putPose(FIG.crowds[m.figLook], _mx, _my, _mz, m.pyaw, _pitch, P, lod, m.figBuild); } }
    let fi = 0;
    for (const p of W.folk) { fi++; if (p.gone || p.delay > 0) continue;
      wearLook(p, 'folk', fi, 5);
      const A = p.A || (p.A = new Anim(FIG.clips, GT)); if (p.figBuild) A.s = p.figBuild.s; A.move(p.v || 3.2); A.update(dt);
      FIG.putPose(FIG.crowds[p.figLook], p.x, hAt(p.x, p.z), p.z, p.yaw, 0, A.out, (p.x - c.x) ** 2 + (p.z - c.z) ** 2 > far2 ? 1 : 0, p.figBuild); }
    FIG.flush();
  }

  /* ---------- per raid ---------- */
  let flags = [], chests = new Map();
  function build() {
    for (const f of flags) f.dispose(); flags = []; for (const c of chests.values()) c.dispose(); chests.clear();
    for (const F of [MEN, BLADES, FOLK]) { F.n = 0; F.coat.thinInstanceCount = F.kit.thinInstanceCount = 0; if (F.arm) F.arm.thinInstanceCount = F.blade.thinInstanceCount = 0; }
    queue.length = 0; flash.fq.length = 0; bellT = -1;
  }
  function dress(F, m, pal) { if (F.n >= F.max) return; const c = pal[(m.i * 7 + (m.unit ? m.unit.id * 3 : 0)) % pal.length], j = .88 + Math.random() * .24;
    F.Cb.set([c[0] * j, c[1] * j, c[2] * j, 1], F.n * 4); m.k = F.n++; m.phase = Math.random() * 6; F.dirty = true; }
  function pose(F, m, yaw, pitch, y) { B.Quaternion.RotationYawPitchRollToRef(yaw, pitch, 0, _q); _p.set(m.x, y, m.z); B.Matrix.ComposeToRef(_s, _q, _p, _m); _m.copyToArray(F.M, m.k * 16); }
  const _ra = new B.Matrix(), _ts = B.Matrix.Translation(SHOULDER.x, SHOULDER.y, SHOULDER.z), _t1 = new B.Matrix(), _t2 = new B.Matrix(), _zero = B.Matrix.Scaling(0, 0, 0);
  /** The sword arm, after pose(): pitch swings it forward (negative) or back, roll out to the side; the blade shown or not. */
  function arm(F, m, pitch, roll, blade) { if (!F.arm) return; B.Matrix.RotationYawPitchRollToRef(0, pitch, roll, _ra); _ra.multiplyToRef(_ts, _t1); _t1.multiplyToRef(_m, _t2);
    _t2.copyToArray(F.AM, m.k * 16); (blade ? _t2 : _zero).copyToArray(F.BM, m.k * 16); }
  function hide(F, m) { _zero.copyToArray(F.M, m.k * 16); if (F.arm) { _zero.copyToArray(F.AM, m.k * 16); _zero.copyToArray(F.BM, m.k * 16); } }
  function flush2(F) { if (F.dirty) { F.coat.thinInstanceBufferUpdated('color'); if (F.arm) F.arm.thinInstanceBufferUpdated('color'); F.dirty = false; } F.coat.thinInstanceCount = F.kit.thinInstanceCount = F.n;
    F.coat.thinInstanceBufferUpdated('matrix'); F.kit.thinInstanceBufferUpdated('matrix');
    if (F.arm) { F.arm.thinInstanceCount = F.blade.thinInstanceCount = F.n; F.arm.thinInstanceBufferUpdated('matrix'); F.blade.thinInstanceBufferUpdated('matrix'); } }
  /** The stroke: raise the blade over the shoulder, cut down and across, come back on guard. */
  const GUARD = -1.15;
  function stroke(a) { if (a < .4) { const k = a / .4; return [GUARD + (-3.3 - GUARD) * k * k, -.35 * k]; }
    if (a < .62) { const k = (a - .4) / .22; return [-3.3 + (-.35 + 3.3) * k, -.35 + .7 * k]; }
    const k = (a - .62) / .38; return [-.35 + (GUARD + .35) * k, .35 * (1 - k)]; }

  /* ---------- each frame ---------- */
  let t = 0, bellT = -1, sinkT = 0; const _ms = new V3(), _mp = new V3(), _mq = new B.Quaternion();
  function sync(dt) {
    t += dt;
    // the sloop rides the swell (placed first: men on her deck stand on it)
    const S = W.ship; if (S) { if (S.sunk) sinkT += dt; else sinkT = 0; const sk = Math.min(1, sinkT / 25);   // she goes down by the head, slowly
      shipNode.position.set(S.x, Math.sin(t * .7) * .25 - .1 - sk * sk * 16, S.z); shipNode.rotation.set(Math.sin(t * .6 + 1) * .015 + sk * .25, S.hdg, Math.sin(t * .5) * .04 + sk * .12); shipNode.setEnabled(sk < 1);
      shipNode.computeWorldMatrix(true); }
    drawSkiffs();
    if (FIG) drawPeople(dt);
    drawRipples(dt); if (PV.fade > 0) { PV.age += dt > 0 ? dt : 1 / 60; PV.alpha(Math.max(0, 1 - PV.age / PV.fade)); }
    for (const u of W.units) { const melee = u.melee.size > 0, rout = u.state === 'rout';
      if (u.flag === undefined) { u.flag = null; if (u.type !== 'sentry' && u.type !== 'militia') { const pole = B.MeshBuilder.CreateCylinder('lpole', { height: 3.4, diameter: .07, tessellation: 5 }, scene); pole.material = poleMat;
        const cloth = B.MeshBuilder.CreatePlane('lcloth', { width: 1, height: .68 }, scene); cloth.material = flagMats[u.team]; cloth.parent = pole; cloth.position.set(.53, 1.3, 0);
        pole.isPickable = cloth.isPickable = false; sg.addShadowCaster(cloth); pole.cloth = cloth; flags.push(pole); u.flag = pole; } }
      const F = figOf(u), drawn = F === BLADES || melee, brandish = u.charge && u.speed > 2;
      for (const m of u.men) { if (FIG) break; if (m.k == null) dress(F, m, PAL[u.type]); if (m.k == null) continue;
        if (m.aboard || m.left && W.result) { hide(F, m); continue; }
        let yaw = m.yaw, pitch = 0, y = hAt(m.x, m.z), ap = 0, ar = .08;
        if (!m.alive) { const f = Math.min(1, (W.t - m.deadT) / .55); pitch = f * f * Math.PI / 2 * m.fallDir; y += f * .12; ap = -.3 - f * 1.2; }
        else { m.phase += dt * m.v * 3.2; y += Math.abs(Math.sin(m.phase)) * Math.min(.07, m.v * .025); pitch = Math.min(.25, m.v * .05) * (rout ? 2 : 1);
          const sa = (W.t - m.swingT) / SWING, pa = W.t - m.parryT, st = W.t - m.stagT;
          if (m.foe && sa >= 0 && sa < 1) { [ap, ar] = stroke(sa); pitch += sa < .62 && sa > .35 ? .12 : 0; yaw += sa < .4 ? -.25 : sa < .62 ? .3 : 0; }   // lean into the cut
          else if (pa >= 0 && pa < .35) { ap = -1.95; ar = -1.05; }                                           // the blade across, to take the blow
          else if (m.foe || melee) { ap = GUARD + Math.sin(t * 2.1 + m.i) * .18; ar = .1 + Math.sin(t * 1.7 + m.i * 2) * .12; }   // on guard, point at his man
          else if (brandish) { ap = -2.7 + Math.sin(t * 9 + m.i) * .2; ar = .2; }                         // blades up, roaring, as they run in
          else { ap = Math.sin(m.phase) * .4 * Math.min(1, m.v * .3) - (F === BLADES ? .2 : 0); }
          if (st >= 0 && st < .45) { pitch -= .3 * (1 - st / .45); }                                          // rocked back by the cut
          if (u.task && u.task.at) yaw += Math.sin(t * 3 + m.i * 1.7) * .5; } // busy at the door
        pose(F, m, yaw, pitch, y); arm(F, m, ap, ar, drawn || !m.alive && F === BLADES); }
      const f = u.flag; if (f) { const show = live(u) && u.state !== 'rout' && !u.boat && !u.onShip;   // no colours planted in a boat or on her deck f.setEnabled(show);
        if (show) { const x = u.cx - Math.sin(u.face) * 1, z = u.cz - Math.cos(u.face) * 1; f.position.set(x, Math.max(hAt(x, z), onQuay(x, z) ? QUAY_TOP : -.6) + 1.7, z);
          f.rotation.y = Math.atan2(windTo.x, windTo.z) - Math.PI / 2 + Math.sin(t * 2.3 + u.id) * .25; f.cloth.rotation.y = Math.sin(t * 5 + u.id) * .15; } } }
    if (!FIG) { flush2(MEN); flush2(BLADES); }
    if (!FIG) for (const p of W.folk) { if (p.k == null) dress(FOLK, p, PAL.folk); if (p.k == null) continue;
      if (p.gone || p.delay > 0) { hide(FOLK, p); continue; } p.phase += dt * 3.2 * 3.2; pose(FOLK, p, p.yaw, .25, hAt(p.x, p.z) + Math.abs(Math.sin(p.phase)) * .07); }
    if (!FIG) flush2(FOLK);
    // chests of dropped plunder
    for (const p of W.piles) if (!chests.has(p) && !p.taken) { const c = chest.clone('lc'); c.setEnabled(true); c.position.set(p.x, hAt(p.x, p.z), p.z); c.rotation.y = rnd(3); chests.set(p, c); }
    for (const [p, c] of chests) if (p.taken) { c.dispose(); chests.delete(p); }
    // events: smoke, flashes, sound, the bell, steel
    clangN = 0;
    for (const e of W.events) {
      if (e.kind === 'shot') { const m = e.m, fx = Math.sin(m.yaw), fz = Math.cos(m.yaw), y = hAt(m.x, m.z) + 1.45;
        flash.fq.push({ x: m.x + fx * .9, y, z: m.z + fz * .9 }); flash.manualEmitCount = Math.max(0, flash.manualEmitCount) + 1;
        queue.push({ x: m.x + fx * .9, y, z: m.z + fz * .9, dx: fx, dz: fz }, { x: m.x + fx * 1.2, y, z: m.z + fz * 1.2, dx: fx, dz: fz }); smoke.manualEmitCount = Math.max(0, smoke.manualEmitCount) + 2;
        if (Math.random() < .5) musket(m.x, m.z); }
      if (e.kind === 'alarm') bellT = 0;
      if (e.kind === 'parry' || e.kind === 'cut') { const a = e.m, b = e.by, x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, y = hAt(x, z) + 1.35 + Math.random() * .3;
        if (e.kind === 'parry') puff(sparks, x, y, z, 7 + Math.floor(Math.random() * 6)); else puff(dust, a.x, hAt(a.x, a.z) + .9, a.z, 1);
        clang(x, z, e.kind === 'cut'); }
    }
    if (bellT >= 0) { if (bellT === 0 || Math.floor((bellT + dt) / 1.7) > Math.floor(bellT / 1.7)) bell(0); bellT += dt; if (bellT > 40) bellT = -1; }
    // the sloop rides the swell; her shot flies in long arcs
    if (S) { let n = 0; for (const b of S.balls) { if (b.t < 0 || n >= 400) continue; const k = b.t / b.tf, x = b.x0 + (b.x1 - b.x0) * k, z = b.z0 + (b.z1 - b.z0) * k;
        const ya = b.y0 ?? 1.6, yb = b.atShip ? 1.5 : hAt(b.x1, b.z1), y = (ya + (yb - ya) * k) + b.L * .05 * 4 * k * (1 - k) * (b.grape ? .6 : 1); B.Matrix.TranslationToRef(x, Math.max(y, 0), z, _m); _m.copyToArray(BB, n++ * 16); }
      ball.thinInstanceCount = n; ball.thinInstanceBufferUpdated('matrix'); }
    for (const e of W.events) {
      if (e.kind === 'broadside') e.muzzles.forEach((mz, g) => { const y = 1.9;
        for (let k = 0; k < 6; k++) queue.push({ x: mz.x + e.rx * k * .5, y: y + Math.random() * .6, z: mz.z + e.rz * k * .5, dx: e.rx * 1.6, dz: e.rz * 1.6 });
        smoke.manualEmitCount = Math.max(0, smoke.manualEmitCount) + 6; flash.fq.push({ x: mz.x, y, z: mz.z }); flash.manualEmitCount = Math.max(0, flash.manualEmitCount) + 1; boom(mz.x, mz.z, g * .18); });
      if (e.kind === 'impact') { puff(dust, e.x, hAt(e.x, e.z) + (e.wall ? 2.5 : .3), e.z, e.grape ? 2 : e.wall ? 10 : 7); if (!e.grape) boom(e.x, e.z, 0, .35); }
      if (e.kind === 'splash') puff(spray, e.x, 0, e.z, e.grape ? 2 : 8);
      if (e.kind === 'fortfire') { const y = hAt(e.f.x, e.f.z) + e.f.h + .4; e.muzzles.forEach((mz, g) => {
        for (let k = 0; k < 6; k++) queue.push({ x: mz.x + e.rx * k * .5, y: y + Math.random() * .6, z: mz.z + e.rz * k * .5, dx: e.rx * 1.6, dz: e.rz * 1.6 });
        smoke.manualEmitCount = Math.max(0, smoke.manualEmitCount) + 6; flash.fq.push({ x: mz.x, y, z: mz.z }); flash.manualEmitCount = Math.max(0, flash.manualEmitCount) + 1; boom(mz.x, mz.z, g * .3, .8); }); }
      if (e.kind === 'shiphit') { puff(dust, e.x, 2.5, e.z, 6); puff(spray, e.x + rnd(3), 0, e.z + rnd(3), 3); boom(e.x, e.z, 0, .5); }
      if (e.kind === 'sunk') puff(spray, S.x, 0, S.z, 30);
    }
    // the King's colours come down when a fort is silenced
    for (const ff of fortFlags) { const down = ff.f.silenced; ff.cloth.position.y += ((down ? -2.4 : 2.6) - ff.cloth.position.y) * Math.min(1, dt * .8); ff.cloth.setEnabled(ff.cloth.position.y > -2.2);
      ff.pole.rotation.y = Math.atan2(windTo.x, windTo.z) - Math.PI / 2 + Math.sin(t * 1.7 + ff.f.id) * .2; }
    if (ocean) { ocean.setWind(0, windTo); ocean.update(t, cam); }
    { const k = Math.max(0, 1 - W.t / 900); mist.m.alpha = .45 * k; mist.plane.setEnabled(k > .02);   // burns off over a quarter of an hour
      if (k > .02) { for (let i = 0; i < mist.L.length; i++) { const p = mist.L[i]; _ms.set(p.s, 1, p.s * .6); B.Quaternion.RotationYawPitchRollToRef(p.a + t * .004, 0, 0, _mq); _mp.set(p.x + Math.sin(t * .02 + i) * 6, p.y, p.z + t * .15 % 40);
        B.Matrix.ComposeToRef(_ms, _mq, _mp, _m); _m.copyToArray(mist.buf, i * 16); }
        mist.plane.thinInstanceBufferUpdated('matrix'); } }
    surf.t.uOffset = t * .02; surf.t.vOffset = Math.sin(t * .55) * .12; surf.m.material.alpha = .5 + .2 * Math.sin(t * .55);
  }

  function marks(sel, hover, ghost) {
    for (const u of sel) if (live(u)) for (const m of u.men) if (m.alive && !m.aboard) put(SEL, m.x, m.z);
    if (hover && live(hover)) for (const m of hover.men) if (m.alive && !m.aboard) put(hover.team ? FOE : HOV, m.x, m.z, .05);
    if (ghost) for (const g of ghost) put(GHOST, g.x, g.z, .07);
    flush(SEL); flush(HOV); flush(FOE); flush(GHOST);
  }

  /* ---------- order preview: a painted line along each path, a chalk ring at each man's end slot, a facing arrow ----------
     V.preview(paths, slots, faceArrow, opts) draws them at once (the same frame as the click); V.preview() clears.
     paths: [[{x, z}, ...], ...], or squad.previewMove's [{ path, slots }] (then slots may be left out);
     slots: [{x, z}, ...] (or an array of such arrays); faceArrow: { x, z, face, len } (face: radians, 0 = +z) or null;
     opts.fade: seconds to fade out over (0 = stays until the next call). */
  const PV = (() => {
    const MAXP = 1400, pos = new Float32Array(MAXP * 6), uvs = new Float32Array(MAXP * 4), col = new Float32Array(MAXP * 8), nrm = new Float32Array(MAXP * 6), idx = new Uint32Array((MAXP - 1) * 6);
    for (let i = 0; i < MAXP; i++) { nrm[i * 6 + 1] = nrm[i * 6 + 4] = 1; }
    for (let k = 0; k < MAXP - 1; k++) { const a = k * 2, o = k * 6; idx[o] = a; idx[o + 1] = a + 2; idx[o + 2] = a + 1; idx[o + 3] = a + 1; idx[o + 4] = a + 2; idx[o + 5] = a + 3; }
    const line = new B.Mesh('lpath', scene), vd = new B.VertexData(); vd.positions = pos; vd.uvs = uvs; vd.colors = col; vd.normals = nrm; vd.indices = idx; vd.applyToMesh(line, true);
    line.isPickable = false; line.alwaysSelectAsActiveMesh = true; line.hasVertexAlpha = true;
    // a soft, slightly ragged brush stroke the colour of old hemp, with the faint twist of a rope in it
    const tex = (() => { const Wd = 32, Ht = 256, t = new B.DynamicTexture('lpathT', { width: Wd, height: Ht }, scene, true), g = t.getContext(), im = g.createImageData(Wd, Ht);
      for (let j = 0; j < Ht; j++) for (let i = 0; i < Wd; i++) { const u = (i + .5) / Wd * 2 - 1, edge = .78 + .14 * vn(j * .09, 3.1) + .08 * vn(j * .31, 7);
        const a = Math.max(0, 1 - Math.pow(Math.abs(u) / edge, 3)) * (.78 + .22 * vn(i * .4, j * .12)), tw = .9 + .1 * Math.sin(u * 2.2 + j / Ht * 6.283 * 6) * (.6 + .4 * vn(j * .05, 11)), k = (j * Wd + i) * 4;
        im.data[k] = im.data[k + 1] = im.data[k + 2] = 255 * tw; im.data[k + 3] = 255 * Math.min(1, a * 1.1); }
      g.putImageData(im, 0, 0); t.update(); t.hasAlpha = true; t.wrapV = B.Texture.WRAP_ADDRESSMODE; return t; })();
    const mat = new B.StandardMaterial('lpathM', scene); mat.diffuseTexture = tex; mat.useAlphaFromDiffuseTexture = true; mat.disableLighting = true;
    mat.diffuseColor = new C3(0, 0, 0); mat.emissiveColor = new C3(.5, .39, .24); mat.specularColor = new C3(0, 0, 0); mat.backFaceCulling = false; mat.zOffset = -6; mat.alpha = .75; line.material = mat;
    const chalk = (name, draw, size) => { const N = 128, t = new B.DynamicTexture(name + 'T', { width: N, height: N }, scene, true), g = t.getContext(); g.clearRect(0, 0, N, N); draw(g, N); t.update(); t.hasAlpha = true;
      const m = B.MeshBuilder.CreateGround(name, { width: size, height: size }, scene), mt = new B.StandardMaterial(name + 'M', scene);
      mt.diffuseTexture = t; mt.useAlphaFromDiffuseTexture = true; mt.disableLighting = true; mt.diffuseColor = new C3(0, 0, 0); mt.emissiveColor = new C3(.8, .75, .62); mt.specularColor = new C3(0, 0, 0); mt.backFaceCulling = false; mt.zOffset = -6; mt.alpha = .8;
      m.material = mt; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; return m; };
    // a ring brushed on in two passes that do not quite meet
    const ring = chalk('lslot', (g, N) => { g.lineCap = 'round'; for (const [a0, a1, w, al, r] of [[.3, 5.9, 7, .75, N / 2 - 14], [2.2, 8.3, 3, .45, N / 2 - 11]]) {
      g.strokeStyle = `rgba(255,255,255,${al})`; g.lineWidth = w; g.beginPath(); g.arc(N / 2, N / 2, r, a0, a1); g.stroke(); } }, 1.1);
    const RMAX = 320, RM = new Float32Array(RMAX * 16); ring.thinInstanceSetBuffer('matrix', RM, 16, false); ring.thinInstanceCount = 0;
    // the facing arrow: a long brushed shaft and an open head, pointing along +z of its plane
    const arrow = chalk('lface', (g, N) => { g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 7;
      g.beginPath(); g.moveTo(N / 2, N - 8); g.lineTo(N / 2, 14); g.stroke(); g.lineWidth = 8; g.beginPath(); g.moveTo(N / 2 - 26, 40); g.lineTo(N / 2, 12); g.lineTo(N / 2 + 26, 40); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(N / 2 + 3, N - 14); g.lineTo(N / 2 + 2, 22); g.stroke(); }, 1);
    arrow.setEnabled(false);
    const gy = (x, z) => onQuay(x, z) ? QUAY_TOP + .06 : Math.max(hAt(x, z), .02) + .1;
    const SX = new Float32Array(MAXP), SZ = new Float32Array(MAXP);
    let n = 0;     // ribbon pairs written
    function pair(x, z, nx, nz, w, v, a) { if (n >= MAXP) return; const y = gy(x, z), o = n * 6, c = n * 8;
      pos[o] = x + nx * w; pos[o + 1] = y; pos[o + 2] = z + nz * w; pos[o + 3] = x - nx * w; pos[o + 4] = y; pos[o + 5] = z - nz * w;
      uvs[n * 4] = 0; uvs[n * 4 + 1] = v; uvs[n * 4 + 2] = 1; uvs[n * 4 + 3] = v;
      col[c] = col[c + 1] = col[c + 2] = col[c + 4] = col[c + 5] = col[c + 6] = 1; col[c + 3] = col[c + 7] = a; n++; }
    /** Zero-width pairs at the last vertex: they join one path to the next (or fill the tail) without drawing anything. */
    function pin() { if (n === 0 || n >= MAXP) return; const o = (n - 1) * 6, x = pos[o], y = pos[o + 1], z = pos[o + 2];
      pos[n * 6] = pos[n * 6 + 3] = x; pos[n * 6 + 1] = pos[n * 6 + 4] = y; pos[n * 6 + 2] = pos[n * 6 + 5] = z; col[n * 8 + 3] = col[n * 8 + 7] = 0; n++; }
    function strip(P) { if (!P || P.length < 2) return;
      // resample: a point every metre or so, so the line lies on the ground over rises and hollows
      let m = 0; SX[m] = P[0].x; SZ[m] = P[0].z; m++;
      for (let i = 1; i < P.length && m < 600; i++) { const ax = P[i - 1].x, az = P[i - 1].z, bx = P[i].x, bz = P[i].z, d = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.ceil(d / 1.1));
        for (let j = 1; j <= k && m < 600; j++) { SX[m] = ax + (bx - ax) * j / k; SZ[m] = az + (bz - az) * j / k; m++; } }
      if (m < 2) return; drew = true; let L = 0; for (let i = 1; i < m; i++) L += Math.hypot(SX[i] - SX[i - 1], SZ[i] - SZ[i - 1]);
      if (n > 0) { pin(); }   // from the end of the last path
      const start = n; let acc = 0;
      for (let i = 0; i < m && n < MAXP - 2; i++) { if (i) acc += Math.hypot(SX[i] - SX[i - 1], SZ[i] - SZ[i - 1]);
        const i0 = Math.max(0, i - 1), i1 = Math.min(m - 1, i + 1); let tx = SX[i1] - SX[i0], tz = SZ[i1] - SZ[i0]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const head = Math.min(1, acc / 2.5), tail = Math.min(1, (L - acc) / 1.5), w = .11 + .05 * head * tail;   // tapered at both ends, faded in from the men
        if (i === 0 && start > 0) { pair(SX[0], SZ[0], 0, 0, 0, 0, 0); }   // a zero-width pair here, so the join quad is empty
        pair(SX[i], SZ[i], -tz, tx, w, acc / 1.7, .25 + .75 * Math.min(head, 1) * Math.min(1, tail * 1.5)); } }
    let nr = 0, drew = false;
    function slot(x, z) { if (nr >= RMAX) return; B.Matrix.TranslationToRef(x, gy(x, z) + .01, z, _m); _m.copyToArray(RM, nr++ * 16); }
    function preview(paths, slots, face, opts = {}) {
      n = 0; nr = 0; drew = false;
      if (paths) for (const p of paths) { if (!p) continue; if (Array.isArray(p)) { strip(p); if (!slots && p.length) { const e = p[p.length - 1]; slot(e.x, e.z); } }
        else { strip(p.path); if (p.slots && p.slots.length) for (const q of p.slots) slot(q.x, q.z); else if (!slots && p.path && p.path.length) { const e = p.path[p.path.length - 1]; slot(e.x, e.z); } } }
      if (slots) for (const q of slots) { if (!q) continue; if (Array.isArray(q)) { for (const r of q) if (r) slot(r.x, r.z); } else slot(q.x, q.z); }
      while (n < MAXP) { if (n === 0) { pos.fill(0, 0, 6); col.fill(0, 0, 8); n = 1; continue; } pin(); }
      line.updateVerticesData(B.VertexBuffer.PositionKind, pos); line.updateVerticesData(B.VertexBuffer.UVKind, uvs); line.updateVerticesData(B.VertexBuffer.ColorKind, col);
      line.setEnabled(drew); ring.thinInstanceCount = nr; ring.thinInstanceBufferUpdated('matrix'); ring.setEnabled(nr > 0);
      if (face && face.face != null) { const L = face.len || 5, fx = Math.sin(face.face), fz = Math.cos(face.face), cx = face.x + fx * L / 2, cz = face.z + fz * L / 2;
        arrow.setEnabled(true); arrow.scaling.set(Math.min(2.2, .9 + L * .12), 1, L); arrow.rotation.y = face.face; arrow.position.set(cx, Math.max(gy(face.x, face.z), gy(cx, cz), gy(face.x + fx * L, face.z + fz * L)) + .03, cz); }
      else arrow.setEnabled(false);
      api.fade = opts.fade || 0; api.age = 0; alpha(1); }
    function alpha(k) { mat.alpha = .75 * k; ring.material.alpha = .75 * k; arrow.material.alpha = .75 * k; const on = k > .01; if (!on) { line.setEnabled(false); ring.setEnabled(false); arrow.setEnabled(false); } }
    const api = { preview, alpha, fade: 0, age: 0 };
    preview(null, null, null); return api; })();

  /* ---------- picking and projection ---------- */
  function groundAt(px, py) {
    const r0 = engine.getRenderingCanvas().getBoundingClientRect(), ray = scene.createPickingRay(px - r0.left, py - r0.top, B.Matrix.Identity(), cam); // CSS pixels: Babylon applies the device pixel ratio itself
    let lo = 0, hi = 0, s = 2; const o = ray.origin, d = ray.direction;
    for (let k = 0; k < 400; k++, s *= 1.04) { hi = lo + s; const x = o.x + d.x * hi, z = o.z + d.z * hi; if (o.y + d.y * hi < Math.max(hAt(x, z), 0)) break; lo = hi; if (hi > 3000) return null; }
    for (let k = 0; k < 20; k++) { const mid = (lo + hi) / 2, x = o.x + d.x * mid, z = o.z + d.z * mid; if (o.y + d.y * mid < Math.max(hAt(x, z), 0)) hi = mid; else lo = mid; }
    return { x: o.x + d.x * hi, z: o.z + d.z * hi };
  }
  /** Distance along a ray to a box (slab test), or Infinity. */
  function hitBox(o, d, mn, mx) { let t0 = 0, t1 = 1e9;
    for (const k of ['x', 'y', 'z']) { if (Math.abs(d[k]) < 1e-9) { if (o[k] < mn[k] || o[k] > mx[k]) return Infinity; continue; }
      let a = (mn[k] - o[k]) / d[k], b = (mx[k] - o[k]) / d[k]; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return Infinity; }
    return t0; }
  const bbox = b => { const y0 = hAt(b.x, b.z), fort = b.kind === 'fort', p = fort ? 3.5 : .3; return [{ x: b.x - b.w / 2 - p, y: y0 - .5, z: b.z - b.d / 2 - p }, { x: b.x + b.w / 2 + p, y: y0 + b.h + (fort ? 1.5 : Math.min(b.w, b.d) * .35), z: b.z + b.d / 2 + p }]; };
  /** The building actually under a screen point: the nearest one the ray meets before it meets the ground. */
  function buildingAt(px, py) {
    const r0 = engine.getRenderingCanvas().getBoundingClientRect(), ray = scene.createPickingRay(px - r0.left, py - r0.top, B.Matrix.Identity(), cam); // CSS pixels: Babylon applies the device pixel ratio itself
    const g = groundAt(px, py), tg = g ? Math.hypot(g.x - ray.origin.x, g.z - ray.origin.z) / Math.max(1e-6, Math.hypot(ray.direction.x, ray.direction.z)) : Infinity;
    let best = null, bt = tg + .5;
    for (const b of BUILDINGS) { const [mn, mx] = bbox(b); let t = hitBox(ray.origin, ray.direction, mn, mx);
      if (b.kind === 'church') { const tx = b.x + b.w / 2 - 2.6, tz = b.z - b.d / 2 + 2.6, y0 = hAt(b.x, b.z); t = Math.min(t, hitBox(ray.origin, ray.direction, { x: tx - 2.8, y: y0, z: tz - 2.8 }, { x: tx + 2.8, y: y0 + 21, z: tz + 2.8 })); }
      if (t < bt) { bt = t; best = b; } }
    return best;
  }
  // a gold glow round the building the cursor is on, or that the selected crews are making for
  const hlMat = new B.StandardMaterial('lhlM', scene); hlMat.disableLighting = true; hlMat.emissiveColor = new C3(1, .8, .3); hlMat.alpha = .16; hlMat.backFaceCulling = false;
  const hls = [0, 1, 2, 3, 4, 5].map(i => { const m = B.MeshBuilder.CreateBox('lhl' + i, { size: 1 }, scene); m.material = hlMat; m.isPickable = false; m.setEnabled(false); m.applyFog = false; return m; });
  const edgeCol = new B.Color4(1, .85, .35, 1);
  hls.forEach(m => { m.enableEdgesRendering(); m.edgesWidth = 6; m.edgesColor = edgeCol; });
  function highlight(list) { hls.forEach((m, i) => { const b = list[i]; if (!b || b.taken) { m.setEnabled(false); return; } const [mn, mx] = bbox(b);
    m.setEnabled(true); m.position.set((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, (mn.z + mx.z) / 2); m.scaling.set(mx.x - mn.x + .4, mx.y - mn.y + .4, mx.z - mn.z + .4); }); }
  const _o = new V3(), _sp = new V3();
  function toScreen(x, y, z) {
    const w = engine.getRenderWidth(), h = engine.getRenderHeight(), c = engine.getRenderingCanvas();
    _o.set(x, y, z); B.Vector3.ProjectToRef(_o, B.Matrix.IdentityReadOnly, scene.getTransformMatrix(), cam.viewport.toGlobal(w, h), _sp);
    if (_sp.z < 0 || _sp.z > 1) return null; return { x: _sp.x * c.clientWidth / w, y: _sp.y * c.clientHeight / h, d: V3.Distance(_o, cam.position) };
  }
  /** Is a screen point on the sloop? (within her length, projected) */
  function shipAt(px, py) { const S = W.ship; if (!S) return false; const a = toScreen(S.x, 4, S.z), b = toScreen(S.x + Math.sin(S.hdg) * 9, 4, S.z + Math.cos(S.hdg) * 9); if (!a || !b) return false;
    const r = Math.max(26, Math.hypot(a.x - b.x, a.y - b.y)); return Math.hypot(px - a.x, py - a.y) < r; }
  return { scene, cam, sunDir, ocean, build, sync, marks, groundAt, buildingAt, toScreen, highlight, shipAt, preview: PV.preview, deckAt: lz => deckReady ? deckAt(lz) - .1 : null };
}
