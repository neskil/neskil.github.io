#!/usr/bin/env python3
"""Which of Tyresö's scanned trees are conifers, read off an aerial from April.

    python3 golf3d/tools/trace-kit/tree-kinds.py [look=picture.jpg]

Birches stand bare in the photo of 2021-04-08 and only pines and spruces are
green, so a tree is a conifer where dark green shows round its trunk. Needs the
photo from mosaic.py (REAL-COURSES.md, "Tyresö Golf"); rewrites the kind of each
tree in js/tyreso-ground.js (0 pine, 1 birch, 2 spruce). In the open they are
pines; in the woods past play every fourth conifer is a spruce.
"""
import json, os, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw

Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.abspath(__file__))
GROUND = os.path.join(HERE, '..', '..', 'js', 'tyreso-ground.js')
PHOTO = os.path.join(tempfile.gettempdir(), 'golf3d-auto', 'photo', 'tyreso-2021')

text = open(GROUND, encoding='utf8').read()
at = text.index('var raw = ') + 10
end = text.index(';\n', at)
raw = json.loads(text[at:end])
frame = json.load(open(PHOTO + '.json'))
image = Image.open(PHOTO + '.png').convert('RGB')
A, R = np.asarray(image), frame['R']


def pixel(t):
    return (684990 - t[1] * 5.5 - frame['E0']) / R, (frame['N1'] - (6572720 - t[0] * 5.5)) / R


count = [0, 0, 0]
for t in raw['trees']:
    x, y = map(int, pixel(t))
    r = int(3.2 / R)
    p = A[max(0, y - r):y + r + 1, max(0, x - r):x + r + 1].astype(int)
    if p.size:
        red, green, blue = p[..., 0], p[..., 1], p[..., 2]
        conifer = ((green > red + 9) & (green > blue - 4) & (red + green + blue < 300)).mean() > 0.07
        wood = not any(f['x'] < t[0] < f['x'] + f['w'] and f['z'] < t[1] < f['z'] + f['d'] for f in raw['fence'])
        t[3] = 1 if not conifer else 2 if wood and int(t[0] * 100 + t[1] * 100) % 4 == 0 else 0
    count[t[3]] += 1
print('pines %d, birches %d, spruces %d' % tuple(count))
open(GROUND, 'w', encoding='utf8').write(text[:at] + json.dumps(raw, separators=(',', ':'), ensure_ascii=False) + text[end:])
look = [a[5:] for a in sys.argv if a.startswith('look=')]
if look:
    d = ImageDraw.Draw(image)
    for t in raw['trees']:
        x, y = pixel(t)
        d.ellipse((x - 5, y - 5, x + 5, y + 5), outline=('orange', 'cyan', 'red')[t[3]], width=2)
    image.save(look[0])
