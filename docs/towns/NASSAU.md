# A pirate haven: what the Nassau kit rests on

The pieces in `src/land/kit/nassau` draw Nassau, on New Providence in the Bahamas, as it may have looked between about 1706 and July 1718, before Woodes Rogers landed as governor. Look at them with `?town=nassau` in the address: the arrows go from piece to piece and name what each rests on.

![The camp, the ruined fort and the hulks from the raid camera](nassau-raid-camera.jpg)

![Among the huts](nassau-street.jpg)

![The beach and the wrecks](nassau-waterfront.jpg)

Every piece carries one of three words:

- **Nassau**: something of the kind is recorded there between 1697 and 1726, and its look is at least partly known.
- **Named**: recorded there by name only, or recorded of English settlers near by, in Bermuda or Port Royal. Its look is ours.
- **Guess**: likely, not recorded.

**No view or plan of the town from these years is known to us.** The nearest pictures are later than July 1718. The only one we have seen with our own eyes is a map in the Library of Congress, "Exact Draught of the Island of New Providence", undated, which shows a battery built after Rogers came [LOC]. It outranks the rest here, and it gave the layout. No drawing was copied. Colours, textures and shapes were made for the game.

## What the town was like

- A small fort with four bastions stood right on the shore. Houses lay loosely round and behind it in no grid, about 40 of them drawn, with single houses along the beach both ways and one path behind. Low green hills rose close at the back, with few trees and, on top, a big house inside a palisade [LOC]. The house is left out: the map is later than July 1718, and nothing we read puts such a house there before Rogers.
- An English village of about 160 houses in 1697 [WIC], "about 300 houses little and great" about 1701 [LIFE]. It was burnt in 1703 and the fort wrecked with it [WIC]. Trott, who had governed there, says 1704, and that about 60 of the poorest people were left [CSP25]. How many huts stood in 1718 is not recorded. "A hundred" is possible.
- Bush right up to the houses. Rogers in 1718: "At present overgrown with wood" [CSP30]. In that year his council had it cleared within gunshot of the fort [WHI]. The map shows few trees, and the two do not agree. The thick bush here follows Rogers; the clearings in it, and how thin it is between them, lean toward the map.
- The one hut described: in the fort in 1718, six holes in the rock, a forked pole in each, poles across, "covered with palmeta" [WIC]. That account names no source.
- About forty vessels lay in the harbour "either burnt or sunk" when Rogers came [CSP32]. The people who wrote that had money in the island and may have made it worse than it was.
- The harbour was shallow and barred: "very fitt for small ones" (Rogers, 1719) [CSP31A]. Bigger ships did get in or lie by the entrance all the same. A captured Spanish ship of 32 guns was the guardship in 1717 [CSP29], and in July 1718 Vane set fire to a French prize of 22 guns to drive out HMS *Rose* [CSP30]. Neither is drawn. That only sloops are afloat here is our choice, not the record.
- Five crews of about 360 men in all in July 1717, and most of the older inhabitants gone to other islands [CSP29]. Rogers met about 300 under arms [CSP30]. Larger numbers in modern books are estimates.
- Fish, turtle and iguana "instead of meat"; potatoes and yams; people who "covet no stock" and would "rather spend all they have at a punch house" (Rogers, 1719) [CSP31B].
- Raw hides left to rot by the town, which Rogers blamed for the sickness of 1718 [CSP30].
- Not everyone here was free. Black people lived on the island both free and enslaved, by a modern account [MCD]. How many there were in these years we do not know. Nothing in the set shows it, so it is said here.

## Rules for a pirates' camp

1. No streets, no rows, no square. One path behind the beach, and tracks from fire to fire.
2. Palmetto first: about 4 in 10 shelters. Fan leaf laid in shaggy courses, straw when new, grey when old, the eaves low.
3. Old sails next, about 3 in 10 here, counting huts half roofed with canvas. That is more than the 15 in 100 our research suggests, so that the place reads as a camp. **Tents of sailcloth are an inference.** Crews ashore had the sails, but no source of the time that we read puts a tent at Nassau.
4. A few cottages of stakes and daub, a few log cabins, two huts of ship's timber.
5. The burnt village shows through: seven in a hundred plots are shells with a chimney standing, and new huts ignore the old lines. Three old shingled houses are left, patched with leaf and canvas.
6. Nothing over one storey. Nothing square: every hut leans and sags a little by its own seed.
7. Colours: straw, grey, bleached and tanned canvas, char, pale limestone. Red only on a flag, a hide or old paint.
8. Hulks are the second thing to notice. Black ribs and grey ones, a stripped ship on the bottom, one on her side on the beach.
9. Flags: plain black, a death's head on black, plain red. Pirates' flags of these kinds are reported between 1700 and 1718 [FLG]. A later account has a black flag with a death's head raised at this fort early in 1718 [HNET]; no witness of the time was found. **The bones under our death's head are a guess.** Crossed bones are recorded with a skull and an hourglass together, on Wynne's flag of 1700 [FLG]; the reports of 1718 say only a death's head. Ours takes the bones and leaves out the hourglass, so it is a mixture that no one describes.
10. No coconut palms: none is dated in the Bahamas so early [COC]. Sea grape, mangrove, palmetto and pine are native or named in the period [CAT, LOC2].

**Too late for this town, or wrong for it, so left out:** the palisade, the garrison and the eastern battery (Rogers, from August 1718); the gallows of December 1718; Fort Montagu (1741), Fort Charlotte and Fort Fincastle (1780s and 1790s); walls of cast tabby (late 18th century as far as we found [TAB]); verandas, louvred shutters and painted clapboard; casuarina trees (late 1800s [CAS]); a skull over crossed swords, and every flag given to one famous captain (20th century guesses [FLG]); taverns made of whole ships; painted signs; a stone square; a stone quay; big ships alongside a quay.

## Piece by piece

Names are those in `catalogue.ts`.

### Shelters

| Piece | Rests on | What is known, and what is not |
|---|---|---|
| `palmHut` | Nassau | The hut of 1718: six forked poles, poles across, palmetto over all [WIC]. Walls of leaf, reeds, planks or canvas, the size and the pitch are guesses. Kinds 8 and 9 are the same hut with its roof down to the sand, and one still going up. |
| `sailHut` | Guess | The same frame with canvas for walls and half the roof. |
| `leanTo` | Guess | Two forks and a slope of leaf. |
| `bigTent`, `smallTent`, `sailShade` | Guess | A mainsail over a spar, a jib over an oar, a sail slung flat with hammocks under it. See rule 3. |
| `wattleCottage` | Named | Stakes and daub are the way of Bermuda's first houses [BDA], and Bermudians settled New Providence from 1666 [RAR]. In 1687 about 84 in 100 Bermuda houses were thatched with palmetto [BNT]. |
| `postCabin` | Named | Log cabins are in a modern account of the town [LIFE]. Size and roof are ours. |
| `oldHouse` | Named | A few houses outlived the fire [LIFE]. Frame, shingles and end chimney follow Bermuda. What is broken, and how it is patched, is a guess. |
| `burntShell` | Named | The burning is recorded [WIC]. What a shell looked like fifteen years on is a guess. |
| `wreckHut` | Guess | Hull planks, a port lid, a tarred sail. Two in the sample, no more. |
| `workShed`, `cookShed` | Guess, Named | Sheds for a carpenter or a smith are a guess. Cooking away from the house was the custom in Bermuda [BNT]. |

### The fort and other landmarks

| Piece | Rests on | What is known, and what is not |
|---|---|---|
| `fort` | Nassau | Built by Trott, reported finished in February 1697 with 22 guns [WIC]. Walls part levelled in 1700, wrecked in 1703, its sea side pulled down by 1710 [WIC, CSP25]. In October 1718 "one bastion fronting the sea last week fell down" [CSP30], so in the haven years it stood: here it is cracked. Its guns: nine serviceable pieces and no ammunition in 1710, some more mounted by Hornigold in 1716, how many is not known [LIFE], and one nine-pounder mounted in July 1718, with one hut inside [WIC]. We draw the last. The flag on it, a death's head on black, rests on a later popular account [HNET] and on nothing older; for its bones see rule 9. Four bastions: [LOC]. About 50 m over all is a guess from the scale of a drawing of 1726, which leaves room for at most 113 by 89 m [TNA]. The height, the gate and which sea bastion stood are guesses. An "old square tower" stood until the 1740s [WIC]; since its age is not known it is not drawn. |
| `punchHouse` | Named | The words are Rogers's [CSP31B]. Everything about the building is a guess: an open shed, half leaf and half sail, a plank bar on casks. |
| `store` | Named | Traders who bought plunder are in a modern account [LIFE]. The building is a guess. Part of what was bought and sold in this trade was people: Black people lived here both free and enslaved [MCD]. |
| `sailLoft`, `lookout` | Guess | A roof of canvas over flat sand; a prize's topmast on the hill. |

### The harbour

| Piece | Rests on | What is known, and what is not |
|---|---|---|
| `hulk` | Nassau | See above for the forty. Five kinds: burnt to the water, worn to ribs, sunk upright, on her side, only the bow showing. How any of them lay is a guess. Divers in 2025 reported a hull "burned to the waterline"; whose it was is not proved [NGS]. |
| `sloop` | Nassau | The harbour held bigger ships as well, see above; drawing only sloops is our choice. Hornigold and Jennings had sloops of 10 guns here in July 1717, Burgess 8, Thatch 6 [CSP29]. Hull and rig are drawn from general knowledge of Jamaica and Bermuda sloops, not from a source we opened. |
| `careen` | Guess | A sloop hauled over by her masthead, weed burnt off with brushwood, tallow laid on. Not recorded of this beach. |
| `turtleCrawl` | Named | The pens recorded at Port Royal, from the English set. At Nassau only the eating of turtle is recorded. |
| `stage` | Guess | No quay is recorded, so there is only this. |
| `boat` | Named | The English set's boat and canoe. |

### Things on the ground

| Piece | Rests on | What is known, and what is not |
|---|---|---|
| `hides`, `turtles`, `garden` | Nassau | Rogers names all three [CSP30, CSP31B]. How they lay is a guess. |
| `oldGuns` | Nassau | Guns spiked in 1703. Bruce still found old barrels lying about in 1741 [WIC]. |
| `leafHeap`, `palmetto`, `pine` | Nassau | Palmetto: the hut of 1718. "Very High Pines" are marked inland on an 18th century map [LOC2]. |
| `plunder`, `casks` | Named | Pork, beef and pease in casks, December 1716 [LIFE]. The rest of the heap is a guess. |
| `drinkers`, `wreckage`, `beasts`, `flagstaff` | Named | Bottles and pipes come up from the harbour [NGS]. For the flags see rule 9. Few beasts, by Rogers's words. |
| `powder`, `sailSpread`, `spars`, `fireside`, `rack`, `conchs`, `woodpile`, `hammock`, `washing`, `well`, `anchor`, `wreckFence` | Guess | What such a place would need or leave about. Fresh water was noted in 1672 [PS1]; the well itself was not. |

## The sample

It is a beach put together by the map in the Library of Congress and the list above, **not a map of Nassau**. Where any one hut stands is invented. How high and how near the hills are is a guess, and the water behind them stands in for the rest of the island, which is much wider. Between fifty and sixty shelters are drawn, eleven hulks in the water and two on the beach, three sloops.

The bush stands in thickets with open ground between them, thinning toward the edges of what is drawn. Where they stand is invented. The middle of the camp, round the punch house, is left as bare trodden sand. Roofs of three ages stand side by side: straw, dun and nearly black.

**To settle before a raid map is made of it.** 61 of the 67 buildings are marked as worth searching (`loot`), but 37 of those have no way in drawn that the game knows of: tents, awnings, lean-tos, the shells, the sail loft, the punch house, the huts that stand open or half built. They are open, so there is no door to break. Either the raid must let men walk into an open one, or these must not count as places to loot. The other 24 have a door or a doorway.

## Sources

Most were read by a helper as short extracts, not page by page, so check the exact words before printing a quotation. Only [LOC] was looked at as a picture.

| | |
|---|---|
| BDA | Early houses in Bermuda: https://www.smithsonianmag.com/history/hidden-history-bermuda-reshaping-way-think-colonial-america-180985439/ |
| BNT | Bermuda National Trust, and a summary: https://www.bnt.bm/heritage/architecture/ , https://en.wikipedia.org/wiki/Architecture_of_Bermuda |
| CAS | Casuarina: https://caribbeaninvasives.org/?p=1957 |
| CAT | Plants of Cat Island, 1980: https://repository.si.edu/server/api/core/bitstreams/d330acb2-c12a-4948-8365-bff939277971/content |
| COC | Coconuts: https://palms.org/wp-content/uploads/2016/05/v22n3p83-87.pdf |
| CSP25 | State papers, 1710, quoted at https://piratesurgeon.com/pages/surgeon_pages/prov_bahamas2.html ; Trott, 1722: https://prod.british-history.ac.uk/node/62668 |
| CSP29 | Musson, 5 July 1717: https://prod.british-history.ac.uk/node/64538 |
| CSP30 | Rogers, 31 October 1718: https://www.british-history.ac.uk/cal-state-papers/colonial/america-west-indies/vol30/pp359-381 |
| CSP31A | Rogers, 24 January 1719: https://www.british-history.ac.uk/cal-state-papers/colonial/america-west-indies/vol31/pp1-21 |
| CSP31B | Rogers, 29 May 1719: https://prod.british-history.ac.uk/node/64598 |
| CSP32 | The copartners' memorial, 1721: https://www.british-history.ac.uk/cal-state-papers/colonial/america-west-indies/vol32/pp306-329 |
| FLG | Pirates' flags, second hand: https://en.wikipedia.org/wiki/Jolly_Roger |
| HNET | A popular account of 1718: https://historynet.com/quelling-pirate-revolt/ |
| LIFE | Life in New Providence, 1716 to 1717, a modern account from older books: https://csphistorical.com/2015/07/26/the-strongest-man-carries-the-day-life-in-new-providence-1716-1717/ |
| LOC | Library of Congress, "Exact Draught of the Island of New Providence", seen at https://rollingharbour.com/2016/12/09/when-new-providence-was-old-mapping-bahamas-history/ |
| LOC2 | Its catalogue entry: https://www.loc.gov/item/74692182 |
| MCD | McDaniel, thesis: https://www.etd.ceu.edu/2025/mcdaniel_max.pdf |
| NGS | The wrecks in the harbour: https://www.nationalgeographic.com/history/article/first-pirate-shipwrecks-nassau |
| PS1 | New Providence, 1672: https://piratesurgeon.com/pages/surgeon_pages/prov_bahamas1.html |
| RAR | Settlement from Bermuda: https://raremaps.com/gallery/detail/89438/the-twilight-of-piracy-in-the-bahamas-a-description-of-the-rogers |
| TAB | Tabby on San Salvador: https://scholarworks.umass.edu/server/api/core/bitstreams/665c0247-8b79-4372-942d-70a3024e8d5c/content |
| TNA | The fort drawings of 1723 and 1726, catalogue entries only: https://beta.nationalarchives.gov.uk/catalogue/id/C3980945 , https://beta.nationalarchives.gov.uk/catalogue/id/C3980944 |
| WHI | Whitmore, 2019: https://uca.edu/cahss/files/2020/07/Whitmore-CLA-2019.pdf |
| WIC | West India Committee, memorandum on the fort: https://westindiacommittee.org/historyheritageculture/wp-content/uploads/2021/12/Historical-Memorandum-relating-to-Fort-in-New-Providence.pdf |

**Not read.** Johnson's account of Rogers's reception, the trial of December 1718 and Bruce's *Memoirs* themselves. The two drawings of the fort in the National Archives, of 1723 and 1726, are the first things to order: they would settle its size and shape.
