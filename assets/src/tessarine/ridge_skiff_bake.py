"""Bake the ridge skiff high poly onto the low poly atlas: tangent normal, AO, painted base colour, roughness, metallic.

blender -b --factory-startup --threads 6 --python-exit-code 1 --python ridge_skiff_bake.py -- <wear: 100|60|25|0> [samples]
Writes ridge_skiff_maps/wear<N>_{base,normal,orm}.png (512 px). The low poly is built in a fixed order and takes its UVs from
the committed wear<N>_uv.npy, applied only when its stored vertex positions match the built mesh. Cycles uses a fixed seed.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
for path in (HERE, os.path.join(HERE, "..", "meridian")):
    sys.path.insert(0, path)
import ridge_skiff_geo as geo
import ridge_skiff_paint as paint
import structure_bake

structure_bake.main("ridge_skiff", geo, paint, os.path.join(HERE, "ridge_skiff.py"), os.path.join(HERE, "ridge_skiff_maps"))
