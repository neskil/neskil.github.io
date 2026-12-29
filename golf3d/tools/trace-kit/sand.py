# The sand as it lies, for a club traced by eye: grows each oval in its
# make-trace.py's BUNKERS out to the edge of the bright patch under it, and
# prints the outlines to paste in as SAND (metres in the mosaic's frame).
# An oval it cannot make sense of (shade, a tree over it) is printed as `None`,
# and the trace keeps the oval.
# `fine=1` for small lobed ones (Landeryd Classic's clover leaves): less rounding,
# and a patch down to a third of the oval counts.
# usage: python3 -I sand.py <club> [look=out.jpg] [fine=1]     (mosaic.py <club> first)
import importlib.util, json, math, os, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from skimage import filters, measure

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
Image.MAX_IMAGE_PIXELS = None
club = sys.argv[1]
opt = dict(a.split('=', 1) for a in sys.argv[2:])
FINE = 'fine' in opt
spec = importlib.util.spec_from_file_location('trace', f'{HERE}/{club}/make-trace.py')
trace = importlib.util.module_from_spec(spec)
spec.loader.exec_module(trace)
photo = f'{tempfile.gettempdir()}/golf3d-auto/photo/{club}'
J = json.load(open(photo + '.json'))
R = J['R']                    # metres a pixel
# A newer mosaic starts elsewhere than the one the club was traced in.
OX, OY = trace.T.E0 - J['E0'], J['N1'] - trace.T.N0
im = Image.open(photo + '.png').convert('RGB')
out, sheet = [], []
for x, y, a, b, deg in getattr(trace, 'OVALS', trace.BUNKERS):
    x, y = x + OX, y + OY
    r = max(a, b) + 6
    x0, y0 = int((x - r) / R), int((y - r) / R)
    crop = im.crop((x0, y0, int((x + r) / R), int((y + r) / R)))
    rgb = np.asarray(crop, np.float32)
    # Sand is warm and bright; what is red (Loftahammar 6) is only warm.
    warm = nd.gaussian_filter(rgb[..., 0] - 0.35 * rgb[..., 1], 0.8)
    ys, xs = np.mgrid[0:rgb.shape[0], 0:rgb.shape[1]]
    dx, dy = (xs + x0 + 0.5) * R - x, (ys + y0 + 0.5) * R - y
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    q = np.hypot((dx * c + dy * s) / a, (dy * c - dx * s) / b)
    # Burnt turf beside it is nearly as warm: nearer the sand's own tone than that.
    cut = filters.threshold_otsu(warm)
    core = warm[(q < 0.7) & (warm > cut)]
    if core.size:
        cut = max(cut, np.median(core) - 0.32 * (np.median(core) - np.median(warm[q > 1.75])))
    on = (warm > cut) & (q < 1.75)
    on = nd.binary_fill_holes(nd.binary_opening(on, iterations=1 if FINE else 2))
    lab, n = nd.label(on)
    ring = None
    if n:
        k = int(np.argmax(nd.sum(q < 1, lab, range(1, n + 1)))) + 1
        m2, want = (lab == k).sum() * R * R, math.pi * a * b
        if (0.3 if FINE else 0.55) * want < m2 < 1.7 * want:
            edge = max(measure.find_contours(np.pad(nd.gaussian_filter((lab == k).astype(float), 1.0 if FINE else 1.5), 1), 0.5), key=len)
            p = measure.approximate_polygon(edge, (0.2 if FINE else 0.35) / R)[:-1]
            ring = [(round(float((v[1] - 0.5 + x0) * R - OX), 1), round(float((v[0] - 0.5 + y0) * R - OY), 1)) for v in p]
    out.append(ring)
    if 'look' in opt:
        d = ImageDraw.Draw(crop)
        if ring:
            d.polygon([((u + OX) / R - x0, (v + OY) / R - y0) for u, v in ring], outline=(255, 0, 0))
        sheet.append(crop.resize((190, 190)))
        ImageDraw.Draw(sheet[-1]).text((3, 3), str(len(sheet) - 1) + ('' if ring else ' none'), fill=(255, 255, 0))
print('SAND = [\n    ' + ',\n    '.join(str(r) for r in out) + '\n]')
if 'look' in opt:
    cols = 10
    s = Image.new('RGB', (cols * 190, (len(sheet) + cols - 1) // cols * 190))
    for i, t in enumerate(sheet):
        s.paste(t, (i % cols * 190, i // cols * 190))
    s.save(opt['look'])
