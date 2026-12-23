# What the ground is at Falsterbo, off Lantmäteriet's 2026-04-22 aerial: the
# beaches and blown sand, the heather, the reed marsh, the dune grass, and the
# line of the sea on both sides. Out: rings of SWEREF 99 TM metres [E, N] in
# tools/traces/falsterbo-land.json, which auto-course.mjs (sea) and
# bake-scenery.mjs (the rest) read.
# usage: python3 -I make-land.py photo.png photo.json [look.png]
#   the photo: cogwin.py at level 2 over E 361150..362480, N 6138900..6140820,
#   its two tiles one above the other; the json says {E0, N1, R}. Sand, heather
#   and straw are told by colour, inside areas outlined by hand here.
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from skimage import measure
im = Image.open(sys.argv[1]).convert('RGB'); J = json.load(open(sys.argv[2]))
W, H = round(im.width * J['R']), round(im.height * J['R'])          # a pixel a metre
rgb = np.asarray(im.resize((W, H), Image.BOX), np.float32)
r, g, b = (nd.gaussian_filter(rgb[..., i], 1.0) for i in range(3)); L = (r + g + b) / 3
K = W / 1300                        # the outlines below were read off a sheet 1300 wide
WEST = [(800, 0), (770, 60), (735, 110), (690, 190), (655, 265), (600, 375), (560, 450), (530, 520), (497, 590), (440, 690), (400, 745), (345, 815),
        (318, 900), (290, 990), (255, 1070), (225, 1150), (195, 1230), (170, 1310), (150, 1370), (130, 1450), (105, 1540), (85, 1610), (62, 1700), (45, 1780), (35, 1880)]
EAST = [(445, 1880), (480, 1830), (540, 1765), (600, 1705), (660, 1640), (720, 1570), (780, 1500), (850, 1430), (920, 1360), (980, 1310), (1050, 1265), (1120, 1210), (1200, 1160), (1300, 1100)]
MARSH = [(690, 560), (705, 515), (760, 440), (830, 330), (880, 220), (900, 130), (915, 75), (930, 40), (1085, 65), (1150, 85), (1100, 160), (1062, 200), (1045, 260), (1030, 330), (990, 420),
         (965, 470), (905, 500), (910, 525), (930, 560), (915, 610), (890, 640), (885, 700), (860, 720), (810, 740), (740, 745), (690, 740), (678, 700), (675, 660), (690, 600)]
REEDS = [[(480, 860), (500, 800), (520, 815), (545, 750), (585, 690), (605, 650), (590, 645), (560, 680), (520, 750), (480, 830)],
         [(395, 1120), (400, 1165), (350, 1290), (290, 1370), (240, 1440), (170, 1500), (185, 1520), (250, 1460), (320, 1370), (370, 1290), (420, 1170), (440, 1080), (425, 1075)]]
HEATH = [(385, 1335), (460, 1320), (560, 1340), (650, 1310), (720, 1335), (650, 1440), (560, 1520), (470, 1575), (380, 1550), (410, 1510)]
# Village, car parks, roofs and yards: nothing is read off these.
TOWN = [[(1130, 60), (1300, 0), (1300, 1090), (1180, 1090), (1090, 1125), (890, 1085), (880, 960), (960, 900), (960, 800), (1010, 640), (1080, 480), (1160, 160)],
        [(760, 1270), (830, 1070), (880, 1085), (880, 1200), (850, 1320), (760, 1340)], [(478, 1010), (600, 1040), (590, 1185), (478, 1185)]]
def area(p):
    m = Image.new('1', (W, H)); ImageDraw.Draw(m).polygon([(x * K, y * K) for x, y in p], fill=1); return np.asarray(m)
land = area(WEST + EAST + [(1301, 0)])
town = area(TOWN[0]) | area(TOWN[1]) | area(TOWN[2])
marsh = area(MARSH); reeds = area(REEDS[0]) | area(REEDS[1]); heathland = area(HEATH)
# The photo has a cyan cast: a grey thing reads some 8 greener than red.
wet = (L < 85) & (b - r > 16)
# The beach down to the water and a little out: wet sand and weed are as dark as turf.
shore = area(WEST + [(-200, 1880), (-200, 0)]) | area(EAST + [(1300, 1880)])
shore = nd.distance_transform_edt(~shore) < 16
shore |= nd.distance_transform_edt(shore | land) < 14
sand = (land & ~town & ~marsh & (L > 146)) | (shore & ~area(TOWN[0]))
heath = heathland & (L < 96) & (g - r < 12) & ~wet
reed = (marsh & ~nd.binary_opening(wet, iterations=2)) | (reeds & ~wet)
# The marsh is dark sedge and rush, and only its rim and the lobes by the channel are pale reed, as straw as the dunes.
pale = reed & (nd.gaussian_filter(L, 3) > 116)
reed &= ~pale
straw = land & ~town & ~marsh & ~reeds & ~sand & ~heath & (g - r < 5.5) & (L > 80)
def rings(m, close, open_, least, tol):
    m = nd.binary_opening(nd.binary_closing(np.pad(m, 2), iterations=close), iterations=open_)
    lab, n = nd.label(m); size = nd.sum(m, lab, range(1, n + 1)); m = np.isin(lab, 1 + np.flatnonzero(size >= least))
    holes, n = nd.label(~m); size = nd.sum(~m, holes, range(1, n + 1)); m |= np.isin(holes, 1 + np.flatnonzero(size < least))
    out = []
    # A ring cannot have a hole in it, so what is hollow is cut into strips.
    for y0 in range(0, m.shape[0], 60):
        s = np.zeros_like(m); s[y0:y0 + 63] = m[y0:y0 + 63]     # three metres over the next, or the seam shows as a line
        for x0 in range(0, m.shape[1], 60):
            t = np.zeros((65, 65), bool); q = s[y0:y0 + 63, x0:x0 + 63]; t[1:1 + q.shape[0], 1:1 + q.shape[1]] = q
            if not t.any(): continue
            for c in measure.find_contours(t.astype(float), 0.5):
                c = measure.approximate_polygon(c, tol)
                a = 0.5 * np.sum(c[:-1, 1] * c[1:, 0] - c[1:, 1] * c[:-1, 0])
                if len(c) > 3 and abs(a) > 14: out.append((a, [[round(J['E0'] + x + x0 - 3), round(J['N1'] - (y + y0 - 3))] for y, x in c[:-1]]))
    sign = np.sign(max(out, key=lambda q: abs(q[0]))[0])
    return [p for a, p in out if a * sign > 0]
def metres(p): return [[round(J['E0'] + x * K), round(J['N1'] - y * K)] for x, y in p]
doc = {'source': "Read off Lantmäteriet's aerial photo of 2026-04-22 (CC BY 4.0) by trace-kit/falsterbo/make-land.py",
       'coasts': [metres(WEST), metres(EAST)], 'hay': rings(straw, 3, 3, 500, 1.5) + rings(pale, 3, 2, 150, 1.2), 'rock': [],
       'sand': rings(sand, 2, 1, 120, 1.0), 'heath': rings(heath, 2, 1, 120, 1.2), 'reed': rings(reed, 2, 1, 200, 1.5)}
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'traces', 'falsterbo-land.json')
open(out, 'w').write('{' + ',\n'.join(json.dumps(k) + ': ' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) for k, v in doc.items()) + '}\n')
print({k: len(v) for k, v in doc.items()}, os.path.getsize(out))
if len(sys.argv) > 3:
    s = Image.fromarray(rgb.astype(np.uint8)); d = ImageDraw.Draw(s)
    for k, c in (('hay', 'yellow'), ('sand', 'white'), ('heath', 'magenta'), ('reed', 'orange')):
        for p in doc[k]: d.polygon([(e - J['E0'], J['N1'] - n) for e, n in p], outline=c)
    s.save(sys.argv[3])
