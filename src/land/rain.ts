// @ts-nocheck
// Rain over the raid, when the battle has it: short grey streaks falling round the camera, slanted by the wind.
import { B, V3 } from '../game/core';
import { PHONE } from '../render/device';

export function landRain({ scene, cam, windTo }) {
  let ps = null; const N = PHONE ? 500 : 1100;
  function make() {
    const t = new B.DynamicTexture('lrainT', { width: 8, height: 64 }, scene, true), g = t.getContext(), k = g.createLinearGradient(0, 0, 0, 64);
    k.addColorStop(0, 'rgba(255,255,255,0)'); k.addColorStop(.5, 'rgba(255,255,255,.8)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(3, 0, 2, 64); t.hasAlpha = true; t.update();
    ps = new B.ParticleSystem('lrain', N, scene); Object.assign(ps, { particleTexture: t, emitter: new V3(), minLifeTime: .5, maxLifeTime: .8, minSize: 1, maxSize: 1, minScaleX: .05, maxScaleX: .09, minScaleY: 1.6, maxScaleY: 3,
      billboardMode: B.ParticleSystem.BILLBOARDMODE_STRETCHED, blendMode: B.ParticleSystem.BLENDMODE_STANDARD, minEmitPower: 1, maxEmitPower: 1.1, updateSpeed: 1 / 60, emitRate: 0, renderingGroupId: 1 });
    ps.colorDead = new B.Color4(.7, .76, .82, 0); ps.start();
  }
  const f = new V3();
  /** hard: how hard it rains (0..1); light: the sky's, against a fair morning's. */
  return (dt, hard, light) => {
    if (hard < .02 && !ps) return; if (!ps) make();
    ps.emitRate = N / .65 * Math.min(1, hard); if (hard < .02) return;
    // a box of rain in front of the eye, falling through the view
    cam.getDirectionToRef(V3.Forward(), f); ps.emitter.copyFrom(cam.globalPosition).addInPlaceFromFloats(f.x * 32 - windTo.x * 6, f.y * 32 + 12, f.z * 32 - windTo.z * 6);
    ps.minEmitBox.set(-30, -14, -30); ps.maxEmitBox.set(30, 14, 30); ps.direction1.set(windTo.x * 13, -34, windTo.z * 13); ps.direction2.copyFrom(ps.direction1);
    const c = Math.min(1, .3 + light * .5); ps.color1.set(c, c * 1.03, c * 1.06, .34); ps.color2.set(c, c, c, .18);
  };
}
