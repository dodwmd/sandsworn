"""Seal check for the Tessarine harvester GLBs: no ray from the RTS camera may see the inside of the model.

python3 tess_harvester_seal.py <glb...>
slab_works_seal sweeps parallel rays at 5, 7, 10, 15, 30 and 45 degrees and the perspective RTS camera with the model at the
top, middle and bottom of the screen; here each sweep runs over 16 azimuths (the Meridian default is 8), so a hole whose
sightline lies between two of eight is also found. Cloth is closed slabs, so a holed state is its own sealed geometry.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import meridian_bulwark_tank_check as glb_reader
import slab_works_seal as seal

AZIMUTHS = 16


def model_triangles(path):
    glb = glb_reader.Glb(path)
    return np.concatenate([glb_reader.world_triangles(glb, index) for index in glb.mesh_nodes()])


def seal_problems(path):
    seal.AZIMUTHS = AZIMUTHS
    return seal.seal_problems(model_triangles(path))


def main():
    failed = False
    for path in sys.argv[1:]:
        problems = seal_problems(path)
        views = (len(seal.ELEVATIONS) + len(seal.SCREEN_POSITIONS)) * AZIMUTHS
        print(f"{'FAIL' if problems else 'PASS'} seal {os.path.basename(path)}: {views} views, {len(problems)} leaking")
        for line in problems[:6]:
            print("  " + line)
        failed = failed or bool(problems)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
