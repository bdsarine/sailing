# Independent review of the man-of-war (findings, most important first)
Screenshots: /home/claude/mow/review/ and /home/claude/mow/shots/rv1_*. Reviewer scripts: /home/claude/mow/review/rv.py, probe.py.

1. Rigging shadows paint a lattice/checkerboard on every sail (a_mid.png, a_rigc.png, a_bowc.png, a_wl.png): every rope mesh (rig.ts psrig/prat/prun) casts into the shadow map (lighting.ts addShadow). Breaks "no stripes". Fix: exclude rope meshes from shadow casters.
2. Reef bands with reef points on the courses and spritsail (crop_bowc.png, b_head.png): period-wrong (only topsails had 1-2 reef bands; courses had bonnets). canvas.ts paints bands on one shared cloth. Fix: a cloth without bands for non-topsails.
3. Flags: the user decided to KEEP the Jolly Roger. Pennant renders pure black when backlit (rv1_broad.png).
4. Bright white glow blob at the rudder in stern/quarter views (b_sternc.png, a_aft.png, f_sternc.png, rv1_broad.png); brigantine has none (brig_aft.png). Suspect the sea shader hull foam scaled by C.seaK, or the wake emitter.
5. Topsides: saturated copper-orange with glossy streaks in sun (b_mid.png, c_mid1.png); near-black in shade so ports and wales vanish (a_mid.png). Fix in model.ts LOOK hull_side: less saturation, roughness ~.75-.8, slight lift. Quarter-gallery glass glares white (f_sternc.png).
6. Intermittent (2 of 5 loads) topsides render as blocky vertical boards with sawtooth edges along the wales (crop_gunc.png, crop_wl.png, a_gunc.png vs correct d_gunc.png, e_cmp.png). UVs verified u=z/4, v=1-y/12; suspected shadow aliasing or a load race.
7. Guns barely show: lower muzzles ~0.25 m outside the side, upper guns inside the ports (b_gunc.png, e_cmp.png). Run them out 0.6-0.9 m.
8. Deadeyes look like round shot: black 8-sided ~0.5 m balls (crop_gunc.png). Should be ~0.3 m wood-brown flattened discs with lanyards.
9. Furled (sail=0): courses/topsails hang as stiff half-set sheets (c_mid0.png, c_rigc0.png); the sprit topsail stays set; the spritsail only partly furls. Set spritsail hangs like a flat vertical curtain (b_mid.png): should be sheeted aft and bellied.
10. Waist boat reads as a flat dark-red box (b_gunc.png) and fills a third of the gunner view (c_view1.png).
11. Rigging is pure black 1-px lines, hard at 150 m (b_far.png, c_smoke.png). Should be soft dark brown, fading with distance.
12. Sail mottling reads as soot in shade (b_bowc.png, b_head.png): lighten the darkest stains.
Also: boarding camera hides the enemy sloop behind her (g_board.png, g_shot1.png). Broadside smoke a little thin for 29 guns (c_shot2.png). One 404 resource also present in the brig (pre-existing).
Performance: ?brig 934 ms median frame vs ?mow ~1050-1100 ms (swiftshader); no UI stall.
