"""Seal check on the infantry triangle soup: no ray of the RTS camera may see the inside of the model.

A ray that meets a back face before any front face has passed through a hole in the outside skin (an open boot top, a shin end,
a cuff, a nape gap; the raster is structure_seal's). Two camera models are swept from 16 azimuths: parallel rays at 5, 7, 10, 15,
30 and 45 degrees above the ground, and the RTS perspective camera (pitch 30, vertical fov 0.8) at the near, default and far
zoom distances 14, 22 and 48 with the model at the centre of the screen. The raster pitch is 0.004 tile, a pixel of
about 0.0025 tile at the near zoom. Points are source axes (x, y, z up).
"""

import numpy as np

import structure_seal as raster

ELEVATIONS = (5, 7, 10, 15, 30, 45)
AZIMUTHS = 16
CAMERA_PITCH_DEGREES = 30.0
CAMERA_DISTANCES = (14.0, 22.0, 48.0)
PITCH_SCALE = 0.2
MODEL_CENTRE_Z = 0.45


def directions(elevation_degrees):
    elevation = np.radians(elevation_degrees)
    angles = np.arange(AZIMUTHS) * 2 * np.pi / AZIMUTHS
    towards_camera = np.c_[np.cos(elevation) * np.cos(angles), np.cos(elevation) * np.sin(angles), np.full(AZIMUTHS, np.sin(elevation))]
    return -towards_camera


def fine(view):
    return view._replace(spacing=view.spacing * PITCH_SCALE)


def seal_views():
    """(label, azimuth index, view) for every swept camera."""
    for elevation in ELEVATIONS:
        for index, direction in enumerate(directions(elevation)):
            yield f"parallel {elevation} deg", index, fine(raster.parallel_view(direction))
    for distance in CAMERA_DISTANCES:
        for index, direction in enumerate(directions(CAMERA_PITCH_DEGREES)):
            yield f"RTS camera at {distance:g} tiles", index, fine(raster.perspective_view(direction, distance))


def centred(triangles):
    return triangles - np.array([0.0, 0.0, MODEL_CENTRE_Z])


def leaks(triangles):
    """(pixels, label, azimuth index, positions) of every swept view that sees an inside."""
    found = []
    soup = centred(triangles)
    for view_label, index, view in seal_views():
        count, spots = raster.view_defects(soup, view)
        if count:
            found.append((count, view_label, index, [(s + [0.0, 0.0, MODEL_CENTRE_Z]).round(3).tolist() for s in spots]))
    return found


def seal_problems(triangles, label):
    """One line per pose: how many swept views see an inside, and the worst one."""
    found = leaks(triangles)
    if not found:
        return []
    count, view_label, index, where = max(found)
    return [f"{label}: {len(found)} of {len(ELEVATIONS) * AZIMUTHS + len(CAMERA_DISTANCES) * AZIMUTHS} views see the inside, worst {count} pixels from azimuth {index * 360 // AZIMUTHS}, {view_label}, e.g. at {where}"]
