// @ts-nocheck
// The wind you hear and the spindrift you see. Sound: the roar of the sea and a moan in the rigging, synthesised from
// filtered noise (a resonant band-pass that rises with the gusts, a thin whistle over it in the hardest ones), loud
// as the wind is, a howl in a gale; a storm's alone (fair weather sounds as it always did: no wind here at all). Sight: in a gale the crests are torn off as spray and
// blown downwind in streaks, near the camera and around the ships (a small, bounded particle system).
import * as FX from './fx';
import { B, V3, scene } from './core';
import { WINDS, windIdx, windTo, t } from './world';
import { waveHeight } from '../sim/waves';
import { W } from './weather';
import { GLOW } from '../render/palette';

/* ================= sound ================= */
let A = null, lastStep = 0;
function build(ac) {
  // pink-ish noise (a few seconds, looped): softer than white, nearer the sound of moving air and broken water
  const n = ac.sampleRate * 4, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = .99765 * b0 + w * .099; b1 = .963 * b1 + w * .2965; b2 = .57 * b2 + w * 1.0527;
    d[i] = (b0 + b1 + b2 + w * .1848) * .16; }
  const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
  const bus = ac.createGain(); bus.gain.value = 0;
  const out = FX.master || ac.destination; bus.connect(out);
  const chain = (type, f, q, g0 = 0) => { const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ac.createGain(); g.gain.value = g0; src.connect(fl).connect(g).connect(bus); return { fl, g }; };
  const a = {
    bus,
    roar: chain('lowpass', 420, .6),        // the sea: a deep, endless roar
    hiss: chain('bandpass', 2200, .6),      // spray and broken water: the hiss over it
    howl: chain('bandpass', 380, 9),        // the moan in the shrouds
    howl2: chain('bandpass', 610, 13),      // a second voice, a fifth or so above
    whistle: chain('bandpass', 1450, 38),   // the thin whistle of a hard gust in the rigging
  };
  a.src = src; src.start(); return a;
}
// fall silent off the battle (the chart, a hidden tab): nothing steps the wind then
setInterval(() => { if (A && performance.now() - lastStep > 400) A.bus.gain.setTargetAtTime(0, FX.actx.currentTime, .3); }, 250);
let acc = 0, calm = 0;
function stepSound(dt) {
  const ac = FX.actx; if (!ac) return;            // the audio starts with the player's first key or tap (fx.ts audio())
  // only in a storm: built as a front comes on, faded with W.storm, and taken down a few seconds after it has gone
  calm = W.storm > 0 ? 0 : calm + dt;
  if (!A) { if (W.storm < .005) return; try { A = build(ac); } catch (e) { A = null; return; } }
  else if (calm > 4) { try { A.src.stop(); } catch (e) {} A.bus.disconnect(); A = null; return; }
  lastStep = performance.now();
  if ((acc += dt) < .06) return; acc = 0;           // a few updates a second are plenty; the ramps smooth them
  const now = ac.currentTime, k = .25, ms = WINDS[windIdx].ms;
  // s: how hard it blows, 0 calm .. ~1 a gust in a gale
  const s = Math.max(0, Math.min(1.1, (ms - 2.5) / 23)), g = W.gust, wob = Math.sin(t * .37) * .5 + Math.sin(t * 1.13) * .3;
  A.bus.gain.setTargetAtTime(FX.soundOn ? Math.min(1, W.storm * 1.25) : 0, now, .3);
  A.roar.g.gain.setTargetAtTime(.02 + .45 * Math.pow(s, 1.5), now, .6);
  A.roar.fl.frequency.setTargetAtTime(300 + 400 * s, now, .8);
  A.hiss.g.gain.setTargetAtTime(.004 + .06 * s * s + .03 * g * W.gale, now, k);
  const moan = Math.pow(Math.max(0, s - .22), 1.4) * (.55 + .7 * g);
  A.howl.g.gain.setTargetAtTime(.9 * moan, now, k);
  A.howl2.g.gain.setTargetAtTime(.5 * moan * (.4 + .6 * g), now, k);
  // the pitch climbs as the gust hardens, and wanders a little as it eddies round the rigging
  A.howl.fl.frequency.setTargetAtTime(260 + 260 * s + 160 * g + 25 * wob, now, .4);
  A.howl2.fl.frequency.setTargetAtTime((260 + 260 * s + 160 * g + 25 * wob) * 1.52, now, .4);
  A.whistle.g.gain.setTargetAtTime(.22 * Math.max(0, g - .45) * W.gale, now, .2);
  A.whistle.fl.frequency.setTargetAtTime(1250 + 600 * g + 80 * wob, now, .3);
}

/* ================= spindrift ================= */
const CAP = 450;
const streak = new B.DynamicTexture('spindrift', { width: 32, height: 128 }, scene, false);
{ const g = streak.getContext(); g.clearRect(0, 0, 32, 128);
  // a soft streak: a denser head trailing off into mist (stretched along its flight)
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.25, 'rgba(255,255,255,.35)');
  gr.addColorStop(.75, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.ellipse(16, 64, 9, 62, 0, 0, Math.PI * 2); g.fill();
  streak.hasAlpha = true; streak.update(); }
const ps = new B.ParticleSystem('spindrift', CAP, scene);
Object.assign(ps, { particleTexture: streak, emitter: V3.Zero(), emitRate: 0, blendMode: B.ParticleSystem.BLENDMODE_STANDARD,
  billboardMode: B.ParticleSystem.BILLBOARDMODE_STRETCHED, minSize: .5, maxSize: 1, minScaleX: .25, maxScaleX: .4, minScaleY: 2, maxScaleY: 3.4,
  minLifeTime: .8, maxLifeTime: 2, minEmitPower: 1, maxEmitPower: 1, gravity: new V3(0, -3, 0), updateSpeed: 1 / 60, isLocal: false });
ps.painted = true;   // light.ts leaves its colours alone: they are set here each frame from the light and the storm
ps.addColorGradient(0, new B.Color4(1, 1, 1, 0)); ps.addColorGradient(.2, new B.Color4(1, 1, 1, .45)); ps.addColorGradient(.6, new B.Color4(1, 1, 1, .3)); ps.addColorGradient(1, new B.Color4(1, 1, 1, 0));
const BASE_A = [0, .45, .3, 0];
// near the eye a streak is metres long on screen and reads as a glowing blade: fade the drift out inside ~15 m (gone
// by 6 m). After Babylon's own update (which sets each colour afresh from the gradients), a few hundred multiplies.
const eye = new V3(); let eyeOn = false;
{ const base = ps.updateFunction;
  ps.updateFunction = parts => { base(parts); if (!eyeOn) return;
    for (let i = 0; i < parts.length; i++) { const p = parts[i].position, dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < 225) { const k = Math.max(0, (Math.sqrt(d2) - 6) / 9); parts[i].color.a *= k * k * (3 - 2 * k); } } }; }
let ships = [], live = [], cx = 0, cz = 0, cR = 30;
// where a streak is torn off: a crest on the patch of sea the camera looks at, or around a ship near the camera
ps.startPositionFunction = (wm, pos) => {
  let x0 = cx, z0 = cz, R = cR;
  if (live.length && Math.random() < .45) { const s = live[Math.floor(Math.random() * live.length)]; x0 = s.x; z0 = s.z; R = 30; }
  // the highest of three tries: spray comes off the crests
  let bx = 0, bz = 0, bh = -1e9;
  for (let i = 0; i < 3; i++) { const a = Math.random() * 6.283, rr = R * Math.sqrt(Math.random()), x = x0 + Math.cos(a) * rr, z = z0 + Math.sin(a) * rr, h = waveHeight(x, z, t);
    if (h > bh) { bh = h; bx = x; bz = z; } }
  pos.set(bx, bh + .2, bz);
};
ps.startDirectionFunction = (wm, dir) => {
  // flung low and flat downwind at most of the wind's speed
  const ms = WINDS[windIdx].ms, k = .5 + .4 * Math.random(), up = .6 + 1.6 * Math.random();
  dir.set(windTo.x * ms * k + (Math.random() - .5) * .8, up, windTo.z * ms * k + (Math.random() - .5) * .8);
};
ps.start();
let tint = -1; const dir = new V3();
function stepSpindrift(dt) {
  const ms = WINDS[windIdx].ms;
  // only a gale tears the crests off, more in the gusts
  const want = W.gale > .05 ? 240 * Math.pow(W.gale, 1.5) * (.3 + .7 * W.gust) * Math.min(1.3, ms / 18) : 0;
  ps.emitRate = want;
  // out of a gale, once the last streak is gone, the system sleeps (no per-frame cost)
  if (want && !ps.isStarted()) ps.start(); else if (!want && ps.isStarted() && !ps.particles.length) ps.stop();
  const cam = scene.activeCamera;
  eyeOn = !!cam; if (cam) eye.copyFrom(cam.globalPosition);
  if (want && cam) { const cp = cam.globalPosition; cam.getDirectionToRef(V3.Forward(), dir);
    live = ships.filter(s => !s.gone && !s.benched && Math.abs(s.x - cp.x) + Math.abs(s.z - cp.z) < 220);   // ships close enough for a streak to show
    // the sea the camera looks at: where its line of sight meets the water, but near (from low down that is a patch
    // a stone's throw off, where a streak is more than a pixel wide); the patch grows with the distance
    const h = Math.hypot(dir.x, dir.z) || 1, near = 50 + 2 * Math.max(0, cp.y), d = dir.y < -.02 ? Math.min(near, (cp.y + 1) / -dir.y * h) : 40;
    cx = cp.x + dir.x / h * d; cz = cp.z + dir.z / h * d; cR = Math.max(15, Math.min(60, d * .6)); }
  // the air drags the drops along downwind as they fall
  ps.gravity.set(windTo.x * ms * .35, -3, windTo.z * ms * .35);
  // the light's own tint for white things (GLOW: the time of day and the storm's grey, light.ts), lit up by a flash
  const G = [GLOW.r, GLOW.g, GLOW.b], dk = 1 + .3 * W.flash, key = (G[0] + G[1] * 3 + G[2] * 7) * dk;
  if (Math.abs(key - tint) > .005) { tint = key; ps.getColorGradients().forEach((c, i) => { c.color1.set(Math.min(1, 1.02 * G[0] * dk), Math.min(1, 1.05 * G[1] * dk), Math.min(1, 1.08 * G[2] * dk), BASE_A[i]); }); }
}

/** Every frame from main.ts (battle only), after the camera has moved. */
export function stepWindFx(dt, shipList) { ships = shipList; stepSpindrift(dt); stepSound(dt); }
export const spindrift = ps;
/** For tests: the wind's audio nodes (null until the first key or tap). */
export const windAudio = () => A;
