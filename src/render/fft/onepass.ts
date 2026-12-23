// @ts-nocheck
// The sea's waves for one frame, in one compute pass. fft.ts works a transform out one butterfly step at a time, and does the
// four transforms each size of wave needs one after another; with the smaller copies of the pictures (mips) drawn one by one,
// that made some 220 compute passes, as many bind groups and 42 to 48 render passes a frame. Here the four go side by side, two
// to a picture, through steps that share one pass and bind groups made once, and the last step writes the finished pictures: 75
// dispatches at 256 x 256. The sums, and the order they are done in, are the same (timeDependentSpectrum, fftInverseFFT,
// fftInverseFFT2, fftInverseFFT3 and wavesTexturesMerger.wgsl), so the sea is too: dev/fft.html holds one against the other.

const COMMON = /* wgsl */`
fn mul(a: vec2f, b: vec2f) -> vec2f { return vec2f(a.r * b.r - a.g * b.g, a.r * b.g + a.g * b.r); }
// (each vec4 holds two complex numbers, one of each of two transforms)
fn join(p: vec4f, q: vec4f, w: vec2f) -> vec4f { return vec4f(p.xy + mul(w, q.xy), p.zw + mul(w, q.zw)); }
struct Frame { time: f32, lambda: f32, dt: f32, pad: f32 };
`;
const START = COMMON + /* wgsl */`
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var H0: texture_2d<f32>;
@group(0) @binding(2) var waves: texture_2d<f32>;
@group(0) @binding(3) var out0: texture_storage_2d<rgba32float, write>;
@group(0) @binding(4) var out1: texture_storage_2d<rgba32float, write>;
@compute @workgroup_size(8, 8, 1)
fn start(@builtin(global_invocation_id) id: vec3u) {
  let at = id.xy;
  let wave = textureLoad(waves, at, 0); let phase = wave.w * frame.time; let e = vec2f(cos(phase), sin(phase));
  let h0 = textureLoad(H0, at, 0);
  let h = mul(h0.xy, e) + mul(h0.zw, vec2f(e.x, -e.y)); let ih = vec2f(-h.y, h.x);
  let dx = ih * wave.x * wave.y; let dy = h; let dz = ih * wave.z * wave.y;
  let dxdx = -h * wave.x * wave.x * wave.y; let dydx = ih * wave.x; let dzdx = -h * wave.x * wave.z * wave.y;
  let dydz = ih * wave.z; let dzdz = -h * wave.z * wave.z * wave.y;
  textureStore(out0, at, vec4f(dx.x - dz.y, dx.y + dz.x, dy.x - dzdx.y, dy.y + dzdx.x));
  textureStore(out1, at, vec4f(dydx.x - dydz.y, dydx.y + dydz.x, dxdx.x - dzdz.y, dxdx.y + dzdz.x));
}`;
const STEP = COMMON + /* wgsl */`
struct Step { step: u32, down: u32 };   // which step; along the rows, or down the columns
@group(0) @binding(0) var<uniform> S: Step;
@group(0) @binding(1) var twiddle: texture_2d<f32>;   // (step, place): the factor and the two places it joins
@group(0) @binding(2) var in0: texture_2d<f32>;
@group(0) @binding(3) var in1: texture_2d<f32>;
@group(0) @binding(4) var out0: texture_storage_2d<rgba32float, write>;
@group(0) @binding(5) var out1: texture_storage_2d<rgba32float, write>;
@compute @workgroup_size(8, 8, 1)
fn step1(@builtin(global_invocation_id) id: vec3u) {
  let at = id.xy; let down = S.down == 1u;
  let d = textureLoad(twiddle, vec2u(S.step, select(at.x, at.y, down)), 0); let w = vec2f(d.r, -d.g); let n = vec2u(d.ba);
  let i = select(vec2u(n.x, at.y), vec2u(at.x, n.x), down); let j = select(vec2u(n.y, at.y), vec2u(at.x, n.y), down);
  textureStore(out0, at, join(textureLoad(in0, i, 0), textureLoad(in0, j, 0), w));
  textureStore(out1, at, join(textureLoad(in1, i, 0), textureLoad(in1, j, 0), w));
}`;
const FINISH = COMMON + /* wgsl */`
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var twiddle: texture_2d<f32>;
@group(0) @binding(2) var in0: texture_2d<f32>;
@group(0) @binding(3) var in1: texture_2d<f32>;
@group(0) @binding(4) var before: texture_2d<f32>;
@group(0) @binding(5) var displacement: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var derivatives: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var turbulence: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8, 1)
fn finish(@builtin(global_invocation_id) id: vec3u) {
  let at = id.xy; let d = textureLoad(twiddle, vec2u(textureDimensions(twiddle).x - 1u, at.y), 0); let w = vec2f(d.r, -d.g); let n = vec2u(d.ba);
  let sign = 1. - 2. * f32((at.x + at.y) % 2u);
  let p = join(textureLoad(in0, vec2u(at.x, n.x), 0), textureLoad(in0, vec2u(at.x, n.y), 0), w) * sign;
  let q = join(textureLoad(in1, vec2u(at.x, n.x), 0), textureLoad(in1, vec2u(at.x, n.y), 0), w) * sign;
  let DxDz = p.xy; let DyDxz = p.zw; let DyxDyz = q.xy; let DxxDzz = q.zw; let L = frame.lambda;
  textureStore(displacement, at, vec4f(L * DxDz.x, DyDxz.x, L * DxDz.y, 0.));
  textureStore(derivatives, at, vec4f(DyxDyz.x, DyxDyz.y, DxxDzz.x * L, DxxDzz.y * L));
  // how far the surface has folded, and what is left of earlier folds (see wavesTexturesMerger.wgsl)
  let jacobian = (1. + L * DxxDzz.x) * (1. + L * DxxDzz.y) - L * L * DyDxz.y * DyDxz.y;
  let old = textureLoad(before, at, 0);
  let turb = min(jacobian, old.r + frame.dt * .5 / max(jacobian, .5));
  let was = old.g;
  let slow = max(select(min(jacobian, was + frame.dt * (.13 + .5 * max(.8 - was, 0.))), jacobian, was == 0.), .001);
  textureStore(turbulence, at, vec4f(turb, slow, (1. - slow) * (1. - slow), 1.));
}`;
// the next smaller copy of both pictures: the mean of each four
const HALVE = /* wgsl */`
@group(0) @binding(0) var p: texture_2d<f32>;
@group(0) @binding(1) var q: texture_2d<f32>;
@group(0) @binding(2) var pOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var qOut: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8, 1)
fn halve(@builtin(global_invocation_id) id: vec3u) {
  let at = id.xy; if (any(at >= textureDimensions(pOut))) { return; }
  let c = at * 2u; let x = vec2u(1u, 0u); let y = vec2u(0u, 1u);
  textureStore(pOut, at, (textureLoad(p, c, 0) + textureLoad(p, c + x, 0) + textureLoad(p, c + y, 0) + textureLoad(p, c + x + y, 0)) * .25);
  textureStore(qOut, at, (textureLoad(q, c, 0) + textureLoad(q, c + x, 0) + textureLoad(q, c + y, 0) + textureLoad(q, c + x + y, 0)) * .25);
}`;

const gpu = t => t.getInternalTexture()._hardwareTexture.underlyingResource;
const level = (t, i) => t.createView({ dimension: '2d', baseMipLevel: i, mipLevelCount: 1 });

export class OnePass {
  static fits(engine, size) { return Number.isInteger(Math.log2(size)) && !!engine._device && !!engine._endCurrentRenderPass; }
  constructor(engine, size, fft, cascades) {
    this.engine = engine; this.size = size; this.fft = fft; this.cascades = cascades; this.sets = null; this.ready = false;
    const d = this.device = engine._device, U = GPUBufferUsage;
    const make = (label, code, entryPoint, entries) => { const layout = d.createBindGroupLayout({ entries: entries.map((e, binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, ...e })) }), module = d.createShaderModule({ label, code });
      return d.createComputePipelineAsync({ label, layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }), compute: { module, entryPoint } }).then(pipeline => ({ pipeline, layout })); };
    const uni = { buffer: { type: 'uniform' } }, tex = { texture: { sampleType: 'unfilterable-float' } }, to = format => ({ storageTexture: { access: 'write-only', format } }), mid = to('rgba32float'), out = to('rgba16float');
    Promise.all([make('sea start', START, 'start', [uni, tex, tex, mid, mid]), make('sea step', STEP, 'step1', [uni, tex, tex, tex, mid, mid]),
      make('sea finish', FINISH, 'finish', [uni, tex, tex, tex, tex, out, out, out]), make('sea mips', HALVE, 'halve', [tex, tex, out, out])])
      .then(p => { [this.start, this.step, this.finish, this.halve] = p; this.ready = true; }).catch(e => { console.warn('The sea goes step by step:', e); this.failed = true; });
    // what the steps hand on to one another, there and back; one size of wave after another uses them
    this.mid = [0, 1, 2, 3].map(i => d.createTexture({ label: 'sea step ' + i, size: [size, size], format: 'rgba32float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }));
    const n = Math.log2(size); this.which = Array.from({ length: 2 * n - 1 }, (_, i) => { const b = d.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST }); d.queue.writeBuffer(b, 0, new Uint32Array([i % n, i < n ? 0 : 1])); return b; });
    this.frame = new Float32Array(4); this.uniforms = cascades.map((_, i) => d.createBuffer({ label: 'sea frame ' + i, size: 16, usage: U.UNIFORM | U.COPY_DST }));
  }
  /** Everything bound once, for as long as the pictures stay the ones they were (they are made again if the browser loses the graphics card). */
  bind() {
    const d = this.device, group = (p, r) => d.createBindGroup({ layout: p.layout, entries: r.map((resource, binding) => ({ binding, resource })) }), twiddle = gpu(this.fft.twiddles).createView();
    const v = this.mid.map(t => t.createView()), pair = [v.slice(0, 2), v.slice(2)];
    this.steps = this.which.map((buffer, i) => group(this.step, [{ buffer }, twiddle, ...pair[i & 1], ...pair[1 - (i & 1)]]));
    this.sets = this.cascades.map((c, i) => { const T = c.pictures(), disp = gpu(T.displacement), der = gpu(T.derivatives), turb = [gpu(T.turbulence), gpu(T.turbulence2)], u = { buffer: this.uniforms[i] };
      return { key: disp, start: group(this.start, [u, gpu(T.h0).createView(), gpu(T.waves).createView(), ...pair[0]]),
        // the folding is read from one picture and written to the other, turn about
        turns: [0, 1].map(k => ({ finish: group(this.finish, [u, twiddle, ...pair[this.which.length & 1], level(turb[k], 0), level(disp, 0), level(der, 0), level(turb[1 - k], 0)]),
          mips: Array.from({ length: Math.min(der.mipLevelCount, turb[0].mipLevelCount) - 1 }, (_, m) => group(this.halve, [level(der, m), level(turb[1 - k], m), level(der, m + 1), level(turb[1 - k], m + 1)])) })) }; });
  }
  /** Work the waves out for this time. False if it can't be done this way at all (true, and nothing done, while the programs are still being built). */
  run(time) {
    if (!this.ready || !this.fft.prepared()) return !this.failed;
    const e = this.engine, N = this.size, n = Math.ceil(N / 8); if (!this.sets || this.sets[0].key !== gpu(this.cascades[0].pictures().displacement)) this.bind();
    const dt = Math.min(.5, e.getDeltaTime() / 1000);
    e._endCurrentRenderPass(); const pass = e._renderEncoder.beginComputePass({ label: 'sea' });
    this.cascades.forEach((c, i) => { const set = this.sets[i], turn = set.turns[c.turnAbout() ? 0 : 1];
      this.frame[0] = time; this.frame[1] = c.lambda; this.frame[2] = dt; this.device.queue.writeBuffer(this.uniforms[i], 0, this.frame);
      pass.setPipeline(this.start.pipeline); pass.setBindGroup(0, set.start); pass.dispatchWorkgroups(n, n);
      pass.setPipeline(this.step.pipeline); for (const g of this.steps) { pass.setBindGroup(0, g); pass.dispatchWorkgroups(n, n); }
      pass.setPipeline(this.finish.pipeline); pass.setBindGroup(0, turn.finish); pass.dispatchWorkgroups(n, n);
      pass.setPipeline(this.halve.pipeline); turn.mips.forEach((g, m) => { const k = Math.ceil((N >> (m + 1)) / 8); pass.setBindGroup(0, g); pass.dispatchWorkgroups(k, k); }); });
    pass.end(); return true;
  }
  dispose() { for (const t of this.mid) t.destroy(); for (const b of [...this.uniforms, ...this.which]) b.destroy(); }
}
