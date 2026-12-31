#!/usr/bin/env python3
"""Write <id>-anim.json (walk and fire clips) next to the committed infantry GLBs.

nix-shell -p python3Packages.numpy --run "python3 assets/src/meridian/figure_clip_write.py public/models/meridian/units"
The layout is what `pnpm exec prettier --check` accepts. The hip bob is derived from the wear 100 leg vertices of the GLB so that the lowest foot touches z 0 in every frame.
"""

import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
sys.path.insert(0, HERE)
import figure_clip as clip
import figure_data as data
from compare_glb import accessor, read_glb, world_matrices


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
        primitives = document["meshes"][node["mesh"]]["primitives"]
        local = np.vstack([accessor(document, binary, p["attributes"]["POSITION"]).astype(np.float64) for p in primitives])
        world = (np.c_[local, np.ones(len(local))] @ matrices[index].T)[:, :3]
        legs[name] = (to_blender(matrices[index][:3, 3][None, :])[0], to_blender(world))
    return legs


def compact(value, depth=0):
    """JSON laid out as Prettier prints it: objects and lists of lists broken over lines, number lists on one line."""
    pad, outer = "  " * (depth + 1), "  " * depth
    if isinstance(value, dict) and not value:
        return "{}"
    if isinstance(value, dict):
        rows = [f"{pad}{json.dumps(key)}: {compact(item, depth + 1)}" for key, item in sorted(value.items())]
        return "{\n" + ",\n".join(rows) + "\n" + outer + "}"
    if value and isinstance(value, list) and all(isinstance(item, list) for item in value):
        rows = [pad + compact(item, depth + 1) for item in value]
        return "[\n" + ",\n".join(rows) + "\n" + outer + "]"
    return json.dumps(value, separators=(", ", ": "))


def main():
    directory = sys.argv[1]
    for model in data.MODELS.values():
        legs = leg_points(os.path.join(directory, model["id"] + ".glb"), model)
        document = clip.clip_document(model, legs)
        path = os.path.join(directory, model["id"] + "-anim.json")
        with open(path, "w") as handle:
            handle.write(compact(document) + "\n")
        print("WROTE", path)


main()
