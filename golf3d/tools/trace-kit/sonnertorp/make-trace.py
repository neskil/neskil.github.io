# Sönnertorp's trace: hole lines read off the club's course map (map px),
# moved onto Lantmäteriet's laser grid by the affine fit in cps-fit.json,
# with greens and tees snapped to the pads the laser shows (snap.json, laser
# px, 1 m cells, north up), out to tools/traces/sonnertorp.json in WGS 84.
# Since v1.427.0 greens, bunkers, ponds and fairways come off Lantmäteriet's
# 2026 aerial photo where it shows them: photo.json (read by eye) and
# photo-fairways.json (../photo-fairways.py, which reads laser-holes.json).
# usage: python3 -I make-trace.py ../../traces/sonnertorp.json
#   (re-run after photo-fairways.py whenever a hole line moves)
import json, math, os, sys
K = os.path.dirname(os.path.abspath(__file__)) + '/'
sys.path.insert(0, K + '..')
from sweref import to_wgs
meta = json.load(open(K + 'grid.json')); n = meta['n']
F = json.load(open(K + 'cps-fit.json')); A, t = F['A'], F['t']
def m2l(p): return (A[0][0]*p[0] + A[0][1]*p[1] + t[0], A[1][0]*p[0] + A[1][1]*p[1] + t[1])
def ll(p):  # laser px -> [lat, lon]
    N = meta['N0'] + (n - p[1]); E = meta['E0'] + p[0]
    la, lo = to_wgs(N, E); return [round(la, 6), round(lo, 6)]
M = json.load(open(K + 'map-holes.json'))
S = json.load(open(K + 'snap.json'))
H = {}
for k, line in M.items():
    L = [list(m2l(p)) for p in line]
    if 'g' + k in S: L[-1] = S['g' + k]
    if 't' + k in S: L[0] = S['t' + k]
    H[k] = [[round(v, 1) for v in p] for p in L]
NH = len(H)
PH = json.load(open(K + 'photo.json'))
for k, g in PH['greens'].items(): H[k][-1] = g
FW = json.load(open(K + 'photo-fairways.json')) if os.path.exists(K + 'photo-fairways.json') else {}
# Greens at least GREEN_SEP apart (REAL-COURSES.md §8, Äppelgården).
GREEN_SEP = 34
for _ in range(4):
    for a in range(1, NH + 1):
        for b in range(a + 1, NH + 1):
            ga, gb = H[str(a)][-1], H[str(b)][-1]
            d = math.dist(ga, gb)
            if d >= GREEN_SEP: continue
            ux, uy = (gb[0] - ga[0]) / d, (gb[1] - ga[1]) / d; s = (GREEN_SEP - d) / 2 + 0.5
            H[str(a)][-1] = [round(ga[0] - ux * s), round(ga[1] - uy * s)]
            H[str(b)][-1] = [round(gb[0] + ux * s), round(gb[1] + uy * s)]
# The scorecard (54 tee): par per hole. 13-18 replay 1-5 and 9 on the 18-hole card.
PAR = [4, 4, 5, 3, 4, 4, 4, 5, 3, 3, 4, 4]
# No guide gives green sizes: the pads the laser shows are ~30 x 22 m.
GREEN = (28, 24)
def unit(a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy); return (dx / L, dy / L)
def ellipse(c, along, side, u, k=12):
    r = (-u[1], u[0])
    return [ll((c[0] + u[0]*along/2*math.cos(2*math.pi*i/k) + r[0]*side/2*math.sin(2*math.pi*i/k),
                c[1] + u[1]*along/2*math.cos(2*math.pi*i/k) + r[1]*side/2*math.sin(2*math.pi*i/k))) for i in range(k)]
def corridor(line, w, s0, s1):
    segs = []; acc = 0
    for a, b in zip(line, line[1:]):
        L = math.dist(a, b); segs.append((a, b, acc, L)); acc += L
    def at(s):
        for a, b, a0, L in segs:
            if s <= a0 + L or (a, b) == segs[-1][:2]:
                f = (s - a0) / L; return (a[0] + (b[0]-a[0])*f, a[1] + (b[1]-a[1])*f), unit(a, b)
    pts = [at(s0 + (s1 - s0) * i / 14) for i in range(15)]
    left, right = [], []
    for (p, u) in pts:
        r = (-u[1], u[0])
        right.append((p[0] + r[0]*w/2, p[1] + r[1]*w/2)); left.append((p[0] - r[0]*w/2, p[1] - r[1]*w/2))
    cap = lambda p, u, sgn: [(p[0] + sgn*u[0]*w/2*math.cos(a) + (-u[1])*w/2*math.sin(a), p[1] + sgn*u[1]*w/2*math.cos(a) + u[0]*w/2*math.sin(a)) for a in [math.pi*k/6 - math.pi/2 for k in range(1, 6)]]
    p1, u1 = pts[-1]; p0, u0 = pts[0]
    ring = right + cap(p1, u1, 1)[::-1] + left[::-1] + cap(p0, u0, -1)
    return [ll(q) for q in ring], acc
def capsule(a, b, w, k=8):
    u = unit(a, b); r = (-u[1], u[0]); pts = []
    for i in range(k + 1):
        th = -math.pi/2 + math.pi*i/k
        pts.append((b[0] + u[0]*w/2*math.cos(th) + r[0]*w/2*math.sin(th), b[1] + u[1]*w/2*math.cos(th) + r[1]*w/2*math.sin(th)))
    for i in range(k + 1):
        th = math.pi/2 + math.pi*i/k
        pts.append((a[0] + u[0]*w/2*math.cos(th) + r[0]*w/2*math.sin(th), a[1] + u[1]*w/2*math.cos(th) + r[1]*w/2*math.sin(th)))
    return [ll(p) for p in pts]
out = {'holes': [], 'green': [], 'fairway': [], 'bunker': [], 'water_hazard': [], 'stream': []}
for i in range(NH):
    line = H[str(i + 1)]; g = line[-1]; u = unit(line[-2], g)
    out['holes'].append({'ref': i + 1, 'par': PAR[i], 'line': [ll(p) for p in line]})
    out['green'].append(ellipse(g, GREEN[0], GREEN[1], u))
    L = sum(math.dist(a, c) for a, c in zip(line, line[1:]))
    if FW.get(str(i + 1)):
        out['fairway'] += [[ll(q) for q in poly] for poly in FW[str(i + 1)]]
    elif PAR[i] > 3:
        poly, _ = corridor(line, 32 if PAR[i] == 5 else 30, L * (0.25 if PAR[i] == 5 else 0.32), L - 22)
    else:
        poly, _ = corridor(line, 18, max(8, L - 40), L - 16)   # a short apron
    if not FW.get(str(i + 1)): out['fairway'].append(poly)
# Bunkers where the photo shows sand, laid along the nearest hole's line.
def nearest_dir(c):
    best = None
    for line in H.values():
        for a, b in zip(line, line[1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]; t = max(0, min(1, ((c[0]-a[0])*dx + (c[1]-a[1])*dy) / (dx*dx + dy*dy)))
            d = math.dist(c, (a[0] + t*dx, a[1] + t*dy))
            if best is None or d < best[0]: best = (d, unit(a, b))
    return best[1]
for c in PH['bunkers']:
    out['bunker'].append(ellipse(c, 10, 7, nearest_dir(c), 10))
for a, b, w in PH['water']:
    out['water_hazard'].append(capsule(a, b, w))
# The ditches the map draws past 6/7 and 11 (map px).
for s in ([(128, 118), (120, 132), (105, 146), (90, 157), (75, 167), (62, 176)],
          [(398, 240), (412, 228), (428, 220), (445, 214), (460, 212)]):
    out['stream'].append([ll(m2l(p)) for p in s])
for k in ('green', 'fairway', 'bunker', 'water_hazard'):
    out[k] = [p + [p[0]] for p in out[k]]
doc = {
    'club': 'sonnertorp',
    'source': 'Traced by hand for the course pipeline: hole lines read off Sönnertorps GK\'s course map (sonnertorp_bana_karta, used as reference, not copied in), fitted to Lantmäteriet\'s 2025 laser scan on its ponds, walls and roads, with greens and tees snapped to the pads the laser shows. Pars from the club\'s scorecard. Greens, bunkers, ponds and fairways (the mown grass) read off Lantmäteriet\'s 2026 aerial photo (CC BY 4.0); par-3 aprons are the game\'s. REAL-COURSES.md §8 → "A club OSM has not mapped".',
    **out}
open(sys.argv[1], 'w').write(json.dumps(doc, separators=(',', ':')).replace('],[[', '],\n[[').replace('{"ref"', '\n{"ref"'))
json.dump(H, open(K + 'laser-holes.json', 'w'), indent=0)
for i in range(NH):
    line = H[str(i+1)]; print(i+1, PAR[i], round(sum(math.dist(a, c) for a, c in zip(line, line[1:]))))
