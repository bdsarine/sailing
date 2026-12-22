#!/usr/bin/env python3
"""Film one of the raid's men on a bare floor, given the raid's kind of orders, and measure how his feet slide.
    tools/men/film.py OUT.mp4 [--script move|fight] [--port 5199] [--view side,high] [--secs 15] [--fps 30] [--look pirate_jerkin]
A vite server of the build to film must be running on --port. Several ports (5198,5199) are filmed one above the other."""
import argparse, base64, json, math, os, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright
p = argparse.ArgumentParser(); a = p.add_argument
a('out'); a('--script', default='move'); a('--port', default='5199'); a('--view', default='side'); a('--secs', type=float, default=15); a('--fps', type=int, default=30); a('--look', default='pirate_jerkin'); a('--size', default='640x360'); a('--names', default=''); a('--grade', type=float, default=0); a('--cross', type=float, default=0); a('--set', default=''); a('--raised', action='store_true'); a('--seed', type=int, default=3)
o = p.parse_args(); W, H = map(int, o.size.split('x')); here = os.path.dirname(os.path.abspath(__file__))
PAGE = f'<!doctype html><body style="margin:0"><div id=load></div><canvas id=c width={W} height={H}></canvas></body>'
VIEW = {'side': (-math.pi / 2, 1.38, 5.2), 'front': (.15, 1.35, 5.2), 'high': (-math.pi / 2 - .5, .75, 9), 'game': (-math.pi / 2 - .5, .85, 26)}
tmp = tempfile.mkdtemp(); ports = o.port.split(','); views = o.view.split(','); n = int(o.secs * o.fps)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    for port in ports:
        g = b.new_page(viewport=dict(width=W, height=H)); g.on('pageerror', lambda e: print('PE', str(e)[:300])); g.on('console', lambda m: m.type == 'error' and '404' not in m.text and print(m.text[:300]))
        g.route('**/stage.html*', lambda r: r.fulfill(body=PAGE, content_type='text/html')); g.route('**/stage.js', lambda r: r.fulfill(body=open(here + '/stage.js').read(), content_type='text/javascript'))
        g.goto(f'http://127.0.0.1:{port}/stage.html?webgl&noerode'); g.evaluate("async q => (await import('/stage.js')).stage(q)", dict(look=o.look, script=o.script, grade=o.grade, cross=o.cross, set=o.set, raised=o.raised, seed=o.seed))
        for i in range(n):
            g.evaluate('([k, dt]) => __st.step(k, dt)', [2, .5 / o.fps])
            for v in views:
                open(f'{tmp}/{port}_{v}_{i:04d}.jpg', 'wb').write(base64.b64decode(g.evaluate('v => __st.draw(...v)', list(VIEW[v])).split(',')[1]))
        L = g.evaluate('__st.log()'); slide = []; worst = []
        for foot in (0, 2):         # a heel or ball that is on the ground (within 3 cm) in two frames running should not have moved between them
            for q in (foot, foot + 1):
                for x, y in zip(L, L[1:]):
                    if x['feet'][q][1] < .03 and y['feet'][q][1] < .03: d = math.dist(x['feet'][q][::2], y['feet'][q][::2]) / (y['t'] - x['t']); slide.append(d); worst.append((round(d, 2), round(x['t'], 2), x['mode']))
        json.dump(L, open(f'{o.out}.{port}.log', 'w')); slide.sort(); worst.sort(reverse=True); print(port, 'sliding of a foot on the ground, m/s: mean %.3f median %.3f worst tenth %.2f' % (sum(slide) / len(slide), slide[len(slide) // 2], slide[int(len(slide) * .9)]), 'furthest from his man %.2f m' % max(x['e'] for x in L), worst[:1] + worst[40:41] + worst[120:121]); g.close()
    b.close()
cells = [f'{port}_{v}' for port in ports for v in views]; inp = sum([['-framerate', str(o.fps), '-i', f'{tmp}/{c}_%04d.jpg'] for c in cells], [])
names = o.names.split(',') if o.names else ['' for _ in ports]
import cv2, numpy as np
def sheet(t0, t1, k, path):      # the same moments of each, in rows
    rows = []
    for c in cells: rows.append(np.hstack([cv2.imread(f'{tmp}/{c}_{int((t0 + (t1 - t0) * i / (k - 1)) * o.fps):04d}.jpg')[:, W // 2 - H // 2 + 20:W // 2 + H // 2 - 20] for i in range(k)]))
    cv2.imwrite(path, np.vstack(rows))
vw = cv2.VideoWriter(o.out + '.raw.avi', cv2.VideoWriter_fourcc(*'MJPG'), o.fps, (W * len(views), H * len(ports)))
for i in range(n):
    im = np.vstack([np.hstack([cv2.imread(f'{tmp}/{port}_{v}_{i:04d}.jpg') for v in views]) for port in ports])
    for r, nm in enumerate(names): nm and cv2.putText(im, nm, (14, H * r + 30), cv2.FONT_HERSHEY_SIMPLEX, .8, (40, 40, 40), 2, cv2.LINE_AA)
    vw.write(im)
vw.release(); print('frames in', tmp)
json.dump(dict(tmp=tmp, cells=cells, W=W, H=H, fps=o.fps), open(o.out + '.json', 'w'))
