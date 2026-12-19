import sys, os
from PIL import Image, ImageDraw
old, new, out = sys.argv[1:4]; views = sys.argv[4].split(',') if len(sys.argv) > 4 else sorted(f[:-4] for f in os.listdir(new) if f.endswith('.png'))
os.makedirs(out, exist_ok=True)
for v in views:
    a = Image.open(f'{old}/{v}.png').convert('RGB') if os.path.exists(f'{old}/{v}.png') else Image.new('RGB', (1280, 720))
    b = Image.open(f'{new}/{v}.png').convert('RGB'); w, h = 800, 450
    c = Image.new('RGB', (w * 2 + 8, h + 30), (20, 20, 20)); c.paste(a.resize((w, h)), (0, 30)); c.paste(b.resize((w, h)), (w + 8, 30))
    d = ImageDraw.Draw(c); d.text((8, 8), f'{v}: before', fill=(255, 255, 255)); d.text((w + 16, 8), f'{v}: after', fill=(255, 255, 255)); c.save(f'{out}/{v}.png')
print('ok', len(views))
