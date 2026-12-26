#!/usr/bin/env python3
"""The pale long grass between a baked club's holes, off an April aerial.

    python3 -I golf3d/tools/trace-kit/april-hay.py <club> [...] [look=folder]

In April only what is mown is green, and grass left standing is straw. Looks
within REACH of the holes and not on fairways, fields, roads, roofs or in
woods, which straw.py does with a hand-drawn outline per club. Needs mosaic.py
<club> --year <year>. Out: `hay` in tools/traces/<club>-land.json, for
bake-scenery.mjs. A club that has hay already is left alone.
"""
import json, os, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from skimage import measure

Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.abspath(__file__))
PHOTO = os.path.join(tempfile.gettempdir(), 'golf3d-auto', 'photo')
REACH = 55          # metres from a hole's line
# The flight; the darkest and lightest straw, the most green over red, the least red over blue, the most speckle.
CLUBS = {'omberg': (2023, 128, 172, 3, 10, 9), 'drottningholm': (2023, 118, 185, 3, 8, 14)}
# Few, clean-edged stands, read by eye: metres east and south of the photo's corner.
HAND = {
    'linkoping': (2023, 1.0285, [
        [(438, 572), (470, 580), (500, 615), (560, 655), (598, 690), (640, 700), (632, 725), (605, 780), (596, 792), (570, 745), (545, 690), (520, 650), (490, 640), (460, 612)],
        [(525, 585), (640, 560), (690, 565), (720, 560), (722, 580), (690, 590), (600, 596), (528, 602)],
        [(600, 690), (640, 660), (700, 622), (722, 612), (722, 625), (690, 640), (655, 668), (635, 690)],
        [(665, 515), (700, 498), (735, 500), (712, 520), (690, 527)],
        [(775, 735), (800, 700), (835, 650), (880, 610), (905, 600), (900, 640), (890, 700), (890, 735), (830, 720), (800, 745)],
        [(803, 782), (820, 790), (830, 835), (820, 842), (806, 810)],
        [(888, 1065), (925, 1070), (930, 1085), (905, 1120), (888, 1110)],
        [(945, 690), (985, 690), (975, 760), (957, 800), (947, 760)]]),
    'vardsberg': (2023, 1, [
        [(195, 232), (222, 228), (225, 262), (205, 300), (185, 330), (172, 385), (163, 392), (165, 350), (180, 300), (192, 262)],
        [(268, 175), (288, 178), (294, 200), (285, 208), (270, 195)],
        [(295, 212), (310, 210), (310, 235), (298, 244), (291, 228)],
        [(308, 232), (322, 240), (332, 262), (345, 272), (300, 283), (270, 295), (290, 268), (303, 250)],
        [(275, 350), (300, 345), (325, 345), (322, 358), (290, 364), (275, 360)],
        [(760, 590), (720, 596), (695, 606), (672, 625), (655, 660), (645, 700), (632, 690), (645, 650), (660, 615), (690, 592), (725, 582)],
        [(200, 395), (215, 390), (218, 402), (200, 418), (193, 410)]]),
}


def hay(club, look):
    year, dark, light, green, warm, rough = CLUBS.get(club) or (HAND[club][0], *[0] * 5)
    text = open(os.path.join(HERE, '..', '..', 'js', f'club-{club}.js'), encoding='utf8').read()
    raw = json.JSONDecoder().raw_decode(text[text.index('raw = ') + 6:])[0]
    F, S = raw['frame'], raw['scenery']
    photo = os.path.join(PHOTO, f'{club}-{year}')
    J = json.load(open(photo + '.json'))
    image = Image.open(photo + '.png').convert('RGB')
    W, H = round(image.width * J['R']), round(image.height * J['R'])          # a pixel a metre
    rgb = np.asarray(image.resize((W, H), Image.BOX), np.float32)
    at = lambda x, z: (F['e'] - x * F['m'] - J['E0'], J['N1'] - F['n'] - z * F['m'])
    pairs = lambda l: [at(a, b) for a, b in zip(l[::2], l[1::2])]
    near, shut = Image.new('1', (W, H)), Image.new('1', (W, H))
    d, s = ImageDraw.Draw(near), ImageDraw.Draw(shut)
    dot = lambda q, x, y, r: q.ellipse((x - r, y - r, x + r, y + r), fill=1)
    for h in raw['holes']:
        a, b = at(*h['tee']), at(*h['green'][:2])
        d.line([a, b], fill=1, width=2 * REACH)
        dot(d, *b, REACH)
        dot(s, *b, max(h['green'][2:4]) * F['m'] + 4)
        dot(s, *a, 9)
    for x, z, r in (q[:3] for q in raw['fairways']):
        dot(d, *at(x, z), r * F['m'] + 25)
        dot(s, *at(x, z), r * F['m'] + 2)
    for l in (l for p in raw['ponds'] for l in p):
        dot(s, *at(*l[:2]), l[2] * F['m'] + 2)
    for q in raw['bunkers']:
        dot(s, *at(*q[1:3]), max(q[3:5]) * F['m'] + 2)
    for w, kind, l in S.get('paths', []):
        s.line(pairs(l), fill=1, width=max(2, round(w * F['m'] + 2)))
    for l in S.get('fields', []) + [q['p'] for q in S.get('crops', [])]:
        s.polygon(pairs(l), fill=1)
    for q in S.get('houses', []):
        dot(s, *at(*q[:2]), max(q[2:4]) * F['m'] / 2 + 5)
    if club in HAND:
        m = HAND[club][1]
        keep = [[[round(J['E0'] + x * m, 1), round(J['N1'] - y * m, 1)] for x, y in l] for l in HAND[club][2]]
        return save(club, year, keep, rgb, J, look)
    r, g, b = (nd.gaussian_filter(rgb[..., i], 1.0) for i in range(3))
    L, grey = (r + g + b) / 3, rgb.mean(2)
    mean = nd.uniform_filter(grey, 7)
    speck = np.sqrt(np.maximum(0, nd.uniform_filter(grey * grey, 7) - mean * mean))
    straw = np.asarray(near) & ~np.asarray(shut) & (L > dark) & (L < light) & (g - r < green) & (r - b > warm) & (speck < rough)
    straw = nd.binary_opening(nd.binary_closing(straw, iterations=2), iterations=3)
    lab, n = nd.label(straw)
    straw = np.isin(lab, 1 + np.flatnonzero(nd.sum(straw, lab, range(1, n + 1)) >= 150))
    rings = []
    for y0 in range(0, H, 60):          # a ring cannot have a hole in it, so the ground is cut into squares
        for x0 in range(0, W, 60):
            t = np.zeros((63, 63), bool)
            q = straw[y0:y0 + 61, x0:x0 + 61]
            t[1:1 + q.shape[0], 1:1 + q.shape[1]] = q
            for c in measure.find_contours(t.astype(float), 0.5) if t.any() else []:
                c = measure.approximate_polygon(c, 0.8)
                size = 0.5 * np.sum(c[:-1, 1] * c[1:, 0] - c[1:, 1] * c[:-1, 0])
                if len(c) > 3 and abs(size) > 12:
                    rings.append((size, [[round(J['E0'] + x + x0 - 0.5, 1), round(J['N1'] - (y + y0 - 0.5), 1)] for y, x in c[:-1]]))
    sign = np.sign(max(rings, key=lambda q: abs(q[0]))[0])
    keep = [p for size, p in rings if size * sign > 0]
    return save(club, year, keep, rgb, J, look)


def save(club, year, keep, rgb, J, look):
    out = os.path.join(HERE, '..', 'traces', club + '-land.json')
    if os.path.exists(out) and 'april-hay' not in open(out).read():
        return f'{club} has a land file of its own'
    doc = {'source': f"Read off Lantmäteriet's aerial photo of April {year} (CC BY 4.0) by trace-kit/april-hay.py", 'hay': keep, 'rock': []}
    open(out, 'w').write('{' + ',\n'.join(json.dumps(k) + ': ' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) for k, v in doc.items()) + '}\n')
    if look:
        p = Image.fromarray(rgb.astype(np.uint8))
        k = ImageDraw.Draw(p)
        for l in keep:
            k.polygon([(e - J['E0'], J['N1'] - n) for e, n in l], outline='yellow')
        p.save(os.path.join(look, club + '-hay.jpg'))
    return f'{club}: {len(keep)} rings, {os.path.getsize(out) // 1024} KB'


if __name__ == '__main__':
    folder = [a[5:] for a in sys.argv if a.startswith('look=')]
    for name in [a for a in sys.argv[1:] if a in CLUBS or a in HAND]:
        print(hay(name, folder[0] if folder else ''))
