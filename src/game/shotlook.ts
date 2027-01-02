// @ts-nocheck
// A shot in flight, for any scene: the ball, the streak behind it and its thread of powder smoke. The naval battle makes
// one of these (gunnery.ts) and the raid ashore another (land/gunfire.ts), so a ball looks the same in both.
import { B, V3, C3 } from './core';
import { flung, burst } from './fx';

export function shotLook(scene) {
// balls are drawn about twice true size and leave a faint powder trail, so the eye can follow them
const ballMat = new B.StandardMaterial('ballM', scene); ballMat.diffuseColor = new C3(.05, .05, .05); ballMat.specularColor = new C3(.3, .3, .3); ballMat.emissiveColor = new C3(.1, .08, .06);
const ballBase = B.MeshBuilder.CreateSphere('ball', { diameter: .55, segments: 8 }, scene); ballBase.material = ballMat; ballBase.position.y = -2000;
const trail = flung('trail', 6000, { minSize: .4, maxSize: .7, minLifeTime: 1.6, maxLifeTime: 2.8, updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD,
  color1: new B.Color4(.95, .94, .92, .2), color2: new B.Color4(.9, .9, .9, .15), colorDead: new B.Color4(.9, .9, .9, 0) }, scene);
trail.addSizeGradient(0, .35); trail.addSizeGradient(.3, 1.3); trail.addSizeGradient(1, 2.8);
// streak: a short, faint, tapered sliver behind each ball, about 0.06 s of flight long (so ~25 m at the muzzle,
// shrinking as the ball slows), kept a pixel or two wide at any range; one instanced cone, no per-frame geometry
const streakMat = new B.StandardMaterial('streakM', scene);
Object.assign(streakMat, { disableLighting: true, emissiveColor: new C3(.5, .49, .47), alpha: .35, backFaceCulling: false });
streakMat.diffuseColor = new C3(0, 0, 0); streakMat.specularColor = new C3(0, 0, 0);
const streakBase = B.MeshBuilder.CreateCylinder('streak', { height: 1, diameterTop: 1, diameterBottom: 0, tessellation: 6 }, scene);
streakBase.bakeTransformIntoVertices(B.Matrix.Translation(0, -.5, 0)); // wide end at the origin (the ball), tip at -y (behind)
streakBase.material = streakMat; streakBase.isPickable = false; streakBase.position.y = -2000; streakBase.alwaysSelectAsActiveMesh = true;
const pool = [], streakPool = [], UPV = V3.Up(), sq = new B.Quaternion();
function placeStreak(m, p, v) { const sp = v.length(); if (sp < 1) { m.setEnabled(false); return; }
  const d = Math.min(2, Math.max(.18, V3.Distance(p, scene.activeCamera.position) * .0026));
  m.position.copyFrom(p); m.scaling.set(d, Math.min(30, sp * .06), d);
  const dir = v.scale(1 / sp), ax = V3.Cross(UPV, dir), ang = Math.acos(Math.max(-1, Math.min(1, dir.y)));
  if (ax.lengthSquared() > 1e-8) B.Quaternion.RotationAxisToRef(ax.normalize(), ang, sq); else sq.set(0, 0, 0, 1);
  m.rotationQuaternion = (m.rotationQuaternion || new B.Quaternion()).copyFrom(sq); }
return { ballMat, ballBase, trail, streakMat, streakBase, pool,
  /** A ball for a shot of this kind from a gun of lb pounds, at p. */
  ball(p, kind, lb) { const m = pool.pop() || ballBase.createInstance('b'); m.setEnabled(true);
    m.scaling.setAll((kind === 'grape' ? .45 : kind === 'chain' ? 1.3 : 1) * (lb ? Math.cbrt(lb / 6) : 1)); m.position.copyFrom(p); return m; },
  /** Its streak (none for grape). */
  streak(kind) { return kind === 'grape' ? null : (streakPool.pop() || streakBase.createInstance('st')); },
  /** Draw a shot { p, v, mesh, streak } where it is now. */
  place(sh) { sh.mesh.position.copyFrom(sh.p); if (sh.streak) { sh.streak.setEnabled(true); placeStreak(sh.streak, sh.p, sh.v); } },
  /** The thread of smoke it left on its way from a to b; n: how many balls are in the air. */
  wisps(a, b, kind, n) {
    // wisps spaced by distance, not by frame, so the trail stays an even thread at any frame rate
    // (with many balls in the air at once, as after a great ship's broadside, the wisps are spaced wider)
    const gap = (kind === 'grape' ? 6 : 2.5) * Math.max(1, n / 24);
    const puffs = Math.min(40, Math.ceil(V3.Distance(a, b) / gap)), eyeAt = scene.activeCamera.position;
    for (let k = 1; k <= puffs; k++) { const q = V3.Lerp(a, b, k / puffs); if (V3.DistanceSquared(q, eyeAt) > 900) burst(trail, q, 1, () => V3.Zero()); } },
  /** Done with a shot: its ball and streak go back in the box. */
  drop(sh) { if (sh.streak) { sh.streak.setEnabled(false); streakPool.push(sh.streak); sh.streak = null; } sh.mesh.setEnabled(false); pool.push(sh.mesh); } };
}
