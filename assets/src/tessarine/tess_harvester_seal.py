"""Seal check for the Tessarine harvester GLBs: no ray from the RTS camera may see the inside of the model.

python3 tess_harvester_seal.py <glb...>
Built on structure_seal's public view builders (`parallel_view`, `perspective_view`, `view_defects`). Each GLB is sealed at rest
and with the header, the shade and the sling at both ends of their beat (tess_harvester_contact_check), so a moved part that
opens a gap is found. Views: parallel rays at 5, 7, 10, 15, 30 and 45 degrees, and the perspective RTS camera at 14, 22 and 48
tiles with the model at the top, middle and bottom of the screen, each over 16 azimuths, at a grid spacing of SPACING tiles.
Cloth is closed slabs, so a holed state is its own sealed geometry.
"""

import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import meridian_bulwark_tank_check as glb_reader
import structure_seal as seal
import tess_harvester_contact_check as contact

AZIMUTHS = 16
ELEVATIONS = (5, 7, 10, 15, 30, 45)
DISTANCES = (14.0, 22.0, 48.0)
SCREEN_POSITIONS = (1.0, 0.0, -1.0)
CAMERA_PITCH_DEGREES, CAMERA_FOV = 30.0, 0.8
SPACING = 0.008


def view_directions(elevation_degrees):
    elevation = np.radians(elevation_degrees)
    angles = np.arange(AZIMUTHS) * 2 * np.pi / AZIMUTHS
    towards_camera = np.c_[np.cos(elevation) * np.cos(angles), np.cos(elevation) * np.sin(angles), np.full(AZIMUTHS, np.sin(elevation))]
    return -towards_camera


def perspective_elevation(screen_position):
    return CAMERA_PITCH_DEGREES - np.degrees(np.arctan(screen_position * np.tan(CAMERA_FOV / 2)))


def finer(view):
    """The same camera on a grid of SPACING tiles at the model."""
    return view._replace(spacing=view.spacing * SPACING / seal.SPACING)


def seal_views():
    """(label, view) for every swept camera, AZIMUTHS per elevation, distance and screen position."""
    for elevation in ELEVATIONS:
        for direction in view_directions(elevation):
            yield f"elevation {elevation}", finer(seal.parallel_view(direction))
    for distance in DISTANCES:
        for position in SCREEN_POSITIONS:
            for direction in view_directions(perspective_elevation(position)):
                yield f"perspective camera at {distance:g} tiles, screen position {position}", finer(seal.perspective_view(direction, distance))


def view_count():
    return (len(ELEVATIONS) + len(DISTANCES) * len(SCREEN_POSITIONS)) * AZIMUTHS


def seal_problems(triangles):
    problems = []
    for index, (label, view) in enumerate(seal_views()):
        count, spots = seal.view_defects(triangles, view)
        if count:
            where = [s.tolist() for s in spots]
            problems.append(f"{count} pixels see the inside of the model from azimuth {index % AZIMUTHS * 360 // AZIMUTHS}, {label}, e.g. at {where}")
    return problems


def soups(glb):
    """(pose label, triangle soup) at rest and at both ends of every beat."""
    parts = contact.part_triangles(glb)
    yield "rest", np.concatenate(list(parts.values()))
    for label, moved in contact.posed_parts(glb, parts):
        yield label, np.concatenate(list(moved.values()))


def main():
    failed = False
    for path in sys.argv[1:]:
        for label, triangles in soups(glb_reader.Glb(path)):
            problems = seal_problems(triangles)
            print(f"{'FAIL' if problems else 'PASS'} seal {os.path.basename(path)} {label}: {view_count()} views, {len(problems)} leaking", flush=True)
            for line in problems[:6]:
                print("  " + line)
            failed = failed or bool(problems)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
