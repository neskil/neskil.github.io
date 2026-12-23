# The tall pale grass left standing at Mariestad, off Lantmäteriet's 2024-05-17
# aerial (CC BY 4.0) → "hay" in tools/traces/mariestad-land.json. By colour,
# inside patches outlined by hand: the paths, the felled wood and the car parks
# are as pale. usage: python3 -I make-hay.py photo.png photo.json [look.png]
#   the photo: trace-kit/mosaic.py mariestad 427000 6506300 429000 6508100 --year 2024
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from skimage import measure
Image.MAX_IMAGE_PIXELS = None
im = Image.open(sys.argv[1]).convert('RGB'); J = json.load(open(sys.argv[2])); W, H = round(im.width * J['R']), round(im.height * J['R'])
rgb = np.asarray(im.resize((W, H), Image.BOX), np.float32); r, g, b = (nd.gaussian_filter(rgb[..., i], 1.3) for i in range(3)); L = (r + g + b) / 3
# Last four digits of E and N.
AREAS = [[(7935, 6990), (8000, 7005), (8085, 7003), (8108, 6985), (8100, 6962), (8060, 6935), (8045, 6895), (8030, 6890), (8035, 6980)],
         [(8030, 6955), (8110, 6955), (8200, 6995), (8185, 6975), (8110, 6935), (8070, 6925)],
         [(7840, 6900), (8010, 6888), (8110, 6905), (8130, 6870), (8160, 6780), (8140, 6770), (8060, 6820), (7990, 6845), (7965, 6870), (7850, 6875)],
         [(7700, 6552), (7800, 6612), (7828, 6608), (7815, 6530), (7790, 6520), (7730, 6528)],
         [(8425, 7230), (8452, 7232), (8456, 7120), (8425, 7110)], [(8180, 6970), (8290, 7010), (8240, 6950), (8180, 6905)], [(8020, 6705), (8195, 6705), (8195, 6655), (8010, 6655)],
         # The island in 16, the slope below 17's tee, and the strips by 2.
         [(7880, 6968), (7905, 6978), (7960, 6980), (7990, 7000), (7990, 6972), (7950, 6950), (7920, 6938), (7892, 6945)],
         [(7940, 6872), (7985, 6850), (8060, 6815), (8110, 6790), (8130, 6770), (8110, 6765), (8050, 6795), (7990, 6825), (7945, 6860)],
         [(8436, 7232), (8468, 7248), (8462, 7205), (8445, 7110), (8425, 7110)], [(8372, 7185), (8382, 7195), (8392, 7150), (8390, 7125), (8376, 7150)]]
# Not grass: the green waste and the stores north-west of 7's green.
NOT = [[(8098, 6868), (8145, 6885), (8165, 6780), (8150, 6768), (8100, 6790), (8078, 6815)]]
mask = Image.new('1', (W, H)); d = ImageDraw.Draw(mask)
for p in AREAS: d.polygon([(e + 420000 - J['E0'], J['N1'] - n - 6500000) for e, n in p], fill=1)
for p in NOT: d.polygon([(e + 420000 - J['E0'], J['N1'] - n - 6500000) for e, n in p], fill=0)
m = np.asarray(mask) & (L > 78) & (g - r < 13) & (L < 160)
m = nd.binary_opening(nd.binary_closing(m, iterations=3), iterations=2) & np.asarray(mask)
lab, n = nd.label(m); m = np.isin(lab, 1 + np.flatnonzero(nd.sum(m, lab, range(1, n + 1)) >= 120))
rings = []
# A ring cannot have a hole in it, so the ground is cut into squares.
for y0 in range(0, H, 60):
    for x0 in range(0, W, 60):
        t = np.zeros((63, 63), bool); q = m[y0:y0 + 61, x0:x0 + 61]; t[1:1 + q.shape[0], 1:1 + q.shape[1]] = q
        for c in measure.find_contours(t.astype(float), 0.5) if t.any() else []:
            c = measure.approximate_polygon(c, 0.8); s = 0.5 * np.sum(c[:-1, 1] * c[1:, 0] - c[1:, 1] * c[:-1, 0])
            if len(c) > 3 and abs(s) > 12: rings.append((s, [[round(J['E0'] + x + x0 - 0.5, 1), round(J['N1'] - (y + y0 - 0.5), 1)] for y, x in c[:-1]]))
sign = np.sign(max(rings, key=lambda q: abs(q[0]))[0])
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'traces', 'mariestad-land.json'); doc = json.load(open(out))
doc['source'] = "The shore © OpenStreetMap contributors; the long grass off Lantmäteriet's 2024-05-17 aerial photo (CC BY 4.0). By trace-kit/mariestad"
doc['hay'] = [p for s, p in rings if s * sign > 0]
open(out, 'w').write('{' + ',\n'.join(json.dumps(k) + ': ' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) for k, v in doc.items()) + '}\n')
print(len(doc['hay']), 'rings', int(m.sum()), 'm2')
if len(sys.argv) > 3:
    s = Image.fromarray(rgb.astype(np.uint8)); d = ImageDraw.Draw(s)
    for p in doc['hay']: d.polygon([(e - J['E0'], J['N1'] - n) for e, n in p], outline='yellow')
    s.crop((500, 500, 1600, 1700)).save(sys.argv[3])
