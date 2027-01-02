"""Bake the Tessarine artillery high poly onto the low poly atlas (512 px base colour, tangent normal, ORM).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python tess_artillery_bake.py -- <wear: 100|60|25|0> [samples]
Writes tess_artillery_maps/wear<N>_{base,normal,orm}.png; run once per wear state (see structure_bake).
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (os.path.join(HERE, "..", "meridian"), HERE):
    sys.path.insert(0, os.path.normpath(folder))
import structure_bake
import tess_artillery_geo as geo
import tess_artillery_paint as paint

structure_bake.main("artillery", geo, paint, os.path.join(HERE, "tess_artillery.py"), os.path.join(HERE, "tess_artillery_maps"))
