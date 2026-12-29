# Joins the ground patches of a club's traces/<club>-land.json that a tool cut
# into 60 m squares (a ring cannot have a hole in it): one outline a patch, that
# goes in to each hole and back out along the same line. The game softens every
# outline, so each cut showed as a green line in the straw and the dune sand,
# and Falsterbo lay in a grid (v1.586.0). Run it after straw.py, april-hay.py
# and falsterbo/make-land.py, then bake-scenery.mjs.
# usage: python3 -I untile.py <club>...
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from skimage import measure

HERE = os.path.dirname(os.path.abspath(__file__))
R = 0.5             # metres a pixel
HOLE = 40           # m²: a smaller one is filled


def area(p):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1]))) / 2


def joined(outer, holes):
    holes = list(holes)
    while holes:
        o = np.array(outer)
        near = []
        for k, h in enumerate(holes):
            q = np.array(h)
            d = np.hypot(o[:, None, 0] - q[None, :, 0], o[:, None, 1] - q[None, :, 1])
            i, j = np.unravel_index(d.argmin(), d.shape)
            near.append((d[i, j], k, int(i), int(j)))
        _, k, i, j = min(near)
        h = holes.pop(k)
        outer = outer[:i + 1] + h[j:] + h[:j + 1] + outer[i:]
    return outer


def merge(polys):
    P = [np.array(p, float) for p in polys]
    x0, y0 = min(p[:, 0].min() for p in P) - 5, min(p[:, 1].min() for p in P) - 5
    W, H = (int((max(p[:, i].max() for p in P) + 5 - o) / R) for i, o in ((0, x0), (1, y0)))
    m = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(m)
    for p in P:
        d.polygon([((x - x0) / R, (y - y0) / R) for x, y in p], fill=1)
    m = nd.binary_closing(np.pad(np.asarray(m) > 0, 4), iterations=2)[4:-4, 4:-4]
    lab, n = nd.label(m)
    out = []
    for i, box in enumerate(nd.find_objects(lab)):
        part = np.pad(lab[box] == i + 1, 3)
        oy, ox = box[0].start - 3, box[1].start - 3
        cut = [measure.approximate_polygon(c, 0.8 / R)[:-1] for c in measure.find_contours(nd.gaussian_filter(part.astype(float), 1), 0.5)]
        cut = sorted(([[round(float((x + ox + 0.5) * R + x0), 1), round(float((y + oy + 0.5) * R + y0), 1)] for y, x in c] for c in cut if len(c) > 2), key=area, reverse=True)
        if cut and area(cut[0]) > 14:
            out.append(joined(cut[0], [h for h in cut[1:] if area(h) >= HOLE]))
    return out


for club in sys.argv[1:]:
    path = os.path.join(HERE, '..', 'traces', f'{club}-land.json')
    doc = json.load(open(path))
    was = os.path.getsize(path)
    for k in ('hay', 'sand', 'heath', 'reed'):
        if doc.get(k):
            n, a = len(doc[k]), sum(map(area, doc[k]))
            doc[k] = merge(doc[k])
            print(club, k, n, 'patches to', len(doc[k]), f'{a:.0f} m² to {sum(map(area, doc[k])):.0f}')
    with open(path, 'w') as f:
        f.write('{' + ',\n'.join(json.dumps(k) + ': ' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) for k, v in doc.items()) + '}\n')
    print(club, was // 1024, 'KB to', os.path.getsize(path) // 1024)
