// @ts-nocheck
// The Nassau kit as towns/index.ts hands a kit out.
import { kitData } from '../towns/data';
import { PIECES } from './catalogue';
export { PIECES };
export const data = (M, o) => kitData(PIECES, M, o);
export { islandMaterials as materials } from '../towns/materials';
export { sample } from './sample';
export const TITLE = 'Nassau, a pirate haven, 1706 to 1718';
export const BASIS = { nassau: 'Recorded at Nassau', named: 'Recorded by name or near by, its look ours', guess: 'A guess' };
