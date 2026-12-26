// @ts-nocheck
// Getting the graphics card ready for things before the player sees them.
//
// The first time anything is drawn, the card has to build a program for it (a "pipeline": shader, blending, vertex layout
// and the kind of picture it is drawn into, together). The browser builds it on the spot and the game stands still while it
// does; twenty at once is a freeze of seconds. Zooming in on a ship used to be the first time a good many were needed.
// warm() draws a set of meshes out of the player's sight, or before they have appeared, so everything they need is built.
//
// On WebGPU the programs are built aside meanwhile (hold): a draw whose program is missing is left out of that frame and
// its program ordered, instead of the frame waiting for it. WebGL builds its shaders in parallel by itself.
import { scene, engine } from '../game/core';
import { benchmark } from './benchmark';

let holding = false, inFrame = false, made = 0;
const pending = new Map(), SKIP = Symbol('no pipeline yet');   // (pipeline cache entry -> its order)

/** Babylon keeps no public hook for this: its cache of pipelines and its draw call, wrapped (package.json pins the version).
 *  If either is not where we expect, nothing is wrapped and pipelines are built on the spot, as before. */
function install() {
  const cache = engine._cacheRenderPipeline;
  if (!engine.isWebGPU || !cache?.preWarmPipeline || !cache._lookupRenderPipeline || !engine._draw) return;
  const get = cache.getRenderPipeline, draw = engine._draw;
  cache.getRenderPipeline = function (fill, effect, samples, textures = 0) {
    if (!holding || !inFrame) return get.call(this, fill, effect, samples, textures);
    const there = this._lookupRenderPipeline(fill, effect, samples > 1 ? 4 : 1, textures); if (there) return there;
    const entry = this._parameter.token;
    if (entry && pending.has(entry)) throw SKIP;
    const order = this.preWarmPipeline(fill, effect, samples, textures); if (!order) return get.call(this, fill, effect, samples, textures);
    made++; pending.set(entry, order); order.then(() => pending.delete(entry), () => pending.delete(entry));
    throw SKIP; };
  engine._draw = function (...a) { try { return draw.apply(this, a); } catch (e) { if (e !== SKIP) throw e; } };
  // only the battle's own frames: the raid shares this engine
  scene.onBeforeRenderObservable.add(() => { inFrame = true; }, undefined, true);
  scene.onAfterRenderObservable.add(() => { inFrame = false; });
}
install();

/** WebGPU gives a draw everything its shader reads in one bundle, and Babylon throws if a part of it was never handed over (a
 *  light or a picture that came or went while a new shader was still being built, as the game loads). That stopped the game with
 *  a wall of red text, some times and not others. Now that one thing is left out until the part is there: the bundle is looked
 *  up by what is in it, so once it is complete a new one is made. What was missing is named once in the console. */
function guard() {
  const cache = engine._cacheBindGroups; if (!engine.isWebGPU || !cache?.getBindGroups || !engine._draw) return;
  const get = cache.getBindGroups, draw = engine._draw, PART = Symbol('incomplete'), told = new Set(); let again = 0;
  const lacks = (pc, dc, mc) => { const c = pc.shaderProcessingContext;
    return [...c.bufferNames.filter(n => !dc.buffers[n]?.underlyingResource), ...c.textureNames.filter(n => !mc.textures[n]?.texture?._hardwareTexture?.view), ...c.samplerNames.filter(n => !mc.samplers[n]?.sampler)]; };
  cache.getBindGroups = function (pc, dc, mc) {
    let r, err; try { r = get.call(this, pc, dc, mc); } catch (e) { err = e; }
    if (!err && r.length === pc.shaderProcessingContext.bindGroupLayoutEntries.length) return r;
    const names = lacks(pc, dc, mc);
    const key = (engine._currentEffect?.key || '').slice(0, 60) + names; if (!told.has(key) && told.size < 20) { told.add(key); console.warn('Not drawn until it is complete: ' + (engine._currentEffect?.name?.vertexElement || engine._currentEffect?.name || 'a shader') + ' lacks ' + (names.join(', ') || err?.message)); }
    // (nothing missing that we can see: forget the half-made bundles, now and then, so that it is tried afresh)
    mc.isDirty = true; if (!names.length && performance.now() - again > 500) { again = performance.now(); cache.constructor.ResetCache?.(); }
    throw PART; };
  engine._draw = function (...a) { try { return draw.apply(this, a); } catch (e) { if (e !== PART) throw e; } };
}
guard();

/** Draw something with every program it lacks ordered, not waited for (the raid's scene: land/ahead.ts); waiting(): how many are still being built. */
export function aside(draw) { const h = holding, f = inFrame; holding = inFrame = true; try { draw(); } finally { holding = h; inFrame = f; } }
export const waiting = () => pending.size;

let busy = Promise.resolve();
/** Draw these meshes, wherever they are and at any distance, until nothing more has to be built for them; then put them
 *  back as they were. Waits its turn if another set is being drawn. Gives up at the time until() says (performance.now()),
 *  and what is left is built when it is first needed. */
export function warm(meshes, until = () => performance.now() + 4000) { return busy = busy.then(() => run(meshes, benchmark ? Infinity : until())).catch(e => console.warn('warm:', e)); }
function run(meshes, end) {
  if (globalThis.__HEADLESS || performance.now() > end) return;
  // shown for the drawing itself only, so whatever the game switches on or off between frames stands
  let was = [];
  const show = () => { was = []; for (const m of meshes) { if (m.isDisposed()) continue; was.push([m, m.isEnabled(false), m.isVisible, m.alwaysSelectAsActiveMesh]);
    if (!m.isEnabled(false)) m.setEnabled(true); m.isVisible = m.alwaysSelectAsActiveMesh = true; } };
  const hide = () => { for (const [m, on, vis, all] of was) { if (!on) m.setEnabled(false); m.isVisible = vis; m.alwaysSelectAsActiveMesh = all; } was = []; };
  // the full mesh even where it would be left out for its distance
  const lod = scene.customLODSelector, set = new Set(meshes); scene.customLODSelector = (m, c) => set.has(m) ? m : m.getLOD(c);
  holding = true; const t0 = performance.now(), first = made;
  return new Promise(done => {
    let calm = 0, n = 0, last = made; const before = scene.onBeforeRenderObservable.add(show);
    const after = scene.onAfterRenderObservable.add(() => { hide();
      calm = !pending.size && made === last && engine.areAllEffectsReady() ? calm + 1 : 0; last = made;
      n++; if (calm < 3 && performance.now() < end) return;
      scene.onBeforeRenderObservable.remove(before); scene.onAfterRenderObservable.remove(after);
      holding = false; scene.customLODSelector = lod; drawn(end).then(() => { if (import.meta.env.DEV) performance.measure('warm', { start: t0, detail: `${meshes.length} meshes ${n} frames ${made - first} programs` }); done(); }); }); });
}
/** When the graphics card has finished what it has been given so far (its frames lag behind ours, by seconds when it had
 *  much to build), or when the time is up. */
function drawn(end) {
  const late = end === Infinity ? new Promise(() => {}) : new Promise(r => setTimeout(r, Math.max(0, end - performance.now())));
  if (engine.isWebGPU) return Promise.race([late, engine._device.queue.onSubmittedWorkDone().catch(() => {})]);
  const gl = engine._gl; if (!gl?.fenceSync) return Promise.resolve();
  const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
  return Promise.race([late, new Promise(r => { const look = () => { if (gl.getSyncParameter(f, gl.SYNC_STATUS) === gl.SIGNALED) r(); else setTimeout(look, 15); }; look(); })]);
}
