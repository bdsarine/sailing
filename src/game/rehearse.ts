// @ts-nocheck
// Behind the loading screen: draw everything a battle can show, once, so nothing has to be built while you play. Every
// ship and her sails and shadow (close up and at night as well), shot, splashes, foam, smoke, holes and debris. Without
// it the first zoom in on a ship, the first broadside and the first night each stopped the game (render/warm.ts).
import { B, V3, scene } from './core';
import { SHIPS } from './ship';
import { blackMat } from './materials';
import { clearBursts, waterSplash } from './fx';
import { NIGHT, setNight } from './night';
import { allCast } from './lighting';
import { warm } from '../render/warm';

/** True while it runs: main.ts holds the battle still. */
export let rehearsing = false;
/** The loading screen waits for it no longer than this (ms). */
const LIMIT = 12000;
const PROPS = /^(ball|streak|rain|cmdRing|aim(Path|Ring|Dot)|debris|hullWash|wake|foam$|hole$)/;

export async function rehearse() {
  if (globalThis.__HEADLESS) return;
  rehearsing = true; const t0 = performance.now();
  const night = NIGHT.on, roots = SHIPS.map(s => [s.root, s.root.isEnabled(false)]), tmp = [], thin = [], systems = [];
  try {
    for (const [r] of roots) r.setEnabled(true);
    allCast(true);
    // shot and their streaks are drawn as copies, which takes a program of its own
    for (const n of ['ball', 'streak']) { const m = scene.getMeshByName(n); if (m) tmp.push(m.createInstance(n)); }
    const ships = SHIPS.flatMap(s => s.root.getChildMeshes(false)).filter(m => m.material && m.getTotalVertices());
    // Three times over: by day; by night, when a gun's flash is one more light and every lit thing needs a second program;
    // and by day again, since what has once been lit by night keeps a slightly different one from what was made since.
    for (const [pass, dark] of [false, true, false].entries()) {
      setNight(dark);
      if (pass < 2) { // what is made new in the middle of a fight, by day and by night: a patch of foam, a shot hole
        waterSplash(new V3(0, 0, 0), new V3(10, -30, 0), 'plunge');   // (its drops are cleared below)
        for (const m of [scene.getMaterialByName('holeRim'), blackMat]) { const d = B.MeshBuilder.CreateDisc('hole', { radius: .2, tessellation: 13, sideOrientation: B.Mesh.DOUBLESIDE, updatable: true }, scene); d.material = m; tmp.push(d); } }
      // one particle from every kind of smoke and spray
      for (const ps of scene.particleSystems) if (!systems.some(s => s[0] === ps)) systems.push([ps, ps.manualEmitCount, ps.isStarted()]);
      for (const [ps, , on] of systems) { if (!on) ps.start(); ps.manualEmitCount = 1; }
      const props = scene.meshes.filter(m => PROPS.test(m.name) && m.material && m.getTotalVertices());
      for (const m of props) { if (m.name === 'foam') m.material.alpha = .5;
        if ((m.hasThinInstances || m.name.startsWith('debris')) && !thin.some(q => q[0] === m)) { thin.push([m, m.thinInstanceCount]); m.thinInstanceCount = Math.max(1, m.thinInstanceCount); } }
      await warm(pass ? [...ships, ...props] : props, () => t0 + LIMIT);
    }
  } finally {
    allCast(false);
    for (const [ps, n, on] of systems) { ps.manualEmitCount = n; if (!on) ps.stop(); ps.reset(); }
    clearBursts();
    for (const [m, n] of thin) m.thinInstanceCount = n;
    for (const d of tmp) d.dispose();
    for (const [r, on] of roots) r.setEnabled(on);
    setNight(night); rehearsing = false;
    performance.measure('rehearse', { start: t0 });
  }
}
