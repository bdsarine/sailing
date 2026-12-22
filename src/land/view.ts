// @ts-nocheck
import { Emissions } from '../render/emissions';
// The raid's picture: its own Babylon scene with the cove, the town at dawn, the sea, palms, jungle and scrub, every man
// as a thin instance, the townsfolk running, crew colours, musket smoke, the church bell, and the selection marks.
// Reads the simulation (W) and never changes it. Everything is made on first use (initView), so the naval game starts
// without a second scene and ocean.
import { B, V3, C3, engine, useGPU } from '../game/core';
import { actx, noise, soundOn } from '../game/fx';
import { OceanGPU } from '../render/oceanGPU';
import { PAL_UNIFORMS, DAY_PAL, applyPal } from '../render/palette';
import * as MAP from './terrain';
import { Q as QL, bindShadows } from '../render/quality';
import { hAt, coastD, kindAt, COVER, vn, smooth, BUILDINGS, FORTS, PLAZA, QUAY, COVE, LOOKOUT, BOUNDS, COAST, CLIFFS, RIVER, BRIDGES, riverAt, bridgeDeck } from './terrain';
import { kitMaterials } from './kit/materials';
import { townDamage } from './kit/damage';
import { buildCoast } from './kit/coast';
import { buildTown } from './kit/buildings';
import { scatterRocks } from './kit/rocks';
import { footRocks } from './kit/cliffFoot';
import { takeGrid, wrecker } from './prepare';
import { buildGround } from './kit/ground';
import { addSway, setSwayTime, setSwayWind } from './kit/sway';
import { plantTown } from './kit/gardens';
import { treeKit } from './kit/trees';
import { cliffPlants } from './kit/cliffPlants';
import { W, live, SHIP, SWING, ashore } from './sim';
import { loadMen } from './men';
import { Anim, gaitTable, oneGait, manner } from './anim';
import { newBody, pinBody, stepBody, footing, calmBody } from './motion';
import { onQuay, addSolids } from './nav';
import { gunfire } from './gunfire';
import { runOut } from '../sim/broadside';
/** Resolve a model on demand. The packaged game uses window.<NAME>_LOAD, older pages set <NAME>_URL directly. */
const assetUrl = (name, file) => Promise.resolve(window[name + '_LOAD'] ? window[name + '_LOAD']() : window[name + '_URL'] || file);

export const V: any = {};
/** The player's camera in the raid: it turns all the way round, but only tilts a little, from nearly overhead
 *  (betaMin, from straight down) to about 30 degrees below the horizon (betaMax), and never comes in closer than rMin.
 *  So it never nears the ground and never looks out toward the horizon, and the town in view stays about what it was.
 *  ?freecam gives back the old wide range (down to street level), for the map review shots (tools/map/shoot). */
export const FREE_CAM = typeof location !== 'undefined' && /[?&]freecam\b/.test(location.search);
export const RAID_CAM = FREE_CAM ? { betaMin: .25, betaMax: 1.4, rMin: 7, rMax: 560 } : { betaMin: .6, betaMax: 1.05, rMin: 60, rMax: 480 };
export function initView() { if (!V.scene) Object.assign(V, create()); return V; }

function create() {
  const D2R = Math.PI / 180, rnd = (a = 1) => (Math.random() * 2 - 1) * a;
  const scene = new B.Scene(engine);
  scene.clearColor = new B.Color4(.86, .8, .74, 1);
  scene.fogMode = B.Scene.FOGMODE_EXP2; scene.fogDensity = .00085; scene.fogColor = new C3(.8, .79, .76);   // a cool grey haze: far hills fall back in layers
  scene.skipPointerMovePicking = true;
  // dawn: the sun just up over the sea to the east, long shadows west across the town
  const SUN_AZ = 104 * D2R, SUN_EL = 21 * D2R;   // (a little after sunrise: low enough for long shadows, high enough for colour)
  const sunDir = new V3(Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), Math.cos(SUN_AZ) * Math.cos(SUN_EL));
  const hemi = new B.HemisphericLight('lhemi', new V3(0, 1, 0), scene); hemi.intensity = .85; hemi.diffuse = new C3(.78, .82, .95); hemi.groundColor = new C3(.42, .36, .3);
  const sun = new B.DirectionalLight('lsun', sunDir.scale(-1), scene); sun.intensity = 2.1; sun.diffuse = new C3(1, .8, .6); sun.position = sunDir.scale(300);

  /* ---------- camera ---------- */
  const cam = new B.ArcRotateCamera('lcam', -Math.PI / 2, 1.05, 150, new V3(0, 4, 70), scene);
  Object.assign(cam, { minZ: .5, maxZ: 7000, fov: .8, lowerRadiusLimit: RAID_CAM.rMin, upperRadiusLimit: RAID_CAM.rMax, lowerBetaLimit: RAID_CAM.betaMin, upperBetaLimit: RAID_CAM.betaMax });
  const pipe = new B.DefaultRenderingPipeline('lpp', true, scene, [cam]);
  pipe.samples = 4; pipe.bloomEnabled = true; pipe.bloomThreshold = .9; pipe.bloomWeight = .2;
  pipe.imageProcessing.toneMappingEnabled = true; pipe.imageProcessing.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES;
  pipe.imageProcessing.exposure = 1.3; pipe.imageProcessing.contrast = 1.08;
  pipe.imageProcessing.vignetteEnabled = true; pipe.imageProcessing.vignetteWeight = .7; pipe.imageProcessing.vignetteColor = new B.Color4(.08, .06, .1, 0);
  // the grade: warm, golden highlights from the low sun, cool blue-green in the shade
  { const cc = new B.ColorCurves(); cc.globalSaturation = 12; cc.highlightsHue = 35; cc.highlightsDensity = 18; cc.highlightsSaturation = 25;
    cc.shadowsHue = 200; cc.shadowsDensity = 22; cc.shadowsSaturation = 18; cc.midtonesHue = 30; cc.midtonesDensity = 6;
    pipe.imageProcessing.colorCurvesEnabled = true; pipe.imageProcessing.colorCurves = cc; }
  // the shade where things meet the ground and one another (screen-space ambient occlusion); ?nossao turns it off
  // (High quality only: it costs a full extra pass over the scene; Medium and Low go without)
  let ao = null; const aoOn = on => { try { const PM = scene.postProcessRenderPipelineManager;
      if (on && !ao) { ao = new B.SSAO2RenderingPipeline('lssao', scene, { ssaoRatio: .5, blurRatio: .5 }, [cam], false);
        Object.assign(ao, { radius: 1.6, totalStrength: 1.1, base: .12, samples: 12, maxZ: 260, minZAspect: .3, expensiveBlur: false }); }
      else if (on) PM.attachCamerasToRenderPipeline('lssao', cam); else if (ao) PM.detachCamerasFromRenderPipeline('lssao', cam); } catch (e) { console.warn('No ambient occlusion:', e); } };
  if (!/nossao/.test(location.search)) aoOn(QL.cur.ssao);
  { const off = QL.onChange(c => { if (!/nossao/.test(location.search)) aoOn(c.ssao); lodUpdate(true); }); scene.onDisposeObservable.add(off); }

  /* ---------- sky and sea ---------- */
  const sky = B.MeshBuilder.CreateSphere('lsky', { diameter: 5000, segments: 24, sideOrientation: B.Mesh.BACKSIDE }, scene);
  sky.infiniteDistance = true; sky.applyFog = false; sky.isPickable = false;
  const ocean = useGPU ? new OceanGPU(scene, sky, sunDir) : null;
  // the shore for the swell to die down toward (WebGPU only: elsewhere the sea is flat): 1 in the open sea; less in water
  // sheltered from it (the fetch over a fan of bearings, ended by land or a reef, as the surf works it out in kit/coast.ts);
  // nothing at the water's edge, so the shallows, surf and swash laid over the sea there never have the swell through them
  if (ocean) { const N = 128, X0 = BOUNDS.x0 - 300, Z0 = BOUNDS.z0 - 300, WX = BOUNDS.x1 - BOUNDS.x0 + 600, WZ = BOUNDS.z1 - BOUNDS.z0 + 600, px = new Uint8Array(N * N * 4);
    const fan = [0, .785, 1.571, 2.356, 3.142, 3.927, 4.712, 5.498];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = X0 + (i + .5) / N * WX, z = Z0 + (j + .5) / N * WZ, d = coastD(x, z); let k = 0;
      if (d < 0) { let sum = 0; for (const a of fan) { const dx = Math.cos(a), dz = Math.sin(a); let f = 8;
          while (f < 700) { const qx = x + dx * f, qz = z + dz * f, qd = coastD(qx, qz); if (qd >= 0 || (qd < -30 && hAt(qx, qz) > -1.8)) break; f += 16; } sum += f; }
        const open = sum / fan.length / 700; k = (.18 + .82 * smooth(.25, .85, open)) * smooth(2, 55, -d); }
      const v = Math.round(k * 255), o = (j * N + i) * 4; px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = 255; }
    const t = new B.RawTexture(px, N, N, B.Constants.TEXTUREFORMAT_RGBA, scene, false, false, B.Texture.BILINEAR_SAMPLINGMODE);
    ocean.setShore(t, X0, Z0, WX, WZ); }
  if (!ocean) { // WebGL: the shared GLSL sky, and a plain sheet of water
    const sm = new B.ShaderMaterial('lskyM', scene, { vertex: 'sky', fragment: 'sky' }, { attributes: ['position'], uniforms: ['worldViewProjection', 'sunDir', 'time', ...PAL_UNIFORMS] });
    applyPal(sm, DAY_PAL); sm.backFaceCulling = false; sm.disableDepthWrite = true; sky.material = sm; sm.setVector3('sunDir', sunDir); sm.setFloat('time', 0);
    const water = B.MeshBuilder.CreateGround('lwater', { width: 6000, height: 6000 }, scene); water.position.y = .05;
    const wm = new B.StandardMaterial('lwaterM', scene); wm.diffuseColor = new C3(.1, .3, .36); wm.specularColor = new C3(.7, .55, .4); wm.specularPower = 110; wm.alpha = .92;
    water.material = wm; water.isPickable = false; water.alphaIndex = 0; }
  const windTo = new V3(-.4, 0, .9).normalize(); setSwayWind(windTo.x, windTo.z); // a land breeze will not come until the day warms: a light onshore air

  /* ---------- morning mist: soft sheets lying low in the hollows, drifting, thinning as the day comes on ---------- */
  const mist = (() => { const N = 128, t = new B.DynamicTexture('lmistT', { width: N, height: N }, scene, true), g = t.getContext(), im = g.createImageData(N, N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const dx = i / N - .5, dz = j / N - .5, r = Math.hypot(dx, dz) * 2, k = (j * N + i) * 4;
      const n = vn(i * .08, j * .08) * .6 + vn(i * .2 + 3, j * .2) * .4; im.data[k] = 238; im.data[k + 1] = 232; im.data[k + 2] = 222; im.data[k + 3] = Math.max(0, (1 - r) * (n * 1.3 - .25)) * 255; }
    g.putImageData(im, 0, 0); t.update(); t.hasAlpha = true;
    const m = new B.StandardMaterial('lmistM', scene); m.diffuseTexture = t; m.useAlphaFromDiffuseTexture = true; m.disableLighting = true; m.emissiveColor = new C3(1, .97, .92); m.backFaceCulling = false; m.alpha = .3;
    const plane = B.MeshBuilder.CreatePlane('lmist', { size: 1 }, scene); plane.rotation.x = Math.PI / 2; plane.bakeCurrentTransformIntoVertices(); plane.material = m; plane.isPickable = false;
    let s3 = 5; const q = () => (s3 = (s3 * 16807) % 2147483647) / 2147483647; const L = [];
    for (let i = 0; i < 4000 && L.length < 70; i++) { const x = BOUNDS.x0 + q() * (BOUNDS.x1 - BOUNDS.x0), z = BOUNDS.z0 + q() * (BOUNDS.z1 - BOUNDS.z0), h = hAt(x, z);
      // in the jungle hollows and over the mangrove, not over the landing, the town or open water where the play is
      const low = h > -1 && h < 9 && (kindAt(x, z) === 3 || kindAt(x, z) === 4) && Math.hypot(x - COVE.x, z - COVE.z) > 150 && Math.hypot(x, z) > 160;
      if (!low) continue; const y = Math.max(0, h) + 3 + q() * 5; let sc = 60 + q() * 90; const a = q() * 6.28;
      // as wide as the hollow it lies in (and drifts along), so it never cuts into a hillside with a hard line
      const free = R => { for (let d = 0; d <= 40; d += 10) for (let k = 0; k < 8; k++) if (hAt(x + Math.cos(k * .785) * R, z + d + Math.sin(k * .785) * R) > y - .4) return false; return true; };
      while (sc >= 40 && !(free(sc * .4) && free(sc * .2))) sc -= 12; if (sc >= 40) L.push({ x, z, y, s: sc, a }); }
    const buf = new Float32Array(L.length * 16); plane.thinInstanceSetBuffer('matrix', buf, 16, false); plane.thinInstanceCount = L.length; plane.alwaysSelectAsActiveMesh = true;
    return { plane, m, L, buf }; })();

  /* ---------- the land ---------- */
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const { grid, town, coast: rockAndShore } = takeGrid(QL.cur.ground);
  const { mesh: ground } = buildGround(scene, { prepared: grid, lite: QL.level === 0 });
  /* ---------- the coast: cliffs, caves, crags, shallows, surf, swash, the river (kit/coast.ts) ---------- */
  const KM = kitMaterials(scene);
  const coast = buildCoast(scene, MAP, KM, { prepared: rockAndShore });
  ground.receiveShadows = true; ground.isPickable = false;

  /* ---------- helpers ---------- */
  const paint = (m, c) => { m.setVerticesData(B.VertexBuffer.ColorKind, new Float32Array(m.getTotalVertices() * 4).map((_, i) => [...c, 1][i % 4])); return m; };
  const box = (w, h, d, x, y, z, c, ry = 0) => { const m = B.MeshBuilder.CreateBox('p', { width: w, height: h, depth: d }, scene); m.position.set(x, y, z); m.rotation.y = ry; m.bakeCurrentTransformIntoVertices(); return paint(m, c); };
  const solid = (name, parts, spec = .04) => { const m = B.Mesh.MergeMeshes(parts, true, true); m.name = name; const mt = new B.StandardMaterial(name + 'M', scene); mt.specularColor = new C3(spec, spec, spec); m.material = mt; m.isPickable = false; return m; };
  function instances(mesh, list, colors) { const m = new Float32Array(list.length * 16), c = colors ? new Float32Array(list.length * 4) : null;
    list.forEach((M, i) => { M.copyToArray(m, i * 16); if (c) c.set(colors[i], i * 4); });
    mesh.thinInstanceSetBuffer('matrix', m, 16, true); if (c) mesh.thinInstanceSetBuffer('color', c, 4, true); mesh.isPickable = false; return mesh; }
  /* distance levels for the plants (thousands of them): each set is split again whenever the camera moves, into the
     detailed model near the camera, simpler ones further off, none past o.far or outside the view. Near ones out of view
     are kept only if they cast a shadow into it. The quality level stretches the distances (QL.cur.lod) and pulls in o.far. */
  const LODS = []; let lodK = 0; const lodAt = new V3(1e9, 0, 0), lodFw = new V3();
  function lodSet(levels, list, colors, o = {}) { levels = levels.filter(L => L.m); const n = list.length; if (!n) { levels.forEach(L => L.m.setEnabled(false)); return; }
    const mats = new Float32Array(n * 16), cols = colors ? new Float32Array(n * 4) : null; list.forEach((M, i) => { M.copyToArray(mats, i * 16); if (cols) cols.set(colors[i], i * 4); });
    const bs = levels[0].m.getBoundingInfo().boundingSphere, c = bs.center, P = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const b = i * 16, sx = Math.hypot(mats[b], mats[b + 1], mats[b + 2]), sy = Math.hypot(mats[b + 4], mats[b + 5], mats[b + 6]);
      P[i * 4] = mats[b + 12] + c.x * sx; P[i * 4 + 1] = mats[b + 13] + c.y * sy; P[i * 4 + 2] = mats[b + 14] + c.z * sx; P[i * 4 + 3] = bs.radius * Math.max(sx, sy); }
    for (const L of levels) { L.M = new Float32Array(mats); L.C = cols ? new Float32Array(cols) : null; L.m.thinInstanceSetBuffer('matrix', L.M, 16, false); if (cols) L.m.thinInstanceSetBuffer('color', L.C, 4, false);
      L.m.thinInstanceRefreshBoundingInfo(false); L.m.isPickable = false; L.m.alwaysSelectAsActiveMesh = true; }
    LODS.push({ levels, mats, cols, P, n, o }); lodUpdate(true); }
  const NOLOD = /[?&]nolod\b/.test(location.search);   // (a test switch: the first split only)
  function lodUpdate(force = false) { if (!LODS.length || (NOLOD && !force)) return; const cp = cam.globalPosition, fw = cam.getDirection(B.Axis.Z);
    if (!force && ((++lodK & 1) || (B.Vector3.DistanceSquared(cp, lodAt) < .3 && B.Vector3.Dot(fw, lodFw) > .9999))) return;
    lodAt.copyFrom(cp); lodFw.copyFrom(fw); const cur = QL.cur;
    // the camera's own view (scene.frustumPlanes is left at whichever shadow cascade rendered last)
    const planes = B.Frustum.GetPlanes(cam.getTransformationMatrix(true));
    for (const S of LODS) { const { levels, mats, cols, P, n, o } = S, cnt = levels.map(() => 0), far = (o.far || 1e9) * cur.cull;
      for (let i = 0; i < n; i++) { const x = P[i * 4], y = P[i * 4 + 1], z = P[i * 4 + 2], r = P[i * 4 + 3], d = Math.hypot(x - cp.x, y - cp.y, z - cp.z);
        if (d - r > far) continue;
        let vis = true; if (planes) for (let p = 0; p < 6; p++) { const pl = planes[p], nn = pl.normal; if (nn.x * x + nn.y * y + nn.z * z + pl.d < -(r + 4)) { vis = false; break; } }
        let li = 0; const dd = d * cur.lod; while (li < levels.length - 1 && dd > levels[li].to) li++;
        if (!vis && !(o.cast && li === 0 && d < 70)) continue;
        const k = cnt[li]++, L = levels[li]; L.M.set(mats.subarray(i * 16, i * 16 + 16), k * 16); if (cols) L.C.set(cols.subarray(i * 4, i * 4 + 4), k * 4); }
      // (an empty level is switched off, never drawn with no copies: Babylon then drops the instance defines from the
      //  shader while the colour buffer stays bound, and the shared plant material fails to compile)
      levels.forEach((L, j) => { L.m.setEnabled(cnt[j] > 0); if (cnt[j]) { L.m.thinInstanceCount = cnt[j]; L.m.thinInstanceBufferUpdated('matrix'); if (cols) L.m.thinInstanceBufferUpdated('color'); } }); } }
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

  /* ---------- the town: houses, church, forts, waterfront, streets, bridges (kit/buildings.ts) ---------- */
  const TOWN = buildTown(scene, MAP, KM, town); if (!TOWN.worker) wrecker(w => { TOWN.worker = w; });
  addSolids(TOWN.solids);   // (the raid worker's nav fields have them already: then this does nothing)
  // The combat simulation is horizontal. Project figures and standards onto
  // the same sloping stone surface as the fixed guards, including during a raid.
  function footHeight(m,x,z) {
    const y = walkHeight(x,z);
    if (!m.passage) return y;
    const b = m.passage.b, d = b.entrance; if (!Number.isFinite(d?.y)) return y;   // a door whose sill isn't known: the ground will do
    const depth = (x-d.x)*d.nx + (z-d.z)*d.nz;
    if (b.kind === 'church') return Math.max(y,d.y + Math.min(.18, .18 - Math.max(0,depth-.75)*.32));
    return depth < .5 ? Math.max(y,d.y) : y;
  }
  const ramps = MAP.FORTS.map(f => TOWN.towers[f.id].ramp);
  const walkHeight = (x, z) => {
    const ground = hAt(x, z);
    for (const r of ramps) {
      const dx = x - r.x, dz = z - r.z;
      if (Math.abs(dx * r.nz - dz * r.nx) > 1.75) continue;
      const along = dx * r.nx + dz * r.nz;
      if (along >= -.35 && along <= r.length)
        return Math.max(ground, r.start + (r.end - r.start) * Math.max(0, along / r.length));
    }
    return ground;
  };
  // Select different physical barrels for each volley. Keep this visual offset
  // local to the renderer so range, accuracy, impact time and damage stay intact.
  function fortVolley(event) {
    const tower = TOWN.towers[event.f.id], free = tower.guns.filter(g => !g.down); tower.fired = [];
    for (const ball of event.balls) { if (!free.length) break;
      const score = g => (g.nx * event.rx + g.nz * event.rz) * 16 - Math.hypot(ball.x0 - g.x, ball.z0 - g.z);
      const best = free.reduce((a,b) => score(a) > score(b) ? a : b);
      free.splice(free.indexOf(best), 1); tower.fired.push(best);
      ball.muzzle = new V3(best.x + best.nx * 2.62, tower.walk + .95, best.z + best.nz * 2.62); ball.out = new V3(best.nx, 0, best.nz);
    }
  }
  const fortFlags = [];
  for (const fl of TOWN.flags) { const pole = B.MeshBuilder.CreateCylinder('fpole', { height: 8, diameter: .14, tessellation: 5 }, scene); pole.material = poleMat; pole.isPickable = false; pole.position.set(fl.x, fl.y + 4, fl.z);
    const cloth = B.MeshBuilder.CreatePlane('fcloth', { width: 2.4, height: 1.6 }, scene); cloth.material = flagMats[1]; cloth.parent = pole; cloth.position.set(1.25, 2.8, 0); cloth.isPickable = false;
    fortFlags.push({ f: fl.f, pole, cloth }); }
  /** Soldiers posted in the forts: gunners by the guns, sentries on the bastions, a guard at each gate (drawn in drawPeople). */
  const POSTS = TOWN.posts.map((p, i) => ({ ...p, i, x: p.x, z: p.z, yaw: p.yaw, pyaw: p.yaw }));
  /* ---------- rocks: on the beaches, heaped at the cliffs' feet, along the river, out on the hillsides ---------- */
  { const spots = []; let s4 = 41, nFoot = 0; const q = () => (s4 = (s4 * 16807) % 2147483647) / 2147483647;
    // at the cliffs' feet: kit/cliffFoot.ts (counted, and the dice thrown, as if they were still strewn here, so the rest of the island's boulders stay where they were)
    for (const c of CLIFFS) for (let s = 0; s < c.L; s += 3) if (MAP.cliffH(c, s) >= 2) for (let k = 0; k < 12; k++) q(), k % 6 || nFoot++;
    for (let i = 0; i < COAST.length - 1; i++) { const A = COAST[i], Bq = COAST[i + 1], L = Math.hypot(Bq.x - A.x, Bq.z - A.z);
      for (let s = 0; s < L; s += 9) { if (q() > .35) continue; const x = A.x + (Bq.x - A.x) * s / L + (q() - .5) * 8, z = A.z + (Bq.z - A.z) * s / L + (q() - .5) * 8; if (MAP.cliffHere(x, z) > 1.5 || Math.hypot(x - COVE.x, z - COVE.z) < 30 || (x > -60 && x < 70 && z > -100 && z < -40)) continue;
        const sc = .5 + q() * 1.6; if (x > -118 && x < 128 && z > -110 && z < -40) continue;   // (none on the town's quay)
        spots.push({ x, y: hAt(x, z) - .2 * sc, z, s: sc, sy: sc * .6, tilt: .4 }); } }
    for (let s = 0, L = riverAt(0, 0).L; s < L; s += 5) { const P = RIVER.pts; let acc = 0, i = 0; while (i < P.length - 2 && acc + Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z) < s) { acc += Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z); i++; }
      const A = P[i], Bq = P[i + 1], L = Math.hypot(Bq.x - A.x, Bq.z - A.z), t = Math.min(1, (s - acc) / L), cx = A.x + (Bq.x - A.x) * t, cz = A.z + (Bq.z - A.z) * t, nx = -(Bq.z - A.z) / L, nz = (Bq.x - A.x) / L;
      if (BRIDGES.some(b => Math.hypot(cx - b.x, cz - b.z) < b.len / 2 + 3) || q() < .4) continue; const rr = riverAt(cx, cz), side = q() < .5 ? -1 : 1, o = side * (rr.hw * (.7 + q() * .5)), x = cx + nx * o, z = cz + nz * o, sc = .4 + q() * 1.1;
      spots.push({ x, y: hAt(x, z) - .15 * sc, z, s: sc, sy: sc * .55, tilt: .3 }); }
    for (let i = 0; i < 20000 && spots.length < 1400 - nFoot; i++) { const x = BOUNDS.x0 - 100 + q() * (BOUNDS.x1 - BOUNDS.x0 + 200), z = BOUNDS.z0 - 100 + q() * (BOUNDS.z1 - BOUNDS.z0 + 200), h = hAt(x, z);
      if (h < 6 || kindAt(x, z) === 5 || MAP.trackD(x, z) < 7 || (rq => rq.d < rq.hw + 4)(riverAt(x, z))) continue; const sl = Math.hypot(hAt(x + 2, z) - hAt(x - 2, z), hAt(x, z + 2) - hAt(x, z - 2)) / 4; if (sl < .35 && q() > .04) continue;
      if (BUILDINGS.some(b => Math.abs(x - b.x) < b.w / 2 + 10 && Math.abs(z - b.z) < b.d / 2 + 10)) continue; const sc = .8 + q() * 2.4 * Math.min(1, sl * 1.5); const sy = sc * (.45 + q() * .35); spots.push({ x, y: h - .4 * sy - Math.min(1.6, sl) * sc * .4, z, s: sc, sy, tilt: .6, tint: .62 + q() * .2 }); }
    spots.push(...footRocks(MAP));
    const RK = scatterRocks(scene, 'kRocks', spots, { kinds: 6, col: [.98, .94, .85], moss: [.6, .6, .46], mix: .75 }); RK.meshes.forEach(m => { m.receiveShadows = true; }); var ROCKS = RK.meshes; }
  /* ---------- the plants (kit/trees.ts): jungle trees, palms, fruit trees, undergrowth, scrub, mangrove, grass ---------- */
  const rock = B.MeshBuilder.CreateIcoSphere('lrock', { radius: 1, subdivisions: 1, flat: true }, scene);
  const rm = new B.StandardMaterial('lrockM', scene); rm.diffuseColor = new C3(.55, .52, .46); rm.specularColor = new C3(.05, .05, .05); rock.material = rm;
  const clearOf = (x, z, pad) => !BUILDINGS.some(b => Math.abs(x - b.x) < b.w / 2 + pad + (b.kind === 'fort' ? 8 : 0) && Math.abs(z - b.z) < b.d / 2 + pad + (b.kind === 'fort' ? 8 : 0))
    && !COVER.some(c => Math.hypot(x - c.x, z - c.z) < c.r + 2) && Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) > 14 && Math.hypot(x - MAP.WATCH.x, z - MAP.WATCH.z) > 9 + pad && Math.hypot(x - COVE.x, z - COVE.z - 18) > 28 && Math.hypot(x - PLAZA.x, z - PLAZA.z) > PLAZA.r + 2
    && !BRIDGES.some(b => Math.hypot(x - b.x, z - b.z) < b.len / 2 + 12) && (rq => rq.d > rq.hw + 1.5)(riverAt(x, z));   // nothing growing on the bridges or in the river
  const rx0 = BOUNDS.x0 - 120, rxw = BOUNDS.x1 - BOUNDS.x0 + 240, rz0 = BOUNDS.z0 - 120, rzw = BOUNDS.z1 - BOUNDS.z0 + 240;
  const CLIFFTOP = cliffPlants(MAP);   // what grows on the sea cliffs, and the loose stones along their brinks
  { const rl = [], rc = [];   // boulders heaped in the cover spots
    for (const cv of COVER) { const n = Math.round(cv.r * cv.r * .09);
      for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * cv.r, x = cv.x + Math.cos(a) * d, z = cv.z + Math.sin(a) * d, y = hAt(x, z), s = .6 + r() * 1.6;
        rl.push(B.Matrix.Compose(new V3(s * (1 + r()), s * (.5 + r() * .5), s * (1 + r())), B.Quaternion.FromEulerAngles(0, r() * 6, 0), new V3(x, y - .2 * s, z))); rc.push([1, 1, 1, 1]); } }
    for (const p of CLIFFTOP.stones) rc.push(p.col), rl.push(B.Matrix.Compose(new V3(p.sx, p.sy, p.sz), B.Quaternion.FromEulerAngles(.3, p.ry, 0), new V3(p.x, p.y, p.z)));
    instances(rock, rl, rc); }
  const TK = treeKit(scene, { low: QL.level === 0 }), PLANT_CASTERS = [];
  { let s2 = 99; const q = () => (s2 = (s2 * 16807) % 2147483647) / 2147483647;
    const edge = (x, z, k, d = 9) => [[d, 0], [-d, 0], [0, d], [0, -d]].some(([a, b]) => kindAt(x + a, z + b) !== k);
    // a set per plant variant: its copies' placements and tints
    const sets = new Map(), S = (lv) => { if (!sets.has(lv)) sets.set(lv, { L: [], C: [] }); return sets.get(lv); };
    // greens of several species: deep, olive, yellowish, blue-dark; the instance colour multiplies the leaf texture
    const GREENS = [[.9, 1, .88], [1.02, 1, .76], [1.12, 1.05, .7], [.82, .94, .95], [.95, 1.02, .82], [1.18, 1.04, .66], [.86, .9, .8]];
    const tint = (k = 1) => { const g = (.72 + q() * .3) * k, P = GREENS[Math.floor(q() * GREENS.length)]; return [P[0] * g, P[1] * g, P[2] * g, 1]; };
    const put = (lv, x, z, sc, sy = sc, tilt = 0, col = tint(), dy = -.15) => { const st = S(lv);
      st.L.push(B.Matrix.Compose(new V3(sc, sy, sc), B.Quaternion.FromEulerAngles((q() - .5) * tilt, q() * 6.283, (q() - .5) * tilt), new V3(x, hAt(x, z) + dy, z))); st.C.push(col); };
    // a palm leans out over the sand toward the water (down the slope of the distance to the shore), more near the edge
    const putPalm = (lv, x, z, sc, d) => { const gx = coastD(x + 3, z) - coastD(x - 3, z), gz = coastD(x, z + 3) - coastD(x, z - 3), gl = Math.hypot(gx, gz) || 1;
      let lx = -gx / gl, lz = -gz / gl; const near = Math.max(0, 1 - d / 40), wob = (q() - .5) * 1.1, c = Math.cos(wob), sn = Math.sin(wob); [lx, lz] = [lx * c - lz * sn, lx * sn + lz * c];
      const th = near > 0 ? .06 + near * (.12 + q() * .16) : q() * .1, st = S(lv), col = tint(1.02);
      if (hAt(x, z) < -1) return;   // (not on the sea floor inside a cliff, its crown sticking out of the rock)
      // the trunk's own curve bends toward +x: turn it to lean the same way as the tilt
      st.L.push(B.Matrix.Scaling(sc, sc, sc).multiply(B.Matrix.RotationY(-Math.atan2(lz, lx))).multiply(B.Matrix.RotationAxis(new V3(lz, 0, -lx), th)).multiply(B.Matrix.Translation(x, hAt(x, z) - .15, z)));
      st.C.push(col); };
    const steep = (x, z) => Math.hypot(hAt(x + 1.5, z) - hAt(x - 1.5, z), hAt(x, z + 1.5) - hAt(x, z - 1.5)) / 3;   // (no tree stands on a rock face)
    const n = { palm: 0, tree: 0, under: 0, bush: 0, man: 0, tuft: 0 };
    for (let i = 0; i < 90000; i++) { const x = rx0 + q() * rxw, z = rz0 + q() * rzw, k = kindAt(x, z);
      if (k === 0 || k === 1 && MAP.trackD(x, z) < 3.5) continue; const d = coastD(x, z);   // (nor where a track crosses a beach)
      if (k === 5) continue;   // the town's ground: its trees are laid out with the houses (kit/gardens.ts planTown)
      if ((k === 1 && d > 5 && q() < .35 || k === 2 && q() < .03) && n.palm < 560 && clearOf(x, z, 4) && steep(x, z) < .95 && MAP.trackD(x, z) > 4.2) { putPalm(TK.palm[Math.floor(q() * 3)], x, z, .75 + q() * .4, d); n.palm++; continue; }
      // the jungle: a broken canopy of round-headed and spreading trees, one in seven an emergent silk-cotton above it
      if (k === 3 && n.tree < 3300 && (edge(x, z, 3) ? q() < .6 : q() < .5) && clearOf(x, z, 3) && steep(x, z) < .95 && MAP.trackD(x, z) > 4.2) { const e = q(), v = e < .14 ? 2 : e < .45 ? 1 : 0, sc = (v === 2 ? .8 : .85) + q() * .4;
        put(TK.broad[v], x, z, sc, sc * (.88 + q() * .25), .06); n.tree++; continue; }
      if ((k === 3 && edge(x, z, 3, 14) && q() < .5 || k === 2 && q() < .1 && !edge(x, z, 2, 20)) && n.under < 2200 && clearOf(x, z, 2)) { put(TK.under[Math.floor(q() * 2)], x, z, .7 + q() * .7); n.under++; continue; }
      if ((k === 3 && q() < .5 || k === 2 && q() < .05) && n.bush < 3400 && clearOf(x, z, 2)) { const sc = .9 + q() * 1.1; put(TK.bush[Math.floor(q() * 2)], x, z, sc, sc * (.7 + q() * .4), 0, tint(.9), -.1); n.bush++; continue; }
      if (k === 4 && n.man < 650) { const sc = .75 + q() * .5; put(TK.mangrove[0], x, z, sc, sc, 0, tint(.85), Math.max(hAt(x, z), -.4) - hAt(x, z) - .1); n.man++; continue; }
      // grass and sedge on the open ground and the back of the beaches
      if ((k === 2 || k === 1 && d > 9) && n.tuft < 12000 && q() < .7 && MAP.streetD(x, z) > 2 && clearOf(x, z, .5)) { const sc = .7 + q() * .8; put(TK.tuft[0], x, z, sc, sc * (.7 + q() * .6), .2, [1, 1, 1, 1], -.04); n.tuft++; } }
    for (const p of CLIFFTOP.plants) { const st = S(TK[p.kind][p.v]); st.L.push(B.Matrix.FromArray(p.m)); st.C.push(p.col); }
    // Append after the wild scatter so garden edits never move the jungle.
    plantTown(MAP, TOWN, TK, put);
    for (const p of coast.ledges) put(TK.bush[Math.floor(q() * 2)], p.x, p.z, p.s, p.s * .8, .3, tint(.85), p.y - hAt(p.x, p.z));   // scrub on the crags' ledges
    const DIST = { broad: [45, 150], palm: [50, 170], under: [30], bush: [30], mangrove: [45], tuft: [] }, FAR = { under: 230, bush: 300, tuft: 120 };
    const ONLY = (/[?&]plantkinds=([a-z,]+)/.exec(location.search) || [])[1];   // (a test switch: only these kinds)
    for (const kind of ['broad', 'palm', 'under', 'bush', 'mangrove', 'tuft']) for (const lv of TK[kind]) { const st = ONLY && !ONLY.split(',').includes(kind) ? null : sets.get(lv);
      for (const part of ['leaf', 'bark']) { const ms = lv.map(L => L[part]); if (!ms[0]) continue;
        if (!st) { ms.forEach(m => m && m.setEnabled(false)); continue; }
        const cast = kind === 'broad' || kind === 'palm' || kind === 'mangrove';
        lodSet(ms.map((m, i) => ({ m, to: DIST[kind][i] ?? 1e9 })), st.L, part === 'leaf' ? st.C : null, { far: FAR[kind] || 0, cast });
        ms.forEach((m, i) => { if (!m) return; m.receiveShadows = kind !== 'tuft'; if (cast && (i < 2 || part === 'leaf')) PLANT_CASTERS.push(m); }); } }
    if (/[?&]plants\b/.test(location.search)) console.log('plants', JSON.stringify({ ...n, cliff: CLIFFTOP.plants.length, stones: CLIFFTOP.stones.length })); }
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
  function emissions(ps) {
    ps.q = new Emissions(ps, () => ({}));
    return ps.q;
  }
  function emit(ps, x, y, z, dx = 0, dz = 0, water = false) {
    const slot = ps.q.reserve();
    if (!slot) return;
    slot.x = x; slot.y = y; slot.z = z; slot.dx = dx; slot.dz = dz; slot.water = water;
  }
  const smoke = (() => { const ps = new B.ParticleSystem('lsmoke', 5000, scene); ps.particleTexture = smokeTex;
    Object.assign(ps, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 8, endSpriteCellID: 15, spriteCellChangeSpeed: 0, spriteRandomStartCell: true,
      updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD, minLifeTime: 6, maxLifeTime: 12, minSize: .6, maxSize: 1.1, emitRate: 0, minEmitPower: 1, maxEmitPower: 1,
      minAngularSpeed: -.2, maxAngularSpeed: .2, gravity: new V3(0, .05, 0) });
    ps.addSizeGradient(0, .5); ps.addSizeGradient(.08, 2.2); ps.addSizeGradient(.4, 5); ps.addSizeGradient(1, 8);
    ps.addColorGradient(0, new B.Color4(1, 1, 1, .75)); ps.addColorGradient(.15, new B.Color4(.97, .96, .94, .38)); ps.addColorGradient(.6, new B.Color4(.95, .95, .95, .12)); ps.addColorGradient(1, new B.Color4(.95, .95, .95, 0));
    ps.addLimitVelocityGradient(0, 8); ps.addLimitVelocityGradient(.15, 1); ps.addLimitVelocityGradient(1, .6); ps.limitVelocityDamping = .9;
    ps.emitter = V3.Zero(); const queue = emissions(ps); ps.startPositionFunction = (wm, pos, p) => { const q = queue.take() || { x: 0, y: -50, z: 0, dx: 0, dz: 0 }; pos.set(q.x + rnd(.3), q.y + rnd(.2), q.z + rnd(.3)); p._q = q; };
    ps.startDirectionFunction = (wm, dir, p) => { const q = p._q || { dx: 0, dz: 1 }; dir.set(q.dx * (3 + Math.random() * 4) + windTo.x * .6 + rnd(.6), .3 + Math.random() * .5, q.dz * (3 + Math.random() * 4) + windTo.z * .6 + rnd(.6)); };
    ps.start(); return ps; })();
  const flash = (() => { const ps = new B.ParticleSystem('lflash', 800, scene); ps.particleTexture = smokeTex;
    Object.assign(ps, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 0, endSpriteCellID: 3, spriteRandomStartCell: true, spriteCellChangeSpeed: 0,
      updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_ADD, minLifeTime: .06, maxLifeTime: .12, minSize: .5, maxSize: .9, emitRate: 0, color1: new B.Color4(1, .75, .35, 1), color2: new B.Color4(1, .6, .25, 1), colorDead: new B.Color4(1, .4, .1, 0), minEmitPower: 0, maxEmitPower: 0 });
    ps.emitter = V3.Zero(); const fq = emissions(ps); ps.startPositionFunction = (wm, pos) => { const q = fq.take() || { x: 0, y: -50, z: 0 }; pos.set(q.x, q.y, q.z); }; ps.start(); return ps; })();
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

  /* ---------- her: the player's own ship (vessel.ts: the battle's class, or the sloop for a raid from the chart) ---------- */
  const shipNode = new B.TransformNode('lship', scene), shipParts = [];
  // all of this is hers, and is made again when a raid brings another class (loadShip, from build)
  let shipKind = null, shipLoad = 0, RC, SLOOP_, SHIP_K, DECK0, DECK, deckReady = false, herGuns = [], FIN, sails = null, shipFlag = null, sailK = 0, sailOn = false;
  const deckAt = lz => DECK[Math.max(0, Math.min(DECK.length - 1, Math.floor(lz + DECK0)))];
  const LOOKS = { hull_side: [.3, .19, .11], wale: [.56, .4, .14], hull_inner: [.3, .2, .13], hull_black: [.07, .06, .05], hull_bottom: [.86, .84, .78],
    deck: [.78, .7, .6], wood: [.72, .62, .5], spar: [.62, .48, .32], iron: [.08, .08, .09], dark: [.03, .025, .02],
    gilt: [.7, .55, .3], frieze: [.13, .17, .32], port_red: [.5, .13, .08], glass: [.05, .06, .07], netting: [.66, .62, .53], blue: [.16, .22, .34] };
  const shipMats = {}; for (const [k, c] of Object.entries(LOOKS)) { const m = new B.StandardMaterial('lsm_' + k, scene); m.diffuseColor = new C3(...c); m.specularColor = new C3(.06, .06, .06); m.backFaceCulling = false; shipMats[k] = m; }
  // the painted ships (the man-of-war, the c.1760 frigate, 74 and schooner) wear their model's own texture where it is
  // their final colour (as model.ts dresses them in the battle); the sloop and brigantine are flat colours
  let ownMats = {}; const matFor = pbr => { const k = pbr?.name || 'wood';
    if (!FIN || !FIN.has(k) || !pbr?.albedoTexture) return shipMats[k] || shipMats.wood;
    if (ownMats[k]) return ownMats[k];
    const m = new B.StandardMaterial('lsm_' + SHIP.kind + '_' + k, scene); m.diffuseTexture = pbr.albedoTexture; m.specularColor = new C3(.06, .06, .06); m.backFaceCulling = false;
    m.diffuseColor = k === 'hull_side' && RC.era !== 1760 ? new C3(.9, .96, .96) : new C3(1, 1, 1); return (ownMats[k] = m); };
  const canvas = new B.StandardMaterial('lsail', scene); canvas.diffuseColor = new C3(.93, .89, .8); canvas.backFaceCulling = false; canvas.specularColor = new C3(0, 0, 0); canvas.emissiveColor = new C3(.08, .07, .05);
  // her sails, all in one mesh: each a 3 x 3 patch between four corners (TL, TR, BR, BL; a triangle repeats a corner),
  // bellied out along n (square sails fill forward). Set while she is under way, furled (hidden) at anchor.
  let SP = [], SI = [];
  const patch = (c, n = [0, 0, 0], belly = 0) => { const b = SP.length / 3;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const u = i / 2, v = j / 2, w = Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * .8 + .1)) * belly;
      for (let a = 0; a < 3; a++) { const top = c[0][a] + (c[1][a] - c[0][a]) * u, bot = c[3][a] + (c[2][a] - c[3][a]) * u; SP.push(top + (bot - top) * v + n[a] * w); } }
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const p = b + j * 3 + i; SI.push(p, p + 1, p + 4, p, p + 4, p + 3); } };
  const square = (z, y, hw, foot, fw) => patch([[-hw, y, z], [hw, y, z], [fw, foot, z + .3], [-fw, foot, z + .3]], [0, 0, 1], Math.min(2.4, (y - foot) * .12));
  function loadShip() {
    if (shipKind === SHIP.kind) return; shipKind = SHIP.kind; const my = ++shipLoad;
    // the last raid's ship goes
    for (const m of shipParts) { sg?.removeShadowCaster(m); m.dispose(); } shipParts.length = 0; sails?.dispose(); sails = null; shipFlag?.dispose(); shipFlag = null;
    for (const m of Object.values(ownMats)) { m.diffuseTexture?.dispose(); m.dispose(); } ownMats = {}; SP = []; SI = []; sailK = 0; sailOn = false; herGuns = [];
    RC = SHIP.C; SLOOP_ = SHIP.kind === 'sloop'; SHIP_K = Math.max(1, SHIP.L / 17.4);   // (her size against the sloop's)
    // her deck height in her own frame, a metre at a time from DECK0 m abaft her origin (measured from the model when it
    // loads; until then the class's own deck line)
    DECK0 = Math.max(10, Math.ceil(-SHIP.Z0) + 2); DECK = new Float32Array(Math.max(24, DECK0 + Math.ceil(SHIP.Z1) + 3)).fill(1.1); deckReady = false;
    if (!SLOOP_) for (let k = 0; k < DECK.length; k++) DECK[k] = RC.deckAt(Math.max(SHIP.Z0 + .3, Math.min(SHIP.Z1 - .3, k - DECK0 + .5)));
    FIN = RC.rig === 'ship' ? new Set(['hull_side', 'gilt', 'deck', 'frieze', 'netting', 'blue', ...(RC.era === 1760 ? ['hull_inner'] : [])])
      : RC.rig === 'schooner' && RC.era === 1760 ? new Set(['hull_side', 'hull_inner', 'deck']) : null;
    assetUrl(SHIP.model.toUpperCase(), './models/' + SHIP.model + '.glb').then(u => B.LoadAssetContainerAsync(u, scene, { pluginExtension: '.glb' })).then(c => {
    if (my !== shipLoad) { c.dispose(); return; }   // another raid, another ship, came in while she loaded
    c.addAllToScene(); const root = c.meshes[0]; root.parent = shipNode;
    // measure her parts in her own frame: stand her at the origin for a moment
    const keepP = shipNode.position.clone(), keepR = shipNode.rotation.clone(); shipNode.position.setAll(0); shipNode.rotation.setAll(0); shipNode.computeWorldMatrix(true);
    const box = {}; let tris = 0; for (const m of c.meshes) m.computeWorldMatrix(true); for (const m of c.meshes) { if (!m.getTotalVertices()) continue; m.isPickable = false; m.material = matFor(m.material); shipParts.push(m); tris += m.getTotalIndices() / 3;
      const nm = (/_primitive\d+$/.test(m.name) && m.parent ? m.parent.name : m.name); m.computeWorldMatrix(true); const bb = m.getBoundingInfo().boundingBox;
      const mn = box[nm]?.mn || new V3(1e9, 1e9, 1e9), mx = box[nm]?.mx || new V3(-1e9, -1e9, -1e9); box[nm] = { mn: V3.Minimize(mn, bb.minimumWorld), mx: V3.Maximize(mx, bb.maximumWorld) }; }
    // her guns, to run in with the recoil: which side each is on (guns_S / guns_P: a great ship's whole battery), and inboard for it
    for (const nm in box) { if (!/^guns?_[SP]/.test(nm)) continue; const node = c.getNodes().find(n => n.name === nm), side = nm.includes('_S') ? 1 : -1; if (!node) continue;
      herGuns.push({ node, side, at: node.position.clone(), inb: V3.TransformNormal(new V3(-side, 0, 0), node.parent.computeWorldMatrix(true).clone().invert()) }); }
    for (const m of c.meshes) { const nm = (/_primitive\d+$/.test(m.name) && m.parent ? m.parent.name : m.name); m.metadata = { ...m.metadata, part: nm }; }   // (gunnery.ts hullHole looks for her hull)
    // the model's own materials and any texture they bring that she does not wear go now
    { const used = new Set(Object.values(ownMats).map(m => m.diffuseTexture)); for (const m of c.materials) m.dispose(false, false); for (const t of c.textures) if (!used.has(t)) t.dispose(); }
    // her deck: the highest upward-facing surface inside the bulwarks, metre by metre along her length (men stand on it);
    // on the bigger ships only close to her class's own deck line (so a rail, gangway, boat skid or grating is never taken for it)
    { const got = new Float32Array(DECK.length).fill(-1);
      for (const m of c.meshes) { const nm = (/_primitive\d+$/.test(m.name) && m.parent ? m.parent.name : m.name); if (nm !== 'hull' || !m.getTotalVertices()) continue;
        const P = m.getVerticesData(B.VertexBuffer.PositionKind), N = m.getVerticesData(B.VertexBuffer.NormalKind), wm = m.getWorldMatrix(); if (!P || !N) continue;
        for (let i = 0; i < P.length; i += 3) { V3.TransformNormalFromFloatsToRef(N[i], N[i + 1], N[i + 2], wm, _bv); const L = _bv.length() || 1; if (_bv.y / L < .85) continue;
          V3.TransformCoordinatesFromFloatsToRef(P[i], P[i + 1], P[i + 2], wm, _bv);
          if (SLOOP_) { if (Math.abs(_bv.x) > 1.6 || _bv.y > 2) continue; }
          else { const d0 = RC.deckAt(Math.max(SHIP.Z0 + .3, Math.min(SHIP.Z1 - .3, _bv.z))); if (Math.abs(_bv.x) > SHIP.halfW(_bv.z) - .45 || _bv.y > d0 + .2 || _bv.y < d0 - .5) continue; }   // (her lines are the model's own: the planks lie within a hand of them)
          const k = Math.floor(_bv.z + DECK0); if (k >= 0 && k < DECK.length && _bv.y > got[k]) got[k] = _bv.y; } }
      if (SLOOP_) { let last = got.find(v => v > 0) ?? -1; for (let k = 0; k < DECK.length; k++) { if (got[k] > 0) last = got[k]; if (last > 0) DECK[k] = last; } }
      else for (let k = 0; k < DECK.length; k++) { const z = k - DECK0 + .5; if (got[k] > 0 && z > SHIP.Z0 + .5 && z < SHIP.Z1 - .5) DECK[k] = got[k]; }   // (the class's deck line where none was found)
      deckReady = got.some(v => v > 0); }
    // sails set
    const bs = box.bowsprit, ms = box.mast || box.foremast;
    if (SLOOP_) {   // the gaff mainsail between boom and gaff, a jib to the bowsprit, the square topsail under its yard (as ever)
      const bm = box.boom, gf = box.gaff, ty = box.topsail_yard;
      if (bm && gf && ms) patch([[0, gf.mn.y + .2, gf.mx.z], [0, gf.mx.y - .2, gf.mn.z + .3], [0, bm.mx.y, bm.mn.z + .3], [0, bm.mx.y, bm.mx.z]]);
      if (bs && ms) patch([[0, ms.mx.y * .78, ms.mx.z + .1], [0, ms.mx.y * .78, ms.mx.z + .1], [0, bs.mx.y, bs.mx.z - .3], [0, (bs.mx.y + 1.2), (ms.mx.z + bs.mx.z) / 2 + 2]]);
      if (ty) patch([[ty.mn.x + .2, ty.mn.y - .1, ty.mx.z], [ty.mx.x - .2, ty.mn.y - .1, ty.mx.z], [ty.mx.x * 1.15, ty.mn.y - 3.4, ty.mx.z + .2], [ty.mn.x * 1.15, ty.mn.y - 3.4, ty.mx.z + .2]], [0, 0, 1], .5);
    } else if (RC.rig === 'ship') {   // courses, topsails and topgallants under their yards, the lateen mizzen, spritsail and headsails
      const J = RC.J || RC;
      for (const mk of ['fore', 'main', 'mizzen']) { const M = J.MASTS?.[mk]; if (!M) continue;
        for (const y of M.yards || []) if (y.foot != null) square(M.z + .6, y.y - .25, y.hw * .97, y.foot, y.fw);
        const L = M.lateen; if (L) patch([L.throat || L.fore, L.peak, L.clew, L.tack]); }
      const sp = J.BOWSPRIT?.spritsail; if (sp) square(sp.z, sp.y - .2, sp.hw * .97, sp.foot, sp.fw);
      for (const h of Object.values(J.HEADSAILS || {})) if (h && h.tack) patch([h.head, h.head, h.clew, h.tack]);
    } else {   // brigantine, schooner: gaff sails between boom and gaff, the square sails on the fore, a jib to the bowsprit
      for (const [bm, gf] of [[box.boom, box.gaff], [box.fore_boom, box.fore_gaff]]) if (bm && gf) patch([[0, gf.mn.y + .2, gf.mx.z], [0, gf.mx.y - .2, gf.mn.z + .3], [0, bm.mx.y, bm.mn.z + .3], [0, bm.mx.y, bm.mx.z]]);
      for (const q of RC.SQUARES || []) { if (q.noSail || q.foot == null) continue; const yb = box['yard_' + q.name] || box.yard_fore || box.topsail_yard;
        square(yb ? (yb.mn.z + yb.mx.z) / 2 : (RC.FORE_Z ?? 0) + .5, q.y - .2, q.hw * .97, q.foot, q.fw); }
      if (bs && ms) patch([[0, ms.mx.y * .78, ms.mx.z + .1], [0, ms.mx.y * .78, ms.mx.z + .1], [0, bs.mx.y, bs.mx.z - .3], [0, (bs.mx.y + 1.2), (ms.mx.z + bs.mx.z) / 2 + 2]]);
    }
    if (SP.length) { const vd = new B.VertexData(), nrm = []; vd.positions = SP; vd.indices = SI; B.VertexData.ComputeNormals(SP, SI, nrm); vd.normals = nrm;
      sails = new B.Mesh('lsails', scene); vd.applyToMesh(sails); sails.material = canvas; sails.parent = shipNode; sails.isPickable = false; sails.setEnabled(false); tris += SI.length / 3; }
    // her colours at the main truck
    const fh = c.transformNodes.find(n => n.name === 'flag_mast_head'), fp = SLOOP_ || !fh ? null : fh.getAbsolutePosition();
    const flag = shipFlag = B.MeshBuilder.CreatePlane('lshipflag', { width: 1.3 * Math.min(2.2, SHIP_K), height: .9 * Math.min(2.2, SHIP_K) }, scene); flag.material = flagMats[0]; flag.parent = shipNode; flag.rotation.y = Math.PI / 2;
    if (SLOOP_) flag.position.set(0, (ms ? ms.mx.y : 16) + .5, (ms ? ms.mx.z : 3.6) - .7);
    else flag.position.set(0, (fp ? fp.y : RC.flagY) + .5 * SHIP_K, (fp ? fp.z : RC.tagZ) - .7 * Math.min(2.2, SHIP_K));
    // one mesh per material (and vertex layout): a handful of draw calls where she had dozens
    { const groups = new Map(); for (const m of shipParts) { const key = m.material.name + '|' + m.getVerticesDataKinds().sort().join(','); (groups.get(key) || groups.set(key, []).get(key)).push(m); }
      const out = []; for (const list of groups.values()) { let mm = null; try { mm = list.length > 1 ? B.Mesh.MergeMeshes(list, true, true) : null; } catch (e) { mm = null; }
        if (mm) { mm.parent = shipNode; mm.isPickable = false; out.push(mm); } else for (const m of list) { m.setParent(shipNode); out.push(m); } }
      shipParts.length = 0; shipParts.push(...out); for (const m of shipParts) sg.addShadowCaster(m, false); }
    // Warm each distinct hull material while the transition still covers the town.
    const warmed = new Set();
    for (const m of shipParts) if (m.material && !warmed.has(m.material)) {
      warmed.add(m.material);
      m.material.forceCompilationAsync(m).catch(() => {});
    }
    console.log(`raid ship: ${SHIP.kind} (${SHIP.model}.glb), ${Math.round(tris)} triangles in ${shipParts.length} meshes; deck ${deckReady ? 'measured' : 'from her lines'}`);
    for (const n of c.transformNodes) n.dispose(); root.dispose(false, true);   // (her parts are merged and on shipNode now)
    shipNode.position.copyFrom(keepP); shipNode.rotation.copyFrom(keepR);
    }).catch(e => console.warn('Raid ship model not loaded:', e));
  }
  loadShip();
  // the cannon: flash, smoke, shot, sound and every kind of hit, by the naval battle's own code (gunfire.ts)
  // A fort's guns and their crews go with the rampart they stand on (kit/damage.ts), and it fires the fewer for it.
  const toppling = [];
  function wrecked(b, loss) { if (b.kind !== 'fort') return; const T = TOWN.towers[b.id];
    for (const p of POSTS) if (p.fort === b) p.gone = !!loss && loss(p.x, p.z) > .34;
    if (!loss) { toppling.length = 0; for (const g of T.guns) if (g.down) TOWN.topple(g, 0, 0); b.lost = 0; return; }
    for (const g of T.guns) if (!g.down && loss(g.x + g.nx * 1.5, g.z + g.nz * 1.5) > .34) { g.down = true; toppling.push({ g, k: 0, y: hAt(g.x + g.nx * 5, g.z + g.nz * 5) + .5 }); }
    b.lost = T.guns.filter(g => g.down).length / T.guns.length; }
  const GUNS = gunfire({ scene, cam, sunDir, windTo, shipNode, shipSide: LOOKS.hull_side, town: dust => townDamage(scene, TOWN, KM, MAP, dust, wrecked) });
  // a cut man's knock of dust; white water where the ship goes down
  const dust = (() => { const ps = new B.ParticleSystem('ldust', 3000, scene); ps.particleTexture = smokeTex;
    Object.assign(ps, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 0, endSpriteCellID: 7, spriteCellChangeSpeed: 0, spriteRandomStartCell: true,
      updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD, minLifeTime: 1.5, maxLifeTime: 3.5, minSize: .8, maxSize: 2, emitRate: 0, minEmitPower: 1, maxEmitPower: 1, gravity: new V3(0, -3, 0) });
    ps.addSizeGradient(0, .8); ps.addSizeGradient(1, 4); ps.addColorGradient(0, new B.Color4(.62, .52, .38, .85)); ps.addColorGradient(1, new B.Color4(.7, .62, .5, 0));
    ps.emitter = V3.Zero(); const q = emissions(ps);
    ps.startPositionFunction = (wm, pos, p) => { const e = q.take() || { x: 0, y: -50, z: 0 }; pos.set(e.x + rnd(.6), e.y, e.z + rnd(.6)); p._e = e; };
    ps.startDirectionFunction = (wm, dir, p) => { const e = p._e || {}; dir.set(rnd(2.5), 3 + Math.random() * (e.water ? 9 : 5), rnd(2.5)); };
    ps.colorDead = new B.Color4(.7, .65, .55, 0); ps.start(); return ps; })();
  const spray = (() => { const ps = dust.clone('lspray'); emissions(ps); ps.particleTexture = smokeTex; ps.removeColorGradient(0); ps.removeColorGradient(1);
    ps.addColorGradient(0, new B.Color4(.95, .97, 1, .9)); ps.addColorGradient(1, new B.Color4(.9, .95, 1, 0));
    const q = ps.q; ps.startPositionFunction = (wm, pos, p) => { const e = q.take() || { x: 0, y: -50, z: 0 }; pos.set(e.x + rnd(.5), e.y, e.z + rnd(.5)); }; ps.startDirectionFunction = (wm, dir) => dir.set(rnd(1.2), 5 + Math.random() * 7, rnd(1.2)); ps.start(); return ps; })();
  const sparks = (() => { const ps = new B.ParticleSystem('lspark', 600, scene); ps.particleTexture = smokeTex;
    Object.assign(ps, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 0, endSpriteCellID: 3, spriteRandomStartCell: true, spriteCellChangeSpeed: 0,
      updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_ADD, minLifeTime: .12, maxLifeTime: .32, minSize: .05, maxSize: .16, emitRate: 0, minEmitPower: 2, maxEmitPower: 5,
      color1: new B.Color4(1, .95, .7, 1), color2: new B.Color4(1, .75, .35, 1), colorDead: new B.Color4(1, .4, .1, 0), gravity: new V3(0, -9.8, 0) });
    ps.emitter = V3.Zero(); emissions(ps); ps.startPositionFunction = (wm, pos) => { const e = ps.q.take() || { x: 0, y: -50, z: 0 }; pos.set(e.x, e.y, e.z); };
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
  function puff(ps, x, y, z, n, extra) {
    for (let i = 0; i < n; i++) emit(ps, x, y, z, 0, 0, !!extra?.water);
  }

  /* ---------- shadows ---------- */
  const sg = new B.CascadedShadowGenerator(QL.cur.shadow, sun);
  // Include casters beyond the camera slice (low sun, tall walls), with a
  // small depth bias now that each slice spans the island toward the sun. (Under .001 the
  // low sun, nearly in line with the town's north walls, striped them with their own shadow.)
  Object.assign(sg, { depthClamp: false, numCascades: QL.cur.cascades, lambda: .8, shadowMaxZ: 500, stabilizeCascades: true, usePercentageCloserFiltering: true, filteringQuality: B.ShadowGenerator.QUALITY_LOW, bias: .0012, normalBias: .07, darkness: .19 });
  bindShadows(scene, sg, { cascades: false });   // map size live; the cascade count at the next raid's start (build)
  for (const m of [MEN.coat, MEN.kit, MEN.arm, BLADES.coat, BLADES.kit, BLADES.arm, FOLK.coat, FOLK.kit, boat, shipped, oarMesh, ...PLANT_CASTERS, ...TOWN.casters, ...GUNS.RUIN.casters, ...ROCKS, ...(coast.cliffs ? [coast.cliffs] : [])]) sg.addShadowCaster(m, false);
  /* compile every plant's shaders (and their shadow casters') now, while the raid loads, rather than the first time a level
     comes into view: the leaves' alpha-cut shaders are slow to build and would hitch the frame. A level that has no copies
     yet is given one for the compile (it stays switched off), as an empty one would compile without its tint colours. */
  { const ms = scene.meshes.filter(m => /^(tree|palm|under|bush|mangrove|tuft)/.test(m.name) && m.material && m.hasThinInstances);
    for (const m of ms) if (!m.isEnabled() && !m.thinInstanceCount) m.thinInstanceCount = 1;
    Promise.all(ms.map(m => m.material.forceCompilationAsync(m, { useInstances: true }).catch(() => {})))
      .then(() => lodUpdate(true)).catch(() => {}); }
  GUNS.warm();   // and the cannon's, so the first gun is not a hitch

  /* ---------- the people: real figures once they have loaded (the block men stand in until then) ---------- */
  let FIG = null, GT = null;
  assetUrl('MEN', './models/men.glb').then(u => loadMen(scene, u)).then(r => { FIG = r; const g = (set, up) => gaitTable(r.clips, set, up); GT = { crew: g(''), raised: g('', true), heavy: g('h'), heavyUp: g('h', true), quick: g('q'), quickUp: g('q', true), drill: g('d'), gun: g('b'), flee: oneGait(r.clips, 'flee') }; for (const m of r.meshes) { sg.addShadowCaster(m, false); m.receiveShadows = true; } })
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
    // A step of seven used to repeat the same sailor through the entire seven-look roster.
    return rank[(i + id * 5) % rank.length];
  }
  function wearLook(m, group, i, id) {
    if (m.figLook && m.figGroup === group) return;
    m.figLook = lookFor(group, i, id); m.figGroup = group;
    m.figBuild = FIG.build ? FIG.build(m.figLook, i * 31 + id * 7 + 1) : null;
    if (m.A && m.figBuild) m.A.s = m.figBuild.s * m.figBuild.w;
  }
  /** How he gets about: pirates and the militia each in his own way (low and quick, heavy and rolling, loose and long-legged), some of the crew
   *  charging with the cutlass up, and never two alike side by side; soldiers as they were drilled. */
  const WAYS = { crew: ['quickUp', 'raised', 'heavy', 'quick', 'raised', 'heavyUp', 'crew'], bucc: ['gun'], militia: ['heavy', 'crew', 'quick', 'raised', 'crew'] };
  const gaits = (u, m) => { const w = WAYS[u.type]; return w ? GT[w[(m.i * 3 + u.id * 2) % w.length]] : GT.drill; };
  const GUN = u => u.type !== 'crew' && u.type !== 'militia';
  const DIES = ['die1', 'die2', 'die1', 'die3'], HITS = ['hit', 'hit2', 'hit3'];
  const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
  /* where a man is drawn this frame and how he leans (from animate, then place), in scratch so the hot loop allocates nothing */
  let _pitch = 0, _mx = 0, _my = 0, _mz = 0;
  const SIT_DROP = .55;           // from a thwart's top down to the feet of a figure in the sit clip
  const QUAY_TOP = 1.6;           // the quay's planking
  const WADE_FLOOR = -1.05;       // a wading man stands on the bottom; never deeper than this (waist deep)
  /** One man's figure: what the simulation says he is doing, turned into moves on his animator (see anim.ts).
   *  Dying, fighting and firing come first, then m.anim from the movement system (sit, climb, wade, crouch), then walking,
   *  work and idle. On the ground the figure stands where the simulation has him, give or take: it follows him at a walk or
   *  a run, but small nudges (men easing apart, a fencer settling his distance) wait until they add up to a step, so a planted
   *  foot stays planted; a lunge or a fall carries the figure off by itself, and he walks back to his place after. In a
   *  skiff, on the sloop, on her side or hopping down he is drawn exactly where the simulation has him. */
  function animate(u, m, dt) {
    let A = m.A;
    if (!A) { A = m.A = new Anim(FIG.clips, gaits(u, m)); if (m.figBuild) A.s = m.figBuild.s * m.figBuild.w; m.D = newBody(m); m.D.manner = manner(m.i * 17 + u.id * 5 + 1, WAYS[u.type] ? 1 : .35); m.seenSwing = m.swingT; m.seenShot = m.shotT;
      if (!m.alive) A.action(DIES[(m.i + u.id) % DIES.length], { hold: true, t0: 9 }); }
    const gun = GUN(u), an = m.anim, aboard = an === 'sit' || an === 'climb' || !!m.ride, pinned = m.alive && (aboard || !!m.onShip || !!m.passage || m.y != null);
    const D = m.D || (m.D = newBody(m)), going = !pinned && m.alive && (m.v > .9 || D.v > 1.1);   // on the move: what he does with his arms his legs leave alone
    const act = (clip, fade, t0 = 0) => going ? A.upper(clip, { fade, t0 }) : A.action(clip, { fade, t0 });
    _pitch = 0;
    if (!m.alive) { if (!A.dead()) { if (m.D) m.D.yaw = m.yaw; A.action(DIES[(m.i + u.id) % DIES.length], { hold: true, fade: .08 }); } }
    else {
      if (m.swingT !== m.seenSwing) { m.seenSwing = m.swingT; if (!aboard) act(m.stroke || (gun ? 'bayonet' : 'cut2'), .1); }
      const inc = m.inc;   // a blow on its way: the parry goes up in time, a cut is taken as it lands (a killing one ends in a fall, above)
      if (inc && !inc.shown && !inc.kill && W.t >= inc.at - (inc.cut ? .03 : .2)) { inc.shown = true;
        if (inc.cut) act(HITS[(m.i + Math.floor(inc.at * 7)) % HITS.length], .06); else if (!A.busy() && !aboard) act(gun ? 'block' : 'parry', .08); }
      if (gun && m.shotT != null && m.shotT !== m.seenShot) { m.seenShot = m.shotT; if (!A.busy() && !aboard) act('fire', .1); }
      // his man is away before the stroke is done: his arms finish it as he goes after him
      if (A.busy() && !pinned && m.v > 1.2 && Math.hypot(m.x - D.px, m.z - D.pz) > .5) A.lift();
      // a soldier loads as he marches
      if (gun && !pinned && m.load < 1 && W.alarm && D.mode === 'go' && D.v > .5 && D.v < 2.7 && !A.busy()) A.upper('reload', { loop: true, fade: .35, t0: m.i * .7 }); else A.rest(true);
    }
    // what he does with his hands and feet when he isn't going anywhere
    const rest = () => {
      if (m.foe || u.melee.size && !aboard) A.stand(gun ? 'gguard' : 'guard');
      else if (u.task?.at && (u.task.b.pile || m.passage)) A.stand('work');
      else if (gun && m.load < 1 && W.alarm) A.stand('reload');
      else if (an === 'crouch') A.stand('crouch', .6);
      else A.stand('idle', .84 + .045 * ((m.i * 3 + u.id) % 6)); };
    // now and then (a different moment for each man) he looks round
    const T = W.t + m.i * 5.3 + u.id * 2.1, seg = Math.floor(T / 3.1), pick = (seg * 7 + m.i * 3 + u.id) % 9, glance = pick < 3 ? [-.7, .5, .8][pick] : 0;
    if (pinned) { pinBody(D, m);
      if (!A.busy()) {
        if (an === 'sit') { A.stand('sit', .5);
          if (m.rowing && m.ride) _pitch = (.2 * Math.cos(oarPh(m.ride)) - .04) * (m.ride.oars ?? 1); }   // forward to the catch, back on the pull
        else if (an === 'climb') { A.stand('work', 1.5); _pitch = .1; }   // hand over hand, leaning in to the hull
        else if (m.hop != null) A.move(Math.max(m.v, 1.4));
        else if (m.v > (A.base.kind === 'loco' ? .09 : .25)) A.move(m.v);
        else rest(); } }
    else if (m.alive && !A.busy()) stepBody(D, m, A, FIG.clips, A.G, { top: u.T.run, moving: !!u.march || !!(u.sq && u.sq.moving), foe: !!(m.foe && m.foe.alive), wade: an === 'wade', glance }, dt, rest);
    else if (m.alive) { D.mode = 'stand'; D.v = 0; D.sx = m.x; D.sz = m.z; const dy = wrapA(m.yaw - D.yaw); D.yaw += Math.max(-4 * dt, Math.min(4 * dt, dy)); calmBody(D, dt); }   // a stroke, a blow taken: his feet are the clip's
    else calmBody(D, dt);
    A.update(dt);
    const [mf, ml] = A.take(); if (!pinned && (mf || ml)) { const sn = Math.sin(D.yaw), cs = Math.cos(D.yaw); D.px += sn * mf - cs * ml; D.pz += cs * mf + sn * ml; }
    m.px = D.px; m.pz = D.pz; m.pyaw = D.yaw; _pitch += D.lean; const o = A.out; o.roll = D.bank; o.twist = D.twist; o.bend = D.bend; o.side = -D.bank * .55;
    if (pinned || m.anim === 'wade') { D.gx = D.gz = 0; o.gx = o.gz = 0; o.q = 1; if (m.figBuild) A.s = m.figBuild.s * m.figBuild.w; }
    return A.out;
  }
  /** The ground as his feet find it: the quay's planks, a bridge, a fort's ramp, the earth, or the bottom in the shallows. */
  function soleAt(x, z, m) { const h = footHeight(m, x, z), bd = bridgeDeck(x, z); return bd != null ? Math.max(h, bd) : onQuay(x, z) ? Math.max(h, QUAY_TOP) : h < WADE_FLOOR ? WADE_FLOOR : h; }
  /** Where his feet are drawn: on the sloop's deck, in a skiff, at m.y (climbing, hopping), on the quay, on the ground, or
   *  on the bottom in the shallows. */
  let feel = 1;
  function place(u, m, dt) {
    _mx = m.x; _mz = m.z; const S = W.ship, an = m.anim, A = m.A;
    if (m.onShip && S) { const dx = m.x - S.x, dz = m.z - S.z, c = Math.cos(S.hdg), sn = Math.sin(S.hdg), lx = dx * c - dz * sn, lz = dx * sn + dz * c;
      V3.TransformCoordinatesFromFloatsToRef(lx, deckReady ? deckAt(lz) : (m.y ?? 1) + .1, lz, shipNode.getWorldMatrix(), _bv);
      _mx = _bv.x; _my = _bv.y; _mz = _bv.z; return; }
    if (an === 'climb' && m.y != null) { _my = m.y + (S ? shipNode.position.y + .1 : 0); return; }     // her side rises and falls with her
    if (m.ride) { _my = (m.y ?? (m.ride.y ?? 0) + SEAT_TOP) + skiffDY(m.ride, m.x, m.z); if (an === 'sit') _my -= SIT_DROP; return; }
    if (m.y != null && m.alive) { _my = m.y; if (an === 'sit') _my -= SIT_DROP; return; }
    _mx = m.px; _mz = m.pz; _my = soleAt(_mx, _mz, m);
    if (m.anim !== 'wade' && m.D) _pitch = footing(m.D, A, m.figBuild ? m.figBuild.s * m.figBuild.w : 1, _mx, _my, _mz, m.pyaw, _pitch, m.D.v, dt, m.alive, feel, soleAt, m);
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
    const M = new Float32Array((RIP_MAX + 8) * 16), Cb = new Float32Array((RIP_MAX + 8) * 4); m.thinInstanceSetBuffer('matrix', M, 16, false); m.thinInstanceSetBuffer('color', Cb, 4, false); m.thinInstanceCount = 0;
    return { m, M, Cb }; })();
  function addRipple(x, z, size, life) { const i = ripHead; ripHead = (ripHead + 1) % RIP_MAX; RX[i] = x; RZ[i] = z; RA[i] = 0; RS[i] = size; RL[i] = life; }
  // Reserve eight slots beyond the wading pool. The fountain never evicts
  // a crew ripple and uses the same texture and draw call.
  const bowlY = hAt(PLAZA.x, PLAZA.z) + .887;
  function drawRipples(dt) { const M = ripple.M, C = ripple.Cb; let n = 0;
    for (let i = 0; i < RIP_MAX; i++) { if (RA[i] < 0) continue; RA[i] += dt; const k = RA[i] / RL[i]; if (k >= 1) { RA[i] = -1; continue; }
      const sc = .35 + RS[i] * Math.sqrt(k), a = (1 - k) * (1 - k) * .32, o = n * 16;
      M[o] = sc; M[o + 1] = 0; M[o + 2] = 0; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = 1; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = 0; M[o + 9] = 0; M[o + 10] = sc; M[o + 11] = 0;
      M[o + 12] = RX[i]; M[o + 13] = .07; M[o + 14] = RZ[i]; M[o + 15] = 1; C[n * 4] = C[n * 4 + 1] = C[n * 4 + 2] = 1; C[n * 4 + 3] = a; n++; }
    if (Math.hypot(cam.position.x-PLAZA.x,cam.position.y-bowlY,cam.position.z-PLAZA.z) < 76) {
      for (let j = 0; j < 8; j++) {
        const a = j*Math.PI/4, phase = (W.t*1.45 + j*.37) % 1;
        const d = .18 + phase*.52, o = n*16;
        M[o] = M[o+10] = d;
        M[o+5] = M[o+15] = 1;
        M[o+12] = PLAZA.x + Math.cos(a)*1.84;
        M[o+13] = bowlY;
        M[o+14] = PLAZA.z + Math.sin(a)*1.84;
        C[n*4] = C[n*4+1] = C[n*4+2] = 1;
        C[n*4+3] = .46*(1-phase);
        n++;
      }
    }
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
  // Soft contact under the boots survives at distances where the sun map
  // cannot resolve a foot. Keep it off skiffs, water and climbing figures.
  const contact = discs('bootShade', new C3(.055,.044,.04), .54, .64);
  const falloff = new B.DynamicTexture('bootFalloff', 64, scene, true);
  const ctx = falloff.getContext(), grad = ctx.createRadialGradient(32,32,0,32,32,32);
  grad.addColorStop(0,'white'); grad.addColorStop(.48,'rgba(255,255,255,.52)'); grad.addColorStop(1,'transparent');
  ctx.fillStyle = grad; ctx.fillRect(0,0,64,64); falloff.hasAlpha = true; falloff.update();
  contact.d.material.opacityTexture = falloff;
  function shadeBoots(x,y,z) {
    if (contact.n >= 700 || y < .04 || y > hAt(x,z) + .1) return;
    B.Matrix.TranslationToRef(x,y+.035,z,_m);
    // Fit a tangent plane to the sand so the uphill half doesn't disappear.
    _m.m[1] = (hAt(x+.4,z) - hAt(x-.4,z)) / .8;
    _m.m[9] = (hAt(x,z+.4) - hAt(x,z-.4)) / .8;
    _m.copyToArray(contact.buf, contact.n++ * 16);
  }
  const FIGS3 = [MEN, BLADES, FOLK];
  function drawPeople(dt) {
    for (const F of FIGS3) { F.coat.thinInstanceCount = F.kit.thinInstanceCount = 0; if (F.arm) F.arm.thinInstanceCount = F.blade.thinInstanceCount = 0; }
    const c = cam.globalPosition, far2 = 110 * 110;
    // Keep the animator ticking outside the view. Only submit figures that
    // can be seen or cast a shadow into the view (low dawn sun).
    const planes = B.Frustum.GetPlanes(cam.getTransformationMatrix(true));
    const inView = (x,y,z) => {
      for (const p of planes) if (p.normal.x*x + p.normal.y*y + p.normal.z*z + p.d < -9) return false;
      return true;
    };
    for (const u of W.units) { const g = GROUP(u);
      for (const m of u.men) { if (m.aboard || m.indoors || m.left && W.result) continue;
        wearLook(m, g, m.i, u.id);
        const P = animate(u, m, dt); place(u, m, dt); if (dt > 0) wadeFx(m, dt);
        if (!inView(_mx,_my,_mz)) continue;
        if (m.alive && !m.ride && !m.onShip && m.y == null) shadeBoots(_mx,_my,_mz);
        const lod = (_mx - c.x) ** 2 + (_mz - c.z) ** 2 > far2 ? 1 : 0;   // far off: one baked frame, no mixing
        FIG.putPose(FIG.crowds[m.figLook], _mx, _my, _mz, m.pyaw, _pitch, P, lod, m.figBuild); } }
    feel = -feel;   // (the ground is felt ahead one frame and behind the next)
    let fi = 0;
    for (const p of W.folk) { fi++; if (p.gone || p.delay > 0) continue;
      if (!inView(p.x,hAt(p.x,p.z),p.z)) continue;
      wearLook(p, 'folk', fi, 5);
      const A = p.A || (p.manner = manner(fi, .8), p.A = new Anim(FIG.clips, fi % 5 < 3 ? GT.flee : fi % 5 === 3 ? GT.heavy : GT.quick)); if (p.figBuild) A.s = p.figBuild.s * p.figBuild.w; A.out.twist = A.out.side = A.out.bend = 0; A.move(p.v || 3.2); A.update(dt); const y = walkHeight(p.x, p.z); _pitch = footing(p, A, p.figBuild ? p.figBuild.s * p.figBuild.w : 1, p.x, y, p.z, p.yaw, 0, p.v || 3.2, dt, true, feel, walkHeight, p);
      FIG.putPose(FIG.crowds[p.figLook], p.x, y, p.z, p.yaw, _pitch, A.out, (p.x - c.x) ** 2 + (p.z - c.z) ** 2 > far2 ? 1 : 0, p.figBuild); }
    // the forts' standing posts: gunners by their guns, sentries on the bastions, the guard at the gate; gone once the fort falls
    for (const p of POSTS) { if (p.gone || p.fort.taken || (p.fort.silenced && p.role === 'gunner')) continue;
      if ((p.x - c.x) ** 2 + (p.z - c.z) ** 2 > 260 * 260) continue;
      if (!inView(p.x,p.y,p.z)) continue;
      wearLook(p, 'soldier', p.role === 'officer' ? 0 : p.i + 1, 11 + p.fort.id);   // the officers wear the leader's coat
      const A = p.A || (p.A = new Anim(FIG.clips, GT.drill)); if (p.figBuild) A.s = p.figBuild.s * p.figBuild.w;
      const T = W.t + p.i * 3.7;
      // sentries and officers turn their heads slowly along the sea; gunners and the gate guard stand square
      if (p.role === 'sentry' || p.role === 'officer') p.yaw = p.pyaw + (Math.sin(T * .09) * .55 + Math.sin(T * .23) * .2) * (p.role === 'sentry' ? 1 : .6);
      if (p.role === 'gunner' && W.alarm && FIG.clips.reload) A.stand('reload'); else { A.stand('idle', .9);
        const want = Math.floor(T / 3.3) % 3 === 0 ? Math.sin(p.i * 2.7 + Math.floor(T / 9.9)) * .8 : 0; A.out.twist += (want - A.out.twist) * (1 - Math.exp(-dt * 3));   /* a look round */ }
      A.update(dt); FIG.putPose(FIG.crowds[p.figLook], p.x, p.y, p.z, p.yaw, 0, A.out, (p.x - c.x) ** 2 + (p.z - c.z) ** 2 > far2 ? 1 : 0, p.figBuild); }
    contact.d.setEnabled(contact.n > 0); flush(contact);
    FIG.flush();
  }

  /* ---------- per raid ---------- */
  let flags = [], chests = new Map();
  function build() { loadShip();
    if (sg.numCascades !== QL.cur.cascades) sg.numCascades = QL.cur.cascades;   // (a quality change takes its cascades here, behind the fade: see bindShadows)
    for (const f of flags) f.dispose(); flags = []; for (const c of chests.values()) c.dispose(); chests.clear();
    for (const F of [MEN, BLADES, FOLK]) { F.n = 0; F.coat.thinInstanceCount = F.kit.thinInstanceCount = 0; if (F.arm) F.arm.thinInstanceCount = F.blade.thinInstanceCount = 0; }
    for (const ps of [smoke, flash, dust, spray, sparks]) ps.q.clear(); bellT = -1; GUNS.clear();
  }
  function dress(F, m, pal) { if (F.n >= F.max) return; const c = pal[(m.i * 7 + (m.unit?.id || 0) * 3) % pal.length], j = .88 + Math.random() * .24;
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
  function sync(dt) { lodUpdate(); TOWN.doors.update(W.t);
    t += dt;
    // the sloop rides the swell (placed first: men on her deck stand on it)
    const S = W.ship; if (S) { if (S.sunk) sinkT += dt; else sinkT = 0; const sk = Math.min(1, sinkT / 25);   // she goes down by the head, slowly
      shipNode.position.set(S.x, Math.sin(t * .7) * .25 - .1 - sk * sk * 16 * Math.min(2, SHIP_K), S.z); shipNode.rotation.set(Math.sin(t * .6 + 1) * .015 + sk * .25, S.hdg, Math.sin(t * .5) * .04 + sk * .12); shipNode.setEnabled(sk < 1);
      shipNode.computeWorldMatrix(true);
      // her sails: set when she gathers way, furled once she lies still (at anchor, aground)
      const sp = Math.abs(S.spd || 0); if (sp > .3) sailOn = true; else if (sp < .15) sailOn = false;
      sailK = Math.max(0, Math.min(1, sailK + (sailOn && !S.sunk ? dt : -dt) * 1.5));   // (about two-thirds of a second)
      if (sails) { sails.setEnabled(sailK > .02); sails.visibility = sailK > .98 ? 1 : sailK; } }
    drawSkiffs();
    if (FIG) drawPeople(dt);
    drawRipples(dt); if (PV.fade > 0) { PV.age += dt > 0 ? dt : 1 / 60; PV.alpha(Math.max(0, 1 - PV.age / PV.fade)); }
    for (const u of W.units) { const melee = u.melee.size > 0, rout = u.state === 'rout';
      if (u.flag === undefined) { u.flag = null; if (u.type !== 'sentry' && u.type !== 'militia') { const pole = B.MeshBuilder.CreateCylinder('lpole', { height: 3.4, diameter: .07, tessellation: 5 }, scene); pole.material = poleMat;
        const cloth = B.MeshBuilder.CreatePlane('lcloth', { width: 1, height: .68 }, scene); cloth.material = flagMats[u.team]; cloth.parent = pole; cloth.position.set(.53, 1.3, 0);
        pole.isPickable = cloth.isPickable = false; sg.addShadowCaster(cloth); pole.cloth = cloth; flags.push(pole); u.flag = pole; } }
      const F = figOf(u), drawn = F === BLADES || melee, brandish = u.charge && u.speed > 2;
      for (const m of u.men) { if (FIG) break; if (m.k == null) dress(F, m, PAL[u.type]); if (m.k == null) continue;
        if (m.aboard || m.indoors || m.left && W.result) { hide(F, m); continue; }
        let yaw = m.yaw, pitch = 0, y = footHeight(m,m.x,m.z), ap = 0, ar = .08;
        if (!m.alive) { const f = Math.min(1, (W.t - m.deadT) / .55); pitch = f * f * Math.PI / 2 * m.fallDir; y += f * .12; ap = -.3 - f * 1.2; }
        else { m.phase += dt * m.v * 3.2; y += Math.abs(Math.sin(m.phase)) * Math.min(.07, m.v * .025); pitch = Math.min(.25, m.v * .05) * (rout ? 2 : 1);
          const sa = (W.t - m.swingT) / SWING, pa = W.t - m.parryT, st = W.t - m.stagT;
          if (m.foe && sa >= 0 && sa < 1) { [ap, ar] = stroke(sa); pitch += sa < .62 && sa > .35 ? .12 : 0; yaw += sa < .4 ? -.25 : sa < .62 ? .3 : 0; }   // lean into the cut
          else if (pa >= 0 && pa < .35) { ap = -1.95; ar = -1.05; }                                           // the blade across, to take the blow
          else if (m.foe || melee) { ap = GUARD + Math.sin(t * 2.1 + m.i) * .18; ar = .1 + Math.sin(t * 1.7 + m.i * 2) * .12; }   // on guard, point at his man
          else if (brandish) { ap = -2.7 + Math.sin(t * 9 + m.i) * .2; ar = .2; }                         // blades up, roaring, as they run in
          else { ap = Math.sin(m.phase) * .4 * Math.min(1, m.v * .3) - (F === BLADES ? .2 : 0); }
          if (st >= 0 && st < .45) { pitch -= .3 * (1 - st / .45); }                                          // rocked back by the cut
          if (u.task?.at && u.task.b.pile) yaw += Math.sin(t * 3 + m.i * 1.7) * .5; } // busy at the door
        pose(F, m, yaw, pitch, y); arm(F, m, ap, ar, drawn || !m.alive && F === BLADES); }
      const f = u.flag; if (f) { const show = live(u) && u.state !== 'rout' && !u.boat && !u.onShip && u.men.some(ashore);   // no colours planted in a boat or on her deck
        f.setEnabled(show);
        if (show) { const x = u.cx - Math.sin(u.face) * 1, z = u.cz - Math.cos(u.face) * 1; f.position.set(x, Math.max(walkHeight(x, z), onQuay(x, z) ? QUAY_TOP : -.6) + 1.7, z);
          f.rotation.y = Math.atan2(windTo.x, windTo.z) - Math.PI / 2 + Math.sin(t * 2.3 + u.id) * .25; f.cloth.rotation.y = Math.sin(t * 5 + u.id) * .15; } } }
    if (!FIG) { flush2(MEN); flush2(BLADES); }
    if (!FIG) for (const p of W.folk) { if (p.k == null) dress(FOLK, p, PAL.folk); if (p.k == null) continue;
      if (p.gone || p.delay > 0) { hide(FOLK, p); continue; } p.phase += dt * 3.2 * 3.2; pose(FOLK, p, p.yaw, .25, walkHeight(p.x, p.z) + Math.abs(Math.sin(p.phase)) * .07); }
    if (!FIG) flush2(FOLK);
    // chests of dropped plunder
    for (const p of W.piles) if (!chests.has(p) && !p.taken) { const c = chest.clone('lc'); c.setEnabled(true); c.position.set(p.x, walkHeight(p.x, p.z), p.z); c.rotation.y = rnd(3); chests.set(p, c); }
    for (const [p, c] of chests) if (p.taken) { c.dispose(); chests.delete(p); }
    // events: smoke, flashes, sound, the bell, steel
    clangN = 0;
    for (const e of W.events) {
      if (e.kind === 'shot') { const m = e.m, fx = Math.sin(m.yaw), fz = Math.cos(m.yaw), y = hAt(m.x, m.z) + 1.45;
        emit(flash, m.x + fx * .9, y, m.z + fz * .9);
        emit(smoke, m.x + fx * .9, y, m.z + fz * .9, fx, fz);
        emit(smoke, m.x + fx * 1.2, y, m.z + fz * 1.2, fx, fz);
        if (Math.random() < .5) musket(m.x, m.z); }
      if (e.kind === 'alarm') bellT = 0;
      if (e.kind === 'parry' || e.kind === 'cut') { const a = e.m, b = e.by, x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, y = hAt(x, z) + 1.35 + Math.random() * .3;
        if (e.kind === 'parry') puff(sparks, x, y, z, 7 + Math.floor(Math.random() * 6)); else puff(dust, a.x, hAt(a.x, a.z) + .9, a.z, 1);
        clang(x, z, e.kind === 'cut'); }
    }
    if (bellT >= 0) { if (bellT === 0 || Math.floor((bellT + dt) / 1.7) > Math.floor(bellT / 1.7)) bell(0); bellT += dt; if (bellT > 40) bellT = -1; }
    // the cannon (gunfire.ts): each gun as it fires, and where its shot comes down
    for (const e of W.events) {
      if (e.kind === 'fortfire') fortVolley(e);
      if (e.kind === 'gun') { const b = e.b, ours = !b.atShip;
        if (ours) { const wm = shipNode.getWorldMatrix(); b.muzzle = V3.TransformCoordinates(new V3(b.sg * b.gun.x, b.gun.y, b.gun.z), wm); b.out = V3.TransformNormal(new V3(b.sg, 0, 0), wm).normalize(); }
        if (b.lead && b.muzzle) GUNS.gun(b.muzzle, b.out, b.lb, ours ? SHIP.battery.length * 2 : b.from.guns, ours, b.n + 1);
        if (b.atShip && b.y1 > 0) b.lp = GUNS.sidePoint(b.x1, b.z1, b.x0, b.z0);
        if (b.muzzle) GUNS.follow(b, b.muzzle); }
      if (e.kind === 'impact' || e.kind === 'splash' || e.kind === 'shiphit') GUNS.landed(e);
      if (e.kind === 'sunk') puff(spray, S.x, 0, S.z, 30);
    }
    if (S) GUNS.step(dt, S.balls);
    for (let i = toppling.length - 1; i >= 0; i--) { const q = toppling[i]; q.k = Math.min(1, q.k + dt * 1.1); TOWN.topple(q.g, q.k, q.y); if (q.k >= 1) toppling.splice(i, 1); }
    // her guns run in as she fires and out again as they are loaded (ship.ts); so do those a fort has fired
    if (S) for (const g of herGuns) { const k = .9 * (1 - runOut(S.load[g.side < 0 ? 0 : 1])); if (g.k !== k) { g.k = k; g.node.position.copyFrom(g.at).addInPlace(g.inb.scale(k)); } }
    for (const f of FORTS) { const T = TOWN.towers[f.id]; if (T.fired) TOWN.recoil(T.fired, .9 * (1 - runOut(f.load))); }
    // the King's colours come down when a fort is silenced
    for (const ff of fortFlags) { const down = ff.f.silenced; ff.cloth.position.y += ((down ? -2.4 : 2.6) - ff.cloth.position.y) * Math.min(1, dt * .8); ff.cloth.setEnabled(ff.cloth.position.y > -2.2);
      ff.pole.rotation.y = Math.atan2(windTo.x, windTo.z) - Math.PI / 2 + Math.sin(t * 1.7 + ff.f.id) * .2; }
    if (ocean) { ocean.setWind(0, windTo); ocean.update(t, cam); }
    { const k = Math.max(0, 1 - W.t / 900); mist.m.alpha = .25 * k; mist.plane.setEnabled(k > .02);   // burns off over a quarter of an hour
      if (k > .02) { for (let i = 0; i < mist.L.length; i++) { const p = mist.L[i]; _ms.set(p.s, 1, p.s * .6); B.Quaternion.RotationYawPitchRollToRef(p.a + t * .004, 0, 0, _mq); _mp.set(p.x + Math.sin(t * .02 + i) * 6, p.y, p.z + t * .15 % 40);
        B.Matrix.ComposeToRef(_ms, _mq, _mp, _m); _m.copyToArray(mist.buf, i * 16); }
        mist.plane.thinInstanceBufferUpdated('matrix'); } }
    setSwayTime(t); coast.update(t);
  }

  function marks(sel, hover, ghost) {
    for (const u of sel) if (live(u)) for (const m of u.men) if (m.alive && !m.aboard && !m.indoors) put(SEL, m.x, m.z);
    if (hover && live(hover)) for (const m of hover.men) if (m.alive && !m.aboard && !m.indoors) put(hover.team ? FOE : HOV, m.x, m.z, .05);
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
      if (b.kind === 'church' && TOWN.towers.church) { const T = TOWN.towers.church, y0 = hAt(b.x, b.z); t = Math.min(t, hitBox(ray.origin, ray.direction, { x: T.x - T.r, y: y0, z: T.z - T.r }, { x: T.x + T.r, y: y0 + T.h, z: T.z + T.r })); }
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
  /** Is a screen point on her? (within half her length of her middle, projected) */
  function shipAt(px, py) { const S = W.ship; if (!S) return false; const fx = Math.sin(S.hdg), fz = Math.cos(S.hdg), m = SLOOP_ ? 0 : SHIP.mid, r0 = SLOOP_ ? 9 : SHIP.L / 2, hy = SLOOP_ ? 4 : SHIP.deckAt(SHIP.mid) + 2;
    const a = toScreen(S.x + fx * m, hy, S.z + fz * m), b = toScreen(S.x + fx * (m + r0), hy, S.z + fz * (m + r0)); if (!a || !b) return false;
    const r = Math.max(26, Math.hypot(a.x - b.x, a.y - b.y)); return Math.hypot(px - a.x, py - a.y) < r; }
  return { scene, cam, sunDir, ocean, build, sync, marks, groundAt, buildingAt, toScreen, highlight, shipAt, preview: PV.preview, guns: GUNS, deckAt: lz => deckReady ? deckAt(lz) - .1 : null };
}
