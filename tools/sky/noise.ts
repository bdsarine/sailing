// @ts-nocheck
/* ---------- the tiling cloud noise: r billows (Perlin-Worley), g and b finer cells, a plain cloudy noise ---------- */
export function makeNoise(N) {
  const out = new Uint8Array(N * N * N * 4), h = (x, y, z, s) => { let a = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177); a = Math.imul(a ^ a >>> 13, 1274126177); a = Math.imul(a ^ a >>> 15, 2246822519); return ((a ^ a >>> 16) >>> 0) / 4294967296; };
  const cells = {}, grid = f => cells[f] ??= Float32Array.from({ length: f * f * f * 3 }, (_, i) => { const c = i / 3 | 0; return h(c % f, (c / f | 0) % f, c / f / f | 0, f * 7 + i % 3); });
  const worley = (x, y, z, f) => { const g = grid(f), px = x * f, py = y * f, pz = z * f, ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz); let m = 9;
    for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const a = ix + i, b = iy + j, c = iz + k, o = (((a + f) % f) + ((b + f) % f) * f + ((c + f) % f) * f * f) * 3, dx = a + g[o] - px, dy = b + g[o + 1] - py, dz = c + g[o + 2] - pz, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; }
    return 1 - Math.min(1, Math.sqrt(m)); };
  const vals = {}, vgrid = f => vals[f] ??= Float32Array.from({ length: f * f * f }, (_, c) => h(c % f, (c / f | 0) % f, c / f / f | 0, f * 31));
  const S = t => t * t * t * (t * (t * 6 - 15) + 10);
  const val = (x, y, z, f) => { const g = vgrid(f), px = x * f, py = y * f, pz = z * f, ix = px | 0, iy = py | 0, iz = pz | 0, u = S(px - ix), v = S(py - iy), w = S(pz - iz), q = (a, b, c) => g[(a % f) + (b % f) * f + (c % f) * f * f], l = (a, b, t) => a + (b - a) * t;
    return l(l(l(q(ix, iy, iz), q(ix + 1, iy, iz), u), l(q(ix, iy + 1, iz), q(ix + 1, iy + 1, iz), u), v), l(l(q(ix, iy, iz + 1), q(ix + 1, iy, iz + 1), u), l(q(ix, iy + 1, iz + 1), q(ix + 1, iy + 1, iz + 1), u), v), w); };
  let i = 0; for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = x / N, Y = y / N, Z = z / N;
    const p = val(X, Y, Z, 4) * .5 + val(X, Y, Z, 8) * .27 + val(X, Y, Z, 16) * .15 + val(X, Y, Z, 32) * .08, w0 = worley(X, Y, Z, 4), w1 = worley(X, Y, Z, 8), w2 = worley(X, Y, Z, 16), w3 = worley(X, Y, Z, 24);
    const wf = w0 * .625 + w1 * .25 + w2 * .125, pc = Math.max(0, Math.min(1, (p - .2) / .6)), r = wf * .72 + pc * (1 - wf * .72) * .62;
    out[i++] = Math.max(0, Math.min(1, (r - .3) / .6)) * 255; out[i++] = Math.max(0, Math.min(1, (w1 * .6 + w2 * .4 - .15) / .75)) * 255; out[i++] = Math.max(0, Math.min(1, (w2 * .55 + w3 * .45 - .15) / .75)) * 255; out[i++] = Math.max(0, Math.min(1, (p - .18) / .64)) * 255; }
  return out; }

