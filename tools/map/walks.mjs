// node tools/map/walks.mjs [out.png] [raids, default 1] [x0 z0 x1 z1 px-per-metre] (Node 24). Where do people walk?
// 1. Every door, gate and track can be reached from the landing and from the royal road, and there is a way off every beach.
// 2. The main routes: how long, how much of them on streets and tracks.
// 3. Whole raids without a screen: where everybody on foot is, twice a second, and how often that is somewhere wrong.
// Fails above the limits below. The picture shows everybody's steps over the town, the wrong ones red.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { registerHooks } from 'node:module';

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './view') return { shortCircuit: true, url: 'data:text/javascript,export const V={}' };
    if (specifier === './vessel') return { shortCircuit: true, url: new URL('./sloop.mjs', import.meta.url).href };
    return next(specifier.startsWith('.') && !specifier.endsWith('.ts') ? specifier + '.ts' : specifier, context);
  },
});
const M = await import('../../src/land/terrain.ts');
const { townData } = await import('../../src/land/kit/townData.ts');
const { plantTown } = await import('../../src/land/kit/gardens.ts');
const N = await import('../../src/land/nav.ts');
const { W, step, setupRaid, orderRaid, orderBoats, raiseAlarm, fighting, LANDING } = await import('../../src/land/sim.ts');
hooks.deregister();

const [out, raids = 1, ...view] = process.argv.slice(2), [X0, Z0, X1, Z1, K] = view.length ? view.map(Number) : [-140, -110, 140, 125, 5];
let seed = 23;
Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const town = townData(M);
for (const d of town.entrances) M.BUILDINGS[d.id].entrance = d;
N.addSolids(town.solids);
N.navWarm();
let failed = 0;
const check = (ok, text) => { if (!ok) { failed++; console.log('FAILED: ' + text); } };

/* ---------- 1. everything can be reached ---------- */
const cove = { x: M.COVE.x, z: M.COVE.z + 14 }, inMap = P => P.findLast(p => p.z < M.BOUNDS.z1 - 1 && p.x < M.BOUNDS.x1 - 1), road = inMap(M.ROAD), plaza = { x: M.PLAZA.x, z: M.PLAZA.z + M.PLAZA.r };
for (const [name, x, z] of N.mustReach()) for (const [from, p] of [['the landing', cove], ['the royal road', road]]) {
  const way = N.pathFor(p.x, p.z, x, z), end = way[way.length - 1];
  check(N.PATH_STATS.found && Math.hypot(end.x - x, end.z - z) < 3, name + ' cannot be reached from ' + from);
}
let beaches = 0;
for (let z = M.BOUNDS.z0 + 3; z < M.BOUNDS.z1; z += 6) for (let x = M.BOUNDS.x0 + 3; x < M.BOUNDS.x1; x += 6) { const d = M.coastD(x, z);
  if (M.kindAt(x, z) !== 1 || d < 1 || d > 6 || M.cliffHere(x, z) > 1.5) continue; beaches++;
  const p = N.nearestWalkable(x, z, 4); if (p) N.pathFor(p.x, p.z, plaza.x, plaza.z); check(p && N.PATH_STATS.found, 'no way off the beach at ' + x + ', ' + z); }
check(!N.NAV.cut.length, 'cut off: ' + N.NAV.cut.join(', '));
for (const s of N.NAV.dropped) check(false, 'this solid would shut off a door or a way: ' + JSON.stringify(s));
console.log('Grid built in', Math.round(N.NAV.buildMs), 'ms with', N.NAV.solids, 'solid things;', N.mustReach().length, 'spots reached from the landing and the road, and no way missing off', beaches, 'spots on the beaches.');

/* ---------- 2. the routes ---------- */
const onWay = (x, z) => M.streetD(x, z) < .5 || M.trackD(x, z) < 3.5 || M.kindAt(x, z) === 6 || N.onQuay(x, z) || M.bridgeDeck(x, z) != null || Math.max(Math.abs(x - M.PLAZA.x), Math.abs(z - M.PLAZA.z)) < M.PLAZA.r;
function route(name, a, b, least) {
  let L = 0, w = 0, p = a;
  for (const q of N.pathFor(a.x, a.z, b.x, b.z)) { const d = Math.hypot(q.x - p.x, q.z - p.z), n = Math.max(1, Math.ceil(d));
    for (let k = 0; k < n; k++) { const t = (k + .5) / n; L += d / n; if (onWay(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t)) w += d / n; } p = q; }
  if (name) { console.log(name.padEnd(42), String(Math.round(L)).padStart(5) + ' m', String(Math.round(w / L * 100)).padStart(4) + '% on streets and tracks'); check(w / L >= least, name + ' keeps too little to the ways'); }
  return [L, w];
}
const door = b => ({ x: b.doorX, z: b.doorZ });
route('landing to plaza', cove, plaza, .9);
for (const f of M.FORTS) route('plaza to ' + f.name, plaza, door(f), .6);
route('royal road to plaza', road, plaza, .9);
route('cart track to plaza', inMap(M.LANE), plaza, .9);
{ const D = M.BUILDINGS.filter(b => b.loot && b.kind !== 'fort'); let L = 0, w = 0;
  for (let i = 0; i < 300; i++) { const a = D[Math.floor(Math.random() * D.length)], b = D[Math.floor(Math.random() * D.length)]; if (a === b) continue; const r = route('', door(a), door(b)); L += r[0]; w += r[1]; }
  console.log('door to door in town (300, average)'.padEnd(42), String(Math.round(L / 300)).padStart(5) + ' m', String(Math.round(w / L * 100)).padStart(4) + '% on streets and tracks'); check(w / L > .8, 'too much of the town on foot is across its yards'); }

/* ---------- 3. raids ---------- */
const steps = []; // who, x, z
const targets = M.BUILDINGS.filter(b => b.loot && b.kind !== 'fort');
for (let run = 0; run < +raids; run++) {
  seed = 23 + run * 7919; setupRaid({ squads: 6 }); W.ship = null; let next = run * 9;
  for (let i = 0; i < 420 * 30 && !W.result; i++) {
    if (i === 60 * 30) raiseAlarm('test');
    if (i % 30 === 0) for (const u of W.units) if (u.team === 0 && fighting(u) && !u.task && !u.target && !u.melee.size) { if (u.loot > 1500) orderBoats(u); else orderRaid(u, targets[(next += 7) % targets.length]); }
    step(1 / 30); W.events.length = 0;
    if (i % 15) continue;
    for (const u of W.units) for (const m of u.men) if (m.alive && !m.aboard && !m.indoors && !m.passage && !m.ride && !m.onShip) steps.push([u.team ? u.post ? 'garrison' : u.type : 'pirate', m.x, m.z]);
    for (const f of W.folk) if (!f.gone && f.delay <= 0 && f.on !== false) steps.push(['townsfolk', f.x, f.z]);
  }
}

/* what is wrong where: solid town geometry at a man's height, trunks, steep ground, water, yards */
const cells = new Map(), put = (q, v) => { const g = cells.get(q); if (g) g.push(v); else cells.set(q, [v]); }, key = (x, z) => Math.floor(x / 2) * 4096 + Math.floor(z / 2);
for (const b of Object.values(town.batches)) for (let t = 0; t < b.i.length; t += 3) { const v = [0, 1, 2].map(o => { const q = b.i[t + o] * 3; return [b.p[q], b.p[q + 1], b.p[q + 2]]; });
  const [x0, x1, z0, z1] = [Math.min(v[0][0], v[1][0], v[2][0]), Math.max(v[0][0], v[1][0], v[2][0]), Math.min(v[0][2], v[1][2], v[2][2]), Math.max(v[0][2], v[1][2], v[2][2])];
  for (let i = Math.floor(x0 / 2); i <= Math.floor(x1 / 2); i++) for (let j = Math.floor(z0 / 2); j <= Math.floor(z1 / 2); j++) put(i * 4096 + j, v); }
function solidAt(x, z) { const g = cells.get(key(x, z)); if (!g) return false; const h = M.hAt(x, z);
  for (const [p, q, r] of g) for (let u = 0; u <= 4; u++) for (let v = 0; v <= 4 - u; v++) { const a = u / 4, b = v / 4, c = 1 - a - b, y = p[1] * c + q[1] * a + r[1] * b - h;
    if (y > .5 && y < 1.7 && Math.hypot(p[0] * c + q[0] * a + r[0] * b - x, p[2] * c + q[2] * a + r[2] * b - z) < .3) return true; }
  return false; }
const trunks = []; plantTown(M, town, { under: ['fan'], bush: ['bush'], palm: ['palm'], broad: ['tree', 0, 0, 'fruit'] }, (shape, x, z) => { if (shape !== 'bush' && shape !== 'fan') trunks.push([x, z]); });
const steep = (x, z) => Math.hypot(M.hAt(x + 1, z) - M.hAt(x - 1, z), M.hAt(x, z + 1) - M.hAt(x, z - 1)) / 2;
// each wrong with the most of all steps it may take up, in %
const WRONG = {
  'in a house': [.2, (x, z) => M.inside(x, z, -.1)],
  'through a wall, a stall or the like': [.5, (x, z) => !M.inside(x, z, -.1) && M.bridgeDeck(x, z) == null && solidAt(x, z)],
  'through a tree trunk': [.2, (x, z) => trunks.some(([a, b]) => Math.hypot(a - x, b - z) < .45)],
  'in the river, off the bridge': [.2, (x, z) => { const r = M.riverAt(x, z); return r.d < r.hw && M.coastD(x, z) > 0 && M.bridgeDeck(x, z) == null; }],
  'on ground steeper than 35 degrees': [1, (x, z) => steep(x, z) > .7 && M.bridgeDeck(x, z) == null],
  'in the sea': [.2, (x, z) => M.hAt(x, z) < 0 && !N.onQuay(x, z) && Math.hypot(x - LANDING.x, z - LANDING.z) > 40],
  'across a yard or garden': [2, (x, z) => Math.abs(x) < 90 && z > -50 && z < 90 && M.streetD(x, z) > 1.5 && Math.hypot(x, z) > 17 && !targets.some(b => Math.hypot(b.doorX - x, b.doorZ - z) < 5)],
};
const seen = new Map(), judge = (x, z) => { const q = Math.round(x * 4) + ',' + Math.round(z * 4); let r = seen.get(q); if (!r) seen.set(q, r = Object.keys(WRONG).filter(n => WRONG[n][1](x, z))); return r; };
const who = {}, sum = {}, spots = {};
for (const [w, x, z] of steps) { const t = who[w] ??= { all: 0 }; t.all++; for (const n of judge(x, z)) { t[n] = (t[n] || 0) + 1; sum[n] = (sum[n] || 0) + 1; const s = n + ' near ' + Math.round(x / 6) * 6 + ', ' + Math.round(z / 6) * 6; spots[s] = (spots[s] || 0) + 1; } }
const pc = (n, all) => (100 * (n || 0) / all).toFixed(2) + '%';
console.log(steps.length, 'steps of', raids, 'raid(s):');
for (const n in WRONG) { console.log(' ', n.padEnd(38), pc(sum[n], steps.length).padStart(7), ' (at most ' + WRONG[n][0] + '%)  ', Object.keys(who).filter(w => who[w][n]).map(w => w + ' ' + pc(who[w][n], who[w].all)).join(', ')); check(100 * (sum[n] || 0) / steps.length <= WRONG[n][0], 'too many steps ' + n); }
for (const [s, n] of Object.entries(spots).sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log('   ', String(n).padStart(5), s);

/* the picture */
if (out) {
  const w = Math.round((X1 - X0) * K), h = Math.round((Z1 - Z0) * K), img = Buffer.alloc(w * h * 3), KC = [[60, 120, 160], [226, 211, 174], [150, 152, 98], [74, 98, 60], [70, 86, 60], [186, 168, 140], [160, 130, 96], [90, 120, 190], [170, 160, 140]];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = X0 + (i + .5) / K, z = Z0 + (j + .5) / K, kind = M.kindAt(x, z);
    let c = M.inside(x, z) ? [70, 50, 45] : kind && onWay(x, z) ? [215, 205, 190] : KC[kind]; if (!M.inside(x, z) && !N.walkable(x, z) && kind) c = c.map(v => v * .55); img.set(c, (j * w + i) * 3); }
  const dot = (x, z, r, c, a) => { const ci = (x - X0) * K, cj = (z - Z0) * K; for (let j = Math.floor(cj - r); j <= cj + r; j++) for (let i = Math.floor(ci - r); i <= ci + r; i++) if (i >= 0 && j >= 0 && i < w && j < h && Math.hypot(i - ci, j - cj) <= r) for (let n = 0, o = (j * w + i) * 3; n < 3; n++) img[o + n] = img[o + n] * (1 - a) + c[n] * a; };
  for (const [x, z] of trunks) dot(x, z, .4 * K, [20, 90, 20], 1);
  const C = { pirate: [40, 40, 255], sentry: [255, 200, 0], garrison: [255, 140, 0], townsfolk: [0, 150, 0], militia: [255, 0, 255], soldiers: [200, 0, 120] };
  for (const [n, x, z] of steps) if (x > X0 && x < X1 && z > Z0 && z < Z1) { const bad = judge(x, z).length; dot(x, z, 1.3, bad ? [255, 0, 0] : C[n], bad ? 1 : .5); }
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let j = 0; j < h; j++) img.copy(raw, j * (w * 3 + 1) + 1, j * w * 3, (j + 1) * w * 3);
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(zlib.crc32(body)); return Buffer.concat([len, body, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  console.log('Red: somewhere wrong. Blue pirates, green townsfolk, pink militia and soldiers, orange garrisons, yellow sentries; dark ground cannot be walked:', out);
}
assert.equal(failed, 0, failed + ' checks failed');
