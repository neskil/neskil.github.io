# The pale tall grass left standing between Sönnertorp's mown strips, off
# Lantmäteriet's 2026-04-23 aerial (green is what is mown). Out: rings of
# SWEREF 99 TM metres [E, N] in tools/traces/sonnertorp-land.json, which
# bake-scenery.mjs reads.
# usage: python3 -I make-land.py west.png east.png [look.png]
#   the photo: cogwin.py at level 1 over N 6255320..6256290, tile 62550_3600
#   from E 361880 to 362500 and tile 62550_3625 from there to 362895.
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from skimage import measure
a, b = (Image.open(p).convert('RGB') for p in sys.argv[1:3])
J = json.load(open(sys.argv[1] + '.json'))
im = Image.new('RGB', (a.width + b.width, a.height)); im.paste(a, (0, 0)); im.paste(b, (a.width, 0))
E0, N1 = J['E0'], J['N1']
W, H = round(im.width * J['res']), round(im.height * J['res'])          # a pixel a metre
rgb = np.asarray(im.resize((W, H), Image.BOX), np.float32)
r, g, b = (nd.gaussian_filter(rgb[..., i], 1.0) for i in range(3)); L = (r + g + b) / 3
# The course inside its outer walls; the fields round it are `FIELDS` in bake-scenery.mjs.
OUT = [(362037, 6255865), (362052, 6255893), (362161, 6256079), (362225, 6256082), (362286, 6256079), (362305, 6256175), (362379, 6256154), (362411, 6256146),
       (362579, 6256096), (362568, 6255980), (362702, 6255960), (362680, 6255785), (362648, 6255714), (362635, 6255676), (362673, 6255650), (362705, 6255529), (362597, 6255471),
       (362443, 6255497), (362334, 6255513), (362187, 6255610), (362126, 6255644), (362161, 6255817), (362040, 6255834), (361982, 6255842)]
m = Image.new('1', (W, H)); ImageDraw.Draw(m).polygon([(e - E0, N1 - n) for e, n in OUT], fill=1)
# Straw is grey-yellow; roads, roofs and the car park are grey-blue, sand is brighter.
straw = np.asarray(m) & (L > 113) & (g - r < 8) & (r - b > 4) & (L < 172)
straw = nd.binary_opening(nd.binary_closing(straw, iterations=2), iterations=2)
lab, n = nd.label(straw); size = nd.sum(straw, lab, range(1, n + 1)); straw = np.isin(lab, 1 + np.flatnonzero(size >= 90))
rings = []
# A ring cannot have a hole in it, so the ground is cut into squares.
for y0 in range(0, H, 60):
    for x0 in range(0, W, 60):
        t = np.zeros((63, 63), bool); q = straw[y0:y0 + 61, x0:x0 + 61]; t[1:1 + q.shape[0], 1:1 + q.shape[1]] = q
        for c in measure.find_contours(t.astype(float), 0.5) if t.any() else []:
            c = measure.approximate_polygon(c, 0.8); s = 0.5 * np.sum(c[:-1, 1] * c[1:, 0] - c[1:, 1] * c[:-1, 0])
            if len(c) > 3 and abs(s) > 12: rings.append((s, [[round(E0 + x + x0 - 0.5, 1), round(N1 - (y + y0 - 0.5), 1)] for y, x in c[:-1]]))
sign = np.sign(max(rings, key=lambda q: abs(q[0]))[0])
doc = {'source': "Read off Lantmäteriet's aerial photo of 2026-04-23 (CC BY 4.0) by trace-kit/sonnertorp/make-land.py", 'hay': [p for s, p in rings if s * sign > 0], 'rock': []}
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'traces', 'sonnertorp-land.json')
open(out, 'w').write('{' + ',\n'.join(json.dumps(k) + ': ' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) for k, v in doc.items()) + '}\n')
print(len(doc['hay']), 'rings', int(straw.sum()), 'm2', os.path.getsize(out), 'bytes')
if len(sys.argv) > 3:
    s = Image.fromarray(rgb.astype(np.uint8)); d = ImageDraw.Draw(s)
    for p in doc['hay']: d.polygon([(e - E0, N1 - n) for e, n in p], outline='yellow')
    s.save(sys.argv[3])
