// @ts-nocheck
// Image-based light from the sky and the sun's shadows.
// The sky dome is rendered once into a cube map that PBR materials (hulls, spars, sails) use for
// ambient light and reflections, so the ships take the same colours as the sky and sea around them.
// A cascaded shadow map from the sun lets sails shade the deck and hulls shade themselves.
import { Q, bindShadows } from '../render/quality';
import { warm } from '../render/warm';
import { B, V3, C3, scene } from './core';
import { sky } from './world';
import { hemi, sun, cam, gunCam } from './camera';
import { reapplyLight } from './light';
import { castsPosed } from './fleet';

export let shadows = null, probe = null;
let shipList = [], everyone = false;

/** The sun's shadows. The cascades near the camera are Babylon's: slices of the view, sharp close up. The last one takes
 *  everything beyond them, and is a box round every ship in the fight instead of a slice of the view, so it is the same
 *  picture wherever the camera stands: a ship's sails keep their shadows, unchanged, however far you pull back, and so do
 *  the enemy's. (The slices used to end at 600 m, and a ship stopped casting altogether 430 m from the camera, so her
 *  sails went from softly shaded to flat and bright as you zoomed out.)
 *  Each cascade draws only the ships that can throw a shadow into it; that pays for the far ones. */
const NEAR = { 2: [120], 3: [35, 215] };   // how far from the camera (m) each cascade but the last reaches, by how many there are
const HALF_RATE = 320;    // m
const ROUND = 24;         // the box grows and shrinks by steps (m), so its texels, and the shadows' edges, don't crawl
const _r = new V3(), _u = new V3(), _c = new V3(), _lo = new V3(), _hi = new V3();
class FleetShadows extends B.CascadedShadowGenerator {
  _splitFrustum() { super._splitFrustum(); const cam = this._getCamera(), near = NEAR[this._numCascades]; if (!cam || !near) return;
    const len = cam.maxZ - cam.minZ; let from = cam.minZ;
    for (let i = 0; i < this._numCascades; i++) { const to = near[i] ?? cam.maxZ, c = this._cascades[i];   // (the last: all the way out)
      c.prevBreakDistance = (from - cam.minZ) / len; c.breakDistance = (to - cam.minZ) / len;
      this._viewSpaceFrustumsZ[i] = to; this._frustumLengths[i] = to - from; from = to; } }
  _initializeShadowMap() { super._initializeShadowMap(); const map = this._shadowMap; if (!map) return;   // (made anew when its size changes)
    // (Babylon asks every mesh, every frame, how deep each cascade must be. The cascades' own depth will do)
    this.freezeShadowCastersBoundingInfo = true; this._shadowCastersBoundingInfo.reConstruct(new V3(-2e4, -2e4, -2e4), new V3(2e4, 2e4, 2e4));
    // the depth a shadow stands off what throws it, in metres: Babylon's own is a share of the cascade's depth, which here can be kilometres
    map.onBeforeRenderObservable.add(i => { const d = this._cascadeMaxExtents[i].z - this._cascadeMinExtents[i].z; this._bias = 2 * this.standOff(i) / d; });
    map.getCustomRenderList = (i, list, n) => this.castersIn(i, list, n); }
  /** The same for all but the nearest, so a sail is shaded alike in each; more only where the texels are coarse. */
  standOff(i) { const a = this._cascadeMinExtents[i], b = this._cascadeMaxExtents[i], w = Math.max(b.x - a.x, b.y - a.y);
    return Math.min(w * .002, Math.max(.35, .6 * w / this._mapSize)); }
  _computeMatrices() { if (shipList.length) this.measure(); super._computeMatrices(); }
  /** Where every ship stands across the sun's rays (x, y) and along them (z), and the box round them all. */
  measure() { const d = this._light.getShadowDirection(0); this.along = d.normalizeToNew();
    V3.CrossToRef(V3.UpReadOnly, this.along, _r); _r.normalize(); V3.CrossToRef(this.along, _r, _u);
    _lo.setAll(1e9); _hi.setAll(-1e9);
    for (const s of shipList) { const b = s._cast ??= {}; b.on = s.root.isEnabled(false); if (!b.on) continue;
      const p = s.root.position; b.r = reach(s.C); _c.set(p.x, p.y + s.C.flagY * .5, p.z); b.c = [V3.Dot(_c, _r), V3.Dot(_c, _u), V3.Dot(_c, this.along)];
      _lo.minimizeInPlaceFromFloats(b.c[0] - b.r, b.c[1] - b.r, b.c[2] - b.r); _hi.maximizeInPlaceFromFloats(b.c[0] + b.r, b.c[1] + b.r, b.c[2] + b.r); }
    if (_lo.x > _hi.x) { _lo.setAll(-50); _hi.setAll(50); }
    // with every ship far off (and so only in the last cascade) every other frame will do: none moves a texel in one
    const eye = this._getCamera().globalPosition, near = everyone || shipList.some(s => s._cast.on && V3.Distance(eye, s.root.position) < HALF_RATE), rate = near ? 1 : 2;
    if (this._shadowMap.refreshRate !== rate) this._shadowMap.refreshRate = rate; }
  _computeCascadeFrustum(i) {
    if (i < this._numCascades - 1 || !this.along) return super._computeCascadeFrustum(i);
    const half = k => Math.ceil((_hi[k] - _lo[k]) / 2 / ROUND) * ROUND, h = _c.set(half('x'), half('y'), half('z')), m = k => (_lo[k] + _hi[k]) / 2;
    this._cascadeMaxExtents[i].copyFrom(h); this._cascadeMinExtents[i].copyFrom(h).scaleInPlace(-1);
    this._frustumCenter[i].copyFrom(_r).scaleInPlace(m('x')).addInPlace(_u.scale(m('y'))).addInPlace(this.along.scale(m('z'))); }
  /** The meshes of the ships whose shadows can fall into cascade i, and whatever isn't a ship's (the men). None
   *  while no ship is at the depths it is for. The last leaves out what is too small to throw a shadow you could see there. */
  castersIn(i, list, n) { if (!this.along || everyone) return null;
    const c = this._frustumCenter[i], b = this._cascadeMaxExtents[i], far = i === this._numCascades - 1;
    const x = V3.Dot(c, _r), y = V3.Dot(c, _u), z = V3.Dot(c, this.along);
    const v = this._getCamera().getViewMatrix().m, from = i ? this._viewSpaceFrustumsZ[i - 1] - this._frustumLengths[i - 1] * this.cascadeBlendPercentage : 0, to = this._viewSpaceFrustumsZ[i];
    const deep = s => { const p = s.root.position; return v[2] * p.x + v[6] * (p.y + s.C.flagY * .5) + v[10] * p.z + v[14]; };
    const used = shipList.some(s => s._cast.on && deep(s) + s._cast.r > from && deep(s) - s._cast.r < to);
    for (const s of shipList) { const q = s._cast; q.in = used && q.on && (far || (Math.abs(q.c[0] - x) < b.x + q.r && Math.abs(q.c[1] - y) < b.y + q.r && q.c[2] - z < b.x + q.r)); }
    const out = (this.lists ??= [])[i] ??= []; out.length = 0;
    for (let k = 0; k < n; k++) { const m = list[k], s = m._ship; if ((!s || s._cast.in) && !(far ? m._fine : m._far)) out.push(m); }
    return out; }
}
/** A ship's timber throws its shadow as one piece (body.ts): this for the near cascades, its other (_far) for the last, without what would be lost in that one's texels. */
export const FINE = /_shade$/;
/** Tell the shadows whose mesh m is, and have it throw one and take them. */
export function joins(s, m) { m._ship = s; m._fine = FINE.test(m.name); m._far = /_shadeFar$/.test(m.name); addShadow(m); }
/** From the middle of a ship to the farthest of her (bowsprit, truck, a yard swung out), m. */
const reach = C => C._reach ??= Math.hypot((C.Z1 - C.Z0) * .5 + C.L * .25, C.flagY * .5) + 4;

export function setupLighting(ships) {
  // sky -> environment cube, prefiltered on the GPU for the roughness levels PBR needs
  probe = new B.ReflectionProbe('skyProbe', 128, scene, true, true);
  probe.renderList.push(sky); probe.cubeTexture.renderParticles = false;   // (smoke and spray were drawn into all six sides as well)
  probe.refreshRate = B.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  probe.cubeTexture.realTimeFiltering = true;
  probe.cubeTexture.realTimeFilteringQuality = B.Constants.TEXTURE_FILTERING_QUALITY_LOW;
  scene.environmentTexture = probe.cubeTexture;
  scene.environmentIntensity = .9;
  hemi.intensity = .18; // the old fill light now only lifts the StandardMaterial bits (flags, shot)
  reapplyLight();

  // sun shadows: sharp cascades near the camera, and the last one round every ship in the fight (FleetShadows)
  sun.position = sun.direction.scale(-400);
  const sg = new FleetShadows(Q.sea.seaShadow, sun);
  Object.assign(sg, { numCascades: Q.sea.cascades, stabilizeCascades: true, autoCalcDepthBounds: false,
    usePercentageCloserFiltering: true, filteringQuality: B.ShadowGenerator.QUALITY_MEDIUM, bias: .004, normalBias: .02, darkness: .25 });
  bindShadows(scene, sg, { cascades: false, size: 'seaShadow' });   // map size live; the cascade count at the next battle's start (battleShadows)
  sg.cascadeBlendPercentage = .1; shadows = castsPosed(sg);
  // The list of what casts must never be empty: Babylon compiles every material without shadows while it is, and marks
  // every mesh in the scene to be worked out again when the first caster arrives or the last one leaves, which stops the
  // game. One speck that is never drawn keeps it.
  const keep = new B.Mesh('shadowKeep', scene), vd = new B.VertexData();
  vd.positions = [0, 0, 0, 0, .01, 0, .01, 0, 0]; vd.indices = [0, 1, 2]; vd.normals = [0, 0, 1, 0, 0, 1, 0, 0, 1]; vd.applyToMesh(keep);
  keep.parent = ships[0].root; keep.isPickable = keep.isVisible = false; sg.getShadowMap().renderList.push(keep);
  for (const s of ships) for (const m of s.root.getChildMeshes(false)) if (m !== keep) joins(s, m);
  shipList = ships;
}
/** While on, every ship is drawn into every cascade (rehearse.ts: the first time a ship casts, more has to be built). */
export function allCast(on) { everyone = on; }
/** At the start of a battle (game.ts): take the quality level's number of cascades, if it has changed since the last. Every
 *  shadowed material needs new shaders for it, which stopped the game when it was done the moment quality dropped. */
export function battleShadows() {
  if (!shadows || shadows.numCascades === Q.sea.cascades) return;
  shadows.numCascades = Q.sea.cascades;
  warm(shipList.filter(s => !s.gone).flatMap(s => s.root.getChildMeshes(false)).filter(m => m.isEnabled(false) && m.getTotalVertices()));
}
/** What may cast the sun's shadow: not ropes (a line system's 1-px lines drawn into a 1024 shadow map come out as
 *  fat soft bars that lay a lattice over the sails), nor what is marked metadata.noShadow (pennant, ensign, jack). */
const casts = m => m.name !== 'shadowKeep' && !!m.getTotalVertices?.() && !(m instanceof B.LinesMesh) && !m.metadata?.noShadow && (!m._posed || !!m.metadata?.shade);

/** Cast and receive the sun's shadow (for meshes made after setup, e.g. sails rebuilt). */
export function addShadow(m) {
  if (!m.getTotalVertices?.() || m instanceof B.LinesMesh) return;
  if (casts(m)) shadows?.addShadowCaster(m, false); m.receiveShadows = true;
}
