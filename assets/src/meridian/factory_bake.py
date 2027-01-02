"""Bake the factory high poly onto the low poly atlas (512 px base colour, tangent normal, ORM).

blender -b --factory-startup --threads 6 --python-exit-code 1 --python factory_bake.py -- <wear: 100|60|25|0> [samples]
Writes factory_maps/wear<N>_{base,normal,orm}.png; run once per wear state (see structure_bake).
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import factory_geo as geo
import factory_paint as paint
import structure_bake

structure_bake.main("factory", geo, paint, os.path.join(HERE, "factory.py"), os.path.join(HERE, "factory_maps"))
