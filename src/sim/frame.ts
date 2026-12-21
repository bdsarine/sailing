// Ordinary frames run immediately. A hitch gets at most three 50 ms steps.
// Drop any excess rather than carrying a backlog into subsequent input frames.
export function advanceFrame(seconds: number, step: (dt: number, visualDt: number | null) => void) {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  const elapsed = Math.min(seconds, .15);
  const count = Math.min(3, Math.ceil(elapsed / .05));
  for (let i = 1; i <= count; i++) step(elapsed / count, i === count ? elapsed : null);
  return elapsed;
}
