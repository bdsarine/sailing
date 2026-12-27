# Building the playable artifact
1. `cp tools/artifact/vite.art.config.ts . && npx vite build --config vite.art.config.ts; rm vite.art.config.ts` (output: /tmp/artdist).
2. `python3 tools/artifact/package.py [/path/to/artifact/folder]` (default /home/claude/art): models as data modules
   (`--full-sea`: a trial page that gives an iPhone the WebGPU sea as well, with a readout)
   (ships load with the page; crew and plants only when the raid opens), sounds, textures, the bundle and index.html.
3. Upload the folder as the artifact (in batches if the upload is too large at once).

Models: package.py writes each model compressed, as `<name>.js` (WebP textures, then meshopt geometry and animation), and each
ship once more for a phone (`<name>.lo.js`, smaller pictures). src/render/meshopt.ts decodes them with a decoder bundled into
the game: WebAssembly, or plain script where a page may not run that (`?nowasm` tries it). Every
model loads only when first needed, so a battle fetches only the ships in it. Needs `npm install` (gltf-transform, sharp).

Babylon: code imports `* as BABYLON from 'src/babylon'`, which re-exports only the parts the game uses (about half the
download of the whole library). Using a Babylon class that isn't listed there gives `undefined`: add it to src/babylon.ts.

Testing the WebGPU path headless (most players run WebGPU; `?webgl` hides WebGPU-only code): launch Chrome with
`--enable-unsafe-webgpu --enable-features=Vulkan,WebGPU --use-angle=swiftshader --use-webgpu-adapter=swiftshader`. It
draws little under the software adapter, but script errors in WebGPU-only code (src/render/oceanGPU.ts, fft/) show up.
