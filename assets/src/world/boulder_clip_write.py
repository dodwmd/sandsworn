#!/usr/bin/env python3
"""Write boulder-destruction-anim.json next to the committed boulder-destruction.glb.

nix-shell -p python3Packages.numpy --run "python3 assets/src/world/boulder_clip_write.py public/models/world/props"
The layout is what `pnpm exec prettier --check` accepts. Start positions and chunk vertices come from the GLB, so the
clip always matches the committed start pose.
"""

import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
sys.path.insert(0, HERE)
import boulder_clip as clip
from compare_glb import accessor, read_glb

CHUNK_PREFIX = "boulder_chunk_"


def chunk_nodes(path):
    document, binary = read_glb(path)
    chunks = {}
    for node in document["nodes"]:
        if node["name"].startswith(CHUNK_PREFIX):
            primitives = document["meshes"][node["mesh"]]["primitives"]
            local = np.vstack([accessor(document, binary, p["attributes"]["POSITION"]).astype(np.float64) for p in primitives])
            chunks[node["name"]] = (node.get("translation", [0.0, 0.0, 0.0]), local)
    return chunks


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
    chunks = chunk_nodes(os.path.join(directory, "boulder-destruction.glb"))
    path = os.path.join(directory, "boulder-destruction-anim.json")
    with open(path, "w") as handle:
        handle.write(compact(clip.clip_document(chunks)) + "\n")
    print("WROTE", path)


main()
