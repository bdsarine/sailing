// The pattern of sea foam, as data for the shaders that draw it (the sea about a hull, her wash and her wake).
// Foam is not a white blob that fades: it starts as a solid sheet of froth, then holes open in it and grow until only a
// lace of filaments is left, and that breaks up. So the texture holds a height field, not a picture: a point is foam
// where its height is above 1 - density. Each channel is spread evenly over 0..1, so a density of .4 covers 40% of the
// water whatever the pattern.
//   r: the lace, open cells of about a tenth of the tile with smaller ones in the walls between them
//   g: fine froth, bubbles of about a fortieth of the tile
//   b: broad soft patches, to break up the edges and stop the tile showing
// The tile repeats without a seam. Built once at start-up (about 80 ms); the same every time.
export const LACE_SIZE = 256;

export function laceData(n = LACE_SIZE): Uint8Array {
  let seed = 9176;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** Smooth value noise on a k x k grid that wraps. */
  const valueNoise = (k: number) => {
    const g = Float32Array.from({ length: k * k }, rnd), s = (f: number) => f * f * (3 - 2 * f);
    return (u: number, v: number) => {
      const x = u * k, y = v * k, xi = Math.floor(x), yi = Math.floor(y), fx = s(x - xi), fy = s(y - yi);
      const at = (i: number, j: number) => g[(((j % k) + k) % k) * k + (((i % k) + k) % k)];
      return (at(xi, yi) * (1 - fx) + at(xi + 1, yi) * fx) * (1 - fy) + (at(xi, yi + 1) * (1 - fx) + at(xi + 1, yi + 1) * fx) * fy; };
  };
  /** Bubbles on a k x k grid that wraps: how far (u, v) is from the middle of the hole it is in, and from its wall. */
  const cells = (k: number) => {
    const px = Float32Array.from({ length: k * k }, rnd), py = Float32Array.from({ length: k * k }, rnd), r = Float32Array.from({ length: k * k }, () => .7 + .75 * rnd());
    return (u: number, v: number) => {
      const x = u * k, y = v * k, xi = Math.floor(x), yi = Math.floor(y); let f1 = 9, f2 = 9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const q = (((yi + j) % k + k) % k) * k + ((xi + i) % k + k) % k;
        const dx = xi + i + px[q] - x, dy = yi + j + py[q] - y, d = Math.sqrt(dx * dx + dy * dy) / r[q];
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d; }
      return .45 * Math.min(1, f1) + .55 * (1 - Math.min(1, (f2 - f1) * 1.5)); };
  };
  const w1 = valueNoise(5), w2 = valueNoise(5), w3 = valueNoise(13), w4 = valueNoise(13), soft = valueNoise(4), soft2 = valueNoise(9);
  const big = cells(8), mid = cells(17), fine = cells(34), froth = cells(60);
  const R = new Float32Array(n * n), G = new Float32Array(n * n), Bl = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u0 = i / n, v0 = j / n, q = j * n + i;
    // the cells are pulled about, so they are never round or in rows
    const u = u0 + (w1(u0, v0) - .5) * .11 + (w3(u0, v0) - .5) * .035, v = v0 + (w2(u0, v0) - .5) * .11 + (w4(u0, v0) - .5) * .035;
    const f = fine(u, v);
    R[q] = big(u, v) * .56 + mid(u, v) * .32 + f * .12;
    G[q] = froth(u, v) * .6 + f * .4;
    Bl[q] = soft(u0, v0) * .65 + soft2(u0, v0) * .35;
  }
  const out = new Uint8Array(n * n * 4).fill(255);
  [R, G, Bl].forEach((f, c) => { // spread each evenly over 0..255
    let lo = 1e9, hi = -1e9; for (const x of f) { if (x < lo) lo = x; if (x > hi) hi = x; }
    const H = new Uint32Array(4096), bin = (x: number) => Math.min(4095, Math.floor((x - lo) / (hi - lo) * 4096));
    for (const x of f) H[bin(x)]++;
    let sum = 0; for (let k = 0; k < 4096; k++) { sum += H[k]; H[k] = sum; }
    for (let q = 0; q < f.length; q++) out[q * 4 + c] = Math.round(H[bin(f[q])] / f.length * 255);
  });
  return out;
}
