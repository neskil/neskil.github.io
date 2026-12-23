# The pale tall grass left standing between a course's mown strips, off
# Lantmäteriet's April aerial, when only what is mown is green. Out: rings of
# SWEREF 99 TM metres [E, N] in tools/traces/<club>-land.json, which
# bake-scenery.mjs reads. (land-use.py does the same for a photo from the summer.)
# usage: python3 -I straw.py <club> photo.png [photo2.png] [look=out.png]
#   the photo: cogwin.py at level 1 over the club's frame (both 2026-04-23):
#   sonnertorp  N 6255320..6256290, tile 62550_3600 over E 361880..362500 and,
#               as photo2, tile 62550_3625 from there to 362895
#   bastad      E 363440..364390, N 6255280..6256550, tile 62550_3625
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from skimage import measure
club = sys.argv[1]
files = [a for a in sys.argv[2:] if '=' not in a]; look = [a[5:] for a in sys.argv[2:] if a.startswith('look=')]
J = json.load(open(files[0] + '.json')); parts = [Image.open(p).convert('RGB') for p in files]
im = Image.new('RGB', (sum(p.width for p in parts), parts[0].height))
for k, p in enumerate(parts): im.paste(p, (sum(q.width for q in parts[:k]), 0))
E0, N1 = J['E0'], J['N1']
W, H = round(im.width * J['res']), round(im.height * J['res'])          # a pixel a metre
rgb = np.asarray(im.resize((W, H), Image.BOX), np.float32)
r, g, b = (nd.gaussian_filter(rgb[..., i], 1.0) for i in range(3)); L = (r + g + b) / 3
# Each course inside its outer walls; the fields round it are `FIELDS` in bake-scenery.mjs.
OUT = {'sonnertorp': [(362037, 6255865), (362052, 6255893), (362161, 6256079), (362225, 6256082), (362286, 6256079), (362305, 6256175), (362379, 6256154), (362411, 6256146),
                   (362579, 6256096), (362568, 6255980), (362702, 6255960), (362680, 6255785), (362648, 6255714), (362635, 6255676), (362673, 6255650), (362705, 6255529), (362597, 6255471),
                   (362443, 6255497), (362334, 6255513), (362187, 6255610), (362126, 6255644), (362161, 6255817), (362040, 6255834), (361982, 6255842)],
       'bastad': [(363549, 6255933), (363651, 6255971), (363731, 6256045), (363785, 6256192), (363881, 6256275), (363952, 6256358), (364041, 6256384), (364125, 6256419), (364157, 6256346), (364214, 6256243), (364265, 6256141), (364195, 6256045), (364118, 6255987), (364009, 6255920), (363939, 6255891), (364009, 6255827), (364029, 6255750), (364070, 6255590), (364086, 6255526), (364016, 6255424), (363952, 6255469), (363798, 6255494), (363721, 6255462), (363696, 6255418), (363651, 6255430), (363568, 6255872)]}
m = Image.new('1', (W, H)); ImageDraw.Draw(m).polygon([(e - E0, N1 - n) for e, n in OUT[club]], fill=1)
# Straw is grey-yellow; roads, roofs and the car park are grey-blue, sand is
# brighter, and a bare wood is as brown but speckled with its own shadows.
# Per club: [darkest, most green over red, least red over blue, most speckle].
RULE = {'sonnertorp': (113, 8, 4, 99), 'bastad': (98, 15.5, -5.2, 7)}[club]
grey = rgb.mean(2); mean = nd.uniform_filter(grey, 7); speck = np.sqrt(np.maximum(0, nd.uniform_filter(grey * grey, 7) - mean * mean))
straw = np.asarray(m) & (L > RULE[0]) & (g - r < RULE[1]) & (r - b > RULE[2]) & (speck < RULE[3]) & (L < 172)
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
doc = {'source': "Read off Lantmäteriet's aerial photo of 2026-04-23 (CC BY 4.0) by trace-kit/straw.py", 'hay': [p for s, p in rings if s * sign > 0], 'rock': []}
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'traces', club + '-land.json')
open(out, 'w').write('{' + ',\n'.join(json.dumps(k) + ': ' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) for k, v in doc.items()) + '}\n')
print(len(doc['hay']), 'rings', int(straw.sum()), 'm2', os.path.getsize(out), 'bytes')
if look:
    s = Image.fromarray(rgb.astype(np.uint8)); d = ImageDraw.Draw(s)
    for p in doc['hay']: d.polygon([(e - E0, N1 - n) for e, n in p], outline='yellow')
    s.save(look[0])
