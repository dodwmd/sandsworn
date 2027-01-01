"""Bake the ridge skiff high poly onto the low poly atlas: tangent normal, AO, painted base colour, roughness, metallic.

blender -b --factory-startup --threads 6 --python-exit-code 1 --python ridge_skiff_bake.py -- <wear: 100|60|25|0> [samples]
Writes ridge_skiff_maps/wear<N>_{base,normal,orm}.png (512 px). The low poly is built in a fixed order and takes its UVs from
the committed wear<N>_uv.npy, applied only when its stored vertex positions match the built mesh. Cycles uses a fixed seed.
The steps and the packing are structure_bake's (chapter 20 section 1): the base map is the painted colour with the baked
occlusion multiplied in at 45%, and the ORM map carries occlusion, roughness and metallic.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
for path in (HERE, os.path.join(HERE, "..", "meridian")):
    sys.path.insert(0, path)
import ridge_skiff_geo as geo
import ridge_skiff_paint as paint
import structure_bake as bake
from harvester_geo import tri_count

ENTRY = os.path.join(HERE, "ridge_skiff.py")
MAPS = os.path.join(HERE, "ridge_skiff_maps")
DEFAULT_SAMPLES = 48


def main():
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    wear = int(args[0]) if args else 100
    samples = int(args[1]) if len(args) > 1 else DEFAULT_SAMPLES
    entry = {"__file__": ENTRY, "WEAR": wear, "BUILD": False}
    exec(open(ENTRY).read(), entry)
    os.makedirs(MAPS, exist_ok=True)
    bake.clear_default_scene()
    bake.scene_setup(samples)
    material = paint.build_material(wear)
    hps = bake.hp_objects("ridge_skiff", geo, wear, material)
    low, parts, _ = entry["joined_low"](wear)
    print(f"LOWPOLY triangles={sum(tri_count(p) for p in parts)}")
    base, normal, orm = bake.pack(*bake.bake_all(low, hps, material, samples))
    bake.save(base, MAPS, wear, "base", "sRGB")
    bake.save(normal, MAPS, wear, "normal", "Non-Color")
    bake.save(orm, MAPS, wear, "orm", "Non-Color")
    print(f"BAKE_DONE wear={wear}")


main()
