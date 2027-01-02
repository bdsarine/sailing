// @ts-nocheck
// A shader's sums are written once, in GLSL's words and with nothing in them that WGSL lacks (no ternaries, no ints, every branch in braces): this turns the words.
const T = { float: 'f32', vec2: 'vec2f', vec3: 'vec3f', vec4: 'vec4f' };
export const wgsl = s => s.replace(/\b(float|vec[234]) (\w+)\(([^)]*)\)\{/g, (_, t, n, a) => { const q = a.split(',').filter(x => x.trim()).map(x => x.trim().split(' ')); return `fn ${n}(${q.map(([ty, nm]) => nm + '_: ' + T[ty]).join(',')})->${T[t]}{${q.map(([, nm]) => `var ${nm}=${nm}_;`).join('')}`; })
  .replace(/\b(float|vec[234]) (\w+)=/g, (_, t, n) => `var ${n}: ${T[t]}=`).replace(/\b(vec[234])\(/g, '$1f(');
