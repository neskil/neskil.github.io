#!/usr/bin/env python3
# The raised banks a real course's tees and greens stand on, and the shape of
# each green, off the 1 m height model, written into the club's own file
# (js/club-<id>.js → raw.fine, and raw.shaped: the holes whose green it has).
# js/courses.js → autoField lays them over the course's grid, as it does
# Sveg's; REAL-COURSES.md → "Tees" and "Green speed and fall".
#
#   pip install numpy scipy tifffile imagecodecs pillow     (and dl1.lantmateriet.se, as cogwin.py)
#   python3 golf3d/tools/bake-banks.py ada umea        # or --all
#   python3 golf3d/tools/bake-banks.py tyreso          # js/tyreso-ground.js, with KNOLLS
#
# The course grid has a point every six metres or so and lays a tee out over
# eleven, so a bank a metre high and three wide is gone. Each tee, or group of
# tees, gets a patch of its own with a point every STEP units: the height
# model itself, less the grid as the game reads it, with the tee's top level at
# its true height. A green keeps the slopes it has, up to STEEP. Nothing else
# in the club's file changes.
import base64, importlib.util, json, math, os, re, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('falls', os.path.join(HERE, 'bake-falls.py'))
falls = importlib.util.module_from_spec(spec)
spec.loader.exec_module(falls)
STEP = 0.22          # units between a patch's points, 1.2 m
BANK = 0.4           # units from the top's edge to the real ground
DROP = 0.45          # the steepest bank off a tee (rough holds a ball at 0.55): what makes a tee feel high
OUT = 1.8            # units from the top's edge to the course grid again
LEAST = 0.12         # metres: a patch that changes less than this is left out
MOST = 3             # metres: a tee further than this from the grid is a mistake somewhere

STEEP = 0.045        # the most a green may slope anywhere: a tier is eased to this
MEAN = 0.024         # the most a green slopes on average: "slightly easier" putting
HOLD = 0.28          # the steepest bank along x or z (REAL_HOLD.fairway is 0.42, on the diagonal too)
COLLAR = 0.21        # and on the strip mown round a green
GREEN_OUT = 2.2      # units from a green's edge to the course grid again

# The course grid was levelled round each green and tee and its mown ground
# planed to a gentle grade, which left a ring up to 1.8 m wrong 13 to 20 m from
# the flag: a hillside behind a green cut down, the ground below it filled.
# `land` gives play its real ground back, one layer at the detail grid's spacing.
NEAR, FADE = 12, 4   # units from play at full strength, and to nothing beyond
LAND_Q = 0.004       # a step of its signed byte, as the detail grid's; coarser where a hill was cut deeper
ROUGH = 0.38         # the steepest it leaves the rough along x or z; mown ground HOLD

# Ground between a tee and its green that the course grid planes off, and that
# hides the hole in reality: [E0, N0, E1, N1], laid as the height model has it.
# Tees held up by a wall (bake-scenery.mjs → `faces`): the ground drops there as it does in reality.
WALLED = {'sonnertorp': [6]}
KNOLLS = {'tyreso': [[684046, 6572540, 684106, 6572592]]}   # the rock in front of the sixth tee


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


class Green:
    def __init__(s, n, g, cm):
        s.n, s.x, s.z = n, g[0], g[1]
        k = np.arange(80) / 80 * 2 * math.pi
        s.r = np.interp(k * len(cm) / (2 * math.pi), np.arange(len(cm) + 1), np.r_[cm, cm[0]]) / 100 if cm else \
            1 / np.hypot(np.cos(k) / g[2], np.sin(k) / g[3])

    def leave(s, o, shut, x, z):
        """How far the bank may reach, in each of 80 directions: water on one side
        is no reason to plane the other three."""
        a = np.floor(np.arctan2(z - s.z, x - s.x)[shut] / (2 * math.pi) * 80).astype(int) % 80
        s.rooms = np.full(80, 9.0)
        np.minimum.at(s.rooms, a, o[shut])
        s.rooms = ndimage.uniform_filter1d(ndimage.minimum_filter1d(s.rooms, 13, mode='wrap'), 9, mode='wrap')
        s.rooms = np.clip(s.rooms, 0.4, GREEN_OUT)
        s.room = float(s.rooms.max())

    def room_at(s, x, z):
        a = np.arctan2(z - s.z, x - s.x) % (2 * math.pi)
        return np.interp(a / (2 * math.pi) * 80, np.arange(81), np.r_[s.rooms, s.rooms[0]])

    def off(s, x, z):
        a = np.arctan2(z - s.z, x - s.x) % (2 * math.pi)
        return np.hypot(x - s.x, z - s.z) - np.interp(a / (2 * math.pi) * 80, np.arange(81), np.r_[s.r, s.r[0]])

    def box(s):
        a = float(s.r.max()) + s.room + STEP
        return [s.x - a, s.z - a, s.x + a, s.z + a]


class Knoll:
    def __init__(s, x0, z0, x1, z1):
        s.b, s.room = (x0, z0, x1, z1), 1.6

    def off(s, x, z):
        return np.hypot(np.maximum(0, np.maximum(s.b[0] - x, x - s.b[2])), np.maximum(0, np.maximum(s.b[1] - z, z - s.b[3])))

    def box(s):
        a = s.room + STEP
        return [s.b[0] - a, s.b[1] - a, s.b[2] + a, s.b[3] + a]


def tyreso(raw):
    """Tyresö is older than the pipeline: turned a quarter (+x south, +z west), its tees courses.js's own."""
    raw.update(base=0, frame={'e': 684990, 'n': 6572720, 'm': 5.5, 'turned': True})
    raw['ponds'] = [[p] for p in raw['ponds']] + raw['pondLobes']


def calm(y, inside, d, steep):
    """y with no slope inside over `steep` (one, or one a point: the least of two holds
    between them), moving as little as it can."""
    y, steep = y.copy(), np.broadcast_to(steep, y.shape)
    for _ in range(1500):
        most = 0
        for ax in (0, 1):
            a = [slice(None)] * 2; b = [slice(None)] * 2
            for first in (0, 1):
                a[ax] = slice(first, y.shape[ax] - 1, 2); b[ax] = slice(first + 1, None, 2)
                p, q = y[tuple(a)], y[tuple(b)]
                m = min(p.shape[ax], q.shape[ax])
                cut = [slice(None)] * 2; cut[ax] = slice(0, m); cut = tuple(cut)
                p, q = p[cut], q[cut]
                on = inside[tuple(a)][cut] & inside[tuple(b)][cut]
                most_here = np.minimum(steep[tuple(a)][cut], steep[tuple(b)][cut]) * d
                over = np.where(on, np.sign(q - p) * np.maximum(0, np.abs(q - p) - most_here), 0)
                p += over / 2; q -= over / 2
                most = max(most, float(np.abs(over).max(initial=0)))
        if most < 1e-4:
            break
    return y


def fw_discs(raw):
    """Where play is, as discs: the fairway paint, the greens, the tees and the sand."""
    out = [q[:3] for q in raw['fairways']]
    for q in raw['holes']:
        out += [(*q['green'][:2], max(q['green'][2:4])), (*q['tee'], q.get('teeR') or 1.1)]
    return out + [(b[1], b[2], max(b[3:5])) for b in raw['bunkers']]


def tees_of(raw):
    """Every tee as large as the game mows it (courses.js → autoGround)."""
    hs, sh = raw['holes'], raw.get('shapes') or {}
    stone = (raw.get('scenery') or {}).get('stoneTees') or []
    out = []
    for i, h in enumerate(hs):
        if h['n'] in stone:       # the game raises those itself
            continue
        x, z = h['tee']
        if raw['frame'].get('turned'):       # courses.js → tyresoGround: teeR 1.22, as teeFrom cuts it
            out.append(Tee(h['n'], x, z, *(h.get('teeBox') or (1.16 * 0.7, 1.16 * 1.12)), h.get('teeYaw') or math.atan2(h['green'][1] - z, h['green'][0] - x)))
            continue
        r = max(0.6, min([math.hypot(o['tee'][0] - x, o['tee'][1] - z) / 2.25 for o in hs if o is not h] + [h.get('teeR') or 1.1]))
        yaw = (sh.get('teeYaw') or [None] * len(hs))[i]
        if yaw is None:
            yaw = math.atan2(h['green'][1] - z, h['green'][0] - x)
        w, l = r * 0.7, r * 1.12
        if sh.get('teeBox') and sh['teeBox'][i][1] < 1:      # a round or a short one, said in the recipe
            w, l = sh['teeBox'][i]
        out.append(Tee(h['n'], x, z, w, l, yaw))
    return out + [Tee(0, *t) for t in sh.get('tees') or []]


def bake(club):
    path = os.path.join(HERE, '..', 'js', 'tyreso-ground.js' if club == 'tyreso' else f'club-{club}.js')
    text = re.sub(r'^    raw\.(fine|shaped) = .*\n', '', open(path, encoding='utf8').read(), flags=re.M)
    raw = json.JSONDecoder().raw_decode(text[text.index('raw = ') + 6:])[0]
    if club == 'tyreso':
        tyreso(raw)
    f, M, ex, nx, nz = raw['frame'], raw['frame']['m'], raw['exag'], raw['nx'], raw['nz']
    h = np.frombuffer(base64.b64decode(raw['hb64']), '<u2').reshape(nz, nx) * 0.01 + raw['base']
    dg = raw.get('detail')
    dh = np.frombuffer(base64.b64decode(dg['b64']), np.int8).reshape(dg['nz'], dg['nx']) * dg['q'] if dg else None

    def grid(x, z):
        y = bilinear(h, x, z, raw['x0'], raw['z0'], raw['d'])
        return y + bilinear(dh, x, z, dg['x0'], dg['z0'], dg['d']) if dh is not None else y

    def at(x, z):
        return (f['e'] - z * M, f['n'] - x * M) if f.get('turned') else (f['e'] - x * M, f['n'] + z * M)

    knolls, walled = [], WALLED.get(club, [])
    tees = tees_of(raw)
    for e0, n0, e1, n1 in KNOLLS.get(club, []):
        knolls.append(Knoll((f['n'] - n1) / M, (f['e'] - e1) / M, (f['n'] - n0) / M, (f['e'] - e0) / M))
    spots = [(t.x, t.z) for t in tees] + [q['green'][:2] for q in raw['holes']]
    e, n = zip(*(at(*p) for p in spots))
    box = (min(e) - 60, min(n) - 60, max(e) + 60, max(n) + 60)
    with tempfile.TemporaryDirectory() as work:
        maps = [falls.sheet(tn, te, box, work) for tn in range(int(box[1] // 1e4), int(box[3] // 1e4) + 1)
                for te in range(int(box[0] // 1e4), int(box[2] // 1e4) + 1)]

    # One picture of all the sheets: read one by one, a green across a seam has a metre missing.
    e0, n1, res = min(j['E0'] for _, j in maps), max(j['N1'] for _, j in maps), maps[0][1]['res']
    put = [(m, round((n1 - j['N1']) / res), round((j['E0'] - e0) / res)) for m, j in maps]
    land = np.full((max(r + m.shape[0] for m, r, c in put), max(c + m.shape[1] for m, r, c in put)), np.nan)
    for m, r, c in put:
        land[r:r + m.shape[0], c:c + m.shape[1]] = m

    def scan(x, z):
        E, N = at(x, z)
        col, row = (E - e0) / res - 0.5, (n1 - N) / res - 0.5
        on = (col >= 0) & (row >= 0) & (col < land.shape[1] - 1) & (row < land.shape[0] - 1)
        return np.where(on, bilinear(land, col, row, 0, 0, 1), np.nan) * ex / M

    # The bake's zero: the fairways lie where the scan has them.
    fw = np.array([d[:2] for d in raw['fairways']], float)
    fx, fz = fw[:, 0], fw[:, 1]
    zero = np.nanmedian(scan(fx, fz) - grid(fx, fz))

    X0, Z0 = raw['x0'], raw['z0']
    W, H, border = (nx - 1) * raw['d'], (nz - 1) * raw['d'], 13
    wet = [tuple(l[:3]) for p in raw.get('ponds') or [] for l in p]
    # A creek is cut into the grid's own banks: ground moved beside it spills its water.
    # A green's bank may come as near as the ditch is really wide, a tee's keeps further off.
    thin = list(wet)
    for c in raw.get('streams') or []:
        for (x0, z0), (x1, z1) in zip(c['pts'], c['pts'][1:]):
            k = max(1, math.ceil(math.hypot(x1 - x0, z1 - z0) / 0.3))
            line = [(x0 + (x1 - x0) * i / k, z0 + (z1 - z0) * i / k) for i in range(k + 1)]
            # `open`: a ditch the scan sees the bed of. The layer lays its real banks, and the water in them.
            if not c.get('open'):
                wet += [(*p, c['w'] / 2 + 0.8) for p in line]
            thin += [(*p, (c.get('thin') or c['w']) / 2 + 0.35) for p in line]
    tiles = [(t[0], t[1], q['d'], q['d']) for q in raw.get('rivers') or [] for t in q['tiles']]
    tiles += [tuple(t[:4]) for t in (raw.get('sea') or {}).get('tiles') or []]
    notes = []

    # Every bunker is filled level with its lips: the game digs its own.
    cuts = (raw.get('shapes') or {}).get('bunkers', [])
    sand = [Green(0, b[1:5], cuts[i] if i < len(cuts) else 0) for i, b in enumerate(raw['bunkers'])]

    def real_at(x, z):
        real, base = scan(x, z) - zero, grid(x, z)
        real = np.where(np.isfinite(real), real, base)
        pit = np.zeros(x.shape, bool)
        for b in sand:
            if x.min() - 3 < b.x < x.max() + 3 and z.min() - 3 < b.z < z.max() + 3:
                pit |= b.off(x, z) < 0.12
        if pit.any() and not pit.all():
            i = ndimage.distance_transform_edt(pit, return_distances=False, return_indices=True)
            fill = real[tuple(i)]
            for _ in range(300):
                fill = np.where(pit, ndimage.uniform_filter(fill, 3, mode='nearest'), real)
            real = fill
        return real

    ground = None
    if not dg and club == 'tyreso':      # no detail grid of its own: the layer says how fine its ground is drawn
        d = 0.6
        dg = {'x0': X0, 'z0': Z0, 'd': d, 'nx': int(W / d), 'nz': int(H / d)}
    if dg:
        d = dg['d']
        x, z = np.meshgrid(dg['x0'] + np.arange(dg['nx']) * d, dg['z0'] + np.arange(dg['nz']) * d)
        off = np.full(x.shape, 99.0)
        for q in fw_discs(raw):
            off = np.minimum(off, np.hypot(x - q[0], z - q[1]) - q[2])
        mown = off < 0.5
        k = 1 - ease((off - NEAR) / FADE)
        k *= ease((np.minimum(np.minimum(x - X0, z - Z0), np.minimum(W + X0 - x, H + Z0 - z)) - border) / FADE)
        # Water lies in banks laid for it, and a pond in a box of ground raised to hold it.
        for l in wet:
            k *= ease((np.hypot(x - l[0], z - l[1]) - l[2] - 0.6) / 1.5)
        holds = [(min(l[0] - l[2] for l in p), min(l[1] - l[2] for l in p), max(l[0] + l[2] for l in p), max(l[1] + l[2] for l in p))
                 for p in raw.get('ponds') or []] + [(q[0], q[1], q[0] + q[2], q[1] + q[3]) for q in tiles]
        base = grid(x, z)
        # A mean over the cell, as the detail grid has it.
        real = sum(real_at(x + a * d / 3, z + b * d / 3) for a in (-1, 0, 1) for b in (-1, 0, 1)) / 9
        for b in holds:
            box = np.hypot(np.maximum(0, np.maximum(b[0] - x, x - b[2])), np.maximum(0, np.maximum(b[1] - z, z - b[3])))
            # Ground may rise there, never sink towards the water.
            real = np.where(box < 2.5, np.maximum(real, base + (real - base) * ease((box - 1) / 1.5)), real)
        v = k * (real - base)
        # Gentle by a green, whose own finer patch has the bank: a kink of this layer between
        # two of that one's points would come on top.
        near = np.min([np.hypot((x - q['green'][0]) / (q['green'][2] + 1), (z - q['green'][1]) / (q['green'][3] + 1)) for q in raw['holes']], axis=0) < 1
        v = calm(base + v, k > 0, d, np.where(near, 0.14, np.where(mown, HOLD, ROUGH)) * ex) - base
        v = np.where(k > 0, v, 0)
        step = max(LAND_Q, min(2.5 * LAND_Q, float(np.abs(v).max()) / 127))
        b = np.clip(np.round(v / step), -127, 127).astype(np.int8)
        rows, cols = np.nonzero(b.any(1))[0], np.nonzero(b.any(0))[0]
        r0, r1, c0, c1 = max(0, rows[0] - 1), rows[-1] + 2, max(0, cols[0] - 1), cols[-1] + 2
        b = b[r0:r1, c0:c1]
        ground = {'x0': round(dg['x0'] + c0 * d, 3), 'z0': round(dg['z0'] + r0 * d, 3), 'd': d, 'nx': b.shape[1], 'nz': b.shape[0], 'exag': ex, 'q': round(step, 5),
                  'b64': base64.b64encode(b.tobytes()).decode()}
        lie, lx, lz, flat = b * round(step, 5), ground['x0'], ground['z0'], grid

        def grid(x, z):
            on = (x >= lx) & (z >= lz) & (x <= lx + (lie.shape[1] - 1) * d) & (z <= lz + (lie.shape[0] - 1) * d)
            return flat(x, z) + np.where(on, bilinear(lie, x, z, lx, lz, d), 0)

    for t in tees:
        t.room = OUT
        a = np.arange(-6, 6.01, 0.2)
        x, z = np.meshgrid(t.x + a, t.z + a)
        o = t.off(x, z)
        shut = np.minimum(np.minimum(x - X0, z - Z0), np.minimum(W + X0 - x, H + Z0 - z)) < border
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

    shapes = (raw.get('shapes') or {}).get('greens') or []
    greens = []
    for i, q in enumerate(raw['holes']):
        g = Green(q['n'], q['green'], shapes[i] if i < len(shapes) else 0)
        a = np.arange(-9, 9.01, 0.2)
        x, z = np.meshgrid(g.x + a, g.z + a)
        o = g.off(x, z)
        shut = np.minimum(np.minimum(x - X0, z - Z0), np.minimum(W + X0 - x, H + Z0 - z)) < border
        for l in thin:
            shut |= np.hypot(x - l[0], z - l[1]) < l[2] + 0.3
        for t in tiles:
            shut |= (x > t[0] - 1) & (x < t[0] + t[2] + 1) & (z > t[1] - 1) & (z < t[1] + t[3] + 1)
        # Water that close was laid to the grid's own banks: the bank there stays.
        g.leave(o, shut, x, z)
        real, base = scan(x, z) - zero, grid(x, z)
        on = o < 0
        if not np.isfinite(real[on]).all():
            notes.append(f'green {g.n}: no heights')
            continue
        g.up = float((real - base)[on].mean()) * M / ex
        if abs(g.up) > MOST:
            notes.append(f'green {g.n}:{g.up:+.1f} m?')
            continue
        # With no room for a bank on some side it keeps its shape and the grid's level, but for
        # one that stands up: one that lies lower would end in a pit among the grid's banks.
        # The sides with room have their own ground either way: a hill behind it is still there.
        tight = float(g.rooms.min())
        if 0 <= g.up < 0.6:
            g.shift = 0
        else:
            g.shift = -float((real - base)[on].mean()) * (1 - float(ease((tight - 0.4) / 0.8)))
        greens.append(g)

    def lay(x, z):
        """What a patch adds to the grid."""
        real, base = real_at(x, z), grid(x, z)
        green = np.zeros(x.shape)
        for g in greens:
            o = g.off(x, z)
            if o.min() > g.room:
                continue
            on = o < 0.15
            if on.any():
                # The scan's own grain is a few centimetres; a mower's is not.
                soft = ndimage.gaussian_filter(real, 1.1, mode='nearest')
                y = calm(soft, on, STEP, STEEP * ex)
                # A green that slopes more than MEAN on the whole keeps its shape, gentler.
                dz, dx = np.gradient(y, STEP)
                k = min(1, MEAN * ex / float(np.hypot(dx, dz)[o < 0].mean()))
                mid = float(y[o < 0].mean())
                y = mid + (y - mid) * k
                far = ndimage.distance_transform_edt(~on, return_distances=False, return_indices=True)
                real = np.where(on, y, real + (y - real)[tuple(far)] * (1 - ease((o - 0.15) / 1.4)))
            # Beside water the bank starts inside the green: 5 m at the least.
            room = g.room_at(x, z)
            edge = np.minimum(0.36, room - 0.95)
            k = 1 - ease((o - edge) / (room - edge))
            real = real + g.shift * k
            green = np.maximum(green, k)
        for q in knolls:
            green = np.maximum(green, 1 - ease(q.off(x, z) / q.room))
        top = np.zeros(x.shape); share = np.zeros(x.shape); hold = np.zeros(x.shape); keep = green
        for t in tees:
            o = t.off(x, z)
            w = 1 - ease(o / (0.24 if t.n in walled else BANK))
            # Between two tees the nearer one counts for more, and on a tee only its own.
            s = w / (o + 1e-4)
            top += s * t.y; share += s
            hold = np.maximum(hold, w)
            keep = np.maximum(keep, 1 - ease((o - BANK * 0.6) / (t.room - BANK * 0.6)))
        y = real + hold * (np.divide(top, share, out=np.zeros(x.shape), where=share > 0) - real)
        return keep * (y - base)

    # Patches add up in the game, so tees and greens whose banks meet share one.
    boxes = [t.box() for t in tees + greens + knolls]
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
    fine = [ground] if ground else []
    for b in boxes:
        x0, z0 = round(b[0], 2), round(b[1], 2)
        cx, cz = math.ceil((b[2] - x0) / STEP) + 1, math.ceil((b[3] - z0) / STEP) + 1
        x, z = np.meshgrid(x0 + np.arange(cx) * STEP, z0 + np.arange(cz) * STEP)
        v = lay(x, z)
        # No bank steeper than a ball can rest on; what the grid has is its own.
        base = grid(x, z)
        soft = np.abs(v) > 1e-4
        for t in tees:
            if t.n in walled:
                soft &= t.off(x, z) > 0.9
        by = np.zeros(x.shape, bool)
        for t in tees:
            by |= t.off(x, z) < 1.4
        for t in tees:           # the turf at its very edge is mown, and holds less
            by &= t.off(x, z) > 0.25
        for g in greens:
            by &= g.off(x, z) > 0.8
        for q in raw['fairways']:
            by &= np.hypot(x - q[0], z - q[1]) > q[2] + 0.25
        collar = np.zeros(x.shape, bool)       # mown, and the byte's own steps come on top
        for g in greens:
            collar |= (g.off(x, z) > 0.1) & (g.off(x, z) < 0.55)
        soft |= collar
        v = calm(base + v, soft, STEP, np.where(collar, COLLAR, np.where(by, DROP, HOLD)) * ex) - base
        # Off a patch the game carries its edge on, so the edge is nothing.
        v[0, :] = v[-1, :] = v[:, 0] = v[:, -1] = 0
        most = float(np.abs(v).max())
        if most * M / ex < LEAST and not any(b[0] < g.x < b[2] and b[1] < g.z < b[3] for g in greens):
            continue
        q = float(f'{most / 127:.3g}') * 1.01
        fine.append({'x0': x0, 'z0': z0, 'd': STEP, 'nx': cx, 'nz': cz, 'exag': ex, 'q': round(q, 7),
                     'b64': base64.b64encode(np.round(v / q).astype(np.int8).tobytes()).decode()})
    assert text.count(falls.MARK) == 1, path
    line = '    raw.fine = ' + json.dumps(fine, separators=(',', ':')) + ';\n    raw.shaped = ' + json.dumps([g.n for g in greens], separators=(',', ':')) + ';\n'
    open(path, 'w', encoding='utf8').write(text.replace(falls.MARK, (line if fine else '') + falls.MARK))
    ups = ' '.join(f"{t.n or 'f'}:{t.up:+.1f}" for t in tees)
    return f"{club}: {len(tees)} tees on {len(fine)} patches, {len(line) / 1024:.0f} KB; metres over the grid {ups}; greens {' '.join(f'{g.n}:{g.up:+.1f}' for g in greens)}" + (f"; left alone {' '.join(notes)}" if notes else '')


if __name__ == '__main__':
    clubs = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--all' in sys.argv:
        clubs = sorted(p[5:-3] for p in os.listdir(os.path.join(HERE, '..', 'js')) if re.match(r'club-.*\.js$', p))
    if not clubs:
        sys.exit('usage: bake-banks.py <club> [...] | --all')
    with ThreadPoolExecutor(4) as pool:
        for row in pool.map(bake, clubs):
            print(row)
