"""Closed-hall check: no camera ray may reach the hall interior through a gap in the skin (plain Python with numpy).

The seal check finds rays that hit a back face. A slit in a closed door shows the inside of the hall instead, a front face, so
this check rasters the first hit of every ray and counts the pixels whose first hit lies inside the hall volume (triangles are first
cut along the hall box planes, so a floor that runs under the wall counts only where it lies inside). The caller decides
in which states it applies (an open door or a missing roof is meant to show the inside). The rays are barracks_interior's:
parallel from every 15 degrees of azimuth at 4, 7, 10, 15, 30 and 45 degrees above the ground, and the RTS perspective camera at
14, 22 and 48 tiles from 8 azimuths; the caller's `sweep` adds the fine sweep of its gate.
"""

import numpy as np

import barracks_interior as rays
import barracks_raster as shots
import barracks_seal as seal

MARGIN = 0.005
MAX_EDGE = 0.25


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


def split_at(triangles, axis, value):
    """Every triangle that crosses the plane `axis` = `value` cut into three (winding kept); the others unchanged."""
    out = []
    for triangle in triangles:
        above = triangle[:, axis] >= value
        if above.all() or not above.any():
            out.append(triangle)
            continue
        lone = int(np.flatnonzero(above if above.sum() == 1 else ~above)[0])
        p, q, r = (triangle[(lone + k) % 3] for k in range(3))
        a, b = (p + (other - p) * (value - p[axis]) / (other[axis] - p[axis]) for other in (q, r))
        out += [np.array([p, a, b]), np.array([a, q, r]), np.array([a, r, b])]
    return np.array(out)


def clipped_to(triangles, low, high):
    """The triangles cut along the side planes of the hall box, so none has part of its area inside and part outside."""
    for axis in range(3):
        for value in (low[axis], high[axis]):
            triangles = split_at(triangles, axis, value)
    return triangles


def inside_hall(triangles, low, high):
    centres = triangles.mean(axis=1)
    return np.all((centres >= low - MARGIN) & (centres <= high + MARGIN), axis=1)


def interior_problems(model, box, sweep):
    """Pixels that show the hall volume `box` (low, high) through the closed skin; `sweep(triangles, hall)` is the gate's fine sweep."""
    triangles = clipped_to(subdivided(model.world_triangles()), *box)
    hall = inside_hall(triangles, *box)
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
    return problems + sweep(triangles, hall)
