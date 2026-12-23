# The shore of Vänern by Mariestads GK → "lake" in tools/traces/mariestad-land.json,
# which auto-course.mjs (sea) lays the water by. OpenStreetMap has the shoreline
# as one way; the ring runs on out over the lake, past the ground's edges.
# usage: python3 -I make-land.py mariestad.osm
#   the .osm: api.openstreetmap.org/api/0.6/map?bbox=13.742,58.688,13.777,58.706
import json, math, os, sys
import xml.etree.ElementTree as ET
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from sweref import to_sweref
SHORE, LEVEL = '781974085', 44.35      # OSM way; metres, off the laser
root = ET.parse(sys.argv[1]).getroot()
at = {n.get('id'): (float(n.get('lat')), float(n.get('lon'))) for n in root.findall('node')}
way = next(w for w in root.findall('way') if w.get('id') == SHORE)
pts = [to_sweref(*at[q.get('ref')]) for q in way.findall('nd') if q.get('ref') in at]
pts = [(e, n) for n, e in pts]
def simple(p, tol):
    if len(p) < 3: return p
    (ax, ay), (bx, by) = p[0], p[-1]; L = math.hypot(bx - ax, by - ay) or 1e-9
    d = [abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / L for x, y in p]
    k = max(range(len(p)), key=lambda i: d[i])
    return [p[0], p[-1]] if d[k] < tol else simple(p[:k + 1], tol)[:-1] + simple(p[k:], tol)
near = [p for p in pts if 426800 < p[0] < 429400 and 6505600 < p[1] < 6508600]
line = [[round(e, 1), round(n, 1)] for e, n in simple(near, 1.2)]
a, b = line[0], line[-1]
ring = line + [[b[0] - 4000, b[1]], [b[0] - 4000, a[1] + 4000], [a[0], a[1] + 4000]]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'traces', 'mariestad-land.json')
doc = json.load(open(out)) if os.path.exists(out) else {'source': 'The shore: © OpenStreetMap contributors (trace-kit/mariestad/make-land.py)', 'hay': [], 'rock': []}
# The bathing beaches at Sandviken, off the 2024 photo (last four digits of E and N).
SAND = [[(7633, 7382), (7642, 7384), (7655, 7388), (7661, 7376), (7674, 7352), (7682, 7330), (7700, 7322), (7690, 7310), (7694, 7280), (7690, 7240), (7686, 7212), (7676, 7190), (7660, 7186), (7664, 7206), (7676, 7240), (7680, 7280), (7674, 7318), (7660, 7350)],
        [(7564, 7412), (7575, 7410), (7580, 7402), (7574, 7391), (7568, 7398)], [(7580, 7064), (7603, 7056), (7601, 7046), (7582, 7044)]]
doc.update(level=LEVEL, lake=[ring], sand=[[[420000 + e, 6500000 + n] for e, n in p] for p in SAND])
open(out, 'w').write('{' + ',\n'.join(json.dumps(k) + ': ' + json.dumps(v, ensure_ascii=False, separators=(',', ':')) for k, v in doc.items()) + '}\n')
print(len(near), len(line), line[0], line[-1])
