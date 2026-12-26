#!/usr/bin/env python3
"""Which of a club's scanned trees are conifers, read off one April aerial.

    python3 -I golf3d/tools/trace-kit/kinds.py <club> [...] | --all [look=folder] [--dry]

Before leaf-out every broadleaf is bare and only pines and spruces are green
and dark, so a tree is a conifer where both show round its trunk; its
neighbours count for a third. Rewrites the kind of each tree in
js/club-<club>.js (0 pine, 1 birch, 2 another broadleaf, 3 spruce) and marks
the club `kinds` (courses.js, clubTree). Does the same for its wood (`wood.fir`). Needs `mosaic.py <club> --year <year>`
first; run it after a full bake. Mariestad and Tyresö have their own;
Falsterbo's dark garden trees could not be told apart, and Umeå has no flight
before leaf-out: they keep the mix in courses.js, CLUB_TREES.
"""
import base64, json, os, sys, tempfile, warnings
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw

Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.abspath(__file__))
PHOTO = os.path.join(tempfile.gettempdir(), 'golf3d-auto', 'photo')
# The flight; how green (g-r, thousandths of r+g+b) and how dark (r+g+b) a
# conifer's crown is on it, and the least g-b (bare wood in shadow is blue): each
# is halfway between the two sorts, set by eye. Then the share of birch among the bare ones.
CLUBS = {
    'ada': (2023, 42, 290, -30, 0.4), 'appelgarden': (2022, 55, 235, -12, 0.25),
    'atvidaberg': (2023, 42, 235, -20, 0.15), 'bastad': (2022, 50, 235, -14, 0.2),
    'landeryd': (2023, 40, 260, -20, 0.35),
    'landeryd-classic': (2023, 40, 260, -20, 0.35), 'linkoping': (2023, 44, 290, -60, 0.3),
    # Its trees have their kind from two photos (mariestad/tree-kinds.py): only the wood is read here.
    'mariestad': (2026, 12, 230, -40, None),
    'drottningholm': (2023, 30, 290, -100, 0.15), 'knistad': (2026, 47, 225, -30, 0.25),
    'loftahammar': (2023, 34, 185, -20, 0.35), 'omberg': (2023, 42, 275, -10, 0.25),
    'sonnertorp': (2022, 55, 240, -14, 0.45), 'vardsberg': (2023, 48, 250, -20, 0.5),
    'vesterby': (2023, 42, 255, -20, 0.3), 'vidbynas': (2021, 30, 255, -75, 0.4),
    'vidbynas-north': (2021, 30, 245, -75, 0.4), 'vreta': (2023, 40, 250, -20, 0.35),
}


def noise(t, k=0):
    u = np.sin(t[0] * 12.9898 + t[1] * 78.233 + k) * 43758.5453
    return u - np.floor(u)


def kinds(club):
    year, green, dark, blue, birch = CLUBS[club]
    path = os.path.join(HERE, '..', '..', 'js', f'club-{club}.js')
    text = open(path, encoding='utf8').read()
    at = text.index('var raw = ') + 10
    end = text.index(';\n', at)
    raw = json.loads(text[at:end])
    E, N, M = raw['frame']['e'], raw['frame']['n'], raw['frame']['m']
    photo = os.path.join(PHOTO, f'{club}-{year}')
    f = json.load(open(photo + '.json'))
    image = Image.open(photo + '.png').convert('RGB')
    a = np.asarray(image)
    at_px = lambda t: ((E - t[0] * M - f['E0']) / f['R'], (f['N1'] - N - t[1] * M) / f['R'])

    def score(t):
        """Over 0 is a conifer: enough of the crown is green, dark and not blue."""
        x, y = map(int, at_px(t))
        r = int(2.6 / f['R'])
        p = a[max(0, y - r):y + r + 1, max(0, x - r):x + r + 1].reshape(-1, 3).astype(int)
        if not len(p) or p.max() == 0:
            return -1
        s = p.sum(1) + 1
        on = ((p[:, 1] - p[:, 0]) * 1000 > green * s) & (s < dark) & ((p[:, 1] - p[:, 2]) * 1000 > blue * s)
        return float(np.clip((on.mean() - 0.3) * 4, -1, 1))

    trees, count = raw['trees'], [0, 0, 0, 0]
    xy = np.array([t[:2] for t in trees])
    own = np.array([score(t) for t in trees])
    for k, t in enumerate(trees if birch is not None else []):
        by = np.hypot(xy[:, 0] - t[0], xy[:, 1] - t[1]) < 2.4
        near = by.sum() - 1
        around = (own[by].sum() - own[k]) / near if near else own[k]
        if own[k] * 0.67 + around * 0.33 > 0:
            t[3] = 3 if near >= 6 and noise(t) < 0.3 else 0
        else:
            t[3] = 1 if noise(t) < birch else 2
        count[t[3]] += 1
    raw['kinds'] = 1
    # The same for the wood off play (bake-wood.mjs), a bit to a cell: the
    # looks of the 25 cells in and round it, so a bare birch or a deep shadow does not count.
    w = raw['wood']
    mask = np.unpackbits(np.frombuffer(base64.b64decode(w['b64']), np.uint8), bitorder='little')[:w['nx'] * w['nz']]
    look = np.full(len(mask), np.nan)
    for k in np.flatnonzero(mask):
        look[k] = score((k % w['nx'] * w['d'], k // w['nx'] * w['d']))
    grid = np.pad(look.reshape(w['nz'], w['nx']), 2, constant_values=np.nan)
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        mean = np.nanmean([grid[2 + j:grid.shape[0] - 2 + j, 2 + i:grid.shape[1] - 2 + i] for j in range(-2, 3) for i in range(-2, 3)], axis=0).ravel()
    fir = (mask == 1) & (np.nan_to_num(mean, nan=-1) > -0.35)
    w['fir'] = base64.b64encode(np.packbits(fir, bitorder='little').tobytes()).decode()
    if '--dry' not in sys.argv:
        open(path, 'w', encoding='utf8').write(text[:at] + json.dumps(raw, separators=(',', ':'), ensure_ascii=False) + text[end:])
    for folder in [q[5:] for q in sys.argv if q.startswith('look=')]:
        d = ImageDraw.Draw(image)
        for t in trees:
            x, y = at_px(t)
            d.ellipse((x - 5, y - 5, x + 5, y + 5), outline=('orange', 'cyan', 'white', 'red')[t[3]], width=2)
        image.save(os.path.join(folder, club + '.jpg'), quality=85)
    return f'{club}: pines {count[0]}, birches {count[1]}, other broadleaves {count[2]}, spruces {count[3]}; {fir.sum()} of {mask.sum()} cells of wood are conifers'


if __name__ == '__main__':
    clubs = list(CLUBS) if '--all' in sys.argv else [q for q in sys.argv[1:] if q in CLUBS]
    if not clubs:
        sys.exit(__doc__)
    with ProcessPoolExecutor(4) as pool:
        for row in pool.map(kinds, clubs):
            print(row)
