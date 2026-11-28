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
- [ ] 3v3, then formations (line ahead, close on the flagship) and signals
- [ ] A tiny campaign loop: sail between 2–3 ports, sell a prize, pay shares, recruit
- [ ] Boarding: recall men to defend our deck; quarter or no quarter
- [ ] Load only the Babylon.js modules the game uses (the build is currently ~8 MB, ~1.8 MB gzipped)

## Later (from the design document)
- Crew characters and sword-fight animations (Mixamo), sound pass
- More ship classes and opponents, weather and squalls
- Campaign map, havens, factions, infamy and pardons
