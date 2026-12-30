// @ts-nocheck
// Every piece of the Tortuga kit: how to draw it, the ground it takes, what it counts as in a raid (terrain.ts kinds) and what it rests on.
//   basis 'here'   something of the kind is recorded at Basse-Terre on Tortuga in those years, in a picture or in writing. What is not known of it is in the note
//         'near'   recorded of the French islands or of Saint-Domingue in the same years, not of Tortuga by name
//         'guess'  likely, not recorded
// note: one or two lines for whoever looks at it (land/gallery.ts). The sources are in docs/towns/TORTUGA.md, by the same names.
import * as H from './houses';
import * as L from './landmarks';
import * as Q from './waterfront';
import * as S from './props';
import * as R from '../towns/rustic';
import * as F from '../towns/flora';
import { casks, goods } from '../english/props';

const P = (draw, title, group, w, d, h, kind, basis, note, preset = {}, o = {}) => ({ draw, title, group, w, d, h, kind, basis, note, preset, ...o }), T = { through: true };
export const PIECES = {
  // houses
  settler: P(H.settler, "Settler's case, reed walls", 'house', 6.4, 3.9, 4.8, 'hut', 'near', "Built to Oexmelin's account of settlers' houses: forked posts 15 or 16 feet high, side posts of 6 or 7, palm leaf, walls of reed. Palm leaf roofs are recorded on Tortuga itself. The length is a guess.", { wall: 'reed' }),
  gableCase: P(H.settler, "Settler's case, gable to the water", 'house', 3.9, 6.6, 4.8, 'hut', 'here', 'Small gabled houses of this kind stand in a row on the beach in the drawing of 1667. How they were built is taken from Oexmelin.', { wall: 'reed', ridge: 't' }),
  plankCase: P(H.settler, 'Long case of split palm', 'house', 9.2, 3.9, 4.8, 'hut', 'near', "Oexmelin's frame made longer, with walls of split palm trunks and board shutters. The length is a guess.", { wall: 'plank', win: 2 }),
  joined: P(H.joined, 'Two cases joined', 'house', 9.4, 3.9, 4.8, 'hut', 'here', 'The picture of 1654 shows two or three pairs of joined houses. That one is older than the other is a guess.', {}),
  longHouse: P(H.longHouse, 'Long house by the water', 'house', 13.6, 4.8, 5.4, 'house', 'here', 'Longer, pale houses with rows of openings stand near the water in the picture of 1654. The row drawn in 1667 is of small houses only. Daub for the pale walls is a guess.', {}),
  boardHouse: P(H.boardHouse, 'Small house of boards', 'house', 5.2, 5.2, 5.3, 'house', 'near', 'A house of boards 16 feet square, with a door and two shutters, is recorded at Macouba, Martinique, in 1694. Wooden shingles are recorded there by 1659.', {}),
  plankHouse: P(H.plankHouse, "Merchant's house of boards", 'house', 10.4, 5.2, 5.8, 'house', 'near', "The size, the fitted boards, three stone steps, solid shutters and the loft are those of Father Labat's house in Martinique, 1694. No glass: Labat says the French islands had none.", { raise: .5 }),
  governor: P(H.governor, "Governor d'Ogeron's lodging", 'house', 12, 6, 6.1, 'governor', 'guess', 'Bertrand d\'Ogeron governed until 1675. His house is not described. It is the merchant\'s house made larger, with the only tiled roof in the town.', { raise: .55 }),
  wineShop: P(H.wineShop, 'Wine shop', 'house', 9, 5, 5, 'hut', 'here', "Basse-Terre was 'only a few store-houses and wine shops', says a later book that follows Oexmelin. The open front, the counter and the green bush for a sign are a guess.", { open: true }),
  slaveHut: P(H.slaveHut, 'Hut of enslaved people', 'house', 2, 3.2, 3.4, 'hut', 'near', 'The count of 1681 lists 58 enslaved men, 22 enslaved women and 9 of their children among 374 people on Tortuga. Du Tertre describes the huts such people were given in the French islands: nine or ten feet by six, one low door, no window, thatch almost to the ground.', { wall: 'log' }),
  // yards
  kitchen: P(H.kitchen, 'Kitchen', 'yard', 3, 2.6, 3.4, 'row', 'near', "'Always apart from the house', says Du Tertre. Its open sides are a guess."),
  cassava: P(H.cassava, 'Cassava shed', 'yard', 4, 3, 3.4, 'row', 'near', 'Grater, press, iron plate and cakes drying on the roof are how Exquemelin tells it. The shed itself is a guess.'),
  smokehouse: P(H.smokehouse, 'Boucan smokehouse', 'yard', 4, 3, 3.7, 'row', 'near', 'Closed with palm mats, a low door, no window and no chimney: the hunters of Saint-Domingue smoked meat in such huts.'),
  hideStore: P(H.hideStore, 'Hide store', 'yard', 2.6, 3, 3.2, 'row', 'near', "Exquemelin's hunters built 'a little house to store their hides'. Its size and open gable are a guess.", { through: true }),
  ajoupa: P(R.leanTo, 'Ajoupa', 'yard', 2.8, 2.5, 2.3, 'row', 'near', 'The word is recorded in the French islands. One slope of leaf on two forks is a guess.'),
  tent: P(R.tent, "Hunter's tent", 'yard', 2, 2.6, 2, 'row', 'near', 'Thin cloth that rolled up to a bundle at the waist, for the mosquitoes. The size is a guess.', { h2: 1.55 }),
  // landmarks
  storehouse: P(L.storehouse, "The Company's storehouse", 'landmark', 16, 8, 7.7, 'warehouse', 'here', "D'Ogeron's magazines and storehouses are recorded. A heavy frame, boards, shingles and wide doors are a guess."),
  tobaccoHouse: P(L.tobaccoHouse, 'Tobacco house', 'landmark', 17, 11, 8.9, 'warehouse', 'near', 'Fifty or sixty feet by thirty or forty, the leaf hung on poles from floor to ridge: so Exquemelin describes them on Saint-Domingue. Tobacco was what Tortuga lived by.'),
  chapel: P(L.chapel, 'Chapel', 'landmark', 4.5, 8.4, 5.6, 'church', 'guess', 'A chapel is recorded before the Spaniards wrecked the town in the 1650s: burnt under Levasseur, worship allowed again in 1652. None is recorded for 1665 to 1676. The size is that of one at Le François, Martinique, 1694; the walls and the bell on a post are a guess.'),
  guardhouse: P(L.guardhouse, 'Guardhouse', 'landmark', 5, 4, 4.5, 'house', 'near', 'Guardhouses are recorded in Martinique in the 1660s. Walls of stakes and the musket rack are a guess.'),
  pavilion: P(L.pavilion, 'The little pavilion', 'landmark', 5.4, 5.4, 7.6, 'house', 'here', 'A small open building with a pointed roof on a round base stands west of the fort of 1654, which is the ruin here. What it was for is not known. That it still stood in 1665 to 1676 is a guess.', { open: true, raise: .1 }),
  // forts
  fort: P(L.fort, "Blondel's fort, 1667", 'fort', 62, 38, 3, 'fort', 'here', 'After the drawing of 1667, which may show the design: the fort was finished in 1668 or 1674. A round domed tower with a gallery under its dome at one corner of a long court, a straight wall to the sea, two half-bastions behind, a palisade round the foot. Nine metres for the tower and fifty for the court are estimates. The small guns in the tower and all that stands inside are guesses.'),
  battery: P(L.battery, 'The eight-gun battery', 'fort', 38, 8.6, 2.4, 'fort', 'here', 'Open behind, eight guns between merlons, and joined to the fort by two palisades: so it stands in the drawing of 1667. Its measures are a guess.', { guns: 8 }),
  shoreWork: P(L.shoreWork, 'The three-cornered shore work', 'fort', 23, 17, 2.4, 'fort', 'here', 'Five merlons and four gun openings to the sea, two plain walls meeting in a point behind: the drawing of 1667, east of the houses. The measures and the hut inside are a guess.'),
  palisade: P(L.palisade, 'Palisade', 'fort', 8, .5, 2.3, 'fort', 'here', 'Two of them join the battery to the fort in the drawing of 1667. Their height is a guess.', {}, T),
  ruin: P(L.ruin, "Ruin of Levasseur's fort", 'fort', 13, 13, 8, 'fort', 'here', "Picture and writers disagree. The writers tell of a rock 11 m across and 7 to 9 m high, his 'dove-cote', with steps cut half way up and a ladder above. The picture of 1654 shows a square fort with four bastions. So the rock stands here inside the low traces of a square of walls. What was left, its place so near the town, the size of the square and the ladder are guesses."),
  // the beach
  bark: P(Q.bark, "Trader's bark", 'quay', 3.4, 12, 2, 'row', 'here', 'Small ships and boats lie close in off the beach in the picture of 1654. Her rig is a guess. French traders were to fly blue with a white cross from 1661.', {}, { afloat: true }),
  chaloupe: P(Q.chaloupe, "Ship's boat", 'prop', 1.9, 6.8, .7, 'row', 'here', 'Boats lie at the beach in the picture of 1654. This is an ordinary one of the time.', {}, { afloat: true }),
  canoe: P(Q.canoe, 'Dugout canoe', 'prop', 1.2, 8.2, .6, 'row', 'near', 'The buccaneers went out in canoes with six paddles held in loops of manatee hide.', {}, { afloat: true }),
  rollers: P(Q.rollers, 'Rollers for boats', 'prop', 3.2, 7, .2, 'row', 'guess', 'No wharf is drawn or described, so boats came up on the sand. Logs under the keel are the usual way.', {}, T),
  nets: P(Q.nets, 'Nets drying', 'prop', 6.6, .5, 1.8, 'row', 'guess', 'Fishing is likely, and is not described in what we read.'),
  rack: P(R.rack, 'Drying rack', 'prop', 2.8, 1.2, 1.6, 'row', 'guess', 'Strips of fish or turtle hung to dry. Likely by any beach, not described.'),
  brook: P(Q.brook, 'The stream', 'prop', 3, 10, .2, 'row', 'here', 'A stream comes down at the west end of the beach in the drawing of 1667.', {}, { through: true, afloat: true }),
  // things
  cross: P(L.cross, 'The tall cross', 'prop', 3.2, 3.2, 7.6, 'row', 'here', 'A tall wooden cross on a mound in the middle of the houses, in the picture of 1654. The French kept or renewed it here: a guess.'),
  boucan: P(R.boucan, 'The boucan', 'prop', 2.2, 1.6, 1.2, 'row', 'near', 'Four stakes four feet high and a frame of five feet by three: the grill that gave the buccaneers their name.'),
  hide: P(S.pegged, 'Ox hide pegged out', 'prop', 2, 2.6, .2, 'row', 'near', 'Fourteen wooden pegs, flesh side up. One is drawn on a French chart of 1685.', {}, T),
  hides: P(R.hides, 'Dry hides', 'prop', 1.8, 1.3, .7, 'row', 'near', 'Hides were what the hunters sold.'),
  tobacco: P(S.tobacco, 'Tobacco in a new clearing', 'prop', 9, 6, .9, 'row', 'here', 'Tobacco was the crop of Tortuga. Planted between the stumps, as new ground was.', {}, T),
  seedbed: P(S.seedbed, 'Seedbed for tobacco', 'prop', 3.6, 3.6, .9, 'row', 'near', 'Exquemelin: twelve feet square, shaded with palm leaf.'),
  spinner: P(S.spinner, "Tobacco spinner's place", 'prop', 3, 2.8, 1.1, 'row', 'near', 'The leaf was twisted to a rope and wound in rolls by men who took a tenth for it. The winding frame is a guess.'),
  rolls: P(S.rolls, 'Rolls of tobacco', 'prop', 2.2, 1.4, 1.2, 'row', 'near', 'The form in which it was shipped.'),
  casks: P(casks, 'Casks', 'prop', 2.4, 1.6, 1, 'row', 'guess', "Wine and brandy came in casks to any port. We found none described here. Drawn as the English town's.", { kind: 'barrels', n: 5 }),
  goods: P(goods, 'Chests and bales', 'prop', 2, .8, .8, 'row', 'guess', "As landed from any ship. Drawn as the English town's."),
  dyewood: P(S.dyewood, 'Dyewood', 'prop', 2, 1.7, .8, 'row', 'guess', 'Likely cargo from these coasts. We found no record of it at Tortuga.'),
  manioc: P(S.field, 'Manioc', 'prop', 6, 4.5, .9, 'row', 'here', 'Manioc and potatoes are named among the plants of the island.', { crop: 'manioc' }, T),
  kettle: P(R.kettle, 'Pot over a fire', 'prop', 1.6, 1.6, 1.5, 'row', 'near', 'Meat and potatoes were boiled out of doors.'),
  hammock: P(R.hammock, 'Hammock', 'prop', 3.8, 1, 1.9, 'row', 'near', 'Slung in and outside the houses of Martinique in 1644.', {}, T),
  washing: P(R.washing, 'Washing', 'prop', 4, .4, 2, 'row', 'guess', 'There were 33 women and 72 children on the island in 1681, and linen to wash.', {}, T),
  woodpile: P(R.woodpile, 'Firewood', 'prop', 2.6, 1.2, .6, 'row', 'guess', 'Every hearth burned wood.'),
  fence: P(S.wattleFence, 'Wattle fence', 'prop', 6, .2, 1.1, 'row', 'near', 'Fences of living stakes are recorded in the French islands about 1660. The woven withes are a guess.', {}, T),
  felled: P(S.felled, 'Felled trees', 'prop', 6.4, 3, 1, 'row', 'here', 'The island was covered in great trees; planters felled them, and left the stumps.', {}, T),
  outcrop: P(S.outcrop, 'Limestone', 'prop', 4, 4, 1.4, 'row', 'here', 'Very rocky, the great trees rooted on the bare stone: so Exquemelin saw the island.', {}, T),
  palmetto: P(F.palmetto, 'Latanier', 'prop', 1.6, 1.6, 4, 'row', 'here', 'The fan palm that roofs were made of, named among the trees of the island. No coconut palm is named in what we read.', {}, T),
  banana: P(F.banana, 'Banana', 'prop', 1.6, 1.6, 3, 'row', 'near', 'Brought to Santo Domingo, on the main island, in 1516.', {}, T),
  scraps: P(S.scraps, 'Bones and shells', 'prop', 2, 1.6, .2, 'row', 'guess', 'What a kitchen throws out.', {}, T),
  pig: P(R.pig, 'Pig', 'prop', 1.2, .6, .7, 'row', 'near', 'Wild pigs were hunted, and tame ones kept.', {}, T),
  hens: P(R.hens, 'Hens', 'prop', 2, 2, .4, 'row', 'guess', 'As in any settlement.', {}, T),
};
export const NAMES = Object.keys(PIECES);
