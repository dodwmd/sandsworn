"""Bake the slab-works high poly onto the low poly atlas (512 px base colour, tangent normal, ORM).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python slab_works_bake.py -- <wear: 100|60|25|0> [samples]
Writes slab_works_maps/wear<N>_{base,normal,orm}.png; run once per wear state (see structure_bake).
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import slab_works_geo as geo
import slab_works_paint as paint
import structure_bake

structure_bake.main("slab_works", geo, paint, os.path.join(HERE, "slab_works.py"), os.path.join(HERE, "slab_works_maps"))
