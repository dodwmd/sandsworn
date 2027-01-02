"""First-hit raster of a barracks triangle soup (plain Python with numpy), on the views of structure_seal.

`nearest(triangles, view)` gives, per pixel, the index of the nearest front-facing triangle (-1 where the ray meets none).
The seal check asks what is behind a pixel, the interior and TEAM checks ask which triangle a pixel shows.
"""

import math

import numpy as np

import structure_seal as raster

RTS_DISTANCE, RTS_ELEVATION, RTS_FOV = 22.0, 30.0, 0.8
PIXEL = 2 * math.tan(RTS_FOV / 2) / 1080


def frame(flat, spacing):
    """Grid origin and shape covering every projected triangle."""
    corners = flat[:, :, :2].reshape(-1, 2)
    origin = corners.min(axis=0) - spacing * raster.GRID_PHASE
    extent = corners.max(axis=0) - origin
    return origin, (int(extent[1] / spacing) + 2, int(extent[0] / spacing) + 2)


def nearest(triangles, view):
    """(index grid, grid origin): the nearest front-facing triangle per pixel."""
    flat = view.project(triangles.reshape(-1, 3)).reshape(-1, 3, 3)
    origin, shape = frame(flat, view.spacing)
    depth, index = np.full(shape, np.inf), np.full(shape, -1)
    normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    faces_away = (normals * view.rays(triangles.mean(axis=1))).sum(axis=1) > 0
    for number, (tri, away) in enumerate(zip(flat, faces_away)):
        covered = None if away else raster.covered_pixels(tri, origin, shape, view.spacing)
        if covered is None:
            continue
        rows, cols, stored = covered
        nearer = view.depth(stored) < depth[rows, cols]
        depth[rows[nearer], cols[nearer]] = view.depth(stored)[nearer]
        index[rows[nearer], cols[nearer]] = number
    return index, origin


def rts_direction(azimuth_degrees):
    """Viewing direction of the RTS camera at an azimuth (0 looks north from the south)."""
    azimuth, elevation = math.radians(azimuth_degrees), math.radians(RTS_ELEVATION)
    towards = np.array([math.sin(azimuth) * math.cos(elevation), -math.cos(azimuth) * math.cos(elevation), math.sin(elevation)])
    return -towards


def rts_view(azimuth_degrees, distance=RTS_DISTANCE):
    """The RTS perspective camera at 1080p pixel density on the axis through the origin."""
    return raster.perspective_view(rts_direction(azimuth_degrees), distance)._replace(spacing=PIXEL)
