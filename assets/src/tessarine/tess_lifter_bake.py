"""Bake the Tessarine lifter high poly onto the low poly atlas (512 px base colour, tangent normal, ORM).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python tess_lifter_bake.py -- <wear: 100|60|25|0> [samples]
Writes tess_lifter_maps/wear<N>_{base,normal,orm}.png; run once per wear state (see structure_bake). The paint is the Tessarine
harvester layer stack with lifter-space scorch fans (tess_lifter_paint).
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (os.path.join(HERE, "..", "meridian"), HERE):
    sys.path.insert(0, os.path.normpath(folder))
import structure_bake
import tess_lifter_paint as paint
import tess_lifter_geo as geo

structure_bake.main("lifter", geo, paint, os.path.join(HERE, "tess_lifter.py"), os.path.join(HERE, "tess_lifter_maps"))
