// @ts-nocheck
// Loads the Blender-built ships (public/models/<kind>.glb: sloop.glb and brigantine.glb from tools/blender/build_sloop.py,
// manofwar.glb from build_manofwar.py; the c.1760 schooner.glb, frigate.glb and seventyfour.glb from their own builds)
// and swaps each ship's class model in for its placeholder hull, spars and guns.
// If a file is missing or fails to load, that class keeps its procedural placeholder ship (no crash, no hung loading).
import { painted } from './materials';
import { PHONE } from '../render/device';
import { joins } from './lighting';
import { buildBody, dressBody } from './body';
import { Posed } from './fleet';
import '../render/meshopt';
import { B, V3, C3, scene } from './core';
import { cutYards } from './spars';
import { lines, wornAs, woundable, roleOf } from './battered';

/* ================= the part-name map (adjust here if a model names a part differently) =================
 * Every glb part is a node of that name (multi-material parts arrive as <name>_primitiveN under it).
 *  - PIVOT: parts that hang on a sail pivot and swing with it (made by ship.ts / rig.ts / schooner.ts). Per rig:
 *      'ship' (man-of-war, frigate, 74; rig.ts):  yard_fore -> topPivot, yard_main -> mainPivot, yard_mizzen -> mizPivot
 *          (the lateen; an older model has the mizzen topsail yard and crossjack merged into it), yard_miztop -> mizTopPivot
 *      'schooner' (schooner.ts):  boom, gaff -> mainPivot (main boom and gaff); fore_boom, fore_gaff -> forePivot;
 *          yard_fore (the fore yard and topsail yard; also topsail_yard, yard_*) -> topPivot
 *      sloop, brigantine:  boom, gaff -> mainPivot; topsail_yard and yard_* -> topPivot
 *  - ALIAS: other names a modeller might use, mapped onto the names above before anything else looks at them.
 *  - REF: pivot parts the rig code moves by name (ship.ts sets s.gaff's height as the sail is hoisted; schooner.ts may
 *      use s.boom, s.gaff, s.foreBoom, s.foreGaff): the model's part replaces the placeholder spar there, with its origin
 *      where the modeller put it (build_sloop.py: the spar's middle), so the rig code must place it the same way.
 *  - KNOWN: the parts each scheme expects; anything else is still shown (fixed to the hull) but warned about once.
 *  - guns: guns_S / guns_P (a side's guns merged, origin at the ship's origin; the man-of-war, frigate, 74) or gun_S1..,
 *      gun_P1.. (the sloop's scheme; merged per side here). The whole battery runs in and out together. */
const PIVOT = {
  ship: { yard_fore: 'topPivot', yard_main: 'mainPivot', yard_mizzen: 'mizPivot', yard_miztop: 'mizTopPivot' },
  schooner: { boom: 'mainPivot', gaff: 'mainPivot', fore_boom: 'forePivot', fore_gaff: 'forePivot', yard_fore: 'topPivot', topsail_yard: 'topPivot' },
  sloop: { boom: 'mainPivot', gaff: 'mainPivot', topsail_yard: 'topPivot' },
};
const ALIAS = { schooner: { main_boom: 'boom', main_gaff: 'gaff', foreboom: 'fore_boom', foregaff: 'fore_gaff', fore_yard: 'yard_fore', foreyard: 'yard_fore', yards_fore: 'yard_fore' } };
const REF = { gaff: 'gaff', boom: 'boom', fore_boom: 'foreBoom', fore_gaff: 'foreGaff' };
const KNOWN = {
  ship: ['hull', 'wales', 'upperworks', 'stern', 'decor', 'deck_fittings', 'rudder', 'masts', 'staffs', 'yard_fore', 'yard_main', 'yard_mizzen', 'yard_miztop', 'guns_S', 'guns_P'],
  schooner: ['hull', 'wales', 'stern', 'keel', 'rudder', 'tiller', 'deck_fittings', 'foremast', 'mainmast', 'bowsprit', 'jibboom', 'boom', 'gaff', 'fore_boom', 'fore_gaff', 'yard_fore', 'topsail_yard', 'swivels', 'guns_S', 'guns_P'],
  sloop: ['hull', 'wales', 'keel', 'rudder', 'tiller', 'deck_fittings', 'mast', 'foremast', 'mainmast', 'bowsprit', 'boom', 'gaff', 'topsail_yard', 'guns_S', 'guns_P'],
};
const scheme = C => C?.rig === 'ship' ? 'ship' : C?.rig === 'schooner' ? 'schooner' : 'sloop';
const pivotOf = (name, C) => { const sc = scheme(C), p = PIVOT[sc][name]; if (p) return p;
  return sc !== 'ship' && name.startsWith('yard_') ? 'topPivot' : null; };
const isGun = name => /^guns?_/.test(name);

/** Base colours (sRGB) and surface per glTF material; `tint` keys come from the ship's options.
 *  rough/metal are PBR roughness and metalness: painted and tarred wood is fairly rough, iron a little shiny.
 *  keepTex: use the model's own albedo texture (multiplied by the colour). */
const LOOK = {
  hull_side:   { tint: 'side', k: 1.25, rough: .62 },
  wale:        { tint: 'wale', k: .9, rough: .5 },
  hull_inner:  { tint: 'inner', k: 1.05, rough: .75, two: true },
  hull_black:  { color: [.07, .06, .05], rough: .45 },
  hull_bottom: { color: [.86, .84, .78], rough: .85 },
  deck:        { color: [.78, .7, .6], rough: .8, two: true },
  wood:        { color: [.72, .62, .5], rough: .75 },
  spar:        { color: [.62, .48, .32], rough: .6 },
  iron:        { color: [.08, .08, .09], rough: .42, metal: .7 },
  dark:        { color: [.03, .025, .02], rough: .9 },
  // the man-of-war's dress: gold leaf worn thin over the carving (warm, half-metal, soft sheen, never chrome), painted
  // frieze panels (deep blue, or o.tex.frieze), red ochre in the ports, and dark old glass in the lights; where the model
  // has its own texture (gilt, frieze, deck, hull_side) that texture is the colour and these colours are not used
  gilt:        { color: [.78, .6, .3], rough: .38, metal: .7 },
  frieze:      { tint: 'frieze', k: 1, def: [.13, .17, .32], rough: .7 },   // (colour only if the model has no texture)
  port_red:    { tint: 'portRed', k: 1, def: [.5, .13, .08], rough: .78, two: true },
  // old crown glass, small leaded panes, dark behind: a soft sheen of the sky, never a white glare like a lit window
  glass:       { color: [.05, .06, .07], rough: .42, metal: 0, env: .3, spec: .45 },
  // c.1760: hammock nettings (rolled hammocks stowed in canvas covers along the rails: buff and grey, weathered, matt)
  // and the blue of the upper strakes and upperworks (a dull Prussian blue, the paint chalky in the sun)
  netting:     { color: [.66, .62, .53], rough: .92, two: true },
  blue:        { color: [.16, .22, .34], rough: .7 },
};
/** The man-of-war's topsides: her texture is the colour, but under the sun's direct boost (directIntensity) its varnish
 *  went copper-orange and glossy and the shaded side near black. A multiply that takes a little red out pulls the copper toward
 *  the painting's honey and umber (less red, the same warmth), a rougher varnish kills the streaks, and a little more of
 *  the sky's light on the shaded side keeps the ports and wales readable at a distance. The sky probe holds no sea, and
 *  more of its light alone barely moved the shaded side (env 4 lifted it one level in 255), so a faint fill of her own
 *  colour stands for the light the sea throws back up onto her side (fill: emissive, times her texture). Scene lights
 *  untouched. */
const MOW_SIDE = { tint: [.9, .96, .96], rough: .78, env: 1.3, spec: .6, fill: [.27, .245, .215] };
// materials whose ship-rig texture (textures_mow.py, the c.1760 texture painter's) is final colour
const FINAL = new Set(['hull_side', 'gilt', 'deck', 'frieze', 'netting', 'blue']);
// the c.1760 ships (textures_1760.py): their inboard red is painted into the texture too, and the schooner wears her own
// period paint (honey planking, black wales that follow her sheer, red inboard) in place of the sloop's merchant bands
const FINAL_1760 = { ship: new Set([...FINAL, 'hull_inner']), schooner: new Set(['hull_side', 'hull_inner', 'deck']) };
/** The materials whose model texture is the final colour for this class (no tint, no painted bands), or null. */
const finalFor = C => C?.era === 1760 ? FINAL_1760[C.rig] || null : C?.rig === 'ship' ? FINAL : null;
// textures a model brings that the materials below never use: a metal-roughness map is read only on gilt and glass, so
// any other (the c.1760 topsides' frigate_topside_mr / seventyfour_topside_mr) is freed on loading rather than held
const MR_USED = new Set(['gilt', 'glass']);

const PARTS = {}; // per model: name -> { origin: V3, meshes: Mesh[] } in game space

async function loadParts(url, C) {
  const alias = ALIAS[scheme(C)] || {};
  const c = await B.LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });
  c.addAllToScene();
  const out = {};
  // like parts (a side's guns, the spars) can come sharing one list of triangles, and baking out the mirror below turns that
  // list round in place, once for each of them: an even number and they all end inside out. Each has its own first
  const lists = new Set();
  for (const m of c.meshes) { m.computeWorldMatrix(true); const ix = m.getTotalVertices() ? m.getIndices() : null; if (ix) { if (lists.has(ix)) m.setIndices(ix.slice()); lists.add(ix); } }
  for (const m of c.meshes) {
    if (!m.getTotalVertices()) continue;
    // multi-material objects arrive as <name>_primitiveN children of a node called <name>
    const node = /_primitive\d+$/.test(m.name) && m.parent ? m.parent : m;
    const name = alias[node.name] || node.name, wm = m.getWorldMatrix().clone(), origin = node.getAbsolutePosition().clone();
    m.parent = null; m.position.setAll(0); m.rotationQuaternion = null; m.rotation.setAll(0); m.scaling.setAll(1);
    // vertices -> game space relative to the part's origin (the glTF root mirror is baked out here)
    m.bakeTransformIntoVertices(wm.multiply(B.Matrix.Translation(-origin.x, -origin.y, -origin.z)));
    m.setEnabled(false); m.isPickable = false;
    (out[name] ||= { origin, meshes: [] }).meshes.push(m);
  }
  for (const n of c.transformNodes) if (!out[n.name]) n.dispose();
  for (const mat of c.materials) if (mat.metallicTexture && !MR_USED.has(mat.name)) { const t = mat.metallicTexture; mat.metallicTexture = null;
    if (!c.materials.some(o => o.metallicTexture === t || o.albedoTexture === t || o.bumpTexture === t)) t.dispose(); }
  // a part this scheme does not know: still shown (fixed to the hull), but say so, so the map above can be put right
  const known = new Set(KNOWN[scheme(C)]), odd = Object.keys(out).filter(n => !known.has(n) && !/^gun_[SP]\d/.test(n) && !(scheme(C) !== 'ship' && n.startsWith('yard_')));
  if (odd.length) console.warn(`${C?.model}: parts not in model.ts's map (shown fixed to the hull): ${odd.join(', ')}`);
  if (!out.hull) console.warn(`${C?.model}: the model has no 'hull' part (shot finds the planking by it)`);
  return out;
}
/** Materials that are more than a colour and a shine: each stays a material of its own. All others that wear the same pictures are one. */
const ALONE = new Set(['hull_side', 'gilt', 'frieze', 'netting']);
/** What a mesh of the model is made of where it stands: a look (its colour, its shine, how shot breaks it) in one of her materials (group). */
function lookOf(pbr, part) { const key = pbr?.name || 'wood', how = wornAs(key, part), tx = pbr?.albedoTexture, bump = pbr?.bumpTexture;
  return { id: key + ' ' + (how || ''), key, how, pbr, two: !!LOOK[key]?.two, group: ALONE.has(key) ? key : `${tx?.url || tx?.name || ''}|${bump?.url || bump?.name || ''}` }; }
/** Put a loaded model's parts together as her class's body (body.ts), and keep of the rest only what the game asks the planking: the shape of her hull and
 *  of her decks. staffs: the flagstaffs her rig makes for her (rig.ts). */
function assemble(parts, C, staffs) {
  cutYards(parts, C); const raw = ms => ms.map(m => { const p = m.getVerticesData('position'), n = m.getVerticesData('normal'), ix = m.getIndices(), name = m.material?.name; return { material: { name }, getVerticesData: k => k === 'position' ? p : k === 'normal' ? n : null, getIndices: () => ix }; });
  const names = ['topPivot', 'mainPivot', 'forePivot', 'mizPivot', 'mizTopPivot'], z = { topPivot: C.FORE_Z, mainPivot: C.MAST_Z, mizPivot: C.MIZ_Z, mizTopPivot: C.MIZ_Z, forePivot: C.FORE_Z };
  const body = buildBody(parts, C, { lookOf, staffs, pivotOf: n => pivotOf(n, C), pivotAt: n => z[pivotOf(n, C)] ?? 0 }), out = { body, origin: {}, hull: parts.hull && { origin: parts.hull.origin, meshes: raw(parts.hull.meshes) } };
  out.decks = Object.entries(parts).filter(([n]) => n !== 'hull' && !pivotOf(n, C) && !isGun(n)).flatMap(([, p]) => p.meshes.filter(m => m.material?.name === 'deck').map(m => ({ origin: p.origin, pos: m.getVerticesData('position'), ix: m.getIndices() })));
  for (const [n, p] of Object.entries(parts)) { if (pivotOf(n, C)) out.origin[n] = p.origin; for (const m of p.meshes) m.dispose(); }
  out.guns = ['guns_S', 'guns_P'].filter(n => body.index[n] !== undefined); return out; }

/** A hull's paint, laid over the weathered planks the way it wears at sea: the grain shows through, the edges are
 *  ragged, and thin mouldings in gold or ochre run between the bands. bands: [from, to (m above the waterline), colour];
 *  lines: [height, colour]. The hull's v is height / 4 m (build_sloop.py), so 1024 px span 4 m. */
let planksImg = null;
const loadPlanks = () => planksImg ||= new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = './textures/hull_albedo.webp'; });
function paintedHull(id, scheme) {
  // glTF textures are not flipped on upload, so this one must not be either, or the bands land upside down
  const N = 1024, tx = new B.DynamicTexture(id + '_paint', PHONE ? N / 2 : N, scene, true, B.Texture.TRILINEAR_SAMPLINGMODE, B.Engine.TEXTUREFORMAT_RGBA, false);
  const row = y => N - y / 4 * N, rnd = (() => { let s = 7; for (const c of id) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
  loadPlanks().then(im => painted(tx, N, false, g => { g.fillStyle = '#ddd'; g.fillRect(0, 0, N, N); if (im) g.drawImage(im, 0, 0, N, N);
    g.globalCompositeOperation = 'multiply';
    for (const [y0, y1, c] of scheme.bands) { g.fillStyle = c; g.beginPath(); g.moveTo(0, row(y1));
      for (let x = 0; x <= N; x += 16) g.lineTo(x, row(y1) + (rnd() - .5) * 3); for (let x = N; x >= 0; x -= 16) g.lineTo(x, row(y0) + (rnd() - .5) * 3); g.closePath(); g.fill(); }
    for (const [y, c] of scheme.lines || []) { g.fillStyle = c; g.fillRect(0, row(y) - 4, N, 8); }
    // wear: the paint rubbed through in places, more near the rail and along the mouldings
    g.globalCompositeOperation = 'source-over';
    for (let k = 0; k < 220; k++) { const y = (scheme.bands.at(-1)?.[1] || 2.4) * Math.pow(rnd(), .5), x = rnd() * N;
      g.fillStyle = `rgba(150,128,100,${.08 + rnd() * .16})`; g.beginPath(); g.ellipse(x, row(y), 4 + rnd() * 18, 1 + rnd() * 3, 0, 0, 7); g.fill(); }
  }));
  return tx;
}

/** A look's own colour (linear), on this ship. */
function colourOf(s, key, pbr) { const o = s.o, look = LOOK[key] || LOOK.wood, fin = finalFor(s.C);
  // the painted textures (textures_mow.py, textures_1760.py) carry their final colour: no tint over them
  if (fin && pbr?.albedoTexture && fin.has(key)) return new C3(1, 1, 1);
  const col = look.tint ? (o[look.tint] || look.def || [.45, .14, .09]).map(v => Math.min(1, v * look.k)) : look.color; return new C3(...col).toLinearSpace(); }
/** Her own materials, one for each group of her body (body.ts): what they have in common. Colour and shine are the looks' (lookFor). */
function materialsFor(s) {
  const o = s.o;
  return g => {
    const qs = [...g.looks], { key, pbr } = qs[0], alone = qs.every(q => q.key === key), m = new B.PBRMaterial(o.id + '_' + (alone ? key : 'timber' + (pbr?.albedoTexture ? '_' + pbr.albedoTexture.name.replace(/\W.*/, '') : '')), scene), look = LOOK[key] || LOOK.wood;
    m.albedoColor = new C3(1, 1, 1); m.metallic = look.metal || 0; m.roughness = look.rough;
    m.directIntensity = 1.6; // the planking reads in the sun (strake highlights, paint, weather) without relighting the scene
    // the man-of-war's topsides are painted in the model's own texture (varnished wood, friezes, wreaths): no bands
    // laid over them, only an optional per-ship multiply tint. Her tint takes the copper out of the 1660 texture; the
    // c.1760 ships' textures already carry their final colour, so theirs is neutral (white) unless o.hullTint says otherwise
    const fin = finalFor(s.C);
    if (key === 'hull_side' && o.paint && s.C.rig !== 'ship' && !fin?.has(key)) m.albedoTexture = paintedHull(o.id, o.paint);
    else m.albedoTexture = pbr?.albedoTexture || null;
    if (s.C.rig === 'ship' && key === 'hull_side') { m.environmentIntensity = MOW_SIDE.env; m.specularIntensity = MOW_SIDE.spec;
      if (m.albedoTexture) { m.emissiveTexture = m.albedoTexture; m.emissiveColor = new C3(...MOW_SIDE.fill); m._fill0 = m.emissiveColor.clone(); } }
    // a ship may swap a texture for her own dress: the Spaniard's friezes are red (o.tex: { frieze: url })
    // (swapped in once it has loaded; if it is missing she keeps the model's own)
    if (o.tex?.[key]) { const tx = new B.Texture(o.tex[key], scene, false, false, B.Texture.TRILINEAR_SAMPLINGMODE, () => {
        if (pbr?.albedoTexture) { tx.coordinatesIndex = pbr.albedoTexture.coordinatesIndex; tx.wrapU = pbr.albedoTexture.wrapU; tx.wrapV = pbr.albedoTexture.wrapV; }
        m.albedoTexture = tx; }, () => { console.warn(`${o.id}: ${o.tex[key]} not found, keeping the model's ${key}`); tx.dispose(); }); }
    // worn gold leaf: a glTF metallic-roughness map (G roughness, B metal), so the rubbed bole and grime are not metal
    let map = false; if (pbr?.metallicTexture && key === 'gilt') { map = true; m.metallicTexture = pbr.metallicTexture; m.roughness = 1;
      m.useRoughnessFromMetallicTextureAlpha = false; m.useRoughnessFromMetallicTextureGreen = true; m.useMetallnessFromMetallicTextureBlue = true;
      // leaf worn thin over bole: never full metal, and less of the bright sky in it, or under the sun it goes chrome
      m.metallic = .72; m.environmentIntensity = .8; m.directIntensity = 1.3; }
    if (pbr?.bumpTexture) { m.bumpTexture = pbr.bumpTexture; m.bumpTexture.level = .6; m.invertNormalMapX = true; }
    if (g.two) { m.backFaceCulling = false; m.twoSidedLighting = true; }
    m.posed = new Posed(m, map); if (qs.some(q => roleOf(q.how) >= 0)) woundable(m, s.wounds);
    return m;
  };
}
/** The numbers of look q on ship s. */
function lookFor(s, { key, how, pbr }) { const look = LOOK[key] || LOOK.wood, side = key === 'hull_side', ship = s.C.rig === 'ship'; let c = colourOf(s, key, pbr), rough = look.rough;
  if (side && ship) { c = new C3(...(s.o.hullTint || (s.C.era === 1760 ? [1, 1, 1] : MOW_SIDE.tint))).toLinearSpace(); rough = MOW_SIDE.rough; }
  else if (side && s.o.paint && !finalFor(s.C)?.has(key)) c = new C3(1, 1, 1);
  else if (s.o.tex?.[key]) c = new C3(1, 1, 1);
  return { c, rough, metal: look.metal || 0, env: look.env, spec: look.spec, role: roleOf(how) }; }

/** Put a ship in her class's body: her own materials on it, and a node for each part of it that moves. */
function dress(s, model) {
  const { body, origin } = model, C = s.C, nodes = {}; if (!globalThis.__HEADLESS && model.hull) lines(C, model.hull);
  // an older model with the mizzen topsail yard and crossjack merged into yard_mizzen: let them all follow the lateen
  if (C.rig === 'ship' && origin.yard_mizzen && !origin.yard_miztop) s.mizTopFollow = true;
  if (s.staffs) { s.staffs.dispose(); s.staffs = null; }   // (they are in the body)
  for (const [name, at] of Object.entries(origin)) { const pv = pivotOf(name, C), pivot = s[pv]; if (!pivot) console.warn(`${s.o.id}: no ${pv} for ${name}; it stays fixed to the hull`);
    const h = nodes[name] = new B.TransformNode(s.o.id + '_' + name, scene); h.parent = pivot || s.root; h.position.copyFrom(at); if (pivot) h.position.z -= pivot.position.z;   // the pivot stands at its mast (z), on the waterline
    // the rig code moves these by name: the model's spar takes the placeholder's place
    if (name === 'gaff' || (scheme(C) === 'schooner' && REF[name])) s[REF[name]] = h; }
  // the guns: every gun of a side is one part with its origin at the ship's origin, so the whole
  // battery runs in and out together (ship.ts: position.x = side * (base - recoil), with base 0)
  for (const [key, side] of [['guns_S', 1], ['guns_P', -1]]) { if (!model.guns.includes(key)) continue;
    const h = nodes[key] = new B.TransformNode(s.o.id + '_' + key, scene); h.parent = s.root; for (const g of s.guns) if (g.side === side) { g.mesh = h; g.base = 0; } }
  s.dressed = nodes; dressBody(s, body, materialsFor(s), q => lookFor(s, q), nodes); const parts = { ...origin };
  // the placeholders go; but on the schooner a spar the model lacks keeps its placeholder (the rig code still moves it),
  // and so do the placeholder spars on a pivot the model brings nothing for (e.g. the fore yards, if yard_fore is missing)
  const keep = new Set();
  if (scheme(s.C) === 'schooner') { for (const [n, r] of Object.entries(REF)) if (!parts[n] && s[r] && !s[r].isDisposed?.()) keep.add(s[r]);
    const covered = new Set(Object.keys(parts).map(n => pivotOf(n, s.C)).filter(Boolean));
    for (const m of s.proc) { const pv = ['mainPivot', 'topPivot', 'forePivot'].find(k => s[k] && m.parent === s[k]); if (pv && !covered.has(pv)) keep.add(m); } }
  for (const m of s.proc) if (!keep.has(m)) m.dispose(false, false);
  s.proc = [...keep];
}

/** The model's file, if index.html sent for it as the page opened. */
async function early(kind) { const b = window.__early?.[kind]; if (!b) return null; delete window.__early[kind]; const d = await b; return d && new Uint8Array(d); }
/** A class's model, loaded once for good (into the battle's scene; dress() copies it into whichever scene a ship is in). */
export async function loadModel(cls) {
  const kind = cls.model, K = kind.toUpperCase();
  if (PARTS[kind]) return PARTS[kind];
  const url = await (window[K + '_LOAD'] ? window[K + '_LOAD']() : window[K + '_URL'] || await early(kind) || `./models/${kind}.glb`);   // _LOAD: the packaged game picks a copy
  return PARTS[kind] ||= { raw: await loadParts(url, cls) };
}
/** Put the class's model on a ship of another scene (inside core.ts onStage). False if it has not been loaded. */
export function dressFrom(s) { const kind = s.C.model; if (!PARTS[kind]) return false; fitting(s); dress(s, PARTS[kind]); return true; }
/** The class's body, put together for the first ship of it that is dressed (she has the staffs her rig gave her). It stays on the card for good, whichever scene that is. */
function fitting(s) { const kind = s.C.model; if (PARTS[kind].raw) PARTS[kind] = assemble(PARTS[kind].raw, s.C, s.staffs); }
/** The decks of a class's model other than her hull's own: { origin, pos, ix }. */
export const decksOf = C => PARTS[C.model]?.decks || [];
/** The planking of a class's model (its 'hull' part): meshes about the ship's own origin, and that origin. */
export const hullOf = C => { const p = PARTS[C.model]; return p && (p.raw ? p.raw.hull : p.hull); };
// window.<KIND>_URL lets a host page supply a model another way (e.g. a data: URL in an artifact): SLOOP_URL,
// BRIGANTINE_URL, MANOFWAR_URL, SCHOONER_URL, FRIGATE_URL, SEVENTYFOUR_URL
/** Load the models and dress every ship. Resolves to true when every model is in use; a class whose model is missing
 *  or broken keeps its placeholders (and the loading screen still goes: main.ts waits on this with finally). */
/** On a phone the ships that sit out are not fitted out (their models and pictures take what a phone has not got) until a fight calls them in. */
export function fitOut(ships) { const todo = ships.filter(s => !s.benched && !s.dressed && !s.fitting); if (!todo.length) return; todo.forEach(s => { s.fitting = true; });
  useSloopModel(todo).then(() => { for (const s of todo) { s.fitting = false; for (const m of s.root.getChildMeshes(false)) joins(s, m); } }); }
export async function useSloopModel(ships) {
  let ok = true; const kinds = [...new Set(ships.map(s => s.C.model))], of = kind => ships.find(s => s.C.model === kind).C;
  const coming = kinds.map(kind => { const p = loadModel(of(kind)); p.catch(() => {}); return p; });   // (all sent for at once; the ships are dressed in turn)
  for (const [i, kind] of kinds.entries()) {
    try { await coming[i]; ships.filter(s => s.C.model === kind).forEach(dressFrom); }
    catch (e) { console.warn(`${kind} model not loaded, keeping placeholder ships:`, e); ok = false; }
  }
  return ok;
}
