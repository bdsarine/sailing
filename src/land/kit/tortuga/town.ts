// @ts-nocheck
// The Tortuga kit as towns/index.ts hands a kit out.
import { kitData } from '../towns/data';
import { PIECES } from './catalogue';
export { PIECES } from './catalogue';
export const data = (M, opt = {}) => kitData(PIECES, M, opt);
export { islandMaterials as materials } from '../towns/materials';
export { sample } from './sample';
export const TITLE = 'Basse-Terre on Tortuga, about 1665 to 1676';
export const BASIS = { here: 'Recorded on Tortuga', near: 'Recorded in the French islands of the time', guess: 'A guess' };
