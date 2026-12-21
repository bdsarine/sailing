// Run after lab:build. Optional --dump writes the vertex streams for an A/B comparison.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
process.env.LAB_Q = '?webgl&sloop&day';
await import('./env.mjs');
const {ships} = await import('./dist/main.js');
const V = globalThis.__game.B.Vector3, data = [];
for (const [n, flag] of [[24,false],[13,false],[6,true]]) {
  const cloth = ships.makeSail('sample', ships.P.root, ships.P.flag.mesh.material, n, flag);
  const corners = [new V(0,0,0),new V(5,0,0),new V(0,7,0),new V(4,7,0)];
  for (let i=1;i<=90;i++) {
    cloth.set(...corners,new V(0,0,1),1.2,.3,i/60);
    if (i%15) continue;
    const positions = cloth.mesh.getVerticesData('position');
    assert.equal(positions.length,3*(n+1)**2);
    assert.ok(positions.some((value,k)=>k%3===2 && Math.abs(value)>.1));
    for (const kind of ['position','normal','uv']) {
      const values = cloth.mesh.getVerticesData(kind);
      assert.ok(values.every(Number.isFinite));
      data.push(...values);
    }
    if (!flag) assert.deepEqual(Array.from(positions.slice(0,2)),[0,0]);
  }
}
if (process.argv[2] === '--dump') writeFileSync(process.argv[3], JSON.stringify(data));
console.log('Cloth checks passed',data.length);
process.exit(0);
