// The English kit (src/land/kit/english): every piece is drawn on its own and as the sample lays it out, near and far, and its data checked: no
// bad numbers, normals of length 1, nothing far below its foot; then struck by shot, so that the ruins (kit/ruin.ts) work on it too.
// Prints what each piece costs.     node tools/map/check-english.mjs [--list]
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import '../lab/env.mjs';
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error' });
try {
  const load = m => server.ssrLoadModule('/src/land/kit/' + m + '.ts'), { englishData } = await load('english/data'), { PIECES } = await load('english/catalogue'), { sample } = await load('english/sample'), { wreck } = await load('ruin');
  const check = (D, name) => { let tris = 0; for (const [k, T] of Object.entries(D.batches)) { const n = T.p.length / 3; assert.equal(T.n.length, n * 3, name + k); assert.equal(T.c.length, n * 4, name + k); assert.equal(T.u.length, n * 2, name + k); tris += T.i.length / 3;
      for (const A of [T.p, T.n, T.c, T.u]) for (let i = 0; i < A.length; i++) if (!Number.isFinite(A[i])) throw Error(`${name}: a bad number in ${k}`); for (let i = 0; i < T.i.length; i++) if (T.i[i] >= n) throw Error(name + ': an index past the end of ' + k);
      for (let i = 0; i < n; i++) { const l = Math.hypot(T.n[i * 3], T.n[i * 3 + 1], T.n[i * 3 + 2]); if (Math.abs(l - 1) > .02) throw Error(`${name}: a normal of length ${l} in ${k}`); } } return tris; };
  const rows = [];
  for (const [piece, q] of Object.entries(PIECES)) { const b = { id: 0, piece, kind: q.kind, x: 0, z: 0, w: q.w, d: q.d, h: q.h, dx: 0, dz: 1, loot: q.group === 'house' || q.group === 'landmark' ? 1 : 0 }, M = { BUILDINGS: [b], hAt: () => 0, FORTS: [] }, near = check(englishData(M), piece), far = check(englishData(M, { far: true }), piece + ' far'), D = englishData(M);
    assert.ok(near > 0, piece + ' draws nothing'); if (b.loot && !q.preset.open) assert.equal(D.entrances.length, 1, piece + ' has no door to break in');
    let ex = 0; for (const T of Object.values(D.batches)) for (let i = 0; i < T.p.length; i += 3) ex = Math.max(ex, Math.abs(T.p[i]) - q.w / 2, Math.abs(T.p[i + 2]) - q.d / 2);
    let ruin = ''; if (q.group === 'house' || q.group === 'landmark') { const hits = [0, .3, -.3].map(k => ({ x: k * q.w, y: Math.min(2, q.h * .6), z: q.d / 2, nx: 0, nz: 1 })), r = wreck({ ...b, breach: .8 }, D.batches, D.ranges[0], hits, .8, () => 0); ruin = Object.values(r.parts).reduce((s, p) => s + (p.count ?? p.p.length / 3) / 3, 0); assert.ok(ruin > 0 && (r.lumps?.length || Object.keys(r.fell).length), piece + ' does not break'); }
    rows.push([piece, near, far, ruin, +ex.toFixed(1)]); }
  if (process.argv.includes('--list')) { console.log('piece               near    far  ruined  past its plot (m)'); for (const [n, a, f, r, e] of rows) console.log(n.padEnd(16), String(Math.round(a)).padStart(7), String(Math.round(f)).padStart(6), String(r && Math.round(r)).padStart(7), String(e).padStart(8)); }
  // nothing in the sample stands in anything else: the footprints of what is solid, 15 cm let go
  { const S = sample(), SOLID = ['cookroom', 'privy', 'cistern', 'shade', 'crane', 'casks', 'jars', 'goods', 'stall', 'stocks', 'marketBell', 'scales', 'wagon', 'drinkers', 'brickPile', 'anchor'], foot = (p, thing) => { const q = PIECES[p.piece], ry = thing ? p.ry || 0 : Math.atan2(p.dx, p.dz), side = !thing && Math.abs(p.dx) > .5, w = thing ? p.w ?? q.w : side ? p.d : p.w, d = thing ? p.d ?? q.d : side ? p.w : p.d, sn = Math.sin(ry), cs = Math.cos(ry), middle = q.group === 'prop' || p.piece === 'cistern', off = !thing || middle ? 0 : p.piece === 'crane' ? 4.6 : d / 2; return { n: `${p.piece} (${p.x}, ${p.z})`, x: p.x - sn * off, z: p.z - cs * off, w: w / 2 - .075, d: d / 2 - .075, ux: [cs, -sn], uz: [sn, cs], thing: p.piece }; };
    const A = [...S.BUILDINGS.filter(b => b.kind !== 'fort').map(b => foot(b, false)), ...S.THINGS.filter(p => SOLID.includes(p.piece)).map(p => foot(p, true))], bad = [], apart = (a, b) => [a.ux, a.uz, b.ux, b.uz].some(([x, z]) => { const R = q => q.w * Math.abs(q.ux[0] * x + q.ux[1] * z) + q.d * Math.abs(q.uz[0] * x + q.uz[1] * z); return Math.abs((a.x - b.x) * x + (a.z - b.z) * z) > R(a) + R(b); });
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) if (!apart(A[i], A[j])) bad.push(A[i].n + ' in ' + A[j].n); assert.equal(bad.length, 0, 'standing in each other: ' + bad.join('; ')); }
  const M = sample(), t = Date.now(), all = check(englishData(M), 'sample'), ms = Date.now() - t, far = check(englishData(M, { far: true }), 'sample far');
  console.log('English kit passed', rows.length, 'pieces; the sample:', M.BUILDINGS.length, 'buildings,', M.THINGS.length, 'things,', Math.round(all), 'triangles', `(${ms} ms),`, Math.round(far), 'from far');
} finally { await server.close(); }
