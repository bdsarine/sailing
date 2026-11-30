// @ts-nocheck
// The raid's picture: its own Babylon scene with the cove, the town at dawn, the sea, palms, jungle and scrub, every man
// as a thin instance, the townsfolk running, crew colours, musket smoke, the church bell, and the selection marks.
// Reads the simulation (W) and never changes it. Everything is made on first use (initView), so the naval game starts
// without a second scene and ocean.
import { B, V3, C3, engine, useGPU } from '../game/core';
import { actx, noise, soundOn } from '../game/fx';
import { OceanGPU } from '../render/oceanGPU';
import { hAt, coastD, kindAt, COVER, vn, smooth, BUILDINGS, FORTS, PLAZA, QUAY, COVE, LOOKOUT, BOUNDS } from './terrain';
import { W, live, SHIP, SWING } from './sim';
import { loadMen } from './men';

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

  /* ---------- sky and sea ---------- */
  const sky = B.MeshBuilder.CreateSphere('lsky', { diameter: 5000, segments: 24, sideOrientation: B.Mesh.BACKSIDE }, scene);
  sky.infiniteDistance = true; sky.applyFog = false; sky.isPickable = false;
  const ocean = useGPU ? new OceanGPU(scene, sky, sunDir) : null;
  if (!ocean) { // WebGL: the shared GLSL sky, and a plain sheet of water
    const sm = new B.ShaderMaterial('lskyM', scene, { vertex: 'sky', fragment: 'sky' }, { attributes: ['position'], uniforms: ['worldViewProjection', 'sunDir', 'time'] });
    sm.backFaceCulling = false; sm.disableDepthWrite = true; sky.material = sm; sm.setVector3('sunDir', sunDir); sm.setFloat('time', 0);
    const water = B.MeshBuilder.CreateGround('lwater', { width: 6000, height: 6000 }, scene); water.position.y = .05;
    const wm = new B.StandardMaterial('lwaterM', scene); wm.diffuseColor = new C3(.1, .3, .36); wm.specularColor = new C3(.7, .55, .4); wm.specularPower = 110; wm.alpha = .92;
    water.material = wm; water.isPickable = false; }
  const windTo = new V3(-.4, 0, .9).normalize(); // a land breeze will not come until the day warms: a light onshore air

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
    const pos = [], idx = []; // swapping x and z for a ridge along x mirrors the prism, so its triangles wind the other way
    tris.forEach((tr, i) => { for (const v of tr) pos.push(...v); if (alongX) idx.push(i * 3, i * 3 + 1, i * 3 + 2); else idx.push(i * 3, i * 3 + 2, i * 3 + 1); });
    const vd = new B.VertexData(); vd.positions = pos; vd.indices = idx; vd.uvs = new Array(pos.length / 3 * 2).fill(0); const nrm = []; B.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm;
    const m = new B.Mesh('roof', scene); vd.applyToMesh(m); return paint(m, c); }
  const townParts = [];
  const THATCH = [.62, .52, .3], STONE = [.74, .69, .6], STONE2 = [.64, .6, .52];
  for (const b of BUILDINGS) { if (b.kind === 'fort') continue; const y0 = hAt(b.x, b.z) - .3, wall = WALLS[(b.id * 5) % WALLS.length], h = b.h, hut = b.kind === 'hut';
    const wc = b.kind === 'church' ? [.94, .91, .84] : b.kind === 'warehouse' ? [.7, .6, .48] : b.kind === 'customs' ? [.88, .82, .7] : hut ? [.55, .44, .3] : wall;
    townParts.push(box(b.w, h + .3, b.d, b.x, y0 + (h + .3) / 2, b.z, wc));
    townParts.push(roof(b.w, b.d, hut ? 3.2 : b.kind === 'warehouse' ? 2 : Math.min(b.w, b.d) * .35, b.x, y0 + h + .3, b.z, hut ? THATCH : b.kind === 'warehouse' ? [.66, .4, .28] : ROOF));
    // the door, and dark windows along each wall
    const dw = b.kind === 'warehouse' ? 3.2 : b.kind === 'church' ? 2.4 : 1.3, dh = b.kind === 'warehouse' ? 3 : b.kind === 'church' ? 3.6 : hut ? 1.8 : 2.2;
    townParts.push(box(b.dx ? .12 : dw, dh, b.dz ? .12 : dw, b.x + b.dx * (b.w / 2 + .04), y0 + .3 + dh / 2, b.z + b.dz * (b.d / 2 + .04), b.kind === 'warehouse' ? WOOD : DARK));
    if (b.kind !== 'warehouse' && !hut) for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const L = sx ? b.d : b.w, n = Math.max(1, Math.floor(L / 4.5));
      for (let k = 0; k < n; k++) { const o = (k + .5) / n * L - L / 2; if (sx === b.dx && sz === b.dz && Math.abs(o) < dw) continue;
        for (const fy of b.kind === 'governor' ? [2, 5.4] : [2.1]) townParts.push(box(sx ? .1 : .8, 1, sz ? .1 : .8, b.x + sx * (b.w / 2 + .03) + (sz ? o : 0), y0 + fy + .3, b.z + sz * (b.d / 2 + .03) + (sx ? o : 0), DARK)); } }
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
      townParts.push(box(alongX ? L : .7, .9, alongX ? .7 : L, cx + s[0] * (T / 2 - .35), y0 + h + .45, cz + s[1] * (T / 2 - .35), STONE2));
      if (sea(s) && !gate) { const n = Math.max(2, Math.round(f.guns * L / (f.w + f.d))); for (let g = 0; g < n; g++) { const o = ((g + .5) / n - .5) * (L - 8);
        const gun = B.MeshBuilder.CreateCylinder('fg', { height: 2.4, diameterTop: .3, diameterBottom: .42, tessellation: 7 }, scene); gun.rotation.set(Math.PI / 2, Math.atan2(s[0], s[1]), 0);
        gun.position.set(alongX ? f.x + o : cx + s[0] * (T / 2 + .6), y0 + h + .25, alongX ? cz + s[1] * (T / 2 + .6) : f.z + o); gun.bakeCurrentTransformIntoVertices(); townParts.push(paint(gun, [.1, .1, .1])); } } }
    for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const bs = B.MeshBuilder.CreateBox('bas', { width: 5.5, height: h + .5, depth: 5.5 }, scene); bs.rotation.y = Math.PI / 4;
      bs.position.set(f.x + a * f.w / 2, y0 + (h + .5) / 2, f.z + c * f.d / 2); bs.bakeCurrentTransformIntoVertices(); townParts.push(paint(bs, STONE)); }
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
    && !COVER.some(c => Math.hypot(x - c.x, z - c.z) < c.r + 2) && Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) > 14 && Math.hypot(x - PLAZA.x, z - PLAZA.z) > PLAZA.r + 2;
  const Q = (s, sy, x, y, z, ry = r() * 6) => B.Matrix.Compose(new V3(s, sy, s), B.Quaternion.FromEulerAngles(0, ry, 0), new V3(x, y, z));
  const rx0 = BOUNDS.x0 - 120, rxw = BOUNDS.x1 - BOUNDS.x0 + 240, rz0 = BOUNDS.z0 - 120, rzw = BOUNDS.z1 - BOUNDS.z0 + 240;
  { const bl = [], bc = [], rl = [], cl = [], cc = [], tl = [];
    for (const cv of COVER) { const n = Math.round(cv.r * cv.r * .09);
      for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * cv.r, x = cv.x + Math.cos(a) * d, z = cv.z + Math.sin(a) * d, y = hAt(x, z), s = .6 + r() * 1.6;
        rl.push(B.Matrix.Compose(new V3(s * (1 + r()), s * (.5 + r() * .5), s * (1 + r())), B.Quaternion.FromEulerAngles(0, r() * 6, 0), new V3(x, y - .2 * s, z))); } }
    // the jungle: a broken canopy of broadleaf crowns on short trunks, thick undergrowth beneath, darker in the hollows
    for (let i = 0; i < 8000 && cl.length < 4200; i++) { const x = rx0 + r() * rxw, z = rz0 + r() * rzw; if (kindAt(x, z) !== 3 || !clearOf(x, z, 3)) continue;
      const y = hAt(x, z), s = 3 + r() * 2.6, ht = 5 + r() * 6;
      tl.push(B.Matrix.Compose(new V3(1, ht, 1), B.Quaternion.Identity(), new V3(x, y - .3, z)));
      cl.push(B.Matrix.Compose(new V3(s, s * (.55 + r() * .3), s), B.Quaternion.FromEulerAngles(0, r() * 6, 0), new V3(x, y + ht + s * .2, z)));
      const g = .7 + r() * .45; cc.push([.15 * g, (.27 + r() * .06) * g, .1 * g, 1]); }
    for (let i = 0; i < 8000 && bl.length < 3000; i++) { const x = rx0 + r() * rxw, z = rz0 + r() * rzw, k = kindAt(x, z); if ((k !== 3 && !(k === 2 && r() < .08)) || !clearOf(x, z, 2)) continue;
      const s = 1 + r() * 1.8; bl.push(Q(s, s * (.6 + r() * .5), x, hAt(x, z) + .3 * s, z)); const g = .7 + r() * .5; bc.push([.17 * g, .28 * g, .12 * g, 1]); }
    // mangrove: low, dense, dark thickets standing in the shallows of the lagoon
    for (let i = 0; i < 6000 && bl.length < 3900; i++) { const x = rx0 + r() * rxw, z = rz0 + r() * rzw; if (kindAt(x, z) !== 4) continue;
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
  // the boats, drawn up in the cove
  // a ship's boat: a hull with pointed bow and square stern, thwarts and oars shipped
  const boat = (() => { const H = [.36, .25, .16], IN = [.5, .38, .26];
    const hull = box(1.8, .55, 4.4, 0, .28, -.4, H), bow = B.MeshBuilder.CreateCylinder('bow', { diameter: 1.8, height: .55, tessellation: 3 }, scene);
    bow.rotation.y = Math.PI / 2; bow.scaling.set(1, 1, 1.4); bow.position.set(0, .28, 2.2); bow.bakeCurrentTransformIntoVertices(); paint(bow, H);
    const floor = box(1.5, .06, 4, 0, .5, -.3, IN), th1 = box(1.6, .08, .25, 0, .55, -1.2, IN), th2 = box(1.6, .08, .25, 0, .55, .6, IN);
    const oar = box(.08, .06, 4.6, .4, .62, -.2, [.55, .45, .3]), oar2 = box(.08, .06, 4.6, -.4, .62, -.2, [.55, .45, .3]);
    return solid('lboat', [hull, bow, floor, th1, th2, oar, oar2], .05); })();
  { const bl = []; for (let i = 0; i < 5; i++) { const x = COVE.x - 14 + i * 7; let z = COVE.z; while (coastD(x, z) < .4 && z < COVE.z + 80) z += .5; z += r() * 1.5;
    bl.push(B.Matrix.Compose(new V3(1, 1, 1), B.Quaternion.FromEulerAngles(0, rnd(.35), 0), new V3(x, Math.max(hAt(x, z), 0) - .15, z))); } instances(boat, bl); }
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
  for (const m of [MEN.coat, MEN.kit, MEN.arm, BLADES.coat, BLADES.kit, BLADES.arm, FOLK.coat, FOLK.kit, palm, boat, town, ball, crown]) sg.addShadowCaster(m, false);

  /* ---------- the people: real figures once they have loaded (the block men stand in until then) ---------- */
  let FIG = null;
  loadMen(scene, window.MEN_URL || './models/men.glb').then(r => { FIG = r; for (const m of r.meshes) { sg.addShadowCaster(m, false); m.receiveShadows = true; } })
    .catch(e => console.warn('Figures not loaded for the raid:', e));
  const LOOK = u => u.type === 'crew' ? ['pirate_a', 'pirate_b', 'pirate_c', 'pirate_d'] : u.type === 'bucc' ? ['bucc'] : u.type === 'militia' ? ['militia_a', 'militia_b'] : ['soldier'];
  const GUN = u => u.type !== 'crew' && u.type !== 'militia';
  /** Which clip a man is in and how far through it, from what the simulation says he is doing. */
  function act(u, m, dt) {
    if (!m.alive) return [m.i % 2 ? 'die2' : 'die1', (W.t - m.deadT) * (m.i % 2 ? 1.6 : 1.1), false];
    const sw = W.t - m.swingT, pa = W.t - m.parryT, st = W.t - m.stagT, sh = W.t - (m.shotT || -9);
    if (m.foe || u.melee.size) {
      if (sw >= 0 && sw < .8) return [GUN(u) ? 'bayonet' : ['cut1', 'cut2', 'cut3'][(m.i + Math.floor(m.swingT)) % 3], sw * (GUN(u) ? 2 : 1.35), false];
      if (st >= 0 && st < .6) return ['hit', st * 1.2, false];
      if (pa >= 0 && pa < .7) return ['parry', pa * 1.6, false];
      return [GUN(u) ? 'idle' : 'guard', W.t + m.i * .37, true]; }
    if (GUN(u) && sh >= 0 && sh < 1.1) return ['fire', sh, false];
    if (m.v > .5) { const run = m.v > 2.7; m.gait = (m.gait || 0) + dt * m.v / (run ? 4.2 : 1.45); return [run ? 'run' : 'walk', m.gait, true]; }
    if (u.task && u.task.at) return ['work', W.t + m.i * .53, true];
    if (GUN(u) && m.load < 1 && W.alarm) return ['reload', (1 - m.load) * u.T.reload * .1 + m.i * .2, true];
    return ['idle', W.t * .9 + m.i * .61, true];
  }
  function drawPeople(dt) {
    for (const F of [MEN, BLADES, FOLK]) { F.coat.thinInstanceCount = F.kit.thinInstanceCount = 0; if (F.arm) F.arm.thinInstanceCount = F.blade.thinInstanceCount = 0; }
    for (const u of W.units) { const looks = LOOK(u);
      for (const m of u.men) { if (m.aboard || m.left && W.result) continue;
        const [clip, t, loop] = act(u, m, dt); FIG.put(FIG.crowds[looks[(m.i * 7 + u.id) % looks.length]], m.x, hAt(m.x, m.z), m.z, m.yaw, 0, clip, t, loop); } }
    for (const p of W.folk) { if (p.gone || p.delay > 0) continue; p.gait = (p.gait || 0) + dt * 3.2 / 4.2; FIG.put(FIG.crowds.folk, p.x, hAt(p.x, p.z), p.z, p.yaw, 0, 'run', p.gait + p.i * .3, true); }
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
  let t = 0, bellT = -1, sinkT = 0;
  function sync(dt) {
    t += dt;
    if (FIG) drawPeople(dt);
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
      const f = u.flag; if (f) { const show = live(u) && u.state !== 'rout'; f.setEnabled(show);
        if (show) { const x = u.cx - Math.sin(u.face) * 1, z = u.cz - Math.cos(u.face) * 1; f.position.set(x, hAt(x, z) + 1.7, z);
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
    const S = W.ship; if (S) { if (S.sunk) sinkT += dt; else sinkT = 0; const sk = Math.min(1, sinkT / 25);   // she goes down by the head, slowly
      shipNode.position.set(S.x, Math.sin(t * .7) * .25 - .1 - sk * sk * 16, S.z); shipNode.rotation.set(Math.sin(t * .6 + 1) * .015 + sk * .25, S.hdg, Math.sin(t * .5) * .04 + sk * .12); shipNode.setEnabled(sk < 1);
      let n = 0; for (const b of S.balls) { if (b.t < 0 || n >= 400) continue; const k = b.t / b.tf, x = b.x0 + (b.x1 - b.x0) * k, z = b.z0 + (b.z1 - b.z0) * k;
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
  }

  function marks(sel, hover, ghost) {
    for (const u of sel) if (live(u)) for (const m of u.men) if (m.alive && !m.aboard) put(SEL, m.x, m.z);
    if (hover && live(hover)) for (const m of hover.men) if (m.alive && !m.aboard) put(hover.team ? FOE : HOV, m.x, m.z, .05);
    if (ghost) for (const g of ghost) put(GHOST, g.x, g.z, .07);
    flush(SEL); flush(HOV); flush(FOE); flush(GHOST);
  }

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
  return { scene, cam, sunDir, ocean, build, sync, marks, groundAt, buildingAt, toScreen, highlight, shipAt };
}
