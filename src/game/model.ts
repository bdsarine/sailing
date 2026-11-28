// @ts-nocheck
// Loads the Blender-built sloop (public/models/sloop.glb, made by tools/blender/build_sloop.py)
// and swaps it in for each ship's placeholder hull, spars and guns.
// If the file is missing or fails to load, the procedural placeholder ship stays.
import '@babylonjs/loaders/glTF/2.0';
import { B, V3, C3, scene } from './core';
import { MAST_Z } from './ship';

/** Base colours per glTF material; `tint` keys come from the ship's options. */
const LOOK = {
  hull_side:   { tint: 'side', k: 1.8, spec: .06 },
  wale:        { tint: 'wale', k: .95, spec: .12 },
  hull_inner:  { tint: 'inner', k: 1.3, spec: .04, two: true },
  hull_black:  { color: [.075, .065, .055], spec: .1 },
  hull_bottom: { color: [.92, .9, .84], spec: .02 },
  deck:        { color: [1.45, 1.38, 1.3], spec: .04, two: true },
  wood:        { color: [1.35, 1.25, 1.15], spec: .05 },
  spar:        { color: [1, .82, .6], spec: .05 },
  iron:        { color: [.09, .09, .1], spec: .18 },
  dark:        { color: [.03, .025, .02], spec: 0 },
};
// parts that live under a sail pivot in the game, with the pivot's offset
const PIVOT = { boom: 'mainPivot', gaff: 'mainPivot', topsail_yard: 'topPivot' };

let parts = null; // name -> { origin: V3, meshes: Mesh[] } in game space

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

function materialsFor(s) {
  const o = s.o, cache = {};
  return pbr => {
    const key = pbr?.name || 'wood';
    if (cache[key]) return cache[key];
    const look = LOOK[key] || LOOK.wood, m = new B.StandardMaterial(o.id + '_' + key, scene);
    const col = look.tint ? (o[look.tint] || [.45, .14, .09]).map(v => Math.min(1, v * look.k)) : look.color;
    m.diffuseColor = new C3(...col); m.specularColor = new C3(look.spec, look.spec, look.spec); m.specularPower = 24;
    if (pbr?.albedoTexture) m.diffuseTexture = pbr.albedoTexture;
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
function dress(s) {
  s._matFor = materialsFor(s);
  for (const [name, part] of Object.entries(parts)) {
    if (name.startsWith('gun_')) continue;
    const pivot = PIVOT[name] ? s[PIVOT[name]] : null;
    const h = holder(s, name, part, pivot || s.root);
    h.position.copyFrom(part.origin); if (pivot) h.position.z -= MAST_Z;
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
export async function useSloopModel(ships, url = window.SLOOP_URL || './models/sloop.glb') {
  try {
    parts ||= await loadParts(url);
    ships.forEach(dress);
    return true;
  } catch (e) {
    console.warn('Sloop model not loaded, keeping placeholder ships:', e);
    return false;
  }
}
