#!/usr/bin/env node
// Where the men stand on each ship: src/game/stations.json, worked out from the ship models themselves, so nobody stands in a
// gun, a hatch or the boat, and everybody's feet are on the planks he is drawn on. Run it again when a ship model changes:
//   node tools/crew/stations.mjs [--map]    (--map draws each deck with its men into /tmp/stations_<ship>.json for a look)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, triangles, columns } from './ship_geometry.mjs';
const J = k => JSON.parse(readFileSync(join(ROOT, 'src/game', k + '.json'))), STEP = .1, PI = Math.PI;
const lerpT = (tab, z) => { if (z <= tab[0][0]) return tab[0][1]; for (let i = 1; i < tab.length; i++) if (z <= tab[i][0]) { const [a, p] = tab[i - 1], [b, q] = tab[i]; return p + (q - p) * (z - a) / (b - a); } return tab.at(-1)[1]; };

/* what the game knows of each class (hulls.ts), and how her men are shared out.
 * per: men to a gun. wheel / tiller: where she is steered. masts: [name, z, foot of the shrouds [x, y, z], where they meet the mast [x, y, z]].
 * hauls: men at the ropes by each mast, a side. rail: men looking out along her side, a side. officers, marines, top (men in each top). */
function smallHull(o) { const L = o.Z1 - o.Z0, s = z => (z - o.Z0) / L * 2 - 1, top = z => o.H * (1.75 + .5 * s(z) ** 2 + .35 * Math.max(s(z), 0) ** 3), rise = z => !o.qd ? 0 : z > o.qd.z1 ? 0 : z > o.qd.z1 - .4 ? o.qd.rise * (o.qd.z1 - z) / .4 : o.qd.rise;
  return { ...o, deckAt: z => top(z) + rise(z) - o.DROP, topY: z => top(z) + rise(z), halfW: z => s(z) > 0 ? o.BEAM * (1 - s(z) ** 2.1) : o.BEAM * (1 - .3 * s(z) ** 2) }; }
function great(k, o) { const T = J(k), side = (z, y) => { const pw = lerpT(T.plan, z), rw = lerpT(T.railHW, z), ry = lerpT(T.rail, z); return y <= T.maxBreadthY ? pw : pw - (pw - rw) * Math.min(1, (y - T.maxBreadthY) / Math.max(.5, ry - T.maxBreadthY)) ** 1.4; };
  const CH = T.channels, sh = CH ? key => CH.deadeyes[key].shrouds : key => ({ fore: [15.95, 14.75], main: [-.9, -4.3], mizzen: [-12.5, -14] })[key], yc = CH ? CH.y : o.chan;
  const masts = ['fore', 'main', 'mizzen'].map(key => { const z = sh(key).slice(0, 5).reduce((a, b) => a + b, 0) / Math.min(5, sh(key).length); return [key, T.MASTS[key].z, [side(z, yc) + .62, yc + .55, z], [.35, T.MASTS[key].top - .9, T.MASTS[key].z], T.MASTS[key].top]; });
  return { kind: k, Z0: T.Z0, Z1: T.Z1, BEAM: T.BEAM, deckAt: z => lerpT(T.deck, z), topY: z => lerpT(T.rail, z), halfW: z => side(z, lerpT(T.deck, z) + .6), J: T, masts, gang: T.gangways, wheel: T.wheel?.at, ...o,
    guns: Object.entries(T.GUNS).filter(([t]) => o.tiers.includes(t)).flatMap(([t, g]) => g.z.filter(z => t !== 'upper' || (z > o.waist[0] && z < o.waist[1])).map(z => ({ z, y: g.y, tier: t }))) }; }
const SCH = J('schooner');
const SHIPS = {
  sloop: smallHull({ kind: 'sloop', Z0: -8, Z1: 9.4, BEAM: 3.05, H: 1, DROP: .72, guns: [3, .4, -2.2, -4.8].map(z => ({ z })), tiller: [-6.3, .55], per: 3, masts: [['main', 3.6, [2.95, 1.9, 1.8], [.25, 17, 3.45]]], hauls: 1, rail: 1, officers: 1, climb: ['main'] }),
  schooner: smallHull({ kind: 'schooner', Z0: SCH.Z0, Z1: SCH.Z1, BEAM: SCH.BEAM, H: SCH.H, DROP: SCH.DECK_DROP, qd: SCH.qd, guns: SCH.GUN_Z.map(z => ({ z })), tiller: [-7.9, .55], per: 3, masts: [['fore', 8.3, [2.6, 1.9, 7.35], [.2, 12.6, 7.0]], ['main', -.7, [3.4, 1.7, -1.1], [.2, 14, -2.9]]], hauls: 1, rail: 1, officers: 1, climb: ['main'] }),
  brigantine: smallHull({ kind: 'brigantine', Z0: -12.2, Z1: 13.4, BEAM: 3.7, H: 1.12, DROP: .78, guns: [9.4, 6.9, 4.4, 1.9, -.6, -3.1, -5.6, -8.1].map(z => ({ z })), tiller: [-10.6, .55], per: 3, masts: [['fore', 6.2, [3.75, 1.95, 5.65], [.25, 13.5, 6.05]], ['main', -2, [4.0, 1.95, -1.9], [.25, 15, -2]]], hauls: 1, rail: 1, officers: 1, gang2: true, climb: ['fore'] }),
  manofwar: great('manofwar', { tiers: ['upper', 'quarterdeck', 'poop'], waist: [-2.9, 10.2], chan: 2.6, per: 3, hauls: 2, rail: 3, officers: 2, marines: 4, tops: ['fore', 'main'], climb: ['fore', 'main'], gang2: true }),
  frigate: great('frigate', { tiers: ['upper', 'quarterdeck', 'forecastle'], waist: [-5, 10], per: 3, perWaist: 2, hauls: 2, rail: 3, officers: 2, marines: 4, tops: ['fore', 'main'], climb: ['fore', 'main'], gang2: true }),
  seventyfour: great('seventyfour', { tiers: ['upper', 'quarterdeck', 'forecastle'], waist: [-2, 12.6], per: 3, perWaist: 2, hauls: 2, rail: 4, officers: 3, marines: 6, tops: ['fore', 'main'], climb: ['fore', 'main'], gang2: true }),
};

const only = process.argv.slice(2).filter(a => !a.startsWith('-')), OUT = {}, r2 = v => +v.toFixed(2);
for (const S of Object.values(SHIPS)) { if (only.length && !only.includes(S.kind)) continue;
  const T = await triangles(S.kind), HW = S.BEAM + 1.2, still = T.filter(p => !/yard|gaff|boom|gun/.test(p.part)), G = columns(still, -HW, HW, S.Z0 - 1.5, S.Z1 + 1.5, STEP);
  // the guns, where they lie run out and where they lie run in (.9 m), are in the way as well
  const guns = T.filter(p => /gun/.test(p.part)), shift = d => guns.map(p => { const v = Float32Array.from(p.v); for (let i = 0; i < v.length; i += 3) v[i] -= Math.sign(v[i]) * d; return { ...p, v }; }), GO = columns(guns, -HW, HW, S.Z0 - 1.5, S.Z1 + 1.5, STEP), GI = columns(shift(.9), -HW, HW, S.Z0 - 1.5, S.Z1 + 1.5, STEP);
  const n = G.nx * G.nz, Y = new Float32Array(n).fill(NaN), blocked = new Uint8Array(n), X = i => G.x0 + (i + .5) * STEP, Z = k => G.z0 + (k + .5) * STEP;
  for (let k = 0; k < G.nz; k++) for (let i = 0; i < G.nx; i++) { const c = k * G.nx + i, x = X(i), z = Z(k), d = S.deckAt(z), wants = [d]; if (S.gang && z > S.gang.z[0] - .3 && z < S.gang.z[1] + .3) wants.push(S.gang.y);
    for (const w of wants) { const f = G.cells[c].filter(q => q[1] > .85 && Math.abs(q[0] - w) < .36).at(-1); if (f && (isNaN(Y[c]) || f[0] > Y[c])) Y[c] = f[0]; }
    if (isNaN(Y[c])) continue; const y = Y[c], hit = g => g.cells[c].some(q => q[0] > y + .16 && q[0] < y + 1.75); if (hit(G)) blocked[c] = 1; else if (hit(GO) || hit(GI)) blocked[c] = 2; }
  /** Room for a man at x, z: planks under all of him, level, nothing at his height within r. */
  const room = (x, z, r = .24, guns = true, flat = .14) => { let y = NaN, lo = 1e9, hi = -1e9; const q = Math.ceil(r / STEP); const ci = Math.floor((x - G.x0) / STEP), ck = Math.floor((z - G.z0) / STEP); for (let a = -q; a <= q; a++) for (let b = -q; b <= q; b++) { if (Math.hypot(a, b) * STEP > r + .02) continue; const i = ci + a, k = ck + b; if (i < 0 || k < 0 || i >= G.nx || k >= G.nz) return null; const c = k * G.nx + i; if (isNaN(Y[c]) || blocked[c] === 1 || (guns && blocked[c] === 2)) return null; lo = Math.min(lo, Y[c]); hi = Math.max(hi, Y[c]); if (!a && !b) y = Y[c]; } return hi - lo > flat ? null : hi; };
  const men = [], taken = [];
  const free = (x, z, gap) => taken.every(t => Math.hypot(t[0] - x, t[1] - z) > gap);
  /** The nearest place with room to the one wanted; ok(x, z) narrows it. */
  const find = (x, z, { reach = .9, gap = .62, r = .24, guns = true, ok = null, level = null } = {}) => { let best = null, bd = 1e9; for (let a = -reach; a <= reach + .01; a += STEP) for (let b = -reach; b <= reach + .01; b += STEP) { const d = Math.hypot(a, b); if (d > reach || d >= bd) continue; const px = x + a, pz = z + b, y = room(px, pz, r, guns); if (y === null || (level !== null && Math.abs(y - level) > .5) || !free(px, pz, gap) || (ok && !ok(px, pz))) continue; best = [px, y, pz]; bd = d; } return best; };
  const missed = [], add = (role, p, yaw, more = {}) => { if (!p) { missed.push(role); return null; } taken.push([p[0], p[2]]); const m = { role, at: p.map(r2), yaw: r2(yaw), ...more }; men.push(m); return m; };

  // the way round the deck from one place to another, for a gun's crew crossing to the other side
  const path = (a, b) => { const id = (x, z) => Math.floor((z - G.z0) / STEP) * G.nx + Math.floor((x - G.x0) / STEP), s = id(a[0], a[2]), e = id(b[0], b[2]), open = new Map([[s, 0]]), g = new Map([[s, 0]]), from = new Map(), pass = c => { const x = X(c % G.nx), z = Z(Math.floor(c / G.nx)); return room(x, z, .16, true, .45) !== null || Math.hypot(x - a[0], z - a[2]) < .5 || Math.hypot(x - b[0], z - b[2]) < .5; }, memo = new Map(), ok = c => { if (!memo.has(c)) memo.set(c, pass(c)); return memo.get(c); };
    const h = c => Math.hypot(c % G.nx - e % G.nx, Math.floor(c / G.nx) - Math.floor(e / G.nx)); let steps = 0;
    while (open.size && steps++ < 40000) { let c = -1, f = 1e9; for (const [q, w] of open) if (w < f) { f = w; c = q; } open.delete(c); if (c === e) { const L = [c]; while (from.has(L.at(-1))) L.push(from.get(L.at(-1))); const P = L.reverse().map(q => [X(q % G.nx), Z(Math.floor(q / G.nx)), Y[q]]);
        // pulled tight: only the corners are kept
        const line = (p, q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.ceil(d / .08); for (let i = 1; i < m; i++) if (!ok(id(p[0] + (q[0] - p[0]) * i / m, p[1] + (q[1] - p[1]) * i / m))) return false; return true; }; const K = [P[0]]; let i = 0; while (i < P.length - 1) { let j = P.length - 1; while (j > i + 1 && !line(P[i], P[j])) j--; K.push(P[j]); i = j; } return { len: g.get(e) * STEP, K }; }
      for (let a2 = -1; a2 <= 1; a2++) for (let b2 = -1; b2 <= 1; b2++) { if (!a2 && !b2) continue; const q = c + a2 + b2 * G.nx; if (q < 0 || q >= n || !ok(q) || Math.abs((Y[q] || 0) - (Y[c] || 0)) > .42) continue; const w = g.get(c) + Math.hypot(a2, b2); if (w < (g.get(q) ?? 1e9)) { g.set(q, w); from.set(q, c); open.set(q, w + h(q)); } } }
    return null; };

  // her helm
  const wheelAt = S.wheel || null;
  if (S.tiller) { const [z, dx] = S.tiller; add('tiller', find(-dx, z, { reach: .5, gap: .3 }), 0); }
  if (wheelAt) { const [, , z] = wheelAt; add('helm', find(0, z - 1.0, { reach: .6, ok: x => Math.abs(x) < .15 }) || find(.0, z - 1.1, { reach: 1 }), 0); if (S.kind === 'seventyfour') add('mate', find(1.25, z - .1, { reach: .6 }), -PI / 2); }
  // the guns: worked on whichever side she is fighting. at: his place at the starboard gun; its mirror is his place at the port one
  S.guns.sort((a, b) => b.z - a.z).forEach(g => { const waist = g.tier === 'upper', deck = S.deckAt(g.z), W = S.halfW(g.z), per = waist && S.perWaist ? S.perWaist : S.per;
    const breech = (() => { let x = 9; for (let k = -2; k <= 2; k++) for (let i = 0; i < G.nx; i++) { const xx = X(i); if (xx < .2) continue; const c = GO.at(xx, g.z + k * .1); if (c.some(q => q[0] > deck + .2 && q[0] < deck + 1.4)) x = Math.min(x, xx); } return x; })();
    const crew = []; const ok = (x, z) => x > .3 && Math.abs(z - g.z) < 1.25, put = (role, x, z, yaw, o = {}) => { const p = find(x, z, { ok, level: deck, reach: .7, gap: .5, r: .2, ...o }); if (p) { taken.push([p[0], p[2]], [-p[0], p[2]]); crew.push({ role, at: p.map(r2), yaw: r2(yaw), gun: r2(g.z) }); } else missed.push('gun ' + g.z + ' ' + role); };
    put('captain', breech - 1.2, g.z + .02, PI / 2, { reach: .75 });
    if (per > 2) put('ram', Math.min(W - .62, breech + .5), g.z - .46, 0, { r: .16, reach: .45 });
    if (per > 1) put('heave', breech - .62, g.z + .6, PI / 2, { reach: .55 });
    if (per > 3) put('heave', breech - .62, g.z - .6, PI / 2, { reach: .55 });
    for (const m of crew) { const over = path([m.at[0], m.at[1], m.at[2]], [-m.at[0], m.at[1], m.at[2]]); if (over && over.len < 16) { m.over = over.K.slice(1, -1).map(p => [r2(p[0]), r2(p[2]), r2(p[1])]); men.push(m); } else men.push({ ...m, side: 1 }, { ...m, at: [-m.at[0], m.at[1], m.at[2]], yaw: r2(m.role === 'ram' ? PI : -PI / 2), side: -1 }); } });
  // officers near the helm, where they can see
  const hz = S.tiller ? S.tiller[0] + 1.2 : wheelAt ? wheelAt[2] + 2.2 : -7.2; for (let i = 0; i < S.officers; i++) add(i ? 'officer' : 'captain_', find([1.1, -1.4, 1.7][i], hz + [0, 1.4, -5][i], { reach: 1.6 }), 0);
  // men at the ropes, by the shrouds of each mast
  for (const [name, mz, foot] of S.masts) for (const sd of [1, -1]) for (let i = 0; i < (name === 'mizzen' ? 1 : S.hauls); i++) { const z = foot[2] + (i ? -1.3 : .3) + (sd < 0 ? .35 : 0), w = S.halfW(z); const p = find(sd * (w - .85), z, { reach: 1.5, ok: x => x * sd > w - 2.1, gap: .7 }); add('haul', p, sd * PI / 2, { mast: name }); }
  // three on one rope, where there is a clear run along the deck
  if (S.gang2) { let best = null; const zs = []; for (let z = S.Z0 + 3; z < S.Z1 - 7; z += .2) zs.push(z); for (const x0 of [.9, 1.2, 1.5, 1.9, 2.3]) for (const z of zs) for (const sd of [1, -1]) { const x = x0 * sd, P = [0, .95, 1.9].map(d => [x, room(x, z + d, .24), z + d]); if (P.some(p => p[1] === null || !free(p[0], p[2], .66)) || Math.max(...P.map(p => p[1])) - Math.min(...P.map(p => p[1])) > .12) continue; if ([2.5, 3.1, 3.7].some(d => room(x, z + d, .1) === null)) continue; const sc = Math.abs(z - S.masts.find(m => m[0] === 'main')[1] - 2) + x0 * .3; if (!best || sc < best.sc) best = { sc, P }; } if (best) best.P.forEach((p, i) => add('pull', p, 0, i === 2 ? { lead: true } : {})); else missed.push('pull'); }
  // lookouts along the rail; on the open-waisted ships they line the gangways
  for (const sd of [1, -1]) for (let i = 0; i < S.rail; i++) { const u = (i + .5) / S.rail, z = S.rail === 1 ? S.Z1 - 4.2 - (S.kind === 'brigantine' ? 1.5 : 0) + (sd < 0 ? -.5 : 0) : S.gang ? S.gang.z[0] + .8 + u * (S.gang.z[1] - S.gang.z[0] - 1.6) : [11.6, 14, -15.5][i] ?? 0, w = S.gang ? S.halfW(z) - .1 : S.halfW(z); add('watch', find(sd * (w - .75), z, { reach: 1.4, level: S.gang ? S.gang.y : null }), sd * PI / 2 * .9); }
  add('lookout', find(.5, S.Z1 - (S.J ? 3.6 : 2.6), { reach: 1.6 }), .2);
  for (let i = 0; i < (S.marines || 0); i++) { const sd = i % 2 ? -1 : 1, z = (S.kind === 'manofwar' ? -18.4 : S.kind === 'seventyfour' ? -19.0 : -16.2) + Math.floor(i / 2) * 1.5, w = S.halfW(z); add('marine', find(sd * (w - .9), z, { reach: 1.5 }), sd * PI / 2); }
  // aloft: the tops, and the shrouds
  for (const name of S.tops || []) { const [, mz, , , top] = S.masts.find(m => m[0] === name); let best = null; for (const [x, z] of [[1.0, mz - .2], [-1.0, mz + .3]]) { const c = G.at(x, z).filter(q => q[1] > .8 && q[0] > top - 1 && q[0] < top + 1).at(-1); if (c) { taken.push([x, z]); men.push({ role: 'top', at: [r2(x), r2(c[0]), r2(z)], yaw: r2(x > 0 ? PI / 2 : -PI / 2), aloft: true }); best = 1; } } if (!best) missed.push('top ' + name); }
  (S.climb || []).forEach((name, i) => { const [, , a, b] = S.masts.find(m => m[0] === name), sd = i % 2 ? -1 : 1; men.push({ role: 'climb', at: [r2(a[0] * sd), r2(a[1]), r2(a[2])], to: [r2(b[0] * sd), r2(b[1]), r2(b[2])], yaw: r2(-sd * PI / 2), aloft: true }); });
  // which way he has room to fall, if he is hit: the heading of the longest clear run of planks from where he stands
  for (const m of men) { if (m.aloft) continue; const [x, y, z] = m.at; let best = -1, way = 0; for (let k = 0; k < 24; k++) { const h = k / 24 * 2 * PI, sn = Math.sin(h), cs = Math.cos(h); let d = .3, open = true;
      for (; d < 2.2 && open; d += .1) for (const w of [-.3, 0, .3]) { const i = Math.floor((x + sn * d + cs * w - G.x0) / STEP), j = Math.floor((z + cs * d - sn * w - G.z0) / STEP), c = j * G.nx + i; if (i < 0 || j < 0 || i >= G.nx || j >= G.nz || isNaN(Y[c]) || blocked[c] || Math.abs(Y[c] - y) > .25) { open = false; break; } }
      const turn = Math.abs(Math.atan2(Math.sin(h - m.yaw), Math.cos(h - m.yaw))), sc = d - Math.min(turn, PI - turn) * .08; if (sc > best) { best = sc; way = h; } } m.fall = r2(Math.atan2(Math.sin(way), Math.cos(way))); }
  OUT[S.kind] = men; const by = {}; men.forEach(m => by[m.role] = (by[m.role] || 0) + 1); console.log(S.kind.padEnd(12), men.length, JSON.stringify(by), missed.length ? 'NO ROOM: ' + missed.join(', ') : '');
  if (process.argv.includes('--map')) writeFileSync(`/tmp/stations_${S.kind}.json`, JSON.stringify({ nx: G.nx, nz: G.nz, x0: G.x0, z0: G.z0, step: STEP, y: [...Y].map(v => isNaN(v) ? null : r2(v)), blocked: [...blocked], men })); }
if (!only.length) writeFileSync(join(ROOT, 'src/game/stations.json'), '{\n' + Object.entries(OUT).map(([k, m]) => ` "${k}": [\n` + m.map(x => '  ' + JSON.stringify(x)).join(',\n') + '\n ]').join(',\n') + '\n}\n');
