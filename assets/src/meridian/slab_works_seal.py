"""Seal check on a structure triangle soup: no ray from the RTS camera may see the inside of the model.

A ray that meets a back face before any front face has passed through a hole in the outside skin (an open plinth, a missing
riser, a gap under a wall, an open underside of a moved part). Rays are parallel, from 8 azimuths at 10, 15, 30 and 45 degrees above
the ground: the RTS perspective camera sees rays down to about 7 degrees at the top of the screen. Points are source axes (x, y, z up).
"""

import numpy as np

ELEVATIONS = (10, 15, 30, 45)
AZIMUTHS = 8
SPACING = 0.02
DEPTH_EPS = 1e-4
EDGE_EPS = 1e-9
GRID_PHASE = 0.37


def view_directions(elevation_degrees):
    elevation = np.radians(elevation_degrees)
    angles = np.arange(AZIMUTHS) * 2 * np.pi / AZIMUTHS
    towards_camera = np.c_[np.cos(elevation) * np.cos(angles), np.cos(elevation) * np.sin(angles), np.full(AZIMUTHS, np.sin(elevation))]
    return -towards_camera


def screen_basis(direction):
    side = np.cross(direction, (0.0, 0.0, 1.0))
    side /= np.linalg.norm(side)
    return side, np.cross(side, direction)


def project(points, direction):
    side, up = screen_basis(direction)
    return np.c_[points @ side, points @ up, points @ direction]


def covered_pixels(tri, origin, shape):
    """Pixel indices (rows, columns) of the grid cells covered by a projected triangle, with barycentric weights."""
    lo = np.floor((tri[:, :2].min(axis=0) - origin) / SPACING).astype(int).clip(0)
    hi = np.ceil((tri[:, :2].max(axis=0) - origin) / SPACING).astype(int)
    hi = np.minimum(hi, np.array(shape[::-1]) - 1)
    cols, rows = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
    points = np.c_[cols.ravel() * SPACING + origin[0], rows.ravel() * SPACING + origin[1]]
    a, b, c = tri[:, :2]
    area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if abs(area) < 1e-12:
        return None
    wb = ((points[:, 0] - a[0]) * (c[1] - a[1]) - (points[:, 1] - a[1]) * (c[0] - a[0])) / area
    wc = ((b[0] - a[0]) * (points[:, 1] - a[1]) - (b[1] - a[1]) * (points[:, 0] - a[0])) / area
    inside = (wb >= -EDGE_EPS) & (wc >= -EDGE_EPS) & (wb + wc <= 1 + EDGE_EPS)
    depth = tri[0, 2] + wb * (tri[1, 2] - tri[0, 2]) + wc * (tri[2, 2] - tri[0, 2])
    return rows.ravel()[inside], cols.ravel()[inside], depth[inside]


def view_defects(triangles, direction):
    """Pixel count whose nearest surface is a back face, and the world positions of a few of them."""
    flat = project(triangles.reshape(-1, 3), direction).reshape(-1, 3, 3)
    origin = flat[:, :, :2].reshape(-1, 2).min(axis=0) - SPACING * GRID_PHASE
    extent = flat[:, :, :2].reshape(-1, 2).max(axis=0) - origin
    shape = (int(extent[1] / SPACING) + 2, int(extent[0] / SPACING) + 2)
    front, back = np.full(shape, np.inf), np.full(shape, np.inf)
    normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    faces_away = normals @ direction > 0
    for tri, away in zip(flat, faces_away):
        covered = covered_pixels(tri, origin, shape)
        if covered is not None:
            target = back if away else front
            rows, cols, depth = covered
            np.minimum.at(target, (rows, cols), depth)
    seen_inside = back < front - DEPTH_EPS
    return int(seen_inside.sum()), first_positions(seen_inside, back, origin, direction)


def first_positions(mask, depth, origin, direction):
    """World points of the first few flagged pixels (row-major), for the failure message."""
    side, up = screen_basis(direction)
    spots = []
    for row, col in np.argwhere(mask)[:3]:
        s, t = origin[0] + col * SPACING, origin[1] + row * SPACING
        spots.append(np.round(s * side + t * up + depth[row, col] * direction, 2))
    return spots


def seal_problems(triangles):
    problems = []
    for elevation in ELEVATIONS:
        for index, direction in enumerate(view_directions(elevation)):
            count, spots = view_defects(triangles, direction)
            if count:
                where = [s.tolist() for s in spots]
                problems.append(f"{count} pixels see the inside of the model from azimuth {index * 360 // AZIMUTHS}, elevation {elevation}, e.g. at {where}")
    return problems
