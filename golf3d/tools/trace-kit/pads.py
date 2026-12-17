# Scratch: find raised flat pads (tees, raised greens) in a laser grid by
# local relief, and place each on the club map through the fit.
# usage: pads.py gridbase fit.json x0 y0 x1 y1 out.json   (laser px, north up)
import json, sys, math
import numpy as np
base, fitp = sys.argv[1], sys.argv[2]
x0, y0, x1, y1 = map(int, sys.argv[3:7])
meta = json.load(open(base + '.json')); n = meta['n']
h = np.fromfile(base + '-h.f32', dtype=np.float32).reshape(n, n)
h = np.flipud(np.nan_to_num(h, nan=float(np.nanmedian(h))))
def box(a, r):
    w = 2 * r + 1
    ap = np.pad(a, r + 1, mode='edge')
    cs = ap.cumsum(0).cumsum(1)
    s = cs[w:, w:] - cs[:-w, w:] - cs[w:, :-w] + cs[:-w, :-w]
    return (s / (w * w))[:a.shape[0], :a.shape[1]]
sm = h.copy()
for _ in range(3): sm = box(sm, 14)
rel = (h - sm)[y0:y1, x0:x1]
gy, gx = np.gradient(h[y0:y1, x0:x1])
flat = np.hypot(gx, gy) < 0.08
m = (rel > 0.22)
# label components
lab = np.zeros(m.shape, int); cur = 0; comps = []
H, W = m.shape
for sy in range(H):
    for sx in range(W):
        if m[sy, sx] and not lab[sy, sx]:
            cur += 1; st = [(sy, sx)]; lab[sy, sx] = cur; pts = []
            while st:
                y, x = st.pop(); pts.append((y, x))
                for dy, dx in ((1,0),(-1,0),(0,1),(0,-1)):
                    yy, xx = y+dy, x+dx
                    if 0 <= yy < H and 0 <= xx < W and m[yy, xx] and not lab[yy, xx]:
                        lab[yy, xx] = cur; st.append((yy, xx))
            comps.append(pts)
fit = json.load(open(fitp)); A = np.array(fit['A']); t = np.array(fit['t']); Ai = np.linalg.inv(A)
out = []
for pts in comps:
    if len(pts) < 40 or len(pts) > 2500: continue
    P = np.array(pts, float)
    fl = np.mean([flat[y, x] for y, x in pts])
    if fl < 0.6: continue
    c = P.mean(0); C = np.cov((P - c).T)
    ev, evec = np.linalg.eigh(C)
    L = 4 * math.sqrt(max(ev[1], 1e-6)); Wd = 4 * math.sqrt(max(ev[0], 1e-6))
    ang = math.degrees(math.atan2(evec[0, 1], evec[1, 1]))
    lx, ly = c[1] + x0, c[0] + y0
    mp = Ai @ (np.array([lx, ly]) - t)
    out.append({'laser': [round(lx, 1), round(ly, 1)], 'map': [round(mp[0], 1), round(mp[1], 1)],
                'area': len(pts), 'L': round(L, 1), 'W': round(Wd, 1), 'ang': round(ang),
                'rise': round(float(np.mean([rel[y, x] for y, x in pts])), 2), 'flat': round(fl, 2)})
out.sort(key=lambda o: (o['laser'][1], o['laser'][0]))
json.dump(out, open(sys.argv[7], 'w'), indent=0)
for i, o in enumerate(out):
    print(i, o['laser'], 'map', o['map'], 'A', o['area'], 'L', o['L'], 'W', o['W'], 'ang', o['ang'], 'rise', o['rise'], 'flat', o['flat'])
