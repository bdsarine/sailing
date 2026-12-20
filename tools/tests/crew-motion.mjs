// Run with Node 22.18+ from the repo root: node --test tools/tests/crew-motion.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { Anim, gaitTable } from '../../src/land/anim.ts';

const { clips } = JSON.parse(readFileSync(new URL('../../public/models/men.json', import.meta.url)));
const gait = gaitTable(clips);
const make = () => new Anim(clips, gait);

test('a move interrupts an idle gesture and preserves forward/backward blending', () => {
  const a = make();
  a.action('idle2');
  a.update(.3);
  assert.equal(a.busy(), false);
  a.move(1);
  assert.equal(a.update(.2).a, 'walk');
  a.move(1, true);
  const p = a.update(.08);
  assert.equal(p.a, 'back');
  assert.equal(p.b, 'walk');
  assert.ok(p.w > 0 && p.w < 1);
});

test('stride matches distance across frame rates and builds', () => {
  for (const hz of [20, 30, 60, 120]) for (const scale of [.91, 1.08]) {
    const a = make();
    a.s = scale;
    a.phase = 0;
    for (let i = 0; i < hz; i++) { a.move(1); a.update(1 / hz); }
    assert.ok(Math.abs(a.phase - 1 / (gait.fwd[0].D * scale)) < 1e-6);
  }
});

test('root motion follows the recorded track including the final frames', () => {
  for (const name of ['cut1','cut2','stab','die1','die2','die3']) {
    const a = make(), k = clips[name], hold = name.startsWith('die');
    a.action(name, {hold});
    let x = 0, z = 0;
    for (let i = 1; i <= k.root.length + 10; i++) {
      a.update(1/30);
      const [f, l] = a.take();
      x += f; z += l;
      const expected = k.root[Math.min(i,k.root.length-1)];
      assert.ok(Math.hypot(x-expected[0], z-expected[1]) < .001, name + ' at ' + i);
    }
    assert.equal(a.dead(), hold);
    assert.equal(a.busy(), false);
  }
});
