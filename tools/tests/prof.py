import asyncio, sys, time, json, collections
from playwright.async_api import async_playwright
Q = sys.argv[1]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader'])
        pg = await b.new_page(viewport={'width': 960, 'height': 540})
        cdp = await pg.context.new_cdp_session(pg)
        await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', {'interval': 2000}); await cdp.send('Profiler.start')
        t0 = time.time(); await pg.goto(f'http://localhost:5173/?webgl&{Q}#battle')
        marks = []
        for i in range(200):
            await pg.wait_for_timeout(1500)
            c = await pg.evaluate("document.getElementById('load').className + '|' + (window.__game ? 'g' : '')")
            if 'gone' in c: break
        print('loaded', round(time.time() - t0), 's', flush=True)
        prof = (await cdp.send('Profiler.stop'))['profile']
        nodes = {n['id']: n for n in prof['nodes']}; dt = collections.Counter()
        times = prof['timeDeltas']; samples = prof['samples']
        for sid, d in zip(samples, times): dt[sid] += d
        self_t = collections.Counter(); 
        for nid, us in dt.items():
            cf = nodes[nid]['callFrame']; self_t[(cf['functionName'] or '(anon)') + ' ' + cf['url'].split('/')[-1].split('?')[0] + ':' + str(cf['lineNumber'])] += us
        # inclusive per function
        parent = {}
        for n in prof['nodes']:
            for c in n.get('children', []): parent[c] = n['id']
        incl = collections.Counter()
        for nid, us in dt.items():
            seen = set(); x = nid
            while x is not None:
                cf = nodes[x]['callFrame']; k = (cf['functionName'] or '(anon)') + ' ' + cf['url'].split('/')[-1].split('?')[0] + ':' + str(cf['lineNumber'])
                if k not in seen: incl[k] += us; seen.add(k)
                x = parent.get(x)
        print('SELF'); [print(round(v/1e6,1), k) for k, v in self_t.most_common(22)]
        print('INCL'); [print(round(v/1e6,1), k) for k, v in incl.most_common(45) if 'node_modules' not in k or 'babylon' in k.lower()]
        await b.close()
asyncio.run(main())
