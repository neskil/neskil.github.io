# Scratch: local relief map (height minus a broad smooth), red = raised,
# blue = sunk, over hillshade. usage: relief.py grid out.png [sigma_m] [range_m]
import json, sys, math
import numpy as np
from PIL import Image
def box(a, r):
    w = 2 * r + 1
    ap = np.pad(a, r + 1, mode='edge')
    cs = ap.cumsum(0).cumsum(1)
    s = cs[w:, w:] - cs[:-w, w:] - cs[w:, :-w] + cs[:-w, :-w]
    return (s / (w * w))[:a.shape[0], :a.shape[1]]
def gaussian_filter(a, sig):
    r = max(1, int(sig * 0.9))
    for _ in range(3): a = box(a, r)
    return a
base, out = sys.argv[1], sys.argv[2]
sig = float(sys.argv[3]) if len(sys.argv) > 3 else 12
rng = float(sys.argv[4]) if len(sys.argv) > 4 else 1.2
meta = json.load(open(base + '.json')); n = meta['n']
h = np.fromfile(base + '-h.f32', dtype=np.float32).reshape(n, n)
h = np.flipud(np.nan_to_num(h, nan=float(np.nanmedian(h))))
rel = h - gaussian_filter(h, sig)
gy, gx = np.gradient(h * 3.0)
az, alt = math.radians(315), math.radians(40)
slope = np.arctan(np.hypot(gx, gy)); aspect = np.arctan2(gy, -gx)
shade = np.clip(np.sin(alt)*np.cos(slope) + np.cos(alt)*np.sin(slope)*np.cos(az-aspect), 0, 1)
r = np.clip(rel / rng, -1, 1)
R = np.where(r > 0, 1, 1 + r); G = 1 - np.abs(r); B = np.where(r < 0, 1, 1 - r)
img = np.stack([R, G, B], -1) * (0.45 + 0.55 * shade[..., None])
Image.fromarray((img * 255).astype(np.uint8)).save(out)
