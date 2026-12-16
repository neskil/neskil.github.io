# Scratch: hillshade + intensity of a laser grid, north up, 1 px = 1 m (x scale),
# with OSM ways overlaid. usage: python3 -I hill.py grid osm.xml out.png [scale]
import json, re, sys, math
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from sweref import to_sweref

base, osm_path, out = sys.argv[1], sys.argv[2], sys.argv[3]
k = int(sys.argv[4]) if len(sys.argv) > 4 else 1
meta = json.load(open(base + '.json'))
n = meta['n']
h = np.fromfile(base + '-h.f32', dtype=np.float32).reshape(n, n)
it = np.fromfile(base + '-i.f32', dtype=np.float32).reshape(n, n)
# hillshade (sun from NW), exaggerated
z = h * 3.0
gy, gx = np.gradient(z)
az, alt = math.radians(315), math.radians(40)
slope = np.arctan(np.hypot(gx, gy))
aspect = np.arctan2(gy, -gx)
shade = np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect)
shade = np.clip(shade, 0, 1)
# relief tint: local relief (height minus a broad mean) helps greens/tees pop
from numpy.lib.stride_tricks import sliding_window_view
pad = 15
hp = np.pad(h, pad, mode='edge')
cs = hp.cumsum(0).cumsum(1)
w = 2 * pad + 1
def boxmean(a):
    s = a[w:, w:] - a[:-w, w:] - a[w:, :-w] + a[:-w, :-w]
    return s / (w * w)
loc = h[1:, 1:] - boxmean(cs)[:n - 1, :n - 1] if False else None
inten = np.nan_to_num(it, nan=np.nanmedian(it))
lo, hi = np.percentile(inten, [2, 98])
inten = np.clip((inten - lo) / (hi - lo), 0, 1)
rgb = np.stack([shade * 0.75 + inten * 0.25, shade * 0.8 + inten * 0.2, shade * 0.7 + inten * 0.3], -1)
img = Image.fromarray((np.flipud(rgb) * 255).astype(np.uint8)).convert('RGB')
if k != 1:
    img = img.resize((n * k, n * k), Image.LANCZOS)
d = ImageDraw.Draw(img)
xml = open(osm_path, encoding='utf8').read()
nodes = {i: (float(a), float(b)) for i, a, b in re.findall(r'<node id="(\d+)"[^>]*?lat="([-\d.]+)" lon="([-\d.]+)"', xml)}
def px(la, lo):
    N, E = to_sweref(la, lo)
    return ((E - meta['E0']) * k, (n - (N - meta['N0'])) * k)
for m in re.finditer(r'<way id="(\d+)"[^>]*>(.*?)</way>', xml, re.S):
    body = m.group(2)
    tags = dict(re.findall(r'<tag k="([^"]*)" v="([^"]*)"', body))
    col = None
    if tags.get('leisure') == 'golf_course': col = (255, 40, 40)
    elif tags.get('golf') == 'water_hazard' or tags.get('natural') == 'water': col = (40, 90, 255)
    elif 'building' in tags: col = (0, 0, 0)
    elif tags.get('highway') in ('primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'trunk', 'service', 'track'): col = (200, 120, 0)
    if not col: continue
    pts = [px(*nodes[r]) for r in re.findall(r'<nd ref="(\d+)"', body) if r in nodes]
    if len(pts) > 1: d.line(pts, fill=col, width=max(1, k))
# 50 m grid ticks
for e in range(0, n, 50):
    d.line([(e * k, 0), (e * k, 6 * k)], fill=(255, 255, 0))
for y in range(0, n, 50):
    d.line([(0, (n - y) * k), (6 * k, (n - y) * k)], fill=(255, 255, 0))
img.save(out)
print(img.size)
