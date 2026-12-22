// @ts-nocheck
// One man's animation: what he is doing (standing on guard, walking at some speed, a stroke, a parry, a fall) turned into
// two clip positions and a weight for the crowd shader (see men.ts).
//  - Gaits are played at exactly the speed he moves: each clip's ground speed is measured when the figures are built, so
//    the foot on the ground stays put instead of skating. Walk, trot, jog and run share one stride phase and blend by speed.
//  - Every change of clip cross-fades over a fifth of a second or so.
//  - One-off actions (a cut, a parry, a hit, a death) run over whatever he is doing and hand back to it as they end;
//    a death holds its last frame.
//  - A one-off that carries him over the ground (a lunge, a stagger, a fall) is baked in place with its travel kept as a root
//    track; take() hands that travel to the game, which moves the man along it, so his feet don't skid.
//  - A man on the move does it with his arms and body alone (upper): his legs go on with whatever they are doing. A stroke begun
//    standing passes to his arms if he has to be off before it is done (lift).

/** Where a clip's root has carried him by time t: [forward, left] metres. */
function rootAt(k, t) {
  const r = k.root; if (!r) return null; const f = Math.max(0, Math.min(r.length - 1, t * 30)), i = Math.floor(f), j = Math.min(i + 1, r.length - 1), u = f - i;
  return [r[i][0] + (r[j][0] - r[i][0]) * u, r[i][1] + (r[j][1] - r[i][1]) * u];
}

const GAITS = ['walk', 'trot', 'jog', 'run'], PACE = { walk: 1, trot: 2.3, jog: 3.4, run: 4.9 };

/** How a company gets about. set: '' the pirates' own way, low and loose; 'h' and 'q' two more of them, heavy and quick; 'd' the drilled soldiers' with
 *  their muskets, 'b' the buccaneers' with theirs (the clips are named dwalk, dtrot...; what a set lacks it borrows).
 *  raised: he runs at a man with his cutlass up. */
export function gaitTable(clips, set = '', raised = false) {
  const own = n => clips[set + n] ? set + n : set === 'b' && clips['d' + n] ? 'd' + n : n;
  const g = GAITS.map(n => own(raised && n === 'run' && clips.charge ? 'charge' : n)).map((n, i) => { const k = clips[n] || {}, v = Math.abs(k.fwd) || PACE[GAITS[i]], len = k.len || 1;
    return { clip: n, v, len, D: v * len }; });   // D: ground covered in one cycle of the clip at its own speed
  const b = clips.back || {}; const bv = Math.abs(b.fwd) || 1.4, bl = b.len || 1;
  // speeds where one gait gives way to the next: each is played up to a little past its own pace, then blends into the next
  const bands = g.slice(1).map((q, i) => { const a = g[i].v * (i ? 1.14 : 1.35); return [a, Math.max(a + .25, q.v * (i ? .88 : .8))]; });
  return { fwd: g, back: { clip: 'back', v: bv, len: bl, D: bv * bl }, bands, own };
}

/** One clip for every pace: people running for their lives. */
export function oneGait(clips, clip) { const G = gaitTable(clips), k = clips[clip] || {}, v = Math.abs(k.fwd) || 2.6, len = k.len || .7; return { ...G, fwd: [{ clip: clips[clip] ? clip : 'jog', v, len, D: v * len }], bands: [] }; }

/** What sets one man apart from the next, from a number of his own: how long he strides (and so how quick he steps), how far he stoops or
 *  holds himself back, how his shoulders swing and tip with his steps. loose: 1 for a pirate, less for a drilled man. */
export function manner(seed, loose = 1) { const h = x => { x = Math.sin(seed * 91.3458 + x * 47.853) * 24634.6345; return x - Math.floor(x); };
  return { q: 1 + (h(1) - .55) * .2 * loose, bend: (h(2) - .5) * .13 * loose, twist: (h(3) * .13 + .01) * loose, side: (h(4) - .25) * .08 * loose, late: h(5) * .12 }; }

/** The two gaits (and the weight of the second) for a speed. */
function mixFor(G, v) {
  for (let i = 0; i < G.bands.length; i++) { const [a, b] = G.bands[i];
    if (v <= a) return [G.fwd[i], G.fwd[i], 0];
    if (v < b) return [G.fwd[i], G.fwd[i + 1], smooth((v - a) / (b - a))]; }
  const top = G.fwd[G.fwd.length - 1]; return [top, top, 0];
}
const smooth = x => x * x * (3 - 2 * x);

export class Anim {
  constructor(clips, G) {
    this.clips = clips; this.G = G;
    this.base = { kind: 'clip', clip: 'idle', loop: true, t: Math.random() * 3, rate: 1 };
    this.act = null;            // a one-off running over the base
    this.cur = this.base;       // what is showing
    this.prev = null; this.fadeT = 0; this.fadeDur = .2;
    this.phase = Math.random();
    this.out = { a: 'idle', ta: 0, la: true, b: 'idle', tb: 0, lb: true, w: 0, twist: 0, bend: 0, side: 0, roll: 0, u: 'idle', tu: 0, lu: false, uw: 0, gx: 0, gz: 0, q: 1 };
    this.up = null; this.upW = 0; // what his arms and body do on their own account, over his legs' business
    this.moveF = 0; this.moveL = 0;   // ground travel from one-offs not yet taken by the game
    this.s = 1;                 // horizontal scale of the figure, for stride and root travel
  }
  /** Take the ground travel the clips have made since last asked: [forward, left] metres, in the man's own frame. */
  take() { const r = [this.moveF, this.moveL]; this.moveF = this.moveL = 0; return r; }
  _travel(a, t0, t1) { const k = this.clips[a.clip], p0 = rootAt(k, t0), p1 = rootAt(k, Math.min(t1, k.len)); if (!p0) return;
    this.moveF += (p1[0] - p0[0]) * this.s; this.moveL += (p1[1] - p0[1]) * this.s; }
  /** Stand in a looping clip (idle, guard, work...). */
  stand(clip, rate = 1) {
    if (clip === 'idle') clip = this.G.own('idle');
    if (this.base.kind === 'clip' && this.base.clip === clip && !this.base.driven) { this.base.rate = rate; return; }
    this._switchBase({ kind: 'clip', clip, loop: true, t: Math.random() * 2, rate });
  }
  /** Show a clip at a moment of the caller's choosing (motion.ts: a start or a stop, played by the ground covered). */
  drive(clip, t, fade = .15) {
    if (this.act?.clip === 'idle2') this.act = null;
    if (this.base.kind !== 'clip' || this.base.clip !== clip || !this.base.driven) this._switchBase({ kind: 'clip', clip, loop: false, t, rate: 0, driven: true }, fade);
    this.base.t = t; if (!this.act && this.cur !== this.base) this._show(this.base, fade);
  }
  /** Move at speed v (m/s); backward when stepping back while facing ahead. */
  move(v, backward = false) {
    // A look around must never delay a move order or make the man sprint to catch up.
    if (this.act?.clip === 'idle2') this.act = null;
    if (this.base.kind !== 'loco' || this.base.back !== backward) {
      const next = { kind: 'loco', back: backward, speed: v, blendSpeed: v, phase: this.phase };
      this._switchBase(next, .18);
    }
    this.base.speed = v;
    if (!this.act && this.cur !== this.base) this._show(this.base, .16);
  }
  _switchBase(b, fade = .25) { const showing = this.cur === this.base; this.base = b; if (showing) this._show(b, fade); }
  /** A one-off: a stroke, a parry, a hit, a death (hold: stay on the last frame). From t0 seconds in; at a rate. */
  action(clip, { fade = .12, t0 = 0, rate = 1, hold = false } = {}) {
    const k = this.clips[clip]; if (!k) return;
    this.act = { kind: 'clip', clip, loop: false, t: t0, rate, hold, len: k.len }; this._show(this.act, fade);
  }
  /** The same with his arms and body only, his legs going on as they were. loop: until told otherwise (rest). */
  upper(clip, { fade = .1, t0 = 0, rate = 1, loop = false } = {}) {
    const k = this.clips[clip]; if (!k) return; if (loop && this.up?.loop && this.up.clip === clip) return;
    if (this.up && this.upW > .3 && !loop) this.upW *= .6;    // one stroke on the heels of another
    this.up = { clip, t: t0, rate, loop, len: k.len, in: 1 / fade, end: false };
  }
  /** His arms go back to swinging with his stride. */
  rest(loopOnly = false) { if (this.up && (!loopOnly || this.up.loop)) this.up.end = true; }
  /** He has to be off in the middle of a stroke: his arms finish it, his legs are his own again. */
  lift() { const a = this.act; if (!a || a.hold || a.clip === 'idle2') return false;
    this.up = { clip: a.clip, t: a.t, rate: a.rate, loop: false, len: a.len, in: 12, end: false }; this.upW = 1; this.act = null; this._show(this.base, .16); return true; }
  cancel() { if (this.act && !this.act.hold) { this.act = null; this._show(this.base, .14); } }
  busy() { return !!this.act && !this.act.hold && this.act.clip !== 'idle2'; }
  dead() { return !!this.act && this.act.hold; }
  _show(next, fade) {
    if (this.cur === next) return;
    // fading from something that was itself mid-fade: keep whichever was more visible
    if (this.prev && this.fadeT < this.fadeDur && this.fadeT / this.fadeDur < .5) { /* the older one stays as prev */ }
    else this.prev = this.cur;
    this.cur = next; this.fadeT = 0; this.fadeDur = Math.max(.001, fade);
  }
  update(dt) {
    // Consume only this frame's root displacement, even on the tail of an action.
    const act = this.act;
    if (act) this._travel(act, act.t, act.t + dt * act.rate);
    const step = s => {
      if (!s) return;
      if (s.kind === 'clip') { s.t += dt * s.rate; return; }
      // Filter only the choice of gait. Phase follows actual travel, including
      // during acceleration, and the outgoing gait keeps its own direction.
      s.blendSpeed += (s.speed - s.blendSpeed) * (1 - Math.exp(-dt * 11));
      const [g0, g1, w] = mixFor(this.G, s.blendSpeed);
      const D = s.back ? this.G.back.D : g0.D + (g1.D - g0.D) * w;
      s.phase = (s.phase + s.speed * dt / (D * this.s)) % 1;
      if (s === this.base) this.phase = s.phase;
    };
    step(this.cur); if (this.prev && this.prev !== this.cur) step(this.prev);
    if (this.cur !== this.base && this.prev !== this.base) step(this.base);
    if (act && !act.hold && act.t >= act.len) { this.act = null; this._show(this.base, .16); }
    const up = this.up;
    if (up) { up.t += dt * up.rate; if (!up.loop && up.t >= up.len - .22) up.end = true;
      this.upW = up.end ? this.upW - dt / .22 : Math.min(1, this.upW + dt * up.in); if (this.upW <= 0 || this.act?.hold) { this.up = null; this.upW = 0; } }
    this.fadeT += dt; if (this.prev && this.fadeT >= this.fadeDur) this.prev = null;
    return this.pose();
  }
  /** Resolve a layer to one clip and time (a gait layer to its dominant gait), plus a second gait and weight when not fading. */
  _res(s) {
    if (s.kind === 'clip') { const k = this.clips[s.clip]; let t = s.t; if (!s.loop && k) t = Math.min(t, k.len); return [s.clip, t, s.loop, null, 0, 0]; }
    if (s.back) { const g = this.G.back; return [g.clip, s.phase * g.len, true, null, 0, 0]; }
    const [g0, g1, w] = mixFor(this.G, s.blendSpeed);
    return [g0.clip, s.phase * g0.len, true, g1.clip, s.phase * g1.len, w];
  }
  pose() {
    const o = this.out, up = this.up; if (up) { o.u = up.clip; o.tu = up.loop ? up.t : Math.min(up.t, up.len); o.lu = up.loop; o.uw = smooth(Math.max(0, Math.min(1, this.upW))); } else o.uw = 0;
    const [ca, ta, la, c2, t2, w2] = this._res(this.cur);
    o.a = ca; o.ta = ta; o.la = la;
    if (this.prev) {   // a cross-fade: the incoming layer (dominant gait if it is a gait) over the outgoing one
      const k = Math.min(1, this.fadeT / this.fadeDur), [cb, tb, lb, d2, u2, x2] = this._res(this.prev);
      if (c2 && w2 > .5) { o.a = c2; o.ta = t2; }
      o.b = (d2 && x2 > .5) ? d2 : cb; o.tb = (d2 && x2 > .5) ? u2 : tb; o.lb = lb; o.w = 1 - smooth(k);
    } else if (c2 && w2 > 0) { o.b = c2; o.tb = t2; o.lb = true; o.w = w2; }
    else { o.b = o.a; o.tb = o.ta; o.lb = o.la; o.w = 0; }
    return o;
  }
}
