#!/usr/bin/env python3
# The land round a real course, off the height model: what stands on the
# horizon, written into the club's own file (js/club-<id>.js → raw.horizon).
# js/render-horizon.js draws it; REAL-COURSES.md → "The view past the course".
#
#   pip install rasterio numpy tifffile imagecodecs pillow
#   python3 golf3d/tools/bake-horizon.py appelgarden            # writes the file
#   python3 golf3d/tools/bake-horizon.py appelgarden --look     # and a panorama to check, in <tmp>
#
# Heights: Lantmäteriet Markhöjdmodell (CC BY 4.0), read as overviews (16 or
# 32 m) of the 10 km tiles, so a club is a few MB and never a whole tile. The
# login is REAL-COURSES.md §8's. Land cover: ESA WorldCover 2021, 10 m (CC BY
# 4.0). No tile and no picture goes in the repository.
#
# A polar grid about the middle of the club's ground: ANG bearings (0 is
# north, clockwise) by RINGS distances from R0 to R1 metres, evenly spaced in
# log distance. Past NEAR a cell keeps the tallest thing in it as seen from the
# course, trees and all, so no crest falls between two rings.
import base64, json, math, os, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np

ANG, RINGS, R0, R1, NEAR = 720, 32, 250.0, 28000.0, 1200.0
CANOPY = 14.0                       # m, what a wood adds to a skyline
WATER, WOOD, FIELD, GRASS, TOWN, HEATH = range(6)
COVER = {10: WOOD, 20: HEATH, 30: GRASS, 40: FIELD, 50: TOWN, 60: HEATH, 80: WATER, 90: GRASS, 95: WOOD, 100: HEATH}
# The two courses with a baker of their own: file, east and north of the game's
# (0, 0), and the sine and cosine of its turn (bake-sveg.mjs, bake-tyreso.mjs → toReal).
_c, _s = (263 / math.hypot(263, 108), 108 / math.hypot(263, 108))
FRAMES = {
    'sveg': ('sveg-ground.js', 471859 + _s * 3 * 5.5, 6876750 - _c * 3 * 5.5, _s, _c),
    'tyreso': ('tyreso-ground.js', 684990, 6572720, 0, -1),
}
HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.join(tempfile.gettempdir(), 'golf3d-auto', 'horizon')
os.makedirs(WORK, exist_ok=True)


def tiles(lon0, lat0, lon1, lat1):
    out, url = [], ('https://api.lantmateriet.se/stac-hojd/v1/search?collections=dtm-cog&limit=100'
                    f'&bbox={lon0:.4f},{lat0:.4f},{lon1:.4f},{lat1:.4f}')
    while url:
        d = json.loads(subprocess.check_output(['curl', '-sS', url]))
        for f in d['features']:
            out += [a['href'] for a in f['assets'].values() if a['href'].endswith('.tif')]
        url = next((l['href'] for l in d['links'] if l['rel'] == 'next'), None)
    return sorted(set(out))


def heights(E, N, to_wgs):
    """A 20 m height map of the square the horizon reaches, sea and abroad at 0."""
    res, n = 20.0, int(2 * R1 / 20)
    H = np.zeros((n, n), np.float32)
    x0, y1 = E - R1, N + R1
    c = [to_wgs(E + a * R1, N + b * R1) for a in (-1, 1) for b in (-1, 1)]
    def fetch(url):
        name = url.split('/')[-1][:-4]                       # m625_37: N 6250 km, E 370 km
        tn, te = (int(v) * 10000 for v in name[1:].split('_'))
        gap = math.hypot(max(te - E, E - te - 10000, 0), max(tn - N, N - tn - 10000, 0))
        if gap > R1:
            return None
        lvl = 4 if gap < 6000 else 5
        out = os.path.join(WORK, f'{name}-{lvl}')
        # A tile cut short by the sea is a small file with fewer overviews.
        for l in range(lvl, 0, -1):
            if os.path.exists(out + '.npy'):
                break
            subprocess.run([sys.executable, '-I', os.path.join(HERE, 'trace-kit', 'cogwin.py'), url,
                            str(te), str(tn), str(te + 10000), str(tn + 10000), str(l), out + '.png'],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return out

    got = 0
    with ThreadPoolExecutor(4) as pool:
        found = list(pool.map(fetch, tiles(min(p[0] for p in c), min(p[1] for p in c), max(p[0] for p in c), max(p[1] for p in c))))
    for out in filter(None, found):
        a, j = np.load(out + '.npy'), json.load(open(out + '.npy.json'))
        # Only where the tile has ground: short tiles do not reach their square's corners.
        xs, ys = x0 + (np.arange(n) + 0.5) * res, y1 - (np.arange(n) + 0.5) * res
        cols, rows = np.floor((xs - j['E0']) / j['res']).astype(int), np.floor((j['N1'] - ys) / j['res']).astype(int)
        kx, ky = np.flatnonzero((cols >= 0) & (cols < a.shape[1])), np.flatnonzero((rows >= 0) & (rows < a.shape[0]))
        v = a[np.ix_(rows[ky], cols[kx])]
        H[np.ix_(ky, kx)] = np.where(np.isfinite(v), v, H[np.ix_(ky, kx)])
        got += 1
    print(f'{got} height tiles, {H.min():.0f} to {H.max():.0f} m')
    return lambda e, m: H[np.asarray((y1 - m) / res).astype(int).clip(0, n - 1), np.asarray((e - x0) / res).astype(int).clip(0, n - 1)]


def cover(E, N):
    """Land cover on a 20 m map of the same square, sea where there is none."""
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.vrt import WarpedVRT
    n = int(2 * R1 / 20)
    out = np.full((n, n), WATER, np.uint8)
    tr = rasterio.transform.from_origin(E - R1, N + R1, 20, 20)
    lons, lats = rasterio.warp.transform('EPSG:3006', 'EPSG:4326', [E - R1, E + R1] * 2, [N - R1] * 2 + [N + R1] * 2)
    for la in range(int(min(lats) // 3 * 3), int(max(lats)) + 1, 3):
        for lo in range(int(min(lons) // 3 * 3), int(max(lons)) + 1, 3):
            u = f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{la:02d}E{lo:03d}_Map.tif'
            with rasterio.open(u) as d, WarpedVRT(d, crs='EPSG:3006', transform=tr, width=n, height=n, resampling=Resampling.nearest, nodata=0) as v:
                a = v.read(1)
            for code, kind in COVER.items():
                out[a == code] = kind
    return lambda e, m: out[np.asarray((N + R1 - m) / 20).astype(int).clip(0, n - 1), np.asarray((e - E + R1) / 20).astype(int).clip(0, n - 1)]


def bake(club, look):
    import rasterio.warp
    path = os.path.join(HERE, '..', 'js', FRAMES[club][0] if club in FRAMES else f'club-{club}.js')
    text = open(path, encoding='utf8').read()
    # Its own line, before the one every ground file has, so two sessions
    # baking different things into one club do not meet on the same line.
    text = re.sub(r'^    raw\.horizon = .*\n', '', text, flags=re.M)
    raw = json.JSONDecoder().raw_decode(text[text.index('raw = ') + 6:])[0]
    W, D, M = (raw['nx'] - 1) * raw['d'], (raw['nz'] - 1) * raw['d'], 5.5
    # Where the game's (0, 0) is, and which way it is turned: a step of x goes
    # (-s, c) in east and north, and a step of z goes (c, s).
    if club in FRAMES:
        _, e0, n0, s, c = FRAMES[club]
    else:
        e0, n0, s, c = raw['frame']['e'], raw['frame']['n'], 1, 0       # x grows to the west (auto-course.mjs)
    to_en = lambda x, z: (e0 + (-s * x + c * z) * M, n0 + (c * x + s * z) * M)
    E, N = to_en(raw['x0'] + W / 2, raw['z0'] + D / 2)
    to_wgs = lambda e, n: tuple(v[0] for v in rasterio.warp.transform('EPSG:3006', 'EPSG:4326', [e], [n]))
    hgt, cov = heights(E, N, to_wgs), cover(E, N)
    # The height of the ground's own edge is the game's nought.
    t = np.linspace(-1, 1, 41)
    x, z = raw['x0'] + W / 2, raw['z0'] + D / 2
    rim = np.concatenate([hgt(*to_en(x + k * W / 2, z + t * D / 2)) for k in (-1, 1)] +
                         [hgt(*to_en(x + t * W / 2, z + k * D / 2)) for k in (-1, 1)])
    base = float(rim.mean())
    eye = float(hgt(np.array([E]), np.array([N]))[0]) + 3
    th = np.arange(ANG) / ANG * 2 * np.pi
    step = math.log(R1 / R0) / (RINGS - 1)
    H, K = np.zeros((RINGS, ANG)), np.zeros((RINGS, ANG), np.uint8)
    for i in range(RINGS):
        mid = R0 * math.exp(i * step)
        if mid < NEAR:
            ds = np.array([mid])
            ths = th[None, :]
        else:
            ds = np.arange(mid * math.exp(-step / 2), min(R1, mid * math.exp(step / 2)), max(20, mid * 0.006))
            ths = th[None, :]
        d = ds[:, None]
        # Three looks across each bearing's width, or a narrow top slips between.
        best = np.full(ANG, -9.0)
        for off in ((0,) if mid < NEAR else (-0.33, 0, 0.33)):
            q = ths + off * 2 * np.pi / ANG
            e, n = E + np.sin(q) * d, N + np.cos(q) * d
            h, k = hgt(e, n), cov(e, n)
            tan = (h + CANOPY * (k == WOOD) - eye) / d
            j = tan.argmax(0)
            v = tan[j, np.arange(ANG)]
            hit = v > best
            best = np.where(hit, v, best)
            H[i] = np.where(hit, h[j, np.arange(ANG)], H[i])
            K[i] = np.where(hit, k[j, np.arange(ANG)], K[i])
    H = np.maximum(H, 0)
    q = max(1.0, H.max() / 255)
    hb = np.round(H / q).astype(np.uint8)
    land = {'x0': raw['x0'], 'z0': raw['z0'], 'w': W, 'd': D, 'm': M, 'turn': [round(s, 8), round(c, 8)],
            'ang': ANG, 'rings': RINGS, 'r0': R0, 'r1': R1, 'q': round(q, 4), 'base': round(base, 1),
            'h': base64.b64encode(hb.tobytes()).decode(), 'k': base64.b64encode(K.tobytes()).decode()}
    mark = '    delete raw.hb64;\n'
    assert text.count(mark) == 1, path
    text = text.replace(mark, '    raw.horizon = ' + json.dumps(land, separators=(',', ':')) + ';\n' + mark)
    open(path, 'w', encoding='utf8').write(text)
    print(f'{club}: edge at {base:.1f} m, highest {H.max():.0f} m, {(len(land["h"]) * 2) / 1024:.0f} KB')
    dist = R0 * np.exp(np.arange(RINGS) * step)
    tan = (H + CANOPY * (K == WOOD) - eye - (dist ** 2 / 14.6e6)[:, None]) / dist[:, None]
    for b0 in range(0, 360, 30):
        s = tan[:, int(b0 * ANG / 360)]
        print(f'  bearing {b0:3d}: skyline {math.degrees(s.max()):.2f} deg at {dist[s.argmax()] / 1000:.1f} km')
    if look:
        from PIL import Image
        P, col = np.full((300, ANG * 2, 3), (214, 226, 232), np.uint8), np.array([(70, 110, 150), (52, 84, 48), (170, 160, 92), (112, 140, 76), (176, 130, 110), (120, 110, 90)])
        for i in range(RINGS - 1, -1, -1):
            f = math.exp(-dist[i] / 12000)
            top = (200 - np.degrees(np.arctan(tan[i])) * 40).astype(int).clip(0, 299)
            for x in range(ANG):
                P[top[x]:, x * 2:x * 2 + 2] = col[K[i, x]] * f + np.array((214, 226, 232)) * (1 - f)
        Image.fromarray(P).save(os.path.join(WORK, club + '.png'))
        print(os.path.join(WORK, club + '.png'))


clubs = [a for a in sys.argv[1:] if not a.startswith('--')]
if not clubs:
    sys.exit('usage: bake-horizon.py <club> [...] [--look]')
for c in clubs:
    bake(c, '--look' in sys.argv)
