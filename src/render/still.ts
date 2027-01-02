// @ts-nocheck
// Materials that are as they were.
//
// For every piece of every ship, every frame, Babylon works out again which shader it needs and hands the card all its material's numbers
// again, in case something changed. For a ship's timber and canvas nothing does, but for the light in a storm: so these are only worked out again when
// something about them is different (stirred, below), and what moves and what is shot about is not the material's business at all (game/fleet.ts).
const all = new Map();   // material -> what it was like, and the meshes that wear it
const like = (m, e, o) => { const q = m.emissiveColor, a = m.albedoColor, s = m.subSurface; let i = 0, same = true; const put = v => { if (o[i] !== v) { o[i] = v; same = false; } i++; };
  put(e); put(m.directIntensity); put(m.environmentIntensity); put(m.specularIntensity); put(q.r); put(q.g); put(q.b); put(a.r); put(a.g); put(a.b); put(s.translucencyIntensity); put(m.reflectionTexture?.level ?? 1); return same; };
function stirred(m, k) { for (const mesh of k.on) for (const sub of mesh.subMeshes || []) { if (sub.getMaterial() !== m) continue; for (const w of sub._drawWrappers) if (w) { w._wasPreviouslyReady = false; w._wasPreviouslyUsingInstances = null; w._forceRebindOnNextCall = true; } } }
const scenes = new WeakSet();
/** Material m (a PBRMaterial), worn by mesh, is to be left alone while nothing about it changes. */
export function still(m, mesh) { let k = all.get(m); if (!k) { all.set(m, k = { on: new Set(), was: [], stir: true }); const dirty = m._markAllSubMeshesAsDirty; m.freeze();
    m._markAllSubMeshesAsDirty = function (f) { k.stir = true; return dirty.call(this, f); }; m.onDisposeObservable.add(() => all.delete(m)); }
  k.on.add(mesh); k.stir = true; mesh.onDisposeObservable.add(() => k.on.delete(mesh));
  const light = mesh._markSubMeshesAsLightDirty; if (!mesh._stills) { mesh._stills = new Set(); mesh._markSubMeshesAsLightDirty = function (d) { for (const q of this._stills) q.stir = true; return light.call(this, d); }; } mesh._stills.add(k);   // (a lamp lit or put out, a shadow more or less: other shaders)
  const scene = m.getScene(); if (!scenes.has(scene)) { scenes.add(scene); scene.onBeforeActiveMeshesEvaluationObservable.add(() => { const e = scene.environmentIntensity; for (const [q, v] of all) if (q.getScene() === scene && (!like(q, e, v.was) || v.stir)) { v.stir = false; stirred(q, v); } }); } }
