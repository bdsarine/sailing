import asyncio, sys, collections
from playwright.async_api import async_playwright
Q = sys.argv[1] if len(sys.argv) > 1 else 'mow&fleet'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 960, 'height': 540})
        await pg.goto(f'http://localhost:5173/?webgl&{Q}#battle')
        for i in range(80):
            await pg.wait_for_timeout(2000)
            if 'gone' in (await pg.evaluate("(document.getElementById('load')||{className:'gone'}).className")): break
        await pg.wait_for_timeout(15000)
        cdp = await pg.context.new_cdp_session(pg)
        await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', {'interval': 500}); await cdp.send('Profiler.start')
        await pg.wait_for_timeout(25000)
        prof = (await cdp.send('Profiler.stop'))['profile']
        nodes = {n['id']: n for n in prof['nodes']}; parent = {}
        for n in prof['nodes']:
            for c in n.get('children', []): parent[c] = n['id']
        dt = collections.Counter()
        for sid, d in zip(prof['samples'], prof['timeDeltas']): dt[sid] += d
        total = sum(dt.values()); incl = collections.Counter(); selfc = collections.Counter()
        key = lambda cf: (cf['functionName'] or '(anon)') + ' ' + cf['url'].split('/')[-1].split('?')[0] + ':' + str(cf['lineNumber'] + 1)
        for nid, us in dt.items():
            selfc[key(nodes[nid]['callFrame'])] += us; seen = set(); x = nid
            while x is not None:
                k = key(nodes[x]['callFrame'])
                if k not in seen: incl[k] += us; seen.add(k)
                x = parent.get(x)
        print('total s', round(total / 1e6, 1))
        print('INCL (our files)'); [print(f'{v/total*100:5.1f}%', k) for k, v in incl.most_common(200) if '.ts:' in k and 'node_modules' not in k][:28]
        print('SELF'); [print(f'{v/total*100:5.1f}%', k) for k, v in selfc.most_common(14)]
        await b.close()
asyncio.run(main())
