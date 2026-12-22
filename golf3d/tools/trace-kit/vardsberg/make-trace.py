#!/usr/bin/env python3
# Vårdsbergs GK → tools/traces/vardsberg.json.
#   python3 golf3d/tools/trace-kit/vardsberg/make-trace.py
# OSM has the greens, sand and fairways, but cuts its hole lines in two at the
# dogleg (one stub from each tee, then a shared rest). These are the two
# joined, from the tee that fits the card, on the 2025-06-22 aerial photo
# (Lantmäteriet, CC BY 4.0). Metres east and south of the photo mosaic's
# north-west corner.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from photo_trace import Trace, length, write
T = Trace(543280, 6475220)
PAR = [4, 4, 5, 3, 4, 3, 3, 5, 3]
CARD = [221, 333, 447, 143, 349, 156, 171, 431, 108]
HOLES = [
    [(557, 375), (676, 482), (695, 495), (729, 499)],
    [(789, 520), (656, 544), (585, 564), (585, 666)],
    [(545, 655), (433, 515), (343, 426), (285, 414), (218, 370)],
    [(187, 288), (87, 386)],
    [(55, 372), (128, 253), (189, 161), (150, 89), (133, 74)],
    [(166, 62), (231, 124), (272, 182)],
    [(343, 190), (266, 219), (192, 244)],
    [(202, 290), (246, 298), (380, 370), (505, 493), (533, 549)],
    [(573, 531), (537, 471), (537, 450), (522, 437)],
]
# Vårdsbergsån runs along the south edge; OSM has it as a line outside the box.
STREAMS = [[(18, 310), (36, 350), (46, 393), (110, 408), (210, 428), (300, 445), (340, 475), (400, 540), (468, 613), (500, 645), (545, 680), (590, 712)]]
write('vardsberg', {
    'source': "Hole lines and the river traced by hand by trace-kit/vardsberg/make-trace.py off Lantmäteriet's 2025 aerial photo (CC BY 4.0). Pars from the club's card. The rest is OpenStreetMap's.",
    'holes': [{'ref': i + 1, 'par': PAR[i], 'line': T.line(h)} for i, h in enumerate(HOLES)],
    'stream': [T.line(s) for s in STREAMS],
})
for i, h in enumerate(HOLES):
    print(i + 1, PAR[i], round(length(h)), 'card', CARD[i])
