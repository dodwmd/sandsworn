#!/usr/bin/env python3
"""Compare freshly baked maps with the images embedded in a committed GLB, pixel for pixel (plain Python with numpy).

python3 assets/src/tessarine/tess_infantry_maps_same.py <glb> <maps dir> <wear>
The maps are gitignored, so a fresh checkout has none; the committed GLB carries the maps it was built from. Prints MAPS_SAME
and exits 0, or MAPS_DIFFERENT with the maps that differ and exits 1.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (os.path.join(HERE, "..", "world"), os.path.join(HERE, "..", "..", "tools")):
    sys.path.insert(0, folder)
import check_sandwyrm_glb as png_reader
from compare_glb import read_glb

KINDS = ("base", "normal", "orm")


def embedded(document, binary, wear, kind):
    image = next(i for i in document["images"] if i["name"] == f"wear{wear}_{kind}")
    view = document["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return png_reader.decode_png(binary[start : start + view["byteLength"]])


def baked(maps, wear, kind):
    with open(os.path.join(maps, f"wear{wear}_{kind}.png"), "rb") as handle:
        return png_reader.decode_png(handle.read())


def main():
    glb, maps, wear = sys.argv[1], sys.argv[2], sys.argv[3]
    document, binary = read_glb(glb)
    different = [kind for kind in KINDS if not np.array_equal(embedded(document, binary, wear, kind)[..., :3], baked(maps, wear, kind)[..., :3])]
    print("MAPS_SAME" if not different else f"MAPS_DIFFERENT {different}")
    sys.exit(1 if different else 0)


if __name__ == "__main__":
    main()
