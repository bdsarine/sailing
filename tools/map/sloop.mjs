// The sloop as src/land/vessel.ts has her, less her model and guns: for the checks that run the raid's sim in Node
// (hulls.ts brings Babylon and the big ships' tables with it). The same lines as game/hulls.ts hullClass and SLOOP.
const Z0 = -8, L = 17.4, BEAM = 3.05, DROP = .72;
const C = { kind: 'sloop', Z0, Z1: Z0 + L, L, BEAM, sAt: z => ((z - Z0) / L) * 2 - 1,
  halfW: s => s > 0 ? BEAM * (1 - Math.pow(s, 2.1)) : BEAM * (1 - .3 * s * s), topY: s => 1.75 + .5 * s * s + .35 * Math.pow(Math.max(s, 0), 3) };
C.deckAt = z => C.topY(C.sAt(z)) - DROP;
export const RS = { kind: 'sloop', C, Z0, Z1: Z0 + L, L, BEAM, mid: .7, halfW: () => 2.6, guns: [], battery: [], range: { round: 480, grape: 170 }, reload: 24, speed: 3, turn: .12, draught: -2.2, tough: 1, masts: [3.6] };
