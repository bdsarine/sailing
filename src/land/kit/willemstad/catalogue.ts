// @ts-nocheck
// Every piece of the Willemstad kit: how to draw it, the ground it takes, what it counts as in a raid (terrain.ts kinds) and what it rests on.
//   basis 'here'   recorded at Willemstad in or close to 1700 to 1715, by a plan, a dated house or a writer
//         'later'  recorded at Willemstad, but only in a plan or register some decades later; or recorded in another Dutch or neighbouring port of these years
//         'guess'  likely, not recorded
// note: one or two lines for whoever looks at it (land/gallery.ts). The sources are in docs/towns/WILLEMSTAD.md, by the same names.
import * as H from './houses';
import * as L from './landmarks';
import * as Q from './waterfront';
import * as S from './props';
import { scales, anchor, boat } from '../english/props';

const P = (draw, title, group, w, d, h, kind, basis, note, preset = {}) => ({ draw, title, group, w, d, h, kind, basis, note, preset });
const thru = q => ({ ...q, through: true }), afloat = q => ({ ...q, afloat: true, through: true });
export const PIECES = {
  // houses
  penha: P(H.penha, 'The Penha house, 1708', 'house', 9, 14, 9.3, 'house', 'here', 'Three storeys and a scrolled gable dated 1708. The galleries it has today came later and are left out; its size and windows are guesses.'),
  keuken: P(H.keuken, 'House in the Keukenstraat, 1693', 'house', 6.6, 11.5, 6.15, 'house', 'here', 'Still standing and dated 1693: two roofs at right angles, a spout gable with its year under a small pediment, a wide shuttered opening. Its size is a guess.'),
  heeren: P(H.heeren, 'Twin houses in the Heerenstraat, 1706', 'house', 12, 12, 6.15, 'house', 'here', 'Two equal gables, one with the year 1706, the other with the same year in the Hebrew count, 5466. We do not know its lettering, so figures are shown.'),
  kuiper: P(H.kuiper, 'House in the Kuiperstraat', 'house', 6, 12, 6.15, 'house', 'here', 'Late 1600s or early 1700s: two storeys, two windows wide, lime plaster and a spout gable. Its gallery is of 1728 and left out.'),
  tuit: P(H.dutch, 'Town house, two storeys', 'house', 5.4, 12, 6.15, 'house', 'here', 'Lime over coral rubble, steep pantiles, a shop below and the dwelling above are recorded. That the common house looked like the few dated ones above, with their plain spout gable, is inferred. Sizes and windows are guesses.', { storeys: 2 }),
  tall: P(H.dutch, 'Town house, three storeys', 'house', 5.8, 13, 8.65, 'house', 'here', 'Houses of two and three storeys are recorded in the early 1700s. That the tall ones had the same spout gable is inferred. The leaded lights are taken from Dutch New York; none is recorded here.', { storeys: 3 }),
  shop: P(H.dutch, 'House with a shop', 'house', 5.8, 12, 6.15, 'house', 'here', 'Ground floors were shops and stores. How they opened is a guess: a board let down for a counter, a piece of sail for shade.', { storeys: 2, use: 'shop', awning: true }),
  brickHouse: P(H.dutch, 'House of small brick', 'house', 5.4, 11.5, 6.15, 'house', 'later', 'Bare yellow or red brick as in Dutch New York in 1697. Brick came here too, but nearly every wall was limed, so one house in eight at most.', { storeys: 2, brick: 'yellow' }),
  stepHouse: P(H.dutch, 'House with a stepped gable', 'house', 5.6, 11.5, 6.15, 'house', 'guess', 'Common in Holland a little earlier; none survives here. Use one, or none.', { storeys: 2, gable: 'step' }),
  eaveHouse: P(H.dutch, 'House with its eaves to the street', 'house', 6.6, 9, 6.15, 'house', 'guess', 'A roof that runs along the street, with its eaves in front. The dated houses we know turn a gable to the street, and one has a second roof across behind it. The small wooden balcony some have is a guess too.', { storeys: 2, ridge: 's' }),
  lowHouse: P(H.dutch, 'Low house in the back lanes', 'house', 5.2, 8.5, 2.8, 'house', 'guess', 'One floor and a loft, for the lanes near the wall. One-storey houses are recorded across the harbour from 1707.', { storeys: 1, gable: 'plain' }),
  packhouse: P(H.dutch, "Merchant's warehouse", 'house', 7.2, 14, 8.65, 'warehouse', 'here', 'Warehouses are recorded here from the 1650s. The loft doors under a beam are as in Dutch New York, 1697.', { storeys: 3, use: 'store', gable: 'flat' }),
  // yards
  kitchen: P(H.kitchen, 'Back kitchen', 'yard', 3.6, 3, 2.6, 'row', 'guess', 'Cooking was kept out of the house in most island towns. A low lean-to with the only chimney of the lot.'),
  yardWall: thru(P(H.yardWall, 'Yard wall of coral stone', 'yard', 6, .34, 1.9, 'row', 'guess', 'Coral rubble, limed once. The height is a guess.')),
  looseWall: thru(P(H.looseWall, 'Loose stone wall', 'yard', 8, .8, .9, 'row', 'here', 'Walls of loose stone 3 and 6 feet high, with stones set on end, stood outside the gate on the plan of 1705.')),
  cistern: P(H.cistern, 'Cistern', 'yard', 3.6, 2.2, 1.3, 'row', 'here', 'The wells were brackish, so rain was led from the roofs to cisterns. The low vault is a guess.'),
  quarters: P(H.quarters, "The Company's slave quarters", 'yard', 12, 4, 2.3, 'row', 'later', 'A row of single rooms where the Company kept enslaved people who worked for it. Its work yard had such houses in 1754; in 1717 the count for the town was 135 people held as slaves. Its look is a guess.'),
  workshop: P(H.workshop, 'Smith or cooper', 'yard', 8, 5.2, 2.7, 'row', 'later', "The Company's yard had a smithy, coopers and carpenters in 1754. An open shed with a forge is a guess."),
  // landmarks
  governor: P(L.governor, "The governor's house and the fort's gate", 'landmark', 22, 10, 6.9, 'governor', 'here', 'It stood in the middle of the fort on the harbour side, with the gate under it. Two long roofs with dormers are a guess; the front seen today is of the 1870s.'),
  church: P(L.church, "The soldiers' church", 'landmark', 8, 14, 4.1, 'church', 'here', 'A wooden church stood in the fort from 1636. Its look is a guess; the stone church there now was finished in 1769.'),
  synagogue: P(L.synagogue, 'The synagogue of 1703', 'landmark', 15.5, 21, 6, 'house', 'here', 'Finished in 1703 on the site of the present one, which replaced it in 1730 to 1732. Its look is not known: a plain high room in a walled yard.'),
  weighHouse: P(L.weighHouse, 'The weigh-house', 'landmark', 7.6, 9.4, 4.4, 'customs', 'later', "The Company's scales, by the fort on the town's side. Named there in 1754; its look is a guess."),
  // forts and walls
  fort: P(L.fort, 'Fort Amsterdam', 'fort', 64, 72, 4.3, 'fort', 'here', 'Four bastions, a half-round battery to the sea, double ranges on both sides of the court, a square blockhouse: from the plan of 1707. Its east side was about 103 m long; it is drawn at about two thirds of that.'),
  seaBattery: P(L.seaBattery, 'The low sea battery', 'fort', 26, 9, 1.6, 'fort', 'here', 'The old Waterfort below the walls, shown with guns on the plan of 1707. The vaulted fort there now is of the 1820s.'),
  townWall: thru(P(L.townWall, "The town's wall", 'fort', 10, 2.5, 4.1, 'fort', 'here', 'Coral masonry 14 feet high on the plan of 1705, 8 feet thick as first built. The town was walled on three sides and open to the harbour.')),
  bastion: thru(P(L.bastion, 'Corner bastion', 'fort', 13, 11, 4.4, 'fort', 'here', 'A small one at each corner of the wall on the plan of 1707. Its guns are a guess.')),
  gate: thru(P(L.gate, 'The town gate', 'fort', 7, 3, 4.9, 'fort', 'here', 'The one gate, on the road east. The gate itself is on the plan of 1705, the guard house beside it only on that of 1754; the arch is a guess.')),
  // the waterfront
  coral: thru(P(Q.coral, 'Broken coral shore', 'quay', 9, 4, 1, 'row', 'here', "The town's edge on the plan of 1707 is broken rock, and in 1754 goods were still landed on an open beach. There was no quay.")),
  mooring: P(Q.mooring, 'Mooring post of masonry', 'quay', 1.6, 1.6, 1.8, 'row', 'later', 'Three round ones are drawn in the harbour in 1754. Those stood in the water; ours stand on the shore, a guess. William Dampier, here about 1681, wrote in his book of 1697 that ships had to send a hawser ashore as they came in.'),
  stage: P(Q.stage, 'Landing stage', 'quay', 2.2, 7, 0, 'row', 'guess', 'A few planks on piles. None is recorded.'),
  shears: P(Q.shears, 'Shear legs', 'quay', 3.2, 4, 5.4, 'row', 'guess', 'Three spars and a tackle for lifting goods. No crane is recorded.'),
  careened: afloat(P(Q.sloop, 'Sloop hove down for cleaning', 'quay', 6, 15, 3, 'row', 'here', "Dampier called this a very secure port for ships 'either to Careen or lie safe'. She is hauled over by her mast to posts on the shore.", { heel: -1.05 })),
  sloop: afloat(P(Q.sloop, 'Trading sloop', 'quay', 4.2, 17, 3, 'row', 'here', 'Sloops of the trade with the Spanish coast are in the reports of 1707 and 1708. Her rig and paint are ordinary for the time.', {})),
  boat: afloat(P(boat, "Ship's boat or canoe", 'quay', 1.6, 6.2, .6, 'row', 'guess', "As in any harbour. Drawn as in the English town.")),
  // props
  goods: P(S.goods, 'Goods landed', 'prop', 2.6, 1.4, 1, 'row', 'guess', 'Water, wine, cacao, bales: what lay on the shore is not recorded. Trade was with the Spanish coast; the harbour also served the slave trade, the main business of the Company here, whose large camp was at Zuurzak outside the town.'),
  casks: P(S.casks, 'Casks', 'prop', 2.4, 1.6, 1, 'row', 'guess', 'Drawn as in the English town: casks were alike everywhere.'),
  salt: P(S.salt, 'Salt heap', 'prop', 5, 4.4, 1.8, 'row', 'here', 'Salt is recorded in the trade of the colony for 1645 to 1664, some fifty years earlier. That it lay heaped on the shore is a guess.'),
  dyewood: P(S.dyewood, 'Dyewood', 'prop', 2, 2.1, .8, 'row', 'here', 'Dyewood is recorded in the trade of the colony for 1645 to 1664, some fifty years earlier. The stacks are a guess.'),
  hides: P(S.hideStack, 'Dry hides', 'prop', 1.7, 1.2, .8, 'row', 'guess', 'From the Spanish coast. Likely in these years, not found in what we read.'),
  tiles: P(S.tiles, 'Pantiles and small brick', 'prop', 2.9, 1.5, .8, 'row', 'here', 'Roof tiles and the small yellow brick came from Holland by ship.'),
  timber: P(S.timber, 'Planks and spars', 'prop', 5, 2.4, .6, 'row', 'later', "A timber stack is named in the Company's yard in 1754."),
  scales: P(scales, 'Beam scales', 'prop', 2.4, 1.4, 2.4, 'row', 'guess', 'For small weighing by the boats. Drawn as in the English town.'),
  anchor: P(anchor, 'Anchor and cable', 'prop', 2.6, 2.6, .4, 'row', 'guess', 'As in any harbour of the time.'),
  stall: P(S.stall, 'Market stand', 'prop', 2.9, 1.8, 2.4, 'row', 'guess', 'Fish, fruit and fowl under a piece of sail.'),
  net: thru(P(S.net, 'Net drying', 'prop', 5, 1.2, 1.7, 'row', 'guess', 'Fishermen dried their nets on poles.')),
  washing: thru(P(S.washing, 'Washing', 'prop', 4.4, .5, 2, 'row', 'guess', 'On a line in the trade wind.')),
  beasts: P(S.beasts, 'Goats, hens, a donkey', 'prop', 2.2, 2.2, 1, 'row', 'guess', 'Goats and donkeys do well on a dry island. Donkeys with water casks are recorded later in the 1700s.'),
  graves: thru(P(S.graves, 'The churchyard', 'prop', 13, 9, .6, 'row', 'here', 'It lay outside the gate on the plan of 1705. The stones are a guess.')),
  // plants
  cactus: thru(P(S.cactusClump, 'Tall cactus and agave', 'prop', 1.8, 1.8, 3.4, 'row', 'here', 'The point was cactus and scrub before the town. No palms and no lawns.')),
  cactusHedge: thru(P(S.cactusHedge, 'Cactus hedge', 'prop', 6, .5, 1.7, 'row', 'later', 'Hedges of cactus and thorn were common enough to be forbidden in the town in 1858.')),
  thorn: thru(P(S.thorn, 'Thorn tree', 'prop', 2.6, 1.6, 2.6, 'row', 'guess', 'Low trees of dry ground, bent to the west by the trade wind, as they grow there now. We found no source of 1700 for them.')),
  brush: thru(P(S.brush, 'Belt of thorn', 'prop', 4, 1.6, .9, 'row', 'here', 'The plan of 1705 has a thorn hedge 5 to 6 feet high between the loose walls outside the gate.')),
};
export const NAMES = Object.keys(PIECES);
