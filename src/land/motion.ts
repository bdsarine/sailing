// @ts-nocheck
// How a figure gets about: from where he is drawn to where the simulation has him, as a man with weight would.
// The simulation is quick and square (a man is at once at his pace, at once at rest, and turns like a weathercock); this is
// what the eye sees of it. It never tells the simulation anything, and a figure is seldom a metre from his man.
//  - Off the mark: he leans, drives off the back foot and gathers way over a few short steps (startL, startR).
//  - At his pace he trails his man a little, leans into what he does (forward as he gathers way, back as he loses it, inward
//    round a bend) and looks where he is going before his hips come round.
//  - To a halt: two or three braking steps and a settling (stopL, stopR). Doubling back, he plants his feet, throws his
//    shoulders round and goes again.
//  - On the spot he turns by stepping round (turnL, turnR); a small turn is only his head and shoulders.
// Starts, stops and turns are played by distance, not by the clock: each clip knows how far it has carried the performer at
// every moment, and is shown at the moment that matches the ground the figure has covered. So the feet stay where they land.
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const G = 9.8, FPS = 30;

/** A clip's travel as a rising curve: metres (or radians) covered by each frame. */
function curve(k) { if (!k) return null; if (k.curve) return k.curve;
  const src = k.yaw ? k.yaw.map(Math.abs) : (k.root || []).map(r => r[0]); if (!src.length) return null;
  const c = new Float32Array(src.length); for (let i = 0, m = 0; i < c.length; i++) c[i] = m = Math.max(m, src[i]); return k.curve = c; }
const at = (c, t) => { const f = clamp(t * FPS, 0, c.length - 1), i = Math.floor(f), j = Math.min(i + 1, c.length - 1); return c[i] + (c[j] - c[i]) * (f - i); };
/** When a curve has reached d, looking on from time t0. */
function when(c, d, t0 = 0) { let i = Math.max(0, Math.floor(t0 * FPS)); while (i < c.length - 1 && c[i + 1] < d) i++;
  if (i >= c.length - 1) return (c.length - 1) / FPS; const s = c[i + 1] - c[i]; return Math.max(t0, (i + (s > 1e-6 ? clamp((d - c[i]) / s, 0, 1) : 0)) / FPS); }

export function newBody(m) { return { mode: 'stand', px: m.x, pz: m.z, yaw: m.yaw, v: 0, w: 0, t: 0, d0: 0, clip: '', hx: 0, hz: 1, sx: m.x, sz: m.z, svx: 0, svz: 0,
  y0: 0, k: 1, rate: 1, acc: 0, lean: 0, bank: 0, twist: 0, bend: 0, back: false, side: m.i & 1 }; }
/** Put him down exactly where the simulation has him (in a boat, on a ladder, on deck). */
export function pinBody(b, m) { b.mode = 'stand'; b.px = b.sx = m.x; b.pz = b.sz = m.z; b.yaw = m.yaw; b.v = b.w = b.acc = b.svx = b.svz = 0; ease(b, 0, 0, 0, 0, .1); }
const ease = (b, lean, bank, twist, bend, dt) => { const s = 1 - Math.exp(-dt * 7), q = 1 - Math.exp(-dt * 9);
  b.lean += (lean - b.lean) * s; b.bank += (bank - b.bank) * s; b.twist += (twist - b.twist) * q; b.bend += (bend - b.bend) * s; };

/** One step on the ground. A: his animator (anim.ts), clips and GT: what he can do. top: his best pace. moving: his squad is on the march.
 *  foe: he is facing a man. glance: he looks this far round as he stands. rest(): shows him standing (guard, work, idle: the caller knows which). Leaves b.px, b.pz, b.yaw, b.v and his lean. */
export function stepBody(b, m, A, clips, GT, { top, moving, foe, wade, glance = 0 }, dt, rest) {
  if (dt <= 0) { rest(); return; }
  // his man's own way over the ground, a little smoothed
  const q = 1 - Math.exp(-dt * 12); b.svx += ((m.x - b.sx) / dt - b.svx) * q; b.svz += ((m.z - b.sz) / dt - b.svz) * q; b.sx = m.x; b.sz = m.z;
  const ex = m.x - b.px, ez = m.z - b.pz, e = Math.hypot(ex, ez), sv = Math.hypot(b.svx, b.svz), dir = e > .02 ? Math.atan2(ex, ez) : b.yaw;
  // coming to his place his man eases up in proportion to what is left (squad.ts: 1.7 a second), so where he will stand is known
  const halting = !moving && (b.mode === 'stop' || m.v < .93 * Math.max(b.v, 1)) || m.v < .5, rx = halting ? m.x + b.svx / 1.7 : m.x, rz = halting ? m.z + b.svz / 1.7 : m.z, ahead = Math.hypot(rx - b.px, rz - b.pz);
  if (e > 5) { b.px = m.x; b.pz = m.z; b.mode = 'stand'; b.v = 0; }   // (put somewhere else altogether)
  const v0 = b.v, yaw0 = b.yaw, S = A.s; let look = m.yaw;
  const go = (d, h) => { b.px += Math.sin(h) * d; b.pz += Math.cos(h) * d; };
  const turnTo = (want, rate) => { const dy = wrap(want - b.yaw), s = clamp(dy * (1 - Math.exp(-dt * 11)), -rate * dt, rate * dt); b.yaw = wrap(b.yaw + s); };
  const start = t => { b.mode = 'start'; b.side ^= 1; const dy = wrap(dir - b.yaw); if (Math.abs(dy) > .6) b.side = dy > 0 ? 1 : 0;   // off the outside foot
    b.clip = GT.own(b.side ? 'startL' : 'startR'); b.t = t; };

  if (b.mode === 'stand') { b.v = 0;
    if (e > .45 || m.v > .75) { const quick = Math.max(m.v, sv) > 1.9 && !foe && !wade && clips.startL; if (quick) start(.1); else { b.mode = 'go'; b.v = .3; } } }

  if (b.mode === 'start') { const k = clips[b.clip], c = curve(k), rate = clamp(1.2 + (e - .5) * .45, 1.1, 1.75), t1 = Math.min(k.len, b.t + dt * rate), ds = (at(c, t1) - at(c, b.t)) * S;
    b.v += (ds / dt - b.v) * Math.min(1, dt * 20); b.t = t1; look = dir;
    const st = Math.min(ds, e); if (e > .02) go(st, dir); turnTo(dir, 9); A.drive(b.clip, b.t, .13);
    if (b.t >= k.len - 1e-3 || b.v > m.v * 1.02 + .1 && b.t > .5) { const g = (k.run && b.v > 4 ? k.run : k.jog) || [0]; A.phase = (g[0] - (at(c, k.len) - at(c, b.t)) / 2.55 + 3) % 1; b.mode = 'go'; b.v = Math.max(b.v, at(c, b.t) > 0 ? 1 : 0); }
    if (halting && m.v < .4 && e < .5) b.mode = 'go';
  } else if (b.mode === 'plant') {   // doubling back: the old way on, braking hard, the shoulders already round
    b.v = Math.max(0, b.v - 17 * dt); go(b.v * dt, b.hy); look = dir; const c = curve(clips[b.clip]);
    b.t = when(c, at(c, 9) - (b.v * b.v / 34 + .05) / S, b.t); A.drive(b.clip, b.t, .1); if (b.v < 1.9) turnTo(dir, 7);
    if (b.v < .7) { start(.3); b.bend = -.3; }
  } else if (b.mode === 'stop') {   // the clip has the pacing: he comes up to his place as the performer did to his
    const k = clips[b.clip], c = curve(k), full = at(c, 9) * S; b.rate += (1 - b.rate) * (1 - Math.exp(-dt * 3)); const t1 = Math.min(k.len, b.t + dt * b.rate), left = full - at(c, b.t) * S;
    const ds = (at(c, t1) - at(c, b.t)) * S * (left > .05 ? clamp(ahead / left, .75, 1.35) : 1); b.t = t1; b.v = ds / dt;
    const h = ahead > .02 ? Math.atan2(rx - b.px, rz - b.pz) : b.yaw; if (Math.abs(wrap(h - b.yaw)) < 1.6) go(Math.min(ds, ahead), h);
    A.drive(b.clip, b.t, .14); if (ahead > .5) turnTo(h, 4); look = m.yaw;
    if (!halting && m.v > 1.2 && e > .5) { A.phase = b.side ? .25 : .75; b.mode = 'go'; }
    else if (b.t >= k.len - .3) { b.mode = 'stand'; b.v = 0; }
  } else if (b.mode === 'go') {
    const lag = halting ? 0 : Math.min(.62, .17 * m.v);
    let aim = clamp(m.v + (e - lag) * 2.4, 0, top * (e > 1.4 ? 1.2 : 1.14)); if (halting) aim = Math.min(Math.sqrt(2 * 5 * ahead) + .02, Math.max(aim, .7));
    // a man falling back keeps his face to his foe
    b.back = !!foe && b.v > .05 && Math.abs(wrap(dir - m.yaw)) > 1.9;
    const off = Math.abs(wrap(dir - b.yaw));
    if (!b.back && !foe && off > 2 && b.v > 1.9 && clips.stopL) { b.mode = 'plant'; b.hy = b.yaw; b.clip = GT.own(A.phase > .5 ? 'stopL' : 'stopR'); b.t = 0; }
    else {
      b.v += clamp(aim - b.v, -11 * dt, (b.v < 2 ? 8 : 6) * dt); const near = halting && ahead > .02, st = Math.min(near ? ahead : e, b.v * dt); if (e > .01) go(st, near ? Math.atan2(rx - b.px, rz - b.pz) : dir);
      const shown = st / dt; if (!foe && b.v > .6 && (e > .9 || m.v > .9 || b.v > 1.6)) turnTo(dir, off > 1.2 ? 9 : 7); else turnTo(m.yaw, b.v > .5 ? 6 : 4);
      look = foe ? m.yaw : sv > .8 ? Math.atan2(b.svx, b.svz) : dir;
      A.move(b.back ? Math.min(shown, GT.back.v * 1.3) : shown, b.back);
      // near his place at a run: the braking steps, taken up at the moment that has as far still to go
      const c = halting && b.v > 2 && !foe && !wade && curve(clips[GT.own('stopL')]), full = c ? at(c, 9) * S : 0;
      if (c && ahead > .5 && ahead < full * .95) { const c0 = clips[GT.own('stopL')].jog?.[0] ?? .7, t = when(c, (full - ahead) / S), ph = (A.phase - c0 - at(c, t) / 2.4 + 9) % 1; b.side = ph < .25 || ph > .75 ? 1 : 0;
        const pace = (at(c, t + .1) - at(c, t)) * S / .1; if (b.v < pace * 1.75) { b.clip = GT.own(b.side ? 'stopL' : 'stopR'); b.t = t; b.rate = clamp(b.v / Math.max(.5, pace), .75, 1.75); b.mode = 'stop'; } }
      if (b.mode === 'go' && e < .06 && m.v < .3) { b.mode = 'stand'; b.v = 0; }
    }
  }
  if (b.mode === 'stand' || b.mode === 'turn') { const dy = wrap(m.yaw - b.yaw);
    if (b.mode === 'stand' && Math.abs(dy) > .85 && !foe && clips.turnL?.yaw) { b.mode = 'turn'; b.clip = GT.own(dy > 0 ? 'turnR' : 'turnL'); b.t = 0; b.y0 = b.yaw;   // (his right is the way yaw grows)
      const full = at(curve(clips[b.clip]), 9); b.k = clamp(Math.abs(dy) / full, .85, 1.25) * Math.sign(dy); }
    if (b.mode === 'turn') { const k = clips[b.clip]; b.t += dt * 1.35; b.yaw = wrap(b.y0 + b.k * at(curve(k), b.t)); A.drive(b.clip, b.t, .15); if (b.t >= k.len) b.mode = 'stand'; if (m.v > .75 || e > .4) { b.mode = 'stand'; } }
    else { if (foe) turnTo(m.yaw, 5); rest(); } }

  if (b.mode === 'stand' && !foe) look += glance;
  // his weight: what he gathers or loses in pace, and the bend he runs
  const w = wrap(b.yaw - yaw0) / dt, kk = 1 - Math.exp(-dt * 8); b.w += (w - b.w) * kk; b.acc += ((b.v - v0) / dt - b.acc) * kk;
  const run = b.mode === 'go' ? 1 : .25;
  ease(b, run * clamp(b.acc / G * .1, -.04, .03), clamp(b.v * b.w / G * .5, -.15, .15), clamp(wrap(look - b.yaw), -.95, .95) * (foe ? .35 : b.mode === 'turn' ? .5 : .8), run * clamp(b.acc / G * .3, -.14, .07) + (wade ? .16 : 0), dt);
}
/** Nothing of his own to do about his balance (a stroke, a fall): the leans die away. */
export function calmBody(b, dt) { b.v = 0; ease(b, 0, 0, 0, 0, dt); }

/** Set his feet to the slope he is on, and the rest of him: uphill he leans into it and shortens his step, downhill he sits back and takes it
 *  shorter still. S keeps the slope from frame to frame (his body, or a townsman himself). base: his stride for his size; at(x, z, m): the
 *  ground; feel: 1 to look for it ahead of him, -1 behind (turn about, frame by frame: smoothed, that is the slope across him).
 *  Leaves the ground and his stride in his pose, and returns how far he leans. */
export function footing(S, A, base, x, y, z, yaw, pitch, v, dt, alive, feel, at, m) {
  const o = A.out, sn = Math.sin(yaw), cs = Math.cos(yaw), e = .42 * feel; let gz = (at(x + sn * e, z + cs * e, m) - y) / e, gx = (at(x + cs * e, z - sn * e, m) - y) / e;
  if (!(Math.abs(gz) <= .95)) gz = 0; if (!(Math.abs(gx) <= .95)) gx = 0;    // the edge of the quay, a step: not a slope
  const k = S.gz == null ? 1 : 1 - Math.exp(-dt * 9), g = S.gz = (S.gz || 0) + (gz - (S.gz || 0)) * k; S.gx = (S.gx || 0) + (gx - (S.gx || 0)) * k;
  if (alive) { const go = Math.min(1, v / 2); pitch += g * (g > 0 ? .1 + .16 * go : .06 + .12 * go); o.bend += g * (g > 0 ? .3 * go : .1); }
  // his own way of going: his stride, his stoop, his shoulders swinging with his steps
  const M = S.manner; if (M && alive) { const go = Math.min(1, v / 1.2), ph = (A.phase + M.late) * 6.2832; o.twist += M.twist * Math.sin(ph) * go; o.side += M.side * Math.cos(ph) * go; o.bend += M.bend; }
  o.q = alive ? Math.max(.66, (1 - (g > 0 ? .55 : .7) * Math.abs(g)) * (M ? M.q : 1)) : 1; A.s = base * o.q;
  o.gz = g + pitch; o.gx = S.gx + (o.roll || 0);     // his feet stay on the ground however the rest of him leans
  return pitch;
}
