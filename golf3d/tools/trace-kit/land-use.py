# The long grass and the bare rock round a course, off the aerial photo: what is
# open ground, and not mown, not wood, not water, path, field or garden. What is
# mown comes from OSM (`golf=rough`); for a club that has none there, `by=grain`
# tells it by its look instead: from the air, long grass is grainy at a third of
# a metre and mown grass is smooth (Landeryd: 5 to 10 against 2 to 4). Out: rings of SWEREF 99 TM
# metres [E, N] in tools/traces/<club>-land.json, which bake-scenery.mjs reads.
# usage: python3 -I land-use.py <club> [by=grain] [east=1.5] [north=0] [mown=9] [rock=75] [least=16] [look=out.png]
#   mosaic.py <club> and bake-scenery.mjs <club> first: this reads their caches.
#   east, north: how far OSM lies off the photo, taken off again here.
# Look at look=…: the limits below fit a flight in late May, and a clearing or
# a building site comes out as rock (NOT holds the ones Åda's photo had).
import json, math, os, re, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from skimage import measure

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from sweref import to_sweref

Image.MAX_IMAGE_PIXELS = None
club = sys.argv[1]
opt = dict(a.split('=', 1) for a in sys.argv[2:])
DE, DN = float(opt.get('east', 1.5)), float(opt.get('north', 0))
NOT = {'ada': [(647437, 6535173, 25), (646263, 6535266, 40), (646243, 6535272, 25), (645946, 6534954, 90),
               (647616, 6535087, 25), (646146, 6535139, 30), (646175, 6535149, 20), (647392, 6535149, 30)],
       # The recycling yard, the greenkeepers' yard, the range and the village.
       'loftahammar': [(600192, 6420150, 62), (600342, 6420217, 26), (600690, 6420025, 20), (600360, 6420130, 22), (600545, 6419815, 105), (600450, 6419760, 60), (600665, 6419800, 45), (600685, 6419900, 40), (600775, 6419985, 70)]}
# Lawns and yards that `by=grain` takes for long grass: [E, N, metres].
TENDED = {'vesterby': [(539262, 6456000, 82), (539190, 6455925, 50), (539370, 6456110, 65)]}
# Long grass outlined by hand [metres in the mosaic], where the photo's dry
# spell has bleached the mown rough to the same colour.
HAY = {
    # The rough hollows of 2020, the last year it was mown (mosaic.py --year 2020).
    'appelgarden': [[(449, 420), (470, 411), (488, 410), (491, 426), (485, 443), (491, 465), (476, 464), (465, 449), (451, 439)], [(230, 610), (270, 613), (323, 616), (324, 636), (297, 638), (243, 628)], [(227, 586), (236, 553), (260, 549), (291, 559), (338, 573), (351, 582), (338, 601), (297, 597), (257, 591)], [(167, 545), (196, 540), (222, 538), (182, 557), (162, 563)], [(485, 654), (500, 659), (505, 682), (493, 676)]],
    'loftahammar': [[(1353, 344), (1378, 342), (1386, 356), (1384, 385), (1370, 396), (1356, 388)],     # either side of 7's tees
                    [(1412, 328), (1432, 326), (1455, 342), (1470, 385), (1466, 412), (1448, 414), (1425, 392), (1412, 360)],
                    # Under the solar panels.
                    [(1471, 636), (1500, 632), (1512, 650), (1522, 668), (1533, 690), (1545, 705), (1555, 725), (1566, 742), (1545, 748), (1530, 733), (1515, 712), (1500, 690), (1488, 672), (1484, 655)]],
    'atvidaberg': [[(361, 504), (409, 496), (425, 540), (408, 570), (380, 575), (365, 545)],     # right of 5
                   [(140, 185), (205, 168), (300, 235), (325, 275), (375, 335), (392, 385), (340, 330), (250, 285), (165, 222)],     # behind 6's tee
                   [(867, 1242), (880, 1240), (905, 1263), (866, 1255)], [(867, 1279), (917, 1276), (905, 1300), (900, 1318), (868, 1318)]],     # between 14 and 15
}
AUTO = os.path.join(tempfile.gettempdir(), 'golf3d-auto')
J = json.load(open(f'{AUTO}/photo/{club}.json'))
im = Image.open(f'{AUTO}/photo/{club}.png').convert('RGB')
W, H = round(im.size[0] * J['R']), round(im.size[1] * J['R'])          # a pixel a metre
small = im.resize((W, H), Image.BOX)
rgb = np.asarray(small, np.float32)
r, g, b = (nd.gaussian_filter(rgb[..., i], 1.2) for i in range(3))
L, raw = (r + g + b) / 3, rgb.mean(2)
tex = np.sqrt(np.maximum(nd.uniform_filter(raw ** 2, 7) - nd.uniform_filter(raw, 7) ** 2, 0))

xml = open(f'{AUTO}/scenery/{club}.osm').read()
node = {m[1]: (float(m[2]), float(m[3])) for m in re.finditer(r'<node id="(\d+)"[^>]*?lat="([-\d.]+)" lon="([-\d.]+)"', xml)}
ways = []
for m in re.finditer(r'<way id="\d+"[^>]*>([\s\S]*?)</way>', xml):
    tags = dict(re.findall(r'<tag k="([^"]*)" v="([^"]*)"', m[1]))
    line = []
    for ref in re.findall(r'<nd ref="(\d+)"', m[1]):
        if ref in node:
            n, e = to_sweref(*node[ref])
            line.append((e - J['E0'] - DE, J['N1'] - n - DN))
    if len(line) > 1:
        ways.append((tags, line))


def drawn(test, wide=0):
    """Every way `test` gives a width for, filled if it is a ring."""
    m = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(m)
    for t, l in ways:
        w = test(t)
        if w is None:
            continue
        if l[0] == l[-1] and len(l) > 3 and not t.get('highway'):
            d.polygon(l, fill=255)
        if w + wide:
            d.line(l, fill=255, width=w + wide)
    return np.asarray(m) > 0


ROAD = {'secondary': 12, 'tertiary': 10, 'residential': 8}
mown = drawn(lambda t: 0 if t.get('golf') in ('rough', 'fairway', 'green', 'tee') else None)
# A club traced by eye has no mown rough in OSM: what its trace holds, and the
# strip mown round that. `mown=` is the strip's width in metres.
TRACE = os.path.join(HERE, '..', 'traces', f'{club}.json')
traced = not mown.any() and os.path.exists(TRACE)
if traced:
    doc = json.load(open(TRACE))
    m = Image.new('L', (W, H), 0)
    for k in ('green', 'fairway', 'tee', 'bunker'):
        for ring in doc[k]:
            ImageDraw.Draw(m).polygon([(e - J['E0'], J['N1'] - n) for n, e in (to_sweref(*p) for p in ring)], fill=255)
    mown = nd.binary_dilation(np.asarray(m) > 0, iterations=int(opt.get('mown', 9)))
wet = drawn(lambda t: 0 if t.get('natural') == 'water' or t.get('golf') == 'water_hazard' else None)
sand = drawn(lambda t: 5 if t.get('golf') == 'bunker' or t.get('natural') == 'sand' else None)
if os.path.exists(TRACE):
    m = Image.new('L', (W, H), 0)
    for ring in json.load(open(TRACE)).get('bunker', []):
        ImageDraw.Draw(m).polygon([(e - J['E0'], J['N1'] - n) for n, e in (to_sweref(*p) for p in ring)], fill=255)
    sand |= np.asarray(m) > 0
crop = drawn(lambda t: 0 if t.get('landuse') == 'farmland' else None)
made = drawn(lambda t: ROAD.get(t.get('highway'), 4) if t.get('highway') or t.get('golf') == 'cartpath' else 12 if t.get('building') else 2 if t.get('amenity') == 'parking' else None)

open_ = (nd.gaussian_filter(L, 2) > 84) & (nd.gaussian_filter(tex, 2) < 13)
open_ = nd.binary_opening(nd.binary_closing(open_, iterations=2), iterations=3)
far = nd.distance_transform_edt(~mown)
if opt.get('by') == 'grain':
    # What is played, off the baked club, for how far out to look.
    js = open(os.path.join(HERE, '..', '..', 'js', f'club-{club}.js')).read()
    club_ = json.loads(re.search(r'var raw = (\{.*\});?\n', js)[1])
    fr, play = club_['frame'], Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(play)

    def px(x, z):
        return fr['e'] - x * fr['m'] - J['E0'], J['N1'] - fr['n'] - z * fr['m']

    for q in [(*h['tee'], h['teeR']) for h in club_['holes']] + [(*h['green'][:2], max(h['green'][2:4])) for h in club_['holes']] + [f[:3] for f in club_['fairways']]:
        (x, y), m = px(q[0], q[1]), q[2] * fr['m']
        d.ellipse([x - m, y - m, x + m, y + m], fill=255)
    mown = np.asarray(play) > 0
    far = nd.distance_transform_edt(~mown)
    fine = np.asarray(im.convert('L'), np.float32)
    grain = nd.gaussian_filter(np.asarray(Image.fromarray(np.abs(fine - nd.uniform_filter(fine, 5))).resize((W, H), Image.BOX)), 2.5)
    soft = [nd.gaussian_filter(rgb[..., i], 2.5) for i in range(3)]
    Ls = sum(soft) / 3
    wood = nd.binary_dilation(nd.binary_opening((Ls < 74) & (grain > 4)), iterations=2)
    homes = nd.binary_dilation(drawn(lambda t: 0 if t.get('building') else None), iterations=14)
    hay = (Ls > 74) & (Ls < 135) & (grain > 4.7) & (soft[2] < 0.93 * soft[1]) & ~wood
    hay = nd.binary_opening(nd.binary_closing(hay, iterations=2), iterations=3) & (far < 130) & (far > 2) & ~homes
    rail = drawn(lambda t: 14 if t.get('railway') else None)
    hay &= ~rail & ~nd.binary_dilation(wet, iterations=2) & ~nd.binary_dilation(made, iterations=1) & ~crop & ~nd.binary_dilation(sand, iterations=6)
    # None round a tee or on the way out from it: knee-high grass hides the
    # shot from an eye that is no higher than the golfer's.
    clear = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(clear)
    for i, h in enumerate(club_['holes']):
        p0, p1, m = px(*h['tee']), px(*((club_.get('aims') or [0] * 99)[i] or h['green'][:2])), h['teeR'] * fr['m'] + 9
        k = math.dist(p0, p1)
        u = ((p1[0] - p0[0]) / k, (p1[1] - p0[1]) / k)
        d.ellipse([p0[0] - m, p0[1] - m, p0[0] + m, p0[1] + m], fill=255)
        for s in range(-12, 45):
            x, y, w = p0[0] + u[0] * s, p0[1] + u[1] * s, 7 + max(0, s) * 0.12
            d.ellipse([x - w, y - w, x + w, y + w], fill=255)
    for e, n, m in TENDED.get(club, []):
        x, y = e - J['E0'], J['N1'] - n
        d.ellipse([x - m, y - m, x + m, y + m], fill=255)
    hay = nd.binary_opening(hay & (np.asarray(clear) == 0), iterations=2)
else:
    hay = open_ & (far < 45) & (far > 1) & ~nd.binary_dilation(wet, iterations=2) & ~made & ~crop & ~sand
    hay = nd.binary_opening(hay, iterations=2)

# Granite is grey and bright where all else is green or brown.
grey = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
rock = (grey < 17) & (L > 98) & (r - b < 14) & (r - g > -3) & (far < float(opt.get('rock', 75)))
rock &= ~mown & ~wet & ~sand & ~crop & ~nd.binary_dilation(made, iterations=5)
ys, xs = np.mgrid[0:H, 0:W]
for e, n, m in NOT.get(club, []):
    rock &= np.hypot(xs - (e - J['E0']), ys - (J['N1'] - n)) > m
if opt.get('by') == 'grain':
    # Only in or beside a wood: elsewhere it is sand, yard, tee or railway.
    rock &= nd.binary_dilation(wood, iterations=6) & (far > 6) & ~homes & ~rail
# In the long grass it is bare earth or bleached straw, not rock.
rock = nd.binary_dilation(nd.binary_opening(rock), iterations=1) & ~nd.binary_dilation(hay, iterations=3)


def area(p):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1]))) / 2


def joined(outer, holes):
    """One ring that goes in to each hole and back out along the same line: the
    game fills a ring by itself, so a hole of its own would be filled as well
    (Vidbynäs 17's green, in the middle of its meadow, grew hay)."""
    holes = list(holes)
    while holes:
        o = np.array(outer)
        near = []
        for k, h in enumerate(holes):
            d = np.hypot(o[:, None, 0] - np.array(h)[None, :, 0], o[:, None, 1] - np.array(h)[None, :, 1])
            i, q = np.unravel_index(d.argmin(), d.shape)
            near.append((d[i, q], k, int(i), int(q)))
        _, k, i, q = min(near)
        h = holes.pop(k)
        outer = outer[:i + 1] + h[q:] + h[:q + 1] + outer[i:]
    return outer


def rings(mask, least, tol, hole=40):
    lab, n = nd.label(mask)
    out = []
    for i, box in enumerate(nd.find_objects(lab)):
        part = np.pad(lab[box] == i + 1, 4)
        if part.sum() < least:
            continue
        y0, x0 = box[0].start - 4, box[1].start - 4
        cut = [measure.approximate_polygon(c, tol) for c in measure.find_contours(nd.gaussian_filter(part.astype(float), 0.8), 0.5)]
        cut = sorted(([[round(float(x + x0), 1), round(float(y + y0), 1)] for y, x in p[:-1]] for p in cut if len(p) > 4), key=area, reverse=True)
        if cut:
            p = joined(cut[0], [h for h in cut[1:] if area(h) >= hole])
            out.append([[round(J['E0'] + x + 0.5, 1), round(J['N1'] - y - 0.5, 1)] for x, y in p])
    return out


if club in HAY:
    m = Image.new('L', (W, H), 0)
    for ring in HAY[club]:
        ImageDraw.Draw(m).polygon(ring, fill=255)
    hay = np.asarray(m) > 0
    rock &= ~nd.binary_dilation(hay, iterations=3)
GRAIN = opt.get('by') == 'grain'
land = {'hay': rings(hay, 250 if GRAIN else 90, 1.2 if GRAIN else 0.8), 'rock': rings(rock, float(opt.get('least', 16)), 0.6)}
path = os.path.join(HERE, '..', 'traces', f'{club}-land.json')
with open(path, 'w') as f:
    f.write('{\n' + ',\n'.join(f'"{k}": [\n' + ',\n'.join(json.dumps(p, separators=(',', ':')) for p in v) + '\n]' for k, v in land.items()) + '\n}\n')
print(club, {k: (len(v), sum(map(len, v))) for k, v in land.items()}, f'{os.path.getsize(path) // 1024} KB')
if 'look' in opt:
    d = ImageDraw.Draw(small)
    for k, c in (('hay', (255, 60, 200)), ('rock', (80, 220, 255))):
        for p in land[k]:
            d.polygon([(e - J['E0'], J['N1'] - n) for e, n in p], outline=c)
    small.resize((W * 2, H * 2)).save(opt['look'])
