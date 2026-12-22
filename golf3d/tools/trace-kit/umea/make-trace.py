#!/usr/bin/env python3
# What OSM lacks at Umeå GK → tools/traces/umea.json.
#   python3 golf3d/tools/trace-kit/umea/make-trace.py
# Only the white bunker left of the first green, read by eye off the 2024-08-27
# aerial photo (Lantmäteriet, CC BY 4.0), in metres east and south of the
# photo mosaic's north-west corner.
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from photo_trace import Trace, write
T = Trace(766233.35, 7077322.05)

if __name__ == '__main__':
    write('umea', {
        'source': "One bunker traced by hand by trace-kit/umea/make-trace.py off Lantmäteriet's 2024 aerial photo (CC BY 4.0); everything else about the club is OpenStreetMap's.",
        'bunker': [T.oval(311.8, 918.3, 4, 6)],
    })
