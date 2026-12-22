# Shared by the traces read by eye off an aerial photo: points in metres east
# and south of the photo mosaic's north-west corner, out as WGS 84 rings in
# tools/traces/<club>.json (REAL-COURSES.md §8 → "A club OSM has not mapped").
import json, math, os
from sweref import to_wgs

HERE = os.path.dirname(os.path.abspath(__file__))


class Trace:
    def __init__(self, E0, N0):
        self.E0, self.N0 = E0, N0

    def ll(self, p):
        lat, lon = to_wgs(self.N0 - p[1], self.E0 + p[0])
        return [round(lat, 7), round(lon, 7)]

    def line(self, ps):
        return [self.ll(p) for p in ps]

    def ring(self, ps):
        out = self.line(ps)
        return out + [out[0]]

    def disc(self, x, y, r):
        return self.ring([(x + r * math.cos(a * math.pi / 5), y + r * math.sin(a * math.pi / 5)) for a in range(10)])


def length(ps):
    return sum(math.dist(a, b) for a, b in zip(ps, ps[1:]))


def write(club, doc):
    s = json.dumps({'club': club, **doc}, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(HERE, '..', 'traces', club + '.json'), 'w') as f:
        f.write(s.replace('],[[', '],\n[[').replace('{"ref"', '\n{"ref"'))
