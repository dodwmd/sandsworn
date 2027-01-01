"""Seal check on a structure triangle soup: no ray from the RTS camera may see the inside of the model.

A ray that meets a back face before any front face has passed through a hole in the outside skin (an open plinth, a missing
riser, a gap under a wall, an open underside of a moved part). Two camera models are swept, each from 8 azimuths: parallel rays
at 5, 7, 10, 15, 30 and 45 degrees above the ground, and the RTS perspective camera (pitch 30, vertical fov 0.8, nearest zoom
14) with the model at the top, middle and bottom of the screen, whose rays are about 7, 30 and 53 degrees above the ground.
Points are source axes (x, y, z up).
"""

from collections import namedtuple

import numpy as np

ELEVATIONS = (5, 7, 10, 15, 30, 45)
AZIMUTHS = 8
SPACING = 0.02
DEPTH_EPS = 1e-4
EDGE_EPS = 1e-9
GRID_PHASE = 0.37
CAMERA_PITCH_DEGREES, CAMERA_FOV, CAMERA_DISTANCE = 30.0, 0.8, 14.0
SCREEN_POSITIONS = (1.0, 0.0, -1.0)
View = namedtuple("View", "project depth unproject spacing rays")


def view_directions(elevation_degrees):
    elevation = np.radians(elevation_degrees)
    angles = np.arange(AZIMUTHS) * 2 * np.pi / AZIMUTHS
    towards_camera = np.c_[np.cos(elevation) * np.cos(angles), np.cos(elevation) * np.sin(angles), np.full(AZIMUTHS, np.sin(elevation))]
    return -towards_camera


def screen_basis(direction):
    side = np.cross(direction, (0.0, 0.0, 1.0))
    side /= np.linalg.norm(side)
    return side, np.cross(side, direction)


def parallel_view(direction):
    side, up = screen_basis(direction)
    return View(
        project=lambda points: np.c_[points @ side, points @ up, points @ direction],
        depth=lambda stored: stored,
        unproject=lambda s, t, depth: s * side + t * up + depth * direction,
        spacing=SPACING,
        rays=lambda points: np.broadcast_to(direction, points.shape),
    )


def perspective_view(direction):
    """The RTS camera at the nearest zoom, its axis through the model centre along `direction`. Depth is stored as -1/z, which is linear on screen."""
    side, up = screen_basis(direction)
    origin = -CAMERA_DISTANCE * direction
    return View(
        project=lambda points: _perspective(points - origin, side, up, direction),
        depth=lambda stored: -1.0 / stored,
        unproject=lambda s, t, depth: origin + depth * (direction + s * side + t * up),
        spacing=SPACING / CAMERA_DISTANCE,
        rays=lambda points: points - origin,
    )


def _perspective(relative, side, up, direction):
    z = relative @ direction
    return np.c_[(relative @ side) / z, (relative @ up) / z, -1.0 / z]


def perspective_directions(centre_position):
    """Ray directions to the model centre when it sits at `centre_position` of the screen's half height (1 = top edge)."""
    elevation = CAMERA_PITCH_DEGREES - np.degrees(np.arctan(centre_position * np.tan(CAMERA_FOV / 2)))
    return view_directions(elevation)


def covered_pixels(tri, origin, shape, spacing):
    """Pixel indices (rows, columns) of the grid cells covered by a projected triangle, with barycentric weights."""
    lo = np.floor((tri[:, :2].min(axis=0) - origin) / spacing).astype(int).clip(0)
    hi = np.ceil((tri[:, :2].max(axis=0) - origin) / spacing).astype(int)
    hi = np.minimum(hi, np.array(shape[::-1]) - 1)
    cols, rows = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
    points = np.c_[cols.ravel() * spacing + origin[0], rows.ravel() * spacing + origin[1]]
    a, b, c = tri[:, :2]
    area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if abs(area) < 1e-12:
        return None
    wb = ((points[:, 0] - a[0]) * (c[1] - a[1]) - (points[:, 1] - a[1]) * (c[0] - a[0])) / area
    wc = ((b[0] - a[0]) * (points[:, 1] - a[1]) - (b[1] - a[1]) * (points[:, 0] - a[0])) / area
    inside = (wb >= -EDGE_EPS) & (wc >= -EDGE_EPS) & (wb + wc <= 1 + EDGE_EPS)
    depth = tri[0, 2] + wb * (tri[1, 2] - tri[0, 2]) + wc * (tri[2, 2] - tri[0, 2])
    return rows.ravel()[inside], cols.ravel()[inside], depth[inside]


def view_defects(triangles, view):
    """Pixel count whose nearest surface is a back face, and the world positions of a few of them."""
    spacing = view.spacing
    flat = view.project(triangles.reshape(-1, 3)).reshape(-1, 3, 3)
    origin = flat[:, :, :2].reshape(-1, 2).min(axis=0) - spacing * GRID_PHASE
    extent = flat[:, :, :2].reshape(-1, 2).max(axis=0) - origin
    shape = (int(extent[1] / spacing) + 2, int(extent[0] / spacing) + 2)
    front, back = np.full(shape, np.inf), np.full(shape, np.inf)
    normals = np.cross(triangles[:, 1] - triangles[:, 0], triangles[:, 2] - triangles[:, 0])
    faces_away = (normals * view.rays(triangles.mean(axis=1))).sum(axis=1) > 0
    for tri, away in zip(flat, faces_away):
        covered = covered_pixels(tri, origin, shape, spacing)
        if covered is not None:
            target = back if away else front
            rows, cols, depth = covered
            np.minimum.at(target, (rows, cols), view.depth(depth))
    seen_inside = back < front - DEPTH_EPS
    return int(seen_inside.sum()), first_positions(seen_inside, back, origin, view)


def first_positions(mask, depth, origin, view):
    """World points of the first few flagged pixels (row-major), for the failure message."""
    spots = []
    for row, col in np.argwhere(mask)[:3]:
        s, t = origin[0] + col * view.spacing, origin[1] + row * view.spacing
        spots.append(np.round(view.unproject(s, t, depth[row, col]), 2))
    return spots


def seal_views():
    """(label, view) for every swept camera: parallel rays per elevation, then the perspective camera per screen position."""
    for elevation in ELEVATIONS:
        for direction in view_directions(elevation):
            yield f"elevation {elevation}", parallel_view(direction)
    for position in SCREEN_POSITIONS:
        for direction in perspective_directions(position):
            yield f"perspective camera, model at screen position {position}", perspective_view(direction)


def seal_problems(triangles):
    problems = []
    for index, (label, view) in enumerate(seal_views()):
        count, spots = view_defects(triangles, view)
        if count:
            where = [s.tolist() for s in spots]
            problems.append(f"{count} pixels see the inside of the model from azimuth {index % AZIMUTHS * 360 // AZIMUTHS}, {label}, e.g. at {where}")
    return problems
