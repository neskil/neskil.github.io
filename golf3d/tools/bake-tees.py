#!/usr/bin/env python3
# The raised banks a real course's tees stand on, off the 1 m height model,
# written into the club's own file (js/club-<id>.js → raw.fine).
# js/courses.js → autoField lays them over the course's grid, as it does
# Sveg's; REAL-COURSES.md → "Tees".
#
#   pip install numpy tifffile imagecodecs pillow     (and dl1.lantmateriet.se, as cogwin.py)
#   python3 golf3d/tools/bake-tees.py ada umea        # or --all
#
# The course grid has a point every six metres or so and lays a tee out over
# eleven, so a bank a metre high and three wide is gone. Each tee, or group of
# tees, gets a patch of its own with a point every STEP units: the height
# model itself, less the grid as the game reads it, with the tee's top level at
# its true height. Nothing else in the club's file changes.
import base64, importlib.util, json, math, os, re, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('falls', os.path.join(HERE, 'bake-falls.py'))
falls = importlib.util.module_from_spec(spec)
spec.loader.exec_module(falls)
STEP = 0.22          # units between a patch's points, 1.2 m
BANK = 0.6           # units from the top's edge to the real ground
OUT = 1.8            # units from the top's edge to the course grid again
LEAST = 0.12         # metres: a patch that changes less than this is left out
MOST = 2.5           # metres: a tee further than this from the grid is a mistake somewhere


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def bilinear(h, x, z, x0, z0, d):
    fx = np.clip((x - x0) / d, 0, h.shape[1] - 1.001)
    fz = np.clip((z - z0) / d, 0, h.shape[0] - 1.001)
    i, j = fx.astype(int), fz.astype(int)
    u, v = fx - i, fz - j
    return (h[j, i] * (1 - u) + h[j, i + 1] * u) * (1 - v) + (h[j + 1, i] * (1 - u) + h[j + 1, i + 1] * u) * v


class Tee:
    def __init__(s, n, x, z, wide, long, yaw):
        # A hand's breadth past what is mown, so its edge is level too.
        s.n, s.x, s.z, s.w, s.l, s.c, s.s = n, x, z, wide + 0.1, long + 0.1, math.cos(yaw), math.sin(yaw)

    def off(s, x, z):
        """Units outside the top's edge, 0 on it."""
        u = np.abs((x - s.x) * s.c + (z - s.z) * s.s) - s.l
        w = np.abs((z - s.z) * s.c - (x - s.x) * s.s) - s.w
        return np.hypot(np.maximum(0, u), np.maximum(0, w))

    def box(s):
        a = abs(s.c) * s.l + abs(s.s) * s.w + s.room + STEP
        b = abs(s.s) * s.l + abs(s.c) * s.w + s.room + STEP
        return [s.x - a, s.z - b, s.x + a, s.z + b]


def tees_of(raw):
    """Every tee as large as the game mows it (courses.js → autoGround)."""
    hs, sh = raw['holes'], raw.get('shapes') or {}
    stone = (raw.get('scenery') or {}).get('stoneTees') or []
    out = []
    for i, h in enumerate(hs):
        if h['n'] in stone:       # the game raises those itself
            continue
        x, z = h['tee']
        r = max(0.6, min([math.hypot(o['tee'][0] - x, o['tee'][1] - z) / 2.25 for o in hs if o is not h] + [h.get('teeR') or 1.1]))
        yaw = (sh.get('teeYaw') or [None] * len(hs))[i]
        if yaw is None:
            yaw = math.atan2(h['green'][1] - z, h['green'][0] - x)
        out.append(Tee(h['n'], x, z, r * 0.7, r * 1.12, yaw))
    return out + [Tee(0, *t) for t in sh.get('tees') or []]


def bake(club):
    path = os.path.join(HERE, '..', 'js', f'club-{club}.js')
    text = re.sub(r'^    raw\.fine = .*\n', '', open(path, encoding='utf8').read(), flags=re.M)
    raw = json.JSONDecoder().raw_decode(text[text.index('raw = ') + 6:])[0]
    f, M, ex, nx, nz = raw['frame'], raw['frame']['m'], raw['exag'], raw['nx'], raw['nz']
    h = np.frombuffer(base64.b64decode(raw['hb64']), '<u2').reshape(nz, nx) * 0.01 + raw['base']
    dg = raw.get('detail')
    dh = np.frombuffer(base64.b64decode(dg['b64']), np.int8).reshape(dg['nz'], dg['nx']) * dg['q'] if dg else None

    def grid(x, z):
        y = bilinear(h, x, z, raw['x0'], raw['z0'], raw['d'])
        return y + bilinear(dh, x, z, dg['x0'], dg['z0'], dg['d']) if dg else y

    tees = tees_of(raw)
    e = [f['e'] - t.x * M for t in tees]
    n = [f['n'] + t.z * M for t in tees]
    box = (min(e) - 60, min(n) - 60, max(e) + 60, max(n) + 60)
    with tempfile.TemporaryDirectory() as work:
        maps = [falls.sheet(tn, te, box, work) for tn in range(int(box[1] // 1e4), int(box[3] // 1e4) + 1)
                for te in range(int(box[0] // 1e4), int(box[2] // 1e4) + 1)]

    def scan(x, z):
        y = np.full(np.shape(x), np.nan)
        for m, j in maps:
            col = (f['e'] - x * M - j['E0']) / j['res'] - 0.5
            row = (j['N1'] - f['n'] - z * M) / j['res'] - 0.5
            on = (col >= 0) & (row >= 0) & (col < m.shape[1] - 1) & (row < m.shape[0] - 1)
            v = bilinear(m, col, row, 0, 0, 1)
            y = np.where(on & np.isnan(y), v, y)
        return y * ex / M

    # The bake's zero: the fairways lie where the scan has them.
    fw = np.array([d[:2] for d in raw['fairways']], float)
    fx, fz = fw[:, 0], fw[:, 1]
    zero = np.nanmedian(scan(fx, fz) - grid(fx, fz))

    W, H, border = (nx - 1) * raw['d'], (nz - 1) * raw['d'], 13
    wet = [tuple(l[:3]) for p in raw.get('ponds') or [] for l in p]
    # A creek is cut into the grid's own banks: ground moved beside it spills its water.
    for c in raw.get('streams') or []:
        for (x0, z0), (x1, z1) in zip(c['pts'], c['pts'][1:]):
            k = max(1, math.ceil(math.hypot(x1 - x0, z1 - z0) / 0.3))
            wet += [(x0 + (x1 - x0) * i / k, z0 + (z1 - z0) * i / k, c['w'] / 2 + 0.8) for i in range(k + 1)]
    tiles = [(t[0], t[1], q['d'], q['d']) for q in raw.get('rivers') or [] for t in q['tiles']]
    tiles += [tuple(t[:4]) for t in (raw.get('sea') or {}).get('tiles') or []]
    notes = []
    for t in tees:
        t.room = OUT
        a = np.arange(-6, 6.01, 0.2)
        x, z = np.meshgrid(t.x + a, t.z + a)
        o = t.off(x, z)
        shut = np.minimum(np.minimum(x, z), np.minimum(W - x, H - z)) < border
        for g in (q['green'] for q in raw['holes']):
            shut |= np.hypot((x - g[0]) / (g[2] + 1.2), (z - g[1]) / (g[3] + 1.2)) < 1
        for l in wet:
            shut |= np.hypot(x - l[0], z - l[1]) < l[2] + 0.5
        for q in tiles:
            shut |= (x > q[0] - 1) & (x < q[0] + q[2] + 1) & (z > q[1] - 1) & (z < q[1] + q[3] + 1)
        if shut.any():
            t.room = min(OUT, float(o[shut].min()))
        a = np.arange(-0.36, 0.37, 0.09)
        x, z = np.meshgrid(t.x + a, t.z + a)
        t.y = float(np.nanmedian(scan(x, z))) - zero
        t.up = (t.y - float(grid(np.array([t.x]), np.array([t.z]))[0])) * M / ex
        ok = t.room >= BANK + 0.2 and np.isfinite(t.up) and abs(t.up) <= MOST
        if not ok:
            notes.append(f"{t.n or 'f'}:{'no room' if t.room < BANK + 0.2 else f'{t.up:+.1f} m?'}")
            t.room = 0
    tees = [t for t in tees if t.room]

    def lay(x, z):
        """What a patch adds to the grid."""
        real, base = scan(x, z) - zero, grid(x, z)
        real = np.where(np.isfinite(real), real, base)
        top = np.zeros(x.shape); share = np.zeros(x.shape); hold = np.zeros(x.shape); keep = np.zeros(x.shape)
        for t in tees:
            o = t.off(x, z)
            w = 1 - ease(o / BANK)
            # Between two tees the nearer one counts for more, and on a tee only its own.
            s = w / (o + 1e-4)
            top += s * t.y; share += s
            hold = np.maximum(hold, w)
            keep = np.maximum(keep, 1 - ease((o - BANK * 0.6) / (t.room - BANK * 0.6)))
        y = real + hold * (np.divide(top, share, out=np.zeros(x.shape), where=share > 0) - real)
        return keep * (y - base)

    # Patches add up in the game, so tees whose banks meet share one.
    boxes = [t.box() for t in tees]
    met = True
    while met:
        met = False
        for i in range(len(boxes)):
            for j in range(i + 1, len(boxes)):
                a, b = boxes[i], boxes[j]
                if a[0] < b[2] + STEP and b[0] < a[2] + STEP and a[1] < b[3] + STEP and b[1] < a[3] + STEP:
                    boxes[i] = [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])]
                    del boxes[j]
                    met = True
                    break
            if met:
                break
    fine = []
    for b in boxes:
        x0, z0 = round(b[0], 2), round(b[1], 2)
        cx, cz = math.ceil((b[2] - x0) / STEP) + 1, math.ceil((b[3] - z0) / STEP) + 1
        x, z = np.meshgrid(x0 + np.arange(cx) * STEP, z0 + np.arange(cz) * STEP)
        v = lay(x, z)
        # Off a patch the game carries its edge on, so the edge is nothing.
        v[0, :] = v[-1, :] = v[:, 0] = v[:, -1] = 0
        most = float(np.abs(v).max())
        if most * M / ex < LEAST:
            continue
        q = float(f'{most / 127:.3g}') * 1.01
        fine.append({'x0': x0, 'z0': z0, 'd': STEP, 'nx': cx, 'nz': cz, 'exag': ex, 'q': round(q, 7),
                     'b64': base64.b64encode(np.round(v / q).astype(np.int8).tobytes()).decode()})
    assert text.count(falls.MARK) == 1, path
    line = '    raw.fine = ' + json.dumps(fine, separators=(',', ':')) + ';\n'
    open(path, 'w', encoding='utf8').write(text.replace(falls.MARK, (line if fine else '') + falls.MARK))
    ups = ' '.join(f"{t.n or 'f'}:{t.up:+.1f}" for t in tees)
    return f"{club}: {len(tees)} tees on {len(fine)} patches, {len(line) / 1024:.0f} KB; metres over the grid {ups}" + (f"; left alone {' '.join(notes)}" if notes else '')


if __name__ == '__main__':
    clubs = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--all' in sys.argv:
        clubs = sorted(p[5:-3] for p in os.listdir(os.path.join(HERE, '..', 'js')) if re.match(r'club-.*\.js$', p))
    if not clubs:
        sys.exit('usage: bake-tees.py <club> [...] | --all')
    with ThreadPoolExecutor(4) as pool:
        for row in pool.map(bake, clubs):
            print(row)
