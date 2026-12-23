#!/usr/bin/env python3
# What OSM lacks at Mariestads GK → tools/traces/mariestad.json.
#   python3 golf3d/tools/trace-kit/mariestad/make-trace.py
# The thirteenth has a new green, 60 m past the old one: OSM has it and its
# sand, but the hole's line and fairway still end at the old. Those two are read
# by eye off Lantmäteriet's 2026-04-30 aerial (CC BY 4.0). The ditch along 8
# and across 7 is OSM's own two lines, which it calls rivers. All SWEREF 99 TM.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from photo_trace import Trace, write
E0, N0 = 427000, 6508000
T = Trace(E0, N0)
def at(ps): return [(e - 7000, 8000 - n) for e, n in ps]     # last four digits, as on the photo's grid

if __name__ == '__main__':
    write('mariestad', {
        'source': "The thirteenth's line and fairway by trace-kit/mariestad/make-trace.py off Lantmäteriet's 2026 aerial photo (CC BY 4.0); the ditches are © OpenStreetMap contributors.",
        'holes': [{'ref': 13, 'par': 5, 'line': T.line(at([(7791, 6872), (7800, 6700), (7748, 6612), (7680, 6572), (7590, 6583)]))}],
        'fairway': [T.ring(at([(7793, 6740), (7802, 6744), (7811, 6735), (7814, 6700), (7804, 6665), (7785, 6632), (7757, 6598), (7725, 6573), (7690, 6558), (7650, 6550),
                               (7622, 6549), (7612, 6556), (7617, 6566), (7645, 6566), (7676, 6574), (7702, 6586), (7730, 6607), (7755, 6637), (7773, 6665), (7788, 6700)]))],
        'stream': [T.line(at([(8298, 6827), (8302, 6839), (8317, 6845), (8328, 6854), (8348, 6876), (8372, 6907)])),
                   T.line(at([(8515, 6902), (8497, 6916), (8488, 6927), (8475, 6941), (8464, 6956), (8452, 6972), (8444, 6988), (8445, 7002), (8445, 7023), (8445, 7039), (8447, 7066), (8457, 7121), (8464, 7155), (8475, 7202), (8481, 7222)]))],
    })
