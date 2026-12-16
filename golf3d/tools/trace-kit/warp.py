# Scratch: fit laser = A*map + t from control points, overlay the warped map
# on the laser hillshade. usage: warp.py cps.json map.png hill.png out.png [alpha]
import json, sys
import numpy as np
from PIL import Image
cps = json.load(open(sys.argv[1]))
M = np.array([c['map'] for c in cps], float)
L = np.array([c['laser'] for c in cps], float)
X = np.hstack([M, np.ones((len(M), 1))])
sol, *_ = np.linalg.lstsq(X, L, rcond=None)      # 3x2
pred = X @ sol
for c, p in zip(cps, pred):
    print(f"{c['name']:<14} resid {np.hypot(*(p - c['laser'])):5.1f} m  pred {p.round(1)}")
A = sol[:2].T; t = sol[2]
print('A', A.round(4).tolist(), 't', t.round(2).tolist())
json.dump({'A': A.tolist(), 't': t.tolist()}, open(sys.argv[1].replace('.json', '-fit.json'), 'w'))
mp = Image.open(sys.argv[2]).convert('RGBA')
hill = Image.open(sys.argv[3]).convert('RGBA')
Ai = np.linalg.inv(A)
# PIL affine maps output (laser) pixel -> input (map) pixel
coef = (Ai[0, 0], Ai[0, 1], -(Ai[0] @ t), Ai[1, 0], Ai[1, 1], -(Ai[1] @ t))
w = mp.transform(hill.size, Image.AFFINE, coef, resample=Image.BILINEAR)
alpha = float(sys.argv[5]) if len(sys.argv) > 5 else 0.45
a = np.array(w)
a[..., 3] = (a[..., 3] * alpha).astype(np.uint8)
out = Image.alpha_composite(hill, Image.fromarray(a))
out.save(sys.argv[4])
