// @ts-nocheck
// The weather: fair or storm. ONE shared state, W, read by the storm systems:
//   rain.ts (rain, splashes, wet decks), lightning.ts (bolts, flashes, thunder), light.ts (the storm sky and light),
//   world.ts / ship.ts (gale and gusts), windfx.ts (wind sound, spindrift). weather.ts owns W and moves it (fronts,
//   gusts, squalls); the others only read it, except lightning.ts, which writes W.flash.

/** storm: 0 fair .. 1 full storm, eased toward target (a front takes ~20-40 s to come over).
 *  rain: 0..1 rain intensity (squalls rise and fall inside a storm). gust: 0..1 the gust now (0 = the mean wind).
 *  gale: 0..1 how far the mean wind is pushed toward a gale. flash: 0..1 the lightning's light this frame (lightning.ts).
 *  dark: 0..1 how dark the sky is (storm and squalls), for the light.
 *  squall: 0..1 the squall passing over now (inside a storm), for anyone who wants it (rain, dark and gusts follow it). */
export const W = { storm: 0, target: 0, rain: 0, gust: 0, gale: 0, flash: 0, dark: 0, squall: 0 };
/** The gust's veer: radians the wind swings round in this gust and squall (world.ts adds it to wf). */
export let veer = 0;
export let weatherName = 'Fair';
// ?storm in the address: battles are fought in a storm (nothing is remembered between visits)
if (typeof location !== 'undefined' && /[?&]storm\b/.test(location.search)) { W.target = 1; weatherName = 'Storm'; }
/** Is a storm chosen (for the next battle)? */
export const stormWanted = () => W.target > .5;

/* ---------- the front ---------- */
let front = W.target, frontS = 30;        // front: 0..1, linear in time; storm and gale are eased curves of it
const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
/** Choose the weather ('fair' or storm, on = true); now = jump straight there (a new battle) rather than ease in. */
export function setStorm(on, now = false) {
  W.target = on ? 1 : 0; weatherName = on ? 'Storm' : 'Fair';
  frontS = 20 + Math.random() * 20;       // this front takes 20-40 s to come over (or to blow through)
  if (now) { front = W.target; squallIn = on ? 15 + Math.random() * 30 : 0; sq = null; gust = null; gustIn = 1 + Math.random() * 3; settle(); }
  else if (on) squallIn = Math.max(squallIn, frontS + 10 + Math.random() * 20);   // the first squall follows the front in
}

/* ---------- squalls: inside a storm, every 40-120 s, 15-40 s long ---------- */
let squallIn = 30, sq = null;             // sq: { t, len, peak }
function squall(dt) {
  if (sq) { sq.t += dt; if (W.target < .5) sq.t = Math.max(sq.t, sq.len * .55);   // the storm called off: this squall passes
    const x = sq.t / sq.len;
    if (x >= 1) { sq = null; W.squall = 0; squallIn = 40 + Math.random() * 80; return; }
    // comes up fast as the black cloud arrives (a fifth of it), holds, and eases off slowly behind it
    W.squall = sq.peak * (x < .2 ? smooth(x / .2) : x < .55 ? 1 : 1 - smooth((x - .55) / .45));
    return; }
  W.squall = 0;
  if (W.storm < .6) return;
  if ((squallIn -= dt) <= 0) { sq = { t: 0, len: 15 + Math.random() * 25, peak: .65 + Math.random() * .35 };
    sqVeer = (Math.random() < .7 ? 1 : -1) * (5 + Math.random() * 7) * Math.PI / 180; }
}
let sqVeer = 0;

/* ---------- gusts: random puffs of 3-10 s, the wind hardening then easing off; stronger and more often in squalls ---------- */
// A storm's alone: in fair weather W.gust and veer stay exactly 0, so the wind, heel and push are as they always were.
let gust = null, gustIn = 2;              // gust: { t, len, peak, veer }
function gusts(dt) {
  const st = W.storm, s = W.squall;
  if (st <= 0) { gust = null; gustIn = 1 + Math.random() * 3; W.gust = 0; veer = 0; return; }
  if (gust) { gust.t += dt; const x = gust.t / gust.len;
    if (x >= 1) { gust = null; gustIn = (1 + Math.random() * 6) * (1 - .5 * s) * (1.6 - .6 * st); }
    else gust.env = Math.sin(Math.PI * Math.pow(x, .55));   // a quick rise, a long tail
  } else if ((gustIn -= dt) <= 0) {
    const peak = (.12 + .25 * Math.random()) * (1 - st) + (.35 + .45 * Math.random()) * st + .25 * s * Math.random();
    gust = { t: 0, len: 3 + Math.random() * 7, peak: Math.min(1, peak), env: 0, veer: (Math.random() * 2 - 1) * (1.5 + 4.5 * st) * Math.PI / 180 };
  }
  // the gust, over a restless ripple that only a storm has
  const ripple = st * (.05 * Math.sin(tt * 1.9) + .04 * Math.sin(tt * 3.3 + 1) + .03 * Math.sin(tt * 5.7 + 2));
  // (scaled by the storm, so they die away with it as a front blows through)
  const g = ((gust ? gust.peak * gust.env : 0) + ripple + .12 * s) * Math.min(1, st * 1.5);
  W.gust += (Math.max(0, Math.min(1, g)) - W.gust) * Math.min(1, dt * 4);
  const v = ((gust ? gust.veer * gust.env : 0) + sqVeer * W.squall) * Math.min(1, st * 1.5);
  veer += (v - veer) * Math.min(1, dt * 1.5);
}
let tt = 0;
function settle() { W.storm = smooth(front); W.gale = smooth(front * 1.25); if (!W.storm) { W.squall = 0; W.gust = 0; veer = 0; }
  W.rain = W.storm * (.2 + .8 * W.squall); W.dark = W.storm * (.62 + .38 * W.squall); }

/** Every frame from main.ts, before the other storm systems. */
export function stepWeather(dt) {
  tt += dt;
  front = Math.max(0, Math.min(1, front + Math.sign(W.target - front) * dt / frontS));
  squall(dt); gusts(dt); settle();
}
/** A few words for the battle's opening line. */
export const weatherSay = () => W.target > .5 ? ' The sky is black to windward, and squalls of rain come driving down on the wind.' : '';
