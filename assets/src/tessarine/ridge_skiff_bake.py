"""Bake the ridge skiff high poly onto the low poly atlas: tangent normal, AO, painted base colour, roughness, metallic.

blender -b --factory-startup --threads 6 --python-exit-code 1 --python ridge_skiff_bake.py -- <wear: 100|60|25|0> [samples]
Writes ridge_skiff_maps/wear<N>_{base,normal,orm}.png (512 px). The low poly is built in a fixed order and takes its UVs from
the committed wear<N>_uv.npy, applied only when its stored vertex positions match the built mesh. Cycles uses a fixed seed.
The steps are structure_bake's; only the packing differs: the base map keeps the painted colour and the occlusion goes to the
ORM map alone, which the game material applies at render time, so the light skin of chapter 11 is not darkened twice.
"""

import os
import sys

import numpy as np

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


def pack(normal, ao, colour, rough, metal):
    occlusion = np.clip(ao[..., 0], 0, 1)
    orm = np.stack([occlusion, np.clip(rough[..., 0], 0, 1), np.clip(metal[..., 0], 0, 1), np.ones_like(occlusion)], axis=-1)
    return colour.copy(), normal, orm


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
    base, normal, orm = pack(*bake.bake_all(low, hps, material, samples))
    bake.save(base, MAPS, wear, "base", "sRGB")
    bake.save(normal, MAPS, wear, "normal", "Non-Color")
    bake.save(orm, MAPS, wear, "orm", "Non-Color")
    print(f"BAKE_DONE wear={wear}")


main()
