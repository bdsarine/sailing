// @ts-nocheck
// The raid's people as real figures: models/men.glb (Quaternius bodies, KayKit animations, see tools/blender/build_men.py).
// Every clip is baked once into a texture of bone matrices (30 frames a second); each man is then a thin instance whose
// frame in that texture is chosen on the CPU every frame, so hundreds of animated men cost a handful of draw calls.
import { B, V3 } from '../game/core';
import '@babylonjs/loaders/glTF';

export const LOOKS = ['pirate_a', 'pirate_b', 'pirate_c', 'pirate_d', 'bucc', 'soldier', 'militia_a', 'militia_b', 'folk'];
const FPS = 30;

export async function loadMen(scene, url, max = 260) {
  const c = await B.LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });
  c.addAllToScene();
  const meshes = {}, root = c.meshes[0];
  for (const m of c.meshes) if (LOOKS.includes(m.name)) meshes[m.name] = m;
  const anyMesh = meshes[LOOKS[0]], skel = anyMesh.skeleton, nb = skel.bones.length, per = (nb + 1) * 16;
  for (const g of c.animationGroups) g.stop();
  // bake: every clip, frame by frame, into one tall texture
  const clips = {}; let total = 0;
  const groups = c.animationGroups.filter(g => g.targetedAnimations.length);
  for (const g of groups) { const fps = g.targetedAnimations[0].animation.framePerSecond || 60, n = Math.max(1, Math.round((g.to - g.from) / fps * FPS) + 1);
    clips[g.name] = { start: total, n, len: n / FPS, g, fps }; total += n; }
  const data = new Float32Array(per * total);
  root.computeWorldMatrix(true);
  for (const name in clips) { const k = clips[name], g = k.g; g.start(false, 1, g.from, g.to); g.pause();
    for (let i = 0; i < k.n; i++) { g.goToFrame(Math.min(g.to, g.from + i * k.fps / FPS));
      for (const tn of c.transformNodes) tn.computeWorldMatrix(true);
      skel.prepare(true); const mats = skel.getTransformMatrices(anyMesh);
      data.set(mats.subarray(0, Math.min(per, mats.length)), (k.start + i) * per); }
    g.stop(); delete k.g; }
  const tex = B.RawTexture.CreateRGBATexture(data, (nb + 1) * 4, total, scene, false, false, B.Texture.NEAREST_SAMPLINGMODE, B.Constants.TEXTURETYPE_FLOAT);
  const mgr = new B.BakedVertexAnimationManager(scene); mgr.texture = tex; mgr.time = 0;
  // the figures: stay where the loader put them (their world matrix turns glTF's right hand into Babylon's left);
  // each man's placement D is carried through that: instance = W D W^-1
  const mat = new B.StandardMaterial('menM', scene); mat.specularColor = new B.Color3(.06, .06, .06);
  const crowds = {};
  for (const name of LOOKS) { const m = meshes[name]; if (!m) continue;
    // vertex colours come linear from glTF; the standard material wants them as they look
    const col = m.getVerticesData(B.VertexBuffer.ColorKind); if (col) { for (let i = 0; i < col.length; i++) if (i % 4 !== 3) col[i] = Math.pow(col[i], 1 / 2.2); m.setVerticesData(B.VertexBuffer.ColorKind, col); }
    m.material = mat; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.bakedVertexAnimationManager = mgr;
    m.hasVertexAlpha = false;   // glTF's RGBA vertex colours would put the men in the blended pass, drawn over the water they wade in
    const W = m.computeWorldMatrix(true).clone(), Wi = W.clone().invert();
    const M = new Float32Array(max * 16), S = new Float32Array(max * 4);
    m.thinInstanceSetBuffer('matrix', M, 16, false); m.thinInstanceSetBuffer('bakedVertexAnimationSettingsInstanced', S, 4, false); m.thinInstanceCount = 0;
    crowds[name] = { mesh: m, M, S, W, Wi, n: 0, max }; }
  // nothing else from the file is drawn
  for (const m of c.meshes) if (!crowds[m.name] && m !== root) m.setEnabled(false);
  const _q = new B.Quaternion(), _p = new V3(), _s = new V3(1, 1, 1), _d = new B.Matrix(), _t = new B.Matrix(), _o = new B.Matrix(), ZERO = B.Matrix.Scaling(0, 0, 0);
  /** Put a man in a crowd's next slot: position, facing (yaw), lean (pitch), and a frame of a clip (time t into it). */
  function put(cr, x, y, z, yaw, pitch, clip, t, loop = true) {
    if (cr.n >= cr.max) return; const k = clips[clip] || clips.idle; let f = Math.floor(t * FPS); f = loop ? ((f % k.n) + k.n) % k.n : Math.max(0, Math.min(k.n - 1, f));
    B.Quaternion.RotationYawPitchRollToRef(yaw, pitch, 0, _q); _p.set(x, y, z); B.Matrix.ComposeToRef(_s, _q, _p, _d);
    cr.W.multiplyToRef(_d, _t); _t.multiplyToRef(cr.Wi, _o); _o.copyToArray(cr.M, cr.n * 16);
    const fr = k.start + f; cr.S[cr.n * 4] = fr; cr.S[cr.n * 4 + 1] = fr; cr.S[cr.n * 4 + 2] = 0; cr.S[cr.n * 4 + 3] = 0; cr.n++; }
  function flush() { for (const name in crowds) { const cr = crowds[name]; cr.mesh.thinInstanceCount = cr.n;
    cr.mesh.thinInstanceBufferUpdated('matrix'); cr.mesh.thinInstanceBufferUpdated('bakedVertexAnimationSettingsInstanced'); cr.n = 0; } }
  return { crowds, clips, put, flush, meshes: Object.values(crowds).map(c => c.mesh), FPS };
}
