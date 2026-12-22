// Bakes the battle's skies (tools/sky/looks.ts) into public/textures/sky: <look>.webp, the clouds all round the sky, and
// air.bin and sky.json, the clear air and the clouds' scale. Needs a dev server on the repository and Electron (no
// graphics card needed, --gpu=1 uses it: the software one takes about two minutes a sky at full size).
//   npx vite --port 5199 &   electron --no-sandbox tools/sky/bake.cjs [--url=http://127.0.0.1:5199] [--only=day,night] [--w=4096] [--h=1024] [--q=95]
const { app, BrowserWindow } = require('electron'); const fs = require('fs'), path = require('path'), sharp = require(path.join(process.cwd(), 'node_modules/sharp'));
const opt = Object.fromEntries(process.argv.filter(a => a.startsWith('--') && a.includes('=')).map(a => a.slice(2).split('=')));
const OUT = path.resolve(opt.out || 'public/textures/sky'), W = +(opt.w || 4096), H = +(opt.h || 1024), AW = 96, AH = 64;
for (const [k, v] of [['enable-unsafe-webgpu'], ...(opt.gpu ? [] : [['use-webgpu-adapter', 'swiftshader'], ['use-vulkan', 'swiftshader'], ['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader']]), ['ignore-gpu-blocklist'], ['disable-gpu-watchdog'], ['enable-features', 'Vulkan']]) app.commandLine.appendSwitch(k, v);
app.whenReady().then(async () => { try {
  fs.mkdirSync(OUT, { recursive: true }); const win = new BrowserWindow({ width: 300, height: 200, webPreferences: { backgroundThrottling: false } }), js = c => win.webContents.executeJavaScript(c);
  win.webContents.on('console-message', (e, l, m) => console.log('[page]', e?.message ?? m));
  await win.loadURL((opt.url || 'http://127.0.0.1:5199') + '/tools/sky/bake.html'); while (!await js('window.ready|0')) await new Promise(r => setTimeout(r, 200));
  const all = await js('LOOKS'), f = path.join(OUT, 'sky.json'), meta = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : { air: [AW, AH], looks: {} };
  // the air is quick: all of it every time, one table after another in the order of meta.looks
  const airs = []; for (const k of all) airs.push(Buffer.from(await js(`air('${k}', ${AW}, ${AH})`), 'base64')); fs.writeFileSync(path.join(OUT, 'air.bin'), Buffer.concat(airs));
  for (const k of all) { meta.looks[k] ??= { scale: 1 }; meta.looks[k].at = all.indexOf(k); if (opt.only && !opt.only.split(',').includes(k)) continue; const t = Date.now(), r = await js(`clouds('${k}', ${W}, ${H})`);
    await sharp(Buffer.from(r.data, 'base64'), { raw: { width: W, height: H, channels: 4 } }).webp({ quality: +(opt.q || 95), smartSubsample: true, alphaQuality: 90, effort: 6, exact: true }).toFile(path.join(OUT, k + '.webp'));
    meta.looks[k].scale = +r.scale.toPrecision(4); console.log(k, 'scale', meta.looks[k].scale, Math.round(fs.statSync(path.join(OUT, k + '.webp')).size / 1024) + ' KB', (Date.now() - t) / 1000 + ' s'); }
  fs.writeFileSync(f, JSON.stringify(meta) + '\n'); } catch (e) { console.error(e); process.exitCode = 1; } app.quit(); });
