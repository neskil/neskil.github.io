# Scratch: plan of a baked club in game units (north up, west left).
# usage: plotclub.py raw.json out.png [k]
import json, sys
from PIL import Image, ImageDraw
r = json.load(open(sys.argv[1])); k = float(sys.argv[3]) if len(sys.argv) > 3 else 5
W, H = r['nx'] - 1, r['nz'] - 1
im = Image.new('RGB', (int(W * k), int(H * k)), (200, 215, 170)); d = ImageDraw.Draw(im)
P = lambda x, z: ((W - x) * k, (H - z) * k)
def circ(x, z, rad, fill=None, outline=None):
    X, Y = P(x, z); d.ellipse([X - rad * k, Y - rad * k, X + rad * k, Y + rad * k], fill=fill, outline=outline)
for f in r['fairways']: circ(f[0], f[1], f[2], fill=(120, 190, 90))
for p in r['ponds']:
    for l in p: circ(l[0], l[1], l[2], fill=(60, 120, 220))
for s in r['streams']:
    d.line([P(*q) for q in s['pts']], fill=(60, 120, 220), width=int(s['w'] * k))
for b in r['bunkers']:
    X, Y = P(b[1], b[2]); d.ellipse([X - b[3] * k, Y - b[4] * k, X + b[3] * k, Y + b[4] * k], fill=(235, 215, 150))
for t in r['trees']: circ(t[0], t[1], 0.35, fill=(20, 80, 30))
for h in r['holes']:
    g = h['green']; X, Y = P(g[0], g[1]); d.ellipse([X - g[2] * k, Y - g[3] * k, X + g[2] * k, Y + g[3] * k], fill=(60, 220, 90), outline=(0, 0, 0))
    d.line([P(*h['tee']), P(g[0], g[1])], fill=(255, 0, 0), width=1)
    circ(h['tee'][0], h['tee'][1], h['teeR'], outline=(0, 0, 255))
    X, Y = P(*h['tee']); d.text((X + 4, Y + 2), str(h['n']), fill=(0, 0, 160))
    X, Y = P(g[0], g[1]); d.text((X + 6, Y - 6), str(h['n']), fill=(160, 0, 0))
im.save(sys.argv[2]); print(im.size)
