import type { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';

// Babylon clears manualEmitCount when it accepts a batch, even if a full system
// could not spawn every particle. Never let those old positions leak into a new volley.
export class Emissions<T> {
  private slots: T[] = [];
  private read = 0;
  private end = 0;

  constructor(private system: ParticleSystem, private create: () => T) {
    system.manualEmitCount = 0;
  }

  reserve(): T | undefined {
    const ps = this.system;
    if (ps.manualEmitCount <= 0) this.read = this.end = 0;
    if (this.end >= ps.getCapacity() - ps.getActiveCount()) return;
    const i = this.end++;
    ps.manualEmitCount = this.end;
    return this.slots[i] ??= this.create();
  }

  take() {
    return this.read < this.end ? this.slots[this.read++] : undefined;
  }

  clear() {
    this.read = this.end = this.system.manualEmitCount = 0;
    this.system.reset();
  }
}
