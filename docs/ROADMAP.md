# Roadmap

Gameplay first, with placeholder art ("greyboxing"); real art once a system has settled.

## Now: the naval battle prototype
- [x] Sailing on a Gerstner swell, points-of-sail speed model, heel and roll
- [x] 6-pounder ballistics (drag through the sound barrier, ricochet), round / chain / grape
- [x] Damage zones: hull, waterline leaks and flooding, rigging, crew; raking fire
- [x] Enemy captain: pursuit, yawing to fire, trained guns, raking, striking colours
- [x] Boarding: grapple, three deck zones with barricades, waves, swivels, counter-boarding
- [x] Random wind and enemy placement
- [x] 2v2: a consort under orders (your target / at will / follow), two guarda costas, target switching, ship collisions

## Next
- [x] Split `src/main.ts` into modules (`src/game/*`)
- [ ] Add types to the game modules, one at a time (they start with `// @ts-nocheck`)
- [x] First real model: the Bermuda sloop, built by a Blender script (see `docs/BLENDER_SLOOP.md`)
- [x] Close action: shot scatters with range (half a degree, 4-5% velocity), a truer first broadside, double shot, AI that closes to a cable and boards a weakened sloop
- [x] Hulls in the water: no sea inside the hull, waterline foam, bow wave, wake trails, spray when the bow slams a crest
- [x] Realistic rendering, first pass: WebGPU, FFT ocean (three cascades, wave-folding foam), PBR ships lit by the sky, sun shadows, translucent sails
- [ ] Realistic rendering, next: a better-detailed sloop with real textures, spray and mist off breaking crests, underwater light and depth colour, volumetric clouds, time of day
- [x] Raid ashore, first slice: five boats' crews of 12 land at dawn in a cove by a sleeping Spanish town. Sentries who see only ahead; break into the church, the governor's house, the customs house, warehouses and houses; carry the plunder to the boats; the bell, militia from their houses, soldiers from the fort on a timer; sail away when you choose
- [x] Raids: the sloop offshore in support: sail her about the bay, bombard any building, company or spot ashore with round shot (480 m, skipping on) or grape (170 m); walls stove in make for quicker plundering; her shot falls on friend and foe alike
- [x] Raids: the bay map, after Portobelo: a long bay between jungle hills, a castle at its mouth, Fuerte Santiago and the San Jerónimo battery by the town, a grid town round a plaza (church, governor's house, cabildo, customs house, warehouses, houses, thatched huts), a hidden cove down the coast with a jungle trail to the town, mangroves, and the royal road south. Ground kinds set the pace (trail and street quick, jungle slow, mangrove slower) and give cover. A lookout on the hill and the forts' garrisons watch the sea; once the town is up the forts fire on the sloop, until her shot stoves in their walls or the crews take them. Soldiers come up the royal road.
- [x] Raids: swordfights. Crews carry a brace of pistols and a cutlass: one shot as they close, then man against man. Each man takes one foe, circles him, cuts and parries (sparks and the ring of steel); a man falls after two cuts (soldiers too). Charges, fatigue, wavering and two-on-one decide each exchange. Crews left alone go for any enemy close by or shooting at them, then go back to what they were doing; militia close with machetes and soldiers with the bayonet. Men push apart so a fight opens into single combats.
- [x] Raids: graphics. Real figures (Quaternius Ultimate Modular Men, CC0) dressed as sailors, buccaneers, Spanish soldiers in white with tricornes, militia and townsfolk, animated with KayKit animations (CC0) retargeted in Blender and baked to a texture so hundreds play at once (cuts, parries, hits, deaths, firing, reloading, running). Modelled palms, broadleaf trees, ferns, mangrove and rocks (Quaternius nature pack). Warm colour grade, ambient occlusion, morning mist that burns off; ground relief, rock on steep slopes, steeper hills, surf along the shore; plastered walls, tiled roofs, shutters, battlements and garitas on the forts. Fight camera (V); small houses labelled only when crews are selected.
- [x] Ships: a sixteen-gun brigantine (square-rigged fore, gaff main, eight guns a side, 130 men). Ship classes in `hulls.ts`; the sea's foam and wakes follow each hull's size. You start in her for testing (`?sloop` for the old sloop); later she is to be won in the campaign.
- [ ] Raids, next: hostages and ransom, setting fires, the fort as its own raid (powder kegs at the gate, ladders), raids launched from the campaign chart with the gold and losses carried over
- [x] Hulls with weight: heave and pitch are damped springs (slower for a longer ship), so bows drive into crests; bow wave, splashes and spray measured from the water rising up her side; foam that opens into lace
- [ ] Real buoyancy, next: roll from forces, with inertia; waves that slow, surge and yaw the ship
- [ ] Close-action camera, faster approach; crises (fire, dismasting, tiller shot away); crew orders and musketry
- [ ] 3v3, then formations (line ahead, close on the flagship) and signals
- [x] Campaign chart, first slice: Nassau and Port Royal, a voyage with an ambush, sell prizes, repair, recruit
- [ ] Campaign: more ports and routes, shares for the crew, reputation, merchant prizes, weather on passage
- [ ] Boarding: recall men to defend our deck; quarter or no quarter
- [ ] Load only the Babylon.js modules the game uses (the build is currently ~8 MB, ~1.8 MB gzipped)

## Later (from the design document)
- Crew characters and sword-fight animations (Mixamo), sound pass
- More ship classes and opponents, weather and squalls
- Campaign map, havens, factions, infamy and pardons
