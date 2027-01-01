"""Seal check for the Tessarine harvester GLBs: no ray from the RTS camera may see the inside of the model.

python3 tess_harvester_seal.py <glb...>
The Meridian sweeps (parallel rays at 5, 7, 10, 15, 30 and 45 degrees, the perspective RTS camera with the model at the top,
middle and bottom of the screen) run here over 16 azimuths instead of 8, so a hole whose sightline lies between two of eight is
also found. The Meridian module is used as is: its view builders and pixel test are called, its azimuth count is not changed.
Cloth is closed slabs, so a holed state is its own sealed geometry.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import meridian_bulwark_tank_check as glb_reader
import slab_works_seal as seal

AZIMUTHS = 16


def view_directions(elevation_degrees):
    elevation = np.radians(elevation_degrees)
    angles = np.arange(AZIMUTHS) * 2 * np.pi / AZIMUTHS
    towards_camera = np.c_[np.cos(elevation) * np.cos(angles), np.cos(elevation) * np.sin(angles), np.full(AZIMUTHS, np.sin(elevation))]
    return -towards_camera


def perspective_directions(centre_position):
    elevation = seal.CAMERA_PITCH_DEGREES - np.degrees(np.arctan(centre_position * np.tan(seal.CAMERA_FOV / 2)))
    return view_directions(elevation)


def seal_views():
    """(label, view) for every swept camera, AZIMUTHS per elevation and per screen position."""
    for elevation in seal.ELEVATIONS:
        for direction in view_directions(elevation):
            yield f"elevation {elevation}", seal.parallel_view(direction)
    for position in seal.SCREEN_POSITIONS:
        for direction in perspective_directions(position):
            yield f"perspective camera, model at screen position {position}", seal.perspective_view(direction)


def view_count():
    return (len(seal.ELEVATIONS) + len(seal.SCREEN_POSITIONS)) * AZIMUTHS


def seal_problems(triangles):
    problems = []
    for index, (label, view) in enumerate(seal_views()):
        count, spots = seal.view_defects(triangles, view)
        if count:
            where = [s.tolist() for s in spots]
            problems.append(f"{count} pixels see the inside of the model from azimuth {index % AZIMUTHS * 360 // AZIMUTHS}, {label}, e.g. at {where}")
    return problems


def model_triangles(path, pose=None):
    """World triangles of the GLB; `pose(glb, name) -> 4x4 matrix or None` moves whole nodes for the posed seal checks."""
    glb = glb_reader.Glb(path)
    parts = []
    for index in glb.mesh_nodes():
        triangles = glb_reader.world_triangles(glb, index)
        matrix = pose(glb, glb.nodes[index]["name"]) if pose else None
        if matrix is not None:
            triangles = triangles @ matrix[:3, :3].T + matrix[:3, 3]
        parts.append(triangles)
    return np.concatenate(parts)


def main():
    failed = False
    for path in sys.argv[1:]:
        problems = seal_problems(model_triangles(path))
        print(f"{'FAIL' if problems else 'PASS'} seal {os.path.basename(path)}: {view_count()} views, {len(problems)} leaking")
        for line in problems[:6]:
            print("  " + line)
        failed = failed or bool(problems)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
