#!/usr/bin/env python3
"""Write <id>-anim.json (walk and fire clips) next to the committed infantry GLBs.

nix-shell -p python3Packages.numpy --run "python3 assets/src/meridian/figure_clip_write.py public/models/meridian/units [model key ...]"
The layout is what `pnpm exec prettier --check` accepts. The hip bob is derived from the wear 100 leg vertices of the GLB so that the lowest foot touches z 0 in every frame.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
sys.path.insert(0, HERE)
import figure_clip as clip
import figure_data as data
from clip_json import compact, node_points
from compare_glb import read_glb, world_matrices


def to_blender(points):
    return np.c_[points[:, 0], -points[:, 2], points[:, 1]]


def leg_points(path, model):
    document, binary = read_glb(path)
    matrices = world_matrices(document)
    legs = {}
    for index, node in enumerate(document["nodes"]):
        name = node["name"].removeprefix(model["prefix"] + "_")
        if name not in ("leg_L", "leg_R"):
            continue
        local = node_points(document, binary, node)
        world = (np.c_[local, np.ones(len(local))] @ matrices[index].T)[:, :3]
        legs[name] = (to_blender(matrices[index][:3, 3][None, :])[0], to_blender(world))
    return legs


def main():
    directory = sys.argv[1]
    for model in (data.model_for(key) for key in sys.argv[2:] or data.MODELS):
        legs = leg_points(os.path.join(directory, model["id"] + ".glb"), model)
        document = clip.clip_document(model, legs)
        path = os.path.join(directory, model["id"] + "-anim.json")
        with open(path, "w") as handle:
            handle.write(compact(document) + "\n")
        print("WROTE", path)


if __name__ == "__main__":
    main()
