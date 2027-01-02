// @ts-nocheck
// A ship's rigging: shrouds, stays, ratlines, the braces and sheets that move, and the ends that are left hanging when a mast goes, as
// one mesh of lines.
//
// What stands never moves against her and lies on the graphics card for good. Of what runs, the card is told only where each rope's two
// ends are (the third row of her place in fleet.ts). How dark a rope is and how it fades with distance is the same sum for every ship, so the card does that too.
import { B, V3, engine, scene } from './core';
import { ropeRow, fleetTex, touched, oneFor, keepPosed } from './fleet';
import { wgsl } from '../render/wgsl';

/** Kinds of rope, and where in the row the ends that hang loose begin: so many of them, of so many points. */
const KINDS = { standing: 0, running: 1, ratline: 2 }, LOOSE = 148; export const STRANDS = 12, KNOTS = 9;
// rope as a painter sees it: standing rigging tarred hemp (dark warm brown-grey, not black), running rigging untarred
// (a lighter buff-brown), ratlines thin and light. Lines are 1 px whatever the distance, so they fade with it: at 150 m
// and beyond the rig is a soft web, as in the paintings, not a hard black net.
// (the battle draws into a linear picture, so these are linear light: as painted colours they came out as pale string)
const SUM = `vec4 ropeC(float k){ if(k<.5){ return vec4(.034,.024,.015,.92); } if(k<1.5){ return vec4(.13,.09,.05,.85); } return vec4(.05,.036,.024,.5); }
vec4 ropeLit(float k,float far,vec3 light){ vec4 c=ropeC(k); return vec4(c.rgb*light,c.a*pow(clamp(1.2-far/350.,0.,1.),1.4)); }\n`;
// (a line is a pixel wide at any distance, so a far rig would read as a web far heavier than rope: it is gone by ~450 m. A rope whose end has no place (w 0) is not drawn.)
const GL_V = `precision highp float;attribute vec3 position;attribute float ropeAt;attribute vec2 fleetAt;uniform mat4 world,view,viewProjection;uniform vec3 eye,light;uniform highp sampler2D fleet;varying vec4 vC;varying float vD;
${SUM}void main(){ vec4 p=vec4(position,1.); if(ropeAt>3.5){ p=texelFetch(fleet,ivec2(int(position.x+.5),int(fleetAt.x+2.5)),0); } vec4 w=world*vec4(p.xyz,1.); gl_Position=viewProjection*w; if(p.w<.5){ gl_Position=vec4(0.,0.,2.,1.); }
 vC=ropeLit(mod(ropeAt+.5,4.)-.5,distance(eye,world[3].xyz),light); vD=length((view*w).xyz); }`;
const GL_F = `precision highp float;varying vec4 vC;varying float vD;uniform vec4 fog;void main(){ float f=clamp(exp(-vD*vD*fog.w*fog.w),0.,1.); gl_FragColor=vec4(mix(fog.rgb,vC.rgb,f),vC.a); }`;
const WG_V = `attribute position: vec3f;attribute ropeAt: f32;attribute fleetAt: vec2f;uniform world: mat4x4f;uniform view: mat4x4f;uniform viewProjection: mat4x4f;uniform eye: vec3f;uniform light: vec3f;var fleet: texture_2d<f32>;varying vC: vec4f;varying vD: f32;
${wgsl(SUM)}@vertex fn main(input: VertexInputs)->FragmentInputs { var p=vec4f(vertexInputs.position,1.); if(vertexInputs.ropeAt>3.5){ p=textureLoad(fleet,vec2i(i32(p.x+.5),i32(vertexInputs.fleetAt.x+2.5)),0); } let w=uniforms.world*vec4f(p.xyz,1.); vertexOutputs.position=uniforms.viewProjection*w; if(p.w<.5){ vertexOutputs.position=vec4f(0.,0.,2.,1.); }
 vertexOutputs.vC=ropeLit((vertexInputs.ropeAt+.5)%4.-.5,distance(uniforms.eye,uniforms.world[3].xyz),uniforms.light); vertexOutputs.vD=length((uniforms.view*w).xyz); }`;
const WG_F = `varying vC: vec4f;varying vD: f32;uniform fog: vec4f;@fragment fn main(input: FragmentInputs)->FragmentOutputs { let f=clamp(exp(-fragmentInputs.vD*fragmentInputs.vD*uniforms.fog.w*uniforms.fog.w),0.,1.); fragmentOutputs.color=vec4f(mix(uniforms.fog.rgb,fragmentInputs.vC.rgb,f),fragmentInputs.vC.a); }`;

/* Lines take no light, so a rope keeps its colour however dark it is. Light it as a thin cord lit from all round: half the
   sun plus the sky, relative to the day (so by day the ropes are as they were; at dusk, by night, in a storm, they darken
   with the ships instead of glowing; a lightning flash lights them with everything else). */
const DAY_ROPE = { r: 1 * 2.1 * .5 + .75 * .18, g: .86 * 2.1 * .5 + .85 * .18, b: .66 * 2.1 * .5 + 1 * .18 };
const LIGHT = new Map();   // (a scene's: the battle's, the raid's, whose lights on her are lsun and lshipfill)
export function ropeLight(stage) { let RL = LIGHT.get(stage); if (!RL) LIGHT.set(stage, RL = { r: 1, g: 1, b: 1, frame: -1 });
  const f = stage.getFrameId(); if (RL.frame === f) return RL; RL.frame = f;
  const s = RL.sun ||= stage.getLightByName('sun') || stage.getLightByName('lsun'), h = RL.hemi ||= stage.getLightByName('hemi') || stage.getLightByName('lshipfill');
  if (!s || !h) return RL; const si = s.isEnabled() ? s.intensity * .5 : 0, hi = h.isEnabled() ? h.intensity : 0;
  RL.r = Math.min(1.3, (s.diffuse.r * si + h.diffuse.r * hi) / DAY_ROPE.r); RL.g = Math.min(1.3, (s.diffuse.g * si + h.diffuse.g * hi) / DAY_ROPE.g);
  RL.b = Math.min(1.3, (s.diffuse.b * si + h.diffuse.b * hi) / DAY_ROPE.b); return RL; }

const mats = new Map(), _l = new V3(), _f = new B.Vector4();
/** Hemp, as this scene lights it: one material for all its ships. */
function hemp() { const had = mats.get(scene); if (had) return had; const stage = scene, web = engine.isWebGPU;
  const m = new B.ShaderMaterial('hemp', scene, web ? { vertexSource: WG_V, fragmentSource: WG_F } : { vertexSource: GL_V, fragmentSource: GL_F }, { attributes: ['position', 'ropeAt', 'fleetAt'], uniforms: ['world', 'view', 'viewProjection', 'eye', 'light', 'fog'], samplers: ['fleet'], needAlphaBlending: true, ...(web ? { shaderLanguage: B.ShaderLanguage.WGSL } : {}) });
  m.fillMode = B.Material.LineListDrawMode; m.setTexture('fleet', fleetTex()); let frame = -1;
  const light = () => { const cam = stage.activeCamera, f = stage.getFrameId(); if (!cam || f === frame) return; frame = f; const k = ropeLight(stage), c = stage.fogColor; m.setVector3('eye', cam.globalPosition); m.setVector3('light', _l.set(k.r, k.g, k.b)); m.setVector4('fog', _f.set(c.r, c.g, c.b, stage.fogDensity)); };
  stage.onBeforeDrawPhaseObservable.add(light); stage.onBeforeRenderObservable.add(light); mats.set(scene, m); return m; }

export class Ropes {
  constructor(s) { this.s = s; this.sets = []; this.run = 0; this.mesh = null; this.hidden = false; }
  /** Ropes that stand: lines, each a row of points in her own frame. Returns what falling.ts knows them by. */
  stand(lines, kind) { const r = { lines, kind: KINDS[kind], from: 0 }; this.sets.push(r); return r; }
  /** All is rigged, with n ropes that run: make the mesh. */
  rig(n) { const { s } = this, P = [], K = [], I = []; this.run = n; if (n * 2 > LOOSE) throw new Error('ropes: too many that run');
    for (const r of this.sets) { r.from = P.length / 3; for (const l of r.lines) { l.forEach((p, i) => { if (i) I.push(P.length / 3 - 1, P.length / 3); P.push(p.x, p.y, p.z); K.push(r.kind); }); } }
    const ends = (from, n, kind) => { for (let i = 0; i < n; i++) { if (i) I.push(P.length / 3 - 1, P.length / 3); P.push(from + i, 0, 0); K.push(4 + kind); } };
    for (let i = 0; i < n; i++) ends(i * 2, 2, KINDS.running); for (let i = 0; i < STRANDS; i++) ends(LOOSE + i * KNOTS, KNOTS, KINDS.standing);
    const m = this.mesh = new B.Mesh(s.o.id + 'ropes', scene), d = new B.VertexData(); d.positions = P; d.indices = I; d.applyToMesh(m, true); m.setVerticesData('ropeAt', K, false, 1); m.setVerticesBuffer(oneFor(s.row));
    const C = s.C, far = C.L * .35 + 8; m.setBoundingInfo(new B.BoundingInfo(new V3(-far, -3, C.Z0 - 12), new V3(far, C.flagY + 6, C.Z1 + C.L * .35 + 4)));
    m.parent = s.root; m.isPickable = false; m.metadata = { noShadow: true }; m._ropes = true; if (!globalThis.__HEADLESS) m.material = hemp(); keepPosed(scene); return this; }
  /** Where the ropes that run are: both ends of each, in her own frame, one after another; null: nowhere to be seen. off(i): this one is gone. */
  ends(P, off) { const T = ropeRow(this.s.row); for (let i = 0, o = 0; i < this.run * 2; i++) { const t = i * 4; if (!P || off(i >> 1)) { T[t + 3] = 0; o += 3; continue; } T[t] = P[o++]; T[t + 1] = P[o++]; T[t + 2] = P[o++]; T[t + 3] = 1; } touched(); }
  /** What hangs loose: n ropes, KNOTS points to each. */
  loose(P, n) { const T = ropeRow(this.s.row); for (let i = 0; i < STRANDS * KNOTS; i++) { const t = (LOOSE + i) * 4, on = i < n * KNOTS; if (on) { T[t] = P[i * 3]; T[t + 1] = P[i * 3 + 1]; T[t + 2] = P[i * 3 + 2]; } T[t + 3] = on ? 1 : 0; } touched(); }
  /** Set r lies otherwise now (pos: all its points). */
  redo(r, pos) { const b = this.mesh.getVertexBuffer('position'); b.updateDirectly(pos, r.from * 3); }
}
