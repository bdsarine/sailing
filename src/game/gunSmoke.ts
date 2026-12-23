// @ts-nocheck
// The life of powder smoke: how it leaves the gun, rolls, drifts, frays and goes. smokeLit.ts draws what this moves.
//
// A gun gives a handful of puffs, not a stream of dots: a head flung 8-10 m out that stops within half a second and
// swells into the biggest billow, one or two behind it, and a tight white tuft at the port. Every other gun also lays a
// wide flat bank under them, which comes up while the billows still hide it, and the heads shed torn wisps off their
// tops once they loosen. So a broadside's jets become one bank, the bank becomes veils, and the veils wear away.
//
// Smoke near other smoke moves with it: the wind (slower near the water), and rolling eddies that are one field in space,
// drifting with the wind, so neighbours turn together. Light is worked out within the cloud too: how much of the sun and
// of the sky still reaches each puff past the others. A fixed number of pairs a frame, so a fleet action costs what a
// frigate does; the light then only takes a little longer to settle.
//
// Everything is kept in flat arrays by puff; nothing is allocated once the pool is warm. The numbers drawn here come from
// a generator of its own: combat's random stream never sees the smoke.
import { B, V3, engine } from './core';
import { Q } from '../render/quality';
import { litSmoke, writePuff } from './smokeLit';

let rs = 0x2f6e2b1;
const R = () => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) / 4294967296; };
/** Take n numbers from combat's random stream and stir them into the smoke's own. The guns' smoke used to draw that many,
 *  so every shot after it flies as it always did. (They must be put to use: a build drops a Math.random() nobody reads.) */
export function stir(n) { for (; n > 0; n--) rs = (rs ^ Math.random() * 4294967296) | 0; rs ||= 1; }
const span = (a, b) => a + (b - a) * R(), pm = a => (R() * 2 - 1) * a;
const c01 = x => x < 0 ? 0 : x > 1 ? 1 : x, ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

const BILLOW = 0, BANK = 2, WISP = 3;
export const CAP = 1800;
/** Pairs of puffs compared a frame for the light within the cloud: this many, and this many more for each puff alive (so
 *  one broadside settles in a few frames, a fleet action in half a second). */
const PAIRS = 600, PAIRS_PER = 2;
// a table of sines, fine enough for the eddies: they are read a dozen times a puff
const SINE = new Float32Array(1024).map((_, i) => Math.sin(i / 1024 * 2 * Math.PI)), sn = a => SINE[Math.floor(a * 162.9747) & 1023], cs = a => SINE[(Math.floor(a * 162.9747) + 256) & 1023];
const slot = (x, z) => (Math.floor(x / CELL) & 63) << 6 | Math.floor(z / CELL) & 63;
const CELL = 28;
/** The last of a gun's smoke: once the billows have gone soft they hang on this much longer (s) as a wide, thin haze. */
const HAZE = 7;

/** Take over a particle system made by fx.ts fx(): its puffs are born, moved, lit, sorted and drawn from here. Each scene that
 *  has guns makes its own (fx.ts shotFx: the battle's, and the raid's ashore). env: the world it is in, as shotFx has it. */
export function powderSmoke(ps, scene, env) {
const F = () => new Float32Array(CAP);
// by puff: age, life (s); young size (m), how small it starts, how fast it swells, how much more it grows later; the time it
// takes to appear; the pace of its frames; when it starts and ends going soft; how solid it is; fire; the jet's velocity and
// drag; the air's velocity it has taken up, and the one it is taking up; rise; turn and tumble; seed; light; and draw order
const T = F(), LIFE = F(), SZ = F(), SZ0 = F(), SW = F(), GROW = F(), IN = F(), PACE = F(), F0 = F(), S0 = F(), S1 = F(), SOFT0 = F(), VIS = F(), HEAT = F(),
  JX = F(), JY = F(), JZ = F(), DRAG = F(), AX = F(), AY = F(), AZ = F(), WX = F(), WY = F(), WZ = F(), RISE = F(), TURN = F(), SPIN = F(), SEED = F(),
  SUN = F(), SKY = F(), SUN1 = F(), SKY1 = F(), KEY = F(), PX = F(), PY = F(), PZ = F(), NOW = F(), MASS = F(), LEFT = F(), SOFT = F(), GROUND = F(), FOOT = F(), HANG = F();
// (HANG: how much longer than its own life it hangs about as haze, spreading, s)
const SEQ = new Uint8Array(CAP), FLIP = new Uint8Array(CAP), SHED = new Uint8Array(CAP), LIT = new Uint8Array(CAP);
// the puffs by where they are: a table of 28 m squares, each the head of a chain
const HEAD = new Int16Array(4096), NEXT = new Int16Array(CAP);
const o = { frame: 0, seq: 0, flip: 0, lz: 0, sunTurn: 0, sun: 1, sky: 1, vis: 0, soft: 0, heat: 0, glow: 0, wl: 0, seed: 0, turn: 0 };

const hook = env.hook, windTo = new V3();   // (windTo: the wind, m/s)
let ids = 0, tick = 0, cursor = 0, blowX = 0, blowZ = 0, clock = 0;
const was = new V3(), farther = (a, b) => KEY[b._i] - KEY[a._i];
const fwd = new V3(), right = new V3(), up = new V3();
// wisps waiting to come off a billow: a small ring of places
const shed = new Float32Array(64 * 5); let shedN = 0;

/** One puff into the queue. d: the way it is flung, reach: how far before it stops (m), v: the velocity it starts with (the ship's). */
function puff(seq, x, y, z, dx, dy, dz, reach, size, life) {
  const s = ps.q.reserve(); if (!s) return;
  s.k = 1; s.p.set(x, y, z); s.d = s.age0 = undefined;
  s.dx = dx; s.dy = dy; s.dz = dz; s.reach = reach; s.size = size; s.life = life; s.seq = seq;
  s.vx = s.vy = s.vz = 0; s.drag = 7; s.sz0 = .2; s.sw = 3.4; s.grow = .35; s.in = .04; s.pace = 5; s.f0 = 0; s.s0 = 1.8; s.s1 = 9; s.soft0 = 0; s.vis = 1; s.heat = 0; s.rise = .45; s.shed = 0; s.hang = 0;
  return s;
}

function born(s, pos, p) {
  if (!s) { pos.set(0, -500, 0); if (p._i === undefined) p._i = ids++; T[p._i] = LIFE[p._i] = 1; return; }
  pos.copyFrom(s.p);
  if (p._i === undefined) p._i = ids++;
  if (!s.k) { s.hang = 0; plain(s); }
  const i = p._i;
  T[i] = s.age0 ? s.age0 : 0; LIFE[i] = s.life + s.hang; HANG[i] = s.hang; SZ[i] = s.size; SZ0[i] = s.sz0; SW[i] = s.sw; GROW[i] = s.grow; IN[i] = s.in; PACE[i] = s.pace * span(.8, 1.25); F0[i] = s.f0;
  S0[i] = s.s0; S1[i] = s.s1; SOFT0[i] = s.soft0; VIS[i] = s.vis; HEAT[i] = s.heat; DRAG[i] = s.drag; RISE[i] = s.rise * span(.4, 1.7);
  const v = s.reach * s.drag; JX[i] = s.dx * v; JY[i] = s.dy * v; JZ[i] = s.dz * v;
  AX[i] = WX[i] = s.vx; AY[i] = WY[i] = s.vy; AZ[i] = WZ[i] = s.vz;
  SEQ[i] = s.seq; 
  // the billows on the sheet are blown towards the right of the picture: mirrored when this one goes left on screen
  const side = JX[i] * right.x + JZ[i] * right.z; FLIP[i] = (Math.abs(side) > v * .15 ? side < 0 : R() < .5) ? 1 : 0;
  SHED[i] = s.shed; SEED[i] = R(); TURN[i] = pm(s.seq === BANK ? .1 : .75);
  if (s.seq < BANK) p.scale.set(span(.95, 1.35), span(.85, 1.08)); else p.scale.set(span(.95, 1.2), span(.9, 1.2)); SPIN[i] = pm(s.seq === BANK ? .008 : .03);
  GROUND[i] = FOOT[i] = 0; SUN[i] = SKY[i] = SUN1[i] = SKY1[i] = 1; LIT[i] = 0; MASS[i] = NOW[i] = SOFT[i] = 0;
  p.size = 0; p.color.set(0, 0, 0, 0); s.k = 0;
}

/** A puff asked for the old way, burst(smoke, ...): a small billow if it is solid (a swivel, a volley of pistols), a soft
 *  thread of haze if it is faint (a battered ship's deck). */
function plain(s) {
  const a = s.a ?? 1, d = s.d, faint = a < .5, sp = d ? Math.hypot(d.x, d.y, d.z) : 0, m = sp || 1;
  s.dx = d ? d.x / m : 0; s.dy = d ? d.y / m : 0; s.dz = d ? d.z / m : 0; s.drag = faint ? 1.2 : 2.5; s.reach = sp / s.drag;
  s.vx = s.vy = s.vz = 0; s.age0 = 0; s.heat = 0; s.shed = 0; s.f0 = faint ? 7 : 1;
  if (faint) { s.seq = R() < .25 ? WISP : R() < .5 ? 0 : 1; s.size = span(8, 11); s.sz0 = .35; s.sw = 1; s.grow = 1.1; s.in = .8; s.pace = 7; s.s0 = 0; s.s1 = 9; s.soft0 = .65; s.vis = Math.min(.95, .55 + a * 2); s.life = span(10, 16); s.rise = 1.4; }
  else { s.seq = R() < .5 ? 0 : 1; s.size = span(3.2, 5); s.sz0 = .3; s.sw = 2; s.grow = .8; s.in = .08; s.pace = 4; s.s0 = 2; s.s1 = 8; s.soft0 = 0; s.vis = a; s.life = span(7, 11); s.rise = .5; }
}

let nth = 0;
/** A gun fires: m its muzzle, d the line of fire (unit), lb its shot, vel the ship's velocity, guns in her whole battery. */
function gunPuffs(m, d, lb, vel, guns) {
  const k = Math.pow(lb / 6, .24) * span(.75, .98), spray = Q.cur.spray, great = guns > 32, few = guns < 18, c = scene.activeCamera?.globalPosition;
  const far = c ? (c.x - m.x) ** 2 + (c.z - m.z) ** 2 > 360000 : false, lean = !(spray > .5) || far;
  const throwOut = (seq, at, reach, size, life, jit) => {
    const s = puff(seq, m.x + d.x * at, m.y + d.y * at, m.z + d.z * at, d.x + pm(jit), d.y + pm(jit * .5) + .03, d.z + pm(jit), reach * k, size * k, life); if (!s) return;
    s.vx = vel.x; s.vy = 0; s.vz = vel.z; s.f0 = R() * 2; return s; };
  const take = R() < .5 ? 0 : 1; let s; nth++;
  // the rolling head
  if (s = throwOut(take, .8, span(6, 8), span(7.6, 9.4), span(18, 27), .07)) { s.shed = R() < .9 * spray ? 2 : spray > .5 ? 1 : 0; s.heat = .5; s.rise = .55; s.hang = HAZE; }
  // behind it, the body of the jet
  if (s = throwOut(1 - take, .6, span(3.4, 4.8), span(6, 7.6), span(8, 11), .08)) { s.heat = .9; s.sw = 3; s.s0 = 1.8; s.s1 = 8; }
  if (!lean && (!great || nth % 2) && (s = throwOut(take, .4, span(1.7, 2.6), span(4.6, 5.8), span(5, 8), .1))) { s.heat = 1; s.sw = 2.6; s.s0 = 1.5; s.s1 = 6; }
  // the tuft at the port
  if (!lean && (s = throwOut(1 - take, .25, span(.5, 1.1), span(3, 4), span(3, 5), .12))) { s.heat = 1; s.sz0 = .25; s.sw = 2.2; s.grow = .5; s.pace = 3.5; s.s0 = 1.4; s.s1 = 4; }
  // the bank they all sink into
  if ((few || nth % (great ? 3 : 2) === 0) && (s = throwOut(BANK, 3 * k, span(1.5, 3), span(10, 12.5), span(18, 27), .3))) {
    s.p.y = Math.max(2.5, m.y - .5); s.in = 2.6; s.sz0 = .55; s.sw = .7; s.drag = 2; s.grow = .4; s.pace = 7; s.s0 = 2; s.s1 = 9; s.vis = .8; s.rise = .2; s.hang = HAZE; s.shed = R() < .6 * spray ? 1 : 0; }
}

/** A powder explosion on deck: no fire, a tall soft billow that climbs off her and leans away on the wind. */
function blastPuffs(m, side, vel) {
  const n = Q.cur.spray > .5 ? 11 : 8;
  for (let i = 0; i < n; i++) { const u = i / (n - 1);
    const s = puff(i & 1, m.x + pm(1.2), m.y + pm(.4), m.z + pm(1.2), side.x * .45 + pm(.5), 1 + pm(.2), side.z * .45 + pm(.5), 1 + 8 * u, span(5, 6.5) + 3 * u, span(4, 6) + 11 * u); if (!s) return;
    s.vx = vel.x * .8; s.vz = vel.z * .8;
    s.drag = 3.2; s.sw = 2.2; s.sz0 = .22; s.grow = .4; s.s0 = .8 + u; s.s1 = 5 + 6 * u; s.f0 = R() * 4; s.rise = .9; s.shed = u > .5 && R() < .8 ? 1 : 0; s.in = .06; s.heat = 0; }
}

/** The wisps that came off this frame's billows (outside the update: the queue is being read during it). */
function peel() {
  scene.activeCamera?.getDirectionToRef(V3.Right(), right);
  for (let n = 0; n < shedN; n++) { const j = n * 5, z = shed[j + 3];
    const s = puff(WISP, shed[j], shed[j + 1], shed[j + 2], 0, 0, 0, 0, z, span(10, 16)); if (!s) break;
    s.vx = AX[shed[j + 4]]; s.vy = AY[shed[j + 4]]; s.vz = AZ[shed[j + 4]];
    s.sz0 = .75; s.sw = .35; s.grow = .5; s.in = 1.6; s.pace = 8; s.f0 = 1; s.s0 = 0; s.s1 = 12; s.soft0 = .35; s.vis = .85; s.rise = .75; s.hang = HAZE; }
  shedN = 0;
}

function step(parts) {
  let n = parts.length; if (!n) return;
  const cam = scene.activeCamera; if (!cam) return;
  const dt = Math.min(.1, engine.getDeltaTime() / 1000), cp = cam.globalPosition; tick++; clock = (clock + dt) % 36000;
  cam.getDirectionToRef(V3.Right(), right); cam.getDirectionToRef(V3.Up(), up); cam.getDirectionToRef(V3.Forward(), fwd);
  env.wind(1, windTo); const wx = windTo.x, wz = windTo.z, wind = Math.hypot(wx, wz), ax = wx / (wind || 1), az = wz / (wind || 1), ground = env.ground, sunDir = env.sun; blowX += wx * .6 * dt; blowZ += wz * .6 * dt;
  const take = 1 - Math.exp(-dt * 1.1), settle = 1 - Math.exp(-dt * 3), eddy = .55 + .06 * wind;
  // a crowded sky: the older smoke goes a little sooner, so there is always room for the next gun
  const crowd = 1 + 4 * Math.max(0, n / CAP - .6);
  // 1. age and move
  let live = 0;
  for (let q = 0; q < n; q++) { const p = parts[q], i = p._i, a0 = T[i] / LIFE[i]; let t = T[i] += dt * (a0 > .35 ? crowd : 1);
    if (t >= LIFE[i]) continue;
    const P = p.position, x = P.x, y = P.y, z = P.z;
    if (((i + tick) & 3) === 0 || t <= dt) {   // the air here: every fourth frame is often enough
      // (ashore: the ground under it, and where its foot is seen against the ground toward the camera)
      if (ground) { const dx = cp.x - x, dz = cp.z - z, r = NOW[i] * .5 / (Math.hypot(dx, dz) || 1); GROUND[i] = Math.max(0, ground(x, z)); FOOT[i] = Math.max(0, Math.min(GROUND[i], ground(x + dx * r, z + dz * r))); }
      const h = Math.max(0, y - GROUND[i]), sh = .36 + .62 * h / (h + 9), low = h / (h + 5);
      const u = x - blowX, w = z - blowZ, a = u * .33 + clock * .35, b = w * .33 - clock * .3, e = y * .37 + clock * .25, A = u * .13, C = w * .13 + clock * .1, E = y * .15;
      // two sizes of roll, 20 m and 50 m across, neither of which gathers or thins the smoke (they are free of divergence)
      WX[i] = wx * sh + eddy * (.85 * (sn(b) + cs(e)) + .8 * (sn(C) + cs(E)));
      WY[i] = (RISE[i] + eddy * (.6 * (sn(a) + cs(b)) + .35 * (sn(A) + cs(C)))) * low;
      WZ[i] = wz * sh + eddy * (.85 * (sn(e) + cs(a)) + .8 * (sn(E) + cs(A))); }
    AX[i] += (WX[i] - AX[i]) * take; AY[i] += (WY[i] - AY[i]) * take; AZ[i] += (WZ[i] - AZ[i]) * take;
    P.x = x + AX[i] * dt; P.y = y + AY[i] * dt; P.z = z + AZ[i] * dt;
    if (t * DRAG[i] < 9) { const k = Math.exp(-DRAG[i] * dt), g = (1 - k) / DRAG[i];   // the jet, until its drag has spent it
      P.x += JX[i] * g; P.y += JY[i] * g; P.z += JZ[i] * g; JX[i] *= k; JY[i] *= k; JZ[i] *= k; }
    const sw = t * SW[i], size = SZ[i] * (sw < 7 ? 1 - (1 - SZ0[i]) * Math.exp(-sw) : 1) * (1 + GROW[i] * (1 - Math.exp(-t / 9))) * (1 + .75 * SOFT[i]) * (HANG[i] ? 1 + .6 * ease((t - 8) / 16) : 1); NOW[i] = size;   // (as it turns to haze it spreads, and thins)
    const floor = size * (SEQ[i] === BANK ? .2 : .27) + .3 + GROUND[i]; if (P.y < floor) P.y += (floor - P.y) * Math.min(1, dt * 2);
    TURN[i] += SPIN[i] * dt;
    PX[i] = P.x; PY[i] = P.y; PZ[i] = P.z; KEY[i] = (P.x - cp.x) * fwd.x + (P.y - cp.y) * fwd.y + (P.z - cp.z) * fwd.z;
    const own = (LIFE[i] - HANG[i]) * .3, vis = VIS[i] * ease(t / IN[i]) * (1 - ease((t - own) / (LIFE[i] - own))), soft = SOFT0[i] + (1 - SOFT0[i]) * ease((t - S0[i]) / (S1[i] - S0[i]));
    LEFT[i] = vis; SOFT[i] = soft; MASS[i] = vis * (1 - .7 * soft) * (SEQ[i] === WISP ? .4 : 1);
    if (SHED[i] && t > S0[i] + (SHED[i] > 1 ? .4 : 2.6) && shedN < 64) { SHED[i]--; const j = shedN++ * 5;
      shed[j] = P.x + ax * size * .15; shed[j + 1] = P.y + size * .14; shed[j + 2] = P.z + az * size * .15; shed[j + 3] = size * span(1, 1.3); shed[j + 4] = i; }
    // keep the living in order at the front (the dead go to the back, and are handed back below)
    if (live !== q) { parts[q] = parts[live]; parts[live] = p; } live++; }
  while (n > live) ps.recycleParticle(parts[--n]);
  // 2. back to front. The list barely changes from frame to frame, so putting each in its place is cheap
  // (after a sharp turn of the camera it does not hold: then sort it outright)
  if (fwd.x * was.x + fwd.y * was.y + fwd.z * was.z < .98) parts.sort(farther); was.copyFrom(fwd);
  for (let q = 1; q < n; q++) { const p = parts[q], key = KEY[p._i]; let r = q - 1; if (KEY[parts[r]._i] >= key) continue;
    do { parts[r + 1] = parts[r]; r--; } while (r >= 0 && KEY[parts[r]._i] < key); parts[r + 1] = p; }
  // 3. light within the cloud
  light(parts, n);
  // 4. what the shader needs
  const roll = Math.atan2(-V3.Dot(sunDir, right), V3.Dot(sunDir, up)) / (2 * Math.PI), glowing = hook.active(), glow = hook.glow;
  o.sunTurn = roll - Math.floor(roll);
  for (let q = 0; q < n; q++) { const p = parts[q], i = p._i, t = T[i], size = NOW[i], dx = cp.x - PX[i], dy = cp.y - PY[i], dz = cp.z - PZ[i], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-3;
    SUN[i] += (SUN1[i] - SUN[i]) * settle; SKY[i] += (SKY1[i] - SKY[i]) * settle;
    // a puff right around the camera wears away, so you can see out of your own smoke (and it does not fill the screen for nothing)
    const vis = LEFT[i] * ease((d / size - .2) / 1.1);
    if (vis < .04 || KEY[i] < -size) { p.size = 0; p.color.a = 0; continue; }
    p.size = size;
    o.frame = F0[i] + (15 - F0[i]) * (1 - Math.exp(-t / PACE[i])); o.seq = SEQ[i]; o.flip = FLIP[i]; o.lz = (sunDir.x * dx + sunDir.y * dy + sunDir.z * dz) / d;
    o.sun = SUN[i]; o.sky = SKY[i]; o.vis = vis; o.soft = SOFT[i]; o.heat = HEAT[i] ? HEAT[i] * c01(1 - t / .13) : 0; o.glow = glowing ? glow(p.position) : 0;
    o.wl = c01(.5 - (PY[i] - FOOT[i] - .3) / size); o.seed = SEED[i]; o.turn = TURN[i];
    writePuff(p, o); }
}

/** How much sun and sky is left at each puff once the others have taken theirs: a slice of the puffs a frame, new ones first. */
function light(parts, n) {
  HEAD.fill(-1);
  for (let q = 0; q < n; q++) { const i = parts[q]._i; if (MASS[i] < .02) continue; const c = slot(PX[i], PZ[i]); NEXT[i] = HEAD[c]; HEAD[c] = i; }
  let left = PAIRS + PAIRS_PER * n;
  for (let q = 0; q < n && left > 0; q++) { const i = parts[q]._i; if (LIT[i]) continue; left -= shade(i); LIT[i] = 1; SUN[i] = SUN1[i]; SKY[i] = SKY1[i]; }
  for (let c = 0; c < n && left > 0; c++) { if (++cursor >= n) cursor = 0; left -= shade(parts[cursor]._i); }
}
function shade(i) {
  const x = PX[i], y = PY[i], z = PZ[i], own = NOW[i] * .28, sunDir = env.sun, sx = sunDir.x, sy = sunDir.y, sz = sunDir.z; let sun = 0, sky = 0, pairs = 1;
  for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let j = HEAD[slot(x + a * CELL, z + b * CELL)]; j >= 0; j = NEXT[j]) { pairs++; if (j === i) continue;
    const dx = PX[j] - x, dy = PY[j] - y, dz = PZ[j] - z, r = NOW[j] * .45 + own, r2 = r * r, d2 = dx * dx + dy * dy + dz * dz, on = dx * sx + dy * sy + dz * sz;
    if (on > 0) { const off = d2 - on * on; if (off < r2) sun += MASS[j] * (1 - off / r2) * Math.min(1, on / (r * .6)); }
    if (dy > 0) { const off = d2 - dy * dy; if (off < r2) sky += MASS[j] * (1 - off / r2) * Math.min(1, dy / (r * .6)); } }
  const seep = .24 + .4 * SOFT[i]; SUN1[i] = seep + (1 - seep) * Math.exp(-sun * .55); SKY1[i] = .45 + .55 * Math.exp(-sky * .5);   // (light seeps right through smoke that has loosened)
  return pairs;
}

litSmoke(ps, {}, scene, env.light, env.glow);
ps.startPositionFunction = (wm, pos, p) => born(ps.q.take(), pos, p);
ps.startDirectionFunction = (wm, dir) => { dir.set(0, 0, 0); };
ps.updateFunction = step;
const reset = ps.reset; ps.reset = function () { reset.call(this); ids = shedN = 0; };   // (its particles are thrown away: the numbers start again)
scene.onAfterParticlesRenderingObservable.add(peel);
return { gunPuffs, blastPuffs };
}
