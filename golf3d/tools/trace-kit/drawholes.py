# Scratch: draw hole polylines (tee -> green) with numbers on an image.
# usage: drawholes.py holes.json in.png out.png [fit.json] [scale]
# With fit.json the points (map px) are mapped to laser px first.
import json, sys
from PIL import Image, ImageDraw
H = json.load(open(sys.argv[1]))
im = Image.open(sys.argv[2]).convert('RGB')
fit = json.load(open(sys.argv[4])) if len(sys.argv) > 4 and sys.argv[4] != '-' else None
k = float(sys.argv[5]) if len(sys.argv) > 5 else 1
im = im.resize((int(im.size[0] * k), int(im.size[1] * k)), Image.LANCZOS)
d = ImageDraw.Draw(im)
def tr(p):
    if fit:
        A, t = fit['A'], fit['t']
        p = (A[0][0]*p[0] + A[0][1]*p[1] + t[0], A[1][0]*p[0] + A[1][1]*p[1] + t[1])
    return (p[0] * k, p[1] * k)
for n, pts in H.items():
    P = [tr(p) for p in pts]
    d.line(P, fill=(255, 0, 0), width=2)
    x, y = P[0]; d.rectangle([x-4, y-4, x+4, y+4], outline=(0, 0, 255), width=2)
    x, y = P[-1]; d.ellipse([x-6, y-6, x+6, y+6], outline=(255, 0, 0), width=2)
    d.text((P[-1][0]+7, P[-1][1]-6), n, fill=(200, 0, 0))
    d.text((P[0][0]+6, P[0][1]+2), 't' + n, fill=(0, 0, 200))
im.save(sys.argv[3])
