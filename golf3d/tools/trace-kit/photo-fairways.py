# Fairways off an aerial photo: where the grass is mown (not hay, not wood),
# split between holes by which hole line is nearest, kept where it touches
# the line. Read REAL-COURSES.md §8 → "Reading Lantmäteriet's aerial photo".
# usage: python3 -I photo-fairways.py photo.png photo.json laser-holes.json grid.json out.json [skip=9,10]
#   photo.png  : the photo north up (PNG made by cogwin.py), any resolution
#   photo.json : {"photo": {"E": west edge, "N": north edge, "res": metres per pixel}}
#   out.json   : {hole: [polygon, ...]} in laser px (1 m, north up)
import json, sys, math, numpy as np
from PIL import Image
from scipy import ndimage as nd
from skimage import measure
img, pj, hj, gj, oj = sys.argv[1:6]
opt = dict(a.split('=', 1) for a in sys.argv[6:])
skip = set(opt['skip'].split(',')) if 'skip' in opt else set()
P_all = json.load(open(pj)); P = P_all['photo']; G = json.load(open(gj)); NG = G['n']
OX, OY, RES = P['E'] - G['E0'], NG - (P['N'] - G['N0']), P['res']
im = np.asarray(Image.open(img).convert('RGB'), np.float32)
R_, G_, B_ = im[..., 0], im[..., 1], im[..., 2]; L = (R_ + G_ + B_) / 3
k = lambda r: 2 * round(r / RES * 0.32) + 1          # box sizes tuned at 0.32 m
gr = nd.uniform_filter(G_ - R_, k(4)); Ls = nd.uniform_filter(L, k(6))
tex = np.sqrt(np.maximum(nd.uniform_filter(L * L, k(4)) - nd.uniform_filter(L, k(4)) ** 2, 0))
# Mown grass in April: greener than the bleached hay, smooth, not as dark as wood.
mown = (gr > 11) & (tex < 9) & (Ls < 116) & ~((Ls < 70) & (tex > 5.5))
ys, xs = np.mgrid[0:NG, 0:NG].astype(np.float32)
f = nd.map_coordinates(nd.uniform_filter(mown.astype(np.float32), 3), [(ys - OY) / RES, (xs - OX) / RES], order=1, cval=0)
M = f > 0.5
# A still pond is as smooth and green as a fairway on the photo, and the
# laser grid has returns over it too, so ponds come from photo.json's
# "water" capsules ([[x0, y0], [x1, y1], width] in laser px).
for (ax, ay), (bx, by), w in P_all.get('water', []):
    dx, dy = bx - ax, by - ay; t = np.clip(((xs - ax) * dx + (ys - ay) * dy) / (dx * dx + dy * dy), 0, 1)
    M &= np.hypot(xs - ax - t * dx, ys - ay - t * dy) > w / 2 + 3
M = nd.binary_opening(nd.binary_closing(M, iterations=2), iterations=4)
H = json.load(open(hj)); keys = sorted(H, key=int)
def field(line):
    best = np.full((NG, NG), 1e9, np.float32); arc = np.zeros((NG, NG), np.float32); acc = 0
    for (ax, ay), (bx, by) in zip(line, line[1:]):
        dx, dy = bx - ax, by - ay; l2 = dx * dx + dy * dy
        t = np.clip(((xs - ax) * dx + (ys - ay) * dy) / l2, 0, 1)
        d = np.hypot(xs - ax - t * dx, ys - ay - t * dy)
        w = d < best; best[w] = d[w]; arc[w] = acc + t[w] * math.sqrt(l2); acc += math.sqrt(l2)
    return best, arc, acc
F = {k: field(H[k]) for k in keys}
near = np.argmin(np.stack([F[k][0] for k in keys]), 0)
out = {}
for i, k in enumerate(keys):
    if k in skip: continue
    d, arc, Lh = F[k]
    sel = M & (near == i) & (d < 30) & (arc > 35) & (arc < Lh - 12)
    lab, n = nd.label(sel); keep = np.zeros_like(sel)
    for j in range(1, n + 1):
        c = lab == j
        if c.sum() >= 250 and (d[c] < 14).any(): keep |= c
    keep = nd.binary_fill_holes(keep)
    sm = nd.gaussian_filter(np.pad(keep, 2).astype(float), 1.5)
    polys = []
    for cont in measure.find_contours(sm, 0.5):
        p = measure.approximate_polygon(cont, 1.5)
        if len(p) >= 5: polys.append([[round(float(c[1]) - 2, 1), round(float(c[0]) - 2, 1)] for c in p])
    out[k] = polys
    print(k, 'mown m2', int(keep.sum()), 'polygons', len(polys))
json.dump(out, open(oj, 'w'), separators=(',', ':'))
