// Imported before the scene graph. Only a benchmark page changes the random stream.
const params = new URLSearchParams(location.search);
export const benchmark = params.has('benchmark');
export const locked = benchmark && !params.has('adaptive');
export const seed = Number(params.get('seed') ?? 12345) >>> 0;
export function resetSeed() {
  if (!benchmark) return;
  let state = seed;
  Math.random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
}
resetSeed();
