// @ts-nocheck
// An English town's vertex data: the pieces of catalogue.ts put together by towns/data.ts, which says what MAP must hold.
import { kitData } from '../towns/data';
import { PIECES } from './catalogue';

export const englishData = (M, opt = {}) => kitData(PIECES, M, opt);
