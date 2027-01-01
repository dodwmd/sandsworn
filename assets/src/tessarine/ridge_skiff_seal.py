#!/usr/bin/env python3
"""Seal check of the four ridge skiff GLBs: no RTS-camera ray may see the inside of the model in any state.

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/ridge_skiff_seal.py public/models/tessarine/units"
Parallel rays at 5, 7, 10, 15, 30 and 45 degrees over 16 azimuths plus the perspective RTS camera, on the committed triangles
(slab_works_seal, read-only). The pixel grid is finer than the structure default because the skiff cloth is 0.04 thick.
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import ridge_skiff_glb as glb
import slab_works_seal as seal

GRID_SPACING = 0.01
AZIMUTH_COUNT = 16


def main(directory):
    seal.SPACING = GRID_SPACING
    seal.AZIMUTHS = AZIMUTH_COUNT
    found = []
    for wear, model in glb.load_states(directory):
        found += [f"wear {wear}: {line}" for line in seal.seal_problems(model.all_triangles())]
    print("\n".join(f"FAIL {line}" for line in found))
    print("SEAL_OK" if not found else f"SEAL_FAILED {len(found)}")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
