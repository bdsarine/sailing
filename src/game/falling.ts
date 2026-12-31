// @ts-nocheck
// Masts and yards shot away: which goes when, how it falls, what is left standing and what is left hanging.
//
// A ship's rigging number (s.rig, 100 whole) says how far she is cut up; it already slows her, and nothing here changes how she sails or
// fights. As it runs down her spars go in steps: a topgallant mast or some other light spar, then a topmast with its yards and sails, and at
// the last a lower mast by the board. Which one is the nearest to where the last shot went through her, with a throw of the effects' own dice.
//
// A fall is worked out, not played back: the mast, the yards and the gaffs are stiff rods with a weight at each end, the slings, lifts
// and shrouds are ropes that only pull, and the ship's side and the sea push back. So it goes over slowly and then fast, about its break, its
// yards swinging, and what it does when it meets her rail and the water depends on where it fell. The canvas is a net of points hung from its
// yard. For a while the wreck hangs alongside by its shrouds, towed and washing about; then the men cut it away and it is left astern.
//
// The triangles that fall are the ship's own (spars.ts), and the sails the ship's own meshes, taken off their yards and given back at the next
// battle, so a fall adds a few draw calls (the spars, once more) while it lasts and builds no geometry.
import { B, V3, scene } from './core';
import { SHOTFX, burst, own, rand, rnd, seaEnv, sound } from './fx';
import { DEBRIS, WOOD, pick, sizeRoll } from './debris';
import { IMPACT } from './impact';
import { ASHORE } from './ashore';
import { mastsOf, cutsOf, leaveOut, pieceOf } from './spars';
import { WRECK, stumps } from './wreckage';
import { ropeLook } from './rig';

const SEA = scene, between = (a, b) => a + (b - a) * rand();
const headless = () => !!globalThis.__HEADLESS;

/* ================= what she has aloft, and in what order it goes ================= */
/** [the rigging number at which it goes, which one of (a mast and how high up it breaks: 0 near the deck, 1 above the lower mast, 2 above the topmast), how likely].
 *  The step at 30 is the one told of whoever she is. A sloop's first is only her topsail yard. */
const STEPS = {
  sloop: [[58, ['yard']], [30, ['main1']], [11, ['main0']]],
  schooner: [[58, ['main1', 'fore1']], [30, ['fore1', 'main1']], [12, ['main0', 'fore0']], [2, ['main0', 'fore0']]],
  brigantine: [[60, ['fore2', 'main1']], [30, ['fore1']], [12, ['main0', 'fore0']], [2, ['main0', 'fore0']]],
  ship: [[62, ['fore2', 'main2', 'mizzen1']], [46, ['fore2', 'main2', 'mizzen1'], .55], [30, ['fore1', 'main1']], [12, ['fore0', 'main0', 'mizzen0']], [2, ['fore0', 'main0', 'mizzen0']]],
};
const NAMES = { yard: 'topsail yard', fore2: 'fore topgallant mast', main2: 'main topgallant mast', mizzen1: 'mizzen topmast', fore1: 'fore topmast', main1: 'main topmast', fore0: 'foremast', main0: 'mainmast', mizzen0: 'mizzen mast' };
export const sparName = (s, id) => s.C.kind === 'sloop' && id !== 'yard' ? id === 'main0' ? 'mast' : 'topmast' : NAMES[id];
const mastOf = id => id === 'yard' ? 'main' : id.slice(0, -1), levelOf = id => id === 'yard' ? 1 : +id.slice(-1);

/** Her yards and gaffs: the mast each hangs on and how high (as above), and the part of the model it is (sec: which of that part's yards). along: it lies fore and aft. */
function yardsOf(s) { if (s._yards) return s._yards; const C = s.C, Y = s._yards = [], put = (key, mast, level, part, sec = null, along = false) => Y.push({ key, mast, level, part, sec, along, gone: false, own: null });
  if (C.rig === 'ship') { for (const m of ['fore', 'main']) C.J.MASTS[m].yards.forEach((q, i) => put(m + i, m, i, 'yard_' + m, i)); put('mizzen1', 'mizzen', 1, 'yard_miztop', 0); put('crossjack', 'mizzen', 0, 'yard_miztop', 1); put('lateen', 'mizzen', 0, 'yard_mizzen', null, true); }
  else if (C.rig === 'schooner') { put('fore0', 'fore', 0, 'yard_fore', 0); put('fore1', 'fore', 1, 'yard_fore', 1); put('foreGaff', 'fore', 0, 'fore_gaff', null, true); put('foreBoom', 'fore', 0, 'fore_boom', null, true); }
  else if (C.kind === 'brigantine') C.SQUARES.forEach((q, i) => put('fore' + i, 'fore', i, 'yard_' + q.name)); else put('main1', 'main', 1, 'topsail_yard');
  if (C.rig !== 'ship') { put('gaff', 'main', 0, 'gaff', null, true); put('boom', 'main', 0, 'boom', null, true); }
  return Y; }
/** Her sails: what each hangs from (head) and is sheeted to (foot): a yard's key; tack: it is set on a stay, its tack made fast forward. */
function sailsOf(s) { if (s._sails) return s._sails; const L = s._sails = [], C = s.C, put = (sail, mast, level, head, foot, q = null) => sail && L.push({ sail, mast, level, head, foot, q, tack: !head });
  if (C.rig === 'ship') { for (const q of s.sq) if (q.mast) put(q.sail, q.mast, q.level, q.mast + q.level, q.mast === 'mizzen' ? 'crossjack' : q.level ? q.mast + (q.level - 1) : null, q); put(s.lateen.sail, 'mizzen', 0, 'lateen', null, s.lateen); for (const h of s.heads) put(h.sail, 'fore', 1, null, null); }
  else if (C.rig === 'schooner') { put(s.main, 'main', 0, 'gaff', 'boom', s.RS.furlM); put(s.fore, 'fore', 0, 'foreGaff', 'foreBoom', s.RS.furlF); put(s.topsail.sail, 'fore', 1, 'fore1', 'fore0', s.topsail); put(s.jib, 'fore', 1, null, null); put(s.stay, 'fore', 0, null, null); }
  else if (C.kind === 'brigantine') { s.squares.forEach((q, i) => put(q, 'fore', i, 'fore' + i, i ? 'fore' + (i - 1) : null)); put(s.main, 'main', 0, 'gaff', 'boom'); put(s.jib, 'fore', 1, null, null); put(s.stay, 'fore', 0, null, null); }
  else { put(s.top, 'main', 1, 'main1', null); put(s.main, 'main', 0, 'gaff', 'boom'); put(s.jib, 'main', 1, null, null); }
  return L; }
/** The meshes a yard is drawn with, and which stretch of each is it. */
const meshesOf = (s, y) => (y.own ? y.own.meshes : s.dressed?.[y.part]?.getChildMeshes() || []).map(m => ({ m, q: y.sec === null ? null : cutsOf(m)?.list.find(q => q.yard === y.sec) || null })).filter(e => y.sec === null || e.q);
/** What stands on her with masts in it: the merged meshes, and her flagstaffs. */
const statics = s => [...(s.dressed?._static?.getChildMeshes() || []), ...(s.staffs && !s.staffs.isDisposed?.() ? [s.staffs] : [])].filter(m => cutsOf(m)?.list[0]?.mast);
const ropesOf = s => s.R?.run || s.RS?.run || [];

/* ================= taking it off her ================= */
/** As she leaves the yard (ship.ts resetShip): whole, and with the falls she is to have before her. */
export function mend(s) {
  for (let i = PIECES.length; i--;) if (PIECES[i].s === s) dismiss(PIECES[i], i);
  const S = s.spars; if (S && (S.lost.length || S.cock || S.loose)) {
    for (const q of sailsOf(s)) { giveBack(q.sail); q.sail.tip = null; if (q.q) q.q.tip = null; } for (const r of ropesOf(s)) r.tip = null;
    for (const y of yardsOf(s)) { y.gone = false; y.own?.node.dispose(); y.own = null; } for (const e of S.stumps) e.of.take(e);
    S.cut = {}; S.stumps = []; asLeft(s); S.loose?.mesh.dispose(false, true);
    if (s.R?.pennant0) { s.R.penBase.copyFrom(s.R.pennant0); s.pennant.mesh.setEnabled(true); } s.flag.mesh.setEnabled(true); }
  if (s.root.getScene() === SEA && !PIECES.length) WRECK.clear();
  own(() => { s.spars = { cut: {}, lost: [], stumps: [], loose: null, cock: null, wait: 0, fresh: true, founder: null, spilt: 0, cockAt: rand() < .6 ? between(40, 54) : -1,
    due: STEPS[s.C.rig === 'ship' ? 'ship' : s.C.kind].filter(q => rand() < (q[2] ?? 1)).map(([at, of]) => ({ at: at === 30 ? 30 : at + rnd(at > 20 ? 4 : at / 4), of, told: at === 30 })) }; });
  s.rigHit = null; s.colours = null; s.bare = null; s.peakDown = 0; }
/** A sail back on its yard. */
function giveBack(sail) { if (!sail.gone) return; sail.gone = sail.falls = false; const m = sail.mesh; m.parent = sail.home; m.position.setAll(0); m.rotationQuaternion = null; m.rotation.setAll(0); m.setEnabled(true); }
/** Draw her as she is now: spars, ropes, men. */
function asLeft(s) { const cut = s.spars.cut, Y = yardsOf(s), lost = q => (cut[q.mast] ?? 99) <= q.level;
  for (const m of statics(s)) leaveOut(m, lost);
  for (const part of new Set(Y.map(y => y.part))) for (const m of s.dressed?.[part]?.getChildMeshes() || []) { const L = Y.filter(y => y.part === part); if (L[0].sec === null) m.setEnabled(!L[0].gone && !L[0].own); else leaveOut(m, q => L.some(y => y.sec === q.yard && (y.gone || y.own))); }
  // a rope goes when what either of its ends was made fast to has gone (it is put away inside her hull, all in one place: even a line of no length is a dot on the screen)
  for (const r of s.ropes || []) { if (!r.pos) { r.pos = new Float32Array(r.lines.reduce((n, l) => n + l.length * 3, 0)); let o = 0; for (const l of r.lines) for (const p of l) { r.pos[o++] = p.x; r.pos[o++] = p.y; r.pos[o++] = p.z; } }
    const now = r.pos.slice(); let o = 0; for (const l of r.lines) { if (l.some(p => bare(s, p)) || l.mast && lost(l)) for (let i = 0; i < l.length * 3; i++) now[o + i] = i % 3 === 1 ? -1 : 0; o += l.length * 3; } r.mesh.updateVerticesData('position', now); }
  for (const r of ropesOf(s)) r.off = !!(r.mast && lost(r)) || !!r.sail?.gone || r.pb < 0 && !r.sail && bare(s, r.b) || r.pa < 0 && !r.sail && bare(s, r.a);
  s.bare = Object.keys(cut).filter(k => cut[k] === 0).map(k => mastsOf(s.C)[k].z(5)); }
/** Was what is at p (her own frame) made fast to a mast that is gone there? */
function bare(s, p) { const M = mastsOf(s.C), cut = s.spars.cut; for (const k in cut) { const q = M[k], y = q.cuts[cut[k]]; if (p.y > y - .3 && Math.abs(p.x) < 3 && Math.abs(p.z - q.z(p.y)) < 3) return true; } return false; }

/** The spar id is gone: off her masts, with all that hung on it. */
function strip(s, id) { const S = s.spars, mast = mastOf(id), level = levelOf(id), at = mastsOf(s.C)[mast].at[level]; S.lost.push(id);
  for (const y of yardsOf(s)) if (y.mast === mast && y.level >= level && !y.gone) { y.gone = true; if (y.own) { y.own.node.dispose(); y.own = null; S.cock = null; } }
  for (const q of sailsOf(s)) if (q.mast === mast && q.level >= level && !q.sail.gone && (id !== 'yard' || q.head)) { q.sail.gone = true; if (!q.sail.falls) { q.sail.home = q.sail.mesh.parent; q.sail.mesh.setEnabled(false); } }
  if (id !== 'yard') { S.cut[mast] = level; for (const e of S.stumps.filter(e => e.mast === mast)) { e.of.take(e); S.stumps.splice(S.stumps.indexOf(e), 1); }
    if (at && s.dressed) { const of = stumps(s.root.getScene()); S.stumps.push(Object.assign(of.put({ node: s.root, x: at.x, y: at.y, z: at.z, r: at.r, turn: level * 2 + at.z }), { of, mast })); } }
  asLeft(s); }
/** The head of the highest mast still up (her own frame): where her colours go next. */
function masthead(s) { const M = mastsOf(s.C), cut = s.spars.cut; let best = null; for (const k in M) { if (cut[k] === 0) continue; const y = cut[k] === undefined ? M[k].top : M[k].cuts[cut[k]]; if (!best || y > best.y) best = new V3(0, y + .4, M[k].z(y)); } return best; }

/** Another ship of her class, in another scene (land/raidship.ts), is to look as s does: down to the same spars. */
export function matchSpars(to, s) { if (!s?.spars || !to?.spars || to.C !== s.C) return; const a = to.spars.lost, b = s.spars.lost; if (a.length === b.length && a.every((v, i) => v === b[i])) return; mend(to); for (const id of b) strip(to, id); to.peakDown = to.C.kind === 'sloop' && to.spars.cut.main === 1 ? 1 : 0; colours(to); }
/** Her colours at the highest masthead she has left. */
function colours(s) { const at = masthead(s); s.colours = s.spars.lost.length ? { at: at || new V3(), on: !!at } : null; if (s.colours) flags(s); }
function flags(s) { const c = s.colours; s.flag.mesh.setEnabled(c.on); if (s.pennant) { const R = s.R; R.pennant0 ||= R.penBase.clone(); R.penBase.copyFrom(c.at); R.penBase.y -= .35; s.pennant.mesh.setEnabled(c.on); } }

/* ================= when ================= */
/** Every step of the battle for a ship under way (ship.ts sailShip): what her rigging can no longer hold up comes down. Returns { id, told } when there is something to tell. */
export function shotAway(s, dt) { const S = s.spars, first = S.fresh; if (S.wait > 0) S.wait -= dt; if (first) { S.fresh = false; S.spilt = Math.max(0, Math.floor((80 - s.hull) / 13)); }
  if (s.sinking) return null;
  if (s.rig < S.cockAt) { S.cockAt = -1; if (!first && !ASHORE.on) own(() => cockbill(s)); }
  if (!S.due.length || s.rig >= S.due[0].at) return null;
  // (what she had lost before the battle began, or while nobody is watching, is simply gone; and two never go in the same breath)
  const quiet = first || ASHORE.on; if (S.wait > 0 && !quiet) return null;
  const d = S.due.shift(); if (first) S.fresh = S.due.length > 0 && s.rig < S.due[0].at;
  return own(() => { const id = nearest(s, d.of); if (!id) return null; lose(s, id, quiet); S.wait = quiet ? 0 : between(.9, 2.2); return first ? null : { id, told: d.told }; }); }
/** Which of them the last shot through her rigging went closest to. */
function nearest(s, ids) { const M = mastsOf(s.C), S = s.spars, h = s.rigHit; let best = null, least = 1e9;
  for (const id of ids) { const q = M[mastOf(id)], level = levelOf(id); if ((S.cut[mastOf(id)] ?? 99) <= level || S.lost.includes(id)) continue;
    const y = (q.cuts[level] + q.top) / 2, z = q.z(y); let far = rand() * 7;
    if (h) { const d = h[1].subtract(h[0]).normalize(); far += V3.Cross(new V3(-h[0].x, (y - h[0].y) * .5, z - h[0].z), d).length(); } if (far < least) { least = far; best = id; } }
  return best; }
/** She loses it now. quiet: it is gone without its fall. */
export function lose(s, id, quiet = false) { const flies = id !== 'yard' && mastOf(id) === topMast(s), seen = !quiet && !headless() && !!s.dressed && fall(s, id); strip(s, id); if (flies && !seen) colours(s); }
/** The mast her colours fly from now. */
function topMast(s) { const at = s.colours?.at || new V3(0, 0, s.C.MAST_Z), M = mastsOf(s.C); let best = 'main', d = 1e9; for (const k in M) { const e = Math.abs(M[k].z(at.y || M[k].top) - at.z); if (e < d) { d = e; best = k; } } return best; }

/** One of the yards that are left hangs by one lift: its other end drops, and its sail with it. */
function cockbill(s) { if (headless() || !s.dressed || s.C.rig !== 'ship' && s.C.kind !== 'brigantine') return; const S = s.spars, L = yardsOf(s).filter(y => !y.gone && !y.along && y.key !== 'crossjack' && !(y.level === 0 && rand() < .6)); if (!L.length) return;
  const y = pick(L), src = meshesOf(s, y), q = sailsOf(s).find(o => o.head === y.key); if (!src.length || !q) return;
  const h = src[0].m.parent, node = new B.TransformNode(s.o.id + '_cock', s.root.getScene()); node.parent = h.parent; node.position.set(0, s.C.rig === 'ship' ? s.C.J.MASTS[y.mast].yards[y.mast === 'mizzen' ? 0 : y.sec].y : s.C.SQUARES[y.level].y, .55);
  const meshes = src.map(({ m, q }) => { const c = pieceOf(m, q, m.name + '_cock'); c.parent = node; c.position.copyFrom(h.position).addInPlace(m.position).subtractInPlace(node.position); return c; });
  y.own = { node, meshes }; S.cock = { a: 0, to: (rand() < .5 ? -1 : 1) * between(.24, .46), v: 0, node }; for (const r of ropesOf(s)) if (r.yard === y.key) r.tip = S.cock; if (q.q) q.q.tip = S.cock; else q.sail.tip = S.cock; asLeft(s); }
/** The end of a cockbilled yard, or what hangs from it: p turned about its middle (at height y). */
export function tipped(p, c, y) { const x = p.x, h = p.y - y, k = Math.cos(c.a), n = Math.sin(c.a); p.x = x * k - h * n; p.y = y + x * n + h * k; return p; }

/* ================= the fall ================= */
const PIECES = [], G = 9.8;
/** At most so many wrecks of spars at once: then the oldest is left to the sea. */
const MOST = 12;
/** A weight: where it is, where it was (p), how easily it is moved (w), the water's height under it. */
const point = (v, w) => ({ x: v.x, y: v.y, z: v.z, px: v.x, py: v.y, pz: v.z, w, sea: 0 });
const _a = new V3(), _b = new V3(), _c = new V3(), _u = new V3(), _w = new V3(), _s = new V3(), _q = new B.Quaternion(), UP = new V3(0, 1, 0);
const world = (s, v, o) => V3.TransformCoordinatesToRef(v, s.root.getWorldMatrix(), o), local = (s, v, o) => V3.TransformCoordinatesToRef(v, s.inv, o);
/** Where a part of hers is at this moment (her pivots have turned since the last picture). */
function fresh(n) { const up = []; for (let p = n; p; p = p.parent) up.unshift(p); for (const p of up) p.computeWorldMatrix(true); return n.getWorldMatrix(); }

/** A stiff rod from a to b (world), and the node that carries what is drawn of it. */
function rod(pc, a, b, w, r) { const node = new B.TransformNode('fell', pc.s.root.getScene()), u = b.subtract(a), L = u.length(); node.rotationQuaternion = new B.Quaternion(); const d = { A: point(a, w), B: point(b, w), L, r, a0: a.clone(), b0: b.clone(), u: u.scaleInPlace(1 / L), now: u.clone(), q: new B.Quaternion(), node, struck: [], meshes: [] }; pc.rods.push(d); return d; }
/** Hang mesh m, which is at M in the world now, on a rod. */
function hang(d, m, M) { const q = new B.Quaternion(); M.decompose(undefined, q, _a); m.parent = d.node; m.position.copyFrom(_a); m.rotationQuaternion = q; }
const EXT = new Map();
/** The two ends of a yard (or, along, of a gaff or boom: its jaws and its peak) in its mesh's own frame, worked out once. */
function endsOf(m, q, along) { const key = m.geometry.uniqueId + ':' + (q?.from ?? '') + along; let e = EXT.get(key); if (e) return e; const P = m.getVerticesData('position'), ix = m.getIndices(), c = along ? 2 : 0, from = q?.from || 0, n = q?.count ?? ix.length; let lo = 1e9, hi = -1e9;
  for (let i = from; i < from + n; i++) { const v = P[ix[i] * 3 + c]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const at = w => { const s = new V3(); let k = 0; for (let i = from; i < from + n; i++) { const o = ix[i] * 3; if (Math.abs(P[o + c] - w) < .12) { s.addInPlaceFromFloats(P[o], P[o + 1], P[o + 2]); k++; } } return s.scaleInPlace(1 / k); };
  EXT.set(key, e = along ? [at(hi), at(lo)] : [at(lo), at(hi)]); return e; }

/** The spar id, with everything on it, leaves her and begins to fall. False: it cannot be shown. */
function fall(s, id) { const S = s.spars, C = s.C, mast = mastOf(id), level = levelOf(id), Q = mastsOf(C)[mast], at = Q.at[level]; if (!at) return false;
  while (PIECES.length >= MOST) leave(PIECES[0], 0);
  const lone = id === 'yard', was = S.cut[mast] ?? 99, top = was < 99 ? Q.cuts[was] : Q.top, M = fresh(s.root), pc = { s, id, lone, mast, level, side: 1, dir: UP, age: 0, h: 0, rods: [], links: [], ties: [], late: [], nets: [], stumps: [], free: false, cut: false, gone: false, adrift: 0, down: 0, foam: 0, y: at.y, z: at.z };
  // to leeward, mostly, and rather over her side than along her
  const wl = V3.TransformNormal(s.air.windTo, s.inv); pc.side = (Math.sign(wl.x) || 1) * (rand() < .14 ? -1 : 1); pc.dir = V3.TransformNormal(new V3(pc.side * Math.max(.55, Math.abs(wl.x)), 0, wl.z * (level ? .55 : .25) + rnd(level ? .5 : .2)).normalize(), M).normalize();
  const foot = V3.TransformCoordinates(new V3(at.x, at.y, at.z), M), head = V3.TransformCoordinates(new V3(at.x, top, Q.z(top) + at.z - Q.z(at.y)), M);
  let main = null; const rods = {};
  if (!lone) { main = pc.main = rod(pc, foot, head, 1, at.r);
    for (const m of statics(s)) { const L = cutsOf(m).list.filter(q => q.mast === mast && q.level >= level && q.level < was); if (!L.length) continue;
      const c = pieceOf(m, { from: L[0].from, count: L.reduce((n, o) => n + o.count, 0), lo: L.reduce((v, o) => V3.Minimize(v, o.lo), L[0].lo), hi: L.reduce((v, o) => V3.Maximize(v, o.hi), L[0].hi) }, m.name + '_fell'); hang(main, c, fresh(m)); main.meshes.push(c); }
    // (the splinters of its lower end, turned to the spar's own line)
    const of = stumps(s.root.getScene()), e = Object.assign(of.put({ node: main.node, x: 0, y: 0, z: 0, r: at.r }), { of }), r = at.r * .95; B.Quaternion.FromUnitVectorsToRef(UP, main.u, _q); e.local = B.Matrix.Compose(new V3(r, r, r), _q.multiply(B.Quaternion.RotationYawPitchRoll(rnd(3), Math.PI, 0)), foot); pc.stumps.push(e); }
  for (const y of yardsOf(s)) { if (y.gone || y.mast !== mast || y.level < level) continue; const L = meshesOf(s, y); if (!L.length) continue;
    const size = e => e.q?.count ?? e.m.getTotalIndices(), big = L.reduce((a, b) => size(b) > size(a) ? b : a), W = fresh(big.m), ends = endsOf(big.m, big.q, y.along).map(e => V3.TransformCoordinates(e, W)), d = rods[y.key] = rod(pc, ends[0], ends[1], y.along ? 1.7 : 2, .16);
    for (const { m, q } of L) { const c = pieceOf(m, q, m.name + '_fell'); hang(d, c, fresh(m)); d.meshes.push(c); }
    if (lone) { pc.main = d; continue; }
    // its parrel or its jaws hold it to the mast, and a lift from higher up each end of it: one of them parts as she goes, or soon after
    const kc = y.key === 'lateen' ? .42 : y.along ? 0 : .5, mid = V3.Lerp(ends[0], ends[1], kc), up = k => V3.Lerp(foot, head, k), k = Math.max(.02, Math.min(.98, V3.Dot(mid.subtract(foot), main.u) / main.L)), hi = /oom$/.test(y.key) ? .75 : Math.min(1, k + (y.along ? .22 : .3)), first = rand() < .5 ? 0 : 1;
    pc.links.push({ a: main, ka: k, b: d, kb: kc, len: V3.Distance(mid, up(k)) + .3, until: rand() < .35 ? between(1.5, 5) : 1e9 });
    for (const e of y.along ? [1] : [0, 1]) pc.links.push({ a: main, ka: hi, b: d, kb: e, len: V3.Distance(ends[e], up(hi)) * 1.03, until: e === first && !y.along ? between(.4, 2.2) : between(4, 40) }); }
  if (!pc.main) return false;
  for (const q of sailsOf(s)) { const m = q.sail.mesh; if (q.mast !== mast || q.level < level || q.sail.gone || lone && !q.head || !m.isEnabled() || !m.getTotalVertices()) continue; const hold = q.head ? rods[q.head] : main; if (!hold) continue;
    const M0 = fresh(m).clone(); q.sail.home = m.parent; q.sail.falls = true;
    if (q.q?.fz && q.q.fz.h >= 0 && q.q.fz.h < .6) { hang(hold, m, M0); pc.nets.push({ mesh: m, furled: true, sail: q.sail, rips: 0 }); }   // (rolled up on its yard, it goes as part of it)
    else pc.nets.push(net(pc, q, m, M0, hold, rods)); }
  if (lone) { // a yard on its own: it hangs by the one lift that is left, and swings, till that goes as well
    const y0 = new V3(0, Q.top - .9, at.z), w0 = V3.TransformCoordinates(y0, M), e = rand() < .5 ? 0 : 1, far = k => V3.Distance(w0, k ? pc.main.b0 : pc.main.a0) * 1.05; pc.ties.push(tie(y0, pc.main, e, far(e), between(2.2, 5.5)), tie(y0, pc.main, 1 - e, far(1 - e), .12)); pc.free = true; pc.until = pc.ties[0].until + between(.1, 9); }
  else { // light spars as often as not are held up by their own rigging and hang head down from the break; the rest go over the side
    pc.kick = between(.17, .3) * main.L; pc.hangs = rand() < [0, .34, .6][level]; pc.over = pc.hangs ? 9 : between(.95, 1.45); pc.until = level === 0 ? between(16, 30) : pc.hangs ? between(12, 34) : between(13, 28); pc.foot = new V3(at.x, at.y, at.z); pc.slack = between(.6, 2.2); }
  PIECES.push(pc); ruin(s, pc); IMPACT.rig(s, new V3(-6, at.y, at.z), new V3(1, 0, 0), pc.dir.scale(120), 'round', level ? 6 : 24); chop(foot, pc.dir, level ? 1 : 1.9, s); sound('crack', foot, 1);
  if (!lone && mast === topMast(s)) { pc.flag = true; s.colours = { at: local(s, head, new V3()), on: true }; }
  return true; }

/** A rope from her (v, her own frame) to a rod at k along it, len long; it parts at `until` (s after the break). */
const tie = (v, d, k, len, until) => ({ v, d, k, len, until });
/** Timber breaking at p, thrown along d. */
function chop(p, d, k, ship) { const out = (lo, hi, open) => { const v = between(lo, hi); return new V3(d.x * v + rnd(open), d.y * v + rnd(open) + rand() * 2.5, d.z * v + rnd(open)); };
  IMPACT.dust(p, d, 1.4 * k, 1.7 * k, { n: Math.round(1 + 1.5 * k), open: .4, long: 1, a: .85 }); IMPACT.shred(p, 16 * k, d, 2, 9, .5, 2.5, .08, .5);
  for (let i = Math.round(9 * k); i--;) { const l = sizeRoll(.25, 1.7), w = between(.05, .09); DEBRIS.piece(i % 4 ? 'splinter' : 'plank', p.add(new V3(rnd(.4), rnd(.5), rnd(.4))), out(1, 5.5, 2), i % 4 ? new V3(l * w, l * w * .7, l) : new V3(.12, .05, l), pick(i % 3 ? WOOD.fresh : WOOD.old), ship); } }
/** A spar strikes the water at p, k: how hard. */
function plunge(p, v, k) { IMPACT.water(p, v, 'plop', 8 + 46 * k); if (k > .5) { for (let i = 0; i < 3; i++) SHOTFX.jet(p.add(new V3(rnd(1.6), 0, rnd(1.6))), between(1.2, 3) * k, between(.7, 1.3) * k, .3, new V3(rnd(.3), 0, rnd(.3)), .9); burst(SHOTFX.mist, p.add(UP), 2, () => new V3(rnd(1), 1.5, rnd(1)), .8, 0, .7); } sound('splash', p, Math.min(1, .35 + k * .5)); }

/* ---------- canvas ---------- */
/** A sail as a net of points: held along its head, for a moment at its lower corners, and by nothing in between. */
function net(pc, q, mesh, M0, hold, rods) { const n = mesh.getTotalVertices(), M = Math.round(Math.sqrt(n)), N = M - 1, P = mesh.getVerticesData('position'), X = new Float32Array(n * 3), rest = new Float32Array(n * 2), drop = new Float32Array(n), pins = [];
  for (let i = 0; i < n; i++) { V3.TransformCoordinatesFromFloatsToRef(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], M0, _a); X[i * 3] = _a.x; X[i * 3 + 1] = _a.y; X[i * 3 + 2] = _a.z; }
  const at = a => new V3(X[a * 3], X[a * 3 + 1], X[a * 3 + 2]), far = (a, b) => Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]);
  for (let i = 0; i <= N; i++) for (let j = N; j >= 0; j--) { const a = i * M + j; if (i < N) rest[a * 2] = far(a, a + M); if (j < N) { rest[a * 2 + 1] = far(a, a + 1); drop[a] = drop[a + 1] + rest[a * 2 + 1]; } }
  /** Make point a fast to rod d where it lies now, or (no rod) to the ship. */
  const pin = (a, d, until) => { const e = { a, d, until }; if (d) { e.k = V3.Dot(at(a).subtract(d.a0), d.u); e.off = at(a).subtract(d.a0).subtract(d.u.scale(e.k)); } else e.v = local(pc.s, at(a), new V3()); pins.push(e); };
  if (q.tack) { const go = between(.7, 2.4); for (let i = 0; i <= N; i++) pin(i * M + N, hold, go); pin(0, null, between(9, pc.until + 2)); }   // (a jib's halyard lets go, and it hangs from the bowsprit by its tack)
  else { // now and then half its head tears off the yard, and it hangs by a corner
    const half = rand() < .3 ? Math.floor(between(.25, .75) * N) : N, side = rand() < .5; for (let i = 0; i <= N; i++) pin(i * M + N, hold, (side ? i : N - i) > half ? between(1.2, 2) : 1e9);
    if (q.foot) for (const a of [0, N * M]) pin(a, rods[q.foot] || null, rods[q.foot] ? between(.8, 6) : between(.25, .9));
    if (q.foot === 'boom' || q.foot === 'foreBoom') for (let j = 1; j < N; j += 2) pin(j, pc.main, between(3, 30)); }
  // no two parts of it are alike: some catch the wind more, some gather into folds, some hang in the water where others are borne up; the edges go under first
  const p = rnd(3), q_ = rnd(3), fold = new Float32Array(n), dip = new Float32Array(n); for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const a = i * M + j, e = Math.min(i, N - i, j, N - j); fold[a] = .5 + .5 * Math.sin(i * 1.25 + p + j * .3) * Math.sin(j * 1.05 + q_ - i * .4); dip[a] = Math.max(0, .03 + .34 * Math.sin(i * .8 + q_ * 2 + j * .5) * Math.sin(j * .7 + p * 2) + (e < 2 ? .1 - e * .04 : 0) + (rand() - .5) * .16); }
  mesh.parent = null; mesh.position.setAll(0); mesh.rotationQuaternion = null; mesh.rotation.setAll(0);
  return { mesh, fold, dip, soak: 0, rips: Math.round(between(3, 6)), sail: q.sail, N, X, O: X.slice(), rest, drop, pins, fixed: new Uint8Array(n), ix: mesh.getIndices(), nor: new Float32Array(n * 3), tack: q.tack, lag: 0, turn: 0, h: 0 }; }
/** What the fall does to the cloth itself (tears.ts keeps the picture of it): a tear at a time as it goes, and once it is in the sea it darkens, in blotches, as the wet
 *  gets into it. A little is done each frame. */
function spoil(c, pc) { const T = pc.s.sm.torn, r = c.cloth ||= T.sails.find(o => o.mesh === c.mesh); if (!r?.tile) return;
  if (c.rips > 0 && r.c) { c.rips--; own(() => T.tear(r, between(.1, .9), between(.08, .85))); return; }
  if (c.dyed === T.T || (c.furled ? pc.wet === undefined : !c.soak)) return; const n = T.T, W = Math.sqrt(T.now.length / 4), [x0, y0] = r.tile, p = c.blot ??= own(() => rnd(9)), from = c.dyed || 0, to = c.dyed = Math.min(n, from + Math.ceil(n / 14)), d = T.now;
  for (let j = from; j < to; j++) { const v = j / n * 6.283; for (let i = 0; i < n; i++) { const u = i / n * 6.283, k = .5 + .5 * Math.sin(u * 1.3 + p + 1.7 * Math.sin(v * 1.1 + p)) * Math.sin(v * 1.9 - p + Math.sin(u * 2.3)), o = ((y0 + j) * W + x0 + i) * 4, wet = 95 + 160 * k; if (d[o + 2] < wet) d[o + 2] = wet; d[o] = Math.min(d[o], 96 - 70 * k); } }
  T.hurt = true; if (to === n) T.mark(x0, y0, x0 + n, y0 + n); }
const _lo = new V3(), _hi = new V3();
function flog(c, pc, dt, wind) { const { N, X, O, rest, drop, pins, fixed } = c, s = pc.s, M = N + 1, n = M * M, C = s.C, live = !pc.gone; fixed.fill(0);
  // the water under it: read at its corners and its middle, and drawn between them
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < n * 3; i += 3) { const x = X[i], z = X[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const w = Math.max(.5, x1 - x0), l = Math.max(.5, z1 - z0), s00 = seaEnv.sea(x0, z0), s10 = seaEnv.sea(x1, z0), s01 = seaEnv.sea(x0, z1), s11 = seaEnv.sea(x1, z1), mid = seaEnv.sea((x0 + x1) / 2, (z0 + z1) / 2) - (s00 + s10 + s01 + s11) / 4;
  const steps = Math.min(3, Math.ceil(dt / .017)), h = dt / steps, air = Math.exp(-.75 * h), slow = Math.exp(-3.2 * h), m = s.inv.m, vx0 = s.vel.x * h, vz0 = s.vel.z * h;
  if (!c.h) for (let i = 0; i < n * 3; i += 3) { O[i] -= vx0; O[i + 2] -= vz0; }
  let ratio = c.h ? h / c.h : 1, sunk = 0; c.h = h; const { fold, dip, soak } = c;
  for (let k = 0; k < steps; k++, ratio = 1) { const gust = 1 + .5 * Math.sin((pc.age + k * h) * 2.3 + N);
    for (let i = 0; i < n; i++) { const o = i * 3, x = X[o], y = X[o + 1], z = X[o + 2], u = (x - x0) / w, v = (z - z0) / l, sea = (s00 * (1 - u) + s10 * u) * (1 - v) + (s01 * (1 - u) + s11 * u) * v + mid * 16 * u * (1 - u) * v * (1 - v) - pc.down, wet = y < sea + .08, d = (wet ? slow : air) * ratio; if (wet) sunk++;
      let vx = (x - O[o]) * d, vy = (y - O[o + 1]) * d, vz = (z - O[o + 2]) * d; O[o] = x; O[o + 1] = y; O[o + 2] = z;
      if (wet) vy = vy * .5 + (sea + .06 - soak * dip[i] - y) * .18; else { const e = (.3 + fold[i] * .95) * gust * h * h; vx += wind.x * e; vz += wind.z * e; vy -= G * h * h; }
      X[o] = x + vx; X[o + 1] = y + vy; X[o + 2] = z + vz; }
    for (const e of pins) { if (pc.age > e.until || !e.d && pc.gone) continue; const o = e.a * 3, D = e.d; fixed[e.a] = 1;
      if (D) { e.off.rotateByQuaternionToRef(D.q, _a); X[o] = D.A.x + D.now.x * e.k + _a.x; X[o + 1] = D.A.y + D.now.y * e.k + _a.y; X[o + 2] = D.A.z + D.now.z * e.k + _a.z; } else { world(s, e.v, _a); X[o] = _a.x; X[o + 1] = _a.y; X[o + 2] = _a.z; } }
    for (let it = 0; it < 4; it++) for (let i = 0; i <= N; i++) for (let j = N; j >= 0; j--) { const a = i * M + j, e = 1 - (c.tack ? .72 : .5) * soak * fold[a]; if (i < N) keep(X, a, a + M, rest[a * 2] * e, fixed); if (j < N) keep(X, a + 1, a, rest[a * 2 + 1] * e, fixed); }
    // it does not stretch: no point is further from the head than there is cloth
    if (!c.tack) for (let i = 0; i <= N; i++) { const t = i * M + N; if (!fixed[t]) continue; for (let j = N - 2; j >= 0; j -= 2) keep(X, t, t - N + j, drop[t - N + j] * 1.02, fixed); }
    // over her rail and her deck, not through them
    if (live) for (let i = 0; i < n; i++) { if (fixed[i]) continue; const o = i * 3, x = X[o], y = X[o + 1], z = X[o + 2], lz = x * m[2] + y * m[6] + z * m[10] + m[14]; if (lz < C.Z0 || lz > C.Z1) continue; const lx = x * m[0] + y * m[4] + z * m[8] + m[12], hw = C.halfW(C.sAt(lz)) + .1; if (Math.abs(lx) > hw) continue; const ly = x * m[1] + y * m[5] + z * m[9] + m[13], top = C.topY(C.sAt(lz)) + .12; if (ly > top || ly < -2) continue;
      if (Math.abs(lx) > hw - .6 && ly < top - .6) { const e = Math.sign(lx) * (hw - Math.abs(lx)); X[o] += m[0] * e; X[o + 1] += m[4] * e; X[o + 2] += m[8] * e; } else { X[o + 1] += (top - ly) * .6; O[o] += (x - vx0 - O[o]) * .3; O[o + 2] += (z - vz0 - O[o + 2]) * .3; } } }
  if (sunk > n * steps * .12) c.soak = Math.min(1, soak + dt / 4.5);   // (it takes some seconds to be wet through)
  _lo.setAll(1e9); _hi.setAll(-1e9); for (let i = 0; i < n * 3; i += 3) { _lo.minimizeInPlaceFromFloats(X[i], X[i + 1], X[i + 2]); _hi.maximizeInPlaceFromFloats(X[i], X[i + 1], X[i + 2]); }
  B.VertexData.ComputeNormals(X, c.ix, c.nor); c.mesh.updateVerticesData('position', X); c.mesh.updateVerticesData('normal', c.nor); c.mesh.getBoundingInfo().reConstruct(_lo, _hi, c.mesh.computeWorldMatrix(true)); }
/** Points a and b of X are no further apart than r. */
function keep(X, a, b, r, fixed) { const p = a * 3, q = b * 3, x = X[q] - X[p], y = X[q + 1] - X[p + 1], z = X[q + 2] - X[p + 2], d2 = x * x + y * y + z * z; if (d2 <= r * r) return; const fa = fixed[a], fb = fixed[b]; if (fa && fb) return; const k = 1 - r / Math.sqrt(d2), ka = fa ? 0 : fb ? k : k * .5, kb = fb ? 0 : fa ? k : k * .5;
  X[p] += x * ka; X[p + 1] += y * ka; X[p + 2] += z * ka; X[q] -= x * kb; X[q + 1] -= y * kb; X[q + 2] -= z * kb; }

/* ---------- the rods ---------- */
/** Move the place k along rod d by (x, y, z), its ends as their weights allow. */
function shift(d, k, x, y, z) { const a = d.A, b = d.B, wa = (1 - k) * a.w, wb = k * b.w, n = (1 - k) * wa + k * wb; if (n < 1e-6) return; const f = wa / n, g = wb / n; a.x += x * f; a.y += y * f; a.z += z * f; b.x += x * g; b.y += y * g; b.z += z * g; }
const ease = (d, k) => (1 - k) * (1 - k) * d.A.w + k * k * d.B.w;
const on = (d, k, o) => o.set(d.A.x + (d.B.x - d.A.x) * k, d.A.y + (d.B.y - d.A.y) * k, d.A.z + (d.B.z - d.A.z) * k);
/** The place k along d is no further than len from p: pulled that much of the way back (stiff). */
function rein(d, k, p, len, stiff) { on(d, k, _a); const x = p.x - _a.x, y = p.y - _a.y, z = p.z - _a.z, r = Math.hypot(x, y, z); if (r <= len) return; const f = (r - len) / r * stiff; shift(d, k, x * f, y * f, z * f); }
function swing(pc, dt, wind) { const s = pc.s, m = pc.main, n = Math.min(4, Math.ceil(dt / .012)), h = dt / n, C = s.C, near = !pc.gone, vx = s.vel.x * h, vz = s.vel.z * h;
  for (const d of pc.rods) for (const p of [d.A, d.B]) { p.sea = seaEnv.sea(p.x, p.z); if (!pc.h) { p.px = p.x - vx; p.pz = p.z - vz; } }
  if (!pc.h && pc.kick) { m.B.px -= pc.dir.x * pc.kick * h; m.B.pz -= pc.dir.z * pc.kick * h; }
  const stump = near && pc.foot ? world(s, pc.foot, new V3()) : null, float = pc.down > 0 ? .86 : 2.1, still = pc.hangs && pc.age > 3 ? Math.exp(-.5 * h) : 1; let ratio = pc.h ? h / pc.h : 1; pc.h = h;
  for (let k = 0; k < n; k++, ratio = 1) { pc.aboard = false;
    for (const d of pc.rods) for (const p of [d.A, d.B]) { const deep = p.sea - p.y + d.r + .1; let x = (p.x - p.px) * ratio, y = (p.y - p.py) * ratio, z = (p.z - p.pz) * ratio; p.px = p.x; p.py = p.y; p.pz = p.z;
      if (deep > 0) { const g = Math.min(1, deep / (d.r * 2 + .25)), f = Math.exp(-1.7 * g * h); x *= f; z *= f; y = y * Math.exp(-3.4 * g * h) + G * float * g * h * h; } else { x += wind.x * .05 * h * h; z += wind.z * .05 * h * h; if (still < 1) { x = vx + (x - vx) * still; y *= still; z = vz + (z - vz) * still; } }   // (what hangs in her rigging does not swing for long)
      p.x += x; p.y += y - G * h * h; p.z += z; }
    for (let it = 0; it < 6; it++) { const fast = stump && !pc.free;   // (still on her stump, by the last of its fibres)
      if (fast) { m.A.x = stump.x; m.A.y = stump.y; m.A.z = stump.z; } else if (stump && pc.hangs && !pc.cut) rein(m, 0, stump, pc.slack, .8);
      for (const d of pc.rods) { const x = d.B.x - d.A.x, y = d.B.y - d.A.y, z = d.B.z - d.A.z, r = Math.hypot(x, y, z) || 1, held = fast && d === m, f = (r - d.L) / r, a = held ? 0 : f * .5, b = f - a; d.A.x += x * a; d.A.y += y * a; d.A.z += z * a; d.B.x -= x * b; d.B.y -= y * b; d.B.z -= z * b; }
      for (const e of pc.links) { if (pc.age > e.until) continue; on(e.a, e.ka, _a); on(e.b, e.kb, _b); const x = _b.x - _a.x, y = _b.y - _a.y, z = _b.z - _a.z, r = Math.hypot(x, y, z); if (r <= e.len) continue; const wa = ease(e.a, e.ka) * .35, wb = ease(e.b, e.kb), f = (r - e.len) / r / (wa + wb); shift(e.a, e.ka, x * f * wa, y * f * wa, z * f * wa); shift(e.b, e.kb, -x * f * wb, -y * f * wb, -z * f * wb); }
      if (!near) continue;
      if (!pc.cut) for (const e of pc.ties) if (pc.age < e.until) rein(e.d, e.k, world(s, e.v, _b), e.len, .35);
      for (const d of pc.rods) for (let i = 0; i <= 5; i++) if (d === m || i % 5 === 0) fend(pc, d, i / 5, C, h, it, vx, vz); }
    // what lies across her deck slides off, and is heaved over the side once it is cut free
    if (pc.aboard && pc.free && pc.age > 5) { V3.TransformNormalToRef(_c.set(pc.side * (pc.cut ? 1.9 : .35) * h, 0, 0), s.root.getWorldMatrix(), _c); for (const d of pc.rods) for (const p of [d.A, d.B]) { p.x += _c.x; p.z += _c.z; p.px += _c.x; p.pz += _c.z; } }
  }
  // each turns with its line, without spinning about it; what is drawn follows
  for (const d of pc.rods) { d.now.set(d.B.x - d.A.x, d.B.y - d.A.y, d.B.z - d.A.z).normalize(); d.u.rotateByQuaternionToRef(d.q, _u); if (V3.Dot(_u, d.now) > -.9999) { B.Quaternion.FromUnitVectorsToRef(_u, d.now, _q); _q.multiplyToRef(d.q, d.q); d.q.normalize(); }
    d.node.rotationQuaternion.copyFrom(d.q); d.a0.rotateByQuaternionToRef(d.q, _a); d.node.position.set(d.A.x - _a.x, d.A.y - _a.y, d.A.z - _a.z); d.node.computeWorldMatrix(true); } }
/** Her side, her rail and the mast it came off stop it: the place u along rod d is put out of them. */
function fend(pc, d, u, C, h, it, vx, vz) { const s = pc.s; on(d, u, _a); local(s, _a, _b); if (_b.z < C.Z0 || _b.z > C.Z1 || _b.y < -3) return; const top = C.topY(C.sAt(_b.z)) + d.r, hw = C.halfW(C.sAt(_b.z)) + d.r, out = (x, y) => { V3.TransformNormalToRef(_c.set(x, y, 0), s.root.getWorldMatrix(), _c); shift(d, u, _c.x, _c.y, _c.z); };
  if (_b.y > top) { if (d === pc.main && pc.free && Math.abs(_b.x) < .8 && Math.abs(_b.z - pc.z) < .8 && _b.y < pc.y - .6) out(pc.side * (.8 - Math.abs(_b.x)), 0); return; }
  if (Math.abs(_b.x) > hw) return; const up = top - _b.y, side = hw - Math.abs(_b.x); if (up < side + .4) { out(0, up); pc.aboard = true; } else out(Math.sign(_b.x || pc.side) * side, 0);
  if (it) return; const p = u < .5 ? d.A : d.B, fell = (p.py - p.y) / h; p.px += (p.x - p.px - vx) * .1; p.pz += (p.z - p.pz - vz) * .1;
  if (!d.hit && pc.age > .5 && fell > 2.2) { d.hit = true; const q = on(d, u, new V3()), k = Math.min(1.6, fell / 9) * (d === pc.main ? 1 : .6); own(() => chop(q, new V3(pc.dir.x * .3, .8, pc.dir.z * .3), k * (pc.level ? 1 : 1.7), s)); sound('crack', q, Math.min(1, k)); } }   // (the first blow breaks timber)

/* ---------- loose ends: shrouds and stays that have parted ---------- */
const STRANDS = 12, KNOTS = 9;
function looseOf(s) { const S = s.spars; if (S.loose) return S.loose; const lines = Array.from({ length: STRANDS }, () => Array.from({ length: KNOTS }, () => new V3())), mesh = ropeLook(B.MeshBuilder.CreateLineSystem(s.o.id + 'loose', { lines, updatable: true }, s.root.getScene()), 'standing'); mesh.parent = s.root; mesh.alwaysSelectAsActiveMesh = true; return S.loose = { mesh, list: [], pos: new Float32Array(STRANDS * KNOTS * 3) }; }
/** A rope's end hanging from her at v (her own frame), len long, lying at first along the way to `to`. o: { d, k, pc }: its other end is still fast to a rod. */
function strand(s, v, to, len, o = {}) { const L = looseOf(s), P = [], a = world(s, v, new V3()), b = world(s, to, new V3()); if (L.list.length >= STRANDS) L.list.shift(); for (let i = 0; i < KNOTS; i++) P.push(point(V3.Lerp(a, b, i / (KNOTS - 1)), 1)); L.list.push({ v, P, seg: len / (KNOTS - 1), left: between(45, 160), ...o }); }
function sway(s, dt, wind) { const L = s.spars.loose; if (!L) return; L.mesh.setEnabled(L.list.length > 0); if (!L.list.length) return; const h = Math.min(dt, .034), m = s.inv.m, P = L.pos; let o = 0;
  for (let i = L.list.length; i--;) if ((L.list[i].left -= dt) < 0) L.list.splice(i, 1);
  for (const r of L.list) { const e = r.P[KNOTS - 1], sea = seaEnv.sea(e.x, e.z), a = r.P[0]; if (r.d && (r.pc.cut || r.pc.gone)) { r.d = null; r.left = Math.min(r.left, between(14, 40)); }
    for (const p of r.P) { const wet = p.y < sea, f = Math.exp((wet ? -4 : -.9) * h), x = (p.x - p.px) * f, y = (p.y - p.py) * f, z = (p.z - p.pz) * f; p.px = p.x; p.py = p.y; p.pz = p.z; p.x += x + (wet ? 0 : wind.x * .35 * h * h); p.y += y + (wet ? (sea - p.y) * .1 : -G * h * h); p.z += z + (wet ? 0 : wind.z * .35 * h * h); }
    world(s, r.v, _a); if (r.d) { on(r.d, r.k, _b); if (r.tie) r.seg = r.tie.len * 1.05 / (KNOTS - 1); }
    for (let it = 0; it < 5; it++) { a.x = _a.x; a.y = _a.y; a.z = _a.z; if (r.d) { e.x = _b.x; e.y = _b.y; e.z = _b.z; }
      for (let i = 0; i < KNOTS - 1; i++) { const p = r.P[i], q = r.P[i + 1], x = q.x - p.x, y = q.y - p.y, z = q.z - p.z, d = Math.hypot(x, y, z); if (d <= r.seg) continue; const f = 1 - r.seg / d, k = i === 0 ? 0 : r.d && i === KNOTS - 2 ? 1 : .5; p.x += x * f * k; p.y += y * f * k; p.z += z * f * k; q.x -= x * f * (1 - k); q.y -= y * f * (1 - k); q.z -= z * f * (1 - k); } }
    for (const p of r.P) { P[o++] = p.x * m[0] + p.y * m[4] + p.z * m[8] + m[12]; P[o++] = p.x * m[1] + p.y * m[5] + p.z * m[9] + m[13]; P[o++] = p.x * m[2] + p.y * m[6] + p.z * m[10] + m[14]; } }
  P.fill(0, o); L.mesh.updateVerticesData('position', P); }
/** What the fall leaves hanging: the ropes that held the spar, cut through. Some still have hold of it, and keep it alongside. */
function ruin(s, pc) { const C = s.C, M = mastsOf(C)[pc.mast], y0 = M.cuts[pc.level], hit = [], its = p => p.y > y0 - .3 && Math.abs(p.x) < 3 && Math.abs(p.z - M.z(p.y)) < 3, off = p => Math.abs(p.z - pc.z);
  for (const r of s.ropes || []) for (const l of r.lines) if (l.length === 2 && !bare(s, l[0]) && !bare(s, l[1]) && its(l[0]) !== its(l[1])) hit.push(its(l[0]) ? [l[1], l[0]] : [l[0], l[1]]);
  if (pc.lone) { if (hit.length) { const q = pick(hit); strand(s, q[0], q[1], V3.Distance(q[0], q[1]) * .6); } return; }
  const low = hit.filter(q => q[0].y < C.topY(C.sAt(q[0].z)) + 1.4 && Math.sign(q[0].x) === pc.side && off(q[0]) < 9), high = hit.filter(q => q[0].y > 7 || off(q[0]) > 9), few = (L, n) => L.map(q => [rand(), q]).sort((a, b) => a[0] - b[0]).slice(0, n).map(q => q[1]);
  // the lee shrouds still have hold of it: two or three of them hold it to her side once it is down
  if (!pc.hangs) { const L = low.length ? low : [[new V3(pc.side * C.halfW(C.sAt(pc.z)), C.topY(C.sAt(pc.z)) - .3, pc.z - 1)]]; for (let i = 0; i < (pc.level ? 2 : 3); i++) { const v = pick(L)[0]; pc.late.push({ v, k: [.12, .45, .3][i] + rnd(.08), len: between(3.5, 6.5) + v.y + (i === 1 ? 3 : 0) }); } }
  for (const q of few(high, 3)) strand(s, q[0], q[1], Math.min(V3.Distance(q[0], q[1]) * between(.5, .95), q[0].y + 4)); for (const q of few(low, 2)) strand(s, q[0], q[1], between(5, 9));
  for (let i = 0; i < 2; i++) strand(s, new V3(rnd(.2), pc.y, pc.z + rnd(.2)), new V3(rnd(2), pc.y - 3, pc.z + rnd(2)), between(3, Math.max(4, pc.y * .5))); }

/* ---------- from the break to the bottom ---------- */
function run(pc, i, dt) { const s = pc.s, m = pc.main; pc.age += dt; seaEnv.wind(1, _w); if (s.gone && !pc.gone) pc.gone = pc.cut = pc.free = true;
  if (!pc.free) { // on its stump: it goes when it leans too far, and jumps clear as it does
    const M = s.root.getWorldMatrix().m, lean = Math.acos(Math.max(-1, Math.min(1, m.now.x * M[4] + m.now.y * M[5] + m.now.z * M[6])));
    if (lean > pc.over || pc.age > (pc.hangs ? 3.2 : 6)) { pc.free = true; if (!pc.hangs) own(() => { const v = between(.4, 1.6) * pc.h; m.A.px -= pc.dir.x * v; m.A.pz -= pc.dir.z * v; m.A.py -= between(.2, 1.4) * pc.h; chop(new V3(m.A.x, m.A.y, m.A.z), pc.dir, .6, s); });
      for (const e of pc.late) { const far = V3.Distance(world(s, e.v, new V3()), on(m, e.k, _s)), q = tie(e.v, m, e.k, Math.max(far, e.len), pc.until); q.home = e.len; pc.ties.push(q); own(() => strand(s, e.v, local(s, _s, new V3()), e.len, { d: m, k: e.k, pc, tie: q })); } } }
  for (const e of pc.ties) if (e.home && pc.wet !== undefined) e.len = Math.max(e.home, e.len - dt * .8);   // (the drag of the water brings it in along her side)
  if (!pc.cut && pc.age > pc.until) { pc.cut = true; own(() => { chop(on(m, 0, new V3()), UP, .35, s); if (pc.level === 2 || pc.lone) { on(m, .5, _s); WRECK.strew('few', 3, _s.x, _s.z, 4, { rise: .8 }); } else { on(m, between(.2, .4), _s); WRECK.clump(_s.x, _s.z, pc.level ? .9 : 1.3, { rise: .9 }); if (!pc.level) { on(m, .85, _s); WRECK.clump(_s.x, _s.z, .7, { rise: .9 }); } } }); }
  if (pc.cut) { pc.adrift += dt; pc.life ||= own(() => between(26, 48)); if (pc.adrift > pc.life) pc.down = Math.min(6, pc.down + dt * (.12 + pc.down * .3)); }
  swing(pc, dt, _w);
  // each part of it that meets the water throws it up, once
  for (const d of pc.rods) for (const u of d === m && m.L > 9 ? [0, .35, .7, 1] : [0, 1]) { if (d.struck.includes(u)) continue; on(d, u, _s); const sea = d.A.sea + (d.B.sea - d.A.sea) * u; if (_s.y > sea) continue; d.struck.push(u); pc.wet ??= pc.age;
    const p = u < .5 ? d.A : d.B, v = new V3(p.x - p.px, p.y - p.py, p.z - p.pz).scaleInPlace(1 / pc.h), fast = v.length(); if (fast > 2.5) { const q = new V3(_s.x, sea, _s.z); own(() => plunge(q, v, Math.min(1.5, fast / 14) * (d === m ? pc.level === 0 ? 1.35 : 1 : .7))); } }
  // dragged along, it breaks the water
  if (pc.wet !== undefined && !pc.cut && s.vel.length() > 1.2 && (pc.foam -= dt) < 0) own(() => { pc.foam = between(.5, .9); on(m, rand(), _s); const sea = seaEnv.sea(_s.x, _s.z); if (_s.y > sea + .4) return; _s.y = sea; SHOTFX.foamAt(_s, .5, between(1.4, 2.4), between(1.8, 3), .4); burst(SHOTFX.drops, _s, 4, () => new V3(s.vel.x * .4 + rnd(.8), between(.6, 1.9), s.vel.z * .4 + rnd(.8)), .8, 0, () => between(.3, .6)); });
  const eye = SEA.activeCamera?.globalPosition, far = eye ? Math.hypot(m.A.x - eye.x, m.A.z - eye.z) : 0, hidden = pc.hide && !pc.cut;   // (hide: she is yours, and you are at her guns)
  for (const c of pc.nets) { c.mesh.setEnabled(!hidden); spoil(c, pc); if (c.furled) continue; c.lag += dt; if (hidden || (far > 260 || c.soak === 1) && ++c.turn % (far > 600 ? 5 : 2)) continue; flog(c, pc, Math.min(.05, c.lag), _w); c.lag = 0; }
  // her colours come down with their mast, and go up again on another
  if (pc.flag) { if (pc.age < 5.5 && pc.wet === undefined && !pc.gone) local(s, on(m, 1, _s), s.colours.at); else { pc.flag = false; pc.hoist = pc.age + 9; s.colours.on = false; } flags(s); } else if (pc.hoist && pc.age > pc.hoist) { pc.hoist = 0; colours(s); }
  if (pc.down > 4 || pc.adrift > 12 && far > 900) leave(pc, i); }
/** The sea has it: what is left of it is wreckage like the rest. */
function leave(pc, i) { on(pc.main, .5, _s); if (pc.hoist) colours(pc.s); if (pc.down < 1 && !pc.cut) WRECK.clump(_s.x, _s.z, 1, { rise: 1.5 }); dismiss(pc, i); }
function dismiss(pc, i) { PIECES.splice(i, 1); for (const c of pc.nets) { c.mesh.parent = c.sail.home; c.mesh.setEnabled(false); } for (const d of pc.rods) d.node.dispose(); for (const e of pc.stumps) e.of.take(e); }

/* ================= going down ================= */
/** She is sinking (ship.ts: 26 s of it, and some seconds more until the sea has covered her): one after another her masts go as she lists; at the last the
 *  water closes over her and boils with the air out of her, and what will float comes up. */
function founder(s, dt) { const S = s.spars, C = s.C, L = C.L, T = s.sinking, big = L / 30;
  S.founder ||= { masts: Object.keys(mastsOf(C)).map(k => [rand(), k]).sort((a, b) => a[0] - b[0]).map(([, k], i, a) => ({ k, at: 4 + 15 * (i + between(.1, .8)) / a.length, id: k + (rand() < .3 ? 1 : 0) })), boil: 0, lace: 0, out: 0, clumps: Math.round(2 + 3 * big), left: 14 }; const F = S.founder;
  for (const e of F.masts) if (T > e.at && !e.done) { e.done = true; if ((S.cut[e.k] ?? 99) > levelOf(e.id)) lose(s, e.id); }
  // what is loose on her decks floats off as the water reaches it, and more comes up after her
  const due = Math.round((10 + 22 * big) * Math.min(1, Math.max(0, (T - 7) / 25))); while (F.out < due) { F.out += 3; const p = world(s, new V3(rnd(C.BEAM * 1.3), 0, C.Z0 + L * rand()), _s); WRECK.strew('hull', 3, p.x, p.z, 3 + 5 * big + Math.max(0, T - 14) * .5, { rise: T > 14 ? 3 : 1.2, push: T > 20 ? 2.2 : 1 }); }
  if (F.clumps && T > F.left) { F.clumps--; F.left = T + between(1.5, 4); const a = rand() * 6.283, d = between(.1, .55) * L, p = world(s, new V3(0, 0, C.Z0 + L * between(.2, .8)), _s); WRECK.clump(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, between(.7, 1.15) * Math.min(1.2, .6 + .4 * big), { rise: 3 }); }
  const hard = Math.min(1, (T - 9) / 14) * (T > 31 ? Math.max(0, (36 - T) / 5) : 1); if (hard <= 0 || (F.boil -= dt) > 0) return; F.boil = between(.1, .24) / (.35 + hard);
  // (only where the sea is over her deck, or nearly)
  const z = C.Z0 + L * (.06 + .88 * rand()), p = world(s, new V3(rnd(C.halfW(C.sAt(z)) * 1.05), 0, z), _s); p.y = seaEnv.sea(p.x, p.z); if (world(s, new V3(0, C.deckAt(z), z), _c).y > p.y + 1.2 && rand() < .7) return;
  const k = hard * (.7 + .5 * big); burst(SHOTFX.gout, p, Math.round(6 + 10 * k), () => new V3(rnd(1.9), between(.5, 2.2 + 2.6 * k * rand()), rnd(1.9)), .8, 0, () => between(.4, 1.3)); burst(SHOTFX.drops, p, Math.round(10 * k), () => new V3(rnd(1.6), between(1.5, 5), rnd(1.6)), 1, 0, () => between(.4, .9)); if (rand() < .3) burst(SHOTFX.mist, p.add(UP), 1, () => new V3(rnd(.8), between(.6, 1.8), rnd(.8)), .8, 0, .7);
  if (++F.lace % 3 === 0) SHOTFX.foamAt(p, between(.8, 1.4), between(2.6, 4.6) * (.7 + .3 * big), between(3.5, 6), .7); }
/** A hull knocked about sheds planks and gear into the water beside her, where she was last hit. */
function spill(s) { const C = s.C, z = s.hitAt && s.hitAt.z > C.Z0 && s.hitAt.z < C.Z1 ? s.hitAt.z : C.Z0 + C.L * (.2 + .6 * rand()), p = world(s, new V3((C.halfW(C.sAt(z)) + between(1.5, 4)) * (rand() < .5 ? -1 : 1), 0, z), _s); WRECK.strew('few', Math.round(between(2, 3.4) + C.L / 18), p.x, p.z, 4); }

/** Every frame, after the ships have moved (main.ts). gunner: the ship whose gunner you are. While you are ashore nobody sees any of it: what hangs alongside is cut away there and then. */
export const stepFalls = (dt, ships, gunner = null) => { if (headless() || !dt) return; own(() => { if (ASHORE.on) for (let i = PIECES.length; i--;) leave(PIECES[i], i); else falling(dt, ships, gunner); }); };
function falling(dt, ships, gunner) {
  for (const s of ships) { if (s.benched) continue; const S = s.spars;
    if (s.sinking) { if (!s.gone || s.root.isEnabled(false)) founder(s, dt); }
    else if (s.hull < 67) { const due = Math.floor((80 - s.hull) / 13); if (S.spilt < due) { S.spilt = due; spill(s); } }
    if (S.cock) { const c = S.cock, h = Math.min(dt, .04); c.v += ((c.to - c.a) * 9 - c.v * 1.5) * h; c.a += c.v * h; c.node.rotation.z = c.a; }
    if (S.lost.length) { seaEnv.wind(1, _w); sway(s, dt, _w); s.peakDown += ((s.C.kind === 'sloop' && S.cut.main === 1 ? 1 : 0) - s.peakDown) * Math.min(1, dt * 1.6); } }
  for (let i = PIECES.length; i--;) { const pc = PIECES[i]; pc.hide = pc.s === gunner; run(pc, i, dt); }
  stumps(SEA).step(); WRECK.step(dt); }
/** Behind the loading screen: one of each kind of ship loses a mast and gets it back, so that nothing has to be made or worked out for the first time in the middle of a fight. */
export function rehearseFalls(ships) { if (headless()) return; const done = new Set(); for (const s of ships) { if (s.benched || !s.dressed || done.has(s.C)) continue; done.add(s.C); own(() => { for (const id of ['main1', 'main0']) if (id !== 'main1' || s.C.kind !== 'sloop') { lose(s, id); for (let i = 0; i < 4; i++) for (let k = PIECES.length; k--;) run(PIECES[k], k, .016); } }); mend(s); s.sm.redraw(); } IMPACT.clear(); }
/** For test scripts: what is falling or adrift. */
export const falls = () => PIECES;
