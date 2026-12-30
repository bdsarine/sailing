// @ts-nocheck
// Every piece of the English kit: how to draw it, the ground it takes, what it counts as in a raid (terrain.ts kinds) and what it rests on.
//   basis 'port'     something of the kind is recorded at Port Royal before 1692, and what it looked like is at least partly known
//         'english'  recorded there or in another English colony, but its look is taken from English buildings of the same years
//         'guess'    likely, not recorded
// note: one line for whoever looks at it (land/gallery.ts). The sources are in docs/towns/ENGLISH.md, by the same names.
import * as H from './houses';
import * as L from './landmarks';
import * as Q from './waterfront';
import * as S from './props';

const P = (draw, title, group, w, d, h, kind, basis, note, preset = {}) => ({ draw, title, group, w, d, h, kind, basis, note, preset });
export const PIECES = {
  // houses
  snead: P(H.snead, 'House of the 1684 contract', 'house', 11, 7.6, 6, 'house', 'port', 'Built to a surviving 1684 building contract: two brick storeys, shingles, roof windows, a balcony of 8 by 3 1/2 feet and a pent roof along the front. Where the balcony breaks the pent roof is our reading.'),
  honeyLane: P(H.honeyLane, "Peter Bartaboe's house, Honey Lane", 'house', 12.8, 6.4, 4.8, 'house', 'port', "From a surveyor's drawing of this very house: 42 feet long, square-paned windows, doors at both ends, a hipped roof. Its boarded walls are a guess."),
  row3: P(H.row3, 'Row of three, Lime Street', 'house', 16.2, 14.3, 5.8, 'house', 'port', 'The plan of a dug-up building: 53 by 47 feet of brick, three dwellings side by side, two rooms deep. The double roof is a guess.'),
  brickHouse: P(H.town, 'Brick town house', 'house', 5, 8.2, 5.8, 'house', 'port', 'The common brick house in a row, two storeys and a garret, leaded windows, no chimney.', { stuff: 'brick', storeys: 2 }),
  brickShop: P(H.town, 'Brick house with a shop', 'house', 5.2, 8.2, 5.8, 'house', 'port', 'Trades filled the ground floors. The board that lets down for a counter is how English shops of the time opened.', { stuff: 'brick', storeys: 2, use: 'shop' }),
  gableHouse: P(H.town, 'Brick house, gable to the street', 'house', 5, 8.6, 5.8, 'house', 'english', 'Whether Port Royal gables faced the street is not known; in English towns many did.', { stuff: 'brick', storeys: 2, ridge: 't' }),
  wharfHouse: P(H.wharfHouse, "Merchant's house on the wharf side", 'house', 7, 9.6, 8.3, 'house', 'port', "'Four story high', brick and tile, wrote John Taylor in 1687: three storeys here and a loft in the roof."),
  curvedGable: P(H.curvedGable, 'House with a curved gable', 'house', 7.4, 9.6, 8.3, 'house', 'english', 'After an old house still standing in Bridgetown. None is recorded at Port Royal, so use it for Barbados first.'),
  tavern: P(H.pavedTavern, 'Tavern with a brick walk', 'house', 10.9, 6.6, 5.8, 'house', 'port', 'The size and a walk 10 feet wide come from a dug-up building; that the walk was brick needs checking. The Mermaid is a recorded tavern name, its picture a guess.'),
  lowShop: P(H.lowShop, 'Low brick shop', 'house', 8, 6.4, 3.1, 'house', 'port', 'One storey with thin brick walls, as in the dug-up Building 4.'),
  framed: P(H.framed, 'Timber house of two storeys', 'house', 11.6, 8.2, 5.1, 'house', 'port', 'The plan of Building 3: a timber frame of 38 by 27 feet on sills. Its boarding is a guess.'),
  boardHouse: P(H.town, 'Boarded house', 'house', 5, 7.4, 5.1, 'house', 'port', "'As many more built with Timber' as with brick. Boards outside are the usual English way, not a find.", { stuff: 'board', storeys: 2 }),
  boardShop: P(H.town, 'Boarded house with a shop', 'house', 5.2, 7.2, 5.1, 'house', 'port', 'As the boarded house, with a shop board.', { stuff: 'board', storeys: 2, use: 'shop' }),
  cottage: P(H.town, 'Boarded cottage', 'house', 5.6, 5.6, 2.7, 'house', 'port', 'One floor and a loft, for the poorer end of town.', { stuff: 'board', storeys: 1, pitch: 1 }),
  clapboard: P(H.clapboard, 'Clapboard house on posts', 'house', 9.1, 5.5, 2.5, 'house', 'english', "The 'Virginia house' of 30 by 18 feet, for young settlements such as Nassau.", {}),
  palmettoHut: P(H.palmettoHut, 'Palmetto hut, Nassau', 'house', 4.6, 3.4, 2, 'hut', 'english', 'Built as Nassau huts were described in 1718: six forked poles, small sticks, palmetto leaf over all.'),
  logwoodHut: P(H.logwoodHut, "Logwood cutters' hut", 'house', 4.8, 3.4, 2.3, 'hut', 'guess', 'For the Bay of Honduras. The raised floor is from memory of old accounts I could not reopen.', { open: true }),
  // yards
  cookroom: P(H.cookroom, 'Cookroom', 'yard', 3.6, 3, 2.3, 'row', 'port', "Taylor: chimneys 'only in their cook rooms, which stand at some distance from their houses'."),
  privy: P(H.privy, 'Privy', 'yard', 1.2, 1.4, 2, 'row', 'port', 'A small wooden hut over a pit 3 by 4 feet.'),
  fence: P(H.fence, 'Yard fence', 'yard', 6, .2, 1.7, 'row', 'port', 'Yards were walled or fenced with boards.'),
  yardWall: P(H.yardWall, 'Yard wall and gate', 'yard', 5, .3, 2, 'row', 'port', 'Brick, with a boarded gate.', { gate: true }),
  cistern: P(H.cistern, 'Shared cistern', 'yard', 2.1, 2.1, .9, 'row', 'port', 'Neighbours shared brick-lined cisterns, because the wells were salt.'),
  shade: P(H.shade, 'Yard shade', 'yard', 4, 2.4, 2.2, 'row', 'port', 'Deeds of the 1660s and 1670s name shades behind the houses.'),
  // landmarks
  church: P(L.church, "St Paul's church", 'landmark', 11, 26, 7.5, 'church', 'english', "Finished 1682, 'built High with batlements of stone', with a tower. Size and brick walls follow St Luke's in Virginia; the windows are a guess."),
  exchange: P(L.exchange, 'Exchange and market house', 'landmark', 15.2, 7.4, 7, 'customs', 'english', "The Exchange is recorded, not described. This is an English market house of 1682, after Amersham's."),
  kingsHouse: P(L.kingsHouse, "The King's House", 'landmark', 18, 8.4, 5.6, 'governor', 'english', "'An old Timber work house', wrote Taylor. Seven windows wide and a hipped roof are guesses."),
  gaol: P(L.gaol, 'Gaol', 'landmark', 10.5, 7, 5.1, 'warehouse', 'english', 'Bridewell was of brick. Its plan is a guess.'),
  meetingHouse: P(L.meetingHouse, 'Quaker meeting house', 'landmark', 10, 7.6, 4.3, 'house', 'english', 'Recorded, not described; plain, as the first English meeting houses are.'),
  warehouse: P(L.warehouse, "King's warehouse", 'landmark', 18, 9, 6, 'warehouse', 'port', 'Brick stores lined Thames Street. Loading doors and beams are a guess.'),
  fort: P(L.fort, 'Fort Charles, about 1687', 'fort', 48, 48, 3.3, 'fort', 'port', "'A low strong-built fort', eight-sided, 38 guns and a mortar, a small house for the captain. Its size, height and gun openings are guesses."),
  battery: P(L.battery, "Morgan's Line", 'fort', 24, 7.2, 3.1, 'fort', 'port', 'A straight battery of cut stone, 12 to 16 guns, 1678 to 1680. Shown in lengths.'),
  breastwork: P(Q.breastwork, 'Breastwork of boards and sand', 'fort', 8, 1.8, 1.4, 'fort', 'port', "The first gun platforms were 'banks of board and sand'."),
  palisade: P(Q.palisade, 'Palisade', 'fort', 8, .4, 2.5, 'fort', 'port', 'Timber closed the landward end of the town in 1660.'),
  // the waterfront
  wharf: P(Q.wharf, 'Timber wharf', 'quay', 12, 3.6, 0, 'row', 'port', 'Owners filled the shoals with rock behind their wharves. How the face was built follows Thames wharves.'),
  stairs: P(Q.stairs, 'Boat stairs', 'quay', 2.6, 3.2, 0, 'row', 'guess', 'None is recorded.'),
  pileQuay: P(Q.pileQuay, 'Pile quay, Chocolata Hole', 'quay', 12, 3.6, 0, 'row', 'port', 'Close-set round piles, as found there.'),
  wherryBridge: P(Q.wherryBridge, 'The wherry bridge', 'quay', 3.2, 16, 0, 'row', 'port', 'Named by Taylor, by the fish market. A plain landing stage on piles is a guess.'),
  careening: P(Q.careening, 'Careening wharf', 'quay', 16, 8, 0, 'row', 'port', 'Ships of 500 tons were hove down at a very strong wharf. The posts and capstan are a guess.'),
  crane: P(Q.crane, 'Crane house', 'quay', 5.2, 7.6, 5.2, 'warehouse', 'guess', 'After the Harwich crane of 1667. None is recorded in the islands.'),
  turtlePens: P(Q.turtlePens, 'Turtle pens', 'quay', 7, 5, 0, 'row', 'port', 'Turtles were kept alive in pens in the shallows by the meat market.'),
  // props
  casks: P(S.casks, 'Hogsheads and barrels', 'prop', 2.4, 1.6, 1, 'row', 'port', 'Sugar hogsheads, wine pipes, rum butts with iron hoops, water casks.'),
  jars: P(S.jars, 'Water jars', 'prop', 1.4, 1.1, .8, 'row', 'port', 'Fresh water came over the harbour by boat and was kept in jars and casks.'),
  goods: P(S.goods, 'Chests and bales', 'prop', 2, .8, .8, 'row', 'port', 'Sea chests are in the inventories; the bales are a guess.'),
  stall: P(S.stall, 'Market stand', 'prop', 2.9, 1.8, 2.4, 'row', 'port', 'Three daily markets are recorded: fruit and fowl, meat and turtle, fish. The stands themselves are a guess.'),
  stocks: P(S.stocks, 'Stocks', 'prop', 2.2, 1, 2, 'row', 'port', "They stood 'in the hart of the high street'."),
  marketBell: P(S.marketBell, 'Market bell', 'prop', 1.4, .6, 3.6, 'row', 'port', 'By the stocks. Its frame is a guess.'),
  scales: P(S.scales, 'Beam scales', 'prop', 2.4, 1.4, 2.4, 'row', 'port', 'Beam scales are in the inventories.'),
  wagon: P(S.wagon, 'Small wagon', 'prop', 1.8, 4.6, 1.5, 'row', 'port', 'One small wagon with iron tyres is listed in 1686. Carts were few.'),
  drinkers: P(S.drinkers, 'Cask, stools and bottles', 'prop', 2, 1.4, .9, 'row', 'port', 'Onion bottles and clay pipes are found all over the site.'),
  brickPile: P(S.brickPile, "Builder's bricks", 'prop', 3, .9, 1, 'row', 'port', 'The town grew from 200 houses to about 2,000 buildings in 30 years.'),
  anchor: P(S.anchor, 'Anchor and cable', 'prop', 2.6, 2.6, .4, 'row', 'english', 'As on any wharf of the time. None is singled out in what I read.'),
  boat: P(S.boat, 'Wherry or canoe', 'prop', 1.6, 6.2, .6, 'row', 'port', 'Both are in the inventories.'),
};
export const NAMES = Object.keys(PIECES);
