#!/usr/bin/env python3
"""Seal check of the four ridge skiff GLBs: no RTS-camera ray may see the inside of the model, at rest or in a beat pose.

nix-shell -p python3Packages.numpy --run "python3 assets/src/tessarine/ridge_skiff_seal.py public/models/tessarine/units"
A ray that meets a back face before any front face has passed through a hole in the skin. The views are parallel rays at 5, 7,
10, 15, 30 and 45 degrees over 16 azimuths, and the RTS perspective camera (pitch 30, vertical fov 0.8) at 14, 22 and 48 tiles
with the model at the top, middle and bottom of the screen over 8 azimuths. Each state is tried at rest, with the sail turned
+12 and -12 degrees about its pivot, and with the barrel slid back 0.08 along its axis. The pixel grid is 0.01, finer than the
structure default because the skiff cloth is 0.04 thick. The scan is structure_seal's `view_defects`, used read-only: the views,
spacing, azimuths and distances are built here and passed in, no module setting of the Meridian check is changed.
"""

import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "meridian"))
import ridge_skiff_glb as glb
import slab_works_seal as seal
import structure_seal as raster

SPACING = 0.01
PARALLEL_AZIMUTHS, PERSPECTIVE_AZIMUTHS = 16, 8
DISTANCES = (14.0, 22.0, 48.0)
SAIL_TRIM_DEGREES = 12.0
RECOIL = 0.08
UP = np.array([0.0, 0.0, 1.0])


def directions(elevation_degrees, count):
    elevation = math.radians(elevation_degrees)
    angles = np.arange(count) * 2 * math.pi / count
    towards_camera = np.c_[math.cos(elevation) * np.cos(angles), math.cos(elevation) * np.sin(angles), np.full(count, math.sin(elevation))]
    return -towards_camera


def parallel_view(direction):
    return raster.parallel_view(direction)._replace(spacing=SPACING)


def perspective_view(direction, distance):
    side, up = raster.screen_basis(direction)
    origin = -distance * direction

    def project(points):
        relative = points - origin
        z = relative @ direction
        return np.c_[(relative @ side) / z, (relative @ up) / z, -1.0 / z]

    return raster.View(
        project=project,
        depth=lambda stored: -1.0 / stored,
        unproject=lambda s, t, depth: origin + depth * (direction + s * side + t * up),
        spacing=SPACING / distance,
        rays=lambda points: points - origin,
    )


def views():
    for elevation in seal.ELEVATIONS:
        for direction in directions(elevation, PARALLEL_AZIMUTHS):
            yield f"parallel rays at {elevation} degrees", parallel_view(direction)
    for distance in DISTANCES:
        for position in seal.SCREEN_POSITIONS:
            pitch = seal.CAMERA_PITCH_DEGREES - math.degrees(math.atan(position * math.tan(seal.CAMERA_FOV / 2)))
            for direction in directions(pitch, PERSPECTIVE_AZIMUTHS):
                yield f"perspective camera at {distance:.0f} tiles, model at screen position {position}", perspective_view(direction, distance)


def rotated_about_z(triangles, pivot, degrees):
    a = math.radians(degrees)
    matrix = np.array([[math.cos(a), -math.sin(a), 0.0], [math.sin(a), math.cos(a), 0.0], [0.0, 0.0, 1.0]])
    return (triangles - pivot) @ matrix.T + pivot


def posed_triangles(model):
    """(label, triangles) for the state at rest, the sail turned either way, and the barrel slid back."""
    parts = model.parts()
    rest = np.vstack([model.triangles(node) for node in parts.values()])
    yield "rest", rest
    for degrees in (SAIL_TRIM_DEGREES, -SAIL_TRIM_DEGREES):
        moved = [rotated_about_z(model.triangles(node), model.pivot(node), degrees) if name == "sail" else model.triangles(node) for name, node in parts.items()]
        yield f"sail {degrees:+.0f} degrees", np.vstack(moved)
    slid = [model.triangles(node) - RECOIL * model.axis(node) if name == "barrel" else model.triangles(node) for name, node in parts.items()]
    yield f"recoil {RECOIL}", np.vstack(slid)


def problems(triangles, label):
    found = []
    for index, (view_label, view) in enumerate(views()):
        count, spots = raster.view_defects(triangles, view)
        if count:
            found.append(f"{label}: {count} pixels see the inside of the model, {view_label}, view {index}, e.g. at {[s.tolist() for s in spots]}")
    return found


def main(directory):
    found = []
    for wear, model in glb.load_states(directory):
        for pose, triangles in posed_triangles(model):
            found += [f"wear {wear} {line}" for line in problems(triangles, pose)]
    print("\n".join(f"FAIL {line}" for line in found))
    print("SEAL_OK" if not found else f"SEAL_FAILED {len(found)}")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
