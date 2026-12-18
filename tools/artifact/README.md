# Building the playable artifact
1. `cp tools/artifact/vite.art.config.ts . && npx vite build --config vite.art.config.ts; rm vite.art.config.ts` (output: /tmp/artdist).
2. Copy `/tmp/artdist/assets/*` into the artifact folder's `assets/` (remove the old bundle).
3. Copy `/tmp/artdist/index.html`, re-inserting the `<script type="module">import u from "./models/sloop.js" ...</script>`
   block that sets the model URLs (sloop, brigantine, manofwar, men, plants) before the bundle's script tag.
4. Models are packaged as `models/<name>.js` = `export default "data:model/gltf-binary;base64,..."` from `public/models/*.glb`.
5. Copy `public/sounds/*` and `public/textures/*` as needed, then upload the folder as the artifact.
