"""Seal check for the Tessarine lifter GLBs: no ray from the RTS camera may see the inside of the model.

python3 tess_lifter_seal.py <glb...>
Built on structure_seal's public view builders through tess_harvester_seal (`seal_problems`, `view_count`): parallel rays at 5, 7,
10, 15, 30 and 45 degrees and the perspective RTS camera at 14, 22 and 48 tiles, each over 16 azimuths at 0.008 tile. Each GLB is
sealed at rest, with the cradle at both ends of its sway and with every rotor turned 60 degrees, so a moved part that opens a gap is
found. Cloth is closed slabs, so a holed state is its own sealed geometry.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import meridian_bulwark_tank_check as glb_reader
import tess_harvester_seal as views
import tess_lifter_contact as contact


def soups(glb):
    """(pose label, triangle soup) at rest and at the end of every beat."""
    parts = contact.part_triangles(glb)
    yield "rest", np.concatenate(list(parts.values()))
    for label, moved in contact.posed_parts(glb, parts):
        yield label, np.concatenate(list(moved.values()))


def main():
    failed = False
    for path in sys.argv[1:]:
        for label, triangles in soups(glb_reader.Glb(path)):
            problems = views.seal_problems(triangles)
            print(f"{'FAIL' if problems else 'PASS'} seal {os.path.basename(path)} {label}: {views.view_count()} views, {len(problems)} leaking", flush=True)
            for line in problems[:6]:
                print("  " + line)
            failed = failed or bool(problems)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
