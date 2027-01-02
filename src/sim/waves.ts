// Trade-wind swell: five Gerstner waves running downwind. Shared by the GPU (sea shader) and the CPU
// (ship buoyancy, shot splashes), so what you see is what the physics uses.
const D2R = Math.PI / 180;
export const WAVES = [[0, 64, .075], [24, 39, .07], [-31, 24, .065], [58, 15, .06], [-12, 9, .05]]; // trade-wind swell: about 1.5-2.5 m crest to trough
export const waveVec = new Float32Array(20);
export function setWaves(windFrom: number, waveScale: number): void { const down = windFrom + Math.PI;
  WAVES.forEach((w, i) => { const a = down + w[0] * D2R; waveVec.set([Math.sin(a), Math.cos(a), w[2] * waveScale, w[1]], i * 4); }); }
export function displaced(x: number, z: number, t: number): number[] { let gx = x, gy = 0, gz = z;
  for (let i = 0; i < 5; i++) { const dx = waveVec[i*4], dz = waveVec[i*4+1], q = waveVec[i*4+2], L = waveVec[i*4+3];
    const k = 2 * Math.PI / L, c = Math.sqrt(9.8 / k), f = k * (dx * x + dz * z - c * t), a = q / k;
    gx += dx * a * Math.cos(f); gy += a * Math.sin(f); gz += dz * a * Math.cos(f); }
  return [gx, gy, gz]; }
// With WebGPU the sea is an FFT ocean; it supplies the heights instead (see src/render/oceanGPU.ts).
let provider: ((x: number, z: number) => number) | null = null;
export function setHeightProvider(f: ((x: number, z: number) => number) | null): void { provider = f; }
// Off a port the sea is lower in the lee of the land, and flat in the cove (world.ts shelterSea).
let shelter: ((x: number, z: number) => number) | null = null;
export function setShelter(f: ((x: number, z: number) => number) | null): void { shelter = f; }
/** How much of the open sea's height there is at a place: 1 away from the land. */
export const openness = (x: number, z: number): number => shelter ? shelter(x, z) : 1;
export function waveHeight(x: number, z: number, t: number): number { const k = shelter ? shelter(x, z) : 1; return k < .01 ? 0 : k * openHeight(x, z, t); }
// (asked for some hundreds of times a frame: the sums of displaced(), with nothing made and thrown away)
const K = new Float64Array(5), W_ = new Float64Array(5), A_ = new Float64Array(5);
function openHeight(x: number, z: number, t: number): number { if (provider) return provider(x, z);
  for (let i = 0; i < 5; i++) { const k = 2 * Math.PI / waveVec[i * 4 + 3]; K[i] = k; W_[i] = k * Math.sqrt(9.8 / k) * t; A_[i] = waveVec[i * 4 + 2] / k; }
  let px = x, pz = z;
  for (let n = 0; n < 3; n++) { let gx = px, gz = pz;
    for (let i = 0; i < 5; i++) { const dx = waveVec[i * 4], dz = waveVec[i * 4 + 1], c = A_[i] * Math.cos(K[i] * (dx * px + dz * pz) - W_[i]); gx += dx * c; gz += dz * c; }
    px += x - gx; pz += z - gz; }
  let y = 0; for (let i = 0; i < 5; i++) y += A_[i] * Math.sin(K[i] * (waveVec[i * 4] * px + waveVec[i * 4 + 1] * pz) - W_[i]);
  return y; }
