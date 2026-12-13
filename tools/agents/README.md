# Agent tooling for building ships

Used by the `ship-build-orchestrator` and `ship-review` skills.

- `look.py TAG [QUERY] [SHIP] [WAIT_S]`: headless screenshots of a ship in the game (views: broad, quarter, bow, stern, rig, deck; pick with `SHOTS=`). Writes to /home/claude/mow/shots/.
- `rv.py TAG QUERY SHIP WAIT PLAN`: reviewer close-ups, sail states, firing, gunner view (`OUT=` sets the folder).
- `loadtime.py QUERY [LIMIT_S]`: timeline of page load; confirms the loading screen dismisses (`#load.gone`).
- `BRIEF_manofwar.md`, `RESEARCH_manofwar.md`, `REVIEW_manofwar.md`: the man-of-war's shared brief, research and review: templates for the next ship.
