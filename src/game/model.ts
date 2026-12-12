// @ts-nocheck
// Loads the Blender-built ships (public/models/sloop.glb and brigantine.glb, made by tools/blender/build_sloop.py)
// and swaps each ship's class model in for its placeholder hull, spars and guns.
// If the file is missing or fails to load, the procedural placeholder ship stays.
import '@babylonjs/loaders/glTF/2.0';
import { B, V3, C3, scene } from './core';

/** Base colours (sRGB) and surface per glTF material; `tint` keys come from the ship's options.
 *  rough/metal are PBR roughness and metalness: painted and tarred wood is fairly rough, iron a little shiny. */
const LOOK = {
  hull_side:   { tint: 'side', k: 1.25, rough: .62 },
  wale:        { tint: 'wale', k: .9, rough: .5 },
  hull_inner:  { tint: 'inner', k: 1.05, rough: .75, two: true },
  hull_black:  { color: [.07, .06, .05], rough: .45 },
  hull_bottom: { color: [.86, .84, .78], rough: .85 },
  deck:        { color: [.78, .7, .6], rough: .8, two: true },
  wood:        { color: [.72, .62, .5], rough: .75 },
  spar:        { color: [.62, .48, .32], rough: .6 },
  iron:        { color: [.08, .08, .09], rough: .42, metal: .7 },
  dark:        { color: [.03, .025, .02], rough: .9 },
};
// parts that live under a sail pivot in the game, with the pivot's offset
const pivotOf = name => name === 'boom' || name === 'gaff' ? 'mainPivot' : name === 'topsail_yard' || name.startsWith('yard_') ? 'topPivot' : null;

const PARTS = {}; // per model: name -> { origin: V3, meshes: Mesh[] } in game space

async function loadParts(url) {
  const c = await B.LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });
  c.addAllToScene();
  const out = {};
  for (const m of c.meshes) m.computeWorldMatrix(true);
  for (const m of c.meshes) {
    if (!m.getTotalVertices()) continue;
    // multi-material objects arrive as <name>_primitiveN children of a node called <name>
    const node = /_primitive\d+$/.test(m.name) && m.parent ? m.parent : m;
    const name = node.name, wm = m.getWorldMatrix().clone(), origin = node.getAbsolutePosition().clone();
    m.parent = null; m.position.setAll(0); m.rotationQuaternion = null; m.rotation.setAll(0); m.scaling.setAll(1);
    // vertices -> game space relative to the part's origin (the glTF root mirror is baked out here)
    m.bakeTransformIntoVertices(wm.multiply(B.Matrix.Translation(-origin.x, -origin.y, -origin.z)));
    m.setEnabled(false); m.isPickable = false;
    (out[name] ||= { origin, meshes: [] }).meshes.push(m);
  }
  for (const n of c.transformNodes) if (!out[n.name]) n.dispose();
  return out;
}

/** A hull's paint, laid over the weathered planks the way it wears at sea: the grain shows through, the edges are
 *  ragged, and thin mouldings in gold or ochre run between the bands. bands: [from, to (m above the waterline), colour];
 *  lines: [height, colour]. The hull's v is height / 4 m (build_sloop.py), so 1024 px span 4 m. */
let planksImg = null;
const loadPlanks = () => planksImg ||= new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = './textures/hull_albedo.png'; });
function paintedHull(id, scheme) {
  // glTF textures are not flipped on upload, so this one must not be either, or the bands land upside down
  const N = 1024, tx = new B.DynamicTexture(id + '_paint', N, scene, true, B.Texture.TRILINEAR_SAMPLINGMODE, B.Engine.TEXTUREFORMAT_RGBA, false), g = tx.getContext();
  const row = y => N - y / 4 * N, rnd = (() => { let s = 7; for (const c of id) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
  loadPlanks().then(im => { g.fillStyle = '#ddd'; g.fillRect(0, 0, N, N); if (im) g.drawImage(im, 0, 0, N, N);
    g.globalCompositeOperation = 'multiply';
    for (const [y0, y1, c] of scheme.bands) { g.fillStyle = c; g.beginPath(); g.moveTo(0, row(y1));
      for (let x = 0; x <= N; x += 16) g.lineTo(x, row(y1) + (rnd() - .5) * 3); for (let x = N; x >= 0; x -= 16) g.lineTo(x, row(y0) + (rnd() - .5) * 3); g.closePath(); g.fill(); }
    for (const [y, c] of scheme.lines || []) { g.fillStyle = c; g.fillRect(0, row(y) - 4, N, 8); }
    // wear: the paint rubbed through in places, more near the rail and along the mouldings
    g.globalCompositeOperation = 'source-over';
    for (let k = 0; k < 220; k++) { const y = (scheme.bands.at(-1)?.[1] || 2.4) * Math.pow(rnd(), .5), x = rnd() * N;
      g.fillStyle = `rgba(150,128,100,${.08 + rnd() * .16})`; g.beginPath(); g.ellipse(x, row(y), 4 + rnd() * 18, 1 + rnd() * 3, 0, 0, 7); g.fill(); }
    tx.update(false); });
  return tx;
}

function materialsFor(s) {
  const o = s.o, cache = {};
  return pbr => {
    const key = pbr?.name || 'wood';
    if (cache[key]) return cache[key];
    const look = LOOK[key] || LOOK.wood, m = new B.PBRMaterial(o.id + '_' + key, scene);
    const col = look.tint ? (o[look.tint] || [.45, .14, .09]).map(v => Math.min(1, v * look.k)) : look.color;
    m.albedoColor = new C3(...col).toLinearSpace(); m.metallic = look.metal || 0; m.roughness = look.rough;
    m.directIntensity = 1.6; // the planking reads in the sun (strake highlights, paint, weather) without relighting the scene
    if (key === 'hull_side' && o.paint) { m.albedoTexture = paintedHull(o.id, o.paint); m.albedoColor = new C3(1, 1, 1); }
    else if (pbr?.albedoTexture) m.albedoTexture = pbr.albedoTexture;
    if (pbr?.bumpTexture) { m.bumpTexture = pbr.bumpTexture; m.bumpTexture.level = .6; m.invertNormalMapX = true; }
    if (look.two) { m.backFaceCulling = false; m.twoSidedLighting = true; }
    return (cache[key] = m);
  };
}

function holder(s, name, part, parentNode) {
  const h = new B.TransformNode(s.o.id + '_' + name, scene), matFor = s._matFor;
  h.parent = parentNode;
  for (const m of part.meshes) {
    const c = m.clone(s.o.id + '_' + m.name, h); c.setEnabled(true); c.material = matFor(m.material); c.isPickable = false;
  }
  return h;
}

/** Replace a ship's placeholder parts with clones of the loaded model. */
function dress(s, parts) {
  s._matFor = materialsFor(s);
  for (const [name, part] of Object.entries(parts)) {
    if (name.startsWith('gun_')) continue;
    const pv = pivotOf(name), pivot = pv ? s[pv] : null;
    const h = holder(s, name, part, pivot || s.root);
    h.position.copyFrom(part.origin); if (pivot) h.position.z -= pv === 'mainPivot' ? s.C.MAST_Z : s.C.FORE_Z;
    if (name === 'gaff') s.gaff = h;
  }
  // guns: match by side (sign of x) and fore-aft position, keep the game's recoil code working
  for (const g of s.guns) {
    const key = Object.keys(parts).find(k => k.startsWith('gun_') && Math.sign(parts[k].origin.x) === g.side && Math.abs(parts[k].origin.z - g.z) < .3);
    if (!key) continue;
    const h = holder(s, key, parts[key], s.root); h.position.copyFrom(parts[key].origin);
    g.mesh = h;
  }
  for (const m of s.proc) m.dispose(false, false);
  s.proc = [];
}

/** Load the model and dress every ship. Resolves to true when the model is in use. */
// window.SLOOP_URL lets a host page supply the model another way (e.g. a data: URL)
// (window.BRIGANTINE_URL likewise for the brigantine)
export async function useSloopModel(ships) {
  let ok = true;
  for (const kind of [...new Set(ships.map(s => s.C.model))]) {
    const url = window[kind.toUpperCase() + '_URL'] || `./models/${kind}.glb`;
    try { PARTS[kind] ||= await loadParts(url); ships.filter(s => s.C.model === kind).forEach(s => dress(s, PARTS[kind])); }
    catch (e) { console.warn(`${kind} model not loaded, keeping placeholder ships:`, e); ok = false; }
  }
  return ok;
}
