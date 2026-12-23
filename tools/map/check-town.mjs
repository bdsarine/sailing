// node tools/map/check-town.mjs (Node 24). Check the worker-side town without a GPU.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const hooks = registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.startsWith('.') && !specifier.endsWith('.ts') ? specifier + '.ts' : specifier, context);
  },
});
const map = await import('../../src/land/terrain.ts');
const { townData } = await import('../../src/land/kit/townData.ts');
const { plantTown } = await import('../../src/land/kit/gardens.ts');
hooks.deregister();

for (const p of map.PIERS.slice(2)) assert.deepEqual([p.z0, p.z1], map.wharf(p.x), 'the wharf at ' + p.x);   // (written down in terrain.ts)
const town = townData(map);
let triangles = 0;
for (const [key, batch] of Object.entries(town.batches)) {
  const vertices = batch.p.length / 3;
  for (const values of Object.values(batch)) assert(values.every(Number.isFinite), key);
  assert.equal(batch.n.length, vertices * 3, key);
  assert.equal(batch.c.length, vertices * 4, key);
  assert.equal(batch.u.length, vertices * 2, key);
  assert(batch.i.every(i => i < vertices), key);
  triangles += batch.i.length / 3;
}

// Does an actual triangle in the generated mesh support the sampled point?
function supported(x, y, z) {
  return ['ST','WD','PL'].some(key => {
    const {p,i} = town.batches[key];
    for (let t = 0; t < i.length; t += 3) {
      const a = i[t]*3, b = i[t+1]*3, c = i[t+2]*3;
      if (Math.abs(p[a] - x) > 30 || Math.abs(p[a+2] - z) > 30) continue;
      const ax = x-p[a], az = z-p[a+2];
      const bx = p[b]-p[a], bz = p[b+2]-p[a+2], cx = p[c]-p[a], cz = p[c+2]-p[a+2];
      const det = bx*cz - bz*cx;
      if (Math.abs(det) < 1e-7) continue;
      const u = (ax*cz - az*cx) / det, v = (bx*az - bz*ax) / det;
      if (u < -.001 || v < -.001 || u+v > 1.001) continue;
      const height = p[a+1]*(1-u-v) + p[b+1]*u + p[c+1]*v;
      if (Math.abs(y - height) < .025) return true;
    }
    return false;
  });
}

for (const [id, f] of map.FORTS.entries()) {
  const { ramp, walk, guns } = town.towers[f.id];
  assert(guns.length >= f.guns, f.name);
  const posts = town.posts.filter(p => p.fort === id);
  const guards = posts.filter(p => p.role === 'guard');
  const flag = town.flags.find(p => p.f === id);
  for (const p of posts.filter(p => p.role === 'gunner')) {
    for (const q of [...posts,flag]) {
      if (p !== q) assert(Math.hypot(q.x-p.x,q.z-p.z) >= 1, f.name + ' crowded post');
    }
    for (const g of guns) {
      const dx = p.x-g.x, dz = p.z-g.z, along = dx*g.nx + dz*g.nz;
      if (along >= -1.4 && along <= 2.62) assert(Math.abs(dx*g.nz-dz*g.nx) > .85, f.name + ' barrel collision');
    }
  }
  assert.equal(guards.length, 2);
  for (const g of guards) assert(g.y >= map.hAt(g.x,g.z), f.name + ' buried gate guard');
  for (const k of [0,.25,.5,.75,1]) {
    const x = ramp.x + ramp.nx*ramp.length*k, z = ramp.z + ramp.nz*ramp.length*k;
    const y = ramp.start + (ramp.end-ramp.start)*k;
    assert(supported(x,y,z), f.name + ' missing ramp');
    assert(y >= map.hAt(x,z) - .03, f.name + ' ramp intersects ground');
  }
  for (const g of guns) assert(supported(g.x,walk+.1,g.z), f.name + ' gun platform');
  if (f.d <= 10) {
    assert(guns.every(g => g.nz < -.7), 'Battery guns must face the bay');
    for (let z = -3; z <= 3; z++)
      for (let x = -8; x <= 8; x++) assert(supported(f.x+x,walk,f.z+z), 'Battery deck hole');
  }
}
for (const p of [...town.flags,...town.posts]) {
  assert(supported(p.x,p.y,p.z), 'Missing surface under ' + JSON.stringify(p));
}

const kit = { under: ['fan'], bush: ['bush'], palm: ['palm'], broad: ['tree',0,0,'fruit'] };
function plant() {
  const rows = [];
  plantTown(map,town,kit,(shape,x,z,s,h) => {
    assert(shape && [x,z,s,h].every(Number.isFinite) && s > 0 && h > 0);
    rows.push([shape,x,z,s,h]);
  });
  return rows;
}
const first = plant();
assert.deepEqual(plant(),first);
console.log('Checked',map.FORTS.length,'forts,',town.posts.length,'posts,',first.length,'plants and',triangles,'town triangles.');
