#!/usr/bin/env python3
# Moves each ditch and brook of a club to where the ground has it. OSM's line
# is drawn by hand and can lie ten metres off: at Vårdsberg 4 it ran along the
# top of the bank, and the green ended in a drop that is not there. In the 1 m
# height model the ditch is the lowest line beside it. REAL-COURSES.md →
# "Ditches, and long grass off the same flight".
#
#   python3 golf3d/tools/bake-ditches.py vardsberg ada:1,5   # or --all; `:1,5` only those lines, from 0
#                                                            # --dry only says how far off they are
#
# Rewrites raw.streams in js/club-<id>.js. Run bake-banks.py for the club after
# it, whose banks keep off the water, and look at the holes the ditch crosses.
import importlib.util, json, math, os, re, sys, tempfile
import numpy as np
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('falls', os.path.join(HERE, 'bake-falls.py'))
falls = importlib.util.module_from_spec(spec)
spec.loader.exec_module(falls)
STEP = 4             # metres along the line
REACH = 14           # metres to each side it is looked for
SIDE = 0.5           # metres between the places tried
DEEP = 0.35          # metres: less of a hollow than this is no ditch, and the line stays
OFF = 1.5            # metres: nearer than this it is right already


def resample(p, step):
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    k = np.linspace(0, s[-1], max(2, round(s[-1] / step) + 1))
    return np.c_[np.interp(k, s, p[:, 0]), np.interp(k, s, p[:, 1])]


def thin(p, tol):
    """Douglas-Peucker."""
    if len(p) < 3:
        return p
    a, b = p[0], p[-1]
    d = b - a
    t = np.clip(((p - a) @ d) / max(1e-9, d @ d), 0, 1)
    e = np.hypot(*(p - a - t[:, None] * d).T)
    k = int(e.argmax())
    return np.vstack([thin(p[:k + 1], tol)[:-1], thin(p[k:], tol)]) if e[k] > tol else np.vstack([a, b])


def settle(line, height):
    """The line moved sideways to the lowest ground, and how far, point by point."""
    p = resample(line, STEP)
    t = np.gradient(p, axis=0)
    t = ndimage.gaussian_filter1d(t, 1.5, axis=0, mode='nearest')
    n = np.c_[-t[:, 1], t[:, 0]] / np.maximum(1e-9, np.hypot(*t.T))[:, None]
    o = np.arange(-REACH, REACH + 0.01, SIDE)
    h = height(p[:, None, 0] + n[:, None, 0] * o, p[:, None, 1] + n[:, None, 1] * o)
    top = np.nanmedian(h, axis=1, keepdims=True)
    cost = np.clip(np.where(np.isfinite(h), h - top, 0), -1.5, 1.5) + 0.012 * np.abs(o)
    step = 0.12 * (o[:, None] - o[None, :]) ** 2        # it does not jump from side to side
    best, back = cost[0], []
    for row in cost[1:]:
        way = best[None, :] + step
        back.append(way.argmin(1))
        best = way.min(1) + row
    k = [int(best.argmin())]
    for b in reversed(back):
        k.append(int(b[k[-1]]))
    k = np.array(k[::-1])
    deep = (top[:, 0] - h[np.arange(len(p)), k])
    # The end of its reach is no find: there is a slope there, not a ditch.
    d = np.where((np.nan_to_num(deep) > DEEP) & (np.abs(o[k]) < REACH - 1), o[k], np.nan)
    if np.isfinite(d).mean() < 0.4:
        return p, np.zeros(len(p)), False
    i = np.arange(len(p))
    ok = np.isfinite(d)
    d = ndimage.gaussian_filter1d(np.interp(i, i[ok], d[ok]), 1, mode='nearest')
    return p + n * d[:, None], d, True


def bake(club, dry, only=()):
    """`only`: the lines to move, counted from 0; none given is all of them. Returns them old and new, in metres."""
    path = os.path.join(HERE, '..', 'js', f'club-{club}.js')
    text = open(path, encoding='utf8').read()
    at = text.index('raw = ') + 6
    raw, end = json.JSONDecoder().raw_decode(text[at:])
    f, M = raw['frame'], raw['frame']['m']
    if not raw.get('streams'):
        return
    lines = [np.c_[f['e'] - np.array(s['pts'])[:, 0] * M, f['n'] + np.array(s['pts'])[:, 1] * M] for s in raw['streams']]
    q = np.vstack(lines)
    box = (*(q.min(0) - 40), *(q.max(0) + 40))
    with tempfile.TemporaryDirectory() as work:
        maps = [falls.sheet(tn, te, box, work) for tn in range(int(box[1] // 1e4), int(box[3] // 1e4) + 1)
                for te in range(int(box[0] // 1e4), int(box[2] // 1e4) + 1)]
    maps = [(ndimage.gaussian_filter(np.where(np.isfinite(m), m, np.nanmedian(m)), 1.2 / j['res']), np.isfinite(m), j) for m, j in maps if np.isfinite(m).any()]

    def height(e, n):
        out = np.full(e.shape, np.nan)
        for m, ok, j in maps:
            c, r = (e - j['E0']) / j['res'] - 0.5, (j['N1'] - n) / j['res'] - 0.5
            on = (c >= 0) & (r >= 0) & (c < m.shape[1] - 1) & (r < m.shape[0] - 1)
            on &= ok[np.clip(np.rint(r), 0, m.shape[0] - 1).astype(int), np.clip(np.rint(c), 0, m.shape[1] - 1).astype(int)]
            out = np.where(on & ~np.isfinite(out), ndimage.map_coordinates(m, [r, c], order=1, mode='nearest'), out)
        return out

    said, moved, out = [], 0, []
    for i, (s, line) in enumerate(zip(raw['streams'], lines)):
        p, d, found = settle(line, height)
        a = np.abs(d)
        said.append(f"{i}: {len(p) * STEP}m:{np.median(a):.1f}/{a.max():.1f}" if found else f'{i}: {len(p) * STEP}m:no ditch')
        if not found or np.percentile(a, 75) < OFF or only and i not in only:
            continue
        p = thin(p, 0.6)
        out.append((i, line, p, float(np.median(a))))
        s['pts'] = [[round(float((f['e'] - e) / M), 2), round(float((n - f['n']) / M), 2)] for e, n in p]
        moved += 1
    print(f"{club}: {moved} of {len(lines)} moved; metres off, median/most: {' '.join(said)}", flush=True)
    if moved and not dry:
        open(path, 'w', encoding='utf8').write(text[:at] + json.dumps(raw, separators=(',', ':'), ensure_ascii=False) + text[at + end:])
    return out


if __name__ == '__main__':
    clubs = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--all' in sys.argv:
        clubs = sorted(p[5:-3] for p in os.listdir(os.path.join(HERE, '..', 'js')) if re.match(r'club-.*\.js$', p))
    if not clubs:
        sys.exit('usage: bake-ditches.py <club> [...] | --all [--dry]')
    for c in clubs:              # `ada:1,5` moves only those
        c, _, only = c.partition(':')
        bake(c, '--dry' in sys.argv, [int(k) for k in only.split(',') if k])
