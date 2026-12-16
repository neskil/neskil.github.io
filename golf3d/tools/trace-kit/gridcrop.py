# Scratch: crop an image, upscale, and draw a labelled coordinate grid in the
# ORIGINAL image's pixel units. usage: gridcrop.py in.png out.png x0 y0 x1 y1 zoom step
import sys
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
x0, y0, x1, y1, zoom, step = [float(v) for v in sys.argv[3:9]]
im = Image.open(src).convert('RGB').crop((int(x0), int(y0), int(x1), int(y1)))
im = im.resize((int((x1 - x0) * zoom), int((y1 - y0) * zoom)), Image.LANCZOS)
d = ImageDraw.Draw(im)
gx = (int(x0 // step) + 1) * step
while gx < x1:
    X = (gx - x0) * zoom
    d.line([(X, 0), (X, im.size[1])], fill=(255, 0, 255) if gx % (step * 4) == 0 else (255, 150, 255), width=1)
    d.text((X + 2, 2), str(int(gx)), fill=(160, 0, 160))
    gx += step
gy = (int(y0 // step) + 1) * step
while gy < y1:
    Y = (gy - y0) * zoom
    d.line([(0, Y), (im.size[0], Y)], fill=(255, 0, 255) if gy % (step * 4) == 0 else (255, 150, 255), width=1)
    d.text((2, Y + 2), str(int(gy)), fill=(160, 0, 160))
    gy += step
im.save(out)
print(im.size)
