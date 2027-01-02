"""Seal check on a structure triangle soup: no ray from the RTS camera may see the inside of the model.

A ray that meets a back face before any front face has passed through a hole in the outside skin (an open plinth, a missing
riser, a gap under a wall, an open underside of a moved part; the raster is structure_seal's). Two camera models are swept, each
from 8 azimuths: parallel rays at 5, 7, 10, 15, 30 and 45 degrees above the ground, and the RTS perspective camera (pitch 30,
vertical fov 0.8, nearest zoom 14) with the model at the top, middle and bottom of the screen, whose rays are about 7, 30 and 53
degrees above the ground. Points are source axes (x, y, z up).
"""

import numpy as np

import structure_seal as raster

ELEVATIONS = (5, 7, 10, 15, 30, 45)
AZIMUTHS = 8
CAMERA_PITCH_DEGREES, CAMERA_FOV, CAMERA_DISTANCE = 30.0, 0.8, 14.0
SCREEN_POSITIONS = (1.0, 0.0, -1.0)


def view_directions(elevation_degrees):
    elevation = np.radians(elevation_degrees)
    angles = np.arange(AZIMUTHS) * 2 * np.pi / AZIMUTHS
    towards_camera = np.c_[np.cos(elevation) * np.cos(angles), np.cos(elevation) * np.sin(angles), np.full(AZIMUTHS, np.sin(elevation))]
    return -towards_camera


def perspective_directions(centre_position):
    """Ray directions to the model centre when it sits at `centre_position` of the screen's half height (1 = top edge)."""
    elevation = CAMERA_PITCH_DEGREES - np.degrees(np.arctan(centre_position * np.tan(CAMERA_FOV / 2)))
    return view_directions(elevation)


def seal_views():
    """(label, view) for every swept camera: parallel rays per elevation, then the perspective camera per screen position."""
    for elevation in ELEVATIONS:
        for direction in view_directions(elevation):
            yield f"elevation {elevation}", raster.parallel_view(direction)
    for position in SCREEN_POSITIONS:
        for direction in perspective_directions(position):
            yield f"perspective camera, model at screen position {position}", raster.perspective_view(direction, CAMERA_DISTANCE)


def seal_problems(triangles):
    problems = []
    for index, (label, view) in enumerate(seal_views()):
        count, spots = raster.view_defects(triangles, view)
        if count:
            where = [s.tolist() for s in spots]
            problems.append(f"{count} pixels see the inside of the model from azimuth {index % AZIMUTHS * 360 // AZIMUTHS}, {label}, e.g. at {where}")
    return problems
