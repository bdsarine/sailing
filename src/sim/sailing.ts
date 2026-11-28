// Sailing model: how fast a fore-and-aft rigged sloop sails at each angle to the wind (from the design doc's
// points-of-sail table), sail states, and compass helpers.
// @ts-nocheck
export const POLAR = [[0, 0], [50, 0], [56, .62], [67, .8], [90, .98], [110, 1], [135, .9], [160, .76], [180, .68]];
export const polar = a => { for (let i = 1; i < POLAR.length; i++) if (a <= POLAR[i][0]) { const [a0, v0] = POLAR[i - 1], [a1, v1] = POLAR[i]; return v0 + (v1 - v0) * (a - a0) / (a1 - a0); } return .68; };
export const SAILS = [{ name: 'Furled', f: 0 }, { name: 'Fighting sail', f: .6 }, { name: 'Full sail', f: 1 }];
export const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const ptName = a => a < 55 ? 'In irons' : a < 67 ? 'Close-hauled' : a < 90 ? 'Close reach' : a < 120 ? 'Beam reach' : a < 150 ? 'Broad reach' : 'Running';
export const COMPASS = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
