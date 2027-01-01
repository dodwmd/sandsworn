#!/usr/bin/env python3
"""Write boulder-destruction-anim.json next to the committed boulder-destruction.glb.

nix-shell -p python3Packages.numpy --run "python3 assets/src/world/boulder_clip_write.py public/models/world/props"
The layout is what `pnpm exec prettier --check` accepts. Start positions and chunk vertices come from the GLB, so the
clip always matches the committed start pose.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
sys.path.insert(0, HERE)
import boulder_clip as clip
from clip_json import compact, node_triangles
from compare_glb import read_glb

CHUNK_PREFIX = "boulder_chunk_"


def chunk_nodes(path):
    document, binary = read_glb(path)
    return {
        node["name"]: (node.get("translation", [0.0, 0.0, 0.0]), node_triangles(document, binary, node))
        for node in document["nodes"]
        if node["name"].startswith(CHUNK_PREFIX)
    }


def main():
    directory = sys.argv[1]
    chunks = chunk_nodes(os.path.join(directory, "boulder-destruction.glb"))
    path = os.path.join(directory, "boulder-destruction-anim.json")
    with open(path, "w") as handle:
        handle.write(compact(clip.clip_document(chunks)) + "\n")
    print("WROTE", path)


main()
