"""Seal check for the Tessarine artillery GLBs: no ray from the RTS camera may see the inside of the model.

python3 tess_artillery_seal.py <glb...>
The sweep is the harvester's (tess_harvester_seal.seal_problems, built on structure_seal's public view builders): parallel rays at
5, 7, 10, 15, 30 and 45 degrees and the perspective RTS camera at 14, 22 and 48 tiles with the model at the top, middle and bottom
of the screen, each over 16 azimuths, 0.008 tile spacing, plus parallel rays at 4 degrees, which this module adds. Each GLB is sealed
at rest and with the cradle, the barrel and the apron at the first, the middle and the last pose of their beats (elevation, recoil,
apron swing), so a moved part that opens a gap is found.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import meridian_bulwark_tank_check as glb_reader
import structure_seal as raster
import tess_harvester_contact_check as contact
import tess_harvester_seal as sweep
import tess_artillery_contact_check as artillery_contact


EXTRA_ELEVATIONS = (4,)


def extra_problems(triangles):
    problems = []
    for elevation in EXTRA_ELEVATIONS:
        for index, direction in enumerate(sweep.view_directions(elevation)):
            count, spots = raster.view_defects(triangles, sweep.finer(raster.parallel_view(direction)))
            if count:
                problems.append(f"{count} pixels see the inside of the model from azimuth {index * 360 // sweep.AZIMUTHS}, elevation {elevation}, e.g. at {[p.tolist() for p in spots]}")
    return problems


def view_count():
    return sweep.view_count() + len(EXTRA_ELEVATIONS) * sweep.AZIMUTHS


def soups(glb):
    """(pose label, triangle soup) at rest and at the middle and end of every beat."""
    parts = contact.part_triangles(glb)
    yield "rest", np.concatenate(list(parts.values()))
    for label, moved in artillery_contact.posed_parts(glb, parts):
        yield label, np.concatenate(list(moved.values()))


def main():
    failed = False
    for path in sys.argv[1:]:
        for label, triangles in soups(glb_reader.Glb(path)):
            problems = sweep.seal_problems(triangles) + extra_problems(triangles)
            print(f"{'FAIL' if problems else 'PASS'} seal {os.path.basename(path)} {label}: {view_count()} views, {len(problems)} leaking", flush=True)
            for line in problems[:6]:
                print("  " + line)
            failed = failed or bool(problems)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
