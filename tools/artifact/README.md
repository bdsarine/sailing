# Building the playable artifact
1. `cp tools/artifact/vite.art.config.ts . && npx vite build --config vite.art.config.ts; rm vite.art.config.ts` (output: /tmp/artdist).
2. `python3 tools/artifact/package.py [/path/to/artifact/folder]` (default /home/claude/art): models as data modules
   (ships load with the page; crew and plants only when the raid opens), sounds, textures, the bundle and index.html.
3. Upload the folder as the artifact (in batches if the upload is too large at once).
