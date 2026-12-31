// @ts-nocheck
// Every piece of the Nassau kit: how to draw it, the ground it takes, what it counts as in a raid (terrain.ts kinds) and what it rests on.
//   basis 'nassau'  something of the kind is recorded at Nassau between 1697 and 1726, and its look is at least partly known
//         'named'   recorded there in those years by name only, or recorded of English settlers in the islands near by; its look is ours
//         'guess'   likely, not recorded
// through: it may touch other things (a fence); afloat: it may lie on the water. The sources are in docs/towns/NASSAU.md, by the same names.
import * as H from './houses';
import * as L from './landmarks';
import * as Q from './waterfront';
import * as S from './props';

const P = (draw, title, group, w, d, h, kind, basis, note, preset = {}, more = {}) => ({ draw, title, group, w, d, h, kind, basis, note, preset, ...more });
const LOW = { raise: .05 };   // (these stand on the sand itself, not on a footing)
export const PIECES = {
  // houses
  palmHut: P(H.palmHut, 'Palmetto hut on forked poles', 'house', 4.6, 3.2, 1.8, 'hut', 'nassau', 'The hut in the fort in 1718: six holes cut in the rock, a forked pole in each, poles across, palmetto over all. How its walls were filled is a guess.', LOW),
  sailHut: P(H.sailHut, 'Hut of palmetto and old sail', 'house', 4.8, 3.4, 1.8, 'hut', 'guess', 'The same frame with ship\'s canvas for walls and half the roof. Sails were at hand in plenty; no writer names this use at Nassau.', { ...LOW, open: true }),
  leanTo: P(H.leanTo, 'Lean-to', 'house', 3.4, 2.2, 1.9, 'hut', 'guess', 'A slope of palmetto on two forks, the least a man could sleep under.', { ...LOW, open: true }),
  bigTent: P(H.bigTent, 'Great tent of a mainsail', 'house', 5.2, 6.4, 2.8, 'hut', 'guess', 'A sail over a spar on crutches, for a crew and its plunder. Tents are in modern accounts of the place; no source of the time was found.', { ...LOW, open: true }),
  smallTent: P(H.smallTent, 'Small tent', 'house', 2.6, 2.8, 1.7, 'hut', 'guess', 'A jib or a boat\'s sail over an oar. As the great tent, likely but not recorded.', { ...LOW, open: true }),
  sailShade: P(H.sailShade, 'Sail slung for shade', 'house', 5, 3.6, 2.4, 'hut', 'guess', 'An awning with hammocks under it, rigged as on a ship\'s deck in harbour.', { ...LOW, open: true }),
  wattleCottage: P(H.wattleCottage, 'Wattle and daub cottage', 'house', 5.2, 3.8, 2, 'hut', 'named', 'Stakes, withes and lime daub under palmetto, as English settlers built in Bermuda, where these people came from. The daub is coming off.', { raise: .10 }),
  postCabin: P(H.postCabin, 'Cabin of upright logs', 'house', 5.6, 4, 2.1, 'hut', 'named', 'Posts set in the ground, close together. Named in a modern account of the town; the size is ours.', { raise: .10 }),
  oldHouse: P(H.oldHouse, 'Old house from before the fire', 'house', 7.6, 4.8, 2.5, 'house', 'named', 'A few houses outlived the burning of 1703. Frame, shingles and a rubble chimney follow Bermuda; the holes are fourteen years without a carpenter.', { raise: .2 }),
  burntShell: P(H.burntShell, 'Burnt house', 'house', 6, 4.4, 1.4, 'hut', 'named', 'The town was burnt in 1703. Charred posts, a footing, the chimney, and the bush coming back: the look is a guess.', { ...LOW, open: true }),
  wreckHut: P(H.wreckHut, "Hut of ship's timber", 'house', 4.8, 3.4, 2, 'hut', 'guess', 'Hull planks with their old paint, a port lid for a shutter, a tarred sail on top. With forty wrecks in the harbour it is likely; keep it to two or three.', { raise: .08 }),
  // yards
  workShed: P(H.workShed, "Carpenter's shed", 'yard', 6.2, 4, 2.4, 'hut', 'guess', 'Prizes were stripped and sloops mended here, so somebody had a shed. Its form is a guess.', { ...LOW, open: true }),
  cookShed: P(H.cookShed, 'Cook shed', 'yard', 3, 2.6, 2, 'hut', 'named', 'Cooking apart from the house was the custom in Bermuda. The palmetto is black with smoke.', { ...LOW, open: true }),
  // landmarks
  fort: P(L.fort, 'The ruined fort', 'fort', 50, 44, 4.6, 'fort', 'nassau', 'Built by 1697, wrecked in 1703, its sea side pulled down by 1710. In July 1718 one nine-pounder was mounted and one hut stood inside; the cracked bastion fell that October. Four bastions are on an old map; the size is a guess from the scale of a drawing of 1726. The flag, a death\'s head on black, rests on a later popular account of diehards raising one here early in 1718; no witness of the time was found, and its crossed bones are a guess.', { raise: .02 }),
  punchHouse: P(L.punchHouse, 'Punch house', 'landmark', 11.5, 6.6, 2.6, 'hut', 'named', "People here would 'rather spend all they have at a punch house', wrote Rogers in 1719. An open shed with a bar of planks is a guess: none is described.", { ...LOW, open: true }),
  store: P(L.store, "Trader's store", 'landmark', 7, 4.6, 2.7, 'warehouse', 'named', 'Modern accounts tell of traders who came to buy plunder. One barred door and thick planks are a guess. Not everyone in such a town was free: Black people lived on the island both free and enslaved, by a modern account; how many in these years is not known.', { raise: .15 }),
  sailLoft: P(L.sailLoft, 'Sail loft under a topsail', 'landmark', 9.6, 6, 3, 'hut', 'guess', 'A flat floor of sand and a roof of canvas, to cut and mend sails under.', { ...LOW, open: true }),
  lookout: P(L.lookout, 'Lookout', 'prop', 5, 5, 8, 'row', 'guess', "A prize's topmast and a platform on the rise behind the town. The flag is plain red: a red flag is recorded with Blackbeard's force in June 1718, not this one."),
  // the waterfront
  hulk: P(Q.hulk, 'Hulk in the shallows', 'quay', 20, 6, 3, 'row', 'nassau', "About forty vessels lay 'either burnt or sunk' in the harbour when Rogers came. How each looked is a guess.", {}, { afloat: true }),
  careen: P(Q.careen, 'Sloop hove down', 'quay', 18, 8, 5, 'row', 'guess', 'Hauled over by the masthead to have weed burnt off and tallow laid on. Pirates did so wherever they found a quiet beach; it is not recorded of this one.', {}, { afloat: true }),
  sloop: P(Q.sloop, 'Sloop at anchor', 'quay', 18, 5.4, 16, 'row', 'nassau', 'Sloops of six to ten guns are listed here in July 1717. Bigger ships did lie here, a captured Spaniard of 32 guns as guardship in 1717 and a French prize of 22 guns that Vane burnt in July 1718: that only sloops are drawn afloat is our choice. The rig follows Jamaica and Bermuda sloops of the time.', {}, { afloat: true }),
  turtleCrawl: P(Q.turtleCrawl, 'Turtle crawl', 'quay', 6, 4.4, 0, 'row', 'named', 'Turtle was daily food here. Keeping them alive in staked pens is recorded at Port Royal.', {}, { afloat: true }),
  stage: P(Q.stage, 'Landing stage', 'quay', 1.6, 9, .8, 'row', 'guess', "Ship's planks on crooked posts. There was no quay that anyone mentions, so nothing better than this.", {}, { afloat: true }),
  boat: P(S.boat, "Ship's boat or canoe", 'prop', 1.6, 6.2, .6, 'row', 'named', 'The English set\'s boat. Everything here came and went by boat.', {}, { afloat: true }),
  // props
  fireside: P(S.fireside, 'Cooking fire', 'prop', 3.6, 3.6, 1.4, 'row', 'guess', 'A pot on three sticks or a pig on a spit, a log and a chest to sit on.'),
  hides: P(S.hides, 'Raw hides', 'prop', 3.4, 2.4, .9, 'row', 'nassau', 'Rogers put the sickness of 1718 down to raw hides left rotting by the town.'),
  turtles: P(S.turtles, 'Turtles on their backs', 'prop', 4, 2.4, .3, 'row', 'nassau', "Fish, turtle and iguana did 'instead of meat' (Rogers, 1719)."),
  plunder: P(S.plunder, 'Plunder', 'prop', 4.4, 2.4, 1.4, 'row', 'named', 'Casks of pork, beef and pease are recorded in 1716. Crates and bales are a guess.'),
  powder: P(S.powder, 'Powder and shot', 'prop', 3.6, 1.8, 1.3, 'row', 'guess', 'Kegs under a tarpaulin weighted with stones.'),
  sailSpread: P(S.sailSpread, 'Sail spread to dry', 'prop', 6, 5, .1, 'row', 'guess', 'Canvas off a prize: tents, awnings and new sails came out of it.', {}, { through: true }),
  spars: P(S.spars, 'Spars and cable', 'prop', 8, 2, .4, 'row', 'guess', 'Masts and yards stripped out of prizes.'),
  oldGuns: P(S.oldGuns, 'Spiked guns', 'prop', 3.6, 2, .4, 'row', 'nassau', 'The guns were spiked in 1703; dismounted barrels still lay about the fort in 1741.'),
  wreckFence: P(S.wreckFence, 'Fence of wreck timber', 'prop', 6, .3, 1.4, 'row', 'guess', 'Planks, a hatch, ribs for posts: whatever the hulks gave.', {}, { through: true }),
  wreckage: P(S.wreckage, 'Wreckage', 'prop', 6, 3, .5, 'row', 'named', 'What drifts in from forty wrecks.', {}, { through: true }),
  casks: P(S.casks, 'Casks', 'prop', 2.4, 1.6, 1, 'row', 'named', 'The English set\'s casks: beef, pork, water, rum.'),
  drinkers: P(S.drinkers, 'Cask, stools and bottles', 'prop', 2, 1.4, .9, 'row', 'named', 'The English set\'s. Bottles and pipes come up from the harbour\'s wrecks.'),
  hammock: P(S.hammock, 'Hammock', 'prop', 4, 1, 1.9, 'row', 'guess', 'Between two posts, out of doors.'),
  washing: P(S.washing, 'Washing', 'prop', 4, .4, 2, 'row', 'guess', 'Women lived here too, and sailors washed for themselves.'),
  rack: P(S.rack, 'Fish and turtle drying', 'prop', 2.8, 1.2, 1.6, 'row', 'guess', 'Strips on poles, over the wind.'),
  conchs: P(S.conchs, 'Conch shells', 'prop', 2, 2, .4, 'row', 'guess', 'Thrown out behind the huts.'),
  woodpile: P(S.woodpile, 'Firewood', 'prop', 2.6, 1.2, .6, 'row', 'guess', 'Cut from the bush that stood right up to the houses.'),
  leafHeap: P(S.leafHeap, 'Cut palmetto', 'prop', 3.6, 2.4, .5, 'row', 'nassau', 'The leaf that every roof was made of, with poles for another hut.'),
  beasts: P(S.beasts, 'Pigs, goats, hens', 'prop', 1.6, 1, .6, 'row', 'named', "Few: people here 'covet no stock' (Rogers, 1719).", {}, { through: true }),
  anchor: P(S.anchor, 'Anchor and cable', 'prop', 2.6, 2.6, .4, 'row', 'guess', 'The English set\'s, off a prize.'),
  well: P(S.well, 'Well in the rock', 'prop', 4.4, 2, 3, 'row', 'guess', 'Fresh water is noted in 1672. A kerb of limestone and a pole to swing the bucket are a guess.'),
  flagstaff: P(S.flagstaff, 'Flagstaff', 'prop', 1.4, 1.4, 8, 'row', 'named', "Plain black, a death's head on black, and plain red are recorded of pirates in 1700 to 1718. The bones under the skull are recorded on a flag of 1700 that had an hourglass too, so this one is a mixture and a guess. No captain's own flag is claimed here."),
  garden: P(S.garden, 'Potato and yam patch', 'prop', 6, 5, .8, 'row', 'nassau', 'Potatoes and yams are named in 1719. The fence of sticks is a guess.', {}, { through: true }),
  palmetto: P(S.palmetto, 'Palmetto', 'prop', 1.6, 1.6, 3.4, 'row', 'nassau', 'The fan palm of the islands. No coconut palms: none is dated here so early.', {}, { through: true }),
  pine: P(S.pine, 'Pine', 'prop', 1, 1, 10, 'row', 'nassau', "'Very high pines' are marked inland on an old map of the island.", {}, { through: true }),
};
export const NAMES = Object.keys(PIECES);
