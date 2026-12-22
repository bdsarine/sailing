// The ship's hands' own moves, worked out rather than recorded: where a man's hips, feet and hands are at each moment, and the
// limbs bent to reach (two-bone IK on the rig of men.glb). Metres, in his own frame: x to his LEFT, y up, z the way he faces.
import { quat, vec3 } from './vec.mjs';
const FPS = 30, TAU = Math.PI * 2;
const v = (x, y, z) => vec3.fromValues(x, y, z), sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, mix = (a, b, u) => a + (b - a) * u;
const eul = (p, y = 0, r = 0) => { const q = quat.create(); quat.rotateY(q, q, y); quat.rotateX(q, q, p); quat.rotateZ(q, q, r); return q; };   // pitch + bows him forward, yaw + turns him to his left, roll + tips him to his right... (in that order)
/** The turn that takes the frame (along d0, hinge h0) onto (d1, h1). */
function frame(d0, h0, d1, h1) { const m = (d, h) => { const c = vec3.cross(vec3.create(), d, h); return [...d, ...h, ...c]; }, A = m(d0, h0), B = m(d1, h1), R = new Float32Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) s += B[k * 3 + i] * A[k * 3 + j]; R[j * 3 + i] = s; }
  return quat.normalize(quat.create(), quat.fromMat3(quat.create(), R)); }

/** A level line square to d. */
const across = d => vec3.normalize([], vec3.cross([], [0, 1, 0], d));
/** rig: joint name -> { parent, pos (world, bind), rot (world, bind) }, in order parents first. */
export function poser(rig) {
  const names = Object.keys(rig), LIMB = {};
  for (const S of ['L', 'R']) for (const [k, a, b, c, flex] of [['arm', 'UpperArm.', 'LowerArm.', 'Hand.', v(0, 0, 1)], ['leg', 'UpperLeg.', 'LowerLeg.', 'Foot.', v(0, 0, -1)]]) {
    const A = rig[a + S].pos, B = rig[b + S].pos, C = rig[c + S].pos, d0 = vec3.normalize(vec3.create(), vec3.sub(vec3.create(), B, A)), e0 = vec3.normalize(vec3.create(), vec3.sub(vec3.create(), C, B));
    const h = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), d0, flex)); const ortho = d => { const q = vec3.clone(h); vec3.scaleAndAdd(q, q, d, -vec3.dot(h, d)); return vec3.normalize(q, q); };
    LIMB[k + S] = { a: a + S, b: b + S, c: c + S, l1: vec3.distance(A, B), l2: vec3.distance(B, C), d0, e0, h1: ortho(d0), h2: ortho(e0) }; }
  /** One moment: P = { hip:[x,y,z], hipRot:[p,y,r], bend:[p,y,r] (spread over the back), head:[p,y,r], footL/R:[x,z,yaw,lift,heel], handL/R:[x,y,z], poleL/R, twistL/R } -> local rotations, hips' place. */
  return function pose(P) {
    const W = {}, D = {};   // world place, and turn from the bind pose
    const put = (n, extra) => { const j = rig[n], p = j.parent; D[n] = p ? quat.clone(D[p]) : quat.create(); if (extra) quat.multiply(D[n], D[n], extra);
      if (!p) W[n] = vec3.clone(j.pos); else { const o = vec3.sub(vec3.create(), j.pos, rig[p].pos); vec3.transformQuat(o, o, D[p]); W[n] = vec3.add(o, o, W[p]); } };
    put('Root'); put('Hips', eul(...P.hipRot)); W.Hips = vec3.add(vec3.create(), rig.Hips.pos, v(...P.hip));
    const b = P.bend; put('Abdomen', eul(b[0] * .3, b[1] * .3, b[2] * .3)); put('Torso', eul(b[0] * .35, b[1] * .35, b[2] * .35)); put('Chest', eul(b[0] * .35, b[1] * .35, b[2] * .35));
    const h = P.head; put('Neck', eul(h[0] * .4, h[1] * .4, h[2] * .4)); put('Head', eul(h[0] * .6, h[1] * .6, h[2] * .6));
    const reach = (key, goal, pole, twist = 0, end = null) => { const L = LIMB[key], S = W[L.a], to = vec3.sub(vec3.create(), goal, S), full = (L.l1 + L.l2) * .995; let r = vec3.length(to);
      if (r > full) { P.short = Math.max(P.short || 0, r - full); vec3.scale(to, to, full / r); r = full; } if (r < Math.abs(L.l1 - L.l2) + .02) r = Math.abs(L.l1 - L.l2) + .02;
      const dir = vec3.normalize(vec3.create(), to), q = vec3.clone(pole); vec3.scaleAndAdd(q, q, dir, -vec3.dot(q, dir)); vec3.normalize(q, q);
      const ca = (L.l1 * L.l1 + r * r - L.l2 * L.l2) / (2 * L.l1 * r), sa = Math.sqrt(Math.max(0, 1 - ca * ca)), d1 = vec3.create(); vec3.scaleAndAdd(d1, d1, dir, ca); vec3.scaleAndAdd(d1, d1, q, sa);
      const el = vec3.scaleAndAdd(vec3.create(), S, d1, L.l1), d2 = vec3.normalize(vec3.create(), vec3.sub(vec3.create(), vec3.scaleAndAdd(vec3.create(), S, dir, r), el));
      const hinge = vec3.cross(vec3.create(), dir, vec3.scale(vec3.create(), q, -1)); vec3.normalize(hinge, hinge); const on = d => { const x = vec3.clone(hinge); vec3.scaleAndAdd(x, x, d, -vec3.dot(x, d)); return vec3.normalize(x, x); };
      D[L.a] = frame(L.d0, L.h1, d1, on(d1)); W[L.b] = el; D[L.b] = frame(L.e0, L.h2, d2, on(d2));
      if (twist) D[L.b] = quat.multiply(quat.create(), quat.setAxisAngle(quat.create(), d2, twist), D[L.b]);
      W[L.c] = vec3.scaleAndAdd(vec3.create(), el, d2, L.l2); D[L.c] = end || quat.clone(D[L.b]); };
    for (const [S, sg] of [['L', 1], ['R', -1]]) { put('Shoulder.' + S, P['shrug' + S] ? eul(0, 0, sg * P['shrug' + S]) : null); put('UpperArm.' + S);
      const hand = P['hand' + S], pole = P['pole' + S] || [sg * .55, -.8, -.35]; reach('arm' + S, v(...hand), vec3.normalize(vec3.create(), v(...pole)), sg * (P['twist' + S] || 0), P['fix' + S] ? frame([-sg * -1, 0, 0], [0, 0, 1], vec3.normalize([], P['fix' + S]), across(P['fix' + S])) : null);
      const f = P['foot' + S], yaw = f[2] || 0, lift = f[3] || 0, heel = f[4] || 0; put('UpperLeg.' + S);
      const ank = v(f[0], rig['Foot.' + S].pos[1] + lift + Math.sin(heel) * .16, f[1] + (1 - Math.cos(heel)) * .1), kn = P['knee' + S] || [Math.sin(yaw) * .8 + sg * .12, 0, 1];
      reach('leg' + S, ank, v(...kn), 0, eul(heel, yaw)); }
    // back to each joint's own frame
    const out = { hips: W.Hips }, wr = {}; for (const n of names) wr[n] = quat.multiply(quat.create(), D[n] || (put(n), D[n]), rig[n].rot);
    for (const n of names) { const p = rig[n].parent; out[n] = p ? quat.multiply(quat.create(), quat.invert(quat.create(), wr[p]), wr[n]) : wr[n]; quat.normalize(out[n], out[n]); }
    out.W = W; return out;
  };
}

const wave = (t, T, ph = 0) => Math.sin(TAU * (t / T + ph));
/** Down with the rope (0 to 1 over the first k of the cycle), then up again for a new grip. */
const stroke = (u, k = .58) => u < k ? sm(u / k) : 1 - sm((u - k) / (1 - k));
const HIP = .02;   // knees never quite locked

/** name -> { len, loop, at(t) }. */
export const MOVES = {
  // hand over hand, down on a rope that comes from aloft in front of him: his weight goes on it, his knees give
  haul: { len: 2.4, loop: true, at(t) { const T = 2.4, u = t / T % 1, a = stroke(u), b = stroke((u + .5) % 1), hand = (s, w) => { const free = 0; return [s * .045, mix(1.74, 1.02, s > 0 ? a : b), .34 - .04 * (s > 0 ? a : b) + free]; };
    const back = (q, k = .58) => q > k ? Math.sin((q - k) / (1 - k) * Math.PI) : 0, L = hand(1), R = hand(-1); L[2] += .09 * back(u); L[0] += .07 * back(u); R[2] += .09 * back((u + .5) % 1); R[0] -= .07 * back((u + .5) % 1);
    const w = (1 - Math.cos(TAU * 2 * u)) / 2, y = wave(t, T, .1);
    return { hip: [.02 * y, -.05 - .06 * w, -.03 - .05 * w], hipRot: [.04, .1 * y, 0], bend: [-.05 + .24 * w, .2 * y, .05 * y], head: [-.34 - .1 * w, -.12 * y, 0], footL: [.17, .16, .25], footR: [-.19, -.16, -.5], handL: L, handR: R, poleL: [.75, -.6, -.1], poleR: [-.75, -.6, -.1] }; } },
  // two or three of them on one rope along the deck: lean back on it together, gather in, again
  pull: { len: 2.2, loop: true, at(t) { const u = t / 2.2, p = stroke(u, .5), k = sm(p);
    return { hip: [0, -.12 - .1 * k, -.02 - .26 * k], hipRot: [mix(.16, -.3, k), -.35, 0], bend: [mix(.3, -.02, k), -.25, 0], head: [mix(-.2, .1, k), .4, 0], footL: [.12, .3, .2], footR: [-.17, -.26, -1.0], handL: [.02, 1.04 + .04 * k, mix(.5, .2, k)], handR: [-.05, 1.0 + .04 * k, mix(.3, .02, k)], poleL: [.8, -.6, 0], poleR: [-.8, -.5, -.3] }; } },
  // at the wheel: hands on the rim, a spoke this way, a spoke that way, and once in a while a good armful
  helm: { len: 6, rate: 10, loop: true, at(t) { const T = 6, a = .3 * wave(t, 3) + .32 * Math.exp(-Math.pow((t - 4.2) / .55, 2)), r = .4, cy = 1.0, L = Math.PI * .28 - a, R = Math.PI * .72 - a, y = wave(t, T);
    return { hip: [.03 * y + .06 * a, -HIP - .02, -.02], hipRot: [.03, 0, .04 * y], bend: [.12, -.2 * a, .1 * a], head: [-.02, .35 * wave(t, T, .3), 0], footL: [.18, .05, .25], footR: [-.18, -.08, -.3], handL: [Math.cos(L) * r, cy + Math.sin(L) * r * .85, .33], handR: [Math.cos(R) * r, cy + Math.sin(R) * r * .85, .33], poleL: [.8, -.7, -.2], poleR: [-.8, -.7, -.2] }; } },
  // at a tiller, standing on its port side with the end of it under his right hand and his left across to steady it
  tiller: { len: 6, rate: 10, loop: true, at(t) { const a = .5 * wave(t, 3) + .5 * wave(t, 6, .2), x = -.36 + .07 * a;
    return { hip: [.03 * a, -.05, 0], hipRot: [.04, -.22, -.03 * a], bend: [.1, -.14, -.05 * a], head: [-.05, .3 + .3 * wave(t, 6, .55), 0], footL: [.2, .12, .35], footR: [-.12, -.12, -.35], handL: [.27, .97, .12 + .03 * a], handR: [x + .02, 1.05, .04], poleL: [.8, -.6, 0], poleR: [-.5, -.5, -.8], twistR: .5 }; } },
  // the rammer: two good strokes down the bore and draw it out again. He faces along the ship with the gun's mouth at his left hand
  ram: { len: 2.6, loop: true, at(t) { const u = t / 2.6 % 1, k = u < .72 ? Math.pow(Math.sin(u / .72 * Math.PI * 2 - Math.PI / 2) * .5 + .5, .8) : 0, d = .62 * k;
    return { hip: [.1 * k - .05, -.14 - .05 * k, .02], hipRot: [.08, .5, -.1 * k], bend: [.22, .35 + .2 * k, -.16 * k], head: [.05, .2, 0], footL: [.34, .06, .9], footR: [-.26, -.02, .1], handR: [-.3 + d, .98, .3], handL: [.06 + d * .75, .98, .34], poleR: [-.5, .1, -.9], poleL: [.2, -.9, -.4], fixR: [.25, -.55, .8] }; } },
  // shoulder to the carriage: run her out. Leaning hard, feet driving
  heave: { len: 1.4, loop: true, at(t) { const u = t / 1.4, s = wave(t, .7), f = q => Math.max(0, wave(t, 1.4, q));
    return { hip: [0, -.24 - .02 * s, -.18 + .05 * s], hipRot: [.62, 0, .04 * wave(t, 1.4)], bend: [.28, .06 * wave(t, 1.4), 0], head: [-.5, 0, 0], footL: [.14, -.28 + .16 * f(0), .1, .06 * f(0), .3], footR: [-.14, -.52 + .16 * f(.5), -.1, .06 * f(.5), .5], handL: [.2, .72, .52 + .05 * s], handR: [-.2, .72, .52 + .05 * s], poleL: [.9, .1, -.4], poleR: [-.9, .1, -.4] }; } },
  // the gun captain, bent to look along her, one hand on his knee, his match held clear behind him
  ready: { len: 5, rate: 10, loop: true, at(t) { const a = wave(t, 5), b = wave(t, 2.5, .2);
    return { hip: [0, -.24 + .008 * b, -.1], hipRot: [.42, .1, 0], bend: [.34 + .02 * b, .06 * a, 0], head: [-.52, .1 * a, 0], footL: [.2, .24, .15], footR: [-.22, -.22, -.6], handL: [.21, .72, .3], handR: [-.42, .98 + .02 * b, -.04], poleL: [.9, -.1, 0], poleR: [-.6, -.3, -.9] }; } },
  // up the ratlines: the shrouds lie in front of him, a hand and the other foot at a time. One turn takes him two ratlines, .8 m
  climb: { len: 1.8, loop: true, at(t) { const u = t / 1.8, A = q => { q = (q % 1 + 1) % 1; return q < .62 ? mix(.4, -.4, q / .62) : mix(-.4, .4, sm((q - .62) / .38)); }, off = q => { q = (q % 1 + 1) % 1; return q < .62 ? 0 : Math.sin((q - .62) / .38 * Math.PI); }, s = wave(t, 1.8);
    return { hip: [.03 * s, -.06, -.06], hipRot: [.1, .06 * s, .05 * s], bend: [.02, -.1 * s, 0], head: [-.3, 0, 0], footL: [.15, .24 - .1 * off(u), .1, .24 + .55 * (A(u) + .1), .35], footR: [-.15, .24 - .1 * off(u + .5), -.1, .24 + .55 * (A(u + .5) + .1), .35], handL: [.19, 1.52 + .8 * A(u + .5) * .55, .32 - .07 * off(u + .5)], handR: [-.19, 1.52 + .8 * A(u) * .55, .32 - .07 * off(u)], poleL: [.8, -.7, -.1], poleR: [-.8, -.7, -.1] }; } },
  // an officer with his glass to his eye
  glass: { len: 6, rate: 10, loop: true, at(t) { const a = wave(t, 6), b = wave(t, 3, .1);
    return { hip: [.01 * a, -.02, 0], hipRot: [0, -.15, 0], bend: [-.03, -.08 + .05 * a, 0], head: [.0 + .015 * b, .22, -.05], footL: [.15, .1, .25], footR: [-.13, -.1, -.45], handR: [-.03, 1.57 + .006 * b, .27], handL: [.06, 1.56 + .006 * b, .48], poleR: [-.9, -.45, -.1], poleL: [.7, -.7, 0], twistR: .6 }; } },
  // shot coming in: down, arms over his head, and up again
  duck: { len: 1.3, loop: false, at(t) { const k = sm(t / .22) * (1 - sm((t - .7) / .6));
    return { hip: [0, -HIP - .42 * k, -.16 * k], hipRot: [.5 * k, .2 * k, 0], bend: [.7 * k, 0, .1 * k], head: [.5 * k, 0, 0], footL: [.15, .12, .2], footR: [-.17, -.18, -.4, 0, .5 * k], handL: [mix(.24, .08, k), mix(1.03, 1.2, k), mix(.08, .5, k)], handR: [mix(-.24, -.1, k), mix(1.03, 1.18, k), mix(.06, .48, k)], poleL: [.9, -.4 + .5 * k, -.5 + .5 * k], poleR: [-.9, -.4 + .5 * k, -.5 + .5 * k] }; } },
  // she has struck: hats and arms in the air
  cheer: { len: 1.6, loop: true, at(t) { const a = Math.max(0, wave(t, .8)), b = wave(t, 1.6), up = Math.pow(a, .7);
    return { hip: [.02 * b, -.05 + .05 * up, 0], hipRot: [0, .1 * b, 0], bend: [-.1, .12 * b, .05 * b], head: [-.22, 0, 0], footL: [.19, .05, .25, 0, .25 * up], footR: [-.19, -.05, -.25, 0, .25 * up], handR: [-.24 - .05 * b, mix(1.6, 1.8, up), .12], handL: [.34, mix(1.1, 1.26, up), .24], poleR: [-.9, -.2, .1], poleL: [.9, -.6, -.2] }; } },
};
export { FPS };
