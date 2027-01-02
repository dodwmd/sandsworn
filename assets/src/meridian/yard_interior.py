"""Closed-yard check: no camera ray may reach the hall interior through a gap in the skin (plain Python with numpy).

The seal check finds rays that hit a back face. A slit in a closed door shows the inside of the hall instead, a front face, so
this check rasters the first hit of every ray and counts the pixels whose first hit lies inside the hall volume. It applies to
the states where both roof halves stand and the door is at rest or nearly so (an open door or a missing roof is meant to show
the inside). The rays are barracks_interior's: parallel from every 15 degrees of azimuth at 4, 7, 10, 15, 30 and 45 degrees
above the ground, and the RTS perspective camera at 14, 22 and 48 tiles from 8 azimuths.
"""

import numpy as np

import barracks_interior as rays
import barracks_raster as shots
import barracks_seal as seal
import yard_gate_sweep as sweep
import yard_states as layout

MARGIN = 0.005
MAX_EDGE = 0.25
CLOSED_SHIFT = 0.05
INNER = layout.KEEP[1] - layout.WALL_THICKNESS
INTERIOR_LOW = np.array([-INNER, layout.KEEP[2] + layout.WALL_THICKNESS, layout.FLOOR])
INTERIOR_HIGH = np.array([INNER, layout.KEEP[3] - layout.WALL_THICKNESS, layout.WALL_TOP])


def applies(model):
    """The roof stands whole and the door leaves are at rest or nearly so."""
    roofs = all(roof in model.parts for roof in layout.ROOFS)
    leaves = all(leaf in model.parts for leaf in layout.DOOR_LEAVES)
    return roofs and leaves and max(abs(layout.own_shift(model.wear, leaf)[0]) for leaf in layout.DOOR_LEAVES) <= CLOSED_SHIFT


def subdivided(triangles):
    """The triangles with every edge at most MAX_EDGE long (a long edge is split at its midpoint; winding is kept).

    A floor that runs under the wall and out to the apron is one big face; its pieces are told apart by where they lie."""
    todo, done = list(triangles), []
    while todo:
        triangle = todo.pop()
        lengths = np.linalg.norm(triangle - np.roll(triangle, -1, axis=0), axis=1)
        longest = int(lengths.argmax())
        if lengths[longest] <= MAX_EDGE:
            done.append(triangle)
            continue
        a, b, c = triangle[longest], triangle[(longest + 1) % 3], triangle[(longest + 2) % 3]
        middle = (a + b) / 2
        todo += [np.array([a, middle, c]), np.array([middle, b, c])]
    return np.array(done)


def inside_hall(triangles):
    centres = triangles.mean(axis=1)
    return np.all((centres >= INTERIOR_LOW - MARGIN) & (centres <= INTERIOR_HIGH + MARGIN), axis=1)


def interior_problems(model):
    if not applies(model):
        return []
    triangles = subdivided(model.world_triangles())
    hall = inside_hall(triangles)
    problems = []
    for label, view in rays.views():
        count = rays.leak_pixels(triangles, view, hall)
        if count:
            problems.append(f"{count} pixels show the hall interior through the closed skin, {label}")
    centred = triangles - (triangles.reshape(-1, 3).min(axis=0) + triangles.reshape(-1, 3).max(axis=0)) / 2
    for distance in seal.DISTANCES:
        for azimuth in range(0, 360, 45):
            count = rays.leak_pixels(centred, shots.rts_view(azimuth, distance)._replace(spacing=seal.GRID / distance), hall)
            if count:
                problems.append(f"{count} pixels show the hall interior through the closed skin, RTS camera at {distance:g} tiles, azimuth {azimuth}")
    return problems + sweep.sweep_problems(triangles, hall)
