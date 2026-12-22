// @ts-nocheck
// A ship's boat of the time, plank by plank: lapped strakes on bent ribs, a stem and a raked transom, thwarts with their
// knees, bottom boards, thole pins, a rudder. One shape for every boat in the raid: the ship's own (view.ts), and those that
// lie at the piers and on the beaches of the town (townData.ts).
import { rot } from './primitives';

const mixc = (a, k) => a.map(v => v * k);
/**
 * Build one into batch T (primitives.ts batch). x, y, z: her middle at the waterline; ang: her heading (0: bow toward +z).
 * o: len, beam (m, over all); top: the gunwale amidships above the waterline; floor: her bottom boards above it; draft;
 * paint: her top strake's colour, or null for bare wood; wood, dark: planking and frames; seats: where her thwarts are (m
 * forward of her middle) and seatY, their tops; stations: how finely she is drawn; fine: ribs, knees, pins and rudder.
 */
export function rowboat(T, x, y, z, ang, o = {}) {
  const { len = 6.6, beam = 1.9, top = .66, floor = .18, draft = .2, paint = null, wood = [.62, .46, .31], dark = [.4, .29, .19], seatY = .5, stations = 15, strakes = 6, fine = true } = o;
  const seats = o.seats || [-.24, -.08, .08, .24].map(k => k * len), B = beam / 2 - .045, f = rot(x, z, ang), nf = rot(0, 0, ang), Z = s => (s - .5) * len, S = zz => zz / len + .5;
  const put = (pts, ns, cols, uvs) => { const k = T.p.length / 3;
    for (let i = 0; i < 4; i++) { const p = f(...pts[i]), n = nf(...ns[i]); T.p.push(p[0], y + pts[i][1], p[2]); T.n.push(n[0], n[1], n[2]); T.c.push(...cols[i], 1); T.u.push(...uvs[i]); }
    T.i.push(k, k + 2, k + 1, k, k + 3, k + 2); };
  const norm = (a, b, c) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; return n.map(q => q / l); };
  /** A flat piece a b c d; its face is turned toward `to`. The grain runs from a to b. */
  const flat = (a, b, c, d, to, col, k = 1) => { let n = norm(a, b, d); if (n[0] * to[0] + n[1] * to[1] + n[2] * to[2] < 0) n = n.map(q => -q);
    const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2, h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / 2, u0 = (a[2] * .37 + a[0] * .71) % 1, cc = [col, col, k === 1 ? col : mixc(col, k), k === 1 ? col : mixc(col, k)];
    put([a, b, c, d], [n, n, n, n], cc, [[u0, u0], [u0 + w, u0], [u0 + w, u0 + h], [u0, u0 + h]]); };
  /** A plank or a beam: centre, half sizes across (x), up (y) and along (z). */
  const block = (cx, cy, cz, hx, hy, hz, col, under = false) => { const p = (i, j, k) => [cx + i * hx, cy + j * hy, cz + k * hz], along = hz >= hx;
    along ? flat(p(-1, 1, -1), p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), [0, 1, 0], col) : flat(p(-1, 1, -1), p(1, 1, -1), p(1, 1, 1), p(-1, 1, 1), [0, 1, 0], col);
    for (const e of [-1, 1]) { flat(p(e, -1, -1), p(e, -1, 1), p(e, 1, 1), p(e, 1, -1), [e, 0, 0], mixc(col, .82)); flat(p(-1, -1, e), p(1, -1, e), p(1, 1, e), p(-1, 1, e), [0, 0, e], mixc(col, .82)); }
    if (under) flat(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), [0, -1, 0], mixc(col, .6)); };

  /* her lines: s 0 at the transom .. 1 at the stem. Full amidships, a fine bow, the stern drawn in a little */
  const half = s => B * (s < .45 ? .74 + .26 * Math.sin(Math.PI / 2 * s / .45) : 1 - Math.pow((s - .45) / .55, 2.9)) + .004;
  const rail = s => top + .3 * Math.pow(Math.max(0, s - .4) / .6, 2.2) + .1 * Math.pow(Math.max(0, .4 - s) / .4, 2);
  const keel = s => -draft + (s > .8 ? .34 * Math.pow((s - .8) / .2, 2.2) : 0) + (s < .15 ? .1 * Math.pow((.15 - s) / .15, 2) : 0);
  const rakeZ = (s, u) => Z(s) - (s > .8 ? .34 * Math.pow((s - .8) / .2, 2) * u * u : 0) + (s < .1 ? .16 * (1 - s / .1) * u : 0);   // the stem and the transom lean
  /** Her side at station s, u 0 (rail) .. 1 (keel). */
  const side = (s, u) => { const a = u * Math.PI / 2, fine_ = Math.max(0, (s - .5) / .5), w = half(s), k = .62 + .75 * fine_;
    return [w * Math.pow(Math.max(0, Math.cos(a)), k), rail(s) + (keel(s) - rail(s)) * Math.pow(Math.sin(a), 1.15 - .25 * fine_), rakeZ(s, u)]; };
  const out = (s, u, e) => { const h = .004, a = side(Math.max(0, s - h), u), b = side(Math.min(1, s + h), u), c = side(s, Math.max(0, u - h)), d = side(s, Math.min(1, u + h));
    let n = norm([0, 0, 0], [b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - c[0], d[1] - c[1], d[2] - c[2]]); if (n[0] < 0) n = n.map(q => -q); return [n[0] * e, n[1], n[2]]; };
  const at = (s, u, e, off) => { const p = side(s, u), n = out(s, u, 1); return [Math.max(0, p[0] + n[0] * off) * e, p[1] + n[1] * off, p[2] + n[2] * off]; };
  const st = Array.from({ length: stations + 1 }, (_, i) => { const t = i / stations; return t + .06 * Math.sin(t * Math.PI * 2) * -1 * (t > .5 ? 1 : 0); });   // (closer together toward the bow)
  const uOf = k => Math.pow(k / strakes, .82), LAP = .02;
  for (const e of [-1, 1]) for (let i = 0; i < stations; i++) { const s0 = st[i], s1 = st[i + 1], L0 = Z(s0) / 2, L1 = Z(s1) / 2;
    for (let k = 0; k < strakes; k++) { const u0 = uOf(k), u1 = uOf(k + 1), last = k === strakes - 1, tone = .92 + .16 * (((k * 7 + 3) % 5) / 4), base = paint && k === 0 ? paint : mixc(wood, tone), wet = k > 2 ? .72 : 1;
      // each strake stands out at its lower edge, over the one below
      const o1 = last ? 0 : LAP, a = at(s0, u0, e, .002), b = at(s1, u0, e, .002), c = at(s1, u1, e, o1), d = at(s0, u1, e, o1), top_ = mixc(base, wet * (k ? .62 : 1)), low = mixc(base, wet);
      put([a, b, c, d], [out(s0, u0, e), out(s1, u0, e), out(s1, u1, e), out(s0, u1, e)], [top_, top_, low, low], [[L0, k * .3], [L1, k * .3], [L1, k * .3 + .14], [L0, k * .3 + .14]]);
      if (!last && fine) { const g = at(s1, u1, e, 0), h = at(s0, u1, e, 0), n = [0, -1, 0]; put([d, c, g, h], [n, n, n, n], [0, 0, 0, 0].map(() => mixc(base, .3)), [[L0, 0], [L1, 0], [L1, .02], [L0, .02]]); } }
    // inside: the planking seen between the ribs, down to the bottom boards
    const N = 3; for (let k = 0; k < N; k++) { const q = kk => .74 * kk / N, a = at(s0, q(k), e, -.022), b = at(s1, q(k), e, -.022), c = at(s1, q(k + 1), e, -.022), d = at(s0, q(k + 1), e, -.022), col = kk => mixc(wood, .86 - .34 * kk / N), inn = (s, u) => out(s, u, e).map(v => -v);
      put([a, b, c, d], [inn(s0, q(k)), inn(s1, q(k)), inn(s1, q(k + 1)), inn(s0, q(k + 1))], [col(k), col(k), col(k + 1), col(k + 1)], [[L0, k * .2], [L1, k * .2], [L1, k * .2 + .18], [L0, k * .2 + .18]]); }
    // the gunwale: a rail along the top, proud of her side
    { const g = (s, off, h) => { const p = side(s, 0); return [Math.max(0, p[0] + off) * e, p[1] + h, p[2]]; }, col = mixc(dark, 1.25);
      flat(g(s0, -.075, .03), g(s1, -.075, .03), g(s1, .04, .03), g(s0, .04, .03), [0, 1, 0], col);
      flat(g(s0, .04, .03), g(s1, .04, .03), g(s1, .04, -.05), g(s0, .04, -.05), [e, 0, 0], mixc(col, .85));
      if (fine) flat(g(s0, -.075, .03), g(s1, -.075, .03), g(s1, -.075, -.05), g(s0, -.075, -.05), [-e, 0, 0], mixc(col, .7)); } }

  /* the transom, and the stem and keel */
  for (const [zz, to] of [[0, -1], [.045, 1]]) for (const e of [-1, 1]) for (let k = 0; k < 4; k++) { const u0 = k / 4, u1 = (k + 1) / 4, a = side(0, u0), b = side(0, u1), col = to < 0 && !k && paint ? paint : mixc(wood, (to < 0 ? .95 : .7) - k * .08);
    flat([0, a[1], a[2] + zz], [a[0] * e, a[1], a[2] + zz], [b[0] * e, b[1], b[2] + zz], [0, b[1], b[2] + zz], [0, 0, to], col); }
  { const t = side(0, 0); block(0, t[1] + .01, t[2] + .02, t[0] + .03, .03, .045, mixc(dark, 1.25)); }
  let p = null; for (let k = 0; k <= 6; k++) { const s = 1, u = k / 6, q = side(s, u), c = [q[1] + (k ? 0 : .1), q[2] + .06]; if (p) { for (const e of [-1, 1]) flat([.045 * e, p[0], p[1]], [.045 * e, c[0], c[1]], [.045 * e, c[0], c[1] - .16], [.045 * e, p[0], p[1] - .16], [e, 0, .3], dark);
      flat([-.045, p[0], p[1]], [-.045, c[0], c[1]], [.045, c[0], c[1]], [.045, p[0], p[1]], [0, 0, 1], mixc(dark, 1.1)); } else flat([-.045, c[0], c[1]], [.045, c[0], c[1]], [.045, c[0], c[1] - .16], [-.045, c[0], c[1] - .16], [0, 1, 0], mixc(dark, 1.3)); p = c; }
  if (fine) for (let i = 0; i < 6; i++) { const s0 = .02 + i * .155, s1 = s0 + .155; for (const e of [-1, 1]) flat([.035 * e, keel(s0) + .02, Z(s0)], [.035 * e, keel(s1) + .02, Z(s1)], [.035 * e, keel(s1) - .07, Z(s1)], [.035 * e, keel(s0) - .07, Z(s0)], [e, 0, 0], mixc(dark, .7)); }

  /* inside her: bottom boards, thwarts and their knees, ribs, stern sheets, the bowman's seat */
  const wide = (s, h) => { let lo = 0, hi = 1; for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; side(s, m)[1] > h ? lo = m : hi = m; } return side(s, lo)[0]; };   // her half-breadth inside at a height
  const boards = 5; for (let k = 0; k < boards; k++) { const cx = (k - (boards - 1) / 2) / boards * 2, n = 5; for (let i = 0; i < n; i++) { const s0 = .05 + i * .165, s1 = s0 + .165, w0 = Math.max(.06, wide(s0, floor) - .05), w1 = Math.max(.05, wide(s1, floor) - .05), g = .86 / boards;
      flat([(cx - g) * w0, floor, Z(s0)], [(cx - g) * w1, floor, Z(s1)], [(cx + g) * w1, floor, Z(s1)], [(cx + g) * w0, floor, Z(s0)], [0, 1, 0], mixc(wood, .74 + .1 * ((k * 3) % 4) / 3)); } }
  // (under them, dark, so that no water or sand shows between)
  for (let i = 0; i < 5; i++) { const s0 = .02 + i * .185, s1 = s0 + .185, w0 = wide(s0, floor - .03), w1 = wide(Math.min(.97, s1), floor - .03); flat([-w0, floor - .03, Z(s0)], [-w1, floor - .03, Z(s1)], [w1, floor - .03, Z(s1)], [w0, floor - .03, Z(s0)], [0, 1, 0], mixc(dark, .3)); }
  const thwart = (zz, hz, h, col) => { const w = Math.min(wide(S(zz - hz), h), wide(S(zz + hz), h)) - .02; block(0, h - .022, zz, w, .022, hz, col, fine); return w; };
  for (const zz of seats) { const w = thwart(zz, .125, seatY, mixc(wood, 1.12)); if (fine) for (const e of [-1, 1]) block(e * (w - .03), seatY + .06, zz, .028, .07, .05, dark); }
  thwart(-len / 2 + .5, .3, seatY, mixc(wood, 1.05)); thwart(len / 2 - .78, .2, seatY + .02, mixc(wood, 1.05));
  if (!fine) return;
  for (let i = 0; i < 11; i++) { const s = .1 + i * .075, w = .028 / len; for (const e of [-1, 1]) for (let k = 0; k < 3; k++) { const q = kk => .04 + .66 * kk / 3, a = at(s - w, q(k), e, -.055), b = at(s + w, q(k), e, -.055), c = at(s + w, q(k + 1), e, -.055), d = at(s - w, q(k + 1), e, -.055), n = out(s, q(k), e).map(v => -v);
    flat(a, d, c, b, n, mixc(dark, 1.15 - .2 * k)); for (const [g, h, sg] of [[a, d, -1], [b, c, 1]]) flat(g, h, [h[0] + n[0] * -.035, h[1] - n[1] * .035, h[2]], [g[0] + n[0] * -.035, g[1] - n[1] * .035, g[2]], [0, 0, sg], mixc(dark, .7)); } }
  // thole pins for the oars, a hand's breadth abaft each thwart
  for (const zz of seats) for (const e of [-1, 1]) for (const d of [-.06, .06]) { const s = S(zz - .35 + d), q = side(s, 0); block(e * (q[0] - .015), q[1] + .085, zz - .35 + d, .014, .06, .014, mixc(wood, 1.2)); }
  // the rudder hung on her transom, and its tiller; the painter coiled in the bow
  { const t = side(0, 0), zr = t[2] - .03; for (const e of [-1, 1]) flat([.022 * e, t[1] + .12, zr], [.022 * e, t[1] + .12, zr - .14], [.022 * e, keel(0) - .05, zr - .2], [.022 * e, keel(0) - .05, zr + .1], [e, 0, 0], mixc(wood, .8));
    flat([-.022, t[1] + .12, zr], [.022, t[1] + .12, zr], [.022, t[1] + .12, zr - .14], [-.022, t[1] + .12, zr - .14], [0, 1, 0], dark); flat([-.022, t[1] + .12, zr - .14], [.022, t[1] + .12, zr - .14], [.022, keel(0) - .05, zr - .2], [-.022, keel(0) - .05, zr - .2], [0, 0, -1], mixc(wood, .7));
    block(0, t[1] + .13, zr + .36, .02, .02, .42, mixc(wood, 1.2)); }
  { const zc = len / 2 - 1.35, rp = [.72, .62, .44]; for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832, b = (i + 1) / 10 * 6.2832, r0 = .15 - ring * .05, h = floor + .05 + ring * .03;
      const q = (t, r, hh) => [Math.cos(t) * r, hh, zc + Math.sin(t) * r]; flat(q(a, r0 - .028, h), q(b, r0 - .028, h), q(b, r0 + .028, h), q(a, r0 + .028, h), [0, 1, 0], rp); flat(q(a, r0 + .028, h), q(b, r0 + .028, h), q(b, r0 + .03, floor), q(a, r0 + .03, floor), [Math.cos(a), 0, Math.sin(a)], mixc(rp, .7)); } }
}

/** An oar lying along +x from its thole pin (the origin): the loom inboard (-x) to the oarsman's hands, the blade outboard. */
export function oar(T, wood = [.74, .6, .42]) {
  const n = 6, leather = [.3, .19, .12], R = [[-1.32, .019], [-1.05, .019], [-1.04, .034], [-.16, .036], [-.15, .044], [.16, .043], [.17, .034], [1.75, .026], [1.95, .03]];
  for (let k = 0; k + 1 < R.length; k++) { const [x0, r0] = R[k], [x1, r1] = R[k + 1], col = k === 4 ? leather : k === 0 ? mixc(wood, .85) : wood;
    for (let i = 0; i < n; i++) { const b = T.p.length / 3; for (const [a, xx, r] of [[i, x0, r0], [i, x1, r1], [i + 1, x1, r1], [i + 1, x0, r0]]) { const t = a / n * 6.2832, c = Math.cos(t), s = Math.sin(t); T.p.push(xx, c * r, s * r); T.n.push(0, c, s); T.c.push(...col, 1); T.u.push(xx / 2, a / n * .2); } T.i.push(b, b + 1, b + 2, b, b + 2, b + 3); } }
  // the blade: long and narrow, thickest down its middle
  const W = [[1.9, .03], [2.1, .062], [2.45, .082], [2.86, .088], [2.95, .07]];
  for (let k = 0; k + 1 < W.length; k++) for (const u of [-1, 1]) for (const e of [-1, 1]) { const [x0, w0] = W[k], [x1, w1] = W[k + 1], b = T.p.length / 3, h = .02 * (1 - k / 6);
    for (const [xx, w, hh] of [[x0, 0, h], [x1, 0, h], [x1, w1, .005], [x0, w0, .005]]) { T.p.push(xx, u * hh, e * w); T.n.push(0, u * .96, e * .28); T.c.push(...mixc(wood, 1.04), 1); T.u.push(xx / 2, w); } T.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
}
