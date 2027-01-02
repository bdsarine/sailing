// @ts-nocheck
// A ship's timber: everything of her model but sails and ropes, as one mesh.
//
// Made once for each class as its model loads (buildBody): one list of corners, each told which part of her it belongs to (a yard, a
// battery, a mast above one of the places where it can break; fleet.ts puts it where that part is) and which look it has
// (oak, tar, iron, gold...). Materials that wear the same picture, or none, become one: what told them apart was a colour and
// how much they shine, and that the card looks up by the corner's look. So a ship of the line is drawn in eight pieces where she took
// forty-odd, all ships of a class draw from the same corners, and her shadow is one piece.
import { B, V3, engine, scene } from './core';
import { MOST, MANY, REST, setPart, setLook, setHurt, posing, keepPosed, oneFor, Posed } from './fleet';
import { mastsOf, cutsOf, cutMasts, isMast } from './spars';
import { layOf } from './battered';
import { still } from '../render/still';

/** Parts whose shadows are lost in the last cascade's texels (lighting.ts). */
const FINE = /^(gilt|iron|netting|frieze|blue|glass)$/;

/** parts: the model's, by name ({ origin, meshes }; its own frame is about origin). o: how this class is put together (model.ts):
 *  pivotOf(name): the pivot a part hangs on, or null; lookOf(key, part): what material a mesh of that name has there
 *  ({ id, group, two }); staffs: the rig's own flagstaffs, a mesh, or null. Returns the class's body. */
export function buildBody(parts, C, o) {
  const P = [{ name: '_static', node: null }], index = {}, looks = [], lookId = new Map(), groups = new Map(), M = mastsOf(C);
  const part = (id, v) => { let k = index[id]; if (k === undefined) { k = index[id] = P.length; P.push({ id, ...v }); if (k >= MOST) throw new Error(`${C.kind}: more parts than fleet.ts holds`); } return k; };
  const look = q => { const id = q.id; let k = lookId.get(id); if (k === undefined) { lookId.set(id, k = looks.length); looks.push(q); if (k >= MANY) throw new Error(`${C.kind}: more looks than fleet.ts holds`); } return k; };
  const add = (m, name, origin, q, of) => { const key = q.group, g = groups.get(key) || groups.set(key, { key, two: true, looks: new Set(), bits: [] }).get(key); g.looks.add(q); if (!q.two) g.two = false; g.bits.push({ m, name, origin, q, k: look(q), of }); };
  const guns = name => /^guns?_S/.test(name) ? 'guns_S' : /^guns?_P/.test(name) ? 'guns_P' : null;
  for (const [name, p] of Object.entries(parts)) { const pv = o.pivotOf(name), gun = guns(name);
    for (const m of p.meshes) { const q = o.lookOf(m.material, name), cut = cutsOf(m)?.list;
      if (isMast(name)) { const c = m.clone(m.name + '_cut', null); c.makeGeometryUnique(); if (p.origin.lengthSquared()) c.bakeTransformIntoVertices(B.Matrix.Translation(p.origin.x, p.origin.y, p.origin.z)); cutMasts(c, c.getTotalIndices(), C);
        const L = cutsOf(c).list; add(c, name, null, q, i => { const e = L.find(e => i >= e.from && i < e.from + e.count); return e ? part(`${e.mast}:${e.level}`, { mast: e.mast, level: e.level }) : 0; }); }
      else if (gun) add(m, name, p.origin, q, () => part(gun, { node: gun }));
      else if (pv && cut) add(m, name, null, q, i => { const e = cut.find(e => i >= e.from && i < e.from + e.count); return part(`${name}:${e.yard}`, { node: name, yard: e.yard }); });
      else if (pv) add(m, name, null, q, () => part(name, { node: name }));
      else add(m, name, p.origin, q, () => 0); } }
  if (o.staffs) { const q = o.lookOf({ name: 'staff' }, 'staffs'), L = cutsOf(o.staffs).list; add(o.staffs, 'staffs', null, q, i => { const e = L.find(e => i >= e.from && i < e.from + e.count); return e ? part(`${e.mast}:${e.level}`, { mast: e.mast, level: e.level }) : 0; }); }

  // the corners, and group by group the triangles: within a group by part, so that a part's are one stretch of it
  let nv = 0, nt = 0; for (const g of groups.values()) for (const b of g.bits) { nv += b.m.getTotalVertices(); nt += b.m.getTotalIndices(); }
  const pos = [], nor = [], uvs = [], at = [], all = [], fine = [], list = []; let base = 0;
  const box = [], boxOf = k => box[k] ||= { lo: new V3(1e9, 1e9, 1e9), hi: new V3(-1e9, -1e9, -1e9) };
  for (const g of groups.values()) { const bins = [], put = (k, ids) => { const b = bins[k] ||= []; for (const i of ids) b.push(i); };
    for (const b of g.bits) { const p = b.m.getVerticesData('position'), n = b.m.getVerticesData('normal'), u = b.m.getVerticesData('uv'), ix = b.m.getIndices(), many = p.length / 3, who = new Int16Array(many).fill(-1), twin = new Map(), d = b.origin || V3.ZeroReadOnly;
      for (let i = 0; i < many; i++) { pos.push(p[i * 3] + d.x, p[i * 3 + 1] + d.y, p[i * 3 + 2] + d.z); nor.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]); uvs.push(u ? u[i * 2] : 0, u ? u[i * 2 + 1] : 0); at.push(0); }
      let more = base + many; const copy = (i, s) => { const c = i - base; pos.push(p[c * 3] + d.x, p[c * 3 + 1] + d.y, p[c * 3 + 2] + d.z); nor.push(n[c * 3] * s, n[c * 3 + 1] * s, n[c * 3 + 2] * s); uvs.push(u ? u[c * 2] : 0, u ? u[c * 2 + 1] : 0); at.push(0); return more++; };
      for (let i = 0; i < ix.length; i += 3) { const k = b.of(i), T = [ix[i], ix[i + 1], ix[i + 2]];
        for (let c = 0; c < 3; c++) { const v = T[c]; if (who[v] < 0) who[v] = k; if (who[v] === k) { T[c] = v + base; at[v + base] = k + 64 * b.k; } else { const id = v + ':' + k; let w = twin.get(id); if (w === undefined) { twin.set(id, w = copy(v + base, 1)); at[w] = k + 64 * b.k; } T[c] = w; } }
        put(k, T); (b.name !== 'hull' && FINE.test(b.q.key) || /^guns?_/.test(b.name) ? fine : all).push(...T);
        for (const w of T) { boxOf(k).lo.minimizeInPlaceFromFloats(pos[w * 3], pos[w * 3 + 1], pos[w * 3 + 2]); boxOf(k).hi.maximizeInPlaceFromFloats(pos[w * 3], pos[w * 3 + 1], pos[w * 3 + 2]); }
        // (seen from both sides, among others that are not: its back is a triangle of its own, looking the other way)
        if (b.q.two && !g.two) { const B_ = T.map(w => { const id = 'b' + w; let v = twin.get(id); if (v === undefined) { v = more++; const s = w * 3; pos.push(pos[s], pos[s + 1], pos[s + 2]); nor.push(-nor[s], -nor[s + 1], -nor[s + 2]); uvs.push(uvs[w * 2], uvs[w * 2 + 1]); at.push(at[w]); twin.set(id, v); } return v; }); put(k, [B_[0], B_[2], B_[1]]); } }
      base = more; }
    g.from = list.length ? list[list.length - 1].from + list[list.length - 1].count : 0; let to = g.from;
    g.ix = []; bins.forEach((b, k) => { if (!b?.length) return; list.push({ group: g, k, from: to, count: b.length }); g.ix.push(b); to += b.length; }); g.count = to - g.from; }
  const G = [...groups.values()], ix = new Uint32Array(list.reduce((n, q) => n + q.count, 0)); let w = 0; for (const g of G) for (const b of g.ix) { ix.set(b, w); w += b.length; } for (const g of G) { delete g.ix; delete g.bits; }
  const cast = new Uint32Array(all.length + fine.length); cast.set(all); cast.set(fine, all.length);
  // how far from her own middle she reaches with her yards braced round
  const lo = new V3(1e9, 1e9, 1e9), hi = new V3(-1e9, -1e9, -1e9);
  P.forEach((p, k) => { const b = boxOf(k); if (b.lo.x > b.hi.x) return; p.lo = b.lo; p.hi = b.hi; let d = V3.ZeroReadOnly, r = 0; const n = p.node && !guns(p.node) ? p.node : null; if (n) { d = parts[n].origin; const z = o.pivotAt(n), q = [b.lo, b.hi].map(v => Math.hypot(v.x + d.x, v.z + d.z - z)); r = Math.max(...q); lo.minimizeInPlaceFromFloats(-r, b.lo.y + d.y - 12, z - r); hi.maximizeInPlaceFromFloats(r, b.hi.y + d.y + 2, z + r); } else { lo.minimizeInPlace(b.lo); hi.maximizeInPlace(b.hi); } });
  const buf = (d, kind, n) => new B.Buffer(engine, Float32Array.from(d), false).createVertexBuffer(kind, 0, n), many = pos.length / 3;
  const mk = a => engine.createIndexBuffer(a, false);
  return { C, side: Object.values(parts)[0].meshes[0].sideOrientation, parts: P, index, looks, groups: G, list, many, lo, hi, pos: Float32Array.from(pos), ix, cast: cast.length, coarse: all.length, vb: [buf(pos, 'position', 3), buf(nor, 'normal', 3), buf(uvs, 'uv', 2), buf(at, 'partAt', 1)], ib: mk(ix), ic: mk(cast) };
}

/** A mesh that draws from the class's corners. runs: [from, count, material's place in the list]; ib: which list of triangles; where: which ship's rows. */
function drawn(name, body, runs, ib, total, where, lo, hi) {
  const m = new B.Mesh(name, scene), G = new B.Geometry(name + 'G', scene, undefined, true, m);
  for (const v of body.vb) G.setVerticesBuffer(v, body.many, false); G.setVerticesBuffer(where, null, false);
  ib.references++; G.setIndexBuffer(ib, body.many, total, true); m.subMeshes = []; m.setBoundingInfo(new B.BoundingInfo(lo, hi)); m._posed = 'POSED'; m.sideOrientation = body.side; m.isPickable = false;
  for (const [from, count, mat] of runs) { const s = new B.SubMesh(mat, 0, body.many, from, count, m, m, false); s.setBoundingInfo(m.getBoundingInfo()); }
  return m; }

/** Dress ship s in her class's body. matFor(group): her own material for a group; lookFor(q): the numbers of a look (fleet.ts setLook). nodes: the parts that
 *  move, by name. */
export function dressBody(s, body, matFor, lookFor, nodes) {
  const row = s.row, where = oneFor(row), id = s.o.id, mm = new B.MultiMaterial(id + '_body', scene); mm.subMaterials = body.groups.map(matFor);
  const mesh = drawn(id + '_body', body, body.groups.map((g, i) => [g.from, g.count, i]), body.ib, body.ix.length, where, body.lo, body.hi); mesh.material = mm; mesh.parent = s.root; mesh.receiveShadows = true;
  // her shadow: one piece, never drawn itself; and one without what is too small to tell in the widest of the shadow maps
  const shade = (nm, n) => { const c = drawn(id + nm, body, [[0, n, 0]], body.ic, body.cast, where, body.lo, body.hi); c.material = casting(); c.parent = s.root; c.layerMask = 0; c.metadata = { shade: true }; return c; };
  for (const m of mm.subMaterials) still(m, mesh);
  const b = s.body = { s, body, row, lookFor, hurt: null, where, mesh, all: shade('_shade', body.cast), coarse: shade('_shadeFar', body.coarse), on: new Uint8Array(body.parts.length).fill(1), stage: scene,
    at: body.parts.map(p => p.node ? nodes[p.node] : null), free: posing(stage => { if (stage === b.stage && s.root.isEnabled(false)) pose(b); }) };
  mesh.onDisposeObservable.add(() => { b.free(); mm.dispose(); }); keepPosed(scene); return b; }
let shadeMat = new Map(); const casting = () => shadeMat.get(scene) || shadeMat.set(scene, Object.assign(new B.StandardMaterial('shade', scene), { disableLighting: true, backFaceCulling: false })).get(scene);

const _m = new B.Matrix(), _n = new B.Matrix(), _q = new B.Quaternion();
/** Node n's own place, as it is now, before the pivot it hangs on. */
function own(n, o) { let q = n.rotationQuaternion; if (!q) { const r = n.rotation; B.Quaternion.RotationYawPitchRollToRef(r.y, r.x, r.z, q = _q); } return B.Matrix.ComposeToRef(n.scaling, q, n.position, o); }
/** From node n's frame to the ship's (root's). */
export function within(n, root, o) { own(n, o); for (let p = n.parent; p && p !== root; p = p.parent) { own(p, _n); o.multiplyToRef(_n, o); } return o; }
function pose(b) { const { at, on, row, s } = b, root = s.root, w = s.wounds;
  if (b.hurt !== w.on) { b.hurt = w.on; b.body.looks.forEach((q, k) => { const v = b.lookFor(q); if (!w.on) v.role = -1; setLook(row, k, v); }); }   // (a sound ship has no picture of her wounds to look at)
  setHurt(row, root.computeWorldMatrix(), w.on ? layOf(w) : null); for (let k = 1; k < at.length; k++) { const n = at[k]; if (!on[k] || n && !n.isEnabled(false)) setPart(row, k, 0); else if (n) setPart(row, k, within(n, root, _m)); else setPart(row, k, null); } b.all.computeWorldMatrix(); b.coarse.computeWorldMatrix(); }

/** Of ship body b, a mesh of its own with only the parts ks: what has broken off her. It lies in the parts' own frame. */
export function loose(b, ks, name) { const { body } = b, runs = body.list.filter(q => ks.includes(q.k)).map(q => [q.from, q.count, body.groups.indexOf(q.group)]), lo = new V3(1e9, 1e9, 1e9), hi = new V3(-1e9, -1e9, -1e9); if (!runs.length) return null;
  for (const k of ks) { const p = body.parts[k]; if (p.lo) { lo.minimizeInPlace(p.lo); hi.maximizeInPlace(p.hi); } }
  const m = drawn(name, body, runs, body.ib, body.ix.length, oneFor(REST, b.row), lo, hi); m.material = b.mesh.material; m.receiveShadows = true; return m; }
/** The corners of part k (its own frame), as they come: a triangle's three, and the next. */
export function* cornersOf(body, k) { const { pos, ix } = body; for (const q of body.list) if (q.k === k) for (let i = q.from; i < q.from + q.count; i++) { const o = ix[i] * 3; yield o; } }
