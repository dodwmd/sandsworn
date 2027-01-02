"""TEAM pixel share at the RTS camera (numpy only, own rasteriser), chapter 00 section 2.3.

The camera is the RTS view: pitch 30 degrees, vertical fov 0.8 rad, 22 tiles from the target, 1080p, supersampled 4x in a
window around the model. A pixel is TEAM when the nearest surface at it belongs to a triangle whose vertex colour R is at
least one half; the share is TEAM pixels over model pixels. Triangles are (n, 3, 3) points in the source space (x width,
y forward, z up) and `is_team` is one flag per triangle.
"""

import math

import numpy as np

PITCH = math.radians(30.0)
FOV = 0.8
DISTANCE = 22.0
HEIGHT = 1080
SUPERSAMPLE = 4
WINDOW = 400
TARGET = np.array([0.0, 0.0, 0.45])
AZIMUTHS = tuple(range(0, 360, 45))


def camera_basis(azimuth, distance=DISTANCE):
    a = math.radians(azimuth)
    direction = np.array([math.sin(a) * math.cos(PITCH), -math.cos(a) * math.cos(PITCH), math.sin(PITCH)])
    forward = -direction
    right = np.cross(forward, [0.0, 0.0, 1.0])
    right /= np.linalg.norm(right)
    return TARGET + direction * distance, forward, right, np.cross(right, forward)


def project(points, azimuth, distance=DISTANCE):
    eye, forward, right, up = camera_basis(azimuth, distance)
    rel = points - eye
    depth = rel @ forward
    focal = (HEIGHT * SUPERSAMPLE / 2) / math.tan(FOV / 2)
    return np.c_[WINDOW / 2 + focal * (rel @ right) / depth, WINDOW / 2 - focal * (rel @ up) / depth], depth


def centre_shift(triangles, azimuth):
    """The shift that puts the model centre in the middle of the window."""
    screen, _ = project(triangles.reshape(-1, 3).mean(axis=0)[None, :], azimuth)
    return np.array([WINDOW / 2, WINDOW / 2]) - screen[0]


def barycentric(corners, gx, gy):
    a, b, c = corners
    det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if abs(det) < 1e-9:
        return None
    u = ((gx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (gy - a[1])) / det
    v = ((b[0] - a[0]) * (gy - a[1]) - (gx - a[0]) * (b[1] - a[1])) / det
    return u, v


def fill_triangle(nearest, team_map, screen, depth, flag):
    x0, x1 = max(0, int(screen[:, 0].min())), min(WINDOW - 1, int(np.ceil(screen[:, 0].max())))
    y0, y1 = max(0, int(screen[:, 1].min())), min(WINDOW - 1, int(np.ceil(screen[:, 1].max())))
    if x1 < x0 or y1 < y0:
        return
    gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    weights = barycentric(screen, gx, gy)
    if weights is None:
        return
    u, v = weights
    inside = (u >= 0) & (v >= 0) & (u + v <= 1)
    z = depth[0] + u * (depth[1] - depth[0]) + v * (depth[2] - depth[0])
    window = (slice(y0, y1 + 1), slice(x0, x1 + 1))
    closer = inside & (z < nearest[window])
    nearest[window] = np.where(closer, z, nearest[window])
    team_map[window] = np.where(closer, flag, team_map[window])


def rasterise(triangles, is_team, azimuth):
    """(model pixels, TEAM pixels) of the supersampled window."""
    shift = centre_shift(triangles, azimuth)
    nearest = np.full((WINDOW, WINDOW), np.inf)
    team_map = np.zeros((WINDOW, WINDOW), bool)
    for tri, flag in zip(triangles, is_team):
        screen, depth = project(tri, azimuth)
        fill_triangle(nearest, team_map, screen + shift, depth, flag)
    return int(np.isfinite(nearest).sum()), int(team_map.sum())


def shares(triangles, is_team, azimuths=AZIMUTHS):
    """TEAM share (0 to 1) per azimuth: the rear view is azimuth 0, azimuth 180 the front."""
    result = {}
    for azimuth in azimuths:
        model, team = rasterise(triangles, is_team, azimuth)
        result[azimuth] = team / max(1, model)
    return result
