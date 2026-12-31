// @ts-nocheck
// The flags of the towns, drawn in cloth: cells of one colour each on a waving sheet, enough to tell them by from the raid camera.
import { mul, OAK, ROPE } from '../english/parts';

const WHITE = [.90, .88, .80], RED = [.62, .13, .10], BLUE = [.13, .20, .42], GOLD = [.82, .62, .20], BLACK = [.055, .05, .05], NBLUE = [.14, .20, .36];
const SKULL = ['..XXXXX..', '.XXXXXXX.', '.X..X..X.', '.X..X..X.', '.XXX.XXX.', '..XXXXX..', '..X.X.X..', '.........', 'X.......X', '.XXX.XXX.', '...XXX...', '.XXX.XXX.', 'X.......X'];
/** What colour a flag is at u (0 the staff .. 1 the fly), v (0 its foot .. 1 its head).
 *  french: the Company's of 1664, white with the arms of France; merchant: France's traders, blue with a white cross; dutch: red, white and blue;
 *  gwc: the same with the West India Company's mark on the white; black; skull: a death's head on black; red. */
const FLAG = {
  french: (u, v) => { const x = (u - .48) / .17, y = (v - .52) / .30, s = Math.abs(x) < 1 && y < 1 && y > -1 + .55 * x * x; if (!s) return WHITE; const l = [[-.45, .42], [.45, .42], [0, -.32]]; return l.some(([a, b]) => Math.abs(x - a) < .24 && Math.abs(y - b) < .30) ? GOLD : [.22, .30, .54]; },
  merchant: (u, v) => Math.abs(u - .5) < .085 || Math.abs(v - .5) < .125 ? WHITE : BLUE, dutch: (u, v) => v > .667 ? RED : v > .333 ? WHITE : NBLUE,
  gwc: (u, v) => { const x = (u - .48) / .14, y = (v - .5) / .13; if (Math.abs(y) < 1 && Math.abs(x) < 1) { const w = Math.abs(Math.abs(x) - .5 * (y + 1) * .5 - .28) < .16 || Math.abs(x) < .12 && y < .2; return w ? [.16, .16, .20] : WHITE; } return v > .667 ? RED : v > .333 ? WHITE : NBLUE; },
  black: () => BLACK, red: () => RED, skull: (u, v) => { const i = Math.floor((u - .27) / .46 * 9), j = Math.floor((.90 - v) / .80 * 13); return SKULL[j]?.[i] === 'X' ? WHITE : BLACK; } };
/** A flag flying from [s, y, t], its hoist's head; w by h metres, blowing toward s > 0 (dir -1: s < 0). */
export function flag(K, s, y, t, w, h, kind, dir = 1) { const fine = kind === 'skull' || kind === 'french' || kind === 'gwc', n = K.FAR ? 4 : fine ? 22 : 12, m = K.FAR ? 3 : kind === 'skull' ? 17 : fine ? 15 : kind === 'merchant' ? 8 : 6, C = FLAG[kind], at = (u, v) => { const k = u * w, z = Math.sin(u * 7.5 + v * .8) * .13 * w * u; return [s + dir * k * .965, y - h * (1 - v) - .10 * w * u * u + .03 * w * Math.sin(u * 7) * u, t + z]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const u0 = i / n, u1 = (i + 1) / n, v0 = j / m, v1 = (j + 1) / m, c = mul(C((i + .5) / n, (j + .5) / m), .84 + .22 * Math.cos(u0 * 7.5 + v0 * .8)); K.put('CL', [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], K.plain, c, [0, 0, -1]); } }
/** A flagstaff at [s, t], h high, its foot on y0, with a flag of the kind. */
export function staff(K, s, t, h, kind, { y0 = 0, w = 2.4, k = .62, dir = 1, col = mul(OAK, 1.2) } = {}) { K.bar([s, y0 + (y0 ? 0 : K.foot), t], [s, y0 + h, t], .085, col, 6); K.drum('WD', s, y0 + h, t, .13, .09, .14, 6, mul(col, .8)); K.line([s + .1, y0 + h - .05, t], [s + .16, y0 + 1, t], .02, .010, ROPE); if (kind) flag(K, s + dir * .1, y0 + h - .1, t, w, w * k, kind, dir); }
