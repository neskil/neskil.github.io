# Scratch: Äppelgården's trace, from hole lines in laser px (1 m cells,
# north up) to tools/traces/appelgarden.json in WGS 84.
import json, math, sys
sys.path.insert(0, __import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)), '..'))
from sweref import to_wgs
import os
K = os.path.dirname(os.path.abspath(__file__)) + '/'
D = os.environ.get('APPEL_WORK', K)
meta = json.load(open(K + 'grid.json')); n = meta['n']
F = json.load(open(K + 'cps-fit.json')); A, t = F['A'], F['t']
def m2l(p): return (A[0][0]*p[0] + A[0][1]*p[1] + t[0], A[1][0]*p[0] + A[1][1]*p[1] + t[1])
def ll(p):  # laser px -> [lat, lon]
    N = meta['N0'] + (n - p[1]); E = meta['E0'] + p[0]
    la, lo = to_wgs(N, E); return [round(la, 6), round(lo, 6)]
H = json.load(open(K + 'laser-holes.json'))
# Last adjustments after looking at the relief (laser px).
H['1'] = [[712, 842], [758, 620], [760, 537]]
H['10'][0] = [304, 718]
H['12'][-1] = [784, 324]
H['15'][0] = [455, 507]
H['17'][-1] = [888, 372]
# Greens at least GREEN_SEP apart, centre to centre, pushed apart evenly.
# Each pin stands on a terrace whose flank reaches 4.15 units (23 m) from
# the cup, and a green laid later copies the ground's terraces, so a pin
# closer than that plus its own 1.25-unit flat sits on the neighbour's flank:
# Äppelgården 12's, 22 m from 2's, rolled by 0.05. Greens 2 and 12 move 6 m.
GREEN_SEP = 34
for _ in range(4):
    for a in range(1, 19):
        for b in range(a + 1, 19):
            ga, gb = H[str(a)][-1], H[str(b)][-1]
            d = math.dist(ga, gb)
            if d >= GREEN_SEP: continue
            ux, uy = (gb[0] - ga[0]) / d, (gb[1] - ga[1]) / d; s = (GREEN_SEP - d) / 2 + 0.5
            H[str(a)][-1] = [round(ga[0] - ux * s), round(ga[1] - uy * s)]
            H[str(b)][-1] = [round(gb[0] + ux * s), round(gb[1] + uy * s)]
PAR = [4, 4, 5, 3, 4, 3, 4, 4, 4, 3, 4, 5, 3, 4, 3, 5, 3, 5]
# Green depth along the line and breadth, metres (the 2019 guide's D and B).
DB = [(15, 20), (21, 17), (19, 21), (20, 21), (19, 11), (18, 13), (20, 14), (15, 14), (26, 11),
      (18, 14), (23, 15), (21, 16), (18, 17), (13, 16), (20, 14), (21, 13), (20, 18), (22, 25)]
# The game's green: at least 23 m across. A green's edge waves in to 0.85 of
# its radius and the pin is cut up to 0.32 units off centre with a 1.25-unit
# flat round it, so the game's smallest green (1.7 units) let Äppelgården
# 16's clearing out onto the rough. 23 m (2.04 units as baked) keeps its wave
# outside the clearing; the owner asked for bigger greens anyway.
GREEN_MIN = 23
def gsize(i):
    d, b = DB[i]; return max(d, GREEN_MIN), max(b, GREEN_MIN)
def unit(a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy); return (dx / L, dy / L)
def ellipse(c, along, side, u, k=12):
    # u: unit vector along the hole (laser px, y down); right of the player is (-u.y, u.x) in y-down
    r = (-u[1], u[0])
    return [ll((c[0] + u[0]*along/2*math.cos(2*math.pi*i/k) + r[0]*side/2*math.sin(2*math.pi*i/k),
                c[1] + u[1]*along/2*math.cos(2*math.pi*i/k) + r[1]*side/2*math.sin(2*math.pi*i/k))) for i in range(k)]
def corridor(line, w, s0, s1):
    # the polyline from s0 to s1 metres along, buffered by w/2 with rounded ends
    segs = []; acc = 0
    for a, b in zip(line, line[1:]):
        L = math.dist(a, b); segs.append((a, b, acc, L)); acc += L
    def at(s):
        for a, b, a0, L in segs:
            if s <= a0 + L or (a, b) == segs[-1][:2]:
                f = (s - a0) / L; return (a[0] + (b[0]-a[0])*f, a[1] + (b[1]-a[1])*f), unit(a, b)
    pts = [at(s0 + (s1 - s0) * i / 10) for i in range(11)]
    left, right = [], []
    for (p, u) in pts:
        r = (-u[1], u[0])
        right.append((p[0] + r[0]*w/2, p[1] + r[1]*w/2)); left.append((p[0] - r[0]*w/2, p[1] - r[1]*w/2))
    cap = lambda p, u, sgn: [(p[0] + sgn*u[0]*w/2*math.cos(a) + (-u[1])*w/2*math.sin(a), p[1] + sgn*u[1]*w/2*math.cos(a) + u[0]*w/2*math.sin(a)) for a in [math.pi*k/6 - math.pi/2 for k in range(1, 6)]]
    p1, u1 = pts[-1]; p0, u0 = pts[0]
    ring = right + cap(p1, u1, 1)[::-1] + left[::-1] + cap(p0, u0, -1)
    return [ll(q) for q in ring], acc
out = {'holes': [], 'green': [], 'fairway': [], 'bunker': [], 'water_hazard': [], 'stream': []}
for i in range(18):
    line = H[str(i + 1)]; g = line[-1]; u = unit(line[-2], g)
    out['holes'].append({'ref': i + 1, 'par': PAR[i], 'line': [ll(p) for p in line]})
    d, b = gsize(i); out['green'].append(ellipse(g, d, b, u))
    L = sum(math.dist(a, c) for a, c in zip(line, line[1:]))
    if PAR[i] > 3:
        poly, _ = corridor(line, 30 if PAR[i] == 5 else 28, L * (0.25 if PAR[i] == 5 else 0.32), L - 22)
        out['fairway'].append(poly)
    else:
        poly, _ = corridor(line, 18, L - 40, L - 16)   # a short apron
        out['fairway'].append(poly)
# Bunkers by the green and on the hole: (hole, along from the green's centre
# (+ is past it), side (+ is the player's right), length, width), from the
# guide's hole pages.
SIDE = [(1, -5, 16, 12, 7), (1, -100, 18, 14, 7), (2, -6, -12, 10, 5), (5, -2, -14, 10, 5),
        (6, -12, 7, 12, 8), (8, -8, -12, 12, 6), (9, -6, 11, 10, 5), (10, 0, -12, 9, 4),
        (10, -4, 12, 8, 4), (11, -6, -10, 9, 4), (12, -170, 14, 40, 8), (13, -4, -11, 9, 5),
        (14, -6, -9, 8, 5), (14, -6, 9, 8, 5), (15, -5, 9, 8, 5), (16, -4, -10, 8, 4),
        (17, -3, -10, 8, 4), (17, 0, 11, 7, 4), (18, -150, 14, 12, 6)]
for hn, al, sd, ln, wd in SIDE:
    line = H[str(hn)]; g = line[-1]
    # walk back along the line `al` metres (negative) from the green
    s = -al; p = g; k = len(line) - 1
    while s > 0 and k > 0:
        a = line[k - 1]; L = math.dist(a, p)
        if s <= L: p = (p[0] + (a[0]-p[0])*s/L, p[1] + (a[1]-p[1])*s/L); s = 0
        else: s -= L; p = a; k -= 1
    u = unit(line[max(0, k - 1)], line[k]) if k > 0 else unit(line[0], line[1])
    if al > 0: p = (g[0] + u[0]*al, g[1] + u[1]*al)
    c = (p[0] + (-u[1])*sd, p[1] + u[0]*sd)
    # The game's green is bigger than most of the guide's (gsize), so a
    # bunker by the green is pushed out to clear it, lip and all.
    if abs(al) < 30:
        d, b = gsize(hn - 1)
        clear = max(d, b) / 2 + wd / 2 + 3.5
        off = math.dist(c, g)
        if off < clear: c = (g[0] + (c[0] - g[0]) * clear / off, g[1] + (c[1] - g[1]) * clear / off)
    out['bunker'].append(ellipse(c, ln, wd, u, 10))
# Fairway bunkers seen in the laser (laser px): centre, length, width, angle (deg, from east, y down)
for cx, cy, ln, wd, ang in [(462, 420, 50, 16, -34), (625, 352, 44, 14, -18), (645, 382, 48, 13, -20)]:
    u = (math.cos(math.radians(ang)), math.sin(math.radians(ang)))
    out['bunker'].append(ellipse((cx, cy), ln, wd, u, 10))
# and from the map (map px), along the nearest hole
for mx, my, hn in [(264, 672, 9), (346, 712, 8), (366, 761, 7), (281, 541, 14)]:
    c = m2l((mx, my)); line = H[str(hn)]; u = unit(line[0], line[-1])
    out['bunker'].append(ellipse(c, 14, 7, u, 10))
# Water OSM has not mapped: hole 1's pond, the moat round 18, the burn at 12 and 16.
lens = [(746, 556), (752, 575), (750, 600), (744, 612), (738, 632), (728, 640), (724, 628), (730, 610), (735, 590), (740, 570)]
out['water_hazard'].append([ll(p) for p in lens])
cx, cy, r0, r1 = 858, 688, 18.5, 25
ang = [math.radians(a) for a in range(-50, 231, 20)]   # y down: 90 is south; open to the north
ring = [(cx + r1*math.cos(a), cy + r1*math.sin(a)) for a in ang] + [(cx + r0*math.cos(a), cy + r0*math.sin(a)) for a in ang[::-1]]
out['water_hazard'].append([ll(p) for p in ring])
burn = [(704, 300), (720, 303), (735, 302), (745, 310), (750, 325), (748, 345), (750, 358), (758, 362), (765, 352), (767, 335), (769, 315), (775, 300), (786, 292), (796, 292)]
out['stream'].append([ll(p) for p in burn])
for k in ('green', 'fairway', 'bunker', 'water_hazard'):
    out[k] = [p + [p[0]] for p in out[k]]
doc = {
    'club': 'appelgarden',
    'source': 'Traced by hand for the course pipeline: hole lines, greens and bunkers read off Äppelgårdens GK\'s 2019 course guide (översiktskarta and hole pages, used as reference, not copied in) and placed on Lantmäteriet\'s 2025 laser scan, where the greens, bunkers and ponds still show. Fairways are 28–30 m corridors along the lines. REAL-COURSES.md §8 → "A club OSM has not mapped".',
    **out}
open(sys.argv[1], 'w').write(json.dumps(doc, separators=(',', ':')).replace('],[[', '],\n[[').replace('{"ref"', '\n{"ref"'))
for i in range(18):
    line = H[str(i+1)]; print(i+1, PAR[i], round(sum(math.dist(a, c) for a, c in zip(line, line[1:]))))
