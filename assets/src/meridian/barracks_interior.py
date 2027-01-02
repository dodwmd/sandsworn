"""Closed-barracks check: no camera ray may reach the hall interior through a gap in the skin (plain Python with numpy).

The seal check finds rays that hit a back face. A slit in a closed door shows the inside of the hall instead, a front face, so
this check rasters the first hit of every ray and counts the pixels whose first hit lies inside the hall volume. It applies to
the states where both roof halves stand and the door is at rest or nearly so (an open door or a missing roof is meant to show
the inside). Rays: parallel from every 15 degrees of azimuth (so up to 60 degrees off the gate normal, both sides) at 4, 7, 10,
15, 30 and 45 degrees above the ground, and the RTS perspective camera at 14, 22 and 48 tiles from 8 azimuths.
"""

import numpy as np

import barracks_raster as shots
import barracks_seal as seal
import barracks_states as layout
import structure_seal as raster

AZIMUTH_STEP = 15
ELEVATIONS = (4, 7, 10, 15, 30, 45)
MARGIN = 0.005
CLOSED_SHIFT = 0.05
INNER_X = layout.HALL[1] - layout.WALL_THICKNESS
INTERIOR_LOW = np.array([-INNER_X, layout.HALL[2] + layout.WALL_THICKNESS, layout.FLOOR])
INTERIOR_HIGH = np.array([INNER_X, layout.HALL[3] - layout.WALL_THICKNESS, layout.WALL_TOP])


def applies(model):
    """The roof stands whole and the door leaves are at rest or nearly so."""
    roofs = all(roof in model.parts for roof in layout.ROOFS)
    leaves = all(leaf in model.parts for leaf in layout.DOOR_LEAVES)
    return roofs and leaves and max(abs(layout.own_shift(model.wear, leaf)[0]) for leaf in layout.DOOR_LEAVES) <= CLOSED_SHIFT


def inside_hall(triangles):
    centres = triangles.mean(axis=1)
    return np.all((centres >= INTERIOR_LOW - MARGIN) & (centres <= INTERIOR_HIGH + MARGIN), axis=1)


def parallel_view(azimuth_degrees, elevation_degrees):
    """The parallel camera at an azimuth (0 looks north from the south) and an elevation above the ground, on the seal grid."""
    azimuth, elevation = np.radians(azimuth_degrees), np.radians(elevation_degrees)
    towards = np.array([np.cos(elevation) * np.sin(azimuth), -np.cos(elevation) * np.cos(azimuth), np.sin(elevation)])
    return raster.parallel_view(-towards)._replace(spacing=seal.GRID)


def views():
    for elevation in ELEVATIONS:
        for step in range(360 // AZIMUTH_STEP):
            yield f"parallel azimuth {step * AZIMUTH_STEP} elevation {elevation}", parallel_view(step * AZIMUTH_STEP, elevation)


def leak_pixels(triangles, view, hall):
    index, _ = shots.nearest(triangles, view)
    return int(hall[index[index >= 0]].sum())


def interior_problems(model):
    if not applies(model):
        return []
    triangles = model.world_triangles()
    hall = inside_hall(triangles)
    problems = []
    for label, view in views():
        count = leak_pixels(triangles, view, hall)
        if count:
            problems.append(f"{count} pixels show the hall interior through the closed skin, {label}")
    centred = triangles - (triangles.reshape(-1, 3).min(axis=0) + triangles.reshape(-1, 3).max(axis=0)) / 2
    for distance in seal.DISTANCES:
        for azimuth in range(0, 360, 45):
            view = shots.rts_view(azimuth, distance)._replace(spacing=seal.GRID / distance)
            count = leak_pixels(centred, view, hall)
            if count:
                problems.append(f"{count} pixels show the hall interior through the closed skin, RTS camera at {distance:g} tiles, azimuth {azimuth}")
    return problems
