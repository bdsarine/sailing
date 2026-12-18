// Round-shot ballistics for period 6-pounders: quadratic air drag whose coefficient rises through the speed
// of sound, plus level-deck range tables used by the aim readouts and the enemy's gun-laying.
// @ts-nocheck
const D2R = Math.PI / 180;
// 6-pounder: 2.72 kg iron ball, 89 mm, ~450 m/s. Drag rises sharply through the speed of sound.
export const AMMO = {
  round: { name: 'Round', m: 2.72, d: .089, v0: 450, spread: .3, balls: 1, cdFix: 0, rigP: .3, rigD: 3 },
  chain: { name: 'Chain', m: 2.9, d: .089, area: .03, v0: 380, spread: 1.4, balls: 1, cdFix: 1.05, rigP: .8, rigD: 9 },
  grape: { name: 'Grape', m: .3, d: .045, v0: 420, spread: 2.6, balls: 9, cdFix: 0, rigP: .2, rigD: .6 },
  // two round shot on one charge: slower and wilder, so only worth it close aboard, where it is murderous
  double: { name: 'Double', m: 2.72, d: .089, v0: 330, spread: 1.2, balls: 2, cdFix: 0, rigP: .3, rigD: 3 } };
export const RHO = 1.2, G = 9.81, RELOAD = 15; // seconds; sped up for play (period crews took one to two minutes)
export const cdSphere = M => M < .7 ? .47 : M < 1 ? .47 + (M - .7) / .3 * .45 : M < 1.3 ? .92 : .9;
export const dragK = (a, v) => .5 * RHO * (a.cdFix || cdSphere(v / 343)) * (a.area || Math.PI * a.d * a.d / 4) / a.m;
// level-deck range table for each kind of shot (fired 1.7 m above the sea, where a sloop's deck guns sit)
export const RANGE = {};
for (const key in AMMO) { const a = AMMO[key]; RANGE[key] = [];
  for (let e = -3; e <= 10.01; e += .25) { let x = 0, y = 1.7, vx = a.v0 * Math.cos(e * D2R), vy = a.v0 * Math.sin(e * D2R);
    for (let i = 0; i < 4000 && y > 0; i++) { const v = Math.hypot(vx, vy), kk = dragK(a, v), h = 1 / 240; vx -= kk * v * vx * h; vy -= (kk * v * vy + G) * h; x += vx * h; y += vy * h; }
    RANGE[key].push([e, x]); } }
export const rangeFor = (key, e) => { const T = RANGE[key] || RANGE.round; for (let i = 1; i < T.length; i++) if (e <= T[i][0]) { const [e0, r0] = T[i - 1], [e1, r1] = T[i]; return r0 + (r1 - r0) * (e - e0) / (e1 - e0); } return T.at(-1)[1]; };
export const elevFor = (key, r) => { const T = RANGE[key] || RANGE.round; for (let i = 1; i < T.length; i++) if (r <= T[i][1]) { const [e0, r0] = T[i - 1], [e1, r1] = T[i]; return e0 + (e1 - e0) * (r - r0) / (r1 - r0); } return 10; };
