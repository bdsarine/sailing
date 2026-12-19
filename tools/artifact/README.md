# Building the playable artifact
1. `cp tools/artifact/vite.art.config.ts . && npx vite build --config vite.art.config.ts; rm vite.art.config.ts` (output: /tmp/artdist).
2. `python3 tools/artifact/package.py [/path/to/artifact/folder]` (default /home/claude/art): models as data modules
   (ships load with the page; crew and plants only when the raid opens), sounds, textures, the bundle and index.html.
3. Upload the folder as the artifact (in batches if the upload is too large at once).

Models: package.py writes each model twice: `<name>.js` compressed (WebP textures, then meshopt geometry and animation;
decoded by src/render/meshopt.ts with a decoder bundled into the game) and `<name>.raw.js` uncompressed. The page's
loader uses the compressed copies when WebAssembly may run there, else the raw ones (`?rawmodels` forces those). Every
model loads only when first needed, so a battle fetches only the ships in it. Needs `npm install` (gltf-transform, sharp).

Babylon: code imports `* as BABYLON from 'src/babylon'`, which re-exports only the parts the game uses (about half the
download of the whole library). Using a Babylon class that isn't listed there gives `undefined`: add it to src/babylon.ts.

Testing the WebGPU path headless (most players run WebGPU; `?webgl` hides WebGPU-only code): launch Chrome with
`--enable-unsafe-webgpu --enable-features=Vulkan,WebGPU --use-angle=swiftshader --use-webgpu-adapter=swiftshader`. It
draws little under the software adapter, but script errors in WebGPU-only code (src/render/oceanGPU.ts, fft/) show up.
