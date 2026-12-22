// The little vector arithmetic the crew's tools need (arrays; column-major matrices; quaternions x y z w).
export const vec3 = {
  create: () => [0, 0, 0], clone: a => [a[0], a[1], a[2]], fromValues: (x, y, z) => [x, y, z],
  sub: (o, a, b) => { const r = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; o[0] = r[0]; o[1] = r[1]; o[2] = r[2]; return o; },
  add: (o, a, b) => { const r = [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; o[0] = r[0]; o[1] = r[1]; o[2] = r[2]; return o; },
  scale: (o, a, k) => { o[0] = a[0] * k; o[1] = a[1] * k; o[2] = a[2] * k; return o; },
  scaleAndAdd: (o, a, b, k) => { const r = [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; o[0] = r[0]; o[1] = r[1]; o[2] = r[2]; return o; },
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], length: a => Math.hypot(a[0], a[1], a[2]), distance: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  normalize: (o, a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return vec3.scale(o, a, 1 / l); },
  cross: (o, a, b) => { const r = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; o[0] = r[0]; o[1] = r[1]; o[2] = r[2]; return o; },
  transformQuat: (o, a, q) => { const u = [q[0], q[1], q[2]], c = vec3.cross([], u, a), d = vec3.cross([], u, c), w = 2 * q[3], r = [a[0] + c[0] * w + d[0] * 2, a[1] + c[1] * w + d[1] * 2, a[2] + c[2] * w + d[2] * 2]; o[0] = r[0]; o[1] = r[1]; o[2] = r[2]; return o; },
  transformMat4: (o, a, m) => { const r = [0, 1, 2].map(i => m[i] * a[0] + m[4 + i] * a[1] + m[8 + i] * a[2] + m[12 + i]); o[0] = r[0]; o[1] = r[1]; o[2] = r[2]; return o; },
};
const setq = (o, r) => { o[0] = r[0]; o[1] = r[1]; o[2] = r[2]; o[3] = r[3]; return o; };
export const quat = {
  create: () => [0, 0, 0, 1], clone: q => [q[0], q[1], q[2], q[3]],
  multiply: (o, a, b) => setq(o, [a[0] * b[3] + a[3] * b[0] + a[1] * b[2] - a[2] * b[1], a[1] * b[3] + a[3] * b[1] + a[2] * b[0] - a[0] * b[2], a[2] * b[3] + a[3] * b[2] + a[0] * b[1] - a[1] * b[0], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]),
  invert: (o, q) => setq(o, [-q[0], -q[1], -q[2], q[3]]), dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], scale: (o, q, k) => setq(o, [q[0] * k, q[1] * k, q[2] * k, q[3] * k]),
  normalize: (o, q) => quat.scale(o, q, 1 / (Math.hypot(q[0], q[1], q[2], q[3]) || 1)),
  setAxisAngle: (o, ax, a) => { const s = Math.sin(a / 2); return setq(o, [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a / 2)]); },
  rotateX: (o, q, a) => quat.multiply(o, q, [Math.sin(a / 2), 0, 0, Math.cos(a / 2)]), rotateY: (o, q, a) => quat.multiply(o, q, [0, Math.sin(a / 2), 0, Math.cos(a / 2)]), rotateZ: (o, q, a) => quat.multiply(o, q, [0, 0, Math.sin(a / 2), Math.cos(a / 2)]),
  /** From a turning matrix, columns first. */
  fromMat3: (o, m) => { const t = m[0] + m[4] + m[8]; if (t > 0) { const s = Math.sqrt(t + 1) * 2; return setq(o, [(m[5] - m[7]) / s, (m[6] - m[2]) / s, (m[1] - m[3]) / s, s / 4]); }
    let i = 0; if (m[4] > m[0]) i = 1; if (m[8] > m[i * 4]) i = 2; const j = (i + 1) % 3, k = (i + 2) % 3, s = Math.sqrt(1 + m[i * 4] - m[j * 4] - m[k * 4]) * 2, r = []; r[i] = s / 4; r[3] = (m[j * 3 + k] - m[k * 3 + j]) / s; r[j] = (m[j * 3 + i] + m[i * 3 + j]) / s; r[k] = (m[k * 3 + i] + m[i * 3 + k]) / s; return setq(o, r); },
};
export const mat4 = {
  invert: (_, m) => { const [a, b, c, d, e, f, g, h, i] = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]], A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C, r = [A, c * h - b * i, b * f - c * e, 0, B, a * i - c * g, c * d - a * f, 0, C, b * g - a * h, a * e - b * d, 0, 0, 0, 0, 1].map(x => x / det); r[15] = 1;
    const t = vec3.transformMat4([], [m[12], m[13], m[14]], r); r[12] = -t[0]; r[13] = -t[1]; r[14] = -t[2]; return r; },
};
