// Run after changing cliffs: node tools/map/check-cliffs.mjs. Nobody may walk or row inside a cliff's rock, the forts'
// brinks must have ground under their walls, and the raid's places must still reach one another, by land and by boat.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' });
try {
  const T = await server.ssrLoadModule('/src/land/terrain.ts'), N = await server.ssrLoadModule('/src/land/nav.ts'), S = await server.ssrLoadModule('/src/land/kit/cliffShape.ts');
  let rock = 0; const B = T.BOUNDS;
  for (let z = B.z0 + 2.5; z < B.z1; z++) for (let x = B.x0 + 2.5; x < B.x1; x++) if (T.inCliff(x, z)) { rock++; assert(!N.walkable(x, z) && !N.boatable(x, z), `open rock at ${x}, ${z}`); }
  for (const c of T.CLIFFS) for (let s = 0; s < c.L; s++) if (c.calm(s) >= 1) assert(S.planAt(c, s, 'rim') < 3, `the brink moves under a fort, ${s} m along`);
  const gate = f => [f.x + f.dx * (f.w / 2 + 6), f.z + f.dz * (f.d / 2 + 6)], P = { cove: [T.COVE.x + 4, T.COVE.z + 14], plaza: [0, 12], lookout: [T.LOOKOUT.x, T.LOOKOUT.z], castle: gate(T.FORTS[0]), fort: gate(T.FORTS[1]) };
  for (const [a, b] of [['cove', 'castle'], ['cove', 'plaza'], ['cove', 'lookout'], ['plaza', 'fort'], ['castle', 'plaza']]) { const w = N.pathFor(...P[a], ...P[b]), e = w[w.length - 1]; assert(N.PATH_STATS.found && Math.hypot(e.x - P[b][0], e.z - P[b][1]) < 3, `no way from ${a} to ${b}`); }
  for (const [x, z] of [[-552, -274], [-215, -300], [-118, -100], [200, -214]]) { const w = N.pathFor(-585, -350, x, z, { boat: true }), e = w[w.length - 1]; assert(N.PATH_STATS.found && Math.hypot(e.x - x, e.z - z) < 4, `no boat to ${x}, ${z}`); }
  console.log(`Checked ${T.CLIFFS.length} cliffs, ${rock} square metres of rock, 5 ways on foot and 4 by boat.`);
} finally { await server.close(); }
