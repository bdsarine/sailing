"""Run against an isolated benchmark build, served only on loopback."""
import argparse
import functools
import http.server
import json
import os
from pathlib import Path
import re
import sys
import threading
import time

from playwright.sync_api import sync_playwright

CASES = {
    'pair': 'sloop&day#battle',
    'fleet': 'sloop&fleet&day#battle',
    'close': 'sloop&fleet&day#battle',
    'broadside': 'ship=seventyfour&day#battle',
    'storm': 'sloop&storm&night#battle',
    'boarding': 'sloop&day#boarding',
    'port': 'ship=brigantine&port&classicraid&day#battle',  # (classic raids: H anchors her and L sends the boats)
    'land': 'sloop&day#land',
    'melee': 'sloop&day#land',
}
SOFTWARE = re.compile('swiftshader|llvmpipe|softpipe|software|basic render|lavapipe|war[p]|subzero', re.I)
PRESETS = {'quick': (2, 1, 1), 'full': (30, 5, 5), 'soak': (210, 10, 15)}


class Server(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def landing_party(crew):
    # vessel.ts landingSquads, five men to a squad
    return min(crew // 5, 12, max(4, int(crew * .375 / 5 + .5))) * 5


def handoff(page, cycle):
    if cycle:
        page.evaluate('() => { __game.resetSeed(); __game.restart() }')
    before = page.evaluate("""() => {
      const g = __game;
      g.port.nearHarbour(390);
      window.entry = performance.now();
      return {crew:g.P.crew, ship:g.P.C.kind};
    }""")
    # Give the word to anchor once the button offers it, then allow the real render loops to switch.
    # Do not call sim() across the handoff. The held picture (passage.ts) is hidden once it has dissolved.
    page.wait_for_function("() => document.getElementById('landing')?.hidden === false")
    page.keyboard.press('n')
    page.wait_for_function("""() => __game.mode === 'land' && window.__land?.W.fromSea &&
      __land.W.t > 0 && document.getElementById('held')?.style.display === 'none'""")
    ready = page.evaluate("""() => ({
      grid: performance.getEntriesByType("mark").find(m => m.name.startsWith("raid:grid:"))?.name,
      entryMs: performance.now()-entry, ship:__land.SIM.SHIP.kind, crew:__game.P.crew,
      men:__land.W.units.filter(u=>!u.team && u.onShip).reduce((n,u)=>n+u.n,0)
    })""")
    # The forts and the Spaniards may hit her on the way in, before or after the party is told off.
    check(ready['ship'] == before['ship'] and
          landing_party(ready['crew']) <= ready['men'] <= landing_party(before['crew']), f'Raid mismatch {before} {ready}')
    page.keyboard.press('0')
    page.keyboard.press('h')
    check(page.evaluate('!__land.W.ship.goal'), 'Ship did not anchor')
    page.keyboard.press('l')
    page.wait_for_function("() => __land.W.skiffs.some(s => s.after || s.phase === 'man')")
    return ready


def return_to_sea(page):
    page.evaluate("""() => {
      const sail = document.getElementById('lsail');
      sail.click();
      if (!__land.W.result) sail.click(); // confirm leaving anyone ashore
    }""")
    page.wait_for_function('() => !!__land.W.result && !document.getElementById("lchart").closest("[hidden]")')
    left = page.evaluate("""() => {
      window.exitTime = performance.now();
      const {dead, left} = __land.W.result, crew = __game.P.crew;
      document.getElementById('lchart').click();
      return Math.max(1, crew - dead - left);
    }""")
    # (nobody has landed yet on this short a visit, so the town does not count as raided)
    page.wait_for_function("() => __game.mode === 'battle' && !__game.port.PORT.lock")
    page.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))')
    check(0 < page.evaluate('__game.P.crew') <= left, 'Return crew mismatch')   # (the battle goes on meanwhile)
    return page.evaluate('() => ({returnMs:performance.now()-exitTime, resources:__bench.resources()})')


def scenario(browser, base, case, args):
    seconds, warmup, cycles = PRESETS[args.suite]
    if args.cycles:
        cycles = args.cycles
    query = f"benchmark&seed={args.seed}&quality={args.quality}&"
    if args.adaptive:
        query += 'adaptive&'
    if args.backend == 'webgl':
        query += 'webgl&'
    page = browser.new_page(viewport={'width': args.width, 'height': args.height}, device_scale_factor=1)
    page.set_default_timeout(120000)
    errors, missing = [], set()
    page.on('pageerror', lambda e: errors.append(str(e)[:300]))
    page.on('response', lambda r: missing.add(r.url) if r.status >= 400 else None)
    page.on('console', lambda m: errors.append(m.text[:300]) if re.search(
        r'GPU validation:|device lost|context lost|Error compiling|Unable to compile', m.text, re.I) else None)
    # Local assets go straight to the server, keeping Playwright off the hot path.
    page.route('https://**/*', lambda route: route.abort())
    page.add_init_script("""window.longTasks=[];
      if (PerformanceObserver.supportedEntryTypes.includes('longtask'))
        new PerformanceObserver(list=>longTasks.push(...list.getEntries().map(t=>t.duration))).observe({type:'longtask'});
    """)
    try:
        page.goto(base + '?' + query + CASES[case], wait_until='domcontentloaded')
        page.wait_for_function("""() => window.__bench && window.__game?.port &&
          (!document.getElementById('load') || document.getElementById('load').classList.contains('gone'))""")
        adapter = page.evaluate("""() => {
          const e=__game.engine, info=e.getInfo(), a=e._adapterInfo;
          return {backend:e.isWebGPU?'webgpu':'webgl', renderer:info.renderer, vendor:info.vendor,
            description:a?.description, fallback:!!(a?.isFallbackAdapter || e._adapter?.isFallbackAdapter)};
        }""")
        check(adapter['backend'] == args.backend, f'Backend mismatch {adapter}')
        if not args.software:
            check(not adapter['fallback'] and adapter['renderer'] and
                  not SOFTWARE.search(str(adapter)) and 'unknown' not in adapter['renderer'].lower(),
                  f'Unverified GPU {adapter}. Use --software for diagnostics.')
        if case == 'close':
            page.evaluate("""() => {
              const g=__game;
              g.setView(3); g.cam.radius=135; g.cam.beta=1.17; g.cam.alpha=.4;
              g.SHIPS.forEach((s,i) => {
                s.x=(i%2 ? 1 : -1)*45; s.z=(Math.floor(i/2)-2)*85; s.hdg=i%2?0:Math.PI;
              });
              g.camTarget.position.set(0,7,0);
            }""")
        if case in ('land', 'melee'):
            page.wait_for_function("() => window.__land && __land.W.t > 0 && __land.V.scene.getRenderId() > 0")
        page.wait_for_timeout(warmup * 1000)
        initial = page.evaluate('__bench.config()')
        if case == 'melee':
            page.evaluate("""() => {
              const {W,SIM,V}=__land;
              const u=W.units[0], enemy=W.units.find(v=>v.team);
              // Stage a sentry next to the squad. The regular combat and animation systems run.
              Object.assign(enemy,{x:u.cx+1, z:u.cz, cx:u.cx+1, cz:u.cz});
              enemy.men.forEach((m,i)=>Object.assign(m,{x:u.men[i].x+1,z:u.men[i].z}));
              SIM.orderAttack(u,enemy,true); SIM.orderAttack(enemy,u,true);
              V.cam.target.set(u.cx,1,u.cz); V.cam.beta=1.28; V.cam.radius=13;
            }""")
            page.wait_for_function("() => __land.W.units.some(u=>!u.team && u.melee.size)")
        if case in ('fleet', 'close', 'pair'):
            check(page.evaluate('__game.SHIPS.filter(s=>!s.gone).length') == (4 if case == 'pair' else 10),
                  'Unexpected fleet size')
        page.evaluate('() => { longTasks.length=0; __bench.start() }')
        transitions = []
        if case == 'port':
            for i in range(cycles):
                ready = handoff(page, i)
                page.wait_for_timeout(1000)
                if args.screens and i == 0:
                    page.screenshot(path=args.screens / 'aboard.png')
                transitions.append({**ready, **return_to_sea(page)})
        elif case == 'broadside':
            page.keyboard.press('j')
            check(page.evaluate("__game.P.C.kind === 'seventyfour' && __game.P.load[0] < 1"), 'Broadside failed')
        elif case == 'boarding':
            page.keyboard.press('3')
            page.keyboard.press('Space')
            check(page.evaluate('!!__game.board?.waves'), 'Boarding wave failed')
        elif case == 'land':
            # Project a soldier, bypassing any HUD covering the squad at small viewports.
            page.evaluate("""() => {
              const {W,V}=__land, canvas=document.getElementById('c');
              const unit=W.units.find(u=>!u.team), man=unit.men[0];
              const point=V.toScreen(man.x,(man.y ?? 0)+1,man.z);
              if (!point) throw Error('First squad outside the camera');
              for (const type of ['pointerdown','pointerup']) {
                canvas.dispatchEvent(new PointerEvent(type, {bubbles:true, button:0, pointerType:'mouse',
                  clientX:point.x, clientY:point.y, pointerId:1}));
              }
            }""")
        elif case == 'close':
            page.mouse.move(args.width // 2, args.height // 2)
            page.mouse.down()
            page.mouse.move(args.width // 2 + 60, args.height // 2 + 20, steps=5)
            page.mouse.up()
        page.wait_for_timeout(seconds * 1000)
        page.evaluate('() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))')
        result = page.evaluate('() => ({...__bench.stop(), longTasks:[...longTasks]})')
        result.update(adapter=adapter, transitions=transitions)
        if not args.adaptive:
            check(initial == result['changes'][0] and initial['dpr'] == 1, 'Render setup drifted')
        for key in {'land': ['pickMs', 'pointerUpToFrameMs'], 'close': ['dragToFrameMs'],
                    'broadside': ['KeyJToFrameMs'], 'boarding': ['SpaceToFrameMs']}.get(case, []):
            check(key in result['metrics'], 'Missing input measurement ' + key)
        if args.screens:
            page.screenshot(path=args.screens / (case + '.png'))
        check(not errors and not page.query_selector('#errbox'), f'Browser errors {errors[:3]}')
        check(result['changes'][0]['quality'].lower() == args.quality or args.adaptive, 'Wrong starting preset')
        check(result['fps'] and result['metrics']['frameMs']['samples'] > 0, 'No frame intervals')
        check(args.adaptive or (len(result['changes']) == 1 and result['changes'][0]['locked']),
              'Unexpected quality or resolution change')
        if len(transitions) >= 4:
            after = [r['resources'] for r in transitions[1:]]
            result['growing'] = [key for key in after[0] if after[0][key] is not None and
                                 all(a[key] < b[key] for a,b in zip(after,after[1:]))]
        result['missing'] = sorted(url.removeprefix(base) for url in missing)
        check(args.software or not missing, f'Missing assets {result["missing"][:3]}')
        return result
    except Exception as error:
        raise RuntimeError(f'{error} {errors[:2]}') from error
    finally:
        if not page.is_closed():
            page.unroute_all(behavior='ignoreErrors')
            page.close()


def compare(report, previous):
    check(previous['config'] == report['config'], 'Cannot compare different benchmark settings')
    diffs = {}
    for name, run in report['runs'].items():
        old = previous['runs'][name]
        check(run['adapter'] == old['adapter'] and run['changes'][0] == old['changes'][0]
              and run['missing'] == old['missing'], 'Cannot compare different adapters, assets or render sizes')
        diffs[name] = {k: run['metrics']['frameMs'][k] - old['metrics']['frameMs'][k]
                       for k in ('median','p95','p99','max')}
    return diffs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--case', choices=CASES, action='append')
    parser.add_argument('--backend', choices=('webgl','webgpu'), default='webgl')
    parser.add_argument('--suite', choices=PRESETS, default='quick')
    parser.add_argument('--quality', choices=('high','medium','low'), default='high')
    parser.add_argument('--cycles', type=int, help='Override port round trips')
    parser.add_argument('--seed', type=int, default=12345)
    parser.add_argument('--width', type=int, default=1280)
    parser.add_argument('--height', type=int, default=720)
    parser.add_argument('--software', action='store_true')
    parser.add_argument('--adaptive', action='store_true')
    parser.add_argument('--screens', type=Path)
    parser.add_argument('--out', type=Path, default=Path('bench.json'))
    parser.add_argument('--baseline', type=Path)
    parser.add_argument('--fail-percent', type=float)
    args = parser.parse_args()
    if args.cycles is not None and args.cycles < 1:
        parser.error('Use at least one port round trip')
    if args.fail_percent is not None and (not args.baseline or args.adaptive or args.software):
        parser.error('--fail-percent requires a locked hardware run and --baseline')
    if args.screens:
        args.screens.mkdir(parents=True, exist_ok=True)
    handler = functools.partial(Server, directory=str(Path(__file__).parent / 'browser-dist'))
    flags = ['--enable-precise-memory-info', '--disable-dev-shm-usage']
    if args.software:
        flags += ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
        if args.backend == 'webgpu':
            flags += ['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-webgpu-adapter=swiftshader']
    report = {'config': {k:v for k,v in vars(args).items() if k not in
                         ('case','out','baseline','screens','fail_percent')}, 'runs': {}, 'errors': {}}
    start = time.monotonic()
    with http.server.ThreadingHTTPServer(('127.0.0.1',0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        base = f'http://127.0.0.1:{server.server_port}/'
        browser = pw.chromium.launch(executable_path=os.getenv('CHROME_BIN'), args=flags)
        report['config'].update(browser=browser.version, screenshots=bool(args.screens))
        for case in args.case or CASES:
            try:
                run = scenario(browser, base, case, args)
                report['runs'][case] = run
                print(case, run['adapter']['renderer'], run['metrics']['frameMs'], run.get('growing', []), flush=True)
            except Exception as error:
                report['errors'][case] = str(error)[:700]
                print(case, report['errors'][case], file=sys.stderr, flush=True)
        browser.close()
        server.shutdown()
    report['elapsedSec'] = time.monotonic() - start
    if args.baseline:
        check(args.out.resolve() != args.baseline.resolve(), 'Choose a different --out path to preserve your baseline')
        previous = json.loads(args.baseline.read_text())
        report['deltaMs'] = compare(report, previous)
        print('Frame time changes (ms)', report['deltaMs'])
        if args.fail_percent is not None:
            for name, diff in report['deltaMs'].items():
                old = previous['runs'][name]['metrics']['frameMs']
                if min(old['samples'], report['runs'][name]['metrics']['frameMs']['samples']) < 100:
                    report['errors'][name] = 'Too few samples for a p99 gate. Use --suite full.'
                    continue
                for key in ('median','p99','max'):
                    if diff[key] > old[key] * args.fail_percent / 100:
                        report['errors'][f'{name}.{key}'] = f'Exceeded budget by {diff[key]:.2f} ms vs baseline'
    args.out.write_text(json.dumps(report, indent=2) + '\n')
    return int(bool(report['errors']))


if __name__ == '__main__':
    sys.exit(main())
