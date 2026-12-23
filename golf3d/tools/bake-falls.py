#!/usr/bin/env python3
# Which way each green of a real course falls, and how much, off the height
# model, written into the club's own file (js/club-<id>.js → raw.falls).
# js/courses.js → greenFall lays it; REAL-COURSES.md → "Green speed and fall".
#
#   pip install numpy tifffile imagecodecs pillow     (and dl1.lantmateriet.se, as cogwin.py)
#   python3 golf3d/tools/bake-falls.py ada umea       # or --all
#
# raw.falls is [[dx, dz], ...], a pair for each hole: the rise in per cent
# along the game's +x (west) and +z (north) of the plane that fits the inner
# 80% of the green best. A green the model has a hole in gets [0, 0].
import glob, json, math, os, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
STAC = 'https://api.lantmateriet.se/stac-hojd/v1/collections/dtm-cog/items/'
MARK = '    delete raw.hb64;\n'


def sheet(tn, te, box, work):
    """The 1 m heights of one 10 km sheet inside box (e0, n0, e1, n1)."""
    w = (max(box[0], te * 1e4), max(box[1], tn * 1e4), min(box[2], te * 1e4 + 1e4), min(box[3], tn * 1e4 + 1e4))
    item = json.loads(subprocess.check_output(['curl', '-sS', f'{STAC}{tn}_{te}']))
    out = os.path.join(work, f'{tn}-{te}')
    subprocess.run([sys.executable, '-I', os.path.join(HERE, 'trace-kit', 'cogwin.py'), item['assets']['data']['href'],
                    *map(str, w), '0', out + '.png'], check=True, stdout=subprocess.DEVNULL)
    return np.load(out + '.npy'), json.load(open(out + '.npy.json'))


def fall(maps, e, n, a, b):
    pts = []
    for h, j in maps:
        ys, xs = np.mgrid[0:h.shape[0], 0:h.shape[1]]
        de, dn = j['E0'] + (xs + 0.5) * j['res'] - e, j['N1'] - (ys + 0.5) * j['res'] - n
        m = ((de / (a * 0.8)) ** 2 + (dn / (b * 0.8)) ** 2 < 1) & np.isfinite(h)
        pts.append(np.c_[de[m], dn[m], h[m]])
    p = np.concatenate(pts)
    if len(p) < 0.5 * math.pi * a * b * 0.64:
        return [0, 0]
    k = np.linalg.lstsq(np.c_[p[:, :2], np.ones(len(p))], p[:, 2], rcond=None)[0]
    return [round(-100 * k[0], 1), round(100 * k[1], 1)]


def bake(club):
    path = os.path.join(HERE, '..', 'js', f'club-{club}.js')
    text = re.sub(r'^    raw\.falls = .*\n', '', open(path, encoding='utf8').read(), flags=re.M)
    raw = json.JSONDecoder().raw_decode(text[text.index('raw = ') + 6:])[0]
    f, M = raw['frame'], raw['frame']['m']
    gs = [(f['e'] - h['green'][0] * M, f['n'] + h['green'][1] * M, h['green'][2] * M, h['green'][-1] * M) for h in raw['holes']]
    box = (min(g[0] for g in gs) - 40, min(g[1] for g in gs) - 40, max(g[0] for g in gs) + 40, max(g[1] for g in gs) + 40)
    with tempfile.TemporaryDirectory() as work:
        maps = [sheet(tn, te, box, work) for tn in range(int(box[1] // 1e4), int(box[3] // 1e4) + 1)
                for te in range(int(box[0] // 1e4), int(box[2] // 1e4) + 1)]
    falls = [fall(maps, *g) for g in gs]
    assert text.count(MARK) == 1, path
    open(path, 'w', encoding='utf8').write(text.replace(MARK, '    raw.falls = ' + json.dumps(falls, separators=(',', ':')) + ';\n' + MARK))
    s = [math.hypot(*v) for v in falls]
    return f'{club:18s} mean fall {sum(s) / len(s):.1f}%, most {max(s):.1f}%, {s.count(0)} without heights'


if __name__ == '__main__':
    clubs = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--all' in sys.argv:
        clubs = [c for c in sorted(os.path.basename(p)[5:-3] for p in glob.glob(os.path.join(HERE, '..', 'js', 'club-*.js')))]
    if not clubs:
        sys.exit('usage: bake-falls.py <club> [...] | --all')
    with ThreadPoolExecutor(4) as pool:
        for line in pool.map(bake, clubs):
            print(line)
