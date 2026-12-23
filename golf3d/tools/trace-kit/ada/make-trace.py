#!/usr/bin/env python3
# What OSM has wrong at Åda → tools/traces/ada.json.
#   python3 golf3d/tools/trace-kit/ada/make-trace.py
# The two stone trenches between 11 and 14 are long and narrow in the photo of
# 2023-04-17 (Lantmäteriet, CC BY 4.0) and mown grass lies between them; OSM has
# two ponds joined by streams, which the recipe skips. All SWEREF 99 TM.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from photo_trace import Trace, write
E0, N0 = 646000, 6536000
T = Trace(E0, N0)
def at(ps): return [(e - E0, N0 - n) for e, n in ps]

if __name__ == '__main__':
    write('ada', {
        'source': "The trenches between 11 and 14 by trace-kit/ada/make-trace.py off Lantmäteriet's 2023 aerial photo (CC BY 4.0).",
        'holes': [],
        'stream': [T.line(at([(646374.5, 6535517), (646378, 6535511.5), (646383, 6535507), (646389.5, 6535503)])),
                   T.line(at([(646328.5, 6535555), (646335, 6535550), (646343, 6535542.5), (646352, 6535535.5)]))],
    })
