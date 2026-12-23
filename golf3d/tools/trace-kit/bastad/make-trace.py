#!/usr/bin/env python3
# What OSM lacks on Båstad's Gamla banan → tools/traces/bastad.json.
#   python3 golf3d/tools/trace-kit/bastad/make-trace.py
# OSM has seventeen of the fairways and nearly all the sand, and they fit the
# 2026-04-23 aerial photo (Lantmäteriet, CC BY 4.0). It has the second's
# fairway down as a tee, and misses a bunker on 11 and one on 17. Read by eye,
# in metres east and south of the photo mosaic's north-west corner.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from photo_trace import Trace, write
T = Trace(363440.0, 6256546.0)

if __name__ == '__main__':
    write('bastad', {
        'source': "The second's fairway, two bunkers and three ponds traced by hand by trace-kit/bastad/make-trace.py off Lantmäteriet's 2026 aerial photo (CC BY 4.0); everything else about the club is OpenStreetMap's.",
        'fairway': [T.ring([(413, 354), (417, 342), (424, 332), (438, 320), (454, 308), (465, 306), (471, 315), (467, 352), (452, 397), (441, 422), (428, 426), (417, 422), (413, 397), (410, 367)])],
        'bunker': [T.disc(575, 398, 2.6), T.disc(223, 1117, 4)],
        # OSM has no water at all: the pond before the fifth's fairway, the one by the eighth's tee and the ditch pond up its left.
        'water_hazard': [T.ring([(709, 197), (718, 207), (719, 215), (715, 224), (707, 230), (696, 228), (690, 219), (698, 212), (704, 204)]), T.ring([(623, 995), (643, 995), (644, 1012), (639, 1015), (629, 1011), (621, 1004)]), T.ring([(578, 734), (585, 735), (586, 752), (578, 754)])],
    })
