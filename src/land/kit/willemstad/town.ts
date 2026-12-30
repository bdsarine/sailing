// @ts-nocheck
// The Dutch kit as towns/index.ts hands a kit out.
import { kitData } from '../towns/data';
import { PIECES } from './catalogue';
export { PIECES };
export const data = (M, o) => kitData(PIECES, M, o);
export { dutchMaterials as materials } from '../towns/materials';
export { sample } from './sample';
export const TITLE = 'Willemstad on Curaçao, 1708 to 1715';
export const BASIS = { here: 'Recorded at Willemstad about 1700', later: 'Recorded there later, or in another Dutch port', guess: 'A guess' };
