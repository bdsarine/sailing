// @ts-nocheck
// A ship's sails and colours, shaped on the graphics card.
//
// How a sail lies is a sum: its four corners, how far the wind bags it out, how its cut lets go of its edges, the folds that hang
// from its head, the flutter of a leech. It used to be worked out here, point by point, for every sail of every ship, and some
// two megabytes of corners sent to the card each frame; so far ships' sails were shaped only every sixth frame, and then those
// stood still. Now each sail is ten texels of her ship's place in the fleet's picture (fleet.ts): the processor says how it is set, and the
// card does the sum for every point, every frame, near or far. All the sails of a ship are one mesh, her colours another.
//
// The same sum stands here once more in script (shapeAt), for the few times somebody has to know where a point of the cloth is: a
// clew that a sheet is made fast to, a shot going through, a sail that comes down (falling.ts).
import { B, V3, engine, scene } from './core';
import { CUTS } from './ship';
import { clothRow, fleetTex, touched, oneFor, keepPosed, shadesAs } from './fleet';
import { within } from './body';
import { wgsl } from '../render/wgsl';
import { still } from '../render/still';

/** Texels to a sail, and from which hoist up it is set (below, it hangs in its gear, or is furled: see furled). */
const EACH = 10, SET = .985;
/** What kind of cloth it is. HID: not to be seen. */
const HID = 0, SAIL = 1, FLAG = 2, STREAMER = 3;
const TAU = Math.PI * 2, turn = a => a - Math.floor(a / TAU) * TAU;   // (the card's numbers are short: a clock is given it as an angle)

/* ================= the sum, for the card ================= */
// s0..s3: the corners (foot, foot, head, head), and in w: how hard it is blown (amt), how it flutters, how the gusts run over it (mem), how far up it is (h)
// s4: the way it bellies, kind     s5: the way it is gathered in furling, its fulness then     s6: its cut, how thick it furls     s7: how it is gathered (seed), its slow swell
// s8: its clocks: t*13, t*8.5, t*5.3, and its grid's step      s9: the gusts' clocks, and the sign of its face
const SUM = `
float cP(float x,float p){ return pow(max(x,0.00001),p); }
vec3 cAt(vec2 q){ return mix(mix(s0.xyz,s1.xyz,q.x),mix(s2.xyz,s3.xyz,q.x),q.y); }
vec3 cMid(vec2 q){ return (s1.xyz-s0.xyz+s3.xyz-s2.xyz)*.5; }
float cBelly(vec2 q){ float u=clamp(q.x,0.,1.); float w=clamp(q.y,0.,1.); float fr=s6.x*(1.-u)+s6.y*u; float edge=fr*.3*cP(sin(3.14159265*w),.8); float across=edge+(1.-edge)*cP(sin(3.14159265*u),.72);
 float deep=cP(cos(1.5707963*(w-.36)/.64),.72); if(w<.36){ float e=1.-w/.36; deep=1.-(1.-.62*s6.z)*e*e; } return across*deep; }
float cIn(vec2 q){ return (q.x-.5)*-.085*mix(s6.x,s6.y,step(.5,q.x))*cP(sin(3.14159265*clamp(q.y,0.,1.)),.8); }
float cUp(vec2 q){ float w=1.-clamp(q.y,0.,1.); return .075*s6.z*cP(sin(3.14159265*q.x),.8)*w*w*w; }
float cNear(float a,float b,float r){ return exp(-(a*a+b*b)/r); }
float cHold(vec2 q){ float a=1.-q.x; float b=1.-q.y; return min(1.,b/.12)*(1.-cNear(q.x,q.y,.02))*(1.-cNear(a,q.y,.02))*(1.-cNear(a,b,.015))*(1.-cNear(q.x,b,.015))*min(1.,s6.x+q.x*8.)*min(1.,s6.y+a*8.)*min(1.,s6.z+q.y*8.); }
vec3 cSet(vec2 q,float slack){
 float amt=s0.w; float flut=s1.w; float full=min(1.,abs(amt)/1.6); float span=sin(3.14159265*q.x); float b=cBelly(q);
 vec3 p=cAt(vec2(q.x,q.y+cUp(q)*full))+cMid(q)*(cIn(q)*full);
 float drift=sin(s7.y)*.5; float drift2=sin(s7.z)*.6; float flap=sin(q.x*9.+q.y*4.+s8.x); float rip=cP(abs(2.*q.x-1.),4.)*(1.-.4*q.y)*sin(q.y*11.+q.x*5.-s8.y);
 float folds=(sin(q.x*15.7079633+1.3+drift)*.7+sin(q.x*9.42477796+.4+drift2)*.3)*(1.5-min(1.,amt/2.5))*cP(q.y,1.2)*cP(span,.6)*.22;
 float crease=(cNear(q.x,q.y,.09)*sin((q.x-q.y)*22.+drift)+cNear(1.-q.x,q.y,.09)*sin((1.-q.x-q.y)*22.+drift2))*.16+sin(q.x*69.1150384)*max(0.,q.y-.88)*.4*span+folds;
 float o=amt*(b+.13*b*span*sin(3.6*(q.x-.5)+2.2*(q.y-.4)+s7.w))*2.4+span*flut*.5*flap+rip*(.04+flut*.3)+crease*min(1.,.35+amt);
 /* gusts run over it, and it gives under them */
 o=o+s2.w*cHold(q)*(.083*sin(6.283*(q.x*1.2+q.y*.35)+s9.x)+.011*sin(6.283*(q.x*2.6-q.y*.8)+s9.y)+.0016*(1.+flut*4.)*sin(6.283*(q.x*4.5+q.y*2.1)+s9.z));
 /* torn cloth has lost its hold, and flogs */
 o=o+slack*(.5*flap+.25*rip+.35*sin(s8.z+q.x*7.)-.22*amt*b);
 return p+s4.xyz*o; }
/* clewed up, or furled: the clews come up first, and the canvas hangs from the yard in a bag that shrinks, until it is a roll along it */
vec3 cFurled(vec2 q){
 float h=s3.w; float f=1.-h; float su=sin(3.14159265*clamp(q.x,0.,1.)); vec3 hd=mix(s2.xyz,s3.xyz,q.x); vec3 d=mix(s0.xyz,s1.xyz,q.x)-hd; float Lc=max(.01,length(d)); d=d/Lc;
 float rr=(.04+.2*cP(f,.6))*s6.w; float bel=s5.w; float edge=cP(su,.35);
 float Db=(.42+(Lc-.42)*cP(h,.8)*(1.-sqrt(f)*(1.-edge)))*(1.-.12*sin(3.14159265*f)*(.5+.5*cos(18.8495559*q.x)))*(1.-f*.45*(1.-edge));
 float rU=rr*(.45+.55*edge); float fd=Db*cP(h,1.5); float L1=max(0.,Db-rU); float x=(fd-L1)/rU; float aEnd=3.14159265; float L3=L1-fd; if(x>0.){ aEnd=3.14159265-asin(min(1.,x)); L3=0.; } float L2=rU*aEnd;
 float pleat=f*(.09*sin(q.x*47.+s7.x)+.05*sin(q.x*113.+s7.x*2.3)); float sA=(1.-q.y)*(L1+L2+L3); float dep=sA; float w=0.;
 if(sA>L1){ if(sA<=L1+L2){ float a=(sA-L1)/rU; dep=L1+rU*sin(a); w=rU*(1.-cos(a)); }else{ dep=L1-(sA-L1-L2); w=2.*rU; } }
 float full=min(1.,abs(s0.w)/1.6)*cP(h,6.); vec2 vs=vec2(q.x,clamp(1.-dep/Lc,0.,1.)); float off=w+pleat*min(1.,dep/.35);
 return hd+d*(dep-cUp(vs)*full*Lc)+cMid(q)*(cIn(vs)*full)+s5.xyz*off+s4.xyz*(cBelly(vs)*2.4*bel); }
vec3 cFlag(vec2 q){ return cAt(q)+s4.xyz*(q.x*s1.w*.5*sin(q.x*9.+q.y*4.+s8.x)); }
/* the long pennant: from its masthead (s0) downwind (s1), step by step along it. s0.w: its droop; s1.w: the wind; s2: its length, its breadth at the hoist and the fly; s8.x, s8.y: its clocks */
vec3 cStream(vec2 q){ vec3 p=s0.xyz; vec3 d=s1.xyz; vec3 a=vec3(-d.z,0.,d.x); float ds=s2.x*.0384615385;
 for(float i=1.;i<26.5;i+=1.){ if(i*.0384615385>q.x+.01){ break; } float u=i*.0384615385; float ph=u*s2.x*.45-s8.x; float am=(.05+.9*u)*(.55+.45*s1.w); float lat=cos(ph)*am*.55+cos(ph*1.9+1.3)*am*.2; float sag=s0.w*(.4+1.6*u)+sin(ph*.7)*.08*u; float l=ds/sqrt(1.+lat*lat+sag*sag);
  p=p+vec3(d.x+a.x*lat,-sag,d.z+a.z*lat)*l; }
 float tw=sin(q.x*s2.x*.3-s8.y)*.5*q.x; float w=mix(s2.y,s2.z,q.x)*(q.y-.5); return p+vec3(a.x*sin(tw),cos(tw),a.z*sin(tw))*w; }
vec3 cloth(vec2 q,float slack){ if(s4.w>2.5){ return cStream(q); } if(s4.w>1.5){ return cFlag(q); } if(s3.w<${SET}){ return cFurled(q); } return cSet(q,slack); }
vec3 clothN(vec2 q,float slack){ if(s4.w>2.5){ float tw=sin(q.x*s2.x*.3-s8.y)*.5*q.x; return vec3(-s1.z*cos(tw),-sin(tw),s1.x*cos(tw)); }
 float e=s8.w; float a=max(0.,q.x-e); float b=min(1.,q.x+e); float c=max(0.,q.y-e); float d=min(1.,q.y+e); vec3 n=cross(cloth(vec2(b,q.y),slack)-cloth(vec2(a,q.y),slack),cloth(vec2(q.x,d),slack)-cloth(vec2(q.x,c),slack)); return n*(s9.w/max(.000001,length(n))); }
`;
const many = Array.from({ length: EACH }, (_, i) => i);
const DEF_GL = `attribute float slackAt;attribute vec2 fleetAt;uniform highp sampler2D fleet;\n${many.map(i => `vec4 s${i};`).join('')}\n${SUM}`;
const DEF_WG = `attribute slackAt: f32;attribute fleetAt: vec2f;var fleet: texture_2d<f32>;\n${many.map(i => `var<private> s${i}: vec4f;`).join('')}\n${wgsl(SUM).replace(/for\(var i: f32=/, 'for(var i: f32=')}`;
/** position: u, v on the cloth and which of her cloths it is. fleetAt: her row; under 0: the corners are where they lie already (a sail that has come down). */
const PUT = (w, normal) => { const at = w ? 'vertexInputs.' : '', get = i => w ? `textureLoad(fleet,vec2i(i32(positionUpdated.z+.5)*${EACH}+${i},i32(${at}fleetAt.x+1.5)),0)` : `texelFetch(fleet,ivec2(int(positionUpdated.z+.5)*${EACH}+${i},int(${at}fleetAt.x+1.5)),0)`;
  return `if(${at}fleetAt.x>-.5){ ${many.map(i => `s${i}=${get(i)};`).join('')} ${w ? 'let' : 'vec2'} cq=positionUpdated.xy; if(s4.w<.5){ positionUpdated=${w ? 'vec3f' : 'vec3'}(0.); }else{ positionUpdated=cloth(cq,${at}slackAt);\n#ifdef NORMAL\nnormalUpdated=${normal ? `clothN(cq,${at}slackAt)` : 's4.xyz'};\n#endif\n} }\n`; };
shadesAs('SAILED', [DEF_GL, PUT(false, false)], [DEF_WG, PUT(true, false)]);
class Shaped extends B.MaterialPluginBase {
  constructor(m) { super(m, 'Shaped', 300, { SHAPED: false }); this._enable(true); }
  prepareDefines(d) { d.SHAPED = true; }
  getClassName() { return 'Shaped'; }
  isCompatible() { return true; }
  getAttributes(list) { list.push('fleetAt', 'slackAt'); }
  getSamplers(list) { list.push('fleet'); }
  bindForSubMesh(ubo) { ubo.setTexture('fleet', fleetTex()); }
  // (bunting glows with the light behind it, each piece as it flies: vGlow)
  getCustomCode(type, lang) { const w = lang === B.ShaderLanguage.WGSL, b = this._material instanceof B.StandardMaterial, v = b ? w ? 'varying vGlow: f32;\n' : 'varying float vGlow;\n' : '';
    if (type !== 'vertex') return b ? { CUSTOM_FRAGMENT_DEFINITIONS: v, ['!vEmissiveUV\\+uvOffset\\)\\.rgb']: `vEmissiveUV+uvOffset).rgb*${w ? 'fragmentInputs.' : ''}vGlow` } : null;
    return { CUSTOM_VERTEX_DEFINITIONS: v + (w ? DEF_WG : DEF_GL), CUSTOM_VERTEX_UPDATE_POSITION: PUT(w, true), ...(b && { CUSTOM_VERTEX_MAIN_END: `${w ? 'vertexOutputs.' : ''}vGlow=s9.x;` }) }; }
}
/** Material m is for cloth that is shaped here. */
export const shaped = m => { m.shaped ||= new Shaped(m); return m; };

/* ================= one cloth ================= */
const _m = new B.Matrix(), _v = new V3(), P = (x, p) => Math.pow(Math.max(x, 0), p), lim = x => Math.max(0, Math.min(1, x));
export class Cloth {
  /** ship: whose (its berth, ship.row); parent: the node it is set on; m: its material; N: how fine it is drawn. */
  constructor(name, parent, m, N, kind, cut = CUTS.square) {
    this.name = name; this.parent = parent; this.material = m; this.N = N; this.kind = kind; this.cut = cut; this.k = -1; this.T = new Float32Array(EACH * 4); this.suite = null; this.on = true; this.gone = false; this.face = 1;
    this.seed = [...name].reduce((h, c) => h * 31 + c.charCodeAt(0), 7) % 1000 / 159; this.A = this.AV = this.last = 0;
    // what the shot damage goes by (tears.ts): its corners as last set (its parent's frame), when, and how loose the cloth hangs at each point
    this.c = null; this.seen = -1e9; this.loose = null; this.T[19] = kind; }
  /** Show it or not. */
  show(on) { if (this.on === on) return; this.on = on; this.T[19] = on && !this.gone ? this.kind : HID; this.put(); }
  /** It is off her (falling.ts), or back. */
  take(gone) { this.gone = gone; this.T[19] = this.on && !gone ? this.kind : HID; this.put(); }
  get shown() { return this.on && !this.gone && (!this.parent || this.parent.isEnabled()); }
  put() { if (this.k < 0) return; const T = this.T, was = T[19]; if (was && !this.parent.isEnabled()) T[19] = HID; clothRow(this.suite.row).set(T, this.k * EACH * 4); T[19] = was; touched(); }
  /** Its corners (a, b: foot; c, d: head) and the way it bellies, from its parent's frame to the ship's. */
  lay(a, b, c, d, bill) { const T = this.T, root = this.suite?.root; let i = 0;
    if (!root || this.parent === root) { for (const p of [a, b, c, d]) { T[i] = p.x; T[i + 1] = p.y; T[i + 2] = p.z; i += 4; } T[16] = bill.x; T[17] = bill.y; T[18] = bill.z; return null; }
    const M = within(this.parent, root, _m); for (const p of [a, b, c, d]) { V3.TransformCoordinatesToRef(p, M, _v); T[i] = _v.x; T[i + 1] = _v.y; T[i + 2] = _v.z; i += 4; } V3.TransformNormalToRef(bill, M, _v); T[16] = _v.x; T[17] = _v.y; T[18] = _v.z; return M; }
  held(a, b, c, d) { const q = this.c ||= [new V3(), new V3(), new V3(), new V3()]; q[0].copyFrom(a); q[1].copyFrom(b); q[2].copyFrom(c); q[3].copyFrom(d); this.seen = performance.now(); }
  /** Set between its corners. amt: how hard the wind bags it out along bill; flut: how it flutters; t: its clock. */
  set(p00, p10, p01, p11, bill, amt, flut, t) { const T = this.T, s = this.seed, dt = this.last ? Math.min(.05, Math.max(0, t - this.last)) : 0; this.last = t; this.lay(p00, p10, p01, p11, bill); T[7] = flut; T[32] = turn(t * 13);
    if (this.kind === FLAG) { T[36] = 1; this.put(); return; } this.held(p00, p10, p01, p11);
    // the cloth has weight: its belly follows the wind like a damped spring, lagging, then filling with a little
    // overshoot (the 'pop' of a sail filling), and breathing with the gusts
    const target = amt * (1 + .12 * Math.sin(t * .63 + s) + .07 * Math.sin(t * 1.7 + s * 2.3) + .035 * Math.sin(t * 3.1 + s)); if (!dt) this.A = target; else { this.AV += ((target - this.A) * 26 - this.AV * 4.2) * dt; this.A += this.AV * dt; }
    const A = this.A; T[3] = A; T[11] = (.34 + .15 * Math.min(A, 2.4) + .9 * flut) * (.55 + .45 * Math.sin(t * .8 + s * 1.7)); T[15] = 1;
    T[28] = 0; T[29] = turn(t * .23 + s); T[30] = turn(t * .17 + s * 2 + Math.PI / 2); T[31] = turn(s * 2.1 + Math.sin(t * .41 + s) * 1.5 + t * .35);
    T[33] = turn(t * 8.5); T[34] = turn(t * 5.3); T[36] = turn(s - t * 2.6 - .25); T[37] = turn(s * 3 - t * 4.4 - .07); T[38] = turn(s * 5 - t * 9 - .05); this.put(); }
  /** Taken in as far as h (1: set, 0: furled). bv, amt: the way the wind bags it, and how hard; nF: the side its bunt gathers on; ph: which folds; fat: how thick it rolls. clew: where its lower corners are then (its parent's frame). */
  furl(f0, f1, h0, h1, nF, bv, amt, h, ph, clew, fat = 1) { const T = this.T, M = this.lay(f0, f1, h0, h1, bv); this.held(f0, f1, h0, h1); if (M) V3.TransformNormalToRef(nF, M, _v); else _v.copyFrom(nF);
    T[20] = _v.x; T[21] = _v.y; T[22] = _v.z; T[23] = amt * h * h; T[3] = amt; T[7] = T[11] = 0; T[15] = h; T[27] = fat; T[28] = ph; this.put();
    if (clew) { const bill = [T[16], T[17], T[18]], n = [T[20], T[21], T[22]], q = T.slice(0, 15); let i = 0; for (const p of [f0, f1, h0, h1]) { T[i] = p.x; T[i + 1] = p.y; T[i + 2] = p.z; i += 4; } T[16] = bv.x; T[17] = bv.y; T[18] = bv.z; T[20] = nF.x; T[21] = nF.y; T[22] = nF.z;   // (in its parent's frame for once)
      this.at(0, 0, clew[0]); this.at(1, 0, clew[1]); T.set(q); T.set(bill, 16); T.set(n, 20); } }
  /** The masthead pennant: from base downwind along dir, in a wind of that strength. */
  stream(base, dir, wind, droop, t, [len, w0, w1]) { const T = this.T; T[0] = base.x; T[1] = base.y; T[2] = base.z; T[3] = droop; T[4] = dir.x; T[5] = 0; T[6] = dir.z; T[7] = wind; T[8] = len; T[9] = w0; T[10] = w1; T[32] = t * 6.5 % (TAU * 1000); T[33] = turn(t * 5); T[36] = this.glow; this.put(); }

  /* ---------- the same sum, in script ---------- */
  belly(u, v) { const c = this.cut, w = lim(v), edge = (c[0] * (1 - u) + c[1] * u) * .3 * P(Math.sin(Math.PI * w), .8), e = 1 - w / .36; return (edge + (1 - edge) * P(Math.sin(Math.PI * lim(u)), .72)) * (w < .36 ? 1 - (1 - .62 * c[2]) * e * e : P(Math.cos(Math.PI / 2 * (w - .36) / .64), .72)); }
  /** Where the cloth is at u across, v up: in the ship's frame. k: how loose it hangs there. */
  at(u, v, o, k = 0) { const T = this.T, c = this.cut, mix = (i, a, b) => { const p = T[i] + (T[i + 4] - T[i]) * a, q = T[i + 8] + (T[i + 12] - T[i + 8]) * a; return p + (q - p) * b; }, mid = i => (T[i + 4] - T[i] + T[i + 12] - T[i + 8]) / 2, { sin, cos, PI, min, max, abs } = Math, h = T[15], amt = T[3];
    const inn = (u, v) => (u - .5) * -.085 * (u < .5 ? c[0] : c[1]) * P(sin(PI * lim(v)), .8), up = (u, v) => .075 * c[2] * P(sin(PI * u), .8) * (1 - lim(v)) ** 3, su = sin(PI * lim(u));
    if (h < SET) { const f = 1 - h, L = [0, 1, 2].map(i => mix(i, u, 0) - mix(i, u, 1)), Lc = max(.01, Math.hypot(...L)), rr = (.04 + .2 * P(f, .6)) * T[27], edge = P(su, .35), Db = (.42 + (Lc - .42) * P(h, .8) * (1 - Math.sqrt(f) * (1 - edge))) * (1 - .12 * sin(PI * f) * (.5 + .5 * cos(6 * PI * u))) * (1 - f * .45 * (1 - edge));
      const rU = rr * (.45 + .55 * edge), fd = Db * P(h, 1.5), L1 = max(0, Db - rU), x = (fd - L1) / rU, L2 = rU * (x <= 0 ? PI : PI - Math.asin(min(1, x))), L3 = x <= 0 ? L1 - fd : 0, sA = (1 - v) * (L1 + L2 + L3); let dep = sA, w = 0;
      if (sA > L1) { if (sA <= L1 + L2) { const a = (sA - L1) / rU; dep = L1 + rU * sin(a); w = rU * (1 - cos(a)); } else { dep = L1 - (sA - L1 - L2); w = 2 * rU; } }
      const ph = T[28], off = w + f * (.09 * sin(u * 47 + ph) + .05 * sin(u * 113 + ph * 2.3)) * min(1, dep / .35), full = min(1, abs(amt) / 1.6) * P(h, 6), vs = lim(1 - dep / Lc), b = this.belly(u, vs) * 2.4 * T[23], dp = (dep - up(u, vs) * full * Lc) / Lc, g = inn(u, vs) * full;
      return o.set(...[0, 1, 2].map(i => mix(i, u, 1) + L[i] * dp + mid(i) * g + T[20 + i] * off + T[16 + i] * b)); }
    const flut = T[7], full = min(1, abs(amt) / 1.6), b = this.belly(u, v), g = inn(u, v) * full, y = v + up(u, v) * full, d1 = sin(T[29]) * .5, d2 = sin(T[30]) * .6, near = (a, b, r) => Math.exp(-(a * a + b * b) / r), flap = sin(u * 9 + v * 4 + T[32]), rip = (2 * u - 1) ** 4 * (1 - .4 * v) * sin(v * 11 + u * 5 - T[33]);
    const folds = (sin(u * PI * 5 + 1.3 + d1) * .7 + sin(u * PI * 3 + .4 + d2) * .3) * (1.5 - min(1, amt / 2.5)) * P(v, 1.2) * P(su, .6) * .22, crease = (near(u, v, .09) * sin((u - v) * 22 + d1) + near(1 - u, v, .09) * sin((1 - u - v) * 22 + d2)) * .16 + sin(u * PI * 22) * max(0, v - .88) * .4 * su + folds;
    const e = amt * (b + .13 * b * su * sin(3.6 * (u - .5) + 2.2 * (v - .4) + T[31])) * 2.4 + su * flut * .5 * flap + rip * (.04 + flut * .3) + crease * min(1, .35 + amt) + k * (.5 * flap + .25 * rip + .35 * sin(T[34] + u * 7) - .22 * amt * b);
    return o.set(...[0, 1, 2].map(i => mix(i, u, y) + mid(i) * g + T[16 + i] * e)); }
}
export const makeSail = (name, parent, m, N = 24, flag = false, cut = CUTS.square) => { const c = new Cloth(name, parent, m, N, flag ? FLAG : SAIL, cut); if (!flag) m.torn?.add(c); return c; };
export const makeStreamer = (name, parent, m, n) => new Cloth(name, parent, m, n, STREAMER);

/* ================= all a ship wears ================= */
/** One mesh of these cloths, a piece of it to each of their materials. own: what else goes by this ship. */
function sew(s, name, list, first) { const P = [], U = [], W = [], I = [], runs = [], mats = [...new Set(list.map(c => c.material))]; let v0 = 0;
  for (const c of list) c.k = first++;
  for (const m of mats) { const from = I.length; for (const c of list) { if (c.material !== m) continue; const { N } = c, M = N + 1, wide = c.kind === STREAMER ? 1 : N; c.v0 = v0; c.suite = { row: s.row, root: s.root };
      for (let i = 0; i <= N; i++) for (let j = 0; j <= wide; j++) { P.push(i / N, j / wide, c.k); if (c.kind === SAIL) U.push(j / N, i / N); else U.push(i / N, j / wide); W.push(0); if (i < N && j < wide) { const a = v0 + i * (wide + 1) + j, b = a + wide + 1; I.push(a, b, a + 1, b + 1, a + 1, b); } }
      c.T[35] = 1 / N; c.T[39] = -1; c.T.set([...c.cut, 1], 24); v0 += M * (wide + 1); c.put(); }
    runs.push([from, I.length - from]); }
  const m = new B.Mesh(s.o.id + name, scene), d = new B.VertexData(); d.positions = P; d.normals = P.map((_, i) => i % 3 === 2 ? 1 : 0); d.uvs = U; d.indices = I; if (list[0].tile) d.uvs2 = tiles(list, v0); d.applyToMesh(m);
  m.setVerticesBuffer(oneFor(s.row)); const slack = new B.VertexBuffer(engine, Float32Array.from(W), 'slackAt', true, false, 1); m.setVerticesBuffer(slack); m.parent = s.root; m.isPickable = false; m._posed = 'SAILED'; for (const q of mats) { shaped(q); if (q instanceof B.PBRMaterial && !globalThis.__HEADLESS) still(q, m); }
  const C = s.C, far = C.L * .35 + 8; m.setBoundingInfo(new B.BoundingInfo(new V3(-far, -3, C.Z0 - 8), new V3(far, C.flagY + 6, C.Z1 + C.L * .35 + 4)));
  if (mats.length > 1) { const mm = m.material = new B.MultiMaterial(s.o.id + name, scene); mm.subMaterials = mats; m.onDisposeObservable.add(() => mm.dispose()); m.subMeshes = []; runs.forEach(([a, n], i) => { const q = new B.SubMesh(i, 0, v0, a, n, m, m, false); q.setBoundingInfo(m.getBoundingInfo()); }); } else m.material = mats[0];
  return m; }
/** The sails' places in the picture of the damage (tears.ts lay), corner by corner. */
function tiles(list, n) { const uv = new Float32Array(n * 2); for (const c of list) uv.set(c.tile2, c.v0 * 2); return uv; }
/** Everything ship s wears is made: sew it together. sails: in any order; colours: flags and pennant. */
export function wear(s, sails, colours) {
  const mesh = sew(s, 'sails', sails, 0), m = s.cloths = { mesh, colours: sew(s, 'colours', colours, sails.length), shade: null }; m.colours.metadata = { noShadow: true }; mesh.metadata = { noShadow: true };   // (her colours cast none: a flapping flag's only flickers over the sails)
  // their shadow is one piece, whatever reef bands they wear
  const c = m.shade = new B.Mesh(s.o.id + 'sails_cast', scene); for (const k of mesh.getVerticesDataKinds()) c.setVerticesBuffer(mesh.getVertexBuffer(k), false, mesh.getTotalVertices()); mesh.geometry._indexBuffer && (mesh.geometry._indexBuffer.references++, c.geometry.setIndexBuffer(mesh.geometry._indexBuffer, mesh.getTotalVertices(), mesh.getTotalIndices(), null));
  c.subMeshes = []; c.setBoundingInfo(mesh.getBoundingInfo()); new B.SubMesh(0, 0, mesh.getTotalVertices(), 0, mesh.getTotalIndices(), c, c, false).setBoundingInfo(mesh.getBoundingInfo()); c.material = sails[0].material; c.parent = s.root; c.layerMask = 0; c._posed = 'SAILED'; c.isPickable = false; c.metadata = { shade: true };
  for (const q of sails) { let was = false; q.slack = () => { if (q.loose || was) mesh.geometry.getVertexBuffer('slackAt').updateDirectly(q.loose || new Float32Array((q.N + 1) ** 2), q.v0); was = !!q.loose; }; q.slack(); } keepPosed(scene); }

/** Sail q as it is at this moment, cut loose from her: a mesh of its own (in the sea's frame), which whoever asks shapes from now on. */
export function cutLoose(s, q) { const { N } = q, M = N + 1, n = M * M, X = new Float32Array(n * 3), root = s.root.getWorldMatrix(), I = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { q.at(i / N, j / N, _v, q.loose?.[i * M + j] || 0); V3.TransformCoordinatesToRef(_v, root, _v); _v.toArray(X, (i * M + j) * 3); if (i < N && j < N) { const a = i * M + j, b = a + M; I.push(a, b, a + 1, b + 1, a + 1, b); } }
  const m = new B.Mesh(s.o.id + 'sailFell', s.root.getScene()), d = new B.VertexData(), nor = new Float32Array(n * 3); B.VertexData.ComputeNormals(X, I, nor); d.positions = X; d.normals = nor; d.indices = I; d.uvs = X.length && Float32Array.from({ length: n * 2 }, (_, k) => k % 2 ? Math.floor(k / 2 / M) / N : (k / 2 | 0) % M / N); if (q.tile2) d.uvs2 = q.tile2; d.applyToMesh(m, true);
  m.setVerticesBuffer(oneFor(-1)); m.setVerticesBuffer(new B.VertexBuffer(engine, new Float32Array(n), 'slackAt', false, false, 1)); m.material = q.material; m._posed = 'SAILED'; m.isPickable = false; return m; }
