#!/usr/bin/env python3
"""Which of Mariestad's scanned trees are conifers, read off two aerials.

    python3 -I golf3d/tools/trace-kit/mariestad/tree-kinds.py [look=picture.jpg]

In the photo of 2024-05-17 a leafy crown is a clear green and a pine or a
spruce greyer; in the one of April 2026 the leafy ones are bare and only
conifers dark and green. Either alone is wrong about a tree in five, so both
are scored, and a tree's neighbours count for a third. Needs both from
mosaic.py. Rewrites the kind of each tree in js/club-mariestad.js (0 pine,
1 birch, 2 another broadleaf, 3 spruce) and marks the club `kinds`
(courses.js, clubTree). Run it after a full bake.
"""
import json, os, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw

Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.abspath(__file__))
CLUB = os.path.join(HERE, '..', '..', '..', 'js', 'club-mariestad.js')
PHOTO = os.path.join(tempfile.gettempdir(), 'golf3d-auto', 'photo', 'mariestad-')

text = open(CLUB, encoding='utf8').read()
at = text.index('var raw = ') + 10
end = text.index(';\n', at)
raw = json.loads(text[at:end])
E, N, M = raw['frame']['e'], raw['frame']['n'], raw['frame']['m']
photos = {}
for year in ('2024', '2026'):
    photos[year] = (np.asarray(Image.open(PHOTO + year + '.png').convert('RGB')).astype(int), json.load(open(PHOTO + year + '.json')))


def patch(year, t, metres):
    a, f = photos[year]
    x, y, r = int((E - t[0] * M - f['E0']) / f['R']), int((f['N1'] - N - t[1] * M) / f['R']), int(metres / f['R'])
    p = a[max(0, y - r):y + r + 1, max(0, x - r):x + r + 1].reshape(-1, 3)
    return p[:, 0], p[:, 1], p[:, 2]


def crown(year, t):
    """How green the sunlit half of a crown is, in thousandths, and how light."""
    r, g, b = patch(year, t, 2.6)
    s = r + g + b
    lit = s >= np.percentile(s, 50)
    return np.median(((g - r) / s)[lit]) * 1000, np.median(((g - b) / s)[lit]) * 1000, np.median(s[lit])


def score(t):
    """Over 1 is a conifer: greyish in May, and still green and dark in April."""
    may, yellow, _ = crown('2024', t)
    april, _, light = crown('2026', t)
    if yellow > 58 and may < 60:
        return -4      # a willow just out
    return np.clip((80 - may) / 20, -2, 2) + np.clip(april / 20, -2, 2) + np.clip((265 - light) / 30, -2, 2)


def noise(t):
    u = np.sin(t[0] * 12.9898 + t[1] * 78.233) * 43758.5453
    return u - np.floor(u)


trees, count = raw['trees'], [0, 0, 0, 0]
xy = np.array([t[:2] for t in trees])
own = np.array([score(t) for t in trees])
for k, t in enumerate(trees):
    by = np.hypot(xy[:, 0] - t[0], xy[:, 1] - t[1]) < 2.4
    near = by.sum() - 1
    around = (own[by].sum() - own[k]) / near if near else own[k]
    if own[k] * 0.67 + around * 0.33 > 1:
        t[3] = 3 if near >= 6 and noise(t) < 0.3 else 0
    else:
        t[3] = 1 if noise(t) < 0.5 else 2
    count[t[3]] += 1
raw['kinds'] = 1
print('pines %d, birches %d, other broadleaves %d, spruces %d' % tuple(count))
open(CLUB, 'w', encoding='utf8').write(text[:at] + json.dumps(raw, separators=(',', ':'), ensure_ascii=False) + text[end:])
look = [a[5:] for a in sys.argv if a.startswith('look=')]
if look:
    a, f = photos['2024']
    image = Image.fromarray(a.astype(np.uint8))
    d = ImageDraw.Draw(image)
    for t in trees:
        x, y = (E - t[0] * M - f['E0']) / f['R'], (f['N1'] - N - t[1] * M) / f['R']
        d.ellipse((x - 5, y - 5, x + 5, y + 5), outline=('orange', 'cyan', 'white', 'red')[t[3]], width=2)
    image.save(look[0])
