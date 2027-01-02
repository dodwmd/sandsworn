"""Fine sweep of a closed door for rays that thread between its leaves and the frame (plain Python with numpy).

The whole-model interior check steps 15 degrees of azimuth, which misses a sliver open only in a narrow band of angles (a lap of
0.02 tile with the layers 0.01 apart opens from 63 degrees off the gate normal). This sweep rasters only a window around the gate
(the screen rectangle of its box, every triangle that reaches it), every 1 degree of azimuth over the whole gate side and at
0.5, 2, 4, 7, 10, 15, 20, 30 and 45 degrees above the ground (parallel rays), and the RTS perspective camera at 14, 22 and 48
tiles every 2 degrees of azimuth. A pixel whose first hit lies inside the hall volume is a leak. The gate box is the caller's.
"""

import numpy as np

import barracks_interior as rays
import barracks_raster as shots
import barracks_seal as seal
import structure_seal as raster

ELEVATIONS = (0.5, 2, 4, 7, 10, 15, 20, 30, 45)
AZIMUTHS = range(-100, 101)
RTS_AZIMUTHS = range(-100, 101, 2)
MARGIN_PIXELS = 4


def gate_box(x_reach, wall_y, wall_thickness, z_low, z_high, margin=0.05):
    """The eight corners of the box around a gate: `x_reach` either side, the wall thickness deep, a margin above and below."""
    return np.array(
        [(x, y, z) for x in (-x_reach, x_reach) for y in (wall_y, wall_y + wall_thickness) for z in (z_low - margin, z_high + margin)]
    )


def gate_window(view, box):
    corners = view.project(box)[:, :2]
    margin = MARGIN_PIXELS * view.spacing
    return corners.min(axis=0) - margin, corners.max(axis=0) + margin


def windowed_first_hits(triangles, view, box):
    """(first-hit triangle index per pixel of the gate window, -1 where none), front faces only."""
    low, high = gate_window(view, box)
    origin = low - view.spacing * raster.GRID_PHASE
    shape = tuple((np.ceil((high - origin) / view.spacing).astype(int) + 2)[::-1])
    grid_high = origin + np.array(shape[::-1]) * view.spacing
    flat = view.project(triangles.reshape(-1, 3)).reshape(-1, 3, 3)
    reaches = np.all((flat[:, :, :2].max(axis=1) >= origin) & (flat[:, :, :2].min(axis=1) <= grid_high), axis=1)
    normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    faces_away = (normals * view.rays(triangles.mean(axis=1))).sum(axis=1) > 0
    depth, index = np.full(shape, np.inf), np.full(shape, -1)
    for number in np.flatnonzero(reaches & ~faces_away):
        covered = raster.covered_pixels(flat[number], origin, shape, view.spacing)
        if covered is None:
            continue
        rows, cols, stored = covered
        nearer = view.depth(stored) < depth[rows, cols]
        depth[rows[nearer], cols[nearer]] = view.depth(stored)[nearer]
        index[rows[nearer], cols[nearer]] = number
    return index


def leaks(triangles, hall, view, box):
    index = windowed_first_hits(triangles, view, box)
    return int(hall[index[index >= 0]].sum())


def sweep_views():
    for elevation in ELEVATIONS:
        for azimuth in AZIMUTHS:
            yield f"parallel azimuth {azimuth} elevation {elevation:g}", rays.parallel_view(azimuth, elevation)
    for distance in seal.DISTANCES:
        for azimuth in RTS_AZIMUTHS:
            yield f"RTS camera at {distance:g} tiles, azimuth {azimuth}", shots.rts_view(azimuth, distance)._replace(spacing=seal.GRID / distance)


def sweep_problems(triangles, hall, box):
    """One message per view whose gate window shows the hall interior (triangles and hall flags as the interior check builds them)."""
    centre = (triangles.reshape(-1, 3).min(axis=0) + triangles.reshape(-1, 3).max(axis=0)) / 2
    centred, shifted, problems = triangles - centre, box - centre, []
    for label, view in sweep_views():
        count = leaks(centred, hall, view, shifted)
        if count:
            problems.append(f"{count} pixels show the hall interior through the closed gate, {label}")
    return problems
