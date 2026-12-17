# Read a window of a cloud-optimised GeoTIFF over HTTP range requests:
# Lantmäteriet's aerial photos (and height models) without the 640 MB file.
# usage: python3 -I cogwin.py url E0 N0 E1 N1 level out.png   (SWEREF 99 TM metres)
#   level 0 is full resolution (0.16 m for the 2026 photos), 1 is 0.32 m, ...
#   Writes out.png (north up) and out.png.json ({E0, N1, res, w, h}); a
#   height model (one float band) is written as out.npy (metres, north up).
# The login: in a cloud session the proxy adds it for dl1.lantmateriet.se;
# on your own computer it is read from ~/.netrc (REAL-COURSES.md §8).
# The photo is CC BY 4.0 but shows people and their homes: keep the PNGs out
# of the repo, and commit only what is read off them.
import sys, io, os, json, math, ssl, netrc, base64, urllib.request, urllib.parse
import numpy as np, tifffile
from PIL import Image
url = sys.argv[1]; E0, N0, E1, N1 = map(float, sys.argv[2:6]); lvl = int(sys.argv[6]); out = sys.argv[7]
ca = os.environ.get('SSL_CERT_FILE') or ('/root/.ccr/ca-bundle.crt' if os.path.exists('/root/.ccr/ca-bundle.crt') else None)
ctx = ssl.create_default_context(cafile=ca)
opener = urllib.request.build_opener(urllib.request.HTTPSHandler(context=ctx), urllib.request.ProxyHandler())
AUTH = {}
try:
    a = netrc.netrc().authenticators(urllib.parse.urlparse(url).hostname)
    if a: AUTH['Authorization'] = 'Basic ' + base64.b64encode(f'{a[0]}:{a[2]}'.encode()).decode()
except (FileNotFoundError, netrc.NetrcParseError):
    pass
def get(a, b):
    r = urllib.request.Request(url, headers={'Range': f'bytes={a}-{b}', **AUTH})
    return opener.open(r, timeout=120).read()
class RF(io.RawIOBase):
    B = 1 << 18
    def __init__(s):
        s.pos = 0; s.cache = {}
        h = opener.open(urllib.request.Request(url, headers={'Range': 'bytes=0-0', **AUTH}), timeout=60)
        s.size = int(h.headers['Content-Range'].split('/')[-1])
    def seekable(s): return True
    def readable(s): return True
    def tell(s): return s.pos
    def seek(s, o, w=0):
        s.pos = o if w == 0 else s.pos + o if w == 1 else s.size + o; return s.pos
    def read(s, n=-1):
        if n < 0: n = s.size - s.pos
        n = max(0, min(n, s.size - s.pos)); out = bytearray()
        while n > 0:
            blk = s.pos // s.B
            if blk not in s.cache: s.cache[blk] = get(blk * s.B, min(s.size, (blk + 1) * s.B) - 1)
            d = s.cache[blk]; o = s.pos - blk * s.B; take = d[o:o + n]
            out += take; s.pos += len(take); n -= len(take)
        return bytes(out)
    def readinto(s, b):
        d = s.read(len(b)); b[:len(d)] = d; return len(d)
f = RF()
tif = tifffile.TiffFile(io.BufferedReader(f, buffer_size=1 << 16))
p0 = tif.pages[0]
sc = p0.tags['ModelPixelScaleTag'].value; tp = p0.tags['ModelTiepointTag'].value
ox, oy, px = tp[3], tp[4], sc[0]
pages = [p0] + [p for p in tif.pages[1:]] if len(tif.pages) > 1 else [p0]
series = tif.series[0].levels if tif.series[0].levels else [tif.series[0]]
pg = series[lvl].pages[0] if hasattr(series[lvl], 'pages') else series[lvl]
k = p0.imagewidth / pg.imagewidth; res = px * k
c0 = max(0, int((E0 - ox) / res)); c1 = min(pg.imagewidth, int(math.ceil((E1 - ox) / res)))
r0 = max(0, int((oy - N1) / res)); r1 = min(pg.imagelength, int(math.ceil((oy - N0) / res)))
tw, th = pg.tilewidth, pg.tilelength; ntx = math.ceil(pg.imagewidth / tw)
band = pg.samplesperpixel == 1
img = np.full((r1 - r0, c1 - c0), np.nan, np.float32) if band else np.zeros((r1 - r0, c1 - c0, 3), np.uint8)
for ty in range(r0 // th, (r1 - 1) // th + 1):
    for tx in range(c0 // tw, (c1 - 1) // tw + 1):
        i = ty * ntx + tx; off, cnt = pg.dataoffsets[i], pg.databytecounts[i]
        if not cnt: continue
        data = get(off, off + cnt - 1)
        a, _, _ = pg.decode(data, i, jpegtables=pg.jpegtables)
        a = np.asarray(a).reshape(th, tw, -1)
        a = a[..., 0] if band else a[..., :3]
        y0, x0 = ty * th, tx * tw
        ys, xs = max(y0, r0), max(x0, c0); ye, xe = min(y0 + th, r1), min(x0 + tw, c1)
        img[ys - r0:ye - r0, xs - c0:xe - c0] = a[ys - y0:ye - y0, xs - x0:xe - x0]
if band:
    nd = getattr(pg, 'nodata', None)
    if nd is not None: img[img == nd] = np.nan
    img[img < -1000] = np.nan
    out = out.rsplit('.', 1)[0] + '.npy'; np.save(out, img)
else:
    Image.fromarray(img).save(out)
json.dump({'E0': ox + c0 * res, 'N1': oy - r0 * res, 'res': res, 'w': c1 - c0, 'h': r1 - r0}, open(out + '.json', 'w'))
print(out, img.shape, 'res', res, 'origin E', ox + c0 * res, 'N', oy - r0 * res)
