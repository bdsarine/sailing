// @ts-nocheck
// The ship in the raid's picture: the naval battle's own ship, built by the battle's own code (game/ship.ts makeShip, rig.ts,
// schooner.ts, model.ts, materials.ts) for the raid's scene: change a ship there and it changes in both. She wears the
// player's paint and colours, and shares with the battle's ship what is heavy: the model's geometry and textures on the
// graphics card, her sails' painted cloth, shot holes and all, and what shot has done to her side. So there is nothing to load when a raid begins.
//
// What is the raid's own: the light (the raid's sun, and a picture of its sky for the shade and the shine), the wind she
// trims her sails to, and that at anchor her canvas is furled along her yards and booms (s.stow) instead of gone.
import { B, V3, C3, D2R, onStage } from '../game/core';
import { P, makeShip, showShip } from '../game/ship';
import { dressFrom, loadModel, hullOf } from '../game/model';
import { SHIP as HERS } from './sim';
import { matchSpars } from '../game/falling';

/** Metres she is set down by, against the battle's waterline (vessel.ts deckAt counts it in; the boats and men go by it). */
export const SET_DOWN = .1;
/** The sky's light on her from all round, and the sun's against the battle's own (the raid's sun is weaker, its picture brighter). */
const FILL = .32, SUN_K = 1.25, SAIL_K = .72;
/** Parts too small, or too close against the planking, for their own shadow to be seen from the raid's camera. */
const FINE = /_(iron|dark|glass|gilt|frieze|blue|port_red|hull_(bottom|black|inner))$/;

const PIVOTS = ['mainPivot', 'topPivot', 'forePivot', 'mizPivot', 'mizTopPivot'];
/** What a rig remembers from frame to frame, in short rows of numbers (how far each sail is up, how it bellies, how the yards are braced), from a to b, a ship of the same class. */
function numbers(a, b) { if (a && b) for (const k in a) { if (OWN.includes(k)) continue; const p = a[k], q = b[k]; if (p && q && p !== q && typeof p[0] === 'number' && p.length === q.length && p.length <= 12) for (let i = 0; i < p.length; i++) q[i] = p[i]; } }
const OWN = ['load', 'warnAt'];
/** of: the battle's ship it is, hers (P) unless another's (offing.ts); lit: { probe, fill }, the light of hers, for the others to share. */
export function raidShip({ scene, sky, hemi, node, windTo, flat, caster, of = () => P, lit = null, day = null }) {
  const own = !lit, SHIP = own ? HERS : { get kind() { return of().C.kind; }, get C() { return of().C; }, halfW: z => { const C = of().C; return C.halfW(Math.max(-1, Math.min(1, C.sAt(z)))); } };
  let sunlit = [], lampK = 1;
  const lamp = () => { const k = day ? day.shipK : 1; if (Math.abs(k - lampK) < .02) return; lampK = k; for (const [m, v] of sunlit) m.directIntensity = v * k; };
  let kind = null, turn = 0, s = null, made = [], set = 0, under = false;
  // men stand on the planks as drawn: her deck's height a metre at a time, in her own frame
  let z0 = 0, deck = new Float32Array(1), walkX = new Float32Array(1).fill(99), walkY = new Float32Array(1), measured = false;
  const air = { t: 0, windTo: new V3() };
  // her shadow falls on herself and the water beside her, so it is drawn only while she is in the picture
  let casts = [], casting = false;
  function cast(on) { if (on === casting) return; casting = on; for (const m of casts) caster(m, on); }
  function inSight(S) {
    const r = s.C.L * .62, P = scene.frustumPlanes; if (!P) return true;
    for (const p of P) if (p.normal.x * S.x + p.normal.y * 12 + p.normal.z * S.z + p.d < -r) return false;
    return true;
  }

  /* the raid's sky, as her materials' light from all round and their reflections (as lighting.ts does for the battle) */
  const probe = lit?.probe || new B.ReflectionProbe('lskyProbe', 128, scene, true, true);
  if (own) probe.renderList.push(sky); probe.cubeTexture.renderParticles = false;
  probe.refreshRate = B.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  probe.cubeTexture.realTimeFiltering = true; probe.cubeTexture.realTimeFilteringQuality = B.Constants.TEXTURE_FILTERING_QUALITY_LOW;

  // and as the light in the shade: the town's fill light is far stronger than the battle's (light.ts hemi) and would wash
  // her flat, so she has one of her own instead, sky above and sea below
  const fill = lit?.fill || new B.HemisphericLight('lshipfill', new V3(0, 1, 0), scene); if (own) { fill.intensity = FILL; fill.diffuse = new C3(.74, .84, 1); fill.groundColor = new C3(.2, .25, .27); }
  if (own) fill.includedOnlyMeshes.push(new B.TransformNode('lshipfillNone', scene));   // (an empty list would mean everything)

  /** Her deck, metre by metre: the highest upward-facing surface of her hull inside the bulwarks, close to her class's own
   *  deck line (so a rail, gangway, boat skid or grating is never taken for it); her class's line where none is found. */
  function measure(C) {
    const sloop = C.kind === 'sloop', lim = z => Math.max(C.Z0 + .3, Math.min(C.Z1 - .3, z)), v = new V3();
    z0 = Math.max(10, Math.ceil(-C.Z0) + 2); deck = new Float32Array(Math.max(24, z0 + Math.ceil(C.Z1) + 3)); measured = false;
    for (let k = 0; k < deck.length; k++) deck[k] = sloop ? 1.1 : C.deckAt(lim(k - z0 + .5));
    const hull = hullOf(C); if (!hull) return;
    const got = new Float32Array(deck.length).fill(-1), o = hull.origin;
    for (const m of hull.meshes) { const p = m.getVerticesData('position'), n = m.getVerticesData('normal'); if (!p || !n) continue;
      for (let i = 0; i < p.length; i += 3) { if (n[i + 1] / (Math.hypot(n[i], n[i + 1], n[i + 2]) || 1) < .85) continue;
        v.set(p[i] + o.x, p[i + 1] + o.y, p[i + 2] + o.z);
        if (sloop) { if (Math.abs(v.x) > 1.6 || v.y > 2) continue; }
        else { const d0 = C.deckAt(lim(v.z)); if (Math.abs(v.x) > SHIP.halfW(v.z) - .45 || v.y > d0 + .2 || v.y < d0 - .5) continue; }
        const k = Math.floor(v.z + z0); if (k >= 0 && k < deck.length && v.y > got[k]) got[k] = v.y; } }
    if (sloop) { let last = got.find(q => q > 0) ?? -1; for (let k = 0; k < deck.length; k++) { if (got[k] > 0) last = got[k]; if (last > 0) deck[k] = last; } }
    else for (let k = 0; k < deck.length; k++) { const z = k - z0 + .5; if (got[k] > 0 && z > C.Z0 + .5 && z < C.Z1 - .5) deck[k] = got[k]; }
    measured = got.some(q => q > 0);
  }
  /** The great ships' gangways, the planked walks down each side of the waist: where each begins (walkX, out from her middle)
   *  and how high it lies, metre by metre. Men at her side stand on them, not under them. */
  function measureWalks(C) {
    walkX = new Float32Array(deck.length).fill(99); walkY = new Float32Array(deck.length);
    const inv = s.root.computeWorldMatrix(true).clone().invert(), v = new V3();
    for (const m of s.root.getChildMeshes(false)) { if (!/_static_deck$/.test(m.name)) continue;
      const p = m.getVerticesData('position'), ix = m.getIndices(), M = m.computeWorldMatrix(true).multiply(inv), q = new Float32Array(p.length);
      for (let i = 0; i < p.length; i += 3) { V3.TransformCoordinatesFromFloatsToRef(p[i], p[i + 1], p[i + 2], M, v); q[i] = v.x; q[i + 1] = v.y; q[i + 2] = v.z; }
      for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
        const x0 = Math.min(q[a], q[b], q[c]), x1 = Math.max(q[a], q[b], q[c]), y = Math.max(q[a + 1], q[b + 1], q[c + 1]);
        if (x0 < 1.5 || x1 - x0 < .35 || y - Math.min(q[a + 1], q[b + 1], q[c + 1]) > .12) continue;
        const k0 = Math.max(0, Math.round(Math.min(q[a + 2], q[b + 2], q[c + 2]) + z0)), k1 = Math.min(deck.length, Math.round(Math.max(q[a + 2], q[b + 2], q[c + 2]) + z0));
        for (let k = k0; k < k1; k++) { const up = y - deck[k]; if (up < .9 || up > 3) continue; if (x0 < walkX[k]) walkX[k] = x0; if (y > walkY[k]) walkY[k] = y; } } }
  }
  function clear() {
    if (!s) return;
    cast(false); casts = [];
    for (const m of s.root.getChildMeshes(false)) { for (const list of [hemi.excludedMeshes, fill.includedOnlyMeshes]) { const i = list.indexOf(m); if (i >= 0) list.splice(i, 1); } }
    s.root.dispose(false, false); s = null; for (const m of made) m.dispose(); made = [];
  }
  function build(C) {
    clear(); if (own) measure(C);
    const O = of(), m0 = scene.materials.length, t0 = scene.textures.length;
    s = onStage(scene, () => { const q = makeShip({ ...O.o, id: own ? 'lship' : 'l' + O.o.id, cls: C, x: 0, z: 0, hdg: 0, air, cloth: O.sm, wounds: O.C === C ? O.wounds : null }); dressFrom(q); matchSpars(q, O); return q; });   // (without the spars she has lost)
    // (the pennant's material, and a stump's, are made once for good: rig.ts, wreckage.ts)
    made = [...scene.materials.slice(m0), ...scene.textures.slice(t0)].filter(m => !/^(pennant|stump)/.test(m.name));
    if (own) measureWalks(C);
    s.root.parent = node; s.stow = own; under = false; set = 0;
    s.hoist.fill(0); if (s.R) s.R.H.fill(0); s.sail = 0;
    const done = new Set(); sunlit = []; lampK = 1;
    for (const m of s.root.getChildMeshes(false)) { m.isPickable = false; const pbr = m.material instanceof B.PBRMaterial;
      if (pbr) { hemi.excludedMeshes.push(m); fill.includedOnlyMeshes.push(m);
        if (!done.has(m.material)) { done.add(m.material); m.material.reflectionTexture = probe.cubeTexture; sunlit.push([m.material, m.material.directIntensity * (m.material.sailWrap ? SAIL_K : SUN_K)]); m.material.directIntensity = sunlit[sunlit.length - 1][1]; if (m.material.sailWrap) m.material.environmentIntensity *= SAIL_K; } }
      if (m.getTotalVertices() && !(m instanceof B.LinesMesh)) { m.receiveShadows = true; if (!m.metadata?.noShadow && !FINE.test(m.material?.name) && !/_guns_/.test(m.name)) casts.push(m); } }
    cast(true);
    // where the sea is a flat clear sheet (WebGL) her pale bottom would shine up through it
    if (flat) for (const m of done) if (/_hull_bottom$/.test(m.name)) m.albedoColor = new C3(.03, .12, .15).toLinearSpace();
    showShip(s, .1);   // (furled, before she is seen)
    // everything she is drawn with, built behind the curtain
    // (a material at a time, with a breath between: all at once they stop the game for a quarter of a second, and you may be sailing in)
    { const seen = new Set(), L = s.root.getChildMeshes(false).filter(m => m.material && m.getTotalVertices() && !seen.has(m.material) && seen.add(m.material)), me = s;
      const next = () => { const m = L.shift(); if (!m || s !== me) return; if (!m.isDisposed()) m.material.forceCompilationAsync(m).catch(() => {}); setTimeout(next, 45); }; next(); }
  }
  return {
    get ship() { return s; }, node, probe, fill, clear,
    /** Her deck at lz, lx out from her middle (her own frame), or null until it is known. */
    deckAt(lz, lx = 0) {
      if (!measured) return null;
      const k = Math.max(0, Math.min(deck.length - 1, Math.floor(lz + z0))), y = deck[k], a = Math.abs(lx) - walkX[k] + .3;   // (up the last step onto the gangway)
      return a > 0 ? y + (walkY[k] - y) * Math.min(1, a / .4) : y;
    },
    /** Where her gangway begins at lz, out from her middle (99: she has none there). */
    walkAt: lz => walkX[Math.max(0, Math.min(walkX.length - 1, Math.floor(lz + z0)))] ?? 99,
    /** The ship for this raid (vessel.ts SHIP): built again only when it is another class. */
    load() {
      if (kind === SHIP.kind) { matchSpars(s, of()); return; } kind = SHIP.kind; const my = ++turn, C = SHIP.C;
      if (hullOf(C)) { build(C); return; }
      // (the battle has every class it uses; this is for a model that would not load then)
      clear(); measure(C); loadModel(C).then(() => { if (my === turn) build(C); }, e => console.warn('Raid ship model not loaded:', e));
    },
    /** Her canvas as it is on the battle's ship (O), or (back) that ship's as it is here. */
    trim(O, back) { if (!s || !O) return; const a = back ? s : O, b = back ? O : s; for (const k of PIVOTS) if (a[k] && b[k]) { b[k].rotation.y = a[k].rotation.y; }
      numbers(a, b); numbers(a.R, b.R); numbers(a.RS, b.RS); if (a.hoist && b.hoist) for (let i = 0; i < b.hoist.length; i++) b.hoist[i] = a.hoist[i] ?? b.hoist[i];
      if (a.R?.H && b.R?.H) for (let i = 0; i < b.R.H.length; i++) b.R.H[i] = a.R.H[i]; if (own) { b.sail = a.sail; if (back) O.stow = true; else { under = O.sail > 0; set = under ? 1 : 0; } } },
    /** Every frame, for a ship of the battle's (offing.ts): her sails to the wind that blows. */
    sail(dt, t) { if (!s) return; matchSpars(s, of()); lamp(); air.t = t; air.windTo.copyFrom(windTo); showShip(s, Math.min(.1, dt), .9); },
    /** Every frame, once she has been placed (node): S is the simulation's ship, t the picture's clock. */
    step(dt, t, S) {
      if (day && own) { const h = day.fillK; fill.intensity = FILL * Math.pow(h[0], 1.5); fill.diffuse.copyFrom(hemi.diffuse); fill.groundColor.copyFrom(hemi.groundColor).scaleInPlace(.55); }
      if (!s) return;
      if (S.helm) matchSpars(s, of()); cast(inSight(S)); lamp();
      if (S.helm) { under = S.sail > 0; s.sail = S.sail; s.load[0] = S.load[0]; s.load[1] = S.load[1]; air.t = t; air.windTo.copyFrom(windTo); showShip(s, Math.min(.1, dt), .9); return; }   // (yours to sail: as you have set her)
      // sail made when she gathers way, taken in once she lies still (at anchor, aground)
      const way = Math.abs(S.spd || 0); if (way > .3) under = true; else if (way < .15) under = false;
      s.sail = under && !S.sunk ? 2 : 0; s.load[0] = S.load[0]; s.load[1] = S.load[1];
      // the raid's ship may steer where she likes; a real one could not lie so near the wind. Under way it is let round far
      // enough for her sails to draw, and it comes back to true as she lies to
      air.t = t; set += ((under ? 1 : 0) - set) * Math.min(1, dt * .8);
      const a = Math.atan2(windTo.x, windTo.z), from = a + Math.PI - S.hdg, rel = Math.atan2(Math.sin(from), Math.cos(from)), min = (s.C.irons + 14) * D2R;
      const b = Math.abs(rel) < min ? a + ((rel < 0 ? -min : min) - rel) * set : a; air.windTo.set(Math.sin(b), 0, Math.cos(b));
      showShip(s, Math.min(.1, dt), .8);
    },
  };
}
