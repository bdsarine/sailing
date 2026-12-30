// @ts-nocheck
// An English town's vertex data, in the shape townData gives (kit/townData.ts), so that it goes where a Spanish town's does:
//   buildTown(scene, MAP, englishMaterials(scene), englishData(MAP))      the town in the scene (kit/buildings.ts)
//   wreck(b, data.batches, data.ranges[b.id], ...)                       and in ruins (kit/ruin.ts)
// MAP.BUILDINGS: { id, piece: a name in catalogue.ts, x, z: its middle, w, d, h, dx, dz: the way it faces, kind, loot, ... and whatever its piece takes }
// MAP.THINGS: what is not a building: { piece, x, z: the middle of its front, ry, y (its floor, if not the ground), ... }
import { batch } from '../primitives';
import { pen } from './parts';
import { PIECES } from './catalogue';

export function englishData(M, opt = {}) {
  const T = {}; for (const k of ['PL', 'TL', 'WD', 'ST', 'RB', 'CB', 'TH', 'IR', 'DK', 'GL', 'CL', 'GW', 'GI']) T[k] = batch();
  const far = !!opt.far, solids = [], entrances = [], flags = [], towers = {}, ranges = {}, { hAt } = M, KEYS = ['PL', 'TL', 'WD', 'ST', 'RB', 'TH', 'IR', 'DK', 'GL', 'CL'];
  const ends = () => KEYS.map(k => [T[k].p.length / 3, T[k].i.length]), solid = (x, z, w, d, ry) => { solids.push({ x, z, w, d, ry }); };
  function draw(p, x, z, ry, w, d, b, y) {
    const q = PIECES[p.piece], sn = Math.sin(ry), cs = Math.cos(ry), at = (s, t) => hAt(x + s * cs - t * sn, z - s * sn - t * cs); let hi = -1e9, lo = 1e9;
    for (let i = 0; i <= 4; i++) { const s = (i / 4 - .5) * w; hi = Math.max(hi, at(s, -.4), at(s, -1)); for (const t of [0, .5, 1]) lo = Math.min(lo, at(s, t * d)); }
    const raise = q.group === 'house' || q.group === 'landmark' ? p.raise ?? .26 : q.group === 'prop' ? 0 : .02, Y = y ?? (q.group === 'prop' || q.group === 'yard' ? at(0, d / 2) : hi) + raise, out = { ...q.preset, ...p, w, d };
    q.draw(pen({ T, x, z, ry, y: Y, foot: q.group === 'prop' ? -.05 : Math.min(-.3, lo - Y - .4), seed: p.seed ?? x * 1.7 + z * 3.1 + 5, far, solid, ground: hAt, sea: Y - (M.SEA ?? 0),
      tower: t => { towers[b ? b.id : 'church'] = t; }, flag: opt.flags === false || far ? undefined : M.liveFlags ? (fx, fy, fz) => flags.push({ x: fx, y: fy, z: fz, f: b ? M.FORTS?.indexOf(b) ?? -1 : -1 }) : undefined,
      entrance: (ex, ez, nx, nz, ey, ew, eh) => { if (far || !b?.loot || b.doorDone) return false; b.doorDone = true; entrances.push({ id: b.id, x: ex - nx * .06, z: ez - nz * .06, nx, nz, y: ey, w: ew, h: eh }); return true; } }), out); }
  for (const b of M.BUILDINGS) { const e0 = far ? null : ends(), ry = Math.atan2(b.dx, b.dz), side = Math.abs(b.dx) > .5, w = side ? b.d : b.w, d = side ? b.w : b.d; b.doorDone = false; draw(b, b.x + b.dx * d / 2, b.z + b.dz * d / 2, ry, w, d, b, b.y);
    if (e0) { const e1 = ends(), R = ranges[b.id] = {}; KEYS.forEach((k, i) => { if (e1[i][1] > e0[i][1]) R[k] = [e0[i][0], e1[i][0], e0[i][1], e1[i][1]]; }); if (b.kind === 'church' && towers[b.id]) R.belfry = towers[b.id]; } }
  for (const p of M.THINGS || []) { const q = PIECES[p.piece]; draw(p, p.x, p.z, p.ry || 0, p.w ?? q.w, p.d ?? q.d, null, p.y); }
  for (const b of M.BUILDINGS) delete b.doorDone;
  const batches = {}; for (const k in T) { if (far && (k === 'GW' || k === 'GI')) continue; batches[k] = { p: new Float32Array(T[k].p), n: new Float32Array(T[k].n), c: new Float32Array(T[k].c), u: new Float32Array(T[k].u), i: new Uint32Array(T[k].i) }; }
  return { batches, posts: [], flags, towers, patios: [], plants: [], fixtures: [], entrances, solids, ranges, ...(far ? { far: true } : {}) };
}
