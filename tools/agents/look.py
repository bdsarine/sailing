"""Headless look at a ship in the game. Usage:
   python3 /home/claude/mow/look.py TAG [QUERY] [SHIP] [WAIT_S]
QUERY is extra URL query (default 'mow'), SHIP a window.__game key (P, E1, E3 ...), WAIT_S load wait (default 35).
Writes /home/claude/mow/shots/TAG_<shot>.png and prints page errors. Swiftshader: ~1.5 fps, be patient."""
import asyncio, sys, os
from playwright.async_api import async_playwright
tag = sys.argv[1]; Q = sys.argv[2] if len(sys.argv) > 2 else 'mow'; SHIP = sys.argv[3] if len(sys.argv) > 3 else 'P'
WAIT = int(sys.argv[4]) if len(sys.argv) > 4 else 35
SHOTS = [  # name, angle from the sun's bearing (deg), distance, camera height, look-at height
  ('broad', 80, 95, 14, 18), ('quarter', 145, 80, 12, 16), ('bow', 30, 75, 10, 16), ('stern', 175, 55, 10, 9),
  ('rig', 100, 70, 4, 30), ('deck', 120, 30, 16, 6),
]
os.makedirs('/home/claude/mow/shots', exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:400]))
        pg.on('console', lambda m: errs.append('console: ' + m.text[:300]) if m.type == 'error' else None)
        await pg.goto(f'http://localhost:5173/?webgl&{Q}#battle'); await pg.wait_for_timeout(WAIT * 1000)
        await pg.evaluate("""(()=>{const g=window.__game, B=g.B; g.setView(3);
          const fc = new B.UniversalCamera('lookcam', new B.Vector3(0,0,0), g.scene); fc.fov = .7; fc.minZ = .2; fc.maxZ = 8000; g.scene.activeCamera = fc;
          window.__shot = (o) => { window.__o = o; }; window.__ship = '%s';
          g.world.then(w => { window.__sun = w.sunDir; });
          g.scene.onBeforeRenderObservable.add(() => { if (!window.__o || !window.__sun) return; const [ang, dist, hgt, th] = window.__o, sd = window.__sun, r = g[window.__ship].root;
            const hd = Math.atan2(sd.x, sd.z) + ang * Math.PI / 180, c = r.position;
            fc.position = new B.Vector3(c.x + Math.sin(hd) * dist, c.y + hgt, c.z + Math.cos(hd) * dist); fc.setTarget(new B.Vector3(c.x, c.y + th, c.z)); });
          document.querySelectorAll('#hud, #panel, .hud, #gunpanel, #compass').forEach(e => e.style.visibility = 'hidden'); })()""" % SHIP)
        only = os.environ.get('SHOTS')
        for name, ang, dist, hgt, th in SHOTS:
            if only and name not in only.split(','): continue
            await pg.evaluate(f"__shot([{ang}, {dist}, {hgt}, {th}])"); await pg.wait_for_timeout(2500)
            await pg.screenshot(path=f'/home/claude/mow/shots/{tag}_{name}.png')
        print(tag, 'errors:', errs[:5]); await b.close()
asyncio.run(main())
