// @ts-nocheck
// The last few metres through a doorway belong to the raid, not to the street
// pathfinder. Everyone else (including the lookout) still collides with walls.
import { clearFine } from './terrain';

function release(m) {
  m.passage = null;
  m.indoors = false;
  m.way = null;
  m.seeT = m.chkT = m.stuckT = 0;
  m.v = 0;
  m.anim = 'idle';
}

// Dispatch the closest available man. A single file is shared by all squads
// at the same door. Leave one outside to keep watch unless he's the last man.
export function enterBuilding(u, b, time) {
  if (time < b.nextEntry || time < b.nextExit) return;
  const d = b.entrance;
  const x = d.x + d.nx * 1.9, z = d.z + d.nz * 1.9;
  let nearest = null, best = 10, available = 0, committed = 0;
  for (const m of u.men) {
    if (!m.alive || m.aboard || m.ride || m.onShip) continue;
    if (m.passage) {
      if (m.passage.b === b) committed++;
      continue;
    }
    const dist = Math.hypot(m.x - x, m.z - z);
    if (dist > 10 || (m.x-d.x)*d.nx + (m.z-d.z)*d.nz < .3 || !clearFine(m.x,m.z,x,z)) continue;
    available++;
    if (dist < best) { best = dist; nearest = m; }
  }
  if (!nearest || (available === 1 && committed)) return;
  nearest.foe = null;
  nearest.fireAt = -1;
  nearest.passage = { b, phase: 'approach' };
  b.nextEntry = time + Math.max(.65, best / 2.5);
}

function walk(m, x, z, speed, dt) {
  const dx = x-m.x, dz = z-m.z, len = Math.hypot(dx,dz);
  if (len < .001) { m.v = 0; return true; }
  const step = Math.min(len, speed * dt);
  m.x += dx * step / len;
  m.z += dz * step / len;
  const angle = Math.atan2(dx,dz) - m.yaw;
  m.yaw += Math.max(-dt*8, Math.min(dt*8, Math.atan2(Math.sin(angle),Math.cos(angle))));
  m.v = step / dt;
  m.anim = 'walk';
  return step >= len;
}

export function stepDoorways(units, time, dt) {
  for (const u of units) {
    for (const m of u.men) {   // (the militia too, turning out of their houses: sim.ts turnOut)
      const p = m.passage;
      if (!p) continue;
      const b = p.b, d = b.entrance;
      if (!m.alive || m.aboard || m.ride || m.onShip) { release(m); continue; }
      const working = !b.taken && u.task?.b === b && u.task.at && !u.melee.size && u.state !== 'rout';
      if (!working && p.phase !== 'out') {
        if (p.phase === 'approach') { release(m); continue; }
        if (m.indoors && time < b.nextExit) continue;
        b.nextExit = time + .56;
        p.phase = 'out';
        m.indoors = false;
        m.yaw = Math.atan2(d.nx,d.nz);
      }
      if (p.phase === 'approach') {
        if (!walk(m,d.x+d.nx*1.9,d.z+d.nz*1.9,2.5,dt)) continue;
        p.phase = 'in';
        m.yaw = Math.atan2(-d.nx,-d.nz);
        if (b.openedAt == null) b.openedAt = time;
      }
      if (p.phase === 'in') {
        if (time < b.openedAt + .48) { m.v = 0; m.anim = 'idle'; continue; }
        if (walk(m,d.x-d.nx*.85,d.z-d.nz*.85,2.15,dt)) {
          m.indoors = true;
          p.phase = 'inside';
          m.v = 0;
        }
      } else if (p.phase === 'out') {
        if (walk(m,d.x+d.nx*2,d.z+d.nz*2,2.35,dt)) release(m);
      }
    }
  }
}
