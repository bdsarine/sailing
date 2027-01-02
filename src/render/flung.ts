// @ts-nocheck
// Small things thrown into the air: drops, chips, splinters, the thread of smoke behind a ball.
//
// Once it is thrown, nothing that happens in a battle changes the way such a thing goes: where it is, how big and of what colour follows
// from how it left. Babylon's particle systems work that out on the processor, one by one, every frame, and send every corner of all of them to the
// graphics card again; in a fight of ten ships that is ten thousand. Here each is written down once, as it is thrown, and the card
// works out the rest. It stands in for a B.ParticleSystem where the game's effects are concerned: burst() (game/fx.ts) throws, and the names of
// what it can be told are the same.
import { B, V3, engine } from '../game/core';
import { DrawWrapper } from '@babylonjs/core/Materials/drawWrapper';
import { wgsl } from './wgsl';

const PER = 16;   // numbers to each: where from, when; how fast and which way, how long it lasts; size, its two scales, how it is turned; how fast it turns, its shade, which one it is
let seed = 20477; const die = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, between = (a, b) => a + (b - a) * die();   // (its own dice: the battle's are not touched)

const SUM = `
float fL(vec4 t,vec4 g,float a){ float v=mix(g.x,g.y,clamp((a-t.x)/max(.0001,t.y-t.x),0.,1.)); if(a>t.y){ v=mix(g.y,g.z,clamp((a-t.y)/max(.0001,t.z-t.y),0.,1.)); } if(a>t.z){ v=mix(g.z,g.w,clamp((a-t.z)/max(.0001,t.w-t.z),0.,1.)); } return v; }
vec4 fC(vec4 t,vec4 a0,vec4 a1,vec4 a2,vec4 a3,float a){ vec4 v=mix(a0,a1,clamp((a-t.x)/max(.0001,t.y-t.x),0.,1.)); if(a>t.y){ v=mix(a1,a2,clamp((a-t.y)/max(.0001,t.z-t.y),0.,1.)); } if(a>t.z){ v=mix(a2,a3,clamp((a-t.z)/max(.0001,t.w-t.z),0.,1.)); } return v; }
vec3 fGo(vec3 v,vec4 g,float t){ if(g.w<.001){ return v*t+g.xyz*(.5*t*t); } vec3 e=g.xyz/g.w; return e*t+(v-e)*((1.-exp(-g.w*t))/g.w); }
vec3 fWay(vec3 v,vec4 g,float t){ if(g.w<.001){ return v+g.xyz*t; } vec3 e=g.xyz/g.w; return e+(v-e)*exp(-g.w*t); }
vec3 fUp(vec3 to,vec3 way){ vec3 c=cross(way,to); return c/max(.00001,length(c)); }
`;
/** how: where it stands (x: turned to us, or (1) drawn out along its way), how it turns over, how it swells. */
const BODY = `float a=clamp(t/LIFE,0.,1.); vec3 p=FROM+fGo(WAY,@grav,t); float sz=SIZE*fL(@sizeT,@sizeG,a)*(@swell.x+@swell.y*sqrt(a)); vec2 sc=SCALE; if(@how.y>.5){ sc.x=.28+.72*abs(cos(WHO*2.4+t*(4.+(WHO-7.*floor(WHO/7.))*2.2))); }
 vec2 c=(CORNER-vec2(.5,.5))*sz*sc; float an=TURN+SPIN*t; vec2 r=vec2(c.x*cos(an)-c.y*sin(an),c.x*sin(an)+c.y*cos(an)); vec3 v=(@view*vec4(p,1.)).xyz;
 if(@how.x>.5){ vec3 to=normalize(p-@eye); vec3 ax=fUp(to,fWay(WAY,@grav,t)); vec3 up=cross(to,ax); v=(@view*vec4(p+ax*r.x+up*r.y,1.)).xyz; }else{ v=v+vec3(r,0.); }
 vec4 col=fC(@colT,mix(@col0,@alt,SHADE),@col1,@col2,@col3,a);`;
const IN = { LIFE: 'a1.w', FROM: 'a0.xyz', WAY: 'a1.xyz', SIZE: 'a2.x', SCALE: 'a2.yz', TURN: 'a2.w', SPIN: 'a3.x', SHADE: 'a3.y', WHO: 'a3.z', CORNER: 'corner' };
const U = { view: 'mat4', projection: 'mat4', eye: 'vec3', now: 'float', grav: 'vec4', sizeT: 'vec4', sizeG: 'vec4', swell: 'vec2', how: 'vec2', colT: 'vec4', col0: 'vec4', alt: 'vec4', col1: 'vec4', col2: 'vec4', col3: 'vec4' };
const words = (s, web) => s.replace(/\b(LIFE|FROM|WAY|SIZE|SCALE|TURN|SPIN|SHADE|WHO|CORNER)\b/g, (_, k) => (web ? 'vertexInputs.' : '') + IN[k]).replace(/@(\w+)/g, (_, k) => (web ? 'uniforms.' : '') + k);
const lin = web => web ? 'pow(c.rgb,vec3f(2.2))' : 'pow(c.rgb,vec3(2.2))';
const GL_V = `precision highp float;attribute vec4 a0,a1,a2,a3;attribute vec2 corner;${Object.entries(U).map(([k, t]) => `uniform ${t} ${k};`).join('')}varying vec2 vUV;varying vec4 vC;${SUM}
void main(){ float t=now-a0.w; if(t<0.||t>=a1.w){ gl_Position=vec4(0.,0.,2.,1.); vUV=vec2(0.); vC=vec4(0.); return; } ${words(BODY, false)} vUV=corner; vC=vec4(col.rgb,max(0.,col.a)); gl_Position=projection*vec4(v,1.); }`;
const GL_F = `precision highp float;varying vec2 vUV;varying vec4 vC;uniform sampler2D pic;void main(){ vec4 c=texture2D(pic,vUV)*vC; gl_FragColor=vec4(${lin(false)},c.a); }`;
const TY = { mat4: 'mat4x4f', vec2: 'vec2f', vec3: 'vec3f', vec4: 'vec4f', float: 'f32' };
const WG_V = `attribute a0: vec4f;attribute a1: vec4f;attribute a2: vec4f;attribute a3: vec4f;attribute corner: vec2f;${Object.entries(U).map(([k, t]) => `uniform ${k}: ${TY[t]};`).join('')}varying vUV: vec2f;varying vC: vec4f;${wgsl(SUM)}
@vertex fn main(input: VertexInputs)->FragmentInputs { let t=uniforms.now-vertexInputs.a0.w; if(t<0.||t>=vertexInputs.a1.w){ vertexOutputs.position=vec4f(0.,0.,2.,1.); vertexOutputs.vUV=vec2f(0.); vertexOutputs.vC=vec4f(0.); }else{ ${words(wgsl(BODY), true)} vertexOutputs.vUV=vertexInputs.corner; vertexOutputs.vC=vec4f(col.rgb,max(0.,col.a)); vertexOutputs.position=uniforms.projection*vec4f(v,1.); } }`;
const WG_F = `varying vUV: vec2f;varying vC: vec4f;var picSampler: sampler;var pic: texture_2d<f32>;@fragment fn main(input: FragmentInputs)->FragmentOutputs { let c=textureSample(pic,picSampler,fragmentInputs.vUV)*fragmentInputs.vC; fragmentOutputs.color=vec4f(${lin(true)},c.a); }`;
let quad = null, sides = null;
const shape = () => { quad ||= new B.Buffer(engine, new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), false, 2); sides ||= engine.createIndexBuffer(new Uint16Array([0, 1, 2, 0, 2, 3])); return quad.createVertexBuffer('corner', 0, 2); };

export class Flung {
  /** cap: how many may be in the air at once (past that the oldest is given up). o: what B.ParticleSystem would be told, and drag: how the air slows it (per second); flips: it turns over as it goes; swell: [a, b]: its size is a + b times the root of its age. */
  constructor(name, cap, o, scene) {
    Object.assign(this, { name, cap, scene, flung: true, emitter: V3.Zero(), renderingGroupId: 0, layerMask: 0x0FFFFFFF, manualEmitCount: 0, blendMode: B.ParticleSystem.BLENDMODE_STANDARD, billboardMode: B.ParticleSystem.BILLBOARDMODE_ALL, gravity: V3.Zero(), drag: 0, flips: false, swell: [1, 0], jit: 0,
      minSize: 1, maxSize: 1, minLifeTime: 1, maxLifeTime: 1, minScaleX: 1, maxScaleX: 1, minScaleY: 1, maxScaleY: 1, minInitialRotation: 0, maxInitialRotation: 0, minAngularSpeed: 0, maxAngularSpeed: 0, particleTexture: null,
      color1: new B.Color4(1, 1, 1, 1), color2: new B.Color4(1, 1, 1, 1), colorDead: new B.Color4(0, 0, 0, 1) }, o);
    this.D = new Float32Array(cap * PER); this.now = 1; this.head = 0; this.top = 0; this.until = 0; this.lo = cap; this.hi = 0; this.frame = -1; this.sizes = []; this.colours = []; this.vbs = null; this.wraps = {}; this.slot = -1;
    const me = this; this.last = { set s(v) { if (me.slot >= 0) { me.D[me.slot * PER + 8] *= v; me.mark(me.slot); } } };
    this.q = { clear: () => this.reset(), reserve: () => null, take: () => null }; if (!globalThis.__HEADLESS) scene.particleSystems.push(this); }
  addSizeGradient(t, v) { this.sizes.push({ gradient: t, factor1: v }); this.sizes.sort((a, b) => a.gradient - b.gradient); return this; } getSizeGradients() { return this.sizes; } removeSizeGradient(t) { this.sizes = this.sizes.filter(g => g.gradient !== t); return this; }
  addColorGradient(t, c) { this.colours.push({ gradient: t, color1: c }); this.colours.sort((a, b) => a.gradient - b.gradient); return this; } getColorGradients() { return this.colours; } removeColorGradient(t) { this.colours = this.colours.filter(g => g.gradient !== t); return this; }
  mark(i) { if (i < this.lo) this.lo = i; if (i >= this.hi) this.hi = i + 1; }
  /** One goes off from x, y, z the way d goes (m/s); size: times its usual. */
  throw(x, y, z, d, size = 1) { const i = this.slot = this.head, D = this.D, life = between(this.minLifeTime, this.maxLifeTime); this.head = (i + 1) % this.cap; this.top = Math.max(this.top, i + 1); this.until = Math.max(this.until, this.now + life); let o = i * PER;
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = this.now; D[o + 4] = d.x; D[o + 5] = d.y; D[o + 6] = d.z; D[o + 7] = life; D[o + 8] = (this.sizes.length ? 1 : between(this.minSize, this.maxSize)) * size; D[o + 9] = between(this.minScaleX, this.maxScaleX); D[o + 10] = between(this.minScaleY, this.maxScaleY);
    D[o + 11] = between(this.minInitialRotation, this.maxInitialRotation); D[o + 12] = between(this.minAngularSpeed, this.maxAngularSpeed); D[o + 13] = die(); D[o + 14] = Math.floor(die() * 997); this.mark(i); return this.last; }
  get alive() { return this.until > this.now; }
  getActiveCount() { return this.alive ? this.top : 0; } getCapacity() { return this.cap; } get particles() { return []; }
  isStarted() { return true; } start() {} stop() {} isReady() { return !!this.particleTexture?.isReady() && this.wrap().effect.isReady(); } hasTexture(t) { return t === this.particleTexture; }
  reset() { this.D.fill(0); this.head = this.top = 0; this.until = 0; this.now = 1; this.lo = 0; this.hi = this.cap; }
  dispose() { const L = this.scene.particleSystems, i = L.indexOf(this); if (i >= 0) L.splice(i, 1); for (const v of this.vbs ? Object.values(this.vbs) : []) v.dispose(); this.vbs = null; this.buf?.dispose(); this.buf = null; }
  /** (asked by the scene before each picture) Its clock, by the frame. */
  animate() { const f = this.scene.getFrameId(); if (f === this.frame) return; this.frame = f; this.now += this.scene.getAnimationRatio() / 60;
    if (this.manualEmitCount > 0) { this.manualEmitCount = 0; this.throw(0, -500, 0, V3.ZeroReadOnly); }   // (rehearse.ts has one of everything drawn before a battle)
    if (!this.alive) { this.head = this.top = 0; if (this.now > 60) this.now = 1; } }
  wrap() { const id = engine.currentRenderPassId, had = this.wraps[id]; if (had) return had; const web = engine.isWebGPU, w = this.wraps[id] = new DrawWrapper(engine);
    w.setEffect(engine.createEffect(web ? { vertexSource: WG_V, fragmentSource: WG_F } : { vertexSource: GL_V, fragmentSource: GL_F }, { attributes: ['a0', 'a1', 'a2', 'a3', 'corner'], uniformsNames: Object.keys(U), uniformBuffersNames: [], samplers: ['pic'], defines: '', fallbacks: null, onCompiled: null, onError: null, ...(web ? { shaderLanguage: B.ShaderLanguage.WGSL } : {}) }, engine), ''); return w; }
  render() {
    if (!this.top || !this.alive || !this.isReady()) return 0; const w = this.wrap(), e = w.effect, { scene } = this, cam = scene.activeCamera;
    if (!this.vbs) { const b = this.buf = new B.Buffer(engine, this.D, true, PER, false, true); this.vbs = { corner: shape() }; for (let i = 0; i < 4; i++) this.vbs['a' + i] = b.createVertexBuffer('a' + i, i * 4, 4); this.lo = this.cap; this.hi = 0; }
    else if (this.hi > this.lo) { this.buf.updateDirectly(this.D.subarray(this.lo * PER, this.hi * PER), this.lo * PER); this.lo = this.cap; this.hi = 0; }
    engine.enableEffect(w); engine.setState(false); const v4 = (k, a) => e.setFloat4(k, a[0], a[1], a[2], a[3]), c4 = (k, c) => e.setFloat4(k, c.r, c.g, c.b, c.a), S = this.sizes, C = this.colours, four = (L, f) => [0, 1, 2, 3].map(i => f(L[Math.min(i, L.length - 1)], i >= L.length));
    e.setTexture('pic', this.particleTexture); e.setMatrix('view', scene.getViewMatrix()); e.setMatrix('projection', scene.getProjectionMatrix()); e.setVector3('eye', cam.globalPosition); e.setFloat('now', this.now); const g = this.gravity; e.setFloat4('grav', g.x, g.y, g.z, this.drag);
    v4('sizeT', S.length ? four(S, (q, past) => past ? 2 : q.gradient) : [0, 1, 2, 3]); v4('sizeG', S.length ? four(S, q => q.factor1) : [1, 1, 1, 1]); e.setFloat2('swell', this.swell[0], this.swell[1]); e.setFloat2('how', this.billboardMode === B.ParticleSystem.BILLBOARDMODE_STRETCHED ? 1 : 0, this.flips ? 1 : 0);
    if (C.length) { v4('colT', four(C, (q, past) => past ? 2 : q.gradient)); const at = four(C, q => q.color1); c4('col0', at[0]); c4('alt', at[0]); c4('col1', at[1]); c4('col2', at[2]); c4('col3', at[3]); }
    else { v4('colT', [0, 1, 2, 3]); c4('col0', this.color1); c4('alt', this.color2); c4('col1', this.colorDead); c4('col2', this.colorDead); c4('col3', this.colorDead); }
    engine.bindBuffers(this.vbs, sides, e); engine.setAlphaMode(this.blendMode === B.ParticleSystem.BLENDMODE_ADD ? B.Constants.ALPHA_ADD : B.Constants.ALPHA_COMBINE); engine.drawElementsType(B.Constants.MATERIAL_TriangleFillMode, 0, 6, this.top); engine.unbindInstanceAttributes(); engine.setAlphaMode(B.Constants.ALPHA_DISABLE); return this.top; }
}
